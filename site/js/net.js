// The online database, seen from one device. It offers exactly what local.js offers.
// What a page sees is the server's records with everything not sent yet laid on top. Each press of a button is one
// batch, saved under its own name in this browser before anything is sent, so two windows can't write over each other
// and a reload, a locked phone or a closed browser loses nothing. It goes only when the server has answered for it.
import { uid, TAB, fresh, hashPin } from './base.js';
import { flatten, assemble } from './records.js';
export { uid, TAB, fresh, hashPin };
export const online = true;

const P = 'yes2026:net', AUTH = P + '/auth', GONE = P + '/gone', DEV = P + '/device', MINE = P + '/tab';
const dataKey = u => `${P}:${u}`, queueKey = u => `${P}:${u}:q:`, lostKey = u => `${P}:${u}:l:`, atKey = u => `${P}:${u}:at`; // a username can't hold ':'
const NONET = 'No internet. Try again when it is back.', AGAIN = 'Sign in again.', WIPED = 'The list was started again before this was sent.';
const WAITS = [2000, 4000, 8000, 15000], IDLE = 5 * 60000;

/* ---- storage that keeps working, for this page only, when the browser refuses ---- */
const spare = new Map(); let broken = false;
function read(k) { if (spare.has(k)) return spare.get(k); try { return localStorage.getItem(k); } catch { return null; } }
function write(k, v) { try { localStorage.setItem(k, v); spare.delete(k); broken = spare.size > 0; } catch { spare.set(k, v); broken = true; } }
function drop(k) { spare.delete(k); try { localStorage.removeItem(k); } catch {} }
function keys(start) {
  const out = new Set([...spare.keys()].filter(k => k.startsWith(start)));
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(start)) out.add(k); } } catch {}
  return [...out].sort();
}
const parse = t => { try { return JSON.parse(t); } catch { return null; } };
const data = u => parse(read(dataKey(u))) || { epoch: '', rev: 0, recs: {} };
const queue = u => keys(queueKey(u)).map(key => ({ ...parse(read(key)), key })).filter(b => b.id);
const lost = u => keys(lostKey(u)).map(k => parse(read(k))).filter(Boolean);
const gone = () => parse(read(GONE)) || [];

let session = null; // this tab's own copy of who it is, so two tabs can be two people
try { session = sessionStorage.getItem(MINE); } catch {}
let auth = parse(session ?? read(AUTH)); // { token, user, name, role }
if (auth && gone().includes(auth.token)) auth = null;
const keepTab = () => { try { sessionStorage.setItem(MINE, JSON.stringify(auth)); } catch {} };
if (auth) keepTab();
const DEVICE = read(DEV) || uid(); write(DEV, DEVICE);

/* ---- what pages see ---- */
let S = fresh(), sent = new Set(), waiting = 0, refusals = [], off = false, fails = 0, shown = '', ended = false; // ended: signed out by the server, not by the person
const subs = new Set();
// Only the prize numbers that changed are sent, the same as the settings, so two Admins can each change one.
const numbers = (was, v) => was.map(p => (p.count ? { ...p, count: { ...p.count, ...v.find(x => x.id === p.id)?.count } } : p));
const changed = (was, now) => Object.fromEntries(Object.entries(now).filter(([k, x]) => was[k] !== x));
function build() {
  if (!auth) { sent = new Set(); waiting = 0; refusals = []; return fresh(); }
  const recs = { ...data(auth.user).recs }, q = queue(auth.user);
  sent = new Set(); waiting = q.length; refusals = lost(auth.user);
  for (const b of q) {
    for (const [k, v] of b.ops) {
      if (v === null) delete recs[k]; else recs[k] = k === 'event' ? { ...fresh().event, ...recs.event, ...v } : k === 'prizes' ? numbers(recs.prizes || fresh().prizes, v) : k === 'reply' ? [...(recs.reply || []), v] : v;
      if (k.startsWith('people/')) sent.add(k.slice(7));
    }
    if (b.note) recs['log/' + b.id] = { at: b.at, who: b.who, what: b.note };
  }
  return assemble(JSON.parse(JSON.stringify(recs))); // a copy: a page can change it, and a refused change can still be undone
}
// Everything a page can see comes from these. When none of it changed there is nothing to build or redraw, even mid spin.
let seen = '';
function refresh() {
  const sig = JSON.stringify([auth, off, auth && [keys(queueKey(auth.user)), lost(auth.user), read(dataKey(auth.user))]]);
  if (shown && sig === seen) return;
  seen = sig;
  const next = build(), now = JSON.stringify([auth && [auth.user, auth.name, auth.role], off, waiting, refusals, next]);
  if (now === shown) return;
  shown = now; S = next; subs.forEach(f => { try { f(S); } catch (e) { console.error(e); } });
}
export const get = () => S;
export const subscribe = f => { subs.add(f); return () => subs.delete(f); };
export const isTemporary = () => broken;
export const me = () => (auth ? { user: auth.user, name: auth.name, role: auth.role } : null);
export const isAdmin = () => auth?.role === 'Admin';
export const setMe = u => { if (!u) signOut(); };
export const here = () => !S.desk || S.desk.device === DEVICE;
// Whether another Admin device has the raffle open now. The server notes them, by its own clock.
export const watched = () => Object.entries(S.watch || {}).some(([d, at]) => d !== DEVICE && Date.now() + ahead - at < 7 * 60000);
export const net = () => ({ off, waiting, lost: refusals });
export const unsent = id => sent.has(id);
// For the sign-in page: whether the person was signed out, and whose names are still waiting here (from the last day only).
export const atDoor = () => {
  const held = new Map();
  for (const k of keys(P + ':')) { const u = /^yes2026:net:([^:]+):q:/.exec(k)?.[1], b = u && parse(read(k)); if (!b?.ops || Date.now() - b.at > 864e5) continue; const n = b.ops.filter(([k, v]) => k.startsWith('people/') && v && !v.practice).length; if (n) held.set(u, { who: b.who, n: (held.get(u)?.n || 0) + n }); }
  return { ended, held: [...held.values()] };
};
export const forget = id => { if (auth) { drop(lostKey(auth.user) + id); refresh(); } };

/* ---- changes ---- */
// One press is one batch, saved here before anything is sent.
function save(ops, note) {
  const at = Date.now(), id = uid();
  write(`${queueKey(auth.user)}${String(at).padStart(15, '0')}-${String(++count).padStart(6, '0')}-${id}`, JSON.stringify({ id, at, ops, note: note || '', who: auth.name, ep: data(auth.user).epoch }));
}
const strings = s => new Map([...flatten(s)].filter(([k]) => !k.startsWith('team/')).map(([k, v]) => [k, JSON.stringify(v)])); // the team changes only through addMember and friends
let count = 0;
export function change(fn, note) {
  if (auth && gone().includes(auth.token)) leave(); // another window signed this one out
  if (!auth) return false;
  S = build(); const before = strings(S);
  let out;
  try {
    out = fn(S);
    if (typeof note === 'function') note = note(S);
    const after = strings(S), ops = [];
    for (const [k, v] of after) {
      if (before.get(k) === v) continue;
      const now = JSON.parse(v), was = (k === 'event' || k === 'prizes') && JSON.parse(before.get(k)); // only what changed, so an old copy can't undo another Admin's
      ops.push([k, k === 'event' ? changed(was, now) : k === 'prizes' ? now.filter(p => p.count).map(p => ({ id: p.id, count: changed(was.find(x => x.id === p.id)?.count || {}, p.count) })) : now]);
    }
    for (const k of before.keys()) if (!after.has(k)) ops.push([k, null]);
    // the first Admin device to move the stage becomes the raffle device
    if (!S.desk && isAdmin() && ops.some(([k, v]) => k === 'live' && v.phase !== 'standby')) ops.unshift(['desk', { device: DEVICE, by: auth.name, at: Date.now() }]);
    if (ops.length || note) save(ops, note);
  } finally { shown = ''; refresh(); }
  pump(); return out;
}
export function replaceAll(next) { change(s => { for (const k of ['event', 'prizes', 'people', 'draws', 'live']) s[k] = next[k]; }); }

/* ---- talking to the server ---- */
async function post(name, body, token, ms = 10000) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch('/api/' + name, { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body), signal: stop.signal });
    const d = await r.json();
    return d && (r.ok || d.why) ? { status: r.status, d } : { status: 0 }; // a venue's sign-in page is not an answer
  } catch { return { status: 0 }; } finally { clearTimeout(t); }
}
const why = r => (r.status === 200 ? '' : r.d?.why || NONET);
// One request at a time, in this window and across the windows of this browser, so an older answer never lands on a newer one.
let chain = Promise.resolve();
function lane(user, fn) {
  const run = async () => {
    if (!navigator.locks) return fn();
    let ran = false; const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
    try { return await navigator.locks.request(dataKey(user), { signal: stop.signal }, () => { ran = true; clearTimeout(t); return fn(); }); }
    catch (e) { if (ran) throw e; return fn(); } // a stuck window must not stop the others
    finally { clearTimeout(t); }
  };
  const p = chain.then(run); chain = p.catch(() => {}); return p;
}
// How far the server's clock is in front of this device's. The quickest trip tells it best, so that one is kept: until a quicker one, for ten minutes, or until somebody changes this device's clock.
let ahead = 0, sure = Infinity, tuned = 0;
function tune(r, from, to) {
  const trip = Math.max(0, to - from - (r.took || 0)), is = Math.round(r.now - to + trip / 2);
  if (trip <= sure || to < tuned || to - tuned > 10 * 60000 || Math.abs(is - ahead) > trip + sure + 200) { ahead = is; sure = trip; tuned = to; }
}
// Times in the server's records are by its clock. Move them onto this device's clock.
const TIMES = { live: ['at', 'until', 'since'], draws: ['at', 'done'], people: ['at'], log: ['at'], desk: ['at'], team: ['at'] };
function onMyClock(k, v, ahead) {
  const f = TIMES[k.split('/')[0]]; if (!f) return v;
  const x = { ...v }; for (const t of f) if (x[t]) x[t] -= ahead; return x;
}
const lose = (user, id, v, reason, has) => write(lostKey(user) + id, JSON.stringify({ id, name: v.name, purok: v.purok, group: v.group, why: reason, ...(has ? { old: `${has.name}, ${has.purok}, ${has.group}` } : {}) })); // old: a change was refused, and this is what the list still says

// Takes an answer in. asked: the batches that were sent. since: what the request said this device already had.
function apply(a, r, asked, since) {
  const done = new Set(r.done), refused = new Map((r.refused || []).map(x => [x.id, x.why])), D = data(a.user);
  let known = D.recs;
  const old = r.epoch === D.epoch && r.rev < D.rev, gap = !r.full && since > D.rev; // late, or this copy was emptied while the request was out
  if (auth?.token === a.token && !old && !gap) {
    const desk = queue(a.user).flatMap(b => b.ops).filter(([k]) => k === 'desk').pop()?.[1] ?? D.recs.desk;
    const wasDesk = !r.full && since > 0 && desk?.device === DEVICE;
    const recs = r.full || !since ? {} : { ...D.recs };
    // the newest comes first: add them in the order they were made, which is the order they had here
    for (const [k, v] of Object.entries(r.recs).reverse()) { if (v == null) delete recs[k]; else recs[k] = onMyClock(k, v, ahead); }
    if (wasDesk && recs.desk?.device === DEVICE) { // the raffle device keeps its own record of the stage: the times in it drive the animation
      const mine = asked.filter(b => done.has(b.id)).flatMap(b => b.ops).filter(([k]) => k === 'live').pop()?.[1] ?? D.recs.live;
      if (mine) recs.live = mine;
    }
    if (Object.keys(r.recs).some(k => k !== 'watch')) news = Date.now();
    if (D.check || r.epoch !== D.epoch || r.rev !== D.rev || Object.keys(r.recs).length) write(dataKey(a.user), JSON.stringify({ epoch: r.epoch, rev: r.rev, recs }));
    known = recs;
    if (r.me && (r.me.name !== auth.name || r.me.role !== auth.role)) { auth = { ...auth, name: r.me.name, role: r.me.role }; keepTab(); write(AUTH, JSON.stringify(auth)); }
  }
  for (const b of asked) {
    if (!done.has(b.id) && !refused.has(b.id)) continue;
    for (const [k, v] of b.ops) {
      if (!k.startsWith('people/')) continue;
      const id = k.slice(7), has = known[k];
      if (done.has(b.id)) drop(lostKey(a.user) + id);
      else if (v && !v.practice && !(has && has.name === v.name && has.purok === v.purok && has.group === v.group)) lose(a.user, id, v, refused.get(b.id), has);
      else if (v === null && has && !has.practice) lose(a.user, id, has, refused.get(b.id), has); // a removal that was not taken: they are still in the raffle
    }
    if (b.key) drop(b.key); // last: if the page closes before this line, it is only sent again, and the server counts it once
  }
}
async function exchange(a, name, extra, asked = []) {
  const D = data(a.user), since = D.rev, t0 = Date.now();
  const r = await post(name, { epoch: D.epoch, since, ...extra }, a.token);
  if (r.status === 200 && r.d.epoch) { off = false; fails = 0; tune(r.d, t0, Date.now()); apply(a, r.d, asked, since); write(atKey(a.user), `${Date.now()} ${TAB}`); }
  else if (r.status === 401) { if (auth?.token === a.token) { ended = true; leave(); } }
  else if (name === 'sync' || !r.status || r.status >= 500) { off = true; fails++; }
  return r;
}
// What to send next: up to 100 batches, not too big for one request. Names typed before the list was started again are not brought back.
function outgoing(user) {
  const { epoch, check } = data(user), out = []; let size = 0;
  if (check) return out; // just signed in: nothing goes until this device has heard whether the list was started again
  for (const b of queue(user)) {
    if (b.ep && epoch && b.ep !== epoch) { for (const [k, v] of b.ops) if (k.startsWith('people/') && v && !v.practice) lose(user, k.slice(7), v, WIPED); drop(b.key); continue; }
    size += JSON.stringify(b.ops).length;
    if (out.length === 100 || (out.length && size > 500000)) break;
    out.push(b);
  }
  return out;
}
const sync = (a, asked) => exchange(a, 'sync', { now: Date.now(), ...(sure < Infinity ? { ahead } : {}), ...(onStage() ? { watch: true } : {}), device: DEVICE, batches: asked.map(({ id, at, ops, note }) => ({ id, at, ops, note })) }, asked);

let running = false, again = false, timer = 0, touched = Date.now(), news = touched, force = true; // news: when something last changed on the site
const hidden = () => document.visibilityState === 'hidden';
const FORGOTTEN = 3 * 3600e3; // a laptop left open on the raffle for days must not use up the month
const onStage = () => /^#(run|screen)/.test(location.hash) && isAdmin();
const following = () => onStage() && S.desk?.device !== DEVICE && Date.now() - Math.max(news, touched) < FORGOTTEN;
const leading = () => isAdmin() && !!S.desk?.show && S.desk.device === DEVICE && Date.now() - Math.max(news, touched) < FORGOTTEN; // it presents: another Admin may press at any moment
const lively = () => S.desk && Date.now() - news < 5 * 60000; // the raffle is moving: the next step should show on every screen at once
let asking = 0;
const pace = () => (off ? WAITS[Math.min(fails, WAITS.length) - 1] : asking || ((following() || leading()) && lively()) ? 250 : following() || leading() ? 1000 : Date.now() - touched > IDLE ? 15000 : isAdmin() ? 3000 : 4000);
function schedule() {
  clearTimeout(timer); if (!auth || running || (hidden() && !waiting && !leading())) return; // a hidden page with nothing to send stays quiet, unless it presents: a window over it hides it too
  timer = setTimeout(pump, pace());
}
async function pump() {
  clearTimeout(timer); if (!auth) return;
  if (running) { again = true; return; }
  running = true;
  try {
    do {
      again = false; const a = auth;
      await lane(a.user, async () => {
        if (auth?.token !== a.token) return;
        const asked = outgoing(a.user), [at, tab] = (read(atKey(a.user)) || '').split(' ');
        if (!asked.length && !force && tab !== TAB && Date.now() - at < pace() * 0.6) { off = false; return; } // another window of this browser has just asked
        force = false;
        const r = await sync(a, asked);
        if (r.status === 200 && queue(a.user).length) again = true;
      });
      refresh();
    } while (again && !off && auth);
  } catch (e) { console.error(e); } finally { running = false; again = false; schedule(); }
}
const kick = () => { force = true; pump(); };

/* ---- signing in and the team. Each one gives back '' or the reason it was refused. ---- */
function leave() { // this device forgets everything it was shown; only what has not been sent, or was refused, stays
  const a = auth; if (!a) return;
  auth = null; keepTab(); clearTimeout(timer); off = false; fails = 0;
  if (parse(read(AUTH))?.token === a.token) drop(AUTH);
  if (!gone().includes(a.token)) write(GONE, JSON.stringify([...gone().slice(-19), a.token]));
  if (queue(a.user).length || lost(a.user).length) write(dataKey(a.user), JSON.stringify({ epoch: data(a.user).epoch, rev: 0, recs: {} }));
  else { drop(dataKey(a.user)); drop(atKey(a.user)); }
  refresh();
}
async function enter(d) { // a sign-in this tab already had is left alone: another tab may be using it
  ended = false; auth = { token: d.token, user: d.user, name: d.name, role: d.role }; keepTab(); write(AUTH, JSON.stringify(auth));
  write(dataKey(auth.user), JSON.stringify({ epoch: data(auth.user).epoch, rev: 0, recs: {}, check: true })); // ask for everything again
  const a = auth; await lane(a.user, () => sync(a, [])); // nothing is sent until this device has seen whether the list was started again
  refresh(); kick(); return auth ? '' : AGAIN;
}
export async function signIn(user, pin) {
  const r = await post('in', { user: String(user).trim().toLowerCase(), pin }, null, 15000);
  return r.status === 200 ? enter(r.d) : why(r);
}
// The owner's private link. The code leaves the address at once and is kept only in this page's memory.
let code = '';
function takeCode() {
  if (!location.hash.startsWith('#owner-')) return false;
  code = location.hash.slice(7); history.replaceState(null, '', location.pathname + location.search); return true;
}
export const owner = () => !!code;
export async function firstAdmin({ name, user, pin }) {
  if (!code) return 'Open your owner link again to do this.';
  const r = await post('owner', { code, name, user, pin }, null, 15000);
  if (r.status !== 200) return why(r);
  code = ''; return enter(r.d);
}
async function team(body) {
  const a = auth; if (!a) return AGAIN;
  const r = await lane(a.user, () => exchange(a, 'team', body));
  refresh(); return why(r);
}
export const addMember = ({ name, user, role, pin }) => team({ act: 'add', name, user, role, pin });
export const newPin = (t, pin) => team({ act: 'pin', user: t.user, pin });
export const removeMember = t => team({ act: 'remove', user: t.user });
export async function wipe() {
  const a = auth; if (!a) return AGAIN;
  const r = await lane(a.user, async () => {
    const before = [...keys(queueKey(a.user)), ...keys(lostKey(a.user))];
    const r = await exchange(a, 'wipe', { word: 'DELETE' });
    if (r.status === 200) before.forEach(drop);
    return r;
  });
  refresh(); return why(r);
}
// Something that has to happen now or not at all, so it is never saved to be sent later. Gives back '' or the reason it was refused.
async function now(ops, note = '') {
  const a = auth; if (!a) return AGAIN; const b = { id: uid(), at: Date.now(), ops, note };
  const r = await lane(a.user, () => sync(a, [...outgoing(a.user).slice(0, 99), b]));
  refresh(); pump(); return why(r) || r.d.refused?.find(x => x.id === b.id)?.why || '';
}
export const takeDesk = show => now([['desk', { take: true, ...(show ? { show } : {}) }]], 'Moved the raffle to this device');

/* ---- presenting: one window has the picture, the sound and the last word; every Admin can press ---- */
// show: this window's own mark while it presents, '' when it stops. Saved like any change, so it holds without internet.
export function present(show) {
  if (!auth || !isAdmin() || !here() || (S.desk?.show || '') === show) return;
  save([['desk', { device: DEVICE, by: auth.name, at: Date.now(), show }]]); refresh(); pump();
}
// A press for the device that presents. Gives back its answer, '' or the reason, or null when it says nothing. saw: what was on the stage when it was pressed.
export async function ask(act, args, saw, gone) {
  const id = uid(); asking++;
  try {
    const no = await now([['ask', { id, act, args, saw }]]); if (no) return no;
    for (const end = Date.now() + 6000; Date.now() < end; await new Promise(r => setTimeout(r, 60))) { const x = (S.reply || []).find(x => x.id === id); if (x) return x.no; if (gone()) return ''; if (!auth) return AGAIN; }
    return null;
  } finally { asking--; }
}
// The presses waiting for this device, oldest first. An old one is left alone: whoever pressed has given up on it.
export const asks = () => (here() ? (S.ask || []).filter(q => Date.now() + ahead - q.at < 6000 && !(S.reply || []).some(x => x.id === q.id)) : []);
export const reply = (id, no) => { if (auth) { save([['reply', { id, no, at: Date.now() }]]); refresh(); pump(); } };
export async function signOut() {
  const a = auth; if (!a) return '';
  const all = !queue(a.user).length; // with something still unsent this device may be in the middle of a draw, so it keeps the raffle
  leave(); await lane(a.user, () => post('out', all ? { device: DEVICE } : {}, a.token, 4000)); return '';
}

/* ---- what wakes it up ---- */
let soon = 0;
addEventListener('storage', e => {
  if (!auth) return;
  if (e.key === GONE) { if (gone().includes(auth.token)) leave(); return; }
  if (e.key && (!e.key.startsWith(dataKey(auth.user)) || e.key === atKey(auth.user))) return;
  clearTimeout(soon); soon = setTimeout(refresh, 0); // several keys change together
});
addEventListener('online', kick); addEventListener('pageshow', kick);
document.addEventListener('visibilitychange', () => (hidden() ? schedule() : kick()));
addEventListener('hashchange', () => { if (takeCode()) { shown = ''; refresh(); } if (following()) kick(); else schedule(); });
const touch = () => { const slept = Date.now() - touched > IDLE; touched = Date.now(); if (slept) kick(); };
addEventListener('pointerdown', touch); addEventListener('keydown', touch);

takeCode(); refresh(); pump();
