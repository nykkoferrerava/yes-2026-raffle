// How many times each Purok wins. The numbers save by themselves.
// A page that was open while a new version went online can load this file beside the rules.js it already has, so newer names are checked first.
import * as R from './rules.js';
import * as game from './game.js';
import { get, change } from './store.js';
import { h, toast, plural } from './dom.js';

const MOST = R.MOST || 50, WAIT = 'Wait for the spin to finish.';
const HOW = { purok: 'Times each Purok wins', back: 'Winners, from people who missed and came back' };

export function prizes(main) {
  const busy = h('p.note', {}, 'The wall is spinning. These numbers can change when it stops.');
  const fields = [], totals = [];
  const root = h('div.prizes', {}, h('div.head', {}, h('div', {}, h('h1', {}, 'Prizes'), h('p', {}, 'Changes save by themselves. These aren\'t shown on the raffle screen.'))), busy);
  for (const pr of get().prizes.filter(p => p.count)) {
    const total = h('b.num'), given = h('span.soft'), can = h('span.soft'); totals.push({ cat: pr.id, total, given, can });
    const nums = h('div.nums' + (pr.by === 'back' ? '.one' : ''), {}, Object.keys(pr.count).map(k => {
      const name = k === 'all' ? 'Winners' : k;
      const input = h('input', { type: 'number', inputMode: 'numeric', step: 1, max: MOST, id: `n-${pr.id}-${k}`, onchange: () => save(pr.id, k, input), onkeydown: e => { if (e.key === 'Enter') input.blur(); } });
      input.setAttribute('aria-label', `${pr.label}, ${name}`); fields.push({ cat: pr.id, k, input });
      return h('label', { htmlFor: input.id }, name, input);
    }));
    root.append(h('section.kind', { 'data-cat': pr.id }, h('div', {}, h('h2', {}, pr.label), h('p.total', {}, total, ' in all'), h('p.soft.left', {}, given, can)), h('div', {}, h('p.lab', {}, HOW[pr.by]), nums)));
  }
  main.append(root);

  function save(cat, k, input) {
    const S = get(), was = R.total(S, cat, k), low = R.filled(S, cat, k), typed = input.value.trim() === '' ? NaN : Number(input.value);
    if (game.isSpinning()) { input.value = was; return toast(WAIT); }
    if (!Number.isFinite(typed)) { input.value = was; return; }
    const v = Math.max(low, Math.min(MOST, Math.round(typed)));
    const say = typed < low ? [`${plural(low, 'winner')} already drawn, so it can't go lower.`] : typed > MOST ? [`The most is ${MOST}.`] : [];
    input.value = v;
    const p = R.prize(S, cat);
    if (v !== was) change(S => { R.prize(S, cat).count[k] = v; }, `${p.label}${k === 'all' ? '' : ' ' + k}: ${plural(v, 'winner')}`);
    const few = v > was && R.short(get()).find(x => x.purok === k); if (few && get().people.length && R.shortLine) say.push(R.shortLine(few));
    if (say.length) toast(say.join(' '));
  }
  function update() {
    const S = get(), st = R.stateMap(S), hold = game.isSpinning();
    busy.hidden = !hold;
    for (const { cat, k, input } of fields) {
      input.disabled = hold; input.min = R.filled(S, cat, k);
      if (document.activeElement !== input) input.value = R.total(S, cat, k);
    }
    for (const t of totals) { const g = R.progress(S, t.cat, st), n = R.pool(S, t.cat, st).length; t.total.textContent = g.total; t.given.textContent = `${g.given} given`; t.can.textContent = g.left && (n || t.cat !== 'wild') ? `, ${plural(n, 'name')} can win` : ''; } // the Wild Card has nobody until someone comes back
  }
  update();
  return { update, destroy: () => root.remove() };
}
