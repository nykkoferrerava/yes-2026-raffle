// The awkward moments of one draw: two windows, reloads, names removed, Present against the timer.
import test, { mock, beforeEach, afterEach } from 'node:test'; import assert from 'node:assert/strict';
import { env, saved, session, KEY, window_, names, heard, flush } from './world.mjs';
const SPIN = 5000, all = n => Object.fromEntries(['P1', 'P2', 'P3'].map(k => [k, n]));
session.set(KEY + ':me', 'a'); // signed in as the Admin
let now = 1000, open = [];
const tick = async ms => { for (let left = ms; left > 0; left -= 20) { mock.timers.tick(Math.min(20, left)); await flush(); } };
const win = async () => { const w = await window_(); open.push(w); return w; };
beforeEach(() => { env.deaf = env.full = false; mock.timers.enable({ apis: ['setTimeout', 'Date'], now }); saved.clear(); heard.length = 0; });
afterEach(() => { now = Date.now() + 100000; open.forEach(w => w.close()); open = []; mock.timers.reset(); });
async function begin(sizes = all(5), secs = 20) {
  const w = await win(), s = w.store.fresh(); s.people = names(sizes); s.event.secs = secs; s.team = [{ user: 'a', name: 'Ann', role: 'Admin' }]; w.store.replaceAll(s); return w;
}
const toCalled = async w => { w.game.step(); w.game.step(); await tick(SPIN); };
const armed = async w => { await toCalled(w); await tick(1200); assert.ok(w.S().live.until); };
const said = () => heard.filter(h => h[0] === 'say').length;

test('the name is called exactly 5 seconds after Start, and nothing is on record before', async () => {
  const w = await begin(); w.game.step(); w.game.step(); mock.timers.tick(SPIN - 1);
  assert.equal(w.S().live.phase, 'run'); assert.equal(w.S().draws.length, 0); assert.ok(!w.S().log.length);
  mock.timers.tick(1); assert.equal(w.S().live.phase, 'called'); assert.equal(w.S().draws.length, 1); assert.deepEqual(heard.find(h => h[0] === 'spin'), ['spin', SPIN]);
});
test('Start twice draws once', async () => {
  const w = await begin(); w.game.step(); w.game.start(); const { pick, draw } = w.S().live; w.game.start(); w.game.step();
  assert.equal(w.S().live.pick, pick); assert.equal(w.S().live.draw, draw); await tick(SPIN); assert.equal(w.S().draws.length, 1); assert.equal(heard.filter(h => h[0] === 'spin').length, 1);
});
test('Start from two windows draws once, even when the second has not heard yet', async () => {
  const a = await begin(), b = await win(); a.game.step(); env.deaf = true; b.store.replaceAll(a.S());
  a.game.start(); const { draw } = a.S().live; assert.equal(b.S().live.phase, 'ready'); b.game.start(); b.game.standby(); b.game.ready('minor');
  assert.equal(JSON.parse(saved.get(KEY)).live.draw, draw); assert.equal(JSON.parse(saved.get(KEY)).live.phase, 'run');
  assert.equal(b.game.clearDraws(), 'Finish the draw on screen first.'); await tick(SPIN); assert.equal(JSON.parse(saved.get(KEY)).draws.length, 1);
});
test('a window that is behind cannot undo a result when it arms the timer', async () => {
  const a = await begin(), b = await win(); await toCalled(a); await tick(800); b.store.change(() => {}); env.deaf = true; b.game.present(); await tick(1500);
  assert.equal(JSON.parse(saved.get(KEY)).live.phase, 'given');
});
test('a name removed, moved to a full Purok, or with no place left during the spin is not given the prize', async () => {
  for (const how of ['removed', 'moved', 'numbers']) {
    saved.clear(); const w = await begin(); for (let i = 0; i < 2; i++) { await toCalled(w); await tick(800); w.game.present(); assert.equal(w.S().live.phase, 'given'); w.game.next(); if (!i) w.game.standby(); }
    const full = ['P1', 'P2', 'P3'].find(k => w.R.filled(w.S(), 'minor', k) === 2) || null;
    if (how === 'moved' && !full) w.store.change(s => { s.prizes[0].count.P13 = 0; });
    w.game.start(); const id = w.S().live.pick, before = w.S().draws.length;
    w.store.change(s => { if (how === 'removed') s.people = s.people.filter(p => p.id !== id); else if (how === 'moved') s.people.find(p => p.id === id).purok = full || 'P13'; else for (const k of Object.keys(s.prizes[0].count)) s.prizes[0].count[k] = 0; });
    await tick(SPIN); assert.equal(w.S().draws.length, before, how); assert.equal(w.S().live.phase, 'ready', how); assert.match(w.S().log[0].what, /no winner/);
  }
});
test('a name removed while it is on the wall can still be presented', async () => {
  const w = await begin(); await armed(w); w.store.change(s => { s.people = s.people.filter(p => p.id !== s.live.pick); });
  w.game.present(); assert.equal(JSON.parse(saved.get(KEY)).draws[0].status, 'given'); assert.match(w.S().log[0].what, /a removed name/);
});
test('Present and the timer at the same moment: the first one counts, once', async () => {
  for (const first of ['present', 'timer']) {
    saved.clear(); const w = await begin(all(5), 10); await armed(w); const left = w.S().live.until - Date.now();
    if (first === 'present') { mock.timers.tick(left - 1); w.game.present(); await tick(200); } else { await tick(left + 100); w.game.present(); }
    assert.equal(w.S().draws[0].status, first === 'present' ? 'given' : 'missed'); assert.equal(w.S().live.phase, w.S().draws[0].status);
    w.game.miss(); w.game.present(); assert.equal(w.S().log.filter(x => /^Gave|did not come/.test(x.what)).length, 1);
  }
});
test('the timer counts down once a second to zero', async () => {
  const w = await begin(all(5), 12); await armed(w); await tick(13000); assert.deepEqual(heard.filter(h => h[0] === 'count').map(h => h[1]), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]); assert.equal(w.S().live.phase, 'missed');
});
test('a key pressed as the wall stops decides nothing: Present waits a moment, Not here waits for the timer', async () => {
  const w = await begin(); await toCalled(w); w.game.miss(); w.game.present(); await tick(400); w.game.miss(); w.game.present(); assert.equal(w.S().live.phase, 'called'); assert.equal(w.S().live.until, 0);
  await tick(400); w.game.miss(); assert.equal(w.S().live.phase, 'called'); w.game.present(); assert.equal(w.S().live.phase, 'given');
  const v = await begin(); await armed(v); v.game.miss(); assert.equal(v.S().live.phase, 'missed'); assert.equal(v.S().live.early, true);
});
test('Put back before the voice starts: the name is not read out', async () => {
  for (const act of ['putBack']) {
    saved.clear(); heard.length = 0; const w = await begin(); await toCalled(w);
    act === 'miss' ? w.game.miss() : w.game.putBack(w.S().live.draw); await tick(2000); assert.equal(said(), 0, act); assert.ok(heard.some(h => h[0] === 'hush'));
  }
});

// A reload: the first window is gone (its timers too) and a new one opens on the saved state.
async function reload(w) { w.close(); const t = Date.now(); mock.timers.reset(); mock.timers.enable({ apis: ['setTimeout', 'Date'], now: t }); return win(); }
const resume = async w => { const p = w.game.resume(); await tick(700); await p; };
test('reload during the spin: the same name is called at the same moment', async () => {
  const a = await begin(); a.game.step(); a.game.step(); const { pick, at } = a.S().live; await tick(2000);
  const b = await reload(a); await resume(b); mock.timers.tick(at + SPIN - Date.now() - 1); assert.equal(b.S().live.phase, 'run'); await tick(20);
  assert.equal(b.S().live.phase, 'called'); assert.equal(b.S().draws[0].person, pick); assert.equal(b.S().draws.length, 1);
});
test('reload long after the spin should have ended calls it at once', async () => {
  const a = await begin(); a.game.step(); a.game.step(); const b = await reload(a); await tick(60000); await resume(b); assert.equal(b.S().draws.length, 1);
});
test('reload during the claim keeps the same end time; before the timer or after it ran out, it gets a full one', async () => {
  for (const when of ['reading', 'counting', 'expired']) {
    saved.clear(); const a = await begin(); await toCalled(a); if (when !== 'reading') await tick(3000); const until = a.S().live.until;
    const b = await reload(a); if (when === 'expired') await tick(60000); await resume(b);
    if (when === 'counting') assert.equal(b.S().live.until, until); else assert.ok(b.S().live.until > Date.now() + 18000, when);
    await tick(21000); assert.equal(b.S().live.phase, 'missed'); assert.equal(b.S().draws.length, 1);
  }
});
test('reload in standby, ready, given or missed changes nothing', async () => {
  for (const phase of ['standby', 'ready', 'given', 'missed']) {
    saved.clear(); const a = await begin(); if (phase === 'ready') a.game.step(); if (phase === 'given' || phase === 'missed') { await armed(a); phase === 'given' ? a.game.present() : a.game.miss(); }
    const b = await reload(a), before = saved.get(KEY); await resume(b); await tick(30000); assert.equal(saved.get(KEY), before, phase); assert.equal(b.S().live.phase, phase);
  }
});
test('a second window does not take over while the first is still open', async () => {
  const a = await begin(); a.game.step(); a.game.step(); const b = await win(), { driver } = a.S().live; await resume(b); assert.equal(b.S().live.driver, driver);
});

test('Put back and Change to given in every phase', async () => {
  const w = await begin(), g = w.game, id = () => w.S().draws.at(-1).id;
  await armed(w); g.miss(); const first = id(); assert.equal(g.markGiven(first), ''); assert.equal(w.S().live.phase, 'given'); assert.equal(g.markGiven(first), 'This was already changed.'); assert.equal(g.markGiven('nothing'), 'This was already changed.');
  g.next(); g.standby(); assert.equal(g.putBack(first), ''); assert.equal(w.S().draws.length, 0); // standby
  g.step(); await armed0(w); g.miss(); g.next(); const m = id(); assert.equal(w.S().live.phase, 'ready'); assert.equal(g.markGiven(m), ''); assert.equal(w.S().live.phase, 'ready'); // ready
  g.start(); assert.equal(g.putBack(m), 'Wait for the spin to finish.'); assert.equal(g.markGiven(m), 'Wait for the spin to finish.'); assert.equal(g.markBack(m, true), 'Wait for the spin to finish.'); assert.equal(g.clearDraws(), 'Finish the draw on screen first.'); // run
  await tick(SPIN); assert.equal(g.putBack(m), ''); assert.equal(w.S().live.phase, 'called'); assert.match(g.markGiven(id()), /already changed/); // called
  await tick(1200); assert.equal(g.putBack(id()), ''); assert.equal(w.S().live.phase, 'standby'); heard.length = 0; await tick(30000); assert.equal(said() + heard.filter(h => h[0] === 'count').length, 0, 'the timer kept going after Put back');
  g.step(); await armed0(w); g.present(); assert.equal(g.putBack(id()), ''); assert.equal(w.S().live.phase, 'standby'); // given
  g.step(); await armed0(w); g.miss(); assert.equal(g.putBack(id()), ''); assert.equal(w.S().live.phase, 'standby'); // missed
});
async function armed0(w) { w.game.step(); await tick(SPIN + 1200); }
test('a missed place filled by someone else cannot be changed to given', async () => {
  const w = await begin({ P1: 5 }), g = w.game; await armed(w); g.miss(); const m = w.S().draws[0].id;
  for (let i = 0; i < 2; i++) { g.next(); await armed0(w); g.present(); } assert.equal(g.markGiven(m), 'This prize was already given to someone else.');
});
test('Next at the end of each round goes back to the event name, then offers the next round', async () => {
  const w = await begin(all(9)), g = w.game;
  for (const [i, cat] of ['minor', 'major', 'grand'].entries()) {
    g.step(); assert.equal(w.S().live.cat, cat);
    let n = 0; while (true) { await armed0(w); g.present(); if (w.R.blocked(w.S(), cat)) break; assert.equal(g.action().text, 'Next name'); g.next(); assert.equal(w.S().live.phase, 'ready'); assert.ok(n++ < 40); }
    assert.match(g.action().text, /^Finish the/); g.next(); assert.equal(w.S().live.phase, 'standby');
    if (i === 2) assert.equal(g.action().text, 'Every prize has been drawn');
  }
});

test('a clicker is never stuck: when an earlier round opens again, Space does what the button does', async () => {
  const w = await begin({ ...all(5), P13: 1 }), g = w.game;
  for (let i = 0; i < 7; i++) { if (w.S().live.phase !== 'ready') g.step(); g.start(); // 2 for P1, P2 and P3, and the only name in P13
    await tick(SPIN + 800); g.present(); g.next(); }
  g.step(); assert.equal(w.S().live.phase, 'ready'); assert.equal(w.S().live.cat, 'major');
  w.store.change(s => { s.people.push(...names({ P13: 1 })); });
  g.step(); assert.equal(w.S().live.phase, 'standby'); g.step(); assert.equal(w.S().live.phase, 'ready'); assert.equal(w.S().live.cat, 'minor');
});
test('the computer clock set back: a reload in the spin still lands in 5 seconds, and the claim still ends', async () => {
  const back = 600000, shift = () => { const s = JSON.parse(saved.get(KEY)); for (const k of ['at', 'since', 'until']) if (s.live[k]) s.live[k] += back; saved.set(KEY, JSON.stringify(s)); };
  const a = await begin(); a.game.step(); a.game.step(); await tick(2000); const { pick } = a.S().live; shift();
  const b = await reload(a); await resume(b); await tick(SPIN); assert.equal(b.S().live.phase, 'called'); assert.equal(b.S().draws[0].person, pick);
  await tick(1300); shift(); const c = await reload(b); await resume(c); assert.ok(c.S().live.until - Date.now() <= 21000, 'the timer is a normal one again'); await tick(21000); assert.equal(c.S().live.phase, 'missed');
  saved.clear(); const d = await begin(); await armed(d); shift(); const e = await reload(d); e.game.present(); assert.equal(e.S().live.phase, 'given', 'Present works');
});
test('storage full: the raffle screen in a second window keeps up, and nothing is lost when there is room again', async () => {
  const a = await begin(), b = await win(); env.full = true; a.game.step(); a.game.step(); await tick(SPIN);
  assert.equal(b.S().live.phase, 'called'); assert.equal(b.S().live.draw, a.S().live.draw); assert.ok(a.store.isTemporary() && b.store.isTemporary());
  await tick(1300); b.game.present(); assert.equal(a.S().live.phase, 'given'); assert.equal(a.S().draws.length, 1);
  const late = await win(); late.store.change(s => { s.event.vol = 5; }); assert.equal(a.S().draws.length, 1, 'a window with an old copy does not overwrite the newer one');
  env.full = false; a.game.next(); assert.equal(JSON.parse(saved.get(KEY)).draws[0].status, 'given'); for (const w of [a, b]) { assert.ok(!w.store.isTemporary()); assert.equal(w.S().live.phase, 'ready'); }
});
test('a practice copy saved when the Grand Prize went by Group opens with one for each Purok, and its winners keep their places', async () => {
  const w = await begin({ P1: 5, P2: 5 }), s = JSON.parse(saved.get(KEY)), p = s.people.find(p => p.purok === 'P2'); s.prizes = s.prizes.map(x => (x.id === 'grand' ? { ...x, by: 'group', count: { BUK: 4, KAD: 3, BIN: 3, PNK: 3 } } : x)); s.prizes[0].count.P1 = 3;
  s.draws = [{ id: 'd1', person: p.id, cat: 'grand', key: p.group, at: 1, status: 'given' }]; saved.set(KEY, JSON.stringify(s)); w.close(); const b = await win(), S = b.S();
  assert.deepEqual(Object.keys(b.R.prize(S, 'grand').count), b.R.PUROKS); assert.equal(b.R.prize(S, 'grand').by, 'purok'); assert.equal(b.R.progress(S, 'grand').total, 13); assert.equal(b.R.openSlots(S, 'grand', 'P2'), 0); assert.equal(b.R.openSlots(S, 'grand', 'P1'), 1); assert.equal(b.R.progress(S, 'grand').left, 12); assert.equal(S.prizes[0].count.P1, 3);
});
