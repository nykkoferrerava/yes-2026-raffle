// Every draw, newest first, with what an Admin can still change.
import * as R from './rules.js';
import * as game from './game.js';
import { get } from './store.js';
import { h, toast, time, plural, ask, copy } from './dom.js';

const STATUS = { given: 'Given', missed: 'Missed', called: 'Being called' };
const COLS = ['No.', 'Name', 'Purok', 'Group', 'Prize', 'Time', 'Result'];
// a spreadsheet would run a cell that starts like a sum, so it is pasted as text
const cell = v => (/^[=+\-@]/.test(v) ? "'" + v : String(v));

export function winners(main) {
  let show = 'all';
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Result' }, [['all', 'All'], ['given', 'Given'], ['missed', 'Missed']].map(([k, t]) => h('button', { type: 'button', 'data-k': k, onclick: () => { show = k; update(); } }, t)));
  const find = h('input', { type: 'search', id: 'find', placeholder: 'Name, Purok or Group', autocomplete: 'off', spellcheck: false, oninput: () => update() });
  find.setAttribute('aria-label', 'Search the winners');
  const body = h('tbody'), tally = h('dl.score'), back = h('p.soft'), none = h('p.none');
  const rows = S => {
    const q = R.sameKey(find.value);
    return S.draws.map((d, i) => ({ d, n: i + 1, p: R.personById(S, d.person) || { name: 'Removed', purok: '', group: '' } }))
      .filter(({ d, p }) => (show === 'all' || d.status === show) && (!q || R.sameKey(p.name).includes(q) || R.sameKey(p.purok) === q || R.sameKey(p.group) === q))
      .reverse();
  };
  const copyList = () => {
    const S = get(), list = rows(S).reverse();
    if (!list.length) return toast('There is nothing to copy yet.');
    copy([COLS.join('\t'), ...list.map(({ d, n, p }) => [n, p.name, p.purok, p.group, R.prize(S, d.cat).label, time(d.at), STATUS[d.status]].map(cell).join('\t'))].join('\n'), `Copied ${plural(list.length, 'row')}. Paste into a spreadsheet.`);
  };
  const root = h('div.winners', {},
    h('div.head', {}, h('div', {}, h('h1', {}, 'Winners'), back), h('div.acts', {}, h('button.btn', { type: 'button', onclick: copyList }, 'Copy this list'))),
    tally, h('div.tools2', {}, seg, find),
    h('div.scroll', {}, h('table', {}, h('thead', {}, h('tr', {}, COLS.map(c => h('th', { scope: 'col' }, c)), h('th', { scope: 'col' }, h('span.sr', {}, 'Change')))), body)), none);
  main.append(root);

  const tell = (no, yes) => toast(no || yes);
  function actions(d, p, state) {
    const b = (act, text, onclick) => h('button.btn.sm', { type: 'button', 'data-f': d.id + act, onclick }, text);
    return h('div.acts2', {},
      d.status === 'missed' && d.cat !== 'wild' && ['missed', 'back'].includes(state) && b('back', d.back ? 'Not back' : 'Back in the hall', () => tell(game.markBack(d.id, !d.back), d.back ? `${p.name} is back in the hall` : `${p.name} is marked as not back`)),
      d.status === 'missed' && b('given', 'Change to given', () => tell(game.markGiven(d.id), 'Changed to given')),
      b('put', 'Put back', async () => {
        if (game.action().take) return toast(game.ELSEWHERE);
        if (await ask({ title: `Put ${p.name} back?`, text: 'This draw is undone. The name returns to the draw and the place opens again.', yes: 'Put back' })) tell(game.putBack(d.id), `${p.name} is back in the draw`);
      }));
  }
  function update() {
    const S = get(), st = R.stateMap(S), list = rows(S), waiting = [...st.values()].filter(x => x === 'back').length;
    back.textContent = waiting ? `${plural(waiting, 'person', 'people')} back in the hall for the Wild Card.` : 'If someone who missed comes back, mark them here for the Wild Card.';
    tally.replaceChildren(...S.prizes.filter(p => R.ROUNDS.includes(p.id) || S.draws.some(d => d.cat === p.id)).map(p => {
      const g = R.progress(S, p.id, st), missed = S.draws.filter(d => d.cat === p.id && d.status === 'missed').length;
      return h('div', {}, h('dt', {}, p.label), h('dd', {}, h('b.num', {}, g.total == null ? `${g.given} given` : `${g.given} of ${g.total}`), h('span.soft', {}, `${missed} missed`)));
    }));
    for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.k === show));
    const focus = document.activeElement?.dataset?.f;
    body.replaceChildren(...list.map(({ d, n, p }) => h('tr', {},
      h('td.num.no', {}, n), h('td.name', {}, h('b', {}, p.name)), h('td', {}, p.purok), h('td', {}, p.group), h('td', {}, R.prize(S, d.cat).label), h('td.num', {}, time(d.at)),
      h('td', {}, h('span.st.' + d.status, {}, STATUS[d.status] + (d.status === 'missed' && st.get(d.person) === 'back' ? ', now back' : ''))),
      h('td.do', {}, actions(d, p, st.get(d.person))))));
    if (focus) body.querySelector(`[data-f="${focus}"]`)?.focus();
    none.textContent = list.length ? '' : S.draws.length ? 'Nothing matches.' : 'No draws yet.';
  }
  update();
  return { update, destroy: () => root.remove() };
}
