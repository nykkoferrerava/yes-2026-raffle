// Every Admin can run the draw from any device, and only the device that presents makes a sound. Nothing is played: each page only
// notes what it would have played. The devices are on a slow line (150 ms more each way). Run: node tests/browser/presenter.mjs
import { addNames } from '../names.mjs';
import { chromium } from 'playwright'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { start, OWNER } from '../../server/local.mjs'; import { build } from '../../server/build.mjs';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-pres-')); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const dir = await build({ url: 'http://localhost', out: tmp }), PIN = '482913', errs = [], sites = [];
const b = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let n = 0, bad = 0; const ok = (x, t) => { n++; if (!x) { bad++; console.log('  FAIL', t); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Sound is noted, not played: every oscillator or buffer that starts, and every line the voice is given.
const spy = () => {
  window.__snd = []; window.__said = []; window.__log = [];
  for (const C of [window.AudioScheduledSourceNode, window.AudioBufferSourceNode]) { const real = C.prototype.start; C.prototype.start = function (...a) { window.__snd.push(Date.now()); return real.apply(this, a); }; }
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ lang: 'en-US', localService: true, name: 'Fake' }], cancel() {}, speak(u) { window.__said.push(u.text); setTimeout(() => u.onend?.(), 60); } } });
  let was = ''; new MutationObserver(() => { const s = document.querySelector('.screen')?.dataset.phase; if (s && s !== was) window.__log.push(was = s); }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
};
// Reading a page must not count as a click on it, or the unclicked raffle screen could not be tested. So it goes through CDP with no user gesture.
const cdp = new WeakMap();
const js = async (p, expression) => { const r = await cdp.get(p).send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: false }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const st = (p, code) => js(p, `(async () => { const st = await import('/js/store.js'), game = await import('/js/game.js'); return ${code}; })()`);
const until = async (p, code, ms = 15000) => { const end = Date.now() + ms; while (!await st(p, code)) { if (Date.now() > end) throw new Error('never happened: ' + code); await sleep(50); } };
const heard = p => js(p, '[window.__snd.length, window.__said.length]');
const silent = async p => { const [s, v] = await heard(p); return !s && !v; };

async function context(phone) {
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 763 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' } : { viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  await c.addInitScript(spy); return c;
}
async function page(c, url, watch) {
  const p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errs.push(e.message)); if (watch) p.on('response', watch);
  const s = await c.newCDPSession(p); cdp.set(p, s); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: -1, uploadThroughput: -1 });
  await p.goto(url); return p;
}
const signIn = async (p, user) => { await p.fill('#u', user); await p.fill('#p', PIN); await p.press('#p', 'Enter'); await p.waitForSelector('#u', { state: 'detached' }); };
const big = '.run .big .main';
// Press a button by the words on it, after the guard against double presses (present.js) has let go.
const tap = async (p, words, sel = big) => { await sleep(900); await p.locator(sel, { hasText: words }).tap(); };
const click = async (p, words, sel = big) => { await sleep(900); await p.locator(sel, { hasText: words }).click(); };

// A raffle of its own: a server, and the phone that made the first Admin and put the names in.
async function raffle(members) {
  const site = await start({ dir, wait: 60 }); sites.push(site);
  const phone = await page(await context(true), site.url + '#owner-' + OWNER);
  await phone.fill('#st-n', 'Boss'); await phone.fill('#st-u', 'boss'); await phone.fill('#st-p', PIN); await phone.press('#st-p', 'Enter'); await phone.waitForSelector('#nm');
  for (const [name, user, role] of members) ok(await st(phone, `st.addMember(${JSON.stringify({ name, user, role, pin: PIN })})`) === '', `${name} is added to the team`);
  await addNames(phone); await until(phone, '!st.net().waiting');
  await phone.evaluate(() => { location.hash = 'run'; }); await phone.waitForSelector(big);
  return { site, phone };
}
async function admin(site, user, watch) {
  const p = await page(await context(false), site.url + '#signin', watch); await signIn(p, user);
  await p.evaluate(() => { location.hash = 'run'; }); await p.waitForSelector(big); return p;
}
const presentFull = async p => { await p.click('.run .present'); await until(p, 'game.presenting() && !!document.fullscreenElement'); };
const phase = (p, name, ms) => until(p, `st.get().live.phase === '${name}' && !st.net().waiting`, ms);
const result = p => st(p, "JSON.stringify([st.get().live.phase, st.get().live.cat || '', st.get().live.draw || '', st.get().draws.map(d => [d.id, d.person, d.cat, d.status])])");

/* 1 and 6: the laptop presents, the phone and a second Admin run the draw, an Encoder looks on */
async function one() {
  const { site, phone } = await raffle([['Laptop', 'lap', 'Admin'], ['Second', 'two', 'Admin'], ['Typist', 'enc', 'Encoder']]);
  const got = [], reads = [], watch = r => { if (r.url().includes('/api/sync')) reads.push(r.json().then(d => got.push(d), () => {})); };
  const lap = await admin(site, 'lap'), two = await admin(site, 'two');
  const enc = await page(await context(true), site.url + '#signin', watch); await signIn(enc, 'enc');
  const all = [phone, lap, two], who = ['the phone', 'the laptop', 'the second Admin'];
  await presentFull(lap); await until(phone, "st.get().desk?.show && !st.here()"); await until(two, "st.get().desk?.show && !st.here()");
  let spins = 0, before = await heard(lap);
  const after = async (step, at, draws, loud) => {
    for (const p of all) await phase(p, at);
    await sleep(400);
    const r = await Promise.all(all.map(result));
    ok(r[1] === r[0] && r[2] === r[0], `${step}: the same result on all three: ${r.join(' / ')}`);
    for (let i = 0; i < 3; i++) ok(await st(all[i], `st.get().draws.length === ${draws}`) && await js(all[i], "window.__log.filter(x => x === 'run').length") === spins, `${step}: ${draws} draws after ${spins} spins on ${who[i]}`);
    ok(await st(lap, 'st.here() && game.presenting() && !!document.fullscreenElement'), `${step}: the laptop still presents`);
    ok(!await st(phone, 'st.here()') && !await st(two, 'st.here()'), `${step}: the laptop is the only desk`);
    ok(await silent(phone) && await silent(two) && await silent(enc), `${step}: no sound on the other devices: ${JSON.stringify([await heard(phone), await heard(two), await heard(enc)])}`);
    const now = await heard(lap); if (loud) ok(now[0] > before[0], `${step}: the laptop makes the sound`); before = now;
  };
  await tap(phone, 'Go to'); await after('go to the prize', 'ready', 0);
  for (const p of [phone, two]) ok((await p.locator('.run .keys.sound').textContent()) === 'Laptop is presenting on another device. All the sound plays there.' && await p.locator('.run .keys.sound').isVisible(), 'the Run page says where the sound is');
  spins++; await tap(phone, 'Start'); await after('Start from the phone', 'called', 1, true);
  await until(lap, 'window.__said.some(x => x.startsWith("Congratulations"))');
  await click(two, 'Present'); await after('Present from the second Admin', 'given', 1, true);
  await tap(phone, 'Next name'); await after('Next name from the phone', 'ready', 1);
  spins++; await tap(phone, 'Start'); await after('Start of the second draw', 'called', 2, true);
  await until(phone, '!!st.get().live.until'); await tap(phone, 'Not here', '.run .big .side'); await after('Not here from the phone', 'missed', 2);
  await click(two, 'Change to given', '.run .after .btn'); await after('Change to given from the second Admin', 'given', 2, true);
  await click(two, 'Put this draw back', '.run .after .btn'); await two.locator('dialog button', { hasText: 'Put back' }).click(); await after('Put this draw back from the second Admin', 'standby', 1);

  // 6: everything a presenting night writes is in the database, and the Encoder is sent none of it
  const kept = Object.keys(site.db.look().recs), secret = ['desk', 'ask', 'reply', 'watch'];
  ok(secret.every(k => kept.includes(k)), 'the database holds desk, ask, reply and watch: ' + kept.filter(k => secret.includes(k)));
  await until(enc, 'st.get().draws.length === 1 && !st.net().waiting'); await Promise.all(reads);
  const sent = got.flatMap(d => Object.keys(d.recs || {})), leaked = [...new Set(sent.filter(k => secret.includes(k)))];
  ok(got.length > 3 && sent.some(k => k.startsWith('draws/')), `the Encoder's replies were read: ${got.length} replies, ${sent.length} records`);
  ok(!leaked.length, 'the Encoder is sent ' + leaked);
  ok(await st(enc, "['desk', 'ask', 'reply', 'watch'].every(k => !Object.keys(st.get()[k] || {}).length)"), 'the Encoder page knows nothing of the desk');
}

/* 2: two Admins press at the same moment */
async function two_() {
  const { site, phone } = await raffle([['Laptop', 'lap', 'Admin'], ['Second', 'two', 'Admin']]);
  const lap = await admin(site, 'lap'), two = await admin(site, 'two'), all = [phone, lap, two];
  await presentFull(lap); await until(phone, "st.get().desk?.show && !st.here()"); await until(two, "st.get().desk?.show && !st.here()");
  await tap(phone, 'Go to'); for (const p of all) await phase(p, 'ready');
  const asked = act => st(lap, `(st.get().ask || []).filter(q => q.act === '${act}' && q.saw.startsWith('${act === 'step' ? 'ready' : 'called'}')).length`);
  await sleep(900); await Promise.all([phone.locator(big, { hasText: 'Start' }).tap(), two.locator(big, { hasText: 'Start' }).click()]);
  for (const p of all) await phase(p, 'called');
  ok(await asked('step') === 2, 'both Start presses reached the laptop: ' + await asked('step'));
  for (const p of all) ok(await st(p, 'st.get().draws.length') === 1 && await js(p, "window.__log.filter(x => x === 'run').length") === 1, 'two Starts: one spin, one draw');
  await sleep(900); await Promise.all([phone.locator(big, { hasText: 'Present' }).tap(), two.locator(big, { hasText: 'Present' }).click()]);
  for (const p of all) await phase(p, 'given');
  await sleep(2000);
  ok(await asked('present') === 2, 'both Present presses reached the laptop: ' + await asked('present'));
  for (const p of all) ok(await st(p, "st.get().live.phase === 'given' && st.get().draws.length === 1 && st.get().draws[0].status === 'given'"), 'two Presents: one draw, given, and the stage stays');
  ok(await st(lap, "st.get().log.filter(x => x.what.startsWith('Gave a')).length") === 1, 'one line in the history for the prize');
  ok(await silent(phone) && await silent(two) && !await silent(lap), 'only the laptop made a sound');
}

/* 3: the raffle screen opened by its address */
async function three() {
  const { site, phone } = await raffle([['Laptop', 'lap', 'Admin']]);
  // signed in on one tab, then the address is opened in a new one that nobody has clicked
  const c = await context(false), first = await page(c, site.url + '#signin'); await signIn(first, 'lap'); await first.close();
  const scr = await page(c, site.url + '#screen');
  await until(scr, "!!document.querySelector('.screenpage .bar') && !!st.get().live && !st.net().waiting"); await sleep(1500);
  ok(!await js(scr, 'navigator.userActivation.hasBeenActive'), 'the raffle screen has not been clicked');
  ok(await js(scr, "[...document.querySelectorAll('.frame .bar p')].some(p => p.textContent === 'Click once to turn the sound on.' && !p.hidden)"), 'it says to click once');
  ok(!await st(scr, 'game.presenting() || !!st.get().desk?.show'), 'it does not present yet');
  await tap(phone, 'Go to'); await phase(phone, 'ready'); await tap(phone, 'Start'); await phase(phone, 'called'); await phase(scr, 'called');
  await until(phone, 'window.__said.length > 0');
  ok((await heard(phone))[0] > 0, "the phone's draw sounds on the phone");
  ok(await silent(scr), 'and not on the unclicked screen');
  await tap(phone, 'Present'); await phase(phone, 'given'); await tap(phone, 'Next name'); await phase(phone, 'ready'); await phase(scr, 'ready');
  await scr.mouse.click(640, 300);
  await until(scr, 'game.presenting()'); await until(phone, 'st.get().desk?.show && !st.here()');
  ok(await js(scr, "![...document.querySelectorAll('.frame .bar p')].some(p => p.textContent.startsWith('Click once') && !p.hidden)"), 'the hint goes after the click');
  await sleep(1500); const quiet = await heard(phone);
  await tap(phone, 'Start'); await phase(phone, 'called'); await phase(scr, 'called'); await until(scr, 'window.__said.length > 0');
  ok((await heard(scr))[0] > 0, 'the next draw sounds on the screen');
  ok(JSON.stringify(await heard(phone)) === JSON.stringify(quiet), `and only there: the phone went from ${quiet} to ${await heard(phone)}`);
}

/* 4: the presenting page is gone */
async function four() {
  const { site, phone } = await raffle([['Laptop', 'lap', 'Admin']]);
  const lap = await admin(site, 'lap'); await presentFull(lap); await until(phone, "st.get().desk?.show && !st.here()");
  await tap(phone, 'Go to'); await phase(phone, 'ready'); await phase(lap, 'ready'); await lap.close();
  ok(await silent(phone), 'no sound on the phone while the laptop presents');
  await tap(phone, 'Start'); const t0 = Date.now(), d = phone.locator('dialog', { hasText: 'The presenting device is not answering' });
  await d.waitFor(); const took = Date.now() - t0;
  ok(took < 8500, `the question comes after ${took} ms, about 8 s at most`);
  ok(await st(phone, "st.get().live.phase === 'ready' && st.get().draws.length === 0 && !st.here()") && await silent(phone), 'nothing has moved while it asks');
  await d.locator('button', { hasText: 'Carry on from here' }).tap(); await until(phone, 'st.here() && !st.net().waiting');
  ok(await st(phone, "st.get().live.phase === 'ready'"), 'carrying on does not press Start by itself');
  await tap(phone, 'Start'); await phase(phone, 'called');
  ok((await heard(phone))[0] > 0, 'the spin sounds on the phone');
  await until(phone, 'window.__said.some(x => x.startsWith("Congratulations"))');
  ok(await st(phone, 'st.here() && st.get().draws.length === 1'), 'one draw, run by the phone');
  // The same on Winners: what was not done must not be called done
  await until(phone, 'st.get().live.until'); await tap(phone, 'Present'); await phase(phone, 'given'); const again = await admin(site, 'lap'); await presentFull(again); await until(phone, "st.get().desk?.show && !st.here()"); await again.close();
  await phone.evaluate(() => { location.hash = 'winners'; }); const put = async () => { await tap(phone, 'Put back', '.winners tbody button'); await phone.locator('dialog[open] button[value=yes]').tap(); }; await put();
  await d.locator('button', { hasText: 'Carry on from here' }).tap(); const told = phone.locator('.toast', { hasText: 'This device runs the raffle now. Press again.' }); await told.waitFor(); await sleep(400);
  ok(await st(phone, 'st.get().draws.length === 1') && !await phone.locator('.toast', { hasText: 'is back in the draw' }).count(), 'the draw is still there, and nothing says otherwise');
  await put(); await phone.locator('.toast', { hasText: 'is back in the draw' }).waitFor(); ok(await st(phone, 'st.get().draws.length === 0'), 'the second press puts it back');
}

/* 5: a second laptop takes the stage */
async function five() {
  const { site, phone } = await raffle([['Laptop', 'lap', 'Admin'], ['Second', 'two', 'Admin']]);
  const a = await admin(site, 'lap'), c = await admin(site, 'two');
  await presentFull(a); await until(c, "st.get().desk?.show && !st.here()"); await until(phone, "st.get().desk?.show && !st.here()");
  const desk = () => st(a, 'JSON.stringify([st.get().desk.device, st.get().desk.show, st.get().desk.by])'), was = await desk();
  const d = c.locator('dialog', { hasText: 'Present from this device?' });
  await click(c, 'Present full screen', '.run .present'); await d.waitFor();
  ok((await d.textContent()).includes('Laptop is presenting on another device.'), 'the question names who presents');
  await d.locator('button', { hasText: 'Cancel' }).click(); await sleep(1500);
  ok(await desk() === was && await st(a, 'st.here() && game.presenting()'), 'Cancel leaves the desk where it was');
  ok(await st(c, "!st.here() && !game.presenting() && !document.fullscreenElement && !document.querySelector('.frame.on')"), 'Cancel leaves the second laptop as it was');
  await click(c, 'Present full screen', '.run .present'); await d.locator('button', { hasText: 'Present from here' }).click();
  await until(c, "st.here() && game.presenting() && !!document.querySelector('.frame.on')"); await until(a, '!st.here()'); await until(phone, `st.get().desk.by === 'Second'`);
  ok(await st(c, '!!document.fullscreenElement'), 'the second laptop is full screen');
  const before = await heard(a);
  await tap(phone, 'Go to'); for (const p of [phone, a, c]) await phase(p, 'ready');
  await tap(phone, 'Start'); for (const p of [phone, a, c]) await phase(p, 'called');
  await until(c, 'window.__said.length > 0'); await tap(phone, 'Present'); for (const p of [phone, a, c]) await phase(p, 'given');
  await sleep(500);
  ok((await heard(c))[0] > 0, 'the sound is on the second laptop');
  ok(JSON.stringify(await heard(a)) === JSON.stringify(before), `the first laptop makes none: ${before} to ${await heard(a)}`);
  ok(await silent(phone), 'the phone makes none');
  ok(await st(a, "!!document.fullscreenElement && !!document.querySelector('.frame.on') && document.querySelector('.screen').dataset.phase === 'given'"), 'the first laptop still shows the stage');
}

// each scene has its own server and browser contexts. Three lanes side by side, so that a busy computer is not asked to draw every stage at once
const run = async (name, f) => { await f().catch(e => ok(false, `${name}: ${e.message.split('\n')[0]}`)); if (process.env.SHOW) console.log(`  ${name} done at ${process.uptime().toFixed(0)} s`); };
const lane = async (...scenes) => { for (const [name, f] of scenes) await run(name, f); };
await Promise.all([lane(['scenes 1 and 6', one]), lane(['scene 4', four], ['scene 2', two_]), lane(['scene 5', five], ['scene 3', three])]);
console.log(`presenter: ${n - bad}/${n} pass`, errs.length ? errs.slice(0, 3) : 'no page errors'); await b.close(); sites.forEach(s => s.close()); process.exit(bad || errs.length ? 1 : 0);
