// Pictures of the stage in every winner colour, missed, without a graphics card, with less motion and on a phone. Usage: node colours.mjs
import { open, out } from './lib.mjs';
const x = await open({ w: 1280, h: 720 }), people = ['Jocelyn Baltazar', 'Ma. Teresa de los Santos y Peña III', 'Efren Malabanan', 'Cristina Abad', 'Bo Yu', 'Rodel Magsino'];
const hue = d => { let h = 7; for (const c of d) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 6; }, id = n => { for (let i = 0; ; i++) if (hue('d' + i) === n) return 'd' + i; };
const show = (p, phase, n) => p.evaluate(([phase, name, draw]) => store.change(S => { S.people = [{ id: 'w', name, purok: 'P9', group: 'KAD' }]; S.draws = [{ id: draw, person: 'w', cat: 'minor', key: 'P9', status: phase }]; S.live = { phase, cat: 'minor', pick: 'w', draw, until: Date.now() + 14000, secs: 20, at: Date.now() }; }), [phase, people[n], id(n)]);
const noGl = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return t === 'webgl2' ? null : g.call(this, t, o); }; };
const page = async (o = {}, gl = true) => { const c = await x.b.newContext({ viewport: { width: 1280, height: 720 }, ...o }), p = await c.newPage(); p.on('pageerror', e => x.errs.push(e.message)); if (!gl) await p.addInitScript(noGl); await p.goto(x.url + 'dev.html'); await p.waitForFunction(() => window.scr && store.get().people.length); await p.waitForTimeout(500); return p; };
const snap = (p, n) => p.screenshot({ path: `${out}c-${n}.png` });
await Promise.all([
  (async () => { const p = await page(); for (let i = 0; i < 6; i++) { await show(p, 'called', i); await p.waitForTimeout(1700); await snap(p, i); } await show(p, 'missed', 2); await p.waitForTimeout(1600); await snap(p, 'missed'); })(),
  (async () => { const p = await page({}, false); await snap(p, 'flat-standby'); await p.evaluate(() => { game.step(); }); await p.waitForTimeout(500); await snap(p, 'flat-ready'); await show(p, 'called', 1); await p.waitForTimeout(1200); await snap(p, 'flat-called'); await show(p, 'given', 1); await p.waitForTimeout(600); await snap(p, 'flat-given'); })(),
  (async () => { const p = await page({ viewport: { width: 390, height: 844 } }); await p.waitForTimeout(900); await snap(p, 'phone-standby'); await p.evaluate(() => { game.step(); }); await p.waitForTimeout(900); await snap(p, 'phone-ready'); await show(p, 'called', 0); await p.waitForTimeout(1700); await snap(p, 'phone-called'); })(),
  (async () => { const p = await page({ reducedMotion: 'reduce' }); await p.evaluate(() => { game.step(); game.start(); }); await p.waitForTimeout(2600); await snap(p, 'calm-run'); })(),
]); console.log(x.errs); await x.close(); process.exit();
