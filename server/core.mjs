// The rules of the online database. Nothing in here knows where it is hosted: it is given a place to read and write two documents:
// 'site' holds everything, 'auth' holds sign-in tries, so a flood of wrong PINs never slows the saving of names.
// Every request is checked here, whatever the page sent, because a page can be changed by the person using it.
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import * as R from '../site/js/rules.js';
import { assemble } from '../site/js/records.js';
import { NOMATCH, TAKEN } from '../site/js/base.js';

const MIN = 60000, DAY = 24 * 60 * MIN;
const id = (n = 16) => randomBytes(n).toString('hex'), sha = t => createHash('sha256').update(t).digest('hex');
const mix = (pin, salt) => new Promise((ok, no) => scrypt(pin, salt, 32, (e, k) => (e ? no(e) : ok(k.toString('hex')))));
const same = (a, b) => { const x = Buffer.from(sha(a)), y = Buffer.from(sha(b)); return timingSafeEqual(x, y); };
// Anything a page sends may be any shape at all: only real text is ever read as text.
const text = v => (typeof v === 'string' ? v : ''), userOf = v => text(v).trim().toLowerCase();
const str = (v, max) => R.cleanName(text(v)).slice(0, max).trim(), when = v => (Number.isFinite(v) ? Math.round(v) : 0);
const goodUser = u => typeof u === 'string' && /^[a-z0-9._-]{2,20}$/.test(u), goodPin = p => typeof p === 'string' && /^\d{6}$/.test(p), goodId = x => typeof x === 'string' && /^[a-z0-9]{8,40}$/.test(x);

// A typed name as the list keeps it: wide and joined-up forms made plain, unseen characters gone. Only ordinary letters may stay,
// because a letter from another alphabet, or a mark nobody can see, would put the same person on the list twice.
const ODD = 'Type the name with ordinary letters.', ORDINARY = /^(?:(?=\p{L})\p{Script=Latin}|[0-9 .,'’‘"“”()/&-])+$/u;
function named(v, max) {
  if (!text(v).trim()) return '';
  const n = text(v).normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();
  if (!ORDINARY.test(n) || !/\p{L}/u.test(n)) throw new No(400, ODD);
  return n;
}

export class No extends Error { constructor(status, why) { super(why); this.status = status; } }
// recs: every record with the number of the change that last touched it. pin/<user> records never leave the server.
const empty = () => ({ epoch: id(4), rev: 0, recs: {}, sess: {}, seen: [] }), noTries = () => ({ locks: {}, known: [] });
const val = (d, k) => (Object.hasOwn(d.recs, k) ? d.recs[k].v : null);
const put = (d, k, v) => { d.recs[k] = { r: ++d.rev, v }; };
const state = d => assemble(Object.fromEntries(Object.entries(d.recs).filter(([k]) => !k.startsWith('pin/')).map(([k, x]) => [k, x.v])));
const note = (d, key, at, who, what, encoder) => what && put(d, 'log/' + key, { at, who, what, ...(encoder ? { e: 1 } : {}) }); // e: an Encoder's line

// Reads the newest document, changes it, and saves it only if nobody else saved in between. If somebody did, it starts again.
async function tx(db, fn, name = 'site') {
  for (let i = 0; i < 16; i++) {
    const { doc, etag } = await db.read(name), d = doc || (name === 'site' ? empty() : noTries()), out = await fn(d);
    if (out.save === false) return out.give;
    (name === 'site' ? tidy : tidyTries)(d); if (await db.write(d, etag, name)) return out.give;
    await new Promise(r => setTimeout(r, 15 + Math.random() * 40 * (i + 1)));
  }
  throw new No(503, 'The site is busy. It will try again.');
}
function tidy(d) {
  const now = Date.now(); for (const [k, x] of Object.entries(d.sess)) if (x.until < now) delete d.sess[k];
  d.seen = d.seen.slice(-5000); const logs = Object.keys(d.recs).filter(k => k.startsWith('log/')), typed = new Set(logs.filter(k => d.recs[k].v.e));
  // Encoders' lines and Admins' lines are counted apart, so typing can never push out what an Admin did.
  for (const [encoder, max, leave] of [[true, 1000, 800], [false, 2000, 1800]]) {
    const mine = logs.filter(k => typed.has(k) === encoder);
    if (mine.length > max) mine.sort((a, b) => d.recs[a].r - d.recs[b].r).slice(0, mine.length - leave).forEach(k => delete d.recs[k]);
  }
}
function tidyTries(d) {
  const now = Date.now(); for (const [k, x] of Object.entries(d.locks)) if (x.until < now) delete d.locks[k];
  d.known = d.known.slice(-200);
}

/* ---- signing in ---- */
// Five wrong tries lock that username for that connection for five minutes. Sixty in an hour, from anywhere, lock it for every
// connection that has never signed in to it. Any well-formed username is counted, real or not, so a lock never tells which exist.
const lockKeys = (user, ip) => [[`l:${user}|${sha(ip || '').slice(0, 16)}`, 5, 5 * MIN], [`l:${user}|all`, 60, 60 * MIN]];
const LOCKED = 'Too many wrong tries. Wait 5 minutes, or ask an Admin for a new PIN.';
// The try is counted before the PIN is looked at, so guesses sent all at once can not slip past. A right PIN takes it back.
function count(a, user, ip) {
  const now = Date.now(), at = k => (a.locks[k]?.until > now ? a.locks[k].n : 0), all = lockKeys(user, ip);
  const mine = a.known.includes(all[0][0]) ? all.slice(0, 1) : all;
  if (mine.some(([k, max]) => at(k) >= max)) throw new No(429, LOCKED);
  for (const [k, , ms] of mine) a.locks[k] = { n: at(k) + 1, until: now + ms };
  const keys = Object.keys(a.locks); // made-up names must not fill the database: the least tried are forgotten first
  if (keys.length > 2000) keys.sort((x, y) => a.locks[x].n - a.locks[y].n || a.locks[x].until - a.locks[y].until).slice(0, keys.length - 1800).forEach(k => delete a.locks[k]);
}
const know = (a, user, ip) => { const [k] = lockKeys(user, ip)[0]; a.known = [...a.known.filter(x => x !== k), k]; };
function passed(a, user, ip) { // the right PIN: give back this try, and remember the connection
  const [[mine], [all]] = lockKeys(user, ip); if (!a.known.includes(mine) && a.locks[all]) a.locks[all].n--;
  delete a.locks[mine]; know(a, user, ip);
}
function forget(a, user, known) { // a new PIN lifts this username's locks; removing the person also forgets their connections
  for (const k of Object.keys(a.locks)) if (k.startsWith(`l:${user}|`)) delete a.locks[k];
  if (known) a.known = a.known.filter(k => !k.startsWith(`l:${user}|`));
}
// Bookkeeping after something already saved. If the database is busy it must not undo the good answer.
const after = (db, fn) => tx(db, a => { fn(a); return {}; }, 'auth').catch(e => { if (!(e instanceof No)) console.error(e); });
function open(d, t) { // a new sign-in for this person; the page keeps the key, the database only keeps its fingerprint
  const token = id(32), mine = Object.entries(d.sess).filter(([, x]) => x.u === t.user).sort((a, b) => a[1].until - b[1].until);
  mine.slice(0, Math.max(0, mine.length - 11)).forEach(([k]) => delete d.sess[k]);
  d.sess[sha(token)] = { u: t.user, until: Date.now() + 14 * DAY }; return { token, user: t.user, name: t.name, role: t.role };
}
const end = (d, user, keep) => { for (const [k, x] of Object.entries(d.sess)) if (x.u === user && k !== keep) delete d.sess[k]; };

async function signIn({ body, ip }, db) {
  const user = userOf(body.user), pin = typeof body.pin === 'number' ? String(body.pin) : text(body.pin), key = goodUser(user) ? user : '?';
  await tx(db, a => { count(a, key, ip); return {}; }, 'auth');
  const d = (await db.read()).doc || empty(), known = val(d, 'team/' + key), p = known && val(d, 'pin/' + key);
  const hash = await mix(pin.slice(0, 20), p?.salt || 'nobody'); // an unknown username takes as long as a known one
  if (!p || !same(hash, p.hash)) throw new No(403, NOMATCH);
  const give = await tx(db, d => {
    const t = val(d, 'team/' + key); if (!t || val(d, 'pin/' + key)?.hash !== p.hash) throw new No(403, NOMATCH);
    return { give: open(d, t) };
  });
  await after(db, a => passed(a, key, ip)); return give;
}
// The owner's private link: makes the first Admin, and gives an Admin a new PIN if everyone is locked out.
async function ownerIn({ body, ip }, db, env) {
  const name = named(body.name, 40), user = userOf(body.user), pin = body.pin;
  if (!env.ownerCode || env.ownerCode.length < 20 || !same(text(body.code), env.ownerCode)) throw new No(403, 'This link does not work. Check that you opened all of it.');
  if (!name || !goodUser(user) || !goodPin(pin)) throw new No(400, 'Type a name, a username and a 6-digit PIN.');
  const salt = id(), hash = await mix(pin, salt);
  const give = await tx(db, d => {
    const was = val(d, 'team/' + user), t = { user, name, role: 'Admin', at: was?.at || Date.now() };
    put(d, 'team/' + user, t); put(d, 'pin/' + user, { salt, hash }); end(d, user);
    note(d, id(8), Date.now(), name, was ? 'Used the owner link for a new PIN' : 'Used the owner link to make an Admin sign-in'); return { give: open(d, t) };
  });
  await after(db, a => { for (const [k] of lockKeys(user, ip)) delete a.locks[k]; know(a, user, ip); }); return give;
}
function who(d, token) {
  const k = sha(String(token || '')), x = Object.hasOwn(d.sess, k) ? d.sess[k] : null, t = x && x.until > Date.now() && val(d, 'team/' + x.u);
  if (!t) throw new No(401, 'Sign in again.'); return { ...t, key: k, admin: t.role === 'Admin' };
}
const admin = m => { if (!m.admin) throw new No(403, 'Only Admins can do that.'); };

/* ---- what each person is sent ---- */
// Encoders get the event, the names, and which names have been drawn. Nothing about the draw still on screen, and no results.
function view(k, v, m) {
  const kind = k.split('/')[0]; if (kind === 'pin') return undefined;
  if (kind === 'people' && !m.admin && v && v.u !== m.user) return { ...v, u: '' }; // other people's usernames are half of their sign-in
  if (m.admin || kind === 'people' || kind === 'event') return v;
  if (kind !== 'draws') return undefined;
  return v && (v.status === 'called' ? undefined : { id: v.id, person: v.person, at: v.at });
}
function changes(d, m, body) {
  const full = body.epoch !== d.epoch || !Number.isInteger(body.since) || body.since < 0 || body.since > d.rev, since = full ? 0 : body.since, recs = {}; let logs = 0, typed = 0;
  if (since < d.rev) for (const [k, x] of Object.entries(d.recs).sort((a, b) => b[1].r - a[1].r)) {
    if (x.r <= since) break; if (since === 0 && x.v === null) continue; if (k.startsWith('log/') && (x.v?.e ? ++typed > 100 : ++logs > 300)) continue;
    const v = view(k, x.v, m); if (v !== undefined) recs[k] = v;
  }
  return { epoch: d.epoch, rev: d.rev, full, recs, now: Date.now(), me: { user: m.user, name: m.name, role: m.role } };
}

/* ---- what each person may change ---- */
const CLOSED = 'The list is closed.', DRAWN = 'This person has been drawn. Put that draw back in Winners first.', DESK = 'The raffle is running on another device. Do this there.';
const PHASES = ['standby', 'ready', 'run', 'called', 'given', 'missed'], CATS = [...R.ROUNDS, ...R.EXTRAS];
// S is the site as the batch has left it so far, and names finds a person by their name without reading the whole list each time.
function people(d, S, k, v, m, c) {
  const pid = k.slice(7), was = val(d, k), drawn = S.draws.some(x => x.person === pid), elsewhere = S.desk && S.desk.device !== c.device && S.draws.length;
  if (!m.admin && S.event.closed) throw new No(409, CLOSED);
  const forget = () => { if (was && c.names.get(R.sameKey(was.name))?.id === pid) c.names.delete(R.sameKey(was.name)); };
  const keep = x => { put(d, k, x); forget(); if (x) c.names.set(R.sameKey(x.name), x); else c.count--; };
  if (v === null) { admin(m); if (!was) return; if (drawn) throw new No(409, DRAWN); if (elsewhere) throw new No(409, DESK); keep(null); return `Removed ${was.name}`; }
  if (v?.practice) return; // a page from before 26 December can still offer its 130 made-up names
  const name = named(v?.name, 80), purok = v?.purok, group = v?.group;
  if (!name || !R.PUROKS.includes(purok) || !R.GROUPS.includes(group)) throw new No(400, 'A name needs a Purok and a Group.');
  const twin = c.names.get(R.sameKey(name)); if (twin && twin.id !== pid) throw new No(409, `Already on the list: ${twin.name}, ${twin.purok}, ${twin.group}, added by ${twin.by}.`);
  if (was) {
    if (!m.admin && was.u !== m.user) throw new No(403, 'Ask an Admin to change this name.');
    const moved = purok !== was.purok || group !== was.group; if (drawn && (moved || !m.admin)) throw new No(409, DRAWN); if (moved && elsewhere) throw new No(409, m.admin ? DESK : 'Ask an Admin to change this name.');
    if (name === was.name && !moved) return;
    keep({ ...was, name, purok, group }); return `Fixed ${was.name} to ${name}, ${purok}, ${group}`;
  }
  if (d.recs[k]) return; // it was removed while this phone had no internet: it stays removed
  if (c.count >= 5000) throw new No(409, 'The list is full.');
  keep({ id: pid, name, purok, group, by: m.name, u: m.user, at: c.time(v.at) }); c.count++;
  return `Added ${name}, ${purok}, ${group}`;
}
function draws(d, S, k, v, m, c) {
  admin(m); const did = k.slice(6), was = val(d, k), mine = !S.desk || S.desk.device === c.device;
  if (v === null) { if (!was) return; if (!mine) throw new No(409, DESK); return put(d, k, null); }
  const x = was || v, who = R.personById(S, x?.person); // who was drawn, and for what, never changes afterwards
  if (!goodId(x?.person) || !CATS.includes(x.cat) || !['called', 'given', 'missed'].includes(v?.status)) throw new No(400, 'That draw can\'t be read.');
  // A draw the hall has seen is always kept, even if the raffle has moved to another device since. Only changing one needs the raffle device,
  // except how it ended: the device that drew it (dev) may still say so, as long as nobody else has.
  if (was && !mine && !(was.dev === c.device && was.status === 'called')) return; if (!was && d.recs[k]) return;
  put(d, k, { id: did, person: x.person, cat: x.cat, key: !was && who ? R.keyOf(S, x.cat, who) : text(x.key).slice(0, 8), at: was ? was.at : c.time(v.at), by: was ? was.by : m.name, dev: was ? was.dev : c.device, status: v.status, ...(v.done ? { done: c.time(v.done) } : {}), ...(typeof v.back === 'boolean' ? { back: v.back } : {}) });
}
// The desk is the device that runs the raffle. show: the window on it that presents, so it has the sound and gets every other Admin's presses.
const claim = (d, m, c, show) => put(d, 'desk', { device: c.device, by: m.name, at: Date.now(), ...(goodId(show) ? { show } : {}) });
function desk(d, S, v, m, c) {
  admin(m); if (!v) return; if (!S.desk || v.take === true) return claim(d, m, c, v.show);
  if (S.desk.device === c.device && typeof v.show === 'string' && v.show !== (S.desk.show || '')) claim(d, m, c, v.show);
}
// A press on another Admin's device goes to the one that presents, which does it and answers. Both lists only live for some seconds.
const ACTS = ['step', 'ready', 'standby', 'present', 'miss', 'putBack', 'markGiven', 'markBack', 'clearDraws'];
const brief = (list, x) => [...(list || []).filter(y => Date.now() - y.at < 20000).slice(-9), { ...x, at: Date.now() }];
function ask(d, S, v, m) {
  admin(m); if (!goodId(v?.id) || !ACTS.includes(v.act) || !Array.isArray(v.args) || v.args.length > 2 || !v.args.every(x => typeof x === 'boolean' || (typeof x === 'string' && x.length <= 40))) throw new No(400, 'That can\'t be read.');
  if (!S.desk?.show) throw new No(409, 'Nobody is presenting any more. Press again.');
  put(d, 'ask', brief(val(d, 'ask'), { id: v.id, act: v.act, args: v.args, saw: text(v.saw).slice(0, 80), by: m.name }));
}
function reply(d, S, v, m, c) { admin(m); if (goodId(v?.id) && S.desk?.device === c.device) put(d, 'reply', brief(val(d, 'reply'), { id: v.id, no: str(v.no, 160) })); }
function live(d, S, v, m, c) {
  admin(m); if (S.desk && S.desk.device !== c.device) return; // the other device decides what is on screen
  if (!v || !PHASES.includes(v.phase)) throw new No(400, 'That can\'t be shown.');
  const x = { phase: v.phase, device: c.device }; for (const k of ['cat', 'pick', 'draw', 'driver']) if (typeof v[k] === 'string') x[k] = v[k].slice(0, 40);
  for (const k of ['land', 'secs']) if (Number.isFinite(v[k])) x[k] = v[k]; for (const k of ['at', 'until', 'since']) if (when(v[k])) x[k] = when(v[k]) + c.shift; if (v.early) x.early = true;
  if (!S.desk && x.phase !== 'standby') claim(d, m, c); // the first Admin device to move the stage runs the raffle
  put(d, 'live', x);
}
function event(d, v, m) {
  admin(m); const was = { ...assemble({}).event, ...val(d, 'event') }, n = { ...was };
  if (str(v?.name, 40)) n.name = str(v.name, 40); if (str(v?.short, 16)) n.short = str(v.short, 16); if ([10, 20, 30].includes(v?.secs)) n.secs = v.secs;
  for (const k of ['fx', 'voice', 'closed']) if (typeof v?.[k] === 'boolean') n[k] = v[k]; if (Number.isFinite(v?.vol)) n.vol = Math.max(0, Math.min(100, Math.round(v.vol)));
  put(d, 'event', n);
}
// A number stays between the winners that Purok has already and the most. Anything else is left as it was.
function prizes(d, S, v, m) {
  admin(m); const base = R.prizesFrom(val(d, 'prizes')); if (!Array.isArray(v)) throw new No(400, 'Those numbers can\'t be read.');
  put(d, 'prizes', base.map(p => { const x = v.find(x => x?.id === p.id); if (!p.count || !x?.count) return p; return { ...p, count: Object.fromEntries(Object.keys(p.count).map(k => [k, Number.isInteger(x.count[k]) && x.count[k] >= 0 && x.count[k] <= R.MOST ? Math.max(x.count[k], R.filled(S, p.id, k)) : p.count[k]])) }; }));
}
// One press of a button is one batch. It is saved whole or not at all, and never twice.
const KEYS = /^(event|prizes|live|desk|ask|reply|(people|draws)\/[a-z0-9]{8,40})$/;
function batch(d, b, m, c) {
  if (!goodId(b?.id) || !Array.isArray(b.ops) || b.ops.length > 3000) throw new No(400, 'That can\'t be read.');
  if (d.seen.includes(b.id)) return;
  const ops = b.ops.map(op => { if (!Array.isArray(op) || typeof op[0] !== 'string' || !KEYS.test(op[0])) throw new No(400, 'That can\'t be saved.'); return op; });
  // A page opened before the Grand Prize went by Purok still counts it by Group. It follows the numbers it is sent, so the first save writes them down.
  if (val(d, 'prizes')?.find?.(p => p?.id === 'grand')?.by !== 'purok') put(d, 'prizes', R.prizesFrom(val(d, 'prizes')));
  const S = state(d), did = [], from = d.rev; c.names = new Map(S.people.map(p => [R.sameKey(p.name), p])); c.count = S.people.length;
  const order = k => (k === 'desk' ? 0 : k.startsWith('draws/') ? 1 : 2);
  for (const [k, v] of ops.sort((x, y) => order(x[0]) - order(y[0]))) {
    const [kind] = k.split('/');
    if (kind === 'people') did.push(people(d, S, k, v, m, c));
    else if (kind === 'draws') { draws(d, S, k, v, m, c); S.draws = S.draws.filter(x => x.id !== k.slice(6)); if (val(d, k)) S.draws.push(val(d, k)); }
    else {
      if (k === 'desk') desk(d, S, v, m, c); else if (k === 'ask') ask(d, S, v, m); else if (k === 'reply') reply(d, S, v, m, c);
      else if (k === 'live') live(d, S, v, m, c); else if (k === 'event') event(d, v, m); else prizes(d, S, v, m);
      S.desk = val(d, 'desk'); S.event = { ...S.event, ...val(d, 'event') };
    }
  }
  // An Encoder's history line is written here from what really changed. Admins word their own.
  if (d.rev !== from) note(d, id(8), c.time(b.at), m.name, m.admin ? str(b.note, 200) : did.filter(Boolean).join('. ').slice(0, 200), !m.admin);
  d.seen.push(b.id);
}

// Which Admin devices have the raffle open. When one is watching, the raffle device starts each spin a moment later, so that all of them start together.
const WATCH = 3 * MIN, unnoted = (d, body, device) => body.watch === true && goodId(body.device) && !(Date.now() - (val(d, 'watch') || {})[device] < WATCH);
const watch = (d, device) => put(d, 'watch', Object.fromEntries([...Object.entries(val(d, 'watch') || {}).filter(([k, at]) => k !== device && Date.now() - at < 10 * MIN).slice(-20), [device, Date.now()]]));

async function sync({ body, token }, db) {
  const list = Array.isArray(body.batches) ? body.batches.slice(0, 100) : [], device = goodId(body.device) ? body.device : 'unknown';
  if (!/^[0-9a-f]{64}$/.test(text(token))) throw new No(401, 'Sign in again.'); // not a sign-in at all: said without reading the database
  if (!list.length) { const d = (await db.read()).doc || empty(), m = who(d, token); if (!m.admin || !unnoted(d, body, device)) return changes(d, m, body); }
  // late: the device's clock against this one, with the trip here still in it. ahead: the same without the trip, as the device worked it out from earlier answers.
  // It is believed only when that leaves a trip that is possible. Otherwise the device's clock was changed a moment ago.
  return tx(db, d => {
    const m = who(d, token), done = [], refused = [], now = Date.now(), late = when(body.now) ? now - when(body.now) : 0, trip = late - body.ahead, shift = trip > -250 && trip < 15000 ? Math.round(body.ahead) : late, c = { device, shift, time: t => (when(t) ? Math.max(now - 14 * DAY, Math.min(now, when(t) + shift)) : now) }, rev = d.rev;
    for (const b of list) {
      const was = { rev: d.rev, recs: { ...d.recs } };
      try { batch(d, b, m, c); done.push(b.id); } catch (e) { if (!(e instanceof No)) throw e; d.rev = was.rev; d.recs = was.recs; refused.push({ id: text(b?.id).slice(0, 40), why: e.message }); }
    }
    if (m.admin && unnoted(d, body, device)) watch(d, device);
    return { save: d.rev !== rev, give: { ...changes(d, m, body), done, refused } };
  });
}
async function team({ body, token }, db) {
  const user = userOf(body.user), pin = body.pin, act = body.act, name = act === 'add' ? named(body.name, 40) : '';
  if (!goodUser(user) || (act !== 'remove' && !goodPin(pin))) throw new No(400, 'Check the username and the 6-digit PIN.');
  admin(who((await db.read()).doc || empty(), token)); const salt = id(), hash = act === 'remove' ? '' : await mix(pin, salt);
  const give = await tx(db, d => {
    const m = who(d, token); admin(m); const t = val(d, 'team/' + user);
    if (act === 'add') {
      if (t && val(d, 'pin/' + user)?.hash === hash) return { save: false, give: changes(d, m, body) }; // this very request, saved a moment ago: only the database's answer was lost
      if (t) throw new No(409, TAKEN); if (!name || !['Admin', 'Encoder'].includes(body.role)) throw new No(400, 'Type their name.');
      put(d, 'team/' + user, { user, name, role: body.role, at: Date.now() }); put(d, 'pin/' + user, { salt, hash }); note(d, id(8), Date.now(), m.name, `Added ${name} as ${body.role}`);
    } else if (!t) throw new No(409, 'This person was already removed.');
    else if (act === 'pin') { put(d, 'pin/' + user, { salt, hash }); end(d, user, m.key); note(d, id(8), Date.now(), m.name, 'New PIN for ' + t.name); }
    else if (act === 'remove') { if (user === m.user) throw new No(409, 'You can\'t remove yourself.'); put(d, 'team/' + user, null); put(d, 'pin/' + user, null); end(d, user); note(d, id(8), Date.now(), m.name, `Removed ${t.name} from the team`); }
    else throw new No(400, 'That can\'t be done.');
    return { give: changes(d, m, body) };
  });
  if (act !== 'add') await after(db, a => forget(a, user, act === 'remove'));
  return give;
}
// Empties the site but keeps the Admin who asked signed in. A copy of what was there is kept in the database first.
async function wipe({ body, token }, db) {
  if (body.word !== 'DELETE') throw new No(400, 'Type DELETE to continue.');
  let boss = '';
  const give = await tx(db, async d => {
    const m = who(d, token); admin(m); boss = m.user; await db.keep(structuredClone(d)); // the copy is of exactly what is about to be replaced
    const n = empty(), t = val(d, 'team/' + m.user), p = val(d, 'pin/' + m.user), s = d.sess[m.key];
    for (const k of Object.keys(d)) delete d[k]; Object.assign(d, n); put(d, 'team/' + m.user, t); put(d, 'pin/' + m.user, p); d.sess[m.key] = s; note(d, id(8), Date.now(), m.name, 'Started again with nothing');
    return { give: changes(d, m, {}) };
  });
  await after(db, a => { a.locks = {}; a.known = a.known.filter(k => k.startsWith(`l:${boss}|`)); });
  return give;
}
// Signing out on the device that runs the raffle frees the raffle for the next Admin. Not in the middle of a draw: then someone has to take it over, so it is finished once.
const signOut = ({ body, token }, db) => tx(db, d => {
  const k = sha(String(token || '')); if (!Object.hasOwn(d.sess, k)) return { save: false, give: {} };
  const admin = val(d, 'team/' + d.sess[k].u)?.role === 'Admin', desk = val(d, 'desk'); delete d.sess[k];
  if (admin && desk && desk.device === body.device && !['run', 'called'].includes(val(d, 'live')?.phase)) put(d, 'desk', null);
  return { give: {} };
});

const ROUTES = { sync, in: signIn, owner: ownerIn, team, wipe, out: signOut };
// req: { path, method, body (text), token, ip }. Gives back { status, body }.
export async function handle(req, db, env = {}) {
  const from = Date.now();
  try {
    const f = Object.hasOwn(ROUTES, req.path) && ROUTES[req.path]; if (!f) throw new No(404, 'Not found.'); if (req.method !== 'POST') throw new No(405, 'Not allowed.');
    if (text(req.body).length > 900000) throw new No(413, 'Too much at once.');
    let body; try { body = JSON.parse(req.body || '{}'); } catch { throw new No(400, 'That can\'t be read.'); } if (!body || typeof body !== 'object' || Array.isArray(body)) throw new No(400, 'That can\'t be read.');
    const out = await f({ ...req, body }, db, env); if (out.epoch) { out.now = Date.now(); if (out.me?.role === 'Admin') out.took = out.now - from; } // for the devices' clocks: the time as the answer leaves and, for Admins, how long it took here
    return { status: 200, body: out };
  } catch (e) {
    if (e instanceof No) return { status: e.status, body: { why: e.message } };
    console.error(e); return { status: 500, body: { why: 'Something went wrong. It will try again.' } };
  }
}
