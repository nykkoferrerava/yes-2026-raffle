// Renders each sound with OfflineAudioContext in the muted Chrome and checks the numbers. Nobody has to listen.
import { open, ok, done } from './lib.mjs';
import { SPIN, ticks } from '../../site/js/spin.js';
const site = await open(), p = await site.page(), RATE = 44100, LIMIT = 10 ** (-1 / 20);
p.setDefaultTimeout(30000);

// plan: [[second, what to do]]; each step runs while the render is paused at that second.
async function render(secs, plan, { vol = 100, fx = true, voice = false } = {}) {
  await p.goto(site.url + 'js/spin.js'); // any file of the site: a clean page on the same address
  return p.evaluate(async ({ secs, plan, set, RATE }) => {
    localStorage.clear(); let ctx;
    window.AudioContext = function () { return (ctx = new OfflineAudioContext(2, secs * RATE, RATE)); };
    const sound = await import('/js/sound.js'), store = await import('/js/store.js');
    store.change(S => Object.assign(S.event, set));
    sound.wake();
    const api = { ...sound, vol: v => store.change(S => { S.event.vol = v; }), off: () => store.change(S => { S.event.fx = false; }) };
    const run = ([name, arg]) => api[name](arg);
    for (const [at, ...step] of plan) if (at === 0) run(step); else ctx.suspend(at).then(() => { run(step); ctx.resume(); });
    const b = await ctx.startRendering(), l = b.getChannelData(0), r = b.getChannelData(1), mono = new Float32Array(l.length);
    let peak = 0, jump = 0;
    for (let i = 0; i < l.length; i++) { mono[i] = (l[i] + r[i]) / 2; peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i])); if (i) jump = Math.max(jump, Math.abs(l[i] - l[i - 1])); }
    // loudness in each 2 ms, and of the high part only, where the ticks live
    const step = Math.round(RATE * .002), all = [], high = []; const k = Math.exp(-2 * Math.PI * 2000 / RATE); let y1 = 0, y2 = 0, x1 = 0, x2 = 0;
    const hp = new Float32Array(mono.length); for (let i = 0; i < mono.length; i++) { const a = k * (y1 + mono[i] - x1); x1 = mono[i]; y1 = a; const b2 = k * (y2 + a - x2); x2 = a; y2 = b2; hp[i] = b2; }
    for (let i = 0; i + step <= mono.length; i += step) { let m = 0, h = 0; for (let j = i; j < i + step; j++) { m = Math.max(m, Math.abs(mono[j])); h = Math.max(h, Math.abs(hp[j])); } all.push(m); high.push(h); }
    return { peak, jump, all, high, step: step / RATE };
  }, { secs, plan, set: { vol, fx, voice }, RATE });
}
const span = (o, from, to, k = 'all') => Math.max(0, ...o[k].slice(Math.round(from / o.step), Math.round(to / o.step)));
const db = x => (20 * Math.log10(x || 1e-9)).toFixed(1) + ' dBFS';
const loud = (o, what) => { ok(o.peak <= LIMIT, `${what} peaks at ${db(o.peak)}, over -1`); ok(o.peak > .05, `${what} is silent (${db(o.peak)})`); console.log(`  ${what}: peak ${db(o.peak)}`); };

const spin = await render(6, [[0, 'spin', SPIN]]); loud(spin, 'spin');
const due = ticks(60).map(u => u * SPIN / 1000);
let worst = 0, missed = [];
for (const [i, t] of due.entries()) { // the start of each tick: the first 2 ms that jumps well above what came just before
  const a = Math.round(Math.max(0, t - .025) / spin.step), b = Math.round((t + .025) / spin.step), top = Math.max(...spin.high.slice(a, b + 1));
  let at = -1; for (let j = Math.round(Math.max(0, t - .02) / spin.step); j <= b; j++) if (spin.high[j] > Math.max(.02, top * .3)) { at = j * spin.step; break; }
  if (at < 0) missed.push(i + 1); else worst = Math.max(worst, Math.abs(at - t));
}
ok(!missed.length, 'no tick heard for name ' + missed.join(', '));
ok(worst <= .02, `a tick is ${(worst * 1000).toFixed(0)} ms away from spin.js`);
const rate = Math.max(...due.map(t => due.filter(x => x >= t && x < t + 1).length));
ok(rate <= 25, rate + ' ticks in one second'); console.log(`  60 ticks, worst ${(worst * 1000).toFixed(1)} ms off, at most ${rate} a second`);
const gaps = due.slice(1).map((t, i) => t - due[i]); ok(gaps.at(-1) > 3 * Math.min(...gaps), 'the ticks do not slow down');
ok(span(spin, 3.0, 4.9) > span(spin, .3, .9) * .5, 'the bed fades before the stop');
ok(span(spin, SPIN / 1000 + .14, 6) < .001, `still sounding after the stop: ${db(span(spin, SPIN / 1000 + .14, 6))}`);
ok(span(spin, SPIN / 1000, SPIN / 1000 + .04) > .1, 'no last tick at the stop');

const hushed = await render(6, [[0, 'spin', SPIN], [2, 'hush']]);
ok(span(hushed, 1.8, 2) > .02, 'nothing playing before hush'); ok(span(hushed, 2.05, 6) < .001, `spin still heard 50 ms after hush: ${db(span(hushed, 2.05, 6))}`);
for (const [name, at] of [['chime', .2], ['applause', 1.5]]) {
  const o = await render(3, [[0, name], [at, 'hush']]);
  ok(span(o, at + .05, 3) < .001, `${name} still heard 50 ms after hush`); ok(o.jump < .6, `${name} hush clicks: step of ${o.jump.toFixed(2)}`);
}

const chime = await render(3, [[0, 'chime']]); loud(chime, 'chime'); ok(span(chime, 0, .05) > .25, 'chime is not a hit: ' + db(span(chime, 0, .05)));
const clap = await render(6, [[0, 'applause']]); loud(clap, 'applause');
ok(span(clap, 3, 3.5) > .03, 'applause dies before three seconds'); ok(span(clap, 4.35, 6) < .001, 'applause runs past four seconds');
const beeps = await render(2, [[0, 'count', 15]]); loud(beeps, 'beep'); ok(beeps.peak < .2, 'beep is not soft');
for (const n of [7, 0]) loud(await render(2, [[0, 'count', n]]), `count ${n} with no voice`);

// Everything at once, at full volume, stays under the ceiling.
loud(await render(6, [[0, 'spin', SPIN], [4.9, 'chime'], [4.95, 'applause'], [5, 'applause'], [5.01, 'chime']]), 'everything at once');

// Volume, and turning effects off, reach sounds already playing.
const full = await render(4, [[0, 'applause']], { vol: 100 }), turned = await render(4, [[0, 'applause'], [1, 'vol', 20]]);
ok(span(turned, 1.5, 2.5) < span(full, 1.5, 2.5) * .4, `volume did not move a playing sound: ${db(span(turned, 1.5, 2.5))} against ${db(span(full, 1.5, 2.5))}`);
ok(span(await render(3, [[0, 'applause'], [1, 'off']]), 1.2, 3) < .001, 'turning effects off leaves the applause playing');
ok((await render(2, [[0, 'applause']], { fx: false })).peak === 0, 'effects off still makes sound');
ok((await render(2, [[0, 'chime']], { vol: 0 })).peak === 0, 'volume 0 still makes sound');

// Before any click the browser refuses sound. Nothing may throw.
const threw = await p.evaluate(async () => {
  window.AudioContext = function () { throw new DOMException('not allowed', 'NotAllowedError'); };
  const s = await import('/js/sound.js?blocked');
  try { s.wake(); s.spin(5000); s.chime(); s.count(15); s.count(3); s.count(0); s.applause(); s.hush(); await s.say('Hello'); return ''; } catch (e) { return String(e); }
});
ok(!threw, 'threw when audio is not allowed: ' + threw);
await site.close(); done('sound', site);
