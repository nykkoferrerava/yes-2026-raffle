// The real net.js against the real server rules, in Node. A browser() has its own storage; a tab() in it has its own memory and tab id.
// Each tab's timers run 20 times faster, so the waits between tries take milliseconds. sound.js only notes what it was asked.
import test, { afterEach } from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url';
import { madeUp } from './names.mjs'; import * as R from '../site/js/rules.js'; import { handle } from '../server/core.mjs'; import { memory, OWNER } from '../server/local.mjs';

const js = path.join(path.dirname(fileURLToPath(import.meta.url)), '../site/js');
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(f, what = 'condition', ms = 6000) { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error('never happened: ' + what); await sleep(10); } }
globalThis.__tabs = [];

function server() {
  const db = memory(), sv = { db, down: false, sent: [], loseReply: 0, hang: 0, hold: null, log: [] };
  sv.fetch = async (url, o) => {
    const name = url.replace(/^.*api\//, ''), body = JSON.parse(o.body);
    if (sv.down) throw new TypeError('no internet');
    if (sv.hang > 0) { sv.hang--; return new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('aborted')))); }
    if (body.batches?.length) sv.sent.push(...body.batches.map(b => b.id));
    if (sv.hold) await sv.hold;
    const r = await handle({ path: name, method: o.method, body: o.body, token: (o.headers.authorization || '').replace(/^Bearer /, ''), ip: 'x' }, db, { ownerCode: OWNER });
    if (sv.loseReply > 0 && body.batches?.length) { sv.loseReply--; throw new TypeError('the reply was lost'); }
    sv.log.push([name, r.status, r.body]);
    return { ok: r.status === 200, status: r.status, json: async () => JSON.parse(JSON.stringify(r.body)) };
  };
  sv.people = () => Object.entries(db.look().recs).filter(([k, x]) => k.startsWith('people/') && x.v).map(([, x]) => x.v.name).sort();
  return sv;
}
function browser({ blocked = false } = {}) {
  const data = new Map(), tabs = new Set(), locks = new Map();
  const locksApi = { request: async (name, a, b) => { const f = b || a, before = locks.get(name) || Promise.resolve(); let free; locks.set(name, new Promise(r => (free = r))); await before; try { return await f(); } finally { free(); } } };
  return { data, tabs, locksApi, blocked };
}
const storage = (b, me) => {
  const bad = () => { if (b.blocked) throw new Error('blocked'); };
  const tell = key => b.tabs.forEach(t => t !== me && setTimeout(() => t.fire('storage', { key }), 0));
  return { getItem: k => (bad(), b.data.get(k) ?? null), setItem: (k, v) => { bad(); b.data.set(k, String(v)); tell(k); }, removeItem: k => { bad(); if (b.data.delete(k)) tell(k); }, key: i => (bad(), [...b.data.keys()][i] ?? null), get length() { bad(); return b.data.size; } };
};
let open = [];
async function tab(sv, b = browser(), { hash = '', skew = 0, session = new Map() } = {}) {
  const listeners = {}, timers = new Set(), t = { b, session, heard: [], dead: false };
  t.fire = (type, e = {}) => !t.dead && (listeners[type] || []).forEach(f => f(e));
  const listen = (type, f) => (listeners[type] ||= []).push(f);
  class Skewed extends Date { constructor(...a) { super(...(a.length ? a : [Date.now() + skew])); } static now() { return Date.now() + skew; } }
  t.location = { hash, pathname: '/', search: '' };
  t.env = {
    localStorage: storage(b, t), sessionStorage: { getItem: k => session.get(k) ?? null, setItem: (k, v) => session.set(k, String(v)), removeItem: k => session.delete(k) },
    addEventListener: listen, document: { visibilityState: 'visible', addEventListener: listen }, navigator: { locks: b.locksApi, onLine: true },
    fetch: (u, o) => (t.dead || t.down ? Promise.reject(new Error('closed')) : sv.fetch(u, o)), location: t.location, history: { replaceState: (_, __, url) => { t.location.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } },
    setTimeout: (f, ms = 0) => { const h = setTimeout(() => { timers.delete(h); !t.dead && f(); }, ms / 20); timers.add(h); return h; }, clearTimeout: h => { clearTimeout(h); timers.delete(h); }, Date: Skewed, sound: t.heard,
  };
  const n = __tabs.push(t.env) - 1, d = fs.mkdtempSync(path.join(os.tmpdir(), 'yesnet-')); dirs.push(d);
  const head = `const { ${Object.keys(t.env).filter(k => k !== 'sound').join(', ')} } = globalThis.__tabs[${n}]; const BroadcastChannel = undefined;\n`;
  for (const f of ['rules', 'spin', 'base', 'records', 'net', 'game']) fs.writeFileSync(path.join(d, f + '.js'), (['net', 'game'].includes(f) ? head : '') + fs.readFileSync(path.join(js, f + '.js'), 'utf8'));
  fs.writeFileSync(path.join(d, 'store.js'), "export * from './net.js';");
  fs.writeFileSync(path.join(d, 'sound.js'), `const h = (...a) => globalThis.__tabs[${n}].sound.push(a);
export const wake = () => {}, hush = () => h('hush'), spin = ms => h('spin', ms), chime = () => h('chime'), count = n => h('count', n), applause = () => h('applause');
export const say = t => { h('say', t); return Promise.resolve(); };`);
  fs.writeFileSync(path.join(d, 'package.json'), '{"type":"module"}');
  b.tabs.add(t);
  const load = f => import(pathToFileURL(path.join(d, f + '.js')).href);
  Object.assign(t, { st: await load('store'), game: await load('game'), R: await load('rules') });
  t.S = () => t.st.get(); t.close = () => { t.dead = true; timers.forEach(clearTimeout); b.tabs.delete(t); };
  open.push(t); return t;
}
const reload = (sv, t, o = {}) => { t.close(); return tab(sv, t.b, { session: t.session, ...o }); };
afterEach(() => { open.forEach(t => t.close()); open = []; });

const PIN = '123456';
async function site({ encoders = ['ana'] } = {}) {
  const sv = server(), boss = await tab(sv, browser(), { hash: '#owner-' + OWNER });
  assert.equal(await boss.st.firstAdmin({ name: 'Boss', user: 'boss', pin: PIN }), '');
  for (const u of encoders) assert.equal(await boss.st.addMember({ name: u.toUpperCase(), user: u, role: 'Encoder', pin: PIN }), '');
  return { sv, boss };
}
async function phone(sv, user = 'ana', b) { const t = await tab(sv, b); assert.equal(await t.st.signIn(user, PIN), ''); return t; }
const add = (t, name, purok = 'P1', group = 'BUK') => { const id = t.st.uid(); t.st.change(S => { S.people.push({ id, name, purok, group, by: t.st.me().name, u: t.st.me().user, at: t.env.Date.now() }); }, `Added ${name}`); return id; };
const listed = t => t.S().people.map(p => p.name).sort();

test('the owner link is taken out of the address at once and makes the first Admin', async () => {
  const sv = server(), t = await tab(sv, browser(), { hash: '#owner-' + OWNER });
  assert.equal(t.location.hash, ''); assert.equal(t.st.owner(), true); assert.equal(t.st.me(), null); assert.equal(t.st.online, true);
  assert.ok(![...t.b.data.values(), ...t.session.values()].some(v => v.includes(OWNER)), 'the code was stored');
  assert.equal(await t.st.firstAdmin({ name: 'Boss', user: 'boss', pin: PIN }), ''); assert.equal(t.st.isAdmin(), true); assert.equal(t.st.owner(), false); assert.equal(t.S().team.length, 1);
});
test('a wrong PIN and no internet give a reason', async () => {
  const { sv } = await site(), t = await tab(sv);
  assert.equal(await t.st.signIn('ana', '000000'), 'That username and PIN do not match.'); assert.equal(t.st.me(), null);
  sv.down = true; assert.match(await t.st.signIn('ana', PIN), /internet/);
});
test('change() is at once with no internet, survives a reload, and everything arrives once', async () => {
  const { sv } = await site(); let t = await phone(sv); sv.down = true;
  const id = add(t, 'Juan'); add(t, 'Maria'); assert.deepEqual(listed(t), ['Juan', 'Maria']); assert.equal(t.st.unsent(id), true); assert.equal(t.st.net().waiting, 2);
  await until(() => t.st.net().off, 'off');
  t = await reload(sv, t); assert.deepEqual(listed(t), ['Juan', 'Maria']); assert.equal(t.st.net().waiting, 2); assert.equal(t.st.me().user, 'ana');
  sv.down = false; await until(() => !t.st.net().waiting && !t.st.net().off, 'sent'); assert.deepEqual(sv.people(), ['Juan', 'Maria']); assert.equal(t.st.unsent(id), false); assert.deepEqual(listed(t), ['Juan', 'Maria']);
});
test('a reply that never comes back does not save a name twice', async () => {
  const { sv } = await site(), t = await phone(sv); sv.loseReply = 2; add(t, 'Juan');
  await until(() => !t.st.net().waiting, 'sent'); assert.deepEqual(sv.people(), ['Juan']); assert.deepEqual(t.st.net().lost, []); assert.deepEqual(listed(t), ['Juan']);
});
test('a request with no answer is given up after a while and tried again', async () => {
  const { sv } = await site(), t = await phone(sv); sv.hang = 1; add(t, 'Juan'); await until(() => !t.st.net().waiting, 'sent'); assert.deepEqual(sv.people(), ['Juan']);
});
test('names typed while a request is on its way are kept', async () => {
  const { sv } = await site(), t = await phone(sv); let free; sv.hold = new Promise(r => (free = r)); add(t, 'One'); await until(() => sv.sent.length, 'on its way'); add(t, 'Two'); assert.deepEqual(listed(t), ['One', 'Two']);
  sv.hold = null; free(); await until(() => !t.st.net().waiting, 'sent'); assert.deepEqual(sv.people(), ['One', 'Two']); assert.deepEqual(listed(t), ['One', 'Two']);
});
test('the same name on two phones: the second is undone, listed as lost, and that survives a reload', async () => {
  const { sv } = await site({ encoders: ['ana', 'ben'] }), a = await phone(sv); let b = await phone(sv, 'ben');
  add(a, 'Juan Cruz'); await until(() => !a.st.net().waiting, 'first'); sv.down = true; const id = add(b, 'juan  cruz', 'P2', 'KAD'); sv.down = false;
  await until(() => b.st.net().lost.length, 'refused'); assert.equal(b.st.net().lost[0].name, 'juan  cruz'); assert.equal(b.st.net().lost[0].purok, 'P2'); assert.match(b.st.net().lost[0].why, /Already on the list/);
  assert.deepEqual(listed(b), ['Juan Cruz']); assert.deepEqual(sv.people(), ['Juan Cruz']);
  b = await reload(sv, b); assert.equal(b.st.net().lost[0].id, id); b.st.forget(id); assert.deepEqual(b.st.net().lost, []); b = await reload(sv, b); assert.deepEqual(b.st.net().lost, []);
});
test('the list closed while a phone was cut off: the name lands in lost', async () => {
  const { sv, boss } = await site(), t = await phone(sv); sv.down = true; add(t, 'Late Name'); sv.down = false; sv.down = true;
  t.close(); sv.down = false; boss.st.change(S => { S.event.closed = true; }, 'Closed the list'); await until(() => !boss.st.net().waiting, 'closed');
  const u = await tab(sv, t.b, { session: t.session }); await until(() => u.st.net().lost.length, 'refused'); assert.equal(u.st.net().lost[0].name, 'Late Name'); assert.deepEqual(sv.people(), []); assert.deepEqual(listed(u), []);
});
test('signed out by the server: nothing unsent is lost, it goes when they sign in again', async () => {
  const { sv, boss } = await site(); let t = await phone(sv); sv.down = true; add(t, 'Juan'); t.close(); sv.down = false;
  assert.equal(await boss.st.newPin(boss.S().team.find(x => x.user === 'ana'), '999999'), '');
  t = await tab(sv, t.b, { session: t.session }); await until(() => !t.st.me(), 'signed out'); assert.deepEqual(listed(t), []); assert.deepEqual(sv.people(), []);
  assert.equal(await t.st.signIn('ana', '999999'), ''); await until(() => !t.st.net().waiting, 'sent'); assert.deepEqual(sv.people(), ['Juan']);
});
test('signing out clears this device, but keeps what was not sent until that person is back', async () => {
  const { sv } = await site({ encoders: ['ana', 'ben'] }), t = await phone(sv); add(t, 'Sent'); await until(() => !t.st.net().waiting, 'sent');
  await t.st.signOut(); assert.equal(t.st.me(), null); assert.deepEqual(listed(t), []); assert.ok(![...t.b.data.values()].some(v => v.includes('Sent')), 'the list stayed on the device');
  assert.equal(await t.st.signIn('ana', PIN), ''); sv.down = true; add(t, 'Unsent'); await t.st.signOut(); sv.down = false;
  assert.equal(await t.st.signIn('ben', PIN), ''); await sleep(300); assert.deepEqual(sv.people(), ['Sent']); assert.equal(t.st.net().waiting, 0);
  await t.st.signOut(); assert.equal(await t.st.signIn('ana', PIN), ''); await until(() => sv.people().length === 2, 'sent'); assert.equal(sv.db.look().recs && Object.values(sv.db.look().recs).find(x => x.v?.name === 'Unsent').v.by, 'ANA');
});
test('two windows of one browser share one copy and do not send twice', async () => {
  const { sv } = await site(), a = await phone(sv), b = await tab(sv, a.b); assert.equal(b.st.me().user, 'ana'); sv.down = true; add(a, 'From A'); add(b, 'From B');
  await until(() => a.S().people.length === 2 && b.S().people.length === 2, 'shared'); sv.sent.length = 0; sv.down = false;
  await until(() => !a.st.net().waiting && !b.st.net().waiting, 'sent'); await sleep(300); assert.deepEqual(sv.people(), ['From A', 'From B']); assert.equal(sv.sent.length, 2, 'sent twice');
});
test('two tabs can be two people', async () => {
  const { sv } = await site({ encoders: ['ana', 'ben'] }), a = await phone(sv), b = await phone(sv, 'ben', a.b);
  const a2 = await reload(sv, a), b2 = await reload(sv, b); assert.equal(a2.st.me().user, 'ana'); assert.equal(b2.st.me().user, 'ben');
  add(a2, 'By Ana'); add(b2, 'By Ben'); await until(() => sv.people().length === 2, 'both'); const by = Object.fromEntries(Object.values(sv.db.look().recs).filter(x => x.v?.purok).map(x => [x.v.name, x.v.by])); assert.deepEqual(by, { 'By Ana': 'ANA', 'By Ben': 'BEN' });
});
test('signing out in one window signs out the other window of the same sign-in', async () => {
  const { sv } = await site(), a = await phone(sv), b = await tab(sv, a.b); await a.st.signOut(); await until(() => !b.st.me(), 'other window');
});
test('a browser that blocks storage still works while the page is open', async () => {
  const { sv } = await site(), t = await phone(sv, 'ana', browser({ blocked: true })); assert.equal(t.st.isTemporary(), true); sv.down = true; add(t, 'Juan'); assert.deepEqual(listed(t), ['Juan']); sv.down = false; await until(() => sv.people().length === 1, 'sent');
});
test('the Admin sees names from a phone, and an Encoder gets no team, history or draws of their own making', async () => {
  const { sv, boss } = await site(), t = await phone(sv); add(t, 'Juan'); await until(() => listed(boss).length === 1, 'on the laptop'); assert.equal(boss.S().people[0].by, 'ANA'); assert.equal(t.S().team.length, 0); assert.equal(t.S().log.length, 0);
});
test('start again with nothing keeps only the Admin who asked; names not sent before it are listed, not brought back', async () => {
  const { sv, boss } = await site(); let t = await phone(sv); add(boss, 'Old'); await until(() => listed(t).length === 1, 'seen'); sv.down = true; add(t, 'Stale'); t.close(); sv.down = false;
  assert.equal(await boss.st.wipe(), ''); assert.equal(boss.st.me().user, 'boss'); assert.deepEqual(listed(boss), []); assert.equal(boss.S().team.length, 1);
  t = await tab(sv, t.b, { session: t.session }); await until(() => !t.st.me(), 'signed out');
  assert.equal(await boss.st.addMember({ name: 'ANA', user: 'ana', role: 'Encoder', pin: PIN }), ''); assert.equal(await t.st.signIn('ana', PIN), ''); await until(() => !t.st.net().waiting, 'settled'); await sleep(300);
  assert.deepEqual(sv.people(), []); assert.equal(t.st.net().lost[0].name, 'Stale');
});

/* ---- the raffle device ---- */
async function raffle({ skew = 0 } = {}) {
  const { sv, boss } = await site();
  boss.st.change(S => { S.event.secs = 30; for (const p of ['P1', 'P2']) for (let i = 0; i < 5; i++) S.people.push({ id: boss.st.uid(), name: `${p} name ${i}`, purok: p, group: 'BUK', by: 'Boss', u: 'boss', at: Date.now() }); });
  await until(() => !boss.st.net().waiting, 'names');
  const two = await tab(sv, browser(), { hash: '#run', skew }); assert.equal(await two.st.signIn('boss', PIN), '');
  return { sv, boss, two };
}
const spinTo = async t => { t.game.step(); t.game.step(); assert.equal(t.S().live.phase, 'run'); await until(() => t.S().live.phase === 'called' && t.S().live.until, 'timer'); };

const noise = t => t.heard.filter(h => h[0] !== 'hush').length;
test('nobody presents: the device that presses runs the raffle and sounds, and the next press on another device moves it there', async () => {
  const { sv, boss, two } = await raffle({ skew: 90000 });
  assert.equal(two.st.here(), true); await spinTo(boss); assert.equal(boss.st.here(), true);
  await until(() => two.S().live.phase === 'called' && two.S().live.until, 'follows'); assert.equal(two.st.here(), false); assert.equal(two.S().desk.by, 'Boss');
  const mine = boss.S().live.until - Date.now(), theirs = two.S().live.until - (Date.now() + 90000); assert.ok(Math.abs(mine - theirs) < 1500, `timer off by ${mine - theirs}`);
  await two.game.resume(); await sleep(800); assert.equal(noise(two), 0, 'the follower made a sound'); assert.equal(two.S().live.phase, 'called'); assert.equal(two.game.action().text, 'Present');
  assert.equal(await two.game.present(), ''); assert.equal(two.S().live.phase, 'given'); assert.equal(two.st.here(), true); assert.equal(two.heard.at(-1)[0], 'applause');
  await until(() => boss.S().live.phase === 'given' && !boss.st.here(), 'the first one hears'); const n = noise(boss); await sleep(400); assert.equal(noise(boss), n); assert.ok(!boss.heard.some(h => h[0] === 'applause'));
  assert.equal(onRecord(sv).length, 1); assert.equal(onRecord(sv)[0].status, 'given');
});
for (const [name, gap] of [['at once', 0], ['a moment apart', 25], ['the other way round', -25]]) test(`nobody presents and two Admins press Start, ${name}: one winner`, async () => {
  const { sv, boss, two } = await raffle(), three = await tab(sv, browser(), { hash: '#run' }); assert.equal(await three.st.signIn('boss', PIN), ''); boss.game.step(); await until(() => [two, three].every(t => t.S().live.phase === 'ready'), 'ready');
  const press = async (t, ms) => { await sleep(Math.max(0, ms)); return t.game.step(); }; await Promise.all([press(boss, gap), press(two, -gap), press(three, 0)]);
  await until(() => [boss, two, three].some(t => t.S().live.until), 'called'); await sleep(900); const all = [boss, two, three], D = sv.db.look().recs; assert.equal(onRecord(sv).length, 1, 'draws on record'); assert.equal(D.live.v.phase, 'called');
  assert.equal(all.filter(t => t.st.here()).length, 1); for (const t of all) { assert.equal(t.S().draws.length, 1); assert.equal(t.S().live.draw, D.live.v.draw); assert.deepEqual(t.st.net().lost, []); } assert.ok(all.filter(t => t.heard.some(h => h[0] === 'say')).length <= 1, 'one voice');
});
const presents = async o => { const r = await raffle(o); assert.equal(await r.boss.game.show(), ''); await until(() => r.two.game.presenter() === 'Boss', 'the other one knows who presents'); assert.ok(r.boss.game.presenting() && !r.two.game.presenting()); return r; };
test('one device presents: every press on another device is done there, with all the sound there', async () => {
  const { sv, boss, two } = await presents({ skew: 90000 }), same = p => until(() => boss.S().live.phase === p && two.S().live.phase === p, 'both ' + p);
  assert.equal(await two.game.step(), ''); await same('ready'); await two.game.step(); await same('run'); await until(() => two.S().live.phase === 'called' && two.S().live.until, 'called'); await sleep(750);
  assert.equal(await two.game.present(), ''); await same('given'); const id = two.S().live.draw; assert.match(await two.game.markGiven(id), /already changed/, 'the reason comes back');
  assert.equal(await two.game.putBack(id), ''); await until(() => !two.S().draws.length && !boss.S().draws.length, 'put back'); assert.equal(two.S().live.phase, 'standby');
  assert.equal(boss.st.here(), true); assert.equal(two.st.here(), false); assert.equal(noise(two), 0, 'the other device made a sound'); for (const x of ['spin', 'chime', 'say', 'applause']) assert.ok(boss.heard.some(h => h[0] === x), 'no ' + x);
  await until(() => !boss.st.net().waiting, 'sent'); assert.equal(sv.db.look().recs.desk.v.by, 'Boss');
});
test('two Admins press at the same moment: one spin, one draw, one result', async () => {
  const { sv, boss, two } = await presents(), three = await tab(sv, browser(), { hash: '#run' }); assert.equal(await three.st.signIn('boss', PIN), ''); boss.game.step(); await until(() => [two, three].every(t => t.S().live.phase === 'ready'), 'ready');
  const spins = () => boss.heard.filter(h => h[0] === 'spin').length; await Promise.all([two.game.step(), three.game.step(), two.game.step()]); await until(() => boss.S().live.until, 'called'); assert.equal(spins(), 1); await sleep(750);
  await until(() => [two, three].every(t => t.S().live.phase === 'called' && t.S().live.until), 'all see the claim'); await Promise.all([two.game.present(), three.game.present(), three.game.miss()]); await until(() => boss.S().live.phase === 'given', 'given'); await sleep(500);
  assert.equal(boss.S().live.phase, 'given', 'a second press must not go one step further'); assert.equal(boss.S().draws.length, 1); assert.equal(boss.heard.filter(h => h[0] === 'applause').length, 1); assert.equal(noise(two) + noise(three), 0);
});
test('two Admins press the button for the next step together: it goes one step, never two', async () => {
  const { sv, boss, two } = await presents(), three = await tab(sv, browser(), { hash: '#run' }); assert.equal(await three.st.signIn('boss', PIN), ''); await until(() => three.game.presenter(), 'knows who presents');
  await Promise.all([two.game.step(), three.game.step()]); await sleep(400); assert.equal(boss.S().live.phase, 'ready', 'the second press must not start a spin'); // from the event name
  await until(() => [two, three].every(t => t.S().live.phase === 'ready'), 'ready'); await two.game.step(); await until(() => boss.S().live.until, 'called'); await sleep(750); boss.game.present(); await until(() => [two, three].every(t => t.S().live.phase === 'given'), 'given');
  await Promise.all([two.game.step(), three.game.step()]); await sleep(400); assert.equal(boss.S().live.phase, 'ready', 'nor after a winner'); assert.equal(boss.S().draws.length, 1);
});
test('a press on the presenting device and one elsewhere at the same moment make one spin', async () => {
  const { boss, two } = await presents(); boss.game.step(); await until(() => two.S().live.phase === 'ready', 'ready'); const far = two.game.step(); boss.game.step(); await far; await until(() => boss.S().live.until, 'called'); assert.equal(boss.heard.filter(h => h[0] === 'spin').length, 1); assert.equal(boss.S().draws.length, 1);
});
test('the presenting device is cut off: the press is told so, another one can carry on, and it gets the raffle and the sound back when it returns', async () => {
  const { boss, two } = await presents(); boss.game.step(); await until(() => two.S().live.phase === 'ready', 'ready'); boss.down = true;
  assert.equal(await two.game.step(), two.game.SILENT); assert.equal(two.S().live.phase, 'ready'); assert.equal(await two.game.takeOver(), ''); assert.equal(two.st.here(), true); await two.game.step(); assert.equal(two.S().live.phase, 'run');
  boss.down = false; await until(() => !boss.st.here(), 'it hears'); assert.ok(!boss.game.presenting()); await until(() => two.S().live.phase === 'called' && two.S().live.until, 'called'); assert.equal(two.st.here(), true, 'not in the middle of a draw'); await sleep(750); await two.game.present();
  await until(() => boss.game.presenting() && !two.st.here(), 'it presents again'); assert.equal(boss.S().draws.length, 1);
});
test('presenting moves only when asked for, and ends when the screen is left', async () => {
  const { sv, boss, two } = await presents(); assert.equal(await two.game.show(), ''); assert.ok(!two.game.presenting() && boss.game.presenting(), 'opening a second screen takes nothing');
  assert.equal(await two.game.show(true), ''); assert.ok(two.game.presenting()); await until(() => !boss.game.presenting() && boss.game.presenter() === 'Boss', 'the first one hears'); await sleep(3600); assert.ok(two.game.presenting(), 'the first one does not take it back by itself');
  boss.game.unshow(); two.game.unshow(); await until(() => !sv.db.look().recs.desk.v.show && !boss.game.presenter(), 'nobody presents'); assert.equal(sv.db.look().recs.desk.v.device, two.S().desk.device);
});
for (const at of ['called', 'run']) test(`taking over in the middle of a ${at === 'run' ? 'spin' : 'claim'}: the new device carries on and the old one stops`, async () => {
  const { sv, boss, two } = await raffle(); boss.game.step(); boss.game.step(); if (at === 'called') await until(() => boss.S().live.until, 'timer');
  await until(() => two.S().live.phase === at, 'follows'); assert.equal(await two.st.takeDesk(), ''); assert.equal(two.st.here(), true); await two.game.resume();
  await until(() => !boss.st.here(), 'old one hears'); await until(() => two.S().live.phase === 'called' && two.S().live.until, 'carries on'); const n = boss.heard.length;
  await sleep(500); assert.equal(boss.heard.length, n, 'the old device still makes sound');
  two.game.present(); await sleep(50); if (two.S().live.phase !== 'given') { await sleep(800); two.game.present(); }
  await until(() => !two.st.net().waiting && boss.S().live.phase === 'given', 'seen by the old one'); const draws = Object.entries(sv.db.look().recs).filter(([k, x]) => k.startsWith('draws/') && x.v); assert.equal(draws.length, 1); assert.equal(draws[0][1].v.status, 'given');
});
test('a whole draw with no internet on the raffle laptop arrives once when it is back', async () => {
  const { sv, boss, two } = await raffle(); boss.game.step(); await until(() => !boss.st.net().waiting, 'desk'); sv.down = true;
  boss.game.step(); await until(() => boss.S().live.until, 'timer'); await sleep(800); boss.game.present(); assert.equal(boss.S().live.phase, 'given');
  sv.down = false; await until(() => !boss.st.net().waiting, 'sent'); assert.equal(boss.S().draws.length, 1); assert.equal(boss.S().live.phase, 'given'); await until(() => two.S().live.phase === 'given' && two.S().draws.length === 1, 'follower');
});
test('an Encoder never holds the winner, during a spin or after', async () => {
  const { sv, boss } = await raffle(), t = await phone(sv); boss.game.step(); boss.game.step(); const L = boss.S().live, name = boss.S().people.find(p => p.id === L.pick).name;
  await until(() => !boss.st.net().waiting, 'spin sent'); await sleep(400);
  assert.equal(t.S().live.phase, 'standby'); assert.equal(t.S().draws.length, 0); assert.ok(![...t.b.data.values()].some(v => v.includes(L.draw)));
  assert.ok(!sv.log.some(([n, , b]) => n === 'sync' && b.me?.role === 'Encoder' && (b.recs.live || Object.values(b.recs).some(v => v?.pick))), 'sent to an Encoder'); assert.ok(name);
});

test('an Admin with an old copy changes one setting and leaves the others alone', async () => {
  const { sv, boss } = await site(), two = await tab(sv); assert.equal(await two.st.signIn('boss', PIN), ''); let free; sv.down = true;
  two.st.change(S => { S.event.vol = 10; }, 'Volume'); two.close(); sv.down = false;
  boss.st.change(S => { S.event.closed = true; }, 'Closed the list'); await until(() => !boss.st.net().waiting, 'closed');
  const back = await tab(sv, two.b, { session: two.session }); await until(() => !back.st.net().waiting, 'sent');
  const e = sv.db.look().recs.event.v; assert.equal(e.closed, true, 'the list was opened again'); assert.equal(e.vol, 10); assert.equal(back.S().event.closed, true);
});
test('if the first news after signing in does not arrive, names from before a fresh start are still not sent', async () => {
  const { sv, boss } = await site(); let t = await phone(sv); sv.down = true; add(t, 'Stale'); t.close(); sv.down = false;
  assert.equal(await boss.st.wipe(), ''); assert.equal(await boss.st.addMember({ name: 'ANA', user: 'ana', role: 'Encoder', pin: PIN }), '');
  t = await tab(sv, t.b, { session: t.session }); await until(() => !t.st.me(), 'signed out');
  const real = sv.fetch; let fail = 1; sv.fetch = (u, o) => (u.endsWith('/sync') && fail-- > 0 ? Promise.reject(new Error('dropped')) : real(u, o));
  assert.equal(await t.st.signIn('ana', PIN), ''); await until(() => !t.st.net().waiting, 'settled'); await sleep(300); assert.deepEqual(sv.people(), []); assert.equal(t.st.net().lost[0]?.name, 'Stale');
});
test('taken away and taken back before the other device moved: the spin still finishes', async () => {
  const { boss, two } = await raffle(); boss.game.step(); boss.game.step(); await until(() => two.S().live.phase === 'run', 'follows');
  assert.equal(await two.st.takeDesk(), ''); await until(() => !boss.st.here(), 'old one hears'); assert.equal(await boss.st.takeDesk(), ''); await boss.game.resume();
  await until(() => boss.S().live.phase === 'called' && boss.S().live.until, 'finishes'); assert.equal(boss.S().draws.length, 1);
});

test('names keep their order once sent, so the wall does not reshuffle', async () => {
  const { boss } = await site(); boss.st.change(S => { S.people.push(...madeUp()); }, 'Test names'); const before = boss.S().people.map(p => p.name); assert.equal(before.length, 130);
  await until(() => !boss.st.net().waiting, 'sent'); assert.deepEqual(boss.S().people.map(p => p.name), before);
});
test('an answer with no news tells the pages nothing, so nothing is redrawn in the middle of a spin', async () => {
  const { sv, boss } = await site(); await sleep(400); let told = 0; boss.st.subscribe(() => told++); const n = sv.log.length; await sleep(600); assert.ok(sv.log.length > n, 'it stopped asking'); assert.equal(told, 0);
});

/* ---- two Admin devices ---- */
const hall = boss => { for (let i = 1; i <= 13; i++) for (const c of 'ABCDE') add(boss, `Person ${c} ${'abcdefghijklm'[i - 1]}`, 'P' + i); };
const second = async (sv, boss, n) => { assert.equal(await boss.st.addMember({ name: 'Second', user: 'second', role: 'Admin', pin: PIN }), ''); const t = await phone(sv, 'second'); await until(() => t.S().people.length === n, 'the list on the second device'); return t; };
const onRecord = sv => Object.entries(sv.db.look().recs).filter(([k, x]) => k.startsWith('draws/') && x.v).map(([, x]) => x.v);
const give = async t => { t.game.start(); await until(() => t.S().live.phase === 'called', 'called', 9000); await sleep(750); t.game.present(); };
for (const how of ['taken over', 'started by the other device']) test(`prizes given on a laptop without internet stay given, although the raffle was ${how} meanwhile`, async () => {
  const { sv, boss } = await site({ encoders: [] }); hall(boss); await until(() => sv.people().length === 65, 'the hall'); const other = await second(sv, boss, 65);
  if (how === 'taken over') { boss.game.ready('minor'); await until(() => sv.db.look().recs.desk, 'the raffle device'); boss.down = true; } else { boss.down = true; boss.game.ready('minor'); }
  await give(boss); if (how === 'taken over') assert.equal(await other.st.takeDesk(), ''); else { other.game.ready('minor'); await until(() => sv.db.look().recs.desk, 'the raffle device'); }
  boss.down = false; boss.fire('online'); await until(() => !boss.st.net().waiting, 'sent', 9000);
  assert.deepEqual(onRecord(sv).map(d => d.status), ['given']); assert.deepEqual(boss.S().draws.map(d => d.status), ['given']);
});
test('an Admin is told when a removal was not taken, and that the person is still on the list', async () => {
  const { sv, boss } = await site({ encoders: [] }); hall(boss); await until(() => sv.people().length === 65, 'the hall'); const other = await second(sv, boss, 65);
  const x = other.S().people[3]; other.down = true; other.st.change(S => { S.people = S.people.filter(p => p.id !== x.id); }, 'Removed ' + x.name);
  boss.game.ready('minor'); boss.game.start(); await until(() => onRecord(sv).length, 'a draw', 9000); other.down = false; other.fire('online'); await until(() => !other.st.net().waiting, 'sent', 9000);
  assert.ok(sv.people().includes(x.name)); assert.equal(other.st.net().lost.length, 1); assert.equal(other.st.net().lost[0].name, x.name); assert.equal(other.st.net().lost[0].old, `${x.name}, ${x.purok}, ${x.group}`); assert.match(other.st.net().lost[0].why, /another device/);
});
test('two Admins changing different prize numbers keep both, also when one is late', async () => {
  const { sv, boss } = await site({ encoders: [] }), other = await second(sv, boss, 0); other.down = true;
  other.st.change(S => { S.prizes[0].count.P2 = 3; }, 'P2'); assert.equal(other.S().prizes[0].count.P2, 3); assert.equal(other.S().prizes[0].count.P3, 2); assert.equal(other.S().prizes.length, boss.S().prizes.length);
  boss.st.change(S => { S.prizes[0].count.P1 = 4; }, 'P1'); await until(() => !boss.st.net().waiting, 'the first'); other.down = false; other.fire('online'); await until(() => !other.st.net().waiting, 'the second', 9000);
  for (const t of [boss, other]) await until(() => t.S().prizes[0].count.P1 === 4 && t.S().prizes[0].count.P2 === 3, 'both numbers', 9000);
});
test('while a refused name is held by this page alone, the warning about storage stays', async () => {
  const { sv } = await site(), a = await phone(sv), real = a.env.localStorage.setItem; a.env.localStorage.setItem = (k, v) => { if (String(v).length > 120) throw new Error('full'); real(k, v); };
  add(a, 'Juan Cruz'); await until(() => !a.st.net().waiting, 'sent'); add(a, 'juan cruz'); await until(() => a.st.net().lost.length, 'refused'); await sleep(200); assert.equal(a.st.isTemporary(), true);
});
test('a second Admin device follows the raffle every second, but one forgotten for hours goes quiet, and wakes when touched', async () => {
  const { sv, boss } = await site({ encoders: [] }); hall(boss); await until(() => sv.people().length === 65, 'the hall'); const other = await second(sv, boss, 65);
  boss.game.ready('minor'); await until(() => other.S().desk, 'the raffle device'); other.location.hash = '#run'; let n;
  const asked = async ms => { const from = sv.log.length; await sleep(ms); return sv.log.length - from; }; boss.close(); await sleep(100);
  n = await asked(1000); assert.ok(n >= 8, 'while the raffle is on it asks all the time: ' + n);
  const D = other.env.Date, on = by => { D.now = () => Date.now() + by; }; on(2 * 3600e3); n = await asked(1000); assert.ok(n >= 8, 'also after a two-hour break: ' + n);
  on(4 * 3600e3); await sleep(100); n = await asked(1000); assert.ok(n <= 3, 'forgotten for hours it hardly asks: ' + n);
  other.fire('pointerdown'); n = await asked(1000); assert.ok(n >= 8, 'touched, it follows again: ' + n);
});
test('when the raffle laptop signs out, another Admin just carries on, with nothing to take over', async () => {
  const { sv, boss, two } = await raffle(); await spinTo(boss); await sleep(750); boss.game.present(); await until(() => !boss.st.net().waiting && two.S().live.phase === 'given', 'given'); assert.equal(two.st.here(), false);
  await boss.st.signOut(); await until(() => two.st.here(), 'freed'); assert.ok(!two.game.action().take); assert.equal(two.game.next(), undefined); await until(() => sv.db.look().recs.desk.v, 'the other one runs it');
  await until(() => !two.st.net().waiting, 'sent'); assert.equal(two.st.here(), true); assert.equal(two.S().live.phase, 'ready'); assert.equal(onRecord(sv).length, 1); assert.equal(onRecord(sv)[0].status, 'given');
});

test('Grand Prize numbers: two Admins change different Puroks at once, both stay, and who can win follows on every device', async () => {
  const { sv, boss, two } = await raffle(), grand = t => t.S().prizes.find(p => p.id === 'grand').count, can = t => R.pool(t.S(), 'grand').length; const all = can(boss); assert.equal(all, boss.S().people.length); assert.equal(Object.keys(grand(boss)).length, 13);
  boss.st.change(S => { R.prize(S, 'grand').count.P1 = 0; }, 'Grand P1'); two.st.change(S => { R.prize(S, 'grand').count.P2 = 3; }, 'Grand P2'); const p1 = boss.S().people.filter(p => p.purok === 'P1').length; assert.ok(p1); assert.equal(can(boss), all - p1, 'at once on the device that changed it');
  for (const t of [boss, two]) { await until(() => grand(t).P1 === 0 && grand(t).P2 === 3, 'both numbers'); assert.equal(can(t), all - p1); assert.equal(R.progress(t.S(), 'grand').total, 14); }
  await until(() => !boss.st.net().waiting && !two.st.net().waiting, 'sent'); assert.equal(sv.db.look().recs.prizes.v.find(p => p.id === 'grand').count.P2, 3);
});

/* ---- a phone runs the raffle, a laptop shows it ---- */
test('with another Admin device watching, every spin starts and stops at the same moment on both', async () => {
  const { sv, boss, two } = await raffle({ skew: 90000 }); boss.game.step(); await until(() => boss.st.watched() && two.S().live.phase === 'ready', 'the laptop is noticed');
  const real = sv.fetch; sv.fetch = async (...a) => { await sleep(60); const r = await real(...a); await sleep(5); return r; }; // slower on the way there than back, as phones are
  const t0 = Date.now(); boss.game.step(); const L = boss.S().live; assert.equal(L.phase, 'run'); assert.ok(L.at - t0 >= 1400 && L.at - t0 <= 1700, `starts ${L.at - t0} ms after the press`);
  await until(() => two.S().live.phase === 'run', 'heard'); assert.ok(Date.now() < L.at, 'heard before it starts'); const apart = two.S().live.at - 90000 - L.at; assert.ok(Math.abs(apart) < 80, `apart by ${apart} ms`);
  await until(() => boss.S().live.phase === 'called', 'called'); assert.ok(!boss.heard.slice(0, boss.heard.findIndex(h => h[0] === 'chime')).some(h => h[0] === 'hush'));
});
test('with nobody else watching the spin starts at the press, as before', async () => {
  const { sv, boss } = await site({ encoders: [] }); hall(boss); await until(() => sv.people().length === 65, 'the hall'); boss.location.hash = '#run'; boss.game.ready('minor'); await sleep(400); assert.equal(boss.st.watched(), false);
  const t0 = Date.now(); boss.game.start(); assert.ok(boss.S().live.at - t0 < 50); assert.deepEqual(boss.heard.at(-1), ['spin', 5000]);
});
