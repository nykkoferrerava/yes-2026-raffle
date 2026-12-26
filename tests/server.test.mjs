// The server's rules, asked the way a changed page would ask them: raw requests, anything in them.
import test from 'node:test'; import assert from 'node:assert/strict'; import { randomBytes } from 'node:crypto';
import { handle } from '../server/core.mjs'; import { memory, OWNER } from '../server/local.mjs';
import { fresh } from '../site/js/base.js'; import { assemble } from '../site/js/records.js'; import * as R from '../site/js/rules.js'; const { defaultPrizes } = R;

const hex = () => randomBytes(8).toString('hex');
async function site(opts) {
  const db = memory(opts), env = { ownerCode: OWNER };
  const raw = (name, body, token, ip = '1.1.1.1', method = 'POST') => handle({ path: name, method, body, token, ip }, db, env);
  const call = (name, body = {}, token, ip) => raw(name, JSON.stringify(body), token, ip);
  const owner = async (user = 'boss', pin = '111111', name = 'Boss') => (await call('owner', { code: OWNER, name, user, pin })).body;
  const boss = await owner();
  const member = async (user, role = 'Encoder', pin = '222222', name = user.toUpperCase()) => {
    const r = await call('team', { act: 'add', user, name, role, pin }, boss.token); assert.equal(r.status, 200, r.body.why);
    return (await call('in', { user, pin })).body;
  };
  return { db, raw, call, owner, member, boss };
}
const DEV = 'aaaaaaaaaaaaaaaa', DEV2 = 'bbbbbbbbbbbbbbbb';
const batch = (ops, note = 'x', id = hex()) => ({ id, at: Date.now(), ops, note });
const send = (s, who, batches, extra = {}) => s.call('sync', { device: DEV, now: Date.now(), batches, ...extra }, who?.token);
const one = async (s, who, ops, extra) => { const r = await send(s, who, [batch(ops)], extra); assert.equal(r.status, 200, r.body.why); return r.body.refused[0]?.why || ''; };
const person = (name, extra = {}, pid = hex()) => [`people/${pid}`, { id: pid, name, purok: 'P1', group: 'BUK', at: Date.now(), ...extra }];
const draw = (p, status = 'called', did = hex(), extra = {}) => [`draws/${did}`, { id: did, person: p[1].id, cat: 'minor', key: 'P1', at: Date.now(), status, ...extra }];
const all = async (s, who) => (await s.call('sync', {}, who.token)).body.recs;
const kinds = (recs, k) => Object.entries(recs).filter(([key]) => key.startsWith(k + '/'));

/* ---- signing in ---- */
test('sign-in gives a working token; the database keeps no PIN and no token', async () => {
  const s = await site(), e = await s.member('ann');
  assert.equal(e.role, 'Encoder'); assert.equal((await s.call('sync', {}, e.token)).status, 200);
  const text = JSON.stringify(s.db.look()); assert.ok(!text.includes(e.token)); assert.ok(!text.includes('222222'));
});
test('a wrong PIN and an unknown username get the same answer, also once locked', async () => {
  const s = await site(); await s.member('ann');
  const run = async user => { const out = []; for (let i = 0; i < 6; i++) { const r = await s.call('in', { user, pin: '000000' }, '', '9.9.9.9'); out.push([r.status, r.body.why]); } return out; };
  const known = await run('ann');
  assert.deepEqual(known.map(x => x[0]), [403, 403, 403, 403, 403, 429]);
  assert.deepEqual(await run('nobody1'), known); assert.deepEqual(await run('nobody2'), known);
});
test('five wrong tries lock that username on that connection only, and end nobody\'s sign-in', async () => {
  const s = await site(), ann = await s.member('ann'); await s.member('ben');
  for (let i = 0; i < 5; i++) await s.call('in', { user: 'ann', pin: '000000' }, '', '9.9.9.9');
  assert.equal((await s.call('in', { user: 'ann', pin: '222222' }, '', '9.9.9.9')).status, 429);
  assert.equal((await s.call('in', { user: 'ben', pin: '222222' }, '', '9.9.9.9')).status, 200);
  assert.equal((await s.call('in', { user: 'ann', pin: '222222' }, '', '8.8.8.8')).status, 200);
  assert.equal((await s.call('sync', {}, ann.token)).status, 200);
});
test('many guesses sent at the same moment do not get past the lock', async () => {
  const s = await site({ wait: 5 }); await s.member('ann');
  const r = await Promise.all(Array.from({ length: 40 }, (_, i) => s.call('in', { user: 'ann', pin: String(300000 + i) }, '', '9.9.9.9')));
  assert.ok(r.filter(x => x.status === 403).length <= 5, 'guesses checked: ' + r.filter(x => x.status === 403).length);
});
test('guessing made-up usernames can not fill the database or push out a real lock', async () => {
  const s = await site(); await s.member('ann');
  for (let i = 0; i < 5; i++) await s.call('in', { user: 'ann', pin: '000000' }, '', '9.9.9.9');
  const { doc, etag } = await s.db.read('auth'); for (let i = 0; i < 3000; i++) doc.locks['l:x' + i + '|a'] = { n: 1, until: Date.now() + 3e5 }; await s.db.write(doc, etag, 'auth');
  await s.call('in', { user: 'zed', pin: '000000' });
  assert.ok(Object.keys(s.db.look('auth').locks).length <= 2000);
  assert.equal((await s.call('in', { user: 'ann', pin: '222222' }, '', '9.9.9.9')).status, 429);
});
test('owner link: first Admin, a new PIN for that Admin later, never without the right code', async () => {
  const s = await site(); assert.equal(s.boss.role, 'Admin');
  for (const code of [undefined, '', 'wrong', OWNER + 'x']) assert.equal((await s.call('owner', { code, name: 'X', user: 'evil', pin: '123456' })).status, 403);
  const noCode = await handle({ path: 'owner', method: 'POST', body: JSON.stringify({ code: '', name: 'X', user: 'evil', pin: '123456' }) }, s.db, {}); assert.equal(noCode.status, 403);
  const again = await s.owner('boss', '999999');
  assert.equal((await s.call('sync', {}, s.boss.token)).status, 401); assert.equal((await s.call('sync', {}, again.token)).status, 200);
  assert.equal((await s.call('in', { user: 'boss', pin: '111111' })).status, 403);
  assert.equal(kinds(await all(s, again), 'team').length, 1);
});
test('a new PIN or removal ends that person\'s sign-ins and nobody else\'s', async () => {
  const s = await site(), a = await s.member('ann'), b = await s.member('ben');
  await s.call('team', { act: 'pin', user: 'ann', pin: '333333' }, s.boss.token);
  assert.equal((await s.call('sync', {}, a.token)).status, 401); assert.equal((await s.call('sync', {}, b.token)).status, 200);
  await s.call('team', { act: 'remove', user: 'ben' }, s.boss.token);
  assert.equal((await s.call('sync', {}, b.token)).status, 401); assert.equal((await s.call('in', { user: 'ben', pin: '222222' })).status, 403);
  assert.equal((await s.call('team', { act: 'remove', user: 'boss' }, s.boss.token)).status, 409);
});
test('sign out ends that sign-in', async () => {
  const s = await site(); assert.equal((await s.call('out', {}, s.boss.token)).status, 200);
  assert.equal((await s.call('sync', {}, s.boss.token)).status, 401);
});
test('signing out on the raffle device frees the raffle, but not in the middle of a draw and not from another device', async () => {
  const s = await site(), other = await s.member('second', 'Admin'), desk = async () => (await all(s, other)).desk, inAgain = async () => (await s.call('in', { user: 'boss', pin: '111111' })).body;
  let who = s.boss; await one(s, who, [['live', { phase: 'ready', cat: 'minor' }]]); assert.equal((await desk()).device, DEV);
  await s.call('out', { device: DEV2 }, who.token); assert.equal((await desk()).device, DEV, 'another browser signed out'); who = await inAgain();
  for (const phase of ['run', 'called']) { await one(s, who, [['live', { phase, cat: 'minor' }]]); await s.call('out', { device: DEV }, who.token); assert.equal((await desk())?.device, DEV, 'in the middle: ' + phase); who = await inAgain(); }
  await one(s, who, [['live', { phase: 'given', cat: 'minor' }]]); await s.call('out', { device: DEV }, who.token); assert.equal(await desk(), undefined);
  await one(s, other, [['live', { phase: 'ready', cat: 'minor' }]], { device: DEV2 }); const r = await all(s, other); assert.equal(r.desk.device, DEV2); assert.equal(r.live.phase, 'ready');
});

/* ---- roles ---- */
test('an Encoder is refused everything only Admins do', async () => {
  const s = await site(), e = await s.member('ann'), other = await s.member('ben'), p = person('Juan Cruz'), mine = person('Ana Reyes');
  assert.equal(await one(s, other, [p]), ''); assert.equal(await one(s, e, [mine]), '');
  const before = s.db.look().recs;
  const tries = {
    event: [['event', { closed: false, name: 'Mine' }]], prizes: [['prizes', fresh().prizes]], live: [['live', { phase: 'ready', cat: 'minor' }]],
    desk: [['desk', { take: true }]], draw: [draw(mine, 'given')], 'draw removal': [[`draws/${hex()}`, null]], 'name removal': [[mine[0], null]],
    'other name': [[p[0], { ...p[1], name: 'Changed' }]], team: [['team/ann', { role: 'Admin' }]], pin: [['pin/boss', { salt: 'a', hash: 'b' }]], log: [['log/abcdefgh', { what: 'x' }]],
    'sneaky key': [[p[0] + '/x', p[1]]], 'mixed batch': [person('Good Name'), ['event', { closed: true }]],
  };
  for (const [name, ops] of Object.entries(tries)) assert.notEqual(await one(s, e, ops), '', name);
  assert.deepEqual(s.db.look().recs, before);
  for (const act of ['add', 'pin', 'remove']) assert.equal((await s.call('team', { act, user: 'boss', name: 'x', role: 'Admin', pin: '123456' }, e.token)).status, 403, act);
  assert.equal((await s.call('wipe', { word: 'DELETE' }, e.token)).status, 403);
});
test('prize numbers left out of a change keep what they were, not what a new site starts with', async () => {
  const s = await site(), set = fresh().prizes, minor = set.find(p => p.id === 'minor'), other = set.find(p => p.count && p.id !== 'minor'), key = Object.keys(minor.count)[0];
  assert.equal(await one(s, s.boss, [['prizes', set.map(p => (p === minor ? { ...p, count: { ...p.count, [key]: 5 } } : p))]]), '');
  assert.equal(await one(s, s.boss, [['prizes', [other]]]), '');
  assert.equal((await all(s, s.boss)).prizes.find(p => p.id === 'minor').count[key], 5);
});
test('a page from before the change can still offer its 130 practice names: none of them gets in', async () => {
  const s = await site(), real = person('Juan Cruz'), old = person('Made Up', { practice: true, by: 'Practice', u: '' }); assert.equal(await one(s, s.boss, [old, real]), ''); const recs = await all(s, s.boss);
  assert.deepEqual(kinds(recs, 'people').map(([, p]) => p.name), ['Juan Cruz']);
});
test('forged who-and-when fields are ignored', async () => {
  const s = await site(), e = await s.member('ann'), p = person('Juan Cruz', { by: 'Boss', u: 'boss', at: Date.now() + 1e9, extra: 1 });
  assert.equal(await one(s, e, [p]), '');
  const x = (await all(s, s.boss))[p[0]];
  assert.equal(x.by, 'ANN'); assert.equal(x.u, 'ann'); assert.ok(x.at <= Date.now()); assert.ok(!('extra' in x));
  assert.equal(await one(s, e, [[p[0], { ...p[1], name: 'Juan D Cruz' }]]), '', 'can still fix their own');
  const old = person('Old One', { at: 1 }); await one(s, e, [old]); assert.ok((await all(s, e))[old[0]].at > Date.now() - 15 * 86400e3);
});
test('a closed list and a drawn person can not be changed by an Encoder', async () => {
  const s = await site(), e = await s.member('ann'), p = person('Juan Cruz');
  await one(s, e, [p]); assert.equal(await one(s, s.boss, [draw(p, 'given')]), '');
  assert.match(await one(s, e, [[p[0], { ...p[1], name: 'Juan C' }]]), /drawn/);
  assert.match(await one(s, s.boss, [[p[0], null]]), /drawn/);
  assert.match(await one(s, s.boss, [[p[0], { ...p[1], purok: 'P2' }]]), /drawn/);
  assert.equal(await one(s, s.boss, [['event', { closed: true }]]), '');
  assert.match(await one(s, e, [person('Late Name')]), /closed/);
  assert.equal(await one(s, s.boss, [person('Late Name')]), '');
});
test('an Encoder\'s reply never holds PINs, team, history, the screen, the raffle device or results', async () => {
  const s = await site(), e = await s.member('ann'), p = person('Juan Cruz'), q = person('Ana Reyes');
  const first = (await s.call('sync', {}, e.token)).body;
  await one(s, e, [p, q]);
  const did = hex();
  await one(s, s.boss, [['desk', {}], ['live', { phase: 'called', pick: p[1].id, draw: did }], draw(p, 'called', did)]);
  const onScreen = (await s.call('sync', {}, e.token)).body;
  assert.equal(kinds(onScreen.recs, 'draws').length, 0, 'the draw on screen');
  await one(s, s.boss, [draw(p, 'given', did, { back: false, done: Date.now() })]);
  await s.member('zed'); await s.call('team', { act: 'remove', user: 'zed' }, s.boss.token);
  for (const body of [(await s.call('sync', {}, e.token)).body, (await s.call('sync', { epoch: first.epoch, since: first.rev }, e.token)).body, (await s.call('sync', { epoch: first.epoch, since: 1 }, e.token)).body]) {
    for (const k of Object.keys(body.recs)) assert.match(k, /^(event$|people\/|draws\/)/);
    for (const [, v] of kinds(body.recs, 'draws')) assert.deepEqual(Object.keys(v).sort(), ['at', 'id', 'person']);
  }
  await one(s, s.boss, [[`draws/${did}`, null]]);
  assert.equal((await s.call('sync', { epoch: first.epoch, since: first.rev }, e.token)).body.recs[`draws/${did}`], null, 'a put back draw is told');
});

/* ---- names ---- */
test('the same name typed by two people: the first is kept, the second is told who', async () => {
  const s = await site(), a = await s.member('ann'), b = await s.member('ben');
  assert.equal(await one(s, a, [person('Juan Dela Cruz')]), '');
  assert.match(await one(s, b, [person('  juan  dela cruz. ')]), /added by ANN/);
  assert.equal(kinds(await all(s, s.boss), 'people').length, 1);
  assert.match(await one(s, s.boss, [person('Twin'), person('TWIN'), person('c'), person('d'), person('e')]), /Twin/i);
  assert.equal(kinds(await all(s, s.boss), 'people').length, 1);
});
test('sending a batch again after a lost reply changes nothing, even much later', async () => {
  const s = await site(), e = await s.member('ann'), b = batch([person('Juan Cruz')]);
  await send(s, e, [b]);
  const many = Array.from({ length: 700 }, (_, i) => batch([person('Name ' + i)]));
  for (let i = 0; i < many.length; i += 100) await send(s, e, many.slice(i, i + 100));
  await one(s, s.boss, [[b.ops[0][0], { ...b.ops[0][1], name: 'Juan Cruz Jr' }]]);
  const before = s.db.look(); const r = (await send(s, e, [b])).body;
  assert.deepEqual(r.done, [b.id]); assert.deepEqual(r.refused, []); assert.deepEqual(s.db.look(), before);
});
test('a batch is saved whole or not at all, and the others in the request still go', async () => {
  const s = await site(), e = await s.member('ann');
  const good = batch([person('One')]), bad = batch([person('Two'), person('Three', { purok: 'P99' })]), after = batch([person('Four')]);
  const r = (await send(s, e, [good, bad, after])).body;
  assert.deepEqual(r.done, [good.id, after.id]); assert.equal(r.refused[0].id, bad.id);
  assert.deepEqual(kinds(await all(s, e), 'people').map(x => x[1].name).sort(), ['Four', 'One']);
});
test('ten people adding thirty names each at once lose none and save none twice', async () => {
  const s = await site({ wait: 4 }), crew = []; for (let i = 0; i < 10; i++) crew.push(await s.member('enc' + i));
  let busy = 0;
  await Promise.all(crew.map(async (e, i) => {
    for (let j = 0; j < 30; j++) {
      const b = batch([person(`Person ${i} ${j}`)]);
      for (;;) { const r = await send(s, e, [b]); if (r.status === 503) { busy++; continue; } assert.equal(r.status, 200, r.body.why); assert.deepEqual(r.body.refused, []); break; }
    }
  }));
  const names = kinds(await all(s, s.boss), 'people').map(x => x[1].name);
  assert.equal(names.length, 300); assert.equal(new Set(names).size, 300);
  console.log('  busy answers retried:', busy);
});
test('the history says what an Encoder really did, not what their page claims', async () => {
  const s = await site(), e = await s.member('ann');
  await send(s, e, [batch([person('Juan Cruz')], 'Gave a Grand Prize to Juan Cruz'), batch([], 'Cleared every draw')]);
  const log = kinds(await all(s, s.boss), 'log').map(x => x[1].what);
  assert.ok(log.includes('Added Juan Cruz, P1, BUK')); assert.ok(!log.some(w => /Grand|Cleared/.test(w)));
});

/* ---- the raffle device and clocks ---- */
test('only the raffle device sets the screen; a new draw is always kept; take over with take', async () => {
  const s = await site(), p = person('Juan Cruz'), q = person('Ana Reyes'), d1 = hex(), d2 = hex();
  await one(s, s.boss, [p, q]);
  await one(s, s.boss, [['live', { phase: 'ready', cat: 'minor' }]]);
  let r = await all(s, s.boss); assert.equal(r.desk.device, DEV, 'the first to move the stage runs it');
  await one(s, s.boss, [draw(p, 'called', d1)]);
  const other = { device: DEV2 };
  assert.equal(await one(s, s.boss, [['live', { phase: 'standby' }]], other), '');
  assert.equal((await all(s, s.boss)).live.phase, 'ready');
  assert.equal(await one(s, s.boss, [draw(p, 'missed', d1)], other), ''); assert.equal((await all(s, s.boss))[`draws/${d1}`].status, 'called');
  assert.match(await one(s, s.boss, [[`draws/${d1}`, null]], other), /another device/);
  assert.equal(await one(s, s.boss, [draw(q, 'given', d2)], other), ''); assert.ok((await all(s, s.boss))[`draws/${d2}`], 'a draw the hall saw is kept');
  await one(s, s.boss, [['desk', { take: false }]], other); assert.equal((await all(s, s.boss)).desk.device, DEV);
  await one(s, s.boss, [['desk', { take: true }], ['live', { phase: 'standby' }]], other);
  r = await all(s, s.boss); assert.equal(r.desk.device, DEV2); assert.equal(r.live.phase, 'standby');
});
test('clearing draws before anyone has run the raffle does not claim the raffle device', async () => {
  const s = await site(); await one(s, s.boss, [['live', { phase: 'standby' }]]);
  assert.equal((await all(s, s.boss)).desk, undefined);
});
test('times from a device with a wrong clock are moved onto the server\'s clock', async () => {
  const s = await site(), slow = Date.now() - 3600e3, p = person('Juan Cruz', { at: slow - 5000 });
  const r = await s.call('sync', { device: DEV, now: slow, batches: [{ id: hex(), at: slow, ops: [p, ['live', { phase: 'called', at: slow, until: slow + 20000, since: slow }]], note: '' }] }, s.boss.token);
  const x = r.body.recs, near = (a, b) => assert.ok(Math.abs(a - b) < 3000, `${a - b}`);
  near(x.live.until, Date.now() + 20000); near(x.live.at, Date.now()); near(x[p[0]].at, Date.now() - 5000); assert.ok(x[p[0]].at <= r.body.now);
});
test('a slow line does not move the times of the raffle, once a device knows the server\'s clock', async () => {
  const s = await site(), at = Date.now() + 1500; // this request was 800 ms on its way, from a device whose clock is right
  const r = await s.call('sync', { device: DEV, now: Date.now() - 800, ahead: 0, batches: [batch([['live', { phase: 'run', cat: 'minor', at }]])] }, s.boss.token);
  assert.equal(r.body.recs.live.at, at); assert.ok(Math.abs(r.body.now - Date.now()) < 200); assert.ok(r.body.took >= 0);
  const odd = await s.call('sync', { device: DEV, now: Date.now(), ahead: 9e9, batches: [batch([['live', { phase: 'run', cat: 'minor', at }]])] }, s.boss.token); assert.ok(Math.abs(odd.body.recs.live.at - at) < 200, 'an impossible clock is not believed');
  const jumped = await s.call('sync', { device: DEV, now: Date.now(), ahead: 3000, batches: [batch([['live', { phase: 'called', cat: 'minor', until: at }]])] }, s.boss.token); assert.ok(Math.abs(jumped.body.recs.live.until - at) < 200, 'its clock was changed since it last asked: the message would have arrived before it was sent');
});
test('an Admin device with the raffle open is noted, without a write each time it asks, and Encoders hear nothing of it', async () => {
  const s = await site(), e = await s.member('ann'), write = s.db.write; let n = 0; s.db.write = (...a) => { n++; return write.apply(s.db, a); };
  const r = await s.call('sync', { device: DEV, watch: true }, s.boss.token); assert.deepEqual(Object.keys(r.body.recs.watch), [DEV]); assert.equal(n, 1);
  for (let i = 0; i < 5; i++) await s.call('sync', { device: DEV, watch: true }, s.boss.token); assert.equal(n, 1, 'one write is enough for a while');
  await s.call('sync', { device: DEV2, watch: true }, s.boss.token); assert.deepEqual(Object.keys((await all(s, s.boss)).watch).sort(), [DEV, DEV2]);
  await s.call('sync', { device: 'cccccccccccccccc', watch: true }, e.token); assert.deepEqual(Object.keys((await all(s, s.boss)).watch).sort(), [DEV, DEV2]); assert.equal((await all(s, e)).watch, undefined);
});
test('a press for the presenting device: only from Admins, only while one presents, only known presses, and Encoders hear nothing of it', async () => {
  const s = await site(), e = await s.member('ann'), press = (o = {}) => ['ask', { id: 'press00000000001', act: 'step', args: [], saw: 'ready|minor|', ...o }];
  assert.match(await one(s, s.boss, [press()], { device: DEV2 }), /Nobody is presenting/); assert.equal(await one(s, s.boss, [['desk', { take: true, show: 'window0000000001' }]], { device: DEV }), '');
  assert.ok(await one(s, e, [press()], { device: DEV2 })); assert.ok(await one(s, e, [['reply', { id: 'press00000000001', no: '' }]], { device: DEV2 })); for (const bad of [{ act: 'start' }, { act: 'constructor' }, { args: 'x' }, { args: [{}] }, { args: ['x'.repeat(41)] }, { id: 'x' }]) assert.ok(await one(s, s.boss, [press(bad)], { device: DEV2 }), JSON.stringify(bad));
  assert.equal((await all(s, s.boss)).ask, undefined, 'nothing of those was kept'); assert.equal(await one(s, s.boss, [press()], { device: DEV2 }), ''); const q = (await all(s, s.boss)).ask; assert.equal(q.length, 1); assert.equal(q[0].by, 'Boss'); assert.equal(q[0].act, 'step');
  await one(s, s.boss, [['reply', { id: q[0].id, no: '' }]], { device: DEV2 }); assert.equal((await all(s, s.boss)).reply, undefined, 'only the presenting device answers'); await one(s, s.boss, [['reply', { id: q[0].id, no: 'x'.repeat(500) }]], { device: DEV }); assert.equal((await all(s, s.boss)).reply[0].no.length, 160);
  const seen = await all(s, e); for (const k of ['desk', 'ask', 'reply', 'watch', 'live']) assert.equal(seen[k], undefined, k);
  for (let i = 0; i < 30; i++) await one(s, s.boss, [press({ id: 'press000000001' + String(i).padStart(2, '0') })], { device: DEV2 }); assert.ok((await all(s, s.boss)).ask.length <= 10, 'the list stays short');
  await one(s, s.boss, [['desk', { show: '' }]], { device: DEV2 }); assert.ok((await all(s, s.boss)).desk.show, 'another device cannot end it'); await one(s, s.boss, [['desk', { show: '' }]], { device: DEV }); assert.equal((await all(s, s.boss)).desk.show, undefined); assert.equal((await all(s, s.boss)).desk.device, DEV);
});
/* ---- the Grand Prize goes by Purok ---- */
const count = async (s, who, cat) => { const S = assemble(await all(s, who)); return S.prizes.find(p => p.id === cat).count; };
test('numbers saved when the Grand Prize went by Group: one for each Purok now, and every number can be changed', async () => {
  const s = await site(), old = defaultPrizes().map(p => (p.id === 'grand' ? { ...p, by: 'group', count: { BUK: 4, KAD: 3, BIN: 3, PNK: 3 } } : p)); old[0].count.P2 = 7;
  assert.equal(await one(s, s.boss, [['prizes', []]]), ''); const { doc, etag } = await s.db.read(); doc.recs.prizes.v = old; assert.ok(await s.db.write(doc, etag)); /* as it was saved before the change */ assert.deepEqual(await count(s, s.boss, 'grand'), defaultPrizes()[2].count); assert.equal((await count(s, s.boss, 'minor')).P2, 7);
  assert.equal(await one(s, s.boss, [['prizes', [{ id: 'grand', count: { P7: 4 } }]]]), ''); const g = await count(s, s.boss, 'grand'); assert.equal(g.P7, 4); assert.equal(g.P6, 1); assert.equal(Object.keys(g).length, 13); assert.equal((await count(s, s.boss, 'minor')).P2, 7);
  assert.equal(s.db.look().recs.prizes.v.find(p => p.id === 'grand').by, 'purok');
});
test('a prize number stays between the winners already drawn and the most, whoever sends it', async () => {
  const s = await site(), a = person('Ana One'), b = person('Ben Two'); await one(s, s.boss, [a, b]); await one(s, s.boss, [draw(a, 'given'), draw(b, 'given')]);
  for (const [n, want] of [[0, 2], [1, 2], [3, 3], [50, 50], [51, 50], [-1, 50], [2.5, 50], ['4', 50], [null, 50]]) { await one(s, s.boss, [['prizes', [{ id: 'minor', count: { P1: n } }]]]); assert.equal((await count(s, s.boss, 'minor')).P1, want, `sent ${n}`); }
});
test('one device lowers a number while another draws: the winner stays and the number counts them', async () => {
  const s = await site(), a = person('Ana One'); await one(s, s.boss, [a]); await one(s, s.boss, [['prizes', [{ id: 'minor', count: { P1: 0 } }]]]); const d = draw(a, 'given');
  assert.equal(await one(s, s.boss, [d]), ''); assert.equal((await count(s, s.boss, 'minor')).P1, 1); await one(s, s.boss, [[d[0], null]]); assert.equal((await count(s, s.boss, 'minor')).P1, 0, 'put back: the number the Admin chose');
});
test('a page from before the change is told that the Grand Prize goes by Purok, as soon as anything is saved', async () => {
  for (const old of [undefined, defaultPrizes().map(p => (p.id === 'grand' ? { ...p, by: 'group', count: { BUK: 4, KAD: 3, BIN: 3, PNK: 3 } } : p))]) {
    const s = await site(), e = await s.member('ann'); if (old) { await one(s, s.boss, [['prizes', []]]); const { doc, etag } = await s.db.read(); doc.recs.prizes.v = old; await s.db.write(doc, etag); }
    await one(s, e, [person('Ana One')]); const got = (await all(s, s.boss)).prizes.find(p => p.id === 'grand'); assert.equal(got.by, 'purok'); assert.deepEqual(got.count, defaultPrizes()[2].count); assert.equal((await all(s, e)).prizes, undefined);
    const rev = s.db.look().recs.prizes.r; await one(s, e, [person('Ben Two')]); assert.equal(s.db.look().recs.prizes.r, rev, 'only once');
  }
});
test('Grand winners saved by Group fill their Purok\'s place', async () => {
  const s = await site(), a = person('Ana One', { purok: 'P5' }), b = person('Ben Two', { purok: 'P5' }); await one(s, s.boss, [a, b]); await one(s, s.boss, [draw(a, 'given', 'dddddddd22222222', { cat: 'grand' })]); const { doc, etag } = await s.db.read(); doc.recs['draws/dddddddd22222222'].v.key = 'BUK'; await s.db.write(doc, etag);
  const S = assemble(await all(s, s.boss)); assert.equal(S.draws[0].key, 'P5'); assert.equal(R.openSlots(S, 'grand', 'P5'), 0); assert.ok(!R.pool(S, 'grand').some(p => p.purok === 'P5'));
});
test('a page from before the change still names the Purok: the server decides whose place a winner takes', async () => {
  const s = await site(), a = person('Ana One', { purok: 'P9' }); await one(s, s.boss, [a]); assert.equal(await one(s, s.boss, [draw(a, 'called', 'dddddddd11111111', { cat: 'grand', key: 'BUK' })]), '');
  assert.equal((await all(s, s.boss))['draws/dddddddd11111111'].key, 'P9'); assert.equal(await one(s, s.boss, [draw(a, 'given', 'dddddddd11111111', { cat: 'grand', key: 'BUK' })]), ''); assert.equal((await all(s, s.boss))['draws/dddddddd11111111'].key, 'P9');
});

/* ---- replies ---- */
function mirror() { // what a device keeps: the records it was sent
  let recs = {}, epoch, since;
  return { ask: () => ({ epoch, since }), take(b) { if (b.full) recs = {}; for (const [k, v] of Object.entries(b.recs)) v === null ? delete recs[k] : (recs[k] = v); epoch = b.epoch; since = b.rev; return b; }, get recs() { return recs; } };
}
test('following the changes gives the same as reading everything, for both roles', async () => {
  const s = await site(), e = await s.member('ann'), who = [s.boss, e], seen = [mirror(), mirror()];
  const check = async () => { for (const i of [0, 1]) { seen[i].take((await s.call('sync', seen[i].ask(), who[i].token)).body); assert.deepEqual(seen[i].recs, await all(s, who[i])); } };
  const p = person('Juan Cruz'), q = person('Ana Reyes'), d = hex();
  await check(); await one(s, e, [p]); await check(); await one(s, s.boss, [q, ['live', { phase: 'ready' }]]); await check();
  await one(s, s.boss, [draw(q, 'called', d)]); await check(); await one(s, s.boss, [draw(q, 'given', d)]); await check();
  await one(s, s.boss, [[`draws/${d}`, null], [q[0], null]]); await check();
  await s.member('ben'); await check(); await s.call('team', { act: 'remove', user: 'ben' }, s.boss.token); await check();
  const same = seen[0].ask(), r = (await s.call('sync', same, s.boss.token)).body; assert.equal(r.full, false); assert.deepEqual(r.recs, {});
});
test('an unknown epoch, a revision from the future or odd values give everything', async () => {
  const s = await site(), r = (await s.call('sync', {}, s.boss.token)).body; assert.equal(r.full, true);
  for (const x of [{ epoch: 'nope', since: 1 }, { epoch: r.epoch, since: r.rev + 5 }, { epoch: r.epoch, since: { toString: 1 } }, { epoch: r.epoch, since: -1 }, { epoch: r.epoch, since: '1' }]) {
    const a = await s.call('sync', x, s.boss.token); assert.equal(a.status, 200); assert.equal(a.body.full, true);
  }
});
// The page reads with since 0 after every sign-in, so a changed role starts clean. The epoch means "started again with nothing",
// and the page drops unsent names when it changes, so it must not change for anything else.
test('the epoch stays through a change of role, and since 0 gives everything', async () => {
  const s = await site(), e = await s.member('ann'), first = (await s.call('sync', {}, e.token)).body, a = await s.owner('ann', '444444', 'Ann');
  const r = (await s.call('sync', { epoch: first.epoch, since: 0 }, a.token)).body;
  assert.equal(r.epoch, first.epoch); assert.ok(r.recs['team/boss']); assert.deepEqual(r.recs, await all(s, a));
});

/* ---- starting again ---- */
test('wipe keeps a spare copy and only the Admin who asked', async () => {
  const s = await site(), e = await s.member('ann'), two = await s.member('two', 'Admin'); await one(s, e, [person('Juan Cruz')]);
  assert.equal((await s.call('wipe', { word: 'delete' }, s.boss.token)).status, 400);
  const r = await s.call('wipe', { word: 'DELETE' }, s.boss.token); assert.equal(r.status, 200); assert.equal(r.body.full, true);
  assert.deepEqual(Object.keys(r.body.recs).filter(k => !k.startsWith('log/')), ['team/boss']);
  assert.equal(s.db.kept.length, 1); assert.ok(JSON.stringify(s.db.kept[0]).includes('Juan Cruz'));
  assert.equal((await s.call('sync', {}, s.boss.token)).status, 200);
  for (const t of [e.token, two.token]) assert.equal((await s.call('sync', {}, t)).status, 401);
  assert.equal((await s.call('in', { user: 'boss', pin: '111111' })).status, 200);
});

/* ---- rubbish ---- */
test('odd requests are refused, never break the server, never leak', async () => {
  const s = await site(), e = await s.member('ann'), bad = { toString: 1, valueOf: 1 };
  const bodies = ['', 'null', '[]', '"x"', '{', 'x'.repeat(1e6), '['.repeat(4e5), '{"__proto__":{"role":"Admin"}}'];
  const values = [undefined, null, 0, -1, 1e308, true, '', 'x'.repeat(10000), [], {}, bad, '__proto__', 'constructor', 'hasOwnProperty', { __proto__: null }];
  const logged = console.error; let crashes = 0; console.error = () => { crashes++; };
  const check = (r, what) => { assert.ok(r.status < 500, what + ' -> ' + r.status); assert.ok(!/salt|hash/.test(JSON.stringify(r.body)), what); };
  try {
    for (const route of ['in', 'owner', 'sync', 'team', 'wipe', 'out', '__proto__', 'constructor', 'toString', '']) {
      for (const b of bodies) check(await s.raw(route, b, e.token), route + ' ' + b.slice(0, 20));
      for (const v of values) for (const field of ['user', 'pin', 'code', 'name', 'act', 'role', 'word', 'batches', 'epoch', 'since', 'device', 'now']) {
        const body = { code: OWNER, name: 'N', user: 'ann', pin: '222222', act: 'add', role: 'Admin', word: 'x', [field]: v };
        if (route === 'owner') body.code = field === 'code' ? v : 'wrong';
        check(await s.call(route, body, route === 'team' ? s.boss.token : e.token), route + ' ' + field + '=' + JSON.stringify(v)?.slice(0, 30));
      }
    }
    for (const v of values) {
      for (const batches of [[v], [{ id: v, ops: [] }], [{ id: hex(), ops: v }], [{ id: hex(), ops: [v] }], [{ id: hex(), ops: [[v, v]] }], [{ id: hex(), at: v, note: v, ops: [person('A' + hex())] }]]) check(await send(s, s.boss, batches), 'batch ' + JSON.stringify(batches)?.slice(0, 60));
      for (const key of ['event', 'prizes', 'live', 'desk', `people/${hex()}`, `draws/${hex()}`, 'people/__proto__', 'team/__proto__', '__proto__', 'constructor/x']) {
        check(await send(s, s.boss, [batch([[key, v]])]), key + ' ' + JSON.stringify(v)?.slice(0, 30));
        const fields = Object.fromEntries(['id', 'name', 'purok', 'group', 'person', 'cat', 'key', 'status', 'at', 'done', 'back', 'phase', 'pick', 'secs', 'until', 'vol', 'short', 'take', 'count', 'practice'].map(f => [f, v]));
        for (const o of [fields, { ...fields, name: 'N' + hex(), purok: 'P1', group: 'BUK', person: 'abcdefgh', cat: 'minor', status: 'given', phase: 'run' }, [fields], [{ id: 'minor', count: v }]]) check(await send(s, s.boss, [batch([[key, o]])]), key + ' fields ' + JSON.stringify(v)?.slice(0, 30));
      }
    }
    for (const t of ['__proto__', 'constructor', 'x'.repeat(1e5), '']) assert.equal((await s.call('sync', {}, t)).status, 401);
    assert.equal((await s.raw('sync', '{}', e.token, '1', 'GET')).status, 405);
    assert.equal(({}).role, undefined);
  } finally { console.error = logged; }
  assert.equal(crashes, 0);
  assert.equal((await s.call('sync', {}, s.boss.token)).status, 200);
});

/* ---- names that look the same, or can not be seen ---- */
const ODD = 'Type the name with ordinary letters.';
test('look-alike and invisible letters can not put the same name on the list twice', async () => {
  const s = await site(), e = await s.member('ann'); assert.equal(await one(s, e, [person('Juan Cruz')]), '');
  for (const n of ['Juan Cru\u200bz', 'Juan\u2060 Cruz', '\uff2auan Cruz', 'Juan\u00ad Cruz', 'Ju\u200dan Cruz', 'Juan\u00a0 Cruz', '\u202eJuan Cruz']) assert.match(await one(s, e, [person(n)]), /^Already on the list: Juan Cruz,/, JSON.stringify(n));
  for (const n of ['Juan Cr\u0443z', 'Juan\u034f Cruz', 'Juan Cruz\ufe0f', 'Juan\u3164Cruz', 'Juan Cruz \u3164', '\u200b\u200b', '\u3164', 'Juan q\u0301ruz', '=Juan', 'Juan_Cruz', 'Juan \ud83c\udf89', '123', '...', '\u216b']) assert.equal(await one(s, e, [person(n)]), n === '\u216b' ? '' : ODD, JSON.stringify(n));
  assert.deepEqual(kinds(await all(s, e), 'people').map(x => x[1].name).sort(), ['Juan Cruz', 'XII']);
});
test('real names pass, and are stored cleaned', async () => {
  const s = await site(), e = await s.member('ann');
  const real = ['Ma. Teresa Delos Santos y Pe\u00f1a III', "D'Angelo Cruz", 'Juan \u201cJun\u201d Cruz Jr.', 'Ana Reyes-Santos', '\u00d1o\u00f1o \u00c9spina (Jun) & Co/2', 'Jose \u2018Boy\u2019 Lim, Sr.'];
  for (const n of real) assert.equal(await one(s, e, [person(n)]), '', n);
  await one(s, e, [person('  Rene\u0301  Pen\u0303a ')]);
  assert.deepEqual(kinds(await all(s, e), 'people').map(x => x[1].name).sort(), [...real, 'Ren\u00e9 Pe\u00f1a'].sort());
  const x = kinds(await all(s, e), 'people')[0];
  assert.equal(await one(s, e, [[x[0], { ...x[1], name: 'Juan Cr\u0443z' }]]), ODD, 'a fix is checked too');
});
test('team names are cleaned the same way', async () => {
  const s = await site(), add = (user, name) => s.call('team', { act: 'add', user, name, role: 'Encoder', pin: '222222' }, s.boss.token);
  for (const n of ['B\u043ess', '\u200b', 'Ann\ufe0f']) assert.equal((await add('ann', n)).body.why, ODD, JSON.stringify(n));
  assert.equal((await add('ann', 'An\u200bn Cruz')).status, 200); assert.equal((await all(s, s.boss))['team/ann'].name, 'Ann Cruz');
  assert.equal((await s.call('owner', { code: OWNER, name: 'B\u043ess', user: 'boss', pin: '111111' })).body.why, ODD);
});

/* ---- history ---- */
test('an Encoder can never push an Admin\'s history line out, stored or sent', async () => {
  const s = await site(), e = await s.member('ann'), p = person('Ann Own'); await one(s, e, [p]);
  const lines = () => Object.values(s.db.look().recs).map(x => x.v).filter(v => v?.what), admins = () => lines().filter(v => !v.e).map(v => v.what).sort(), before = admins();
  const sent = async () => kinds(await all(s, s.boss), 'log').map(x => x[1]);
  for (let q = 0; q < 24; q++) { const r = await send(s, e, Array.from({ length: 100 }, (_, i) => batch([[p[0], { ...p[1], name: i % 2 ? 'Ann Own' : 'Ann Owm' }]]))); assert.equal(r.status, 200, 'request ' + q); assert.equal(r.body.done.length, 100); }
  assert.deepEqual(admins(), before); assert.ok(lines().filter(v => v.e).length <= 1000, 'stored: ' + lines().filter(v => v.e).length);
  const got = await sent(); assert.deepEqual(got.filter(v => !v.e).map(v => v.what).sort(), before); assert.equal(got.filter(v => v.e).length, 100);
});

/* ---- the draw while the wall spins ---- */
test('while the wall spins, nothing an Encoder sends or gets back differs for the name that was picked', async () => {
  const run = async picked => {
    const s = await site(), e = await s.member('ann'), a = person('Ana One', {}, 'aaaaaaaa11111111'), b = person('Ben Two', {}, 'bbbbbbbb22222222');
    await one(s, e, [a]); await one(s, e, [b]);
    const start = (await s.call('sync', {}, e.token)).body;
    await one(s, s.boss, [['live', { phase: 'run', cat: 'minor', pick: [a, b][picked][1].id, at: Date.now() }]]);
    const seen = [], keep = r => seen.push(JSON.parse(JSON.stringify(r.body, (k, v) => (['at', 'now', 'epoch'].includes(k) ? 0 : v))));
    const look = async () => { keep(await s.call('sync', {}, e.token)); keep(await s.call('sync', { epoch: start.epoch, since: start.rev }, e.token)); };
    await look();
    const fixed = { device: DEV, now: Date.now() };
    for (const [p, i] of [[a, 1], [b, 2]]) for (const [j, v] of [[1, p[1]], [2, { ...p[1], name: p[1].name + ' Jr' }], [3, null]]) keep(await s.call('sync', { ...fixed, batches: [{ id: `batch00${i}${j}`, at: Date.now(), ops: [[p[0], v]], note: '' }] }, e.token));
    await look(); return seen;
  };
  assert.deepEqual(await run(0), await run(1));
});

/* ---- locks ---- */
test('after sixty wrong tries a connection that signed in before still gets in, with only its own five tries', async () => {
  const s = await site(); await s.member('ann'); // ann signed in from 1.1.1.1
  for (let ip = 0; ip < 12; ip++) for (let i = 0; i < 5; i++) await s.call('in', { user: 'ann', pin: '000000' }, '', '10.0.0.' + ip);
  assert.equal((await s.call('in', { user: 'ann', pin: '222222' }, '', '7.7.7.7')).status, 429);
  assert.equal((await s.call('in', { user: 'ann', pin: '222222' }, '', '1.1.1.1')).status, 200);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) await s.call('in', { user: 'ann', pin: '000000' }, '', '10.0.1.' + i);
  for (let i = 0; i < 5; i++) assert.equal((await s.call('in', { user: 'ann', pin: '000000' }, '', '1.1.1.1')).status, 403);
  assert.equal((await s.call('in', { user: 'ann', pin: '222222' }, '', '1.1.1.1')).status, 429);
});
test('the list of connections that signed in stays short', async () => {
  const s = await site(); await s.member('ann');
  for (let i = 0; i < 230; i++) await s.call('in', { user: 'ann', pin: '222222' }, '', '10.1.' + (i >> 8) + '.' + i);
  assert.ok(s.db.look('auth').known.length <= 200);
});
test('wrong sign-ins never touch the document with the names, and 150 at once give Encoders no busy answer', async () => {
  const s = await site(), crew = []; for (let i = 0; i < 5; i++) crew.push(await s.member('enc' + i));
  const before = (await s.db.read()).etag; for (let i = 0; i < 6; i++) await s.call('in', { user: 'boss', pin: '000000' }, '', '6.6.6.6'); assert.equal((await s.db.read()).etag, before);
  const lag = () => new Promise(r => setTimeout(r, 20 + Math.random() * 40)), read = s.db.read, write = s.db.write;
  s.db.read = async (...a) => { await lag(); return read(...a); }; s.db.write = async (...a) => { await lag(); return write(...a); };
  const flood = Promise.all(Array.from({ length: 150 }, (_, i) => s.call('in', { user: i % 2 ? 'enc0' : 'x' + i, pin: String(400000 + i) }, '', '6.6.' + (i % 3) + '.1')));
  const saves = []; for (let j = 0; j < 4; j++) saves.push(...await Promise.all(crew.map((e, i) => send(s, e, [batch([person(`Late ${i} ${j}`)])]))));
  const tries = await flood;
  assert.deepEqual(saves.map(r => r.status), saves.map(() => 200));
  assert.ok(tries.every(r => [403, 429, 503].includes(r.status)));
  assert.ok(tries.filter((r, i) => i % 2 && r.status === 403).length <= 15, 'guesses checked against one username: 5 for each of 3 connections');
});

/* ---- what else is sent ---- */
test('an Encoder is not sent other people\'s usernames', async () => {
  const s = await site(), a = await s.member('ann'), b = await s.member('ben'), p = person('Juan Cruz'), q = person('Ana Reyes');
  await one(s, a, [p]); const first = (await s.call('sync', {}, a.token)).body; await one(s, b, [q]);
  for (const body of [(await s.call('sync', {}, a.token)).body, (await s.call('sync', { epoch: first.epoch, since: 1 }, a.token)).body]) { assert.equal(body.recs[p[0]].u, 'ann'); assert.equal(body.recs[q[0]].u, ''); assert.equal(body.recs[q[0]].by, 'BEN'); }
  assert.equal((await all(s, s.boss))[q[0]].u, 'ben');
});

/* ---- asking for news ---- */
test('asking for news with nothing new is cheap with a full list', async () => {
  const s = await site(), { doc, etag } = await s.db.read(); let r = doc.rev; const put = (k, v) => { doc.recs[k] = { r: ++r, v }; };
  for (let i = 0; i < 500; i++) put('people/p' + String(i).padStart(15, '0'), { id: 'p' + String(i).padStart(15, '0'), name: 'Juan Dela Cruz ' + i, purok: 'P1', group: 'BUK', by: 'Encoder One', u: 'enc1', at: Date.now() });
  for (let i = 0; i < 60; i++) put('draws/d' + String(i).padStart(15, '0'), { id: 'd' + String(i).padStart(15, '0'), person: 'p' + String(i).padStart(15, '0'), cat: 'minor', key: 'P1', at: Date.now(), by: 'Boss', status: 'given' });
  for (let i = 0; i < 2000; i++) put('log/' + String(i).padStart(16, '0'), { at: Date.now(), who: 'Encoder One', what: 'Added Juan Dela Cruz, P1, BUK', e: 1 });
  doc.rev = r; doc.seen = Array.from({ length: 2000 }, (_, i) => 'seen' + String(i).padStart(12, '0')); await s.db.write(doc, etag);
  const x = { epoch: doc.epoch, since: r }, times = [];
  for (let i = 0; i < 30; i++) { const t = performance.now(), a = await s.call('sync', x, s.boss.token); times.push(performance.now() - t); assert.deepEqual(a.body.recs, {}); }
  times.sort((a, b) => a - b); console.log(`  nothing new: median ${times[15].toFixed(1)} ms, slowest ${times[29].toFixed(1)} ms, document ${Math.round(JSON.stringify(doc).length / 1024)} KB`);
  assert.ok(times[15] < 10);
});
test('adding a person counts once and says so, although the database lost its first answer', async () => {
  const s = await site(), write = s.db.write; let n = 0; s.db.write = async (...a) => { const ok = await write.apply(s.db, a); return n++ ? ok : false; };
  const r = await s.call('team', { act: 'add', user: 'ann', name: 'Ann', role: 'Encoder', pin: '222222' }, s.boss.token); assert.equal(r.status, 200, r.body.why); assert.ok(r.body.recs['team/ann']);
  assert.equal((await s.call('team', { act: 'add', user: 'ann', name: 'Ann', role: 'Encoder', pin: '222222' }, s.boss.token)).status, 409);
});
test('someone without a sign-in can not make the website read its database', async () => {
  const s = await site(), read = s.db.read; let n = 0; s.db.read = (...a) => { n++; return read.apply(s.db, a); };
  for (const t of [undefined, '', 'x', 'g'.repeat(64)]) assert.equal((await s.call('sync', {}, t)).status, 401); assert.equal(n, 0); assert.equal((await s.call('sync', {}, s.boss.token)).status, 200); assert.equal(n, 1);
});
