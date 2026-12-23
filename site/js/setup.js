// Event settings, sound, starting over, and the history.
import * as R from './rules.js';
import * as store from './store.js';
import * as game from './game.js';
import * as sound from './sound.js';
import { told } from './told.js';
import { h, toast, ask, time, head, field } from './dom.js';
const { get, change } = store;

export function setup(root) {
  const inputs = [['short', 'Short name', 16], ['name', 'Event name', 40]].map(([k, label, max]) => {
    const i = h('input', { type: 'text', id: 'ev-' + k, maxLength: max, value: get().event[k], onchange: () => { const v = R.cleanName(i.value); if (!v) { i.value = get().event[k]; return; } change(S => { S.event[k] = v; }, `${label}: ${v}`); toast('Saved'); } });
    return [k, i, field(label, 'ev-' + k, i)];
  });
  const secs = h('div.seg', { role: 'group', 'aria-label': 'Time to come forward' }, [10, 20, 30].map(n => h('button', { type: 'button', onclick: () => change(S => { S.event.secs = n; }, `Time to come forward: ${n} seconds`) }, n + ' seconds')));
  const checks = [['fx', 'Sound effects'], ['voice', 'Voice reads the name']].map(([k, t]) => { const i = h('input', { type: 'checkbox', checked: get().event[k], onchange: () => { change(S => { S.event[k] = i.checked; }, `${t} ${i.checked ? 'on' : 'off'}`); if (!i.checked) sound.hush(); } }); return [k, i, h('label', {}, i, t)]; });
  const vol = h('input', { type: 'range', min: 0, max: 100, value: get().event.vol, onchange: () => change(S => { S.event.vol = +vol.value; }) });
  const test = h('button.btn', { onclick: async () => { sound.wake(); sound.chime(); await new Promise(r => setTimeout(r, 900)); await sound.say('Congratulations, Juan Dela Cruz!'); sound.applause(); } }, 'Test the sound');
  const clear = h('button.btn.danger', { onclick: async () => {
    if (game.isBusy()) return toast('Finish the draw on screen first.');
    if (!await ask({ title: 'Clear every draw?', text: 'All winners are removed and everyone goes back in the draw. The names stay. This cannot be undone.', type: 'CLEAR', yes: 'Clear the draws', danger: true })) return;
    if (!await told(game.clearDraws)) toast('Every draw cleared');
  } }, 'Clear the draws, keep the names');
  const wipe = h('button.btn.danger', { onclick: async () => {
    if (game.isBusy()) return toast('Finish the draw on screen first.');
    const gone = store.online ? 'Every name, draw and sign-in is removed from every device. Only your own sign-in stays.' : 'Every name, draw and sign-in in this browser is removed, yours too.';
    if (!await ask({ title: 'Start again with nothing?', text: gone + ' This cannot be undone.', type: 'DELETE', yes: 'Remove everything', danger: true })) return;
    if (game.isBusy()) return toast('Finish the draw on screen first.');
    sound.hush(); const no = await store.wipe(); if (no) toast(no);
  } }, 'Start again with nothing');
  const log = h('tbody'); let logKey = '';
  const sec = (title, ...kids) => h('section.set', {}, h('h2', {}, title), h('div', {}, kids));
  root.append(head('Setup', h('p.soft', {}, 'Changes save by themselves.')),
    sec('Event', h('div.event', {}, inputs.map(x => x[2]))),
    sec('Time to come forward', secs),
    sec('Sound', h('div.checks', {}, checks.map(x => x[2]), h('label', {}, 'Volume', vol), test)),
    sec('Start over', h('div.acts3', {}, clear, wipe)),
    sec('History', h('div.log', { tabIndex: 0, role: 'region', 'aria-label': 'History' }, h('table', {}, log))));
  function update() {
    const S = get();
    for (const [k, i] of inputs) if (document.activeElement !== i) i.value = S.event[k];
    for (const [k, i] of checks) i.checked = S.event[k];
    if (document.activeElement !== vol) vol.value = S.event.vol;
    [...secs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(S.event.secs === [10, 20, 30][i])));
    const key = S.log.length + ':' + S.log[0]?.at; if (key === logKey) return; logKey = key; let done = 0, typed = 0; // an Encoder's lines never push an Admin's off the list
    log.replaceChildren(...(S.log.length ? S.log.filter(l => (l.e ? ++typed <= 100 : ++done <= 300)).map(l => h('tr', {}, h('td.num.soft', {}, time(l.at)), h('td', {}, l.who), h('td', {}, l.what))) : [h('tr', {}, h('td.soft', {}, 'Nothing yet.'))]));
  }
  update(); return { update };
}
