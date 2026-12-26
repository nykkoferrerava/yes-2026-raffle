// The numbers for each Purok can be changed at any moment. This file checks what must hold then, in three ways:
//   1. every state that small raffles can ever reach, on the real rules.js (nothing is sampled there)
//   2. the same steps against proof/model.json, the list of steps that proof/raffle.py proves right for any numbers and any amount of names
//   3. random raffles at full size, the real game.js, and the real Prizes page
// SEED=123 repeats the random raffles of one run. DEEP=1 visits bigger worlds too (minutes, not seconds).
import test, { mock } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { env, window_, names } from './world.mjs';
import * as R from '../site/js/rules.js';
const MODEL = JSON.parse(fs.readFileSync(new URL('./proof/model.json', import.meta.url), 'utf8'));
const CATS = ['minor', 'major', 'grand'], ALL = [...CATS, 'general'];

/* ---- the properties, by name. Each one counts how often it was checked. ---- */
const NAMES = {
  never: 'never more winners in a Purok than its number', pool: 'who can be drawn is exactly who is still in the draw with an open place in their Purok', twice: 'nobody wins twice',
  total: 'the total is the sum of the numbers, and left is the total minus the winners', order: 'a round opens only when no earlier round can still be drawn', reopen: 'raising a number opens a finished round again, lowering it closes it',
  ends: 'every draw makes the measure smaller, so the raffle always ends', stuck: 'it never sticks while somebody can still win', exact: 'with enough names every Purok gets exactly its numbers', same: 'the real code takes exactly the steps of proof/model.json',
};
const seen = Object.fromEntries(Object.keys(NAMES).map(k => [k, 0]));
const must = (what, ok, more) => { seen[what]++; if (!ok) assert.fail(`${NAMES[what]}\n  ${more()}`); };

/* ---- one person, from the list of steps. first: a draw in a round or the General draw. wild: the Wild Card draw. ---- */
// A person is one number: which first draw (0 none, then 4 for each prize) times 4, plus the Wild Card draw.
const FIRST = ['called', 'given', 'missed', 'back'], WILD = ['none', 'called', 'given', 'missed'];
const person = Array.from({ length: 68 }, (_, n) => {
  const f = n >> 2, first = f ? FIRST[(f - 1) % 4] : 'none', cat = f ? (f - 1) >> 2 : -1, wild = WILD[n & 3], held = [first, wild].filter(x => x === 'called' || x === 'given');
  // what the rules say about them, worked out from the words of the rules and not from the code
  const state = held.includes('given') ? 'won' : held.length ? 'called' : wild === 'missed' ? 'out' : first === 'none' ? 'in' : first;
  return { n, first, cat, wild, held: held.length, state, round: cat >= 0 && cat < 3 };
});
const code = (first, cat, wild) => (first === 'none' ? 0 : 1 + cat * 4 + FIRST.indexOf(first)) * 4 + WILD.indexOf(wild);
const may = (step, n) => Object.entries(MODEL.person[step].when).every(([k, v]) => v.includes(person[n][k]));
const PSTEPS = Object.keys(MODEL.person), MAY = Object.fromEntries(PSTEPS.map(s => [s, person.map(p => may(s, p.n))]));
const move = (step, n, cat = person[n].cat) => { const t = MODEL.person[step].then, p = person[n]; return code(t.first || p.first, cat, t.wild || p.wild); };

/* ---- one Purok as counts, from the same list ---- */
const count = part => {
  const c = { in: 0, away: 0, number: [...part.num], called: [0, 0, 0], given: [0, 0, 0], missed: [0, 0, 0] };
  for (const n of part.who) { const p = person[n]; if (p.round) c[p.first === 'back' ? 'missed' : p.first][p.cat]++; else if (n) c.away++; else c.in++; }
  return c;
};
const place = (c, cat) => c.number[cat] - c.called[cat] - c.given[cat];
const can = (counts, step, i, cat) => MODEL.counts[step].needs.every(n => {
  const live = e => counts.some(c => c.in > 0 && place(c, e) > 0), c = counts[i];
  return n === 'open' ? place(c, cat) > 0 : n === 'turn' ? ![0, 1, 2].some(e => e < cat && live(e)) : n === 'over' ? ![0, 1, 2].some(live) : (n === 'in' || n === 'away' ? c[n] : c[n][cat]) > 0;
});
const after = (c, step, cat, typed) => {
  const n = { in: c.in, away: c.away, number: [...c.number], called: [...c.called], given: [...c.given], missed: [...c.missed] }, t = MODEL.counts[step];
  for (const [k, x] of Object.entries(t.does)) if (k === 'in' || k === 'away') n[k] += x; else n[k][cat] += x;
  if (t.number === 'typed') n.number[cat] = typed; else if (t.number === 'kept') n.number[cat] = Math.max(n.number[cat], n.called[cat] + n.given[cat]);
  return n;
};
const alike = (a, b) => a.in === b.in && a.away === b.away && [0, 1, 2].every(c => a.number[c] === b.number[c] && a.called[c] === b.called[c] && a.given[c] === b.given[c] && a.missed[c] === b.missed[c]);

/* ---- every reachable state of a small world ---- */
// A state is written as one line of text: the Wild Card number, then for each Purok its three numbers and its people. Two people of one Purok in the same
// situation can change places, and so can two Puroks with the same limits, so each group is sorted and only one of the equal states is visited.
const ch = n => String.fromCharCode(48 + n), un = s => s.charCodeAt(0) - 48;
function explore(world, tell) {
  const { puroks, extras = 0, cross = false } = world, all = new Set(), queue = [];
  const text = (parts, wild) => {
    const t = parts.map(p => p.num.map(ch).join('') + [...p.who].sort((a, b) => a - b).map(ch).join(''));
    for (let i = 0; i < t.length;) { let e = i + 1; while (e < t.length && puroks[e].names === puroks[i].names && puroks[e].most === puroks[i].most) e++; if (e - i > 1) t.splice(i, e - i, ...t.slice(i, e).sort()); i = e; }
    return ch(wild) + t.join(',');
  };
  const visit = (parts, wild) => { const k = text(parts, wild); if (!all.has(k)) { all.add(k); queue.push(k); } };
  // the starts: every number for every prize, and no names yet (adding a name is one of the steps)
  const starts = puroks.reduce((list, p) => { const out = []; for (const x of list) for (let a = 0; a <= p.most; a++) for (let b = 0; b <= p.most; b++) for (let c = 0; c <= p.most; c++) out.push([...x, { num: [a, b, c], who: [] }]); return out; }, [[]]);
  for (const s of starts) for (let w = 0; w <= extras; w++) visit(s, w);

  // One real raffle that is set to each state in turn. The other Puroks always have the number 0 and no names.
  const S = { people: [], prizes: R.defaultPrizes(), draws: [] }, num = Object.fromEntries(S.prizes.filter(p => p.count).map(p => [p.id, p.count]));
  for (const c of CATS) for (const k of R.PUROKS) num[c][k] = 0;
  const people = R.PUROKS.map(k => Array.from({ length: 5 }, (_, i) => ({ id: k + '-' + i, name: `${k} ${i}`, purok: k, group: R.GROUPS[i % 4] })));
  let states = 0, steps = 0;
  for (let at = 0; at < queue.length; at++) {
    const key = queue[at]; queue[at] = null; states++;
    const wild = un(key[0]), parts = key.slice(1).split(',').map(t => ({ num: [un(t[0]), un(t[1]), un(t[2])], who: Array.from(t.slice(3), un) })), counts = parts.map(count);
    // which real Puroks stand for them changes from state to state, and so does the order of the draws
    const ks = parts.map((_, i) => (at + i * 5) % 13), flip = at & 1, where = () => `state ${key} as ${parts.map((p, i) => `${R.PUROKS[ks[i]]} numbers ${p.num} people ${p.who.map(n => `${person[n].first}${person[n].cat >= 0 ? ' ' + ALL[person[n].cat] : ''}${person[n].wild === 'none' ? '' : ' wild ' + person[n].wild}`).join(' | ') || 'none'}`).join('; ')}${extras ? `; Wild Card ${wild}` : ''}`;
    S.people.length = 0; const firsts = [], wilds = [], list = [];
    parts.forEach((p, i) => {
      const k = R.PUROKS[ks[i]]; for (let c = 0; c < 3; c++) num[CATS[c]][k] = p.num[c];
      p.who.forEach((n, j) => {
        const who = people[ks[i]][j], x = person[n], me = { who, n, i, j, d: null, w: null }; S.people.push(who); list.push(me);
        if (x.first !== 'none') firsts.push(me.d = { id: 'd' + who.id, person: who.id, cat: ALL[x.cat], key: x.round ? k : 'all', status: x.first === 'back' ? 'missed' : x.first, back: x.first === 'back' });
        if (x.wild !== 'none') wilds.push(me.w = { id: 'w' + who.id, person: who.id, cat: 'wild', key: 'all', status: x.wild });
      });
    });
    num.wild.all = wild; if (flip) firsts.reverse(); S.draws = firsts.concat(wilds);

    /* the state itself: what the real code says against what the rules say */
    const st = R.stateMap(S), inOf = parts.map(p => p.who.filter(n => person[n].state === 'in').length);
    const pools = CATS.map((c, x) => list.filter(m => person[m.n].state === 'in' && place(counts[m.i], x) > 0).map(m => m.who)), now = pools.findIndex(p => p.length), real = CATS.map(c => R.pool(S, c));
    const back = list.filter(m => person[m.n].state === 'back'), wildLeft = wild - list.filter(m => person[m.n].wild === 'called' || person[m.n].wild === 'given').length;
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    for (const m of list) { must('twice', person[m.n].held <= 1 && S.draws.filter(d => d.person === m.who.id && d.status !== 'missed').length <= 1, where); const is = st.get(m.who.id); if (is !== person[m.n].state || MAY.draw[m.n] !== (is === 'in') || MAY['wild draw'][m.n] !== (is === 'back')) must('same', false, () => `${m.who.name} is ${is}, not ${person[m.n].state}, or the list lets the wrong people be drawn. ${where()}`); }
    for (let c = 0; c < 3; c++) {
      const cat = CATS[c]; let sum = 0, won = 0, called = 0;
      parts.forEach((p, i) => {
        const k = R.PUROKS[ks[i]], w = counts[i].called[c] + counts[i].given[c]; sum += p.num[c]; won += w; called += counts[i].called[c];
        must('never', w <= p.num[c] && R.filled(S, cat, k) === w && R.openSlots(S, cat, k) === p.num[c] - w, () => `${cat} ${k}: filled ${R.filled(S, cat, k)}, open ${R.openSlots(S, cat, k)}. ${where()}`);
      });
      must('pool', same(real[c], pools[c]), () => `${cat}: ${real[c].map(p => p.name)} instead of ${pools[c].map(p => p.name)}. ${where()}`);
      const g = R.progress(S, cat, st);
      must('total', g.total === sum && g.left === sum - won && g.called === called && g.given === won - called && same(g.stuck, R.PUROKS.filter(k => { const i = ks.indexOf(R.PUROKS.indexOf(k)); return i >= 0 && place(counts[i], c) > 0 && !inOf[i]; })), () => `${cat}: ${JSON.stringify(g)}, numbers ${sum}, winners ${won}. ${where()}`);
      must('order', (R.blocked(S, cat) === '') === (c === now), () => `${cat}: "${R.blocked(S, cat)}", the round is ${CATS[now]}. ${where()}`);
    }
    const cur = R.current(S), calling = [...S.draws].some(d => d.status === 'called');
    if (now >= 0) must('stuck', cur && R.blocked(S, cur) === '' && R.pool(S, cur).length, where);
    else {
      must('stuck', cur === '', where);
      if (!calling) parts.forEach((p, i) => { // the end: everything is given, or nobody of that Purok is left. With enough names it is everything.
        const c = counts[i], missed = c.missed[0] + c.missed[1] + c.missed[2], enough = p.who.length - missed - c.away >= p.num[0] + p.num[1] + p.num[2], every = c.given.every((g, x) => g === p.num[x]);
        must('exact', (every || inOf[i] === 0) && (!enough || every), where);
      });
    }
    if (!S.draws.length) must('exact', same(R.short(S).map(x => x.purok + x.have + '/' + x.need), R.PUROKS.flatMap(k => { const i = ks.indexOf(R.PUROKS.indexOf(k)), p = parts[i], need = p ? p.num[0] + p.num[1] + p.num[2] : 0; return p && p.who.length < need ? [`${k}${p.who.length}/${need}`] : []; })), where);
    const wildOn = extras && now < 0 && wildLeft > 0 && back.length > 0, generalOn = now < 0 && inOf.some(Boolean);
    if (extras) {
      must('order', (R.blocked(S, 'wild') === '') === wildOn && (R.blocked(S, 'general') === '') === generalOn, where);
      must('pool', same(R.pool(S, 'wild'), wildLeft > 0 ? back.map(m => m.who) : []) && same(R.pool(S, 'general'), list.filter(m => person[m.n].state === 'in').map(m => m.who)), where);
      const g = R.progress(S, 'wild', st); must('total', g.total === wild && g.left === wildLeft, where);
    }

    /* every step from here. The step is done on the real raffle, the real code is asked again, and then it is undone. */
    const measure = () => { let m = 0; for (const x of R.stateMap(S).values()) m += x === 'in' || x === 'back' ? 2 : x === 'called' ? 1 : 0; return m; }, m0 = measure();
    const go = (step, i, c, who, wildTo, typed) => { // step: the name in the list of counts, or '' when the counts of that Purok stay as they are
      steps++; const next = parts.map((p, x) => (x === i ? { num: typed === undefined ? p.num : p.num.map((v, y) => (y === c ? typed : v)), who: who || p.who } : p)), k = R.PUROKS[ks[i]];
      const want = step ? after(counts[i], step, c, typed) : counts[i], got = count(next[i]);
      let ok = alike(want, got); if (ok) { const s2 = R.stateMap(S); let left = 0; for (const p of S.people) if (p.purok === k && s2.get(p.id) === 'in') left++; ok = left === want.in; for (let x = 0; x < 3 && ok; x++) ok = R.filled(S, CATS[x], k) === want.called[x] + want.given[x] && R.openSlots(S, CATS[x], k) === place(want, x) && R.total(S, CATS[x], k) === want.number[x]; }
      must('same', ok, () => `after "${step || 'a step outside the rounds'}" of ${CATS[c] || ''} in ${k}: the list says ${JSON.stringify(want)}, the test ${JSON.stringify(got)}, the code open ${CATS.map(x => R.openSlots(S, x, k))}. ${where()}`);
      visit(next, wildTo ?? wild);
    };
    const swap = (p, j, n) => p.who.map((x, y) => (y === j ? n : x));
    const smaller = what => { const m1 = measure(); must('ends', m1 >= 0 && m1 < m0, () => `${what}: ${m0} to ${m1}. ${where()}`); };
    parts.forEach((p, i) => {
      const k = R.PUROKS[ks[i]], mine = list.filter(m => m.i === i), someone = mine.find(m => person[m.n].state === 'in'), done = new Set();
      for (let c = 0; c < 3; c++) {
        const cat = CATS[c], offered = real[c].some(q => q.purok === k), w = counts[i].called[c] + counts[i].given[c];
        must('same', can(counts, 'draw', i, c) === (offered && !R.blocked(S, cat)) && can(counts, 'draw that started before', i, c) === offered, () => `may ${cat} be drawn in ${k}? ${where()}`);
        // game.js draws while nobody is being called. A spin that began before another device changed a number may land out of turn, so the turn is not asked for here.
        if (offered && !calling) { S.draws.push({ id: 'new', person: someone.who.id, cat, key: R.keyOf(S, cat, someone.who), status: 'called' }); smaller('draw'); go(can(counts, 'draw', i, c) ? 'draw' : 'draw that started before', i, c, swap(p, someone.j, move('draw', someone.n, c))); S.draws.pop(); }
        if (cross && someone && !calling) { // another device lowered the number while this one drew: both are kept, and prizesFrom reads the number as the winners already drawn
          S.draws.push({ id: 'new', person: someone.who.id, cat, key: R.keyOf(S, cat, someone.who), status: 'called' }); const read = R.prizesFrom(S.prizes, S.draws)[c].count, v = read[k];
          num[cat][k] = v; const want = after(counts[i], 'two devices cross', c); must('never', R.PUROKS.every(q => read[q] === (q === k ? Math.max(p.num[c], w + 1) : num[cat][q])), () => `${cat} ${k} is read as ${v} with ${w + 1} drawn. ${where()}`); smaller('draw');
          must('same', want.number[c] === v && want.in === counts[i].in - 1 && R.filled(S, cat, k) === want.called[c] + want.given[c] && R.openSlots(S, cat, k) === place(want, c), where); steps++;
          if (v <= puroks[i].most) visit(parts.map((q, x) => (x === i ? { num: q.num.map((n, y) => (y === c ? v : n)), who: swap(p, someone.j, move('draw', someone.n, c)) } : q)), wild);
          num[cat][k] = p.num[c]; S.draws.pop();
        }
        for (let v = w; v <= puroks[i].most; v++) if (v !== p.num[c]) { // every number the Prizes page allows, at every moment
          num[cat][k] = v; const real2 = R.pool(S, cat), cur2 = CATS.indexOf(R.current(S)), inside = real2.some(q => q.purok === k), others = pools[c].some(q => q.purok !== k);
          must('reopen', inside === (v > w && inOf[i] > 0) && (v > p.num[c] ? !inOf[i] || (cur2 >= 0 && cur2 <= c) : v > w || others || cur2 !== c), () => `${cat} ${k} from ${p.num[c]} to ${v}: ${real2.map(q => q.name)}, round ${CATS[cur2]}. ${where()}`);
          go('change the number', i, c, null, undefined, v); num[cat][k] = p.num[c];
        }
      }
      if (p.who.length < puroks[i].names) { S.people.push(people[ks[i]][4]); go('add a name', i, 0, [...p.who, 0]); S.people.pop(); }
      if (p.who.includes(0)) { const x = S.people.indexOf(mine[p.who.indexOf(0)].who), [gone] = S.people.splice(x, 1); go('remove a name', i, 0, p.who.toSpliced(p.who.indexOf(0), 1)); S.people.splice(x, 0, gone); }
      for (const m of mine) {
        if (done.has(m.n)) continue; done.add(m.n); const x = person[m.n], c = x.round ? x.cat : 0, open = (d, y) => (d.cat === 'wild' ? wildLeft > 0 : d.cat === 'general' || place(counts[i], y) > 0);
        const put = (d, step, name, w2) => { const y = S.draws.indexOf(d); S.draws.splice(y, 1); go(name, i, c, swap(p, m.j, move(step, m.n)), w2); S.draws.splice(y, 0, d); };
        const set = (d, to, step, name) => { const was = { ...d }; Object.assign(d, to); if (/present|miss/.test(step)) smaller(step); go(name, i, c, swap(p, m.j, move(step, m.n))); Object.assign(d, was); };
        if (m.d) {
          if (MAY.present[m.n]) { set(m.d, { status: 'given' }, 'present', x.round && 'present'); set(m.d, { status: 'missed' }, 'miss', x.round && 'miss'); }
          if (m.d.status === 'missed') { // game.js markGiven: an open place, and no other prize in their hands
            const ok = R.openSlots(S, m.d.cat, m.d.key) > 0 && !S.draws.some(d => d !== m.d && d.person === m.who.id && d.status !== 'missed');
            must('same', ok === (MAY['change to given'][m.n] && (!x.round || can(counts, 'change to given', i, c))) && ok === (open(m.d, c) && MAY['change to given'][m.n]), () => `may ${m.who.name} be changed to given? ${where()}`);
            if (ok) set(m.d, { status: 'given', back: false }, 'change to given', x.round && 'change to given');
            if (extras) { const to = x.first === 'back' ? 'mark as not back' : 'mark as back'; set(m.d, { back: x.first !== 'back' }, to, ''); }
          }
          const away = m.w ? ', still away' : ''; put(m.d, 'put back', x.round ? `put back ${m.d.status}${away}` : away ? '' : 'come back');
        }
        if (m.w) {
          if (MAY['wild present'][m.n]) { set(m.w, { status: 'given' }, 'wild present', ''); set(m.w, { status: 'missed' }, 'wild miss', ''); }
          if (m.w.status === 'missed') { const ok = R.openSlots(S, 'wild', 'all') > 0 && !S.draws.some(d => d !== m.w && d.person === m.who.id && d.status !== 'missed'); must('same', ok === (wildLeft > 0 && MAY['wild change to given'][m.n]), where); if (ok) set(m.w, { status: 'given' }, 'wild change to given', ''); }
          put(m.w, 'wild put back', m.d ? '' : 'come back');
        }
        if (extras && !calling) {
          if (wildOn && x.state === 'back') { must('same', MAY['wild draw'][m.n], where); S.draws.push({ id: 'new', person: m.who.id, cat: 'wild', key: R.keyOf(S, 'wild', m.who), status: 'called' }); smaller('Wild Card'); go('', i, 0, swap(p, m.j, move('wild draw', m.n))); must('pool', R.openSlots(S, 'wild', 'all') === wildLeft - 1, where); S.draws.pop(); }
          if (generalOn && x.state === 'in') { must('same', can(counts, 'go away', i, 0), where); S.draws.push({ id: 'new', person: m.who.id, cat: 'general', key: R.keyOf(S, 'general', m.who), status: 'called' }); smaller('General draw'); go('go away', i, 0, swap(p, m.j, move('draw', m.n, 3))); S.draws.pop(); }
        }
      }
    });
    if (extras) for (let v = wild - wildLeft; v <= extras; v++) if (v !== wild) { num.wild.all = v; must('total', R.progress(S, 'wild').total === v, where); steps++; visit(parts, v); num.wild.all = wild; }
    for (let i = 0; i < parts.length; i++) for (let c = 0; c < 3; c++) num[CATS[c]][R.PUROKS[ks[i]]] = 0;
  }
  tell(`${world.name}: ${states.toLocaleString('en')} states, ${steps.toLocaleString('en')} steps`);
  return { states, steps };
}

// How many states there are at all: every way to share the names over the places without going over a number, with at most one person being called.
// Worked out without taking a single step, so when the visit ends with the same amount, no state was missed.
function every(puroks) {
  const choose = (n, k) => { let x = 1; for (let i = 1; i <= k; i++) x = x * (n - k + i) / i; return x; }; // ways to pick k out of n
  const kinds = puroks.map(({ names, most }) => { // per Purok: states with nobody being called, and with one person being called
    let idle = 0, busy = 0; for (let a = 0; a <= most; a++) for (let b = 0; b <= most; b++) for (let c = 0; c <= most; c++) {
      const given = a + b + c, numbers = (most + 1 - a) * (most + 1 - b) * (most + 1 - c), rest = names - given; if (rest < 0) continue;
      idle += numbers * choose(rest + 4, 4); busy += numbers * choose(rest + 4, 4) * [a, b, c].filter(Boolean).length; // one of the winners is the one being called
    } return { idle, busy, names, most };
  });
  const [x] = kinds, n = kinds.length; if (kinds.every(k => k.names === x.names && k.most === x.most)) return choose(x.idle + n - 1, n) + x.busy * choose(x.idle + n - 2, n - 1);
  return kinds.reduce((a, k) => a * k.idle, 1) + kinds.reduce((a, k, i) => a + kinds.reduce((b, q, j) => b * (i === j ? q.busy : q.idle), 1), 0);
}

const one = (names, most) => ({ names, most });
const WORLDS = [
  { name: '1 Purok, up to 4 names, numbers 0 to 3', puroks: [one(4, 3)], cross: true },
  { name: '2 Puroks, up to 2 names each, numbers 0 to 1', puroks: [one(2, 1), one(2, 1)] },
  { name: '2 Puroks, up to 3 names next to 1 name, numbers 0 to 1', puroks: [one(3, 1), one(1, 1)] },
  { name: '3 Puroks, up to 1 name each, numbers 0 to 1', puroks: [one(1, 1), one(1, 1), one(1, 1)] },
  { name: 'with Wild Card and General draw: 1 Purok, up to 2 names, numbers 0 to 1, Wild Card 0 to 2', puroks: [one(2, 1)], extras: 2 },
];
const DEEP = [
  { name: '2 Puroks, up to 2 names each, numbers 0 to 2', puroks: [one(2, 2), one(2, 2)] },
  { name: '2 Puroks, up to 3 names and numbers 0 to 3 next to 1 name and 0 to 1', puroks: [one(3, 3), one(1, 1)] },
  { name: 'with Wild Card and General draw: 1 Purok, up to 3 names, numbers 0 to 2, Wild Card 0 to 2', puroks: [one(3, 2)], extras: 2 },
  { name: 'with Wild Card and General draw: 2 Puroks, up to 1 name each, numbers 0 to 1, Wild Card 0 to 2', puroks: [one(1, 1), one(1, 1)], extras: 2 },
];
test('every state small raffles can reach, with every number change at every moment', t => {
  let states = 0, steps = 0;
  for (const w of process.env.DEEP ? [...WORLDS, ...DEEP] : WORLDS) { const t0 = performance.now(), n = explore(w, s => t.diagnostic(`${s}, ${((performance.now() - t0) / 1000).toFixed(1)} s`)); states += n.states; steps += n.steps; if (!w.extras) assert.equal(n.states, every(w.puroks), 'every state that exists was visited'); }
  t.diagnostic(`in all ${states.toLocaleString('en')} states and ${steps.toLocaleString('en')} steps`);
  for (const [k, n] of Object.entries(seen)) { assert.ok(n > 0, NAMES[k]); t.diagnostic(`held ${n.toLocaleString('en')} times: ${NAMES[k]}`); }
});

/* ---- full size: 13 Puroks, 130 names ---- */
const dice = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; // the same seed gives the same raffle
function raffle(seed) {
  const next = dice(seed), rnd = n => Math.floor(next() * n), oneIn = n => rnd(n) === 0, S = { people: [], prizes: R.defaultPrizes(), draws: [] }, say = () => `seed ${seed}, after ${S.draws.length} draws`;
  for (let i = 0; i < 130; i++) { const purok = R.PUROKS[seed % 2 ? i % 13 : rnd(13)]; S.people.push({ id: 'n' + i, name: 'Name ' + i, purok, group: R.GROUPS[rnd(4)] }); }
  // the test's own record, kept by hand: never read back from the code
  const state = new Map(S.people.map(p => [p.id, 'in'])), left = Object.fromEntries(R.PUROKS.map(k => [k, S.people.filter(p => p.purok === k).length])), won = {}, num = {}, most = 1 + rnd(5);
  for (const c of CATS) { won[c] = Object.fromEntries(R.PUROKS.map(k => [k, 0])); num[c] = R.prize(S, c).count; for (const k of R.PUROKS) num[c][k] = rnd(most + 1); }
  const open = (c, k) => num[c][k] > won[c][k], canWin = c => R.PUROKS.reduce((n, k) => n + (open(c, k) ? left[k] : 0), 0), sum = o => R.PUROKS.reduce((n, k) => n + o[k], 0);
  const look = (c, numbers = true, st = R.stateMap(S)) => {
    const p = R.pool(S, c, st);
    must('pool', p.length === canWin(c) && new Set(p).size === p.length && p.every(x => state.get(x.id) === 'in' && open(c, x.purok)), () => `${c}: ${p.length} names instead of ${canWin(c)}. ${say()}`);
    if (numbers) { const g = R.progress(S, c, st); must('total', g.total === sum(num[c]) && g.left === g.total - sum(won[c]), () => `${c}: ${JSON.stringify(g)}. ${say()}`); } return p;
  };
  let changes = 0, returned = 0, drawn = 0, edits = rnd(40);
  const change = () => {
    const c = CATS[rnd(3)], k = R.PUROKS[rnd(13)], missed = S.draws.filter(d => d.status === 'missed'), what = rnd(4);
    if (what < 2) { const was = num[c][k], before = canWin(c), v = won[c][k] + (oneIn(9) ? rnd(R.MOST + 1 - won[c][k]) : rnd(4)), o = open(c, k); num[c][k] = v; look(c); must('reopen', canWin(c) - before === ((v > won[c][k]) - o) * left[k] && (v <= was || !left[k] || CATS.indexOf(R.current(S)) <= CATS.indexOf(c)), say); }
    else if (what === 2 && missed.length) { const d = missed[rnd(missed.length)], ok = R.openSlots(S, d.cat, d.key) > 0; must('never', ok === open(d.cat, d.key), say); if (ok) { d.status = 'given'; state.set(d.person, 'won'); won[d.cat][d.key]++; } }
    else if (S.draws.length) { const d = S.draws.splice(rnd(S.draws.length), 1)[0]; if (d.status !== 'missed') won[d.cat][d.key]--; state.set(d.person, 'in'); left[d.key]++; returned++; }
    else return; changes++;
  };
  for (;;) {
    while (edits && oneIn(4)) { edits--; change(); }
    const now = R.stateMap(S), cat = R.current(S, now), first = CATS.find(c => canWin(c) > 0) || ''; must('stuck', cat === first && (!cat || !oneIn(3) || R.blocked(S, cat) === ''), () => `${cat} instead of ${first}. ${say()}`);
    if (!cat) { if (!edits) break; edits--; change(); continue; }
    const other = CATS[rnd(3)]; if (other !== cat) must('order', R.blocked(S, other) !== '', () => `${other} is open during ${cat}. ${say()}`);
    const p = look(cat, oneIn(4), now), w = p[rnd(p.length)], d = { id: 'd' + drawn, person: w.id, cat, key: R.keyOf(S, cat, w), status: 'called' }; must('twice', !S.draws.some(x => x.person === w.id), () => `${w.name}. ${say()}`);
    S.draws.push(d); state.set(w.id, 'called'); left[w.purok]--; won[cat][w.purok]++; drawn++; must('ends', drawn <= 130 + returned, say);
    if (edits && oneIn(5)) { edits--; const c = CATS[rnd(3)], k = R.PUROKS[rnd(13)]; num[c][k] = won[c][k] + rnd(4); look(c); changes++; } // a number changed while a name is being called
    if (oneIn(8)) { d.status = 'missed'; state.set(w.id, 'missed'); won[cat][w.purok]--; } else { d.status = 'given'; state.set(w.id, 'won'); }
    must('never', won[cat][w.purok] <= num[cat][w.purok] && R.filled(S, cat, w.purok) === won[cat][w.purok], () => `${cat} ${w.purok}. ${say()}`);
  }
  const st = R.stateMap(S); for (const [id, x] of state) must('twice', st.get(id) === x, () => `${id} is ${st.get(id)}, not ${x}. ${say()}`);
  let full = 0; for (const k of R.PUROKS) { const all = S.people.filter(p => p.purok === k), missed = all.filter(p => state.get(p.id) === 'missed').length, need = CATS.reduce((n, c) => n + num[c][k], 0), exact = CATS.every(c => S.draws.filter(d => d.cat === c && d.key === k && d.status === 'given').length === num[c][k]); full += exact; must('exact', all.length - missed >= need ? exact : left[k] === 0, () => `${k} needs ${need}, has ${all.length}, missed ${missed}. ${say()}`); }
  return { drawn, changes, full };
}
const RAFFLES = 2000;
test(`${RAFFLES.toLocaleString('en')} random raffles with 13 Puroks, 130 names and numbers changed at random moments`, t => {
  const seed = Number(process.env.SEED) || Math.floor(Math.random() * 1e9), all = { drawn: 0, changes: 0, full: 0 }; t.diagnostic(`seeds ${seed} to ${seed + RAFFLES - 1}, repeat with SEED=${seed}`);
  for (let i = 0; i < RAFFLES; i++) for (const [k, n] of Object.entries(raffle(seed + i))) all[k] += n;
  t.diagnostic(`${all.drawn.toLocaleString('en')} draws, ${all.changes.toLocaleString('en')} changes by the Admin, ${all.full.toLocaleString('en')} of ${(RAFFLES * 13).toLocaleString('en')} Puroks ended with exactly their numbers, the others ran out of names`);
});

/* ---- numbers as they are saved ---- */
test('prizesFrom: whatever was saved becomes 13 valid numbers for each prize, never lower than the winners already drawn', () => {
  const draws = (cat, key, given, missed) => [...Array(given).fill('given'), ...Array(missed).fill('missed')].map((status, i) => ({ id: cat + i, person: 'p' + i, cat, key, status }));
  for (const cat of CATS) for (const k of ['P1', 'P13']) for (const won of [0, 1, 3]) for (const typed of [...Array(54).keys(), -1, 1.5, '4', null, undefined, NaN, Infinity]) {
    const usual = R.prize({ prizes: R.defaultPrizes() }, cat).count[k], good = Number.isInteger(typed) && typed >= 0 && typed <= 50 ? typed : usual, now = R.prizesFrom([{ id: cat, by: 'group', count: { [k]: typed, X: 9 } }], [...draws(cat, k, won, 2), ...draws(cat, 'P5', 0, 3)]);
    assert.equal(now.find(p => p.id === cat).count[k], Math.max(good, won), `${cat} ${k}: saved ${typed}, ${won} drawn`);
    const want = R.defaultPrizes(); want.find(p => p.id === cat).count[k] = Math.max(good, won); assert.deepEqual(now, want, 'every other number stays');
  }
});

test('a raffle saved while the Grand Prize went by Group: its Grand winners take their Purok\'s place, and the numbers count them', () => {
  const next = dice(3), rnd = n => Math.floor(next() * n);
  for (let n = 0; n < 200; n++) {
    const old = { people: Array.from({ length: 26 }, (_, i) => ({ id: 'n' + i, name: 'Name ' + i, purok: R.PUROKS[rnd(13)], group: R.GROUPS[rnd(4)] })), prizes: R.defaultPrizes(), draws: [] }; old.prizes[2] = { ...old.prizes[2], by: 'group', count: { BUK: 4, KAD: 3, BIN: 3, PNK: 3 } };
    for (const p of old.people.slice(0, rnd(14))) old.draws.push({ id: 'd' + p.id, person: p.id, cat: 'grand', key: p.group, status: rnd(5) ? 'given' : 'missed' });
    const S = R.upToDate(old), won = k => S.draws.filter(d => d.status === 'given' && S.people.find(p => p.id === d.person).purok === k).length;
    for (const k of R.PUROKS) { assert.equal(R.filled(S, 'grand', k), won(k)); assert.equal(R.total(S, 'grand', k), Math.max(1, won(k))); }
    assert.deepEqual(R.pool(S, 'grand').map(p => p.id), S.people.filter(p => !S.draws.some(d => d.person === p.id) && won(p.purok) < 1).map(p => p.id));
  }
});

/* ---- the real game.js takes the steps of the list ---- */
test('the real game.js: Start, Present, Not here, put back, change to given and changed numbers are the steps of the list', async t => {
  env.noStorage = true; mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  try {
    const { game, store, S } = await window_(), seed = Number(process.env.SEED) || Math.floor(Math.random() * 1e9), next = dice(seed), rnd = n => Math.floor(next() * n), did = {}; t.diagnostic(`seed ${seed}`);
    const shot = () => R.PUROKS.map(k => count({ num: CATS.map(c => R.prize(S(), c).count[k]), who: S().people.filter(p => p.purok === k).map(p => { const mine = S().draws.filter(d => d.person === p.id), f = mine.find(d => d.cat !== 'wild'), w = mine.find(d => d.cat === 'wild'); return code(!f ? 'none' : f.status === 'missed' && f.back ? 'back' : f.status, f ? ALL.indexOf(f.cat) : -1, w?.status || 'none'); }) }));
    const typed = (cat, k, v) => store.change(s => { R.prize(s, cat).count[k] = v; }), won = (cat, k) => R.filled(S(), cat, k);
    for (let n = 0; n < 1500; n++) {
      const s = store.fresh(); s.people = names({ P1: rnd(4), P7: rnd(4), P13: rnd(4) }); for (const c of CATS) for (const k of R.PUROKS) s.prizes.find(p => p.id === c).count[k] = s.people.some(p => p.purok === k) ? rnd(3) : 0; store.replaceAll(s);
      for (let turn = 0; turn < 40; turn++) {
        const was = shot(), L = S().live, idle = L.phase !== 'called'; let want = was;
        const now = (step, k, cat, v) => { did[step] = (did[step] || 0) + 1; if (step in MODEL.counts) want = want.map((c, i) => (R.PUROKS[i] === k ? after(c, step, CATS.indexOf(cat), v) : c)); }, home = id => S().people.find(p => p.id === id).purok;
        const d = S().draws[rnd(S().draws.length || 1)], act = rnd(6);
        if (!idle && act < 3) { const who = L.pick, ok = rnd(3), step = ok ? 'present' : 'miss'; mock.timers.tick(900); store.change(x => { x.live.until = Date.now() + 20000; }); game[step](); assert.equal(S().live.phase, ok ? 'given' : 'missed'); if (CATS.includes(L.cat)) now(step, home(who), L.cat); }
        else if (idle && act < 3) {
          const cat = [...ALL, 'wild'][rnd(5)], x = CATS.indexOf(cat), over = !was.some((c, i) => [0, 1, 2].some(e => c.in && place(c, e) > 0)), state = R.stateMap(S());
          const may = x >= 0 ? was.some((c, i) => can(was, 'draw', i, x)) : over && (cat === 'general' ? was.some(c => c.in) : !won('wild', 'all') && [...state.values()].includes('back'));
          game.standby(); game.ready(cat); assert.equal(S().live.phase === 'ready', may, `may ${cat} start?`); if (!may) continue;
          game.start(); const who = S().live.pick, k = home(who); assert.equal(S().live.phase, 'run');
          if (x >= 0 && rnd(2)) { // another device changes a number while the wall spins
            const c = CATS[rnd(3)], q = ['P1', 'P7', 'P13'][rnd(3)], v = won(c, q) + rnd(3); typed(c, q, v); now('change the number', q, c, v);
          }
          const lands = x < 0 || can(want, 'draw that started before', R.PUROKS.indexOf(k), x); mock.timers.tick(5000); assert.equal(S().live.phase, lands ? 'called' : 'ready', 'the spin lands exactly when the place is still open');
          if (lands) now(cat === 'wild' ? 'wild draw' : cat === 'general' ? 'go away' : can(want, 'draw', R.PUROKS.indexOf(k), x) ? 'draw' : 'draw that started before', k, cat);
        } else if (act === 3 && d) {
          const mine = S().draws.filter(x => x.person === d.person), k = home(d.person), kind = CATS.includes(d.cat) ? `put back ${d.status}${mine.length > 1 ? ', still away' : ''}` : mine.length > 1 ? 'wild put back' : 'come back';
          assert.equal(game.putBack(d.id), ''); now(kind, k, d.cat); assert.ok(!S().draws.some(x => x.id === d.id));
        } else if (act === 4 && d) {
          const p = person[code(...(() => { const f = S().draws.find(x => x.person === d.person && x.cat !== 'wild'), w = S().draws.find(x => x.person === d.person && x.cat === 'wild'); return [!f ? 'none' : f.status === 'missed' && f.back ? 'back' : f.status, f ? ALL.indexOf(f.cat) : -1, w?.status || 'none']; })())], k = home(d.person), i = R.PUROKS.indexOf(k);
          const step = d.cat === 'wild' ? 'wild change to given' : 'change to given', may = MAY[step][p.n] && (CATS.includes(d.cat) ? can(was, 'change to given', i, CATS.indexOf(d.cat)) : d.cat === 'general' || won('wild', 'all') < 1);
          if (rnd(2) || d.status !== 'missed') { assert.equal(game.markGiven(d.id) === '', may, `${step}: ${JSON.stringify(p)}`); if (may) now(CATS.includes(d.cat) ? step : 'given outside the rounds', k, d.cat); } else { game.markBack(d.id, !d.back); now('mark as back', k, d.cat); }
        } else if (act === 5) { const c = CATS[rnd(3)], k = ['P1', 'P7', 'P13'][rnd(3)], v = won(c, k) + rnd(3); typed(c, k, v); now('change the number', k, c, v); }
        const got = shot(); got.forEach((g, i) => assert.ok(alike(g, want[i]), `seed ${seed}, raffle ${n}, ${R.PUROKS[i]}: the list says ${JSON.stringify(want[i])}, game.js ${JSON.stringify(g)}`));
        assert.ok(S().draws.filter(x => x.status === 'called').length <= 1, 'one person at a time');
      }
    }
    t.diagnostic(Object.entries(did).map(([k, n]) => `${k} ${n}`).join(', ')); for (const s of ['draw', 'draw that started before', 'present', 'miss', 'change to given', 'put back called', 'put back given', 'put back missed', 'change the number', 'go away', 'come back']) assert.ok(did[s] > 0, `${s} never happened`);
  } finally { mock.timers.reset(); }
});

/* ---- the real Prizes page ---- */
test('the real Prizes page: every typed number is saved between the winners already drawn and 50, and the total and the names that can win follow at once', async t => {
  class El { // just enough of a page for prizes.js
    constructor(tag) { Object.assign(this, { tag, kids: [], on: {}, value: '', textContent: '', type: '', id: '', min: '', max: '', hidden: false, disabled: false }); }
    append(...k) { this.kids.push(...k); } addEventListener(t, f) { this.on[t] = f; } setAttribute(k, v) { this[k] = v; } remove() {} get all() { return [this, ...this.kids.flatMap(k => (k instanceof El ? k.all : []))]; }
  }
  env.noStorage = true; mock.timers.enable({ apis: ['setTimeout'] }); t.after(() => mock.timers.reset()); globalThis.matchMedia = () => ({ matches: false }); globalThis.document = { createElement: t => new El(t), querySelector: () => null, body: new El('body'), activeElement: null };
  const { prizes } = await import('../site/js/prizes.js'), store = await import('../site/js/store.js'), next = dice(7), rnd = n => Math.floor(next() * n); let typedIn = 0;
  for (let n = 0; n < 20; n++) {
    const s = store.fresh(); s.people = R.PUROKS.flatMap(k => names({ [k]: rnd(6) })); for (const c of CATS) for (const k of R.PUROKS) R.prize(s, c).count[k] = rnd(4);
    for (let i = rnd(40); i > 0; i--) { const c = R.current(s); if (!c) break; const p = R.pool(s, c), w = p[rnd(p.length)]; s.draws.push({ id: 'd' + i, person: w.id, cat: c, key: w.purok, status: rnd(6) ? 'given' : 'missed' }); }
    store.replaceAll(s); const main = new El('main'), page = prizes(main), S = store.get, box = (c, k) => main.all.find(e => e.id === `n-${c}-${k}`);
    const gone = new Set(s.draws.map(d => d.person)), won = (c, k) => s.draws.filter(d => d.cat === c && d.key === k && d.status === 'given').length, num = Object.fromEntries(CATS.map(c => [c, { ...R.prize(s, c).count }]));
    const shown = () => { page.update(); for (const c of CATS) { const part = main.all.find(e => e['data-cat'] === c), said = part.all.map(e => e.textContent).filter(x => x !== ''); // the total, how many are given, how many names can win
      const total = R.PUROKS.reduce((a, k) => a + num[c][k], 0), can = S().people.filter(p => !gone.has(p.id) && num[c][p.purok] > won(c, p.purok)).length; assert.ok(said.map(String).includes(String(total)), `${c}: total ${total}, shown ${said}`); const words = said.join(' ').match(/(\d+) names? can win/), left = total - R.PUROKS.reduce((a, k) => a + won(c, k), 0); assert.ok(words ? Number(words[1]) === can : !left, `${c}: ${can} can win, shown ${said}`); for (const k of R.PUROKS) { assert.equal(box(c, k).value, num[c][k]); assert.equal(box(c, k).min, won(c, k)); } } };
    shown();
    for (let i = 0; i < 25; i++) {
      const c = CATS[rnd(3)], k = R.PUROKS[rnd(13)], low = won(c, k), v = [low - 1, low, low + 1, low + 2, 0, -5, 2.4, 2.6, 49, 50, 51, 1e9, '', 'x', ' ', '3'][rnd(16)], b = box(c, k), x = Number(v), spin = rnd(8) === 0;
      if (spin) store.change(q => { q.live = { phase: 'run' }; }); b.value = String(v); b.on.change(); typedIn++;
      if (!spin && String(v).trim() !== '' && Number.isFinite(x)) num[c][k] = Math.max(low, Math.min(50, Math.round(x)));
      assert.equal(R.total(S(), c, k), num[c][k], `typed "${v}" with ${low} drawn${spin ? ', while the wall spins' : ''}`); assert.equal(Number(b.value), num[c][k]); if (spin) store.change(q => { q.live = { phase: 'standby' }; }); shown();
    }
  }
  assert.equal(typedIn, 500);
});
