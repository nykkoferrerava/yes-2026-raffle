// Run the raffle: the Admin's desk on the night. The stage as the hall sees it, one big button, and the record beside it.
// While the wall spins S.live holds the winner already. Nothing in here may read L.pick or L.draw until the name is called.
import * as R from './rules.js';
import * as game from './game.js';
import { get, watched } from './store.js';
import { createScreen } from './screen.js';
import { presenter, keys, guard, press, undoDraw, cameLate, takeStage } from './present.js';
import { told, isSending, onSending } from './told.js';
import { h, plural, release } from './dom.js';

const label = (S, cat) => R.prize(S, cat).label;
const stuckLine = (S, cat, k) => { const n = R.openSlots(S, cat, k); return `${k} has nobody left. ${n} ${label(S, cat)}${n === 1 ? '' : 's'} can't be given.`; };

// One round in the record. Places are marks, never buttons: nobody chooses a Purok.
function round(S, cat, open, waitFor) {
  const p = R.prize(S, cat), pg = R.progress(S, cat), done = !!S.people.length && (!pg.left || !R.pool(S, cat).length);
  const note = open ? '' : !S.people.length ? 'Add names first.' : done ? 'Finished' : waitFor && waitFor !== cat ? `Finish the ${label(S, waitFor)} first.` : 'Next';
  const sec = h('section.round' + (open ? '.open' : done ? '.done' : '.locked'), { 'data-cat': cat },
    h('header', {}, h('h2', {}, p.label), done && !open && h('span.state', {}, note), h('b.num', {}, `${pg.given} of ${pg.total}`)),
    !done && !open && h('p.state', {}, note));
  if (open) sec.append(h('ul.places.' + p.by, {}, Object.keys(p.count).map(k => {
    const t = R.total(S, cat, k), mine = S.draws.filter(d => d.cat === cat && d.key === k && d.status !== 'missed'), n = mine.length, called = mine.filter(d => d.status === 'called').length;
    const say = t ? `${k}: ${n} of ${t} filled` : `${k}: no places`;
    return h('li' + (t && n >= t ? '.full' : ''), { 'data-key': k }, h('span.k', {}, k),
      h('span.marks', { role: 'img', 'aria-label': say }, t > 6 ? `${n} of ${t}` : Array.from({ length: t }, (_, i) => h('i' + (i < n - called ? '.f' : i < n ? '.c' : '')))));
  })));
  if ((open || done) && S.draws.length) for (const k of pg.stuck) sec.append(h('p.stuck', {}, stuckLine(S, cat, k)));
  return sec;
}

export function run(main) {
  const frame = h('div.frame'), full = presenter(frame);
  const big = h('button.btn.main', { type: 'button', onclick: () => guard(press) });
  const side = h('button.btn.side', { type: 'button', onclick: () => guard(game.miss) }, 'Not here');
  const why = h('p.why', { role: 'status' });
  const came = h('button.btn', { type: 'button', onclick: cameLate }, 'Change to given');
  const undo = h('button.btn', { type: 'button', onclick: undoDraw }, 'Put this draw back');
  const clear = h('button.btn', { type: 'button', onclick: () => told(game.standby) }, 'Show the event name');
  const who = h('p.keys.sound', { role: 'status', hidden: true }); // where the sound is, when there is more than one device
  const note = h('p.note'), rounds = h('div.rounds');
  const extras = R.EXTRAS.map(cat => ({ cat, b: h('button.btn', { type: 'button', onclick: () => guard(() => game.ready(cat)) }), p: h('p', { id: 'why-' + cat }) }));
  extras.forEach(x => x.b.setAttribute('aria-describedby', 'why-' + x.cat));
  const root = h('div.run', { onclick: release },
    h('div.desk', {},
      h('div.deskhead', {}, h('h1', {}, 'Run the raffle'), h('button.btn.present', { type: 'button', onclick: () => takeStage(full) }, 'Present full screen')),
      frame,
      h('div.big', {}, big, side),
      why, who,
      h('div.after', {}, came, undo, clear),
      h('p.keys', {}, 'Space or a clicker does the next step. Enter means present. N means not here.')),
    h('aside', { 'aria-label': 'Where the raffle is' }, note, rounds, h('div.extras', {}, extras.map(x => h('div', {}, x.b, x.p)))));
  main.append(root);
  const view = createScreen(frame, { small: true }), off = keys(full.leave);
  let drawn = '', still = null;

  function update() {
    const S = get(), L = S.live, phase = L.phase, busy = game.isBusy(), a = game.action(S), sent = isSending(); // sent: a press is on its way to the device that presents
    const shown = ['called', 'given', 'missed'].includes(phase);
    const d = shown ? S.draws.find(d => d.id === L.draw) : null, w = d && R.personById(S, d.person);

    big.textContent = sent ? 'Sending…' : a.text; big.disabled = !!a.off || sent;
    side.classList.toggle('off', phase !== 'called'); side.disabled = phase !== 'called' || !L.until || sent;
    const by = game.presenter(), say = by ? `${by} is presenting on another device. All the sound plays there.` : game.presenting() || S.desk?.show ? 'This device is presenting. All the sound plays here.' : watched() ? 'Nobody is presenting. Press Present full screen on the device with the speakers, and all the sound plays there.' : '';
    if (who.textContent !== say) who.textContent = say; who.hidden = !say;
    why.textContent = a.why ? a.why
      : phase === 'standby' ? (S.people.length ? 'The hall sees the event name.' : 'Add names before the raffle can start.')
      : phase === 'ready' ? `${plural(R.pool(S, L.cat).length, 'name')} can win the ${label(S, L.cat)}.`
      : phase === 'run' ? `Spinning for the ${label(S, L.cat)}.`
      : !w ? ''
      : phase === 'called' ? `${w.name}, ${w.purok}, ${w.group}, for the ${label(S, L.cat)}.`
      : phase === 'given' ? `${w.name} is saved in Winners.`
      : d.cat === 'wild' || d.key === 'all' ? `${w.name} missed. If they have just arrived, press Change to given.`
      : `The place stays with ${d.key}. If ${w.name} has just arrived, press Change to given.`;
    came.hidden = phase !== 'missed' || !d; undo.hidden = !w; clear.hidden = busy || phase === 'standby'; came.disabled = undo.disabled = clear.disabled = sent;

    const lacking = S.draws.length ? [] : R.shortText(S);
    note.hidden = !lacking.length;
    note.textContent = lacking.join(' ');

    const cur = R.current(S), at = R.ROUNDS.indexOf(L.cat);
    // the round on the stage stays open until the stage moves on, unless an earlier one has places again
    const open = phase !== 'standby' && at >= 0 && (busy || !cur || R.ROUNDS.indexOf(cur) >= at) ? L.cat : cur;
    const next = R.ROUNDS.map(c => round(S, c, c === open, busy && at >= 0 ? L.cat : cur));
    const html = next.map(e => e.outerHTML).join('');
    if (html !== drawn) { drawn = html; rounds.replaceChildren(...next); }

    const back = [...R.stateMap(S).values()].filter(x => x === 'back').length;
    for (const x of extras) {
      const no = R.blocked(S, x.cat);
      x.b.textContent = label(S, x.cat); x.b.disabled = busy || !!no || sent;
      x.p.textContent = no || (busy ? 'Wait for the draw on screen.' : x.cat === 'wild' ? `${back} back in the hall.` : `${plural(R.pool(S, x.cat).length, 'name')} left.`);
    }
  }
  update(); still = onSending(update);
  return { update, destroy() { off(); still(); full.destroy(); view.destroy(); root.remove(); } };
}
