// The real game.js, with timers mocked: 2,000 whole raffles with things going wrong, and lopsided lists.
import test, { mock } from 'node:test'; import assert from 'node:assert/strict';
import { env, window_, names, heard } from './world.mjs';
env.noStorage = true; // nothing is saved, so whole raffles run fast
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
const { R, game, store, S } = await window_();
const SPIN = 5000;
const load = (sizes, extra) => { const s = store.fresh(); s.people = names(sizes); Object.assign(s, extra); store.replaceAll(s); heard.length = 0; return s; };
const rnd = n => R.pickIndex(n), oneIn = n => !rnd(n), all = n => Object.fromEntries(R.PUROKS.map(k => [k, n]));
const spinIt = () => { game.start(); assert.equal(S().live.phase, 'run'); mock.timers.tick(SPIN); assert.equal(S().live.phase, 'called'); mock.timers.tick(900); store.change(s => { s.live.until = Date.now() + 20000; }); return S().live; }; // as if the name had been read out and the timer had started
const okDraws = () => {
  const won = new Set();
  for (const d of S().draws) if (d.status !== 'missed') { assert.ok(!won.has(d.person), 'the same person won twice'); won.add(d.person); }
  for (const p of S().prizes) if (p.count) for (const k of Object.keys(p.count)) assert.ok(R.filled(S(), p.id, k) <= p.count[k], `${k} went over in ${p.id}`);
};

// One raffle from the first button to the last. chaos: misses, late "change to given", "put back", marked back, prize numbers changed.
function run({ putBacks = false, chaos = true, edits = false } = {}) {
  let steps = 0, reached = 0;
  while (game.action().run && steps++ < 600) {
    const L = S().live;
    if (L.phase !== 'ready') { game.step(); continue; }
    if (R.blocked(S(), L.cat)) { game.standby(); continue; }
    const rank = R.ROUNDS.indexOf(L.cat); if (!putBacks && !edits) assert.ok(rank >= reached, `${L.cat} drawn after ${R.ROUNDS[reached]} had started`); reached = Math.max(reached, rank);
    if (rank > 0 && !edits) for (const c of R.ROUNDS.slice(0, rank)) assert.equal(R.pool(S(), c).length, 0, `${c} was not finished`);
    spinIt();
    if (chaos && oneIn(6)) game.miss(); else game.present();
    assert.match(S().live.phase, /given|missed/);
    if (chaos) {
      const missed = S().draws.filter(d => d.status === 'missed');
      if (missed.length && oneIn(12)) { const d = missed[rnd(missed.length)]; if (putBacks || edits || !R.openSlots(S(), d.cat, d.key)) game.markGiven(d.id); else if (d.cat === S().live.cat) game.markGiven(d.id); }
      if (missed.length && oneIn(5)) game.markBack(missed[rnd(missed.length)].id, true);
      if (putBacks && oneIn(25)) game.putBack(S().draws[rnd(S().draws.length)].id);
      if (edits && oneIn(15)) store.change(s => { const p = s.prizes[rnd(3)], k = Object.keys(p.count); p.count[k[rnd(k.length)]] = rnd(5); });
    }
    if (!edits) okDraws();
  }
  assert.ok(steps < 600, 'the raffle got stuck');
  return S();
}
const finished = () => { assert.equal(R.current(S()), ''); assert.ok(['standby', 'given', 'missed'].includes(S().live.phase)); };
// Each Purok gets its 2 whenever it had enough names to; otherwise every name it could use has been drawn.
const fair = () => { for (const cat of ['minor', 'major']) for (const k of R.PUROKS) { const n = R.filled(S(), cat, k); if (n !== 2) assert.ok(!S().people.some(p => p.purok === k && R.stateMap(S()).get(p.id) === 'in'), `Purok ${k} has ${n} ${cat} and names left`); } };

test('2,000 whole raffles with misses, late changes and put backs', () => {
  const t = mock.timers;
  for (let i = 0; i < 2000; i++) {
    const putBacks = i % 4 === 0, enough = i % 5 !== 0;
    load(Object.fromEntries(R.PUROKS.map(k => [k, enough ? 18 + rnd(3) : rnd(8)])));
    run({ putBacks }); finished(); fair(); okDraws();
    if (enough) for (const c of ['minor', 'major']) for (const k of R.PUROKS) assert.equal(R.filled(S(), c, k), 2);
    if (i % 50 === 0) t.tick(2000);
  }
});
test('without misses every Purok gets exactly 2 Minor, 2 Major, and everyone drawn is different', () => {
  load(all(6)); run({ chaos: false }); for (const c of ['minor', 'major']) for (const k of R.PUROKS) assert.equal(S().draws.filter(d => d.cat === c && d.key === k).length, 2); finished();
});
test('lopsided lists never get stuck', () => {
  for (const sizes of [{ P1: 1, P2: 3, P3: 30 }, { P7: 60 }, { P1: 1, P2: 1, P3: 1, P4: 1, P5: 1 }, { P1: 3 }, {}, all(1), all(3), { ...all(5), P13: 0 }]) for (let i = 0; i < 25; i++) { load(sizes); run({ putBacks: i % 2 === 0 }); finished(); fair(); }
  for (let i = 0; i < 50; i++) { const s = load(all(5)); s.people.forEach(p => { if (p.group === 'KAD') p.group = 'BUK'; }); run(); finished(); assert.equal(S().draws.filter(d => d.cat === 'grand' && d.key === 'KAD').length, 0); assert.deepEqual(R.progress(S(), 'grand').stuck.includes('KAD'), true); }
});
test('prize numbers changed in the middle: nothing gets stuck and nobody wins twice', () => {
  for (let i = 0; i < 100; i++) {
    load(all(8)); run({ edits: true });
    const won = S().draws.filter(d => d.status !== 'missed').map(d => d.person); assert.equal(new Set(won).size, won.length); assert.equal(R.current(S()), '');
  }
});
test('the Wild Card and General draw finish too', () => {
  load(all(6)); run(); game.standby();
  for (const cat of ['wild', 'general']) { const m = S().draws.find(d => d.status === 'missed' && d.cat !== 'wild'); if (cat === 'wild' && m) game.markBack(m.id, true); game.ready(cat); if (S().live.cat === cat && S().live.phase === 'ready') { spinIt(); game.present(); game.next(); okDraws(); } }
});
