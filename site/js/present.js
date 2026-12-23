// Full screen for the raffle screen: the control strip, the keys, and the screen on its own (#screen).
// Nothing in here starts, stops or changes a draw by itself. It only passes a press on to game.js.
import * as game from './game.js';
import * as sound from './sound.js';
import { get, subscribe, isAdmin, online } from './store.js';
import { createScreen } from './screen.js';
import { told, isSending, onSending } from './told.js';
import { h, toast, ask, release } from './dom.js';

// A shaky hand or a double click must not do two steps. And when the raffle has just moved by itself, because the timer
// ran out or another Admin pressed, a press already on its way was meant for the step before, so it does nothing.
let last = -1000, moved = -1000, own = false, where = get().live.phase + (get().live.draw || '');
subscribe(S => { const now = S.live.phase + (S.live.draw || ''); if (now === where) return; where = now; if (!own) moved = performance.now(); });
export function guard(f) { const n = performance.now(); if (isSending() || n - last < 350 || n - moved < 600) return; last = n; sound.wake(); own = true; try { told(f); } finally { own = false; } }

// The big button.
export const press = () => game.action().run?.();
// Present full screen puts the sound on this device. When another device has it, that is asked about first.
export async function takeStage(full) {
  const by = game.presenter();
  if (by && !await ask({ title: 'Present from this device?', text: `${by} is presenting on another device. The sound moves to this one. Every Admin can still run the draw.`, yes: 'Present from here' })) return;
  full.enter(); const no = await game.show(!!by); if (no) toast(no); // full screen first: a browser allows it only right after the click
}

// Undoes the draw that is on the stage, after a question. Used by the Run page and by the strip.
export async function undoDraw() {
  const id = get().live.draw, d = get().draws.find(d => d.id === id), name = d && get().people.find(p => p.id === d.person)?.name;
  if (!name || !await ask({ title: `Put ${name} back?`, text: 'This draw is undone. The name returns to the draw and the place opens again.', yes: 'Put back' })) return;
  sound.wake(); await told(() => game.putBack(id));
}
export const cameLate = () => told(() => game.markGiven(get().live.draw));

// Space, the arrows and page keys of a presentation clicker, Enter, N and Esc.
export function keys(leave) {
  const on = e => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') return leave?.();
    const f = { ' ': game.step, ArrowRight: game.step, PageDown: game.step, Enter: game.present, n: game.miss, N: game.miss }[e.key];
    const at = document.activeElement;
    if (!f || !game.mayRun() || at?.matches('input,select,textarea,[contenteditable]')) return;
    // a button reached with the keyboard keeps Space and Enter; a clicker's keys always work
    if ((e.key === ' ' || e.key === 'Enter') && at?.closest('button,a,summary,[tabindex]')) return;
    e.preventDefault();
    if (!e.repeat) guard(f);
  };
  addEventListener('keydown', on); return () => removeEventListener('keydown', on);
}

// Whether somebody has clicked or pressed a key on this page since it was loaded. Browsers keep a page silent until then.
let touched = false; const clicked = () => touched || !!navigator.userActivation?.hasBeenActive;

// asPage: the frame already fills the window (#screen), so the strip stays for good and only real full screen comes and goes.
export function presenter(frame, { asPage = false } = {}) {
  let bar = null, main, side, came, undo, out, pages, hint, first, still, quiet = 0, intro = 0, off = null, real = false, hidden = false, x = -1, y = -1;

  function paint() {
    const a = game.action(), called = a.run === game.present;
    // the hall can see this strip, so it takes the hall's words and never shows a.why
    main.textContent = isSending() ? 'Sending…' : a.hall || a.text; main.disabled = !!a.off || isSending(); side.hidden = !called; side.disabled = !get().live.until || isSending(); came.hidden = get().live.phase !== 'missed'; undo.hidden = !['given', 'missed'].includes(get().live.phase);
    if (first) first.hidden = !silent();
    out.textContent = asPage && !real ? 'Full screen' : 'Leave full screen';
    if (pages) pages.hidden = real;
    frame.style.setProperty('--bar', bar.offsetHeight + 'px');
  }
  const hide = () => {
    if (!bar || intro || silent() || bar.querySelector(':focus-visible')) return;
    bar.classList.remove('up'); frame.classList.add('idle');
  };
  function show() {
    if (!bar) return;
    bar.classList.add('up'); frame.classList.remove('idle'); frame.style.setProperty('--bar', bar.offsetHeight + 'px');
    clearTimeout(quiet); quiet = setTimeout(hide, 2500);
  }
  // The raffle screen presents from the first click on it. Before that no browser lets it make a sound, so it doesn't take the sound from anyone.
  const silent = () => asPage && online && !clicked() && !game.presenter();
  const stage = e => { if (!asPage || (e.type === 'keydown' && ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key))) return; touched = true; if (!game.presenting()) game.show(); if (bar) paint(); };
  // a tap on a strip that can't be seen only brings it back
  const tap = f => e => { if (e.detail && hidden) return e.preventDefault(); f(e); };
  const moved = e => { if (e.clientX === x && e.clientY === y) return; x = e.clientX; y = e.clientY; show(); };
  const down = () => { hidden = !bar.classList.contains('up'); show(); };
  const tabbed = e => { if (e.key === 'Tab') show(); };
  const changed = () => {
    if (document.fullscreenElement === frame) real = true;
    else if (real) { real = false; if (!asPage) return leave(); }
    paint(); show();
  };

  function mount() {
    main = h('button.btn.main', { type: 'button', onclick: tap(() => guard(press)) });
    side = h('button.btn.side', { type: 'button', onclick: tap(() => guard(game.miss)) }, 'Not here');
    came = h('button.btn', { type: 'button', onclick: tap(cameLate) }, 'Change to given'); undo = h('button.btn', { type: 'button', onclick: tap(undoDraw) }, 'Put back');
    out = h('button.btn.leave', { type: 'button', onclick: tap(() => (asPage && !real ? enter() : leave())) });
    pages = asPage && h('a.btn.pages', { href: '#run', onclick: tap(() => {}) }, 'Team pages');
    hint = h('p', {}, 'Space starts. Enter means present. N means not here. Esc leaves.');
    first = asPage && h('p', { hidden: true }, 'Click once to turn the sound on.');
    bar = h('div.bar', { onfocusin: show, onfocusout: show }, main, side, came, undo, hint, first, pages, out);
    frame.append(bar); frame.classList.add('on'); if (asPage) frame.classList.add('fill');
    addEventListener('pointermove', moved); frame.addEventListener('pointerdown', down, true); frame.addEventListener('click', release);
    addEventListener('keyup', tabbed); document.addEventListener('fullscreenchange', changed); addEventListener('pointerdown', stage); addEventListener('keydown', stage);
    off = subscribe(paint); still = onSending(paint); if (asPage && clicked()) game.show();
    intro = setTimeout(() => { intro = 0; hint.remove(); frame.style.setProperty('--bar', bar.offsetHeight + 'px'); hide(); }, 4000);
    paint(); show();
  }
  async function enter() {
    sound.wake();
    if (!bar) mount();
    const fill = () => { if (!bar) return; if (asPage) toast('This browser refused full screen.'); else frame.classList.add('fill'); };
    if (!frame.requestFullscreen) return fill();
    try {
      await frame.requestFullscreen(); // asked for at once, inside the click
      if (!bar) await document.exitFullscreen();
    } catch { fill(); }
  }
  function drop() {
    if (!bar) return;
    clearTimeout(quiet); clearTimeout(intro); intro = 0; off(); still(); game.unshow();
    removeEventListener('pointermove', moved); frame.removeEventListener('pointerdown', down, true); frame.removeEventListener('click', release);
    removeEventListener('keyup', tabbed); document.removeEventListener('fullscreenchange', changed); removeEventListener('pointerdown', stage); removeEventListener('keydown', stage);
    bar.remove(); bar = null; frame.style.removeProperty('--bar'); real = false; frame.classList.remove('on', 'fill', 'idle');
  }
  const exit = () => { if (document.fullscreenElement === frame) document.exitFullscreen().catch(() => {}); };
  function leave() { exit(); if (!asPage) drop(); }
  if (asPage) mount();
  return { enter, leave, destroy() { exit(); drop(); } };
}

export function screenPage(root) {
  const frame = h('div.frame'), box = h('div.screenpage', {}, frame);
  root.append(box);
  const view = createScreen(frame);
  let admin, full = null, door = null, t = 0, hidden = false;
  const off = keys(() => full?.leave());
  const wake = () => { box.classList.add('awake'); clearTimeout(t); t = setTimeout(() => box.classList.remove('awake'), 2500); };
  const down = () => { hidden = !box.classList.contains('awake'); wake(); };
  addEventListener('pointermove', wake); box.addEventListener('pointerdown', down, true);
  function update() {
    if (admin === isAdmin()) return;
    admin = isAdmin(); full?.destroy(); full = null; door?.remove(); door = null;
    frame.classList.toggle('fill', true);
    if (admin) full = presenter(frame, { asPage: true });
    else box.append(door = h('a.btn.door-in', { href: '#signin', onclick: e => { if (e.detail && hidden) e.preventDefault(); } }, 'Team sign-in'));
  }
  update();
  return { update, destroy() { off(); removeEventListener('pointermove', wake); clearTimeout(t); full?.destroy(); view.destroy(); box.remove(); } };
}
