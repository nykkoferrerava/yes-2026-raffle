// A phone runs the raffle, a laptop shows the raffle screen and another Admin watches: do they move together? The phone and the laptops are
// on a slow line here (150 ms more each way). Run: node tests/browser/together.mjs
import { addNames } from '../names.mjs';
import { chromium } from 'playwright'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { start, OWNER } from '../../server/local.mjs'; import { build } from '../../server/build.mjs';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-tog-')); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const site = await start({ dir: await build({ url: 'http://localhost', out: tmp }), wait: 60 }), b = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), errs = [], PIN = '482913';
let n = 0, bad = 0; const ok = (x, t) => { n++; if (!x) { bad++; console.log('  FAIL', t); } };
const open = async (hash, phone, slow = 150) => {
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 763 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' } : { viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errs.push(e.message));
  await c.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: undefined }); window.__log = []; let was = ''; new MutationObserver(() => { const s = document.querySelector('.screen')?.dataset.phase; if (s && s !== was) window.__log.push([was = s, Date.now()]); }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] }); });
  if (slow) { const s = await c.newCDPSession(p); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, latency: slow * 2, downloadThroughput: -1, uploadThroughput: -1 }); }
  await p.goto(site.url + hash); return p;
};
const st = (p, code) => p.evaluate(async code => new Function('st', 'game', 'return ' + code)(await import('/js/store.js'), await import('/js/game.js')), code);
const until = async (p, code, ms = 15000) => { const end = Date.now() + ms; while (!await st(p, code)) { if (Date.now() > end) throw new Error('never happened: ' + code); await new Promise(r => setTimeout(r, 50)); } };
const signIn = async p => { await p.fill('#u', 'boss'); await p.fill('#p', PIN); await p.press('#p', 'Enter'); await p.waitForSelector('#u', { state: 'detached' }); };
const phone = await open('#owner-' + OWNER, true); await phone.fill('#st-n', 'Boss'); await phone.fill('#st-u', 'boss'); await phone.fill('#st-p', PIN); await phone.press('#st-p', 'Enter'); await phone.waitForSelector('#nm');
await addNames(phone); await until(phone, '!st.net().waiting'); await phone.evaluate(() => { location.hash = 'run'; }); await phone.waitForSelector('.run .big .main');
const big = '.run .big .main', times = async p => Object.fromEntries(await p.evaluate(() => window.__log)), clear = ps => Promise.all(ps.map(p => p.evaluate(() => { window.__log.length = 0; })));
// alone: nothing waits
await phone.tap(big); await until(phone, "st.get().live.phase === 'ready' && !st.net().waiting"); await phone.waitForTimeout(700); await clear([phone]); let t0 = Date.now(); await phone.tap(big); await until(phone, "st.get().live.phase === 'called' && st.get().live.until"); let T = await times(phone);
ok(T.run - t0 < 300, `alone, the spin starts at the press: ${T.run - t0} ms`); ok(Math.abs(T.called - T.run - 5000) < 120, `and takes 5 seconds: ${T.called - T.run}`);
await phone.waitForTimeout(900); await phone.tap(big); await until(phone, "st.get().live.phase === 'given'"); await phone.waitForTimeout(700); await phone.tap(big);
const lap = await open('#screen'); await signIn(lap); await lap.waitForSelector('.screenpage .pages, .screenpage .bar'); const two = await open('#run'); await signIn(two); await two.evaluate(() => { location.hash = 'run'; }); await two.waitForSelector(big);
const all = [phone, lap, two], who = ['phone', 'laptop', 'other Admin']; await Promise.all(all.map(p => until(p, "st.get().live.phase === 'ready'"))); await until(phone, 'st.watched()');
for (let i = 1; i <= 3; i++) {
  await phone.waitForTimeout(900); await clear(all); await phone.tap(big); await Promise.all(all.map(p => until(p, "st.get().live.phase === 'called' && st.get().live.until"))); await phone.waitForTimeout(900); await phone.tap(big); await Promise.all(all.map(p => until(p, "st.get().live.phase === 'given'"))); await phone.waitForTimeout(900); await phone.tap(big); await Promise.all(all.map(p => until(p, "st.get().live.phase === 'ready'")));
  const t = await Promise.all(all.map(times)), late = k => t.slice(1).map(x => x[k] - t[0][k]);
  for (const [k, most, say] of [['run', 130, 'starts'], ['called', 130, 'stops and calls the name'], ['given', 1100, 'says Congratulations'], ['ready', 1100, 'goes to the next name']]) late(k).forEach((x, j) => ok(Math.abs(x) <= most, `draw ${i}: the ${who[j + 1]} ${say} ${x} ms after the phone, at most ${most}`));
  t.forEach((x, j) => ok(Math.abs(x.called - x.run - 5000) < 130, `draw ${i}: the spin takes 5 seconds on the ${who[j]}: ${x.called - x.run}`)); if (process.env.SHOW) console.log(`  draw ${i}: start ${late('run')}, stop ${late('called')}, given ${late('given')}, next ${late('ready')}`);
}
ok(await st(lap, 'st.get().draws.length') === 4 && await st(phone, 'st.get().draws.length') === 4, 'four draws on every device');
console.log(`together: ${n - bad}/${n} pass`, errs.length ? errs.slice(0, 3) : 'no page errors'); await b.close(); site.close?.(); process.exit(bad || errs.length ? 1 : 0);
