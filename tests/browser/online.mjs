// The online site in real browsers: one Admin laptop, phones as separate browsers, the real server rules with the database in memory.
// node tests/browser/online.mjs [names|told|raffle|desk]   (no word runs all four, one after another)
import { addNames } from '../names.mjs';
import { spawnSync } from 'child_process'; import { fileURLToPath } from 'url'; import fs from 'fs'; import os from 'os'; import path from 'path';
import { chromium, ok, done, out } from './lib.mjs';
import { start, OWNER } from '../../server/local.mjs';
import { build } from '../../server/build.mjs';

const part = process.argv[2];
if (!part) { for (const p of ['names', 'told', 'raffle', 'desk']) if (spawnSync(process.execPath, [fileURLToPath(import.meta.url), p], { stdio: 'inherit' }).status) process.exitCode = 1; process.exit(); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-site-')); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const site = await start({ dir: await build({ url: 'http://localhost', out: tmp }) });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] }), errs = [];
// A browser of its own: its own storage and sign-in. No service worker here: opening with no internet is the server's check.
async function browser({ phone = false } = {}) {
  const c = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 768 }, hasTouch: phone, isMobile: phone, serviceWorkers: 'block' });
  await c.addInitScript(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined }));
  c.seen = []; c.on('response', async r => { if (r.url().includes('/api/')) try { c.seen.push(await r.text()); } catch {} });
  c.open = async (hash = '') => { const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push('PAGE ' + e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push('CONSOLE ' + m.text().slice(0, 200))); await p.goto(site.url + hash); return p; };
  return c;
}
const PIN = '482913';
const S = p => p.evaluate(async () => (await import('/js/store.js')).get());
const st = (p, code, arg) => p.evaluate(async ([code, arg]) => new Function('st', 'arg', 'return ' + code)(await import('/js/store.js'), arg), [code, arg]);
const later = async (f, ms = 9000) => { const end = Date.now() + ms; while (!await f()) { if (Date.now() > end) return false; await new Promise(r => setTimeout(r, 100)); } return true; };
const until = (p, code, ms = 9000) => later(() => st(p, code), ms);
const db = () => Object.entries(site.db.look().recs).filter(([, x]) => x.v);
const saved = () => db().filter(([k]) => k.startsWith('people/')).map(([, x]) => x.v.name).sort();
const back = async (...pages) => { site.net.down = false; for (const p of pages) if (!p.isClosed()) await p.evaluate(() => dispatchEvent(new Event('online'))); };

async function laptop(users = []) {
  const c = await browser(), p = await c.open('#owner-' + OWNER);
  await p.fill('#st-n', 'Boss'); await p.fill('#st-u', 'boss'); await p.fill('#st-p', PIN); await p.click('text=Create the Admin sign-in'); await p.waitForSelector('#nm');
  ok(!p.url().includes(OWNER), 'the owner code is out of the address');
  for (const u of users) ok(await st(p, "st.addMember({ name: arg.toUpperCase(), user: arg, role: 'Encoder', pin: '482913' })", u) === '', 'added ' + u);
  return p;
}
async function signIn(c, user, hash = '') { const p = await c.open(hash); await p.fill('#u', user); await p.fill('#p', PIN); await p.press('#p', 'Enter'); await p.waitForSelector('#u', { state: 'detached' }); return p; }
async function type(p, name, purok = 'P1', group = 'BUK') { await p.fill('#nm', name); await p.locator('.pick.p').getByText(purok, { exact: true }).click(); await p.locator('.pick.g').getByText(group, { exact: true }).click(); await p.locator('.entry button[type=submit]').click(); }

if (part === 'names') {
  const lap = await laptop(['ana', 'ben']), a = await browser({ phone: true }), bee = await browser({ phone: true });
  let one = await signIn(a, 'ana'); const two = await signIn(bee, 'ben');
  await type(one, 'Juan Santos'); await type(two, 'Maria Reyes', 'P2', 'KAD');
  ok(await until(lap, 'st.get().people.length === 2'), 'names from two phones appear on the laptop');
  site.net.down = true;
  await type(one, 'Pedro Cruz', 'P3'); await type(one, 'Ana Lim', 'P4'); await type(two, 'pedro  cruz', 'P5', 'BIN');
  ok((await one.locator('text=Not sent yet').count()) >= 2, 'cut off: the names are on the phone, marked Not sent yet'); ok(saved().length === 2, 'nothing arrived while cut off: ' + saved().join(', '));
  await one.screenshot({ path: out + 'online-phone-cut-off.png' });
  await one.close(); await back(); one = await a.open(); // closed with the page, opened again later
  ok(await later(() => saved().includes('Pedro Cruz') && saved().includes('Ana Lim')), 'closed and opened again: the unsent names are sent');
  await back(two); ok(await until(two, 'st.net().lost.length === 1 && !st.net().waiting'), 'the same name from the second phone is listed as not saved');
  ok(saved().length === 4 && saved().filter(n => /pedro/i.test(n)).length === 1, 'each name once: ' + saved().join(', '));
  ok(await two.locator('.refused').innerText().then(t => /pedro/i.test(t) && /Already on the list/.test(t), () => false), 'the phone says which name and why');
  await two.reload(); ok(await until(two, 'st.net().lost.length === 1'), 'and still says so after a reload');
  ok(await until(lap, 'st.get().people.length === 4'), 'the laptop has all four');
  await a.setOffline(true); await type(one, 'Late Person', 'P6'); // only this phone is cut off while the Admin closes the list
  await st(lap, "st.change(S => { S.event.closed = true; }, 'Closed the list')"); ok(await until(lap, '!st.net().waiting'), 'list closed');
  await a.setOffline(false); await back(one);
  ok(await until(one, 'st.net().lost.some(l => l.name === "Late Person") && !st.net().waiting'), 'list closed while the phone was cut off: the name is listed as not saved');
  ok(!saved().includes('Late Person') && saved().length === 4, 'and it is not on the list');
  // two windows of one browser
  const c = await browser(), w1 = await signIn(c, 'boss', '#names'), w2 = await c.open('#names');
  await w1.evaluate(() => { location.hash = 'names'; });
  await w1.waitForSelector('#nm'); await w2.waitForSelector('#nm'); site.net.down = true; await type(w1, 'Window One', 'P7'); await type(w2, 'Window Two', 'P8');
  ok(await until(w1, 'st.get().people.length === 6') && await until(w2, 'st.get().people.length === 6'), 'two windows share one copy');
  await back(w1, w2); ok(await until(w1, '!st.net().waiting') && await later(() => saved().includes('Window Two')), 'sent');
  ok(saved().filter(n => n.startsWith('Window')).length === 2 && db().filter(([k, x]) => k.startsWith('log/') && /Added Window/.test(x.v.what)).length === 2, 'two windows: each name saved and recorded once');
}

// what an Encoder's phone says when something happened that they did not do
if (part === 'told') {
  const lap = await laptop(['ana', 'ben']), a = await browser({ phone: true }), door = p => p.locator('.door').innerText();
  let one2, one = await signIn(a, 'ana'); const plain = await (await browser({ phone: true })).open(); await plain.waitForSelector('#u'); ok(!/signed out|waiting/.test(await door(plain)), 'nothing extra is said when nothing happened');
  await type(one, 'Juan Santos'); ok(await later(() => saved().length === 1), 'one name saved');
  // the Admin gives a new PIN while the phone is in use
  ok(await st(lap, "st.newPin({ user: 'ana', name: 'ANA' }, '482914')") === '', 'new PIN'); await one.waitForSelector('#u', { timeout: 15000 });
  ok(/You were signed out\./.test(await door(one)), 'a phone signed out by a new PIN says so'); await one.screenshot({ path: out + 'online-signed-out.png' });
  await one.fill('#u', 'ana'); await one.fill('#p', '482914'); await one.press('#p', 'Enter'); await one.waitForSelector('#nm');
  // a shared phone: names not sent yet when the next person takes it
  await a.setOffline(true); await type(one, 'Pedro Cruz', 'P3'); await type(one, 'Ana Lim', 'P4');
  await one.click('text=Sign out'); await one.locator('dialog[open] button[value=yes]').click(); await one.waitForSelector('#u');
  const said = await door(one); ok(/2 names typed by ANA are still waiting on this phone\. ANA has to sign in here to send them\./.test(said), 'the sign-in page says whose names are waiting: ' + said.replace(/\s+/g, ' ').slice(0, 160)); ok(!/You were signed out/.test(said), 'signing out yourself is not reported');
  await one.screenshot({ path: out + 'online-names-waiting.png' });
  await a.setOffline(false); await one.fill('#u', 'ana'); await one.fill('#p', '482914'); await one.press('#p', 'Enter'); await one.waitForSelector('#nm'); ok(await later(() => saved().length === 3), 'signed in again: both are sent');
  await one.click('text=Sign out'); await one.waitForSelector('#u'); ok(!/waiting/.test(await door(one)), 'and nothing is said any more');
  // a refused name put back in the form stays listed until that name is dealt with, whatever is typed over it
  await type(one2 = await signIn(await browser({ phone: true }), 'ben'), 'Пётр Santos', 'P6'); ok(await until(one2, 'st.net().lost.length === 1'), 'a name with letters the raffle can not use is refused');
  ok(!/Added/.test(await one2.locator('.entry .status').innerText()), 'and the line above Add no longer says it was added');
  await one2.locator('.pick.p').focus(); await one2.keyboard.type('6'); ok(await one2.evaluate(() => { const g = document.querySelector('.pick.p'), b = document.getElementById(g.getAttribute('aria-activedescendant')); return b?.textContent === 'P6' && b.getAttribute('aria-checked') === 'true'; }), 'a Purok chosen by keyboard is told to a screen reader');
  for (const over of ['Maria Clara', 'Josefa Santiago']) {
    await one2.click('.refused >> text=Put back in the form'); if (over === 'Maria Clara') await one2.fill('#nm', ''); await type(one2, over, 'P7'); ok(await later(() => saved().includes(over)), over + ' is saved');
    ok(await one2.locator('.refused').innerText().then(t => /Пётр Santos/.test(t), () => false), 'and the refused name is still listed after ' + (over === 'Maria Clara' ? 'clearing the box' : 'typing straight over it'));
  }
  await one2.click('.refused >> text=Put back in the form'); await type(one2, 'Pyotr Santos', 'P6'); ok(await later(() => saved().includes('Pyotr Santos')) && await until(one2, '!st.net().lost.length'), 'spelled again it is saved, and the list of refused names is empty');
  const before = saved().length;
  // a change the server refuses is not a missing name
  const two = await signIn(await browser({ phone: true }), 'ben'); await type(two, 'Maria Reyes', 'P2', 'KAD'); ok(await later(() => saved().length === before + 1), 'one more name');
  await two.context().setOffline(true); await two.click('[aria-label="Fix Maria Reyes"]'); ok(await two.getByRole('dialog', { name: 'Fix this name' }).count() === 1, 'a window has a name for a screen reader'); await two.fill('#fx-n', 'Maria Reyez'); await two.click('dialog[open] .btn.main');
  await st(lap, "st.change(S => { S.event.closed = true; }, 'Closed the list')"); ok(await until(lap, '!st.net().waiting'), 'list closed');
  await two.context().setOffline(false); await back(two); ok(await until(two, 'st.net().lost.length === 1 && !st.net().waiting'), 'the change is refused');
  const top = await two.locator('.refused').innerText(); ok(/1 change was not saved/.test(top) && /Still on the list as Maria Reyes, P2, KAD\./.test(top), 'it says the change was not made and the person is still on the list: ' + top.replace(/\s+/g, ' ').slice(0, 160));
  ok(/1 change was not saved/.test(await two.locator('.netbar').innerText()), 'the line at the bottom says the same'); ok(!await two.locator('.refused >> text=Put back in the form').count(), 'and does not offer to add the person again'); await two.screenshot({ path: out + 'online-change-refused.png' });
  await two.click('.refused >> text=Dismiss'); ok(!await two.locator('dialog[open]').count() && await until(two, '!st.net().lost.length'), 'one tap clears it'); ok(saved().filter(n => /Maria Rey/.test(n)).length === 1, 'she is on the list once');
}

const setUp = async () => {
  const lap = await laptop(['ana']);
  await addNames(lap); await st(lap, "st.change(S => { S.event.secs = 30; S.event.fx = false; })"); ok(await until(lap, '!st.net().waiting'), 'the names are sent');
  await lap.evaluate(() => { location.hash = 'run'; }); await lap.waitForSelector('.run .big .main'); await lap.waitForTimeout(700); return lap;
};
const big = p => p.locator('.run .big .main');
const press = async p => { await p.waitForTimeout(650); await big(p).click(); };

if (part === 'raffle') {
  const lap = await setUp(), before = (await S(lap)).people.map(p => p.name).join(); const phone = await browser({ phone: true }), enc = await signIn(phone, 'ana');
  ok((await S(lap)).people.map(p => p.name).join() === before, 'names keep their order after they are sent');
  await press(lap); await lap.waitForTimeout(650);
  const took = await lap.evaluate(async () => { const st = await import('/js/store.js'), t = performance.now(); document.querySelector('.run .big .main').click(); return st.get().live.phase === 'run' ? performance.now() - t : -1; });
  ok(took >= 0 && took < 100, `Start begins the spin inside the click, with no wait (${Math.round(took)} ms)`);
  const L = (await S(lap)).live; await enc.waitForTimeout(4500); // the Encoder asks at least once during the spin
  const held = await enc.evaluate(() => Object.entries(localStorage).map(([k, v]) => k + v).join() + Object.values(sessionStorage).join()), told = phone.seen.join();
  ok(!held.includes(L.draw) && !told.includes(L.draw) && !held.includes('"pick"') && !told.includes('"pick"') && !told.includes('"live"'), 'an Encoder phone never holds the winner, in storage or in a reply');
  ok(await until(lap, "st.get().live.phase === 'called' && st.get().live.until"), 'called, timer running'); await press(lap); ok(await until(lap, "st.get().live.phase === 'given'"), 'given');
  ok(await until(lap, '!st.net().waiting'), 'sent');
  site.net.down = true; await press(lap); await press(lap); ok(await until(lap, "st.get().live.phase === 'called' && st.get().live.until"), 'a whole draw with no internet: called');
  await press(lap); ok(await until(lap, "st.get().live.phase === 'given' && st.get().draws.length === 2"), 'and given'); ok(db().filter(([k]) => k.startsWith('draws/')).length === 1, 'nothing arrived while cut off');
  await lap.screenshot({ path: out + 'online-run-cut-off.png' });
  await back(lap); ok(await until(lap, '!st.net().waiting', 20000), 'sent when the internet is back');
  const draws = db().filter(([k]) => k.startsWith('draws/')).map(([, x]) => x.v); ok(draws.length === 2 && draws.every(d => d.status === 'given'), 'both draws, once each, given');
  ok(site.db.look().recs.live.v.phase === 'given' && (await S(lap)).draws.length === 2, 'the database and the laptop agree');
}

if (part === 'desk') {
  const lap = await setUp(), c = await browser(), two = await signIn(c, 'boss', '#run'); await two.evaluate(() => { location.hash = 'run'; }); await two.waitForSelector('.run .big .main');
  // The screen page presents once somebody has clicked it, and Playwright's own calls count as a click. This one is left untouched: in this part nobody presents.
  const tv = await browser(); await tv.addInitScript(() => Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: false, isActive: false } }));
  const screen = await signIn(tv, 'boss', '#screen'); await screen.waitForSelector('.screen');
  await press(lap); await press(lap);
  ok(await until(two, "st.get().live.phase === 'called' && st.get().live.until"), 'the second Admin device follows');
  ok(await big(two).innerText() === 'Present' && await big(two).isEnabled() && await two.getByRole('button', { name: 'Not here', exact: true }).isEnabled(), 'it has the same buttons as the first');
  ok(await two.locator('.run .keys.sound').innerText().then(t => /^Nobody is presenting\./.test(t), () => false) && !(await S(two)).desk.show, 'and it says nobody is presenting');
  ok(await st(lap, 'st.here()') && !await st(two, 'st.here()'), 'the first device is the desk');
  ok(await screen.locator('.w-secs').waitFor().then(() => true, () => false), 'the raffle screen on a second computer shows the claim');
  const [x, y] = await Promise.all([lap, screen].map(p => p.locator('.screen .w-secs').innerText())); ok(Math.abs(x - y) <= 1, `the same timer on both: ${x} and ${y}`);
  ok(await lap.locator('.w-name').innerText() === await screen.locator('.w-name').innerText(), 'and the same name');
  await two.screenshot({ path: out + 'online-second-device.png' });
  // Names on the second Admin device: what the raffle device must decide is said at once, not refused later
  const away = 'The raffle is running on another device. Do this there.', drawnNow = (await S(two)).draws.map(d => d.person), other = (await S(two)).people.find(p => !drawnNow.includes(p.id));
  await two.evaluate(() => { location.hash = 'names'; }); await two.fill('#find, input[type=search]', other.name); await two.click(`[aria-label="Remove ${other.name}"]`);
  ok(await two.locator('.toast', { hasText: away }).waitFor({ timeout: 2500 }).then(() => true, () => false) && !await two.locator('dialog[open]').count(), 'removing a name there says where to do it');
  if (await two.locator('dialog[open]').count()) await two.keyboard.press('Escape');
  await two.click(`[aria-label="Fix ${other.name}"]`); await two.selectOption('#fx-p', other.purok === 'P2' ? 'P3' : 'P2'); await two.click('dialog[open] .btn.main'); await two.waitForTimeout(300);
  ok(await two.locator('dialog[open] .err').innerText().catch(() => '') === away, 'so does moving a name to another Purok');
  if (await two.locator('dialog[open]').count()) { await two.selectOption('#fx-p', other.purok); await two.fill('#fx-n', other.name + ' Jr'); await two.click('dialog[open] .btn.main'); }
  ok(await until(two, `st.get().people.some(p => p.name === ${JSON.stringify(other.name + ' Jr')}) && !st.net().waiting && !st.net().lost.length`), 'the spelling can still be fixed there');
  await two.evaluate(() => { location.hash = 'run'; }); await two.waitForSelector('.run .big .main');
  const name = await screen.locator('.w-name').innerText(), drawn = (await S(two)).draws.at(-1).id;
  await press(two); // Present on the second device, in the middle of the claim: nobody presents, so the desk moves there
  ok(!await two.locator('dialog[open]').count(), 'it is not asked anything');
  ok(await until(two, "st.here() && st.get().live.phase === 'given'"), 'the second device is the desk now, and gave the prize'); ok(await until(lap, '!st.here()'), 'the first one hears');
  const onRecord = async p => { const s = await S(p); return s.draws.length === 1 && s.draws[0].id === drawn && s.draws[0].status === 'given' && s.people.find(x => x.id === s.draws[0].person)?.name === name; };
  ok(await onRecord(two) && await two.locator('.w-name').innerText() === name, 'the claim carried on: the same draw and the same name, given');
  ok(await until(lap, "st.get().live.phase === 'given'") && await until(screen, "st.get().live.phase === 'given'"), 'the first device and the screen see it');
  ok(await onRecord(lap) && !await lap.locator('.toast').count(), 'both devices agree, and the first says nothing');
  ok(await until(two, '!st.net().waiting'), 'sent'); const draws = db().filter(([k]) => k.startsWith('draws/')); ok(draws.length === 1 && draws[0][1].v.status === 'given', 'one draw, given');
  await press(lap); // and the first device carries on: its next press brings the desk back
  ok(await until(lap, "st.here() && st.get().live.phase === 'ready'") && await until(two, "!st.here() && st.get().live.phase === 'ready'"), 'the first device carries on, and both agree');
  ok(await until(lap, '!st.net().waiting') && db().filter(([k]) => k.startsWith('draws/')).length === 1, 'still one draw on record');
}

await b.close(); site.close();
done('online ' + part, { errs, missing: [] }); process.exit();
