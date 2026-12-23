// Every sound is made here in the browser. No files to download, nothing to license.
// Each sound gets its own gain node, so hush() can stop it at once. All of them go through one volume and one ceiling.
import { get, subscribe } from './store.js';
import { ticks, pace } from './spin.js';
const NAMES = 60; // names going past in one spin, so one tick each. About 24 a second at the fastest.
let ac, master, crowd;
const live = new Set(), waiting = new Set(); // sounds playing, and spoken lines not finished yet
const level = () => (get().event.fx ? get().event.vol / 100 : 0);
subscribe(() => master?.gain.setTargetAtTime(level(), ac.currentTime, .015)); // the volume also moves sounds already playing

export function wake() { // browsers only allow sound after a click or key press
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  try {
    if (!ac) {
      const c = new AC(), m = c.createGain(), top = c.createWaveShaper(); m.gain.value = level();
      // Untouched up to 0.7, then eased so that nothing ever goes past 0.854 (-1.4 dBFS).
      top.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = i / 2048 - 1, a = Math.abs(x); return a <= .7 ? x : Math.sign(x) * (.7 + .16 * Math.tanh((a - .7) / .16)); });
      m.connect(top).connect(c.destination); ac = c; master = m;
    }
    if (ac.state === 'suspended') ac.resume()?.catch(() => {});
  } catch { return null; }
  return ac;
}
// No sound before the first click or key press: it would be held back and then all play at once.
const on = () => get().event.fx && wake() && !(ac.state !== 'running' && navigator.userActivation?.hasBeenActive === false);

function scene() { const g = ac.createGain(), s = { g, src: new Set() }; g.connect(master); live.add(s); return s; }
function play(s, node, at, end, offset = 0) { s.src.add(node); node.onended = () => { s.src.delete(node); if (!s.src.size) { s.g.disconnect(); live.delete(s); } }; node.buffer !== undefined ? node.start(at, offset) : node.start(at); node.stop(end); }
export function hush() {
  if (ac) { const t = ac.currentTime; for (const s of live) { s.g.gain.cancelScheduledValues(t); s.g.gain.setValueAtTime(1, t); s.g.gain.linearRampToValueAtTime(0, t + .02); s.src.forEach(n => n.stop(t + .03)); } live.clear(); }
  window.speechSynthesis?.cancel(); [...waiting].forEach(f => f());
}

let nb; const noise = () => { if (!nb) { nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return nb; };
const filter = (type, f, q = 1) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
// A quick rise to `peak`, then a fade over `d` seconds.
function hit(at, d, peak, rise = .002) { const a = ac.createGain(); a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(peak, at + rise); a.gain.exponentialRampToValueAtTime(.0001, at + d); return a; }
function hiss(s, at, d, peak, f) { const n = ac.createBufferSource(); n.buffer = noise(); n.connect(f).connect(hit(at, d, peak)).connect(s.g); play(s, n, at, at + d + .01, Math.random() * (1.9 - d)); }
function tone(s, at, f, d, peak, { type = 'sine', to, via, rise } = {}) {
  const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + d);
  o.connect(hit(at, d, peak, rise)).connect(via || s.g); play(s, o, at, at + d + .01);
}

// The wall going round: a tick as each name goes past, over a low note that climbs and stops dead with the picture.
export function spin(ms) {
  hush(); if (!on()) return;
  const s = scene(), t = ac.currentTime, len = ms / 1000, end = t + len;
  const low = filter('lowpass', 160, 2), a = ac.createGain(); low.frequency.setValueAtTime(160, t); low.frequency.exponentialRampToValueAtTime(620, end);
  a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.04, t + Math.min(.35, len / 4)); a.gain.exponentialRampToValueAtTime(.17, end - .02); a.gain.linearRampToValueAtTime(0, end);
  low.connect(a).connect(s.g);
  for (const [type, f] of [['sawtooth', 55], ['sawtooth', 55.6], ['sine', 82.5]]) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2, end); o.connect(low); play(s, o, t, end); }
  ticks(NAMES).forEach((u, i) => {
    const at = t + u * len, slow = 1 - pace(u), last = i === NAMES - 1; // the slower it goes, the heavier each tick
    hiss(s, at, last ? .07 : .022, last ? .5 : .2 + .14 * slow, filter('bandpass', 3200, 1.4));
    tone(s, at, last ? 900 : 1700, last ? .09 : .025, last ? .28 : .09 + .08 * slow, { type: 'triangle', to: last ? 300 : 1100 });
  });
}
// The name lands: a low drum, a full brass chord and a splash, all at once.
export function chime() {
  if (!on()) return; const s = scene(), t = ac.currentTime + .005;
  tone(s, t, 150, .5, .4, { to: 48 });
  const bright = filter('lowpass', 5200, .7); bright.frequency.setValueAtTime(5200, t); bright.frequency.exponentialRampToValueAtTime(1100, t + 1.1); bright.connect(s.g);
  for (const f of [261.63, 329.63, 392, 523.25]) for (const k of [.996, 1.004]) tone(s, t, f * k, 1.5, .062, { type: 'sawtooth', via: bright, rise: .008 });
  for (const f of [1046.5, 1567.98, 2093]) tone(s, t, f, 1.2, .048);
  hiss(s, t, 1, .15, filter('highpass', 5500, .7));
}
export function count(n) {
  const E = get().event;
  if (n <= 10 && E.voice && window.speechSynthesis?.getVoices().length) return void say(n === 0 ? "Time's up" : String(n), 1.12);
  if (!on()) return; const s = scene(), t = ac.currentTime + .005; // beeps above 10, and all the way down when there is no voice
  if (n === 0) return void [0, .22].forEach(d => tone(s, t + d, 330, .3, .22, { rise: .01 }));
  tone(s, t, n > 10 ? 660 : 880, .13, n > 10 ? .09 : .14, { rise: .012 });
}
// About forty people clapping, each at their own speed and place in the room. Made once, then replayed.
function makeCrowd() {
  const sr = ac.sampleRate, len = Math.floor(sr * 4.2), buf = ac.createBuffer(2, len, sr), [L, Rt] = [buf.getChannelData(0), buf.getChannelData(1)], R = Math.random;
  const clap = (at, f, gain, pan) => {
    const r = Math.exp(-Math.PI * f * .9 / sr), c = 2 * r * Math.cos(2 * Math.PI * f / sr); let y1 = 0, y2 = 0;
    for (let i = 0, from = Math.floor(at * sr); i < sr * .035 && from + i < len; i++) { const y = (R() * 2 - 1) * Math.exp(-i / (sr * .006)) + c * y1 - r * r * y2; y2 = y1; y1 = y; L[from + i] += y * gain * (1 - pan); Rt[from + i] += y * gain * pan; }
  };
  for (let p = 0; p < 42; p++) { const f = 800 + R() * 1700, beat = 1 / (3.2 + R() * 2.2), gain = .3 + R() * .7, pan = .1 + R() * .8, until = 2.7 + R() * 1.4; for (let t = R() * .4; t < until; t += beat * (.85 + R() * .3)) clap(t, f * (.92 + R() * .16), gain, pan); }
  let top = 0;
  for (const d of [L, Rt]) {
    let slow = 0, fast = 0;
    for (let i = 0; i < len; i++) { const t = i / sr, x = R() * 2 - 1; fast += .3 * (x - fast); slow += .06 * (x - slow); d[i] += (fast - slow) * .35; } // the murmur of the room under the claps
    for (const [sec, g] of [[.023, .22], [.047, .15], [.079, .09]]) { const k = Math.floor(sec * sr) + (d === L ? 0 : 149); for (let i = k; i < len; i++) d[i] += g * d[i - k]; } // the walls
    for (let i = 0; i < len; i++) { const t = i / sr; d[i] *= Math.min(1, t / .3) * Math.min(1, Math.max(0, (4.2 - t) / 1.5)); top = Math.max(top, Math.abs(d[i])); }
  }
  for (const d of [L, Rt]) for (let i = 0; i < len; i++) d[i] *= .7 / top;
  return buf;
}
export function applause() {
  if (!on()) return; const s = scene(), n = ac.createBufferSource(), t = ac.currentTime + .02;
  n.buffer = crowd ||= makeCrowd(); n.connect(s.g); play(s, n, t, t + 4.25);
}
// Always finishes: when the voice ends, when hush() is called, or after a time limit if the browser never says it ended.
export function say(text, rate = .94) {
  return new Promise(done => {
    let timer; const end = () => { if (waiting.delete(end)) { clearTimeout(timer); done(); } }; waiting.add(end);
    const E = get().event, sy = window.speechSynthesis;
    if (!E.voice || !sy) { timer = setTimeout(end, 700); return; }
    try {
      sy.cancel(); const u = new SpeechSynthesisUtterance(text), v = sy.getVoices();
      u.voice = v.find(x => x.lang === 'en-PH') || v.find(x => x.lang === 'en-US' && x.localService) || v.find(x => x.lang?.startsWith('en')) || null;
      u.lang = u.voice?.lang || 'en-US'; u.rate = rate; u.volume = E.vol / 100; u.onend = u.onerror = end;
      timer = setTimeout(end, 1500 + text.length * 130); sy.speak(u);
    } catch { clearTimeout(timer); timer = setTimeout(end, 700); }
  });
}
