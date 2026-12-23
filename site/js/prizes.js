// How many times each Purok and Group wins. The numbers save by themselves.
import * as R from './rules.js';
import * as game from './game.js';
import { get, change } from './store.js';
import { h, toast, plural } from './dom.js';

const MOST = 50, WAIT = 'Wait for the spin to finish.';
const HOW = { purok: 'Times each Purok wins', group: 'Times each Group wins', back: 'Winners, from people who missed and came back' };

export function prizes(main) {
  const busy = h('p.note', {}, 'The wall is spinning. These numbers can change when it stops.');
  const fields = [], totals = [];
  const root = h('div.prizes', {}, h('div.head', {}, h('div', {}, h('h1', {}, 'Prizes'), h('p', {}, 'Changes save by themselves. These aren\'t shown on the raffle screen.'))), busy);
  for (const pr of get().prizes.filter(p => p.count)) {
    const total = h('b.num'), given = h('span.soft'); totals.push({ cat: pr.id, total, given });
    const nums = h('div.nums' + (pr.by === 'back' ? '.one' : ''), {}, Object.keys(pr.count).map(k => {
      const name = k === 'all' ? 'Winners' : k;
      const input = h('input', { type: 'number', inputMode: 'numeric', step: 1, max: MOST, id: `n-${pr.id}-${k}`, onchange: () => save(pr.id, k, input), onkeydown: e => { if (e.key === 'Enter') input.blur(); } });
      input.setAttribute('aria-label', `${pr.label}, ${name}`); fields.push({ cat: pr.id, k, input });
      return h('label', { htmlFor: input.id }, name, input);
    }));
    root.append(h('section.kind', { 'data-cat': pr.id }, h('div', {}, h('h2', {}, pr.label), h('p.total', {}, total, ' in all'), given), h('div', {}, h('p.lab', {}, HOW[pr.by]), nums)));
  }
  main.append(root);

  function save(cat, k, input) {
    const S = get(), was = R.total(S, cat, k), low = R.filled(S, cat, k), typed = input.value.trim() === '' ? NaN : Number(input.value);
    if (game.isSpinning()) { input.value = was; return toast(WAIT); }
    if (!Number.isFinite(typed)) { input.value = was; return; }
    const v = Math.max(low, Math.min(MOST, Math.round(typed)));
    if (typed < low) toast(`${plural(low, 'winner')} already drawn, so it can't go lower.`); else if (typed > MOST) toast(`The most is ${MOST}.`);
    input.value = v;
    const p = R.prize(S, cat);
    if (v !== was) change(S => { R.prize(S, cat).count[k] = v; }, `${p.label}${k === 'all' ? '' : ' ' + k}: ${plural(v, 'winner')}`);
  }
  function update() {
    const S = get(), hold = game.isSpinning();
    busy.hidden = !hold;
    for (const { cat, k, input } of fields) {
      input.disabled = hold; input.min = R.filled(S, cat, k);
      if (document.activeElement !== input) input.value = R.total(S, cat, k);
    }
    for (const t of totals) { const g = R.progress(S, t.cat); t.total.textContent = g.total; t.given.textContent = `${g.given} given`; }
  }
  update();
  return { update, destroy: () => root.remove() };
}
