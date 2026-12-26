// Pictures of the encoder page, the sign-in, the Run page and the raffle screen at many phone widths, and the sizes behind them. Usage: node widths.mjs
import { madeUp } from '../names.mjs';
import { open, out } from './lib.mjs'; import fs from 'fs'; fs.mkdirSync(out + 'w/', { recursive: true });
const x = await open(), W = [320, 360, 390, 430, 540, 673], rows = [];
await Promise.all(W.map(async w => {
  const c = await x.b.newContext({ viewport: { width: w, height: Math.round(w * 2) }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(9000); await p.goto(x.url); await p.waitForSelector('#st-n');
  await p.evaluate(async list => { const s = await import('/js/store.js'), g = await import('/js/game.js'); s.change(S => { S.team = [{ user: 'boss', name: 'Ann Reyes', role: 'Admin', pin: 'x' }, { user: 'liza', name: 'Liza Ramos', role: 'Encoder', pin: 'x' }]; }); s.setMe('boss'); s.change(S => { S.people = list; }); s.change(S => { S.people.slice(0, 6).forEach(p => { p.u = 'liza'; p.by = 'Liza Ramos'; p.at += 9; }); S.people = [...S.people.slice(6, 20), ...S.people.slice(0, 6)]; }); g.step(); s.setMe(null); }, madeUp());
  await p.waitForSelector('#u'); const shot = n => p.screenshot({ path: `${out}w/${n}-${w}.png` }); await p.waitForTimeout(300); await shot('signin');
  await p.evaluate(async () => (await import('/js/store.js')).setMe('liza')); await p.waitForSelector('#nm'); await p.fill('#nm', 'Jocelyn Baltazar'); await p.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); }); await p.waitForTimeout(300); await shot('names');
  const size = async s => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)].join('x'); }, s);
  const m = { width: w, name: await size('#nm'), purok: await size('.pick.p button'), group: await size('.pick.g button'), add: await size('.entry .btn.main'), side: await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) };
  await p.evaluate(async () => (await import('/js/store.js')).setMe('boss')); await p.evaluate(() => { location.hash = 'run'; }); await p.waitForSelector('.run'); await p.waitForTimeout(900); await shot('run'); m.runSide = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await p.evaluate(() => { location.hash = 'screen'; }); await p.waitForSelector('.screenpage'); await p.waitForTimeout(5200); await shot('screen'); rows.push(m); await c.close();
}));
console.table(rows.sort((a, b) => a.width - b.width)); if (x.errs.length) console.log(x.errs); await x.close(); process.exit();
