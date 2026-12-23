// Runs a draw from Start to the end of the claim. The raffle screen only shows what this decides.
// Saved in S.live: phase (standby, ready, run, called, given, missed), cat, pick (a person's id), draw (a draw's id), at, land, until, secs.
import * as R from './rules.js';
import * as store from './store.js';
import { get, change, subscribe, uid, TAB, me, isAdmin, here, watched, takeDesk } from './store.js';
import * as sound from './sound.js';
import { SPIN } from './spin.js';
import { practicePeople } from './sample.js';
export const mayRun = isAdmin;
export const REVEAL = 1100; // the name fills the wall, then the voice reads it
// Online, one device runs the raffle: it holds the timers and makes the sound. Once a device presents, it is that one, and it stays that one.
// Every Admin can still press. Their press goes to the device that presents, which does it and answers. While nobody presents, whoever presses runs it.
export const ELSEWHERE = 'The raffle is running on another device. Do this there.';
export async function takeOver(show) { const no = await takeDesk(show); if (!no) await resume(); return no || ''; }
export const SILENT = 'The device that presents is not answering.';
const stage = () => { const L = get().live; return [L.phase, L.cat, L.draw].join('|'); }; // what a press was meant for: when it has moved on, the press does nothing
async function far(act, ...args) {
  if (!get().desk?.show) { const saw = stage(), no = await takeOver(showing ? TAB : ''); return no || (ON_STAGE.has(act) && saw !== stage() ? '' : await ACTS[act](...args)) || ''; }
  const saw = stage(), no = await store.ask(act, args, saw, () => ON_STAGE.has(act) && saw !== stage()); return no === null ? SILENT : no;
}

/* ---- presenting ---- */
let showing = false, tried = 0; // showing: this window wants to present
export const presenting = () => showing && here() && get().desk?.show === TAB;
export const presenter = () => (get().desk?.show && !here() ? get().desk.by : ''); // whoever presents on another device
export async function show(take = false) {
  if (!store.online || !isAdmin()) return ''; if (!here() && get().desk.show && !take) return ''; // it only mirrors the one that presents
  showing = true; if (here()) { store.present(TAB); return ''; } const no = await takeOver(TAB); if (no) showing = false; return no;
}
// It was cut off, somebody else carried on without presenting, and now it is back: the screen the hall sees gets the raffle and the sound again.
subscribe(S => {
  if (!showing || !isAdmin() || !S.desk || S.desk.show || isBusy() || Date.now() - tried < 3000) return; tried = Date.now();
  setTimeout(() => { if (showing && isAdmin() && !get().desk?.show && !isBusy()) here() ? store.present(TAB) : takeOver(TAB); }, 0);
});
export function unshow() { if (!showing) return; showing = false; if (get().desk?.show === TAB) store.present(''); }
// The presses of the other Admins, for the window that presents.
const heard = new Set();
subscribe(() => { if (presenting()) for (const q of store.asks()) if (!heard.has(q.id)) { heard.add(q.id); setTimeout(() => answer(q), 0); } });
async function answer(q) {
  if (!presenting()) return; let no = '';
  if (!ON_STAGE.has(q.act) || q.saw === stage()) no = await ACTS[q.act]?.(...q.args) || ''; // two Admins at once: the first one counts
  store.reply(q.id, no);
}

export const isSpinning = () => get().live.phase === 'run';
export const isBusy = () => ['run', 'called'].includes(get().live.phase);
// With another Admin device watching, the spin starts this much after the press. By then they have all heard of it, so every screen starts and stops together.
export const LEAD = 1500;
let cue = 0, timer = 0, driving = false; // driving: the timers and sound of the draw on screen are this tab's
// Taken over by another device: stop counting and be quiet, so nothing happens or sounds twice.
subscribe(() => { if (driving && !here()) { driving = false; clearTimeout(timer); clearTimeout(cue); sound.hush(); } });
const later = (ms, f) => { clearTimeout(timer); timer = setTimeout(f, Math.max(0, ms)); };
// The check and the change happen together on the newest saved copy, so a window that is a moment behind can't undo another one.
const live = (when, patch) => change(S => { if (here() && when(S)) S.live = { ...patch(S), driver: TAB, at: Date.now() }; });
const idle = S => !['run', 'called'].includes(S.live.phase);
const label = cat => R.prize(get(), cat).label;

export function standby() { if (!here()) return far('standby'); if (!isBusy()) live(idle, () => ({ phase: 'standby' })); }
export function ready(cat) { if (!here()) return far('ready', cat); if (!isBusy() && !R.blocked(get(), cat)) live(S => idle(S) && !R.blocked(S, cat), () => ({ phase: 'ready', cat })); }

// Start picks the winner at once, from everyone who can win at that moment, then the wall spins for five seconds and stops on them.
// Nothing shows who it is before the wall stops, and nobody can stop the spin early, so nobody can steer it.
export function start() {
  if (!here()) return far('step');
  let on = false; const wait = watched() ? LEAD : 0;
  change(S => {
    const L = S.live; if (!here() || L.phase !== 'ready' || R.blocked(S, L.cat)) return;
    const p = R.pool(S, L.cat), w = p[R.pickIndex(p.length)];
    S.live = { phase: 'run', cat: L.cat, pick: w.id, draw: uid(), land: SPIN, driver: TAB, at: Date.now() + wait }; on = true;
  });
  if (!on) return;
  driving = true; clearTimeout(cue); if (wait) cue = setTimeout(() => sound.spin(SPIN), wait); else sound.spin(SPIN);
  later(wait + SPIN, landed);
}

async function landed() {
  let L = null, dropped = false;
  change(S => { // the draw goes on the record now, not before, so no page can give the name away early
    const l = S.live; if (!here() || l.phase !== 'run') return;
    // Already on record: the device this raffle was taken from stopped the wall before it heard. It is the same draw.
    const had = S.draws.find(d => d.id === l.draw);
    if (had) { S.live = L = { ...l, phase: had.status, since: Date.now(), until: 0, driver: TAB, at: Date.now() }; return; }
    // Removed, moved to a Purok that already has its winners, or the prize numbers changed: that name can't take this place any more.
    const w = R.pool(S, l.cat).find(p => p.id === l.pick);
    if (!w) { S.live = { phase: 'ready', cat: l.cat, driver: TAB, at: Date.now() }; dropped = true; return; }
    S.draws.push({ id: l.draw, person: w.id, cat: l.cat, key: R.keyOf(S, l.cat, w), at: Date.now(), by: me()?.name || '', status: 'called' });
    S.live = L = { ...l, phase: 'called', since: Date.now(), until: 0, driver: TAB, at: Date.now() };
  }, S => L && L.phase === 'called' ? `Drew ${R.personById(S, L.pick).name} for the ${label(L.cat)}` : dropped ? 'A spin ended with no winner: that name was removed or changed while it ran' : '');
  if (!L) return;
  driving = true; sound.chime(); await new Promise(r => setTimeout(r, REVEAL));
  const still = get().live; if (still.draw !== L.draw || !['called', 'given'].includes(still.phase)) return; // put back or missed in the meantime: don't read the name out
  await sound.say('Congratulations, ' + (R.personById(get(), L.pick)?.name || '') + '!');
  if (!here()) return;
  const now = get().live; if (now.phase === 'called' && now.draw === L.draw && !now.until) arm();
}
function arm() { const { draw } = get().live, secs = get().event.secs; last = -1; live(S => S.live.phase === 'called' && S.live.draw === draw, S => ({ ...S.live, until: Date.now() + secs * 1000, secs })); watch(); }
let last = -1;
function watch() {
  const L = get().live; if (!here() || L.phase !== 'called' || !L.until || L.driver !== TAB) return;
  driving = true;
  if (L.until - Date.now() > (L.secs + 1) * 1000) return arm(); // the computer's clock was set back: count again instead of waiting for it
  const left = Math.max(0, Math.ceil((L.until - Date.now()) / 1000));
  if (left !== last) { last = left; sound.count(left); }
  if (left <= 0) return timedOut();
  later(80, watch);
}
// The claim ends once: whichever of Present and the timer comes first counts, even from two windows.
function finish(status, said, early = false) {
  let done = null;
  change(S => { const L = S.live, d = S.draws.find(d => d.id === L.draw); if (!here() || L.phase !== 'called' || !d) return; d.status = status; d.done = Date.now(); S.live = { ...L, phase: status, early, driver: TAB, at: Date.now() }; done = L; },
    S => done && said(R.personById(S, done.pick)?.name || 'a removed name', label(done.cat))); // the name can be deleted while it is on the wall
  if (done) clearTimeout(timer); return !!done;
}
// A key pressed a moment too late for the spin must not decide the claim: Present waits until the name can be read, Not here until the timer has started.
export function present() { if (!here()) return far('present'); if (Math.abs(Date.now() - (get().live.since || 0)) < 700) return; if (finish('given', (n, p) => `Gave a ${p} to ${n}`)) { sound.hush(); sound.applause(); } }
const timedOut = early => finish('missed', (n, p) => `${n} ${early ? 'was not here' : 'did not come forward'} for the ${p}`, !!early);
export function miss() { if (!here()) return far('miss'); if (get().live.until && timedOut(true)) sound.hush(); } // "Not here" stops the voice; when the timer runs out it is left to say "Time's up"
// After a result: stay on the same prize while it can still be drawn, otherwise go back to the event name.
export function next() { if (!here()) return far('step'); const S = get(), L = S.live; if (!['given', 'missed'].includes(L.phase)) return; R.blocked(S, L.cat) ? standby() : ready(L.cat); }

// The one big button, the space bar and a presentation clicker all do this. Present has its own key, so a prize is never given by accident.
export function step() {
  if (!here()) return far('step');
  const S = get(), p = S.live.phase;
  if (p === 'standby') { const c = R.current(S); if (c) ready(c); } else if (p === 'ready') R.blocked(S, S.live.cat) ? standby() : start(); else next(); // the same as the button, so a clicker is never stuck
}
// What the big button says and does. Every place that shows the button uses this.
// hall: the words to use where the hall can see the button, because the raffle screen never names a prize.
export function action(S = get()) {
  const L = S.live, c = R.current(S), name = x => R.prize(S, x).label;
  if (L.phase === 'standby') return c ? { text: `Go to the ${name(c)}`, hall: 'Show the names', run: step } : { text: S.people.length ? 'Every prize has been drawn' : 'No names yet', hall: 'Nothing to draw', off: true };
  if (L.phase === 'ready') { const no = R.blocked(S, L.cat); return no ? { text: 'Back to the event name', run: standby, why: no } : { text: 'Start', run: start }; }
  if (L.phase === 'run') return { text: 'Spinning', off: true };
  if (L.phase === 'called') return { text: 'Present', run: present };
  return R.blocked(S, L.cat) ? { text: `Finish the ${name(L.cat)}`, hall: 'Show the event name', run: next } : { text: 'Next name', run: next };
}

// One tab runs the draw. If it was reloaded or closed half way, another tab carries on from where it was.
const ch = typeof BroadcastChannel === 'function' ? new BroadcastChannel('yes2026:driver') : null;
const alive = new Set();
ch?.addEventListener('message', e => { if (e.data.ask === TAB) ch.postMessage({ here: TAB }); if (e.data.here) alive.add(e.data.here); });
export async function resume() {
  const D = get().live.driver; if (!mayRun() || !here() || !isBusy() || (D === TAB && driving)) return;
  if (ch && D !== TAB) { alive.delete(D); ch.postMessage({ ask: D }); await new Promise(r => setTimeout(r, 300 + Math.random() * 300)); if (alive.has(D)) return; }
  const L = get().live; if (!here() || L.driver !== D || !isBusy()) return;
  driving = true;
  if (L.phase === 'run') { const at = L.at - Date.now() > LEAD ? Date.now() : L.at; change(S => { S.live.driver = TAB; S.live.at = at; }); later(at + L.land - Date.now(), landed); } // at stays the same, so the picture carries on, unless the computer's clock was set back
  else if (L.until > Date.now()) { change(S => { S.live.driver = TAB; }); watch(); } else arm();
}

/* ---- changes made outside a live draw. Each one gives back '' or the reason it was refused. ---- */
const WAIT = 'Wait for the spin to finish.';
const nameOf = id => { const S = get(), d = S.draws.find(d => d.id === id); return d ? R.personById(S, d.person)?.name || '' : ''; };
export function putBack(id) {
  if (!here()) return far('putBack', id);
  if (isSpinning()) return WAIT; const n = nameOf(id), on = get().live.draw === id; if (on) { clearTimeout(timer); sound.hush(); }
  change(S => { S.draws = S.draws.filter(d => d.id !== id); if (S.live.draw === id) S.live = { phase: 'standby', driver: TAB, at: Date.now() }; }, 'Put a draw back: ' + n); return '';
}
export function markGiven(id) {
  if (!here()) return far('markGiven', id);
  let no = '', onScreen = false;
  change(S => {
    const d = S.draws.find(d => d.id === id); if (S.live.phase === 'run') return void (no = WAIT);
    if (!d || d.status !== 'missed') return void (no = 'This was already changed.');
    if (!R.openSlots(S, d.cat, d.key)) return void (no = 'This prize was already given to someone else.');
    if (S.draws.some(x => x.id !== id && x.person === d.person && x.status !== 'missed')) return void (no = 'This person already has a prize.');
    Object.assign(d, { status: 'given', back: false });
    if (S.live.draw === id && S.live.phase === 'missed') { S.live = { ...S.live, phase: 'given', at: Date.now() }; onScreen = true; }
  }, () => (no ? '' : 'Changed to given: ' + nameOf(id)));
  if (onScreen) sound.applause(); return no;
}
export function markBack(id, back) { if (!here()) return far('markBack', id, back); if (isSpinning()) return WAIT; change(S => { const d = S.draws.find(d => d.id === id); if (d) d.back = back; }, `${nameOf(id)} is ${back ? 'back in the hall' : 'not back yet'}`); return ''; }
const FIRST = 'Finish the draw on screen first.';
// Refused while a draw is on screen, checked again on the newest saved copy.
const between = (fn, note) => { let no = isBusy() ? FIRST : ''; if (!no) change(S => (idle(S) ? void fn(S) : void (no = FIRST)), S => (no ? '' : typeof note === 'function' ? note(S) : note)); return no; };
export function clearDraws() { return !here() ? far('clearDraws') : between(S => { S.draws = []; S.live = { phase: 'standby' }; }, 'Cleared every draw'); }

/* ---- rehearsal ---- */
export const practiceCount = (S = get()) => S.people.filter(p => p.practice).length;
export function addPractice() { if (isBusy()) return FIRST; if (practiceCount()) return 'The practice names are already in.'; return between(S => { if (!practiceCount(S)) S.people.push(...practicePeople(n => R.findSame(S, n))); }, S => `Added ${practiceCount(S)} practice names`); }
export function removePractice() { if (!here() && get().draws.length) return far('removePractice'); return between(S => { const out = new Set(S.people.filter(p => p.practice).map(p => p.id)); S.people = S.people.filter(p => !out.has(p.id)); S.draws = []; if (here()) S.live = { phase: 'standby' }; }, 'Removed the practice names and every practice draw'); }

// What another Admin's press can ask of the device that presents. The ones on the stage count only while the stage is still as they saw it.
const ACTS = { step, ready, standby, present, miss, putBack, markGiven, markBack, clearDraws, removePractice }, ON_STAGE = new Set(['step', 'ready', 'standby', 'present', 'miss']);
// A window that presented and was reloaded or closed is no longer presenting, unless it opens the raffle screen again.
setTimeout(async () => {
  const was = get().desk?.show; if (!store.online || !was || showing || !here()) return;
  if (ch) { alive.delete(was); ch.postMessage({ ask: was }); await new Promise(r => setTimeout(r, 400)); if (alive.has(was)) return; }
  if (!showing && here() && get().desk?.show === was) store.present('');
}, 900);
