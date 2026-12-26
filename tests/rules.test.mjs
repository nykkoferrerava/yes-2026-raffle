import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as R from '../site/js/rules.js';
import { even } from './stats.mjs';
import { names } from './world.mjs';
const make = sizes => ({ people: names(sizes), prizes: R.defaultPrizes(), draws: [] });
const pick = a => a[R.pickIndex(a.length)];
let d = 0; const draw = (S, cat, status = 'given', who = pick(R.pool(S, cat))) => { const x = { id: 'd' + ++d, person: who.id, cat, key: R.keyOf(S, cat, who), status }; S.draws.push(x); return x; };
const all = n => Object.fromEntries(R.PUROKS.map(k => [k, n]));

test('starting prizes are 26, 26, 13 and 1', () => { const sum = id => Object.values(R.prize(make({}), id).count).reduce((a, b) => a + b); assert.deepEqual(['minor', 'major', 'grand', 'wild'].map(sum), [26, 26, 13, 1]); });
test('same name is caught despite capitals, spaces and dots', () => { const S = { people: [{ id: 1, name: 'Juan Dela Cruz' }] }; assert.ok(R.findSame(S, '  juan  dela cruz. ')); assert.ok(!R.findSame(S, 'Juan B. Dela Cruz')); assert.ok(!R.findSame(S, 'Juan Dela Cruz', 1)); });

test('the picker is even for every pool size', () => {
  for (const n of [1, 2, 3, 5, 23, 255, 256, 257, 1000]) { const c = Array(n).fill(0); for (let i = 0, N = Math.max(60000, n * 200); i < N; i++) { const x = R.pickIndex(n); assert.ok(Number.isInteger(x) && x >= 0 && x < n); c[x]++; } even(c, 'pool of ' + n); }
  assert.throws(() => R.pickIndex(0));
});
test('one pick tells nothing about the next', () => {
  for (const n of [2, 3, 13]) { const c = Array(n * n).fill(0), e = Array(n).fill(0); let last = R.pickIndex(n); for (let i = 0; i < n * n * 3000; i++) { const x = R.pickIndex(n); c[last * n + x]++; if (i % 2) e[(x - last + n) % n]++; last = x; } even(c, 'pairs out of ' + n); even(e, 'step between picks out of ' + n); }
});
test('the picker throws away the values that would favour the first names', () => {
  const real = crypto.getRandomValues, n = 3, feed = [2 ** 32 - 1, 7]; // 2^32 leaves a remainder of 1 over 3
  crypto.getRandomValues = u => { u[0] = feed.shift(); return u; };
  try { assert.equal(R.pickIndex(n), 1); assert.equal(feed.length, 0); } finally { crypto.getRandomValues = real; }
});
test('the choice uses the secure generator and never Math.random', () => {
  const realR = Math.random, realC = crypto.getRandomValues; let asked = 0;
  Math.random = () => { throw new Error('Math.random was used'); }; crypto.getRandomValues = function (u) { asked++; return realC.call(crypto, u); };
  try { const S = make(all(4)); for (let i = 0; i < 26; i++) draw(S, 'minor'); assert.ok(asked >= 26); } finally { Math.random = realR; crypto.getRandomValues = realC; }
  assert.ok(!/Math\.random/.test(fs.readFileSync(new URL('../site/js/rules.js', import.meta.url), 'utf8')));
});

test('the pool is everyone who can still win, once each, whatever their spelling, Group or typist', () => {
  const S = make({ P1: 3, P2: 2 }); Object.assign(S.people[0], { name: 'Ñ', group: 'BUK', by: 'a' }); Object.assign(S.people[4], { name: 'zzz zzz', group: 'PNK', by: 'b' });
  assert.deepEqual(R.pool(S, 'minor').map(p => p.id), S.people.map(p => p.id)); assert.equal(R.pool(S, 'wild').length, 0);
});
test('a missed draw gives the place back to the same Purok; back in the hall gets one Wild Card chance', () => {
  const S = make({ P1: 3, P3: 3 }), x = draw(S, 'minor', 'called', S.people[3]); assert.equal(R.openSlots(S, 'minor', 'P3'), 1);
  x.status = 'missed'; assert.equal(R.openSlots(S, 'minor', 'P3'), 2); assert.ok(!R.pool(S, 'general').some(p => p.id === x.person));
  x.back = true; assert.deepEqual(R.pool(S, 'wild').map(p => p.id), [x.person]);
  draw(S, 'wild', 'missed', S.people[3]); assert.equal(R.stateMap(S).get(x.person), 'out'); assert.equal(R.pool(S, 'wild').length, 0); assert.equal(R.openSlots(S, 'wild', 'all'), 1);
});
test('a full or empty Purok leaves the draw', () => {
  const S = make({ P5: 4, P6: 4 }); draw(S, 'minor', 'given', S.people[0]); draw(S, 'minor', 'given', S.people[1]);
  assert.deepEqual([...new Set(R.pool(S, 'minor').map(p => p.purok))], ['P6']); assert.equal(R.current(S), 'minor'); assert.ok(R.short(S).some(x => x.purok === 'P9' && x.have === 0));
});

// Whole raffles drawn straight from the rules, to measure who wins and in what order.
function raffle(S, cats = R.ROUNDS) { for (const cat of cats) while (!R.blocked(S, cat)) draw(S, cat); return S.draws; }
test('inside one Purok everyone has the same chance, and first typed and last typed are alike', () => {
  const S = make({ P1: 8, P2: 5, P3: 3 }), won = new Map(S.people.map(p => [p.id, 0])), N = 6000;
  for (let i = 0; i < N; i++) { S.draws = []; for (const x of raffle(S, ['minor'])) won.set(x.person, won.get(x.person) + 1); }
  // each Purok wins exactly 2 a raffle; with no replacement the counts are steadier than chi-square assumes, so this is on the safe side
  for (const k of ['P1', 'P2', 'P3']) even(S.people.filter(p => p.purok === k).map(p => won.get(p.id)), 'people of ' + k);
});
test('first and last typed names are drawn first equally often', () => {
  const S = make(all(5)), at = [0, S.people.length - 1].map(i => S.people[i].id), c = [0, 0];
  for (let i = 0; i < 100000; i++) { const x = at.indexOf(pick(R.pool(S, 'minor')).id); if (x >= 0) c[x]++; }
  even(c, 'first typed against last typed');
});
test('the order the Puroks win in changes every time and favours none when numbers are equal', () => {
  const S = make(all(4)), first = Array(13).fill(0), last = Array(13).fill(0), seen = new Set(), N = 2600;
  for (let i = 0; i < N; i++) { S.draws = []; const order = raffle(S, ['minor']).map(x => x.key); assert.equal(order.length, 26); first[R.PUROKS.indexOf(order[0])]++; last[R.PUROKS.indexOf(order.at(-1))]++; seen.add(order.join()); }
  even(first, 'Purok drawn first'); even(last, 'Purok drawn last'); assert.equal(seen.size, N);
});
test('known and unavoidable: every Purok wins 2, so a small Purok gives each person a better chance', () => {
  const S = make({ P1: 10, P2: 40 }), N = 3000; let small = 0, big = 0, smallFirst = 0;
  for (let i = 0; i < N; i++) { S.draws = []; const w = raffle(S, ['minor']); smallFirst += w[0].key === 'P1'; for (const x of w) if (x.person === S.people[0].id) small++; else if (x.person === S.people[10].id) big++; }
  assert.ok(Math.abs(small / N - 2 / 10) < .035, 'small ' + small / N); assert.ok(Math.abs(big / N - 2 / 40) < .02, 'big ' + big / N);
  even([smallFirst, N - smallFirst], 'who goes first follows the number of names', [N * .2, N * .8]);
});

/* ---- the Grand Prize goes by Purok, like Minor and Major ---- */
test('Grand Prize: one for each Purok, 13 in all, and the numbers can be changed like the others', () => {
  const g = R.defaultPrizes().find(p => p.id === 'grand'); assert.equal(g.by, 'purok'); assert.deepEqual(g.count, Object.fromEntries(R.PUROKS.map(k => [k, 1])));
  assert.deepEqual(R.defaultPrizes().filter(p => p.by === 'purok').map(p => p.id), ['minor', 'major', 'grand']); assert.ok(!R.defaultPrizes().some(p => p.by === 'group'), 'no prize goes by Group');
});
test('numbers saved under the old rule: Minor and Major are kept, the Grand Prize by Group becomes one for each Purok', () => {
  const old = R.defaultPrizes(); old[0].count.P3 = 5; old[1].count.P13 = 0; old[2] = { id: 'grand', label: 'Grand Prize', by: 'group', count: { BUK: 4, KAD: 3, BIN: 3, PNK: 3 } };
  const now = R.prizesFrom(old), by = id => now.find(p => p.id === id); assert.equal(by('minor').count.P3, 5); assert.equal(by('major').count.P13, 0); assert.deepEqual(by('grand'), R.defaultPrizes()[2]);
  const mine = R.defaultPrizes(); mine[2].count.P7 = 4; assert.deepEqual(R.prizesFrom(mine), mine, 'numbers changed under the new rule stay');
  for (const odd of [null, undefined, 'x', [], [null], [{ id: 'grand' }], [{ id: 'grand', count: { P1: -1, P2: 1.5, P3: '9', P4: null, X: 7 } }]]) assert.deepEqual(R.prizesFrom(odd), R.defaultPrizes(), JSON.stringify(odd));
});
test('a Purok with too few names for Minor, Major and Grand together is named before the raffle', () => {
  const S = { prizes: R.defaultPrizes(), draws: [], people: R.PUROKS.flatMap(k => Array.from({ length: k === 'P4' ? 4 : 5 }, (_, i) => ({ id: k + i, name: k + i, purok: k, group: 'BUK' }))) };
  assert.deepEqual(R.short(S), [{ purok: 'P4', have: 4, need: 5 }]); assert.deepEqual(R.shortText(S), ['P4 has 4 names and needs 5 to win every Minor, Major and Grand Prize.']);
  R.prize(S, 'grand').count.P4 = 0; assert.deepEqual(R.shortText(S), []); R.prize(S, 'grand').count.P1 = 3; assert.deepEqual(R.short(S), [{ purok: 'P1', have: 5, need: 7 }]);
});
test('the warning counts the names typed in, the same number the Names page shows, also after somebody missed', () => {
  const S = { prizes: R.defaultPrizes(), people: Array.from({ length: 6 }, (_, i) => ({ id: 'a' + i, name: 'N' + i, purok: 'P1', group: 'BUK' })), draws: [0, 1, 2].map(i => ({ id: 'd' + i, person: 'a' + i, cat: 'minor', key: 'P1', status: i ? 'missed' : 'given' })) };
  assert.ok(!R.short(S).some(x => x.purok === 'P1')); S.people.length = 4; assert.deepEqual(R.short(S).find(x => x.purok === 'P1'), { purok: 'P1', have: 4, need: 5 });
});
