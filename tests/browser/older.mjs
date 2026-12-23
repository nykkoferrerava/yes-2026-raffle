// The Encoder's pages on an older phone: the newer browser features are taken away before the page loads. Also: what every text box asks
// the phone's keyboard to do, and what someone sees when the site can't start at all.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { chromium, ok, done, out } from './lib.mjs';
import { start, OWNER } from '../../server/local.mjs'; import { build } from '../../server/build.mjs';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-older-')); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const site = await start({ dir: await build({ url: 'http://localhost', out: tmp }) }), errs = [];
const post = async (p, b, t) => (await fetch(site.url + 'api/' + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: JSON.stringify(b) })).json();
const boss = await post('owner', { code: OWNER, name: 'Boss', user: 'boss', pin: '482913' }); await post('team', { act: 'add', user: 'ana', name: 'Ana Lim', role: 'Encoder', pin: '482913' }, boss.token);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] }), phone = { viewport: { width: 375, height: 560 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' };
const page = async (c, watch = true) => { const p = await c.newPage(); p.setDefaultTimeout(9000); if (watch) p.on('pageerror', e => errs.push('PAGE ' + e.message)); return p; };

const old = await b.newContext(phone); await old.addInitScript(() => {
  delete window.structuredClone; delete HTMLDialogElement.prototype.showModal; delete HTMLDialogElement.prototype.close; delete HTMLElement.prototype.inert; delete Object.hasOwn;
  Object.defineProperty(Navigator.prototype, 'locks', { value: undefined }); window.BroadcastChannel = undefined;
});
const p = await page(old); await p.goto(site.url); await p.fill('#u', 'ana'); await p.fill('#p', '482913'); await p.click('.btn.main');
ok(await p.waitForSelector('#nm').then(() => true, () => false), 'signs in without the newer features');
const add = async (n, P, G) => { await p.fill('#nm', n); await p.locator('.pick.p').getByText(P, { exact: true }).click(); await p.locator('.pick.g').getByText(G, { exact: true }).click(); await p.locator('.entry button[type=submit]').click(); };
await add('Rodel Magsino', 'P4', 'KAD'); ok(await p.locator('.list b', { hasText: 'Rodel Magsino' }).waitFor().then(() => true, () => false), 'adds a name');
await p.reload(); ok(await p.locator('.list b', { hasText: 'Rodel Magsino' }).waitFor().then(() => true, () => false), 'opens again with the name there');
await p.click('[aria-label="Fix Rodel Magsino"]'); const box = await p.locator('dialog[open]').boundingBox(); ok(box && box.y >= 0 && box.y + box.height <= 560 && box.x >= 0 && box.x + box.width <= 375, 'the Fix window fits the screen: ' + JSON.stringify(box)); await p.screenshot({ path: out + 'older-fix.png' });
await p.fill('#fx-n', 'Rodel Magsino Jr'); await p.click('dialog[open] .btn.main'); ok(await p.locator('.list b', { hasText: 'Rodel Magsino Jr' }).waitFor().then(() => true, () => false) && !await p.locator('dialog').count(), 'fixes the name and the window goes away');
await old.setOffline(true); await add('Tess Lualhati', 'P8', 'PNK'); await p.click('text=Sign out'); ok(await p.locator('dialog[open]').waitFor().then(() => true, () => false), 'signing out with a name not sent asks first');
await p.locator('dialog[open]').getByText('Cancel').click(); ok(!await p.locator('dialog').count() && await p.locator('#nm').count() === 1, 'Cancel stays signed in');
await old.setOffline(false); await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(1500);
await post('sync', { epoch: '', since: 0, device: 'laptopaaaaaaaaaa', now: Date.now(), batches: [{ id: 'closetheliston12', at: Date.now(), note: 'Closed the list', ops: [['event', { closed: true }]] }] }, boss.token);
ok(await p.waitForFunction(() => { const f = document.querySelector('.entry'); return f && getComputedStyle(f).display === 'none'; }, null, { timeout: 12000 }).then(() => true, () => false), 'a closed list hides the form');
await old.close();

// What every box tells the keyboard. An iPhone reads any text in autocorrect except "off" as on, and would change surnames.
const c = await b.newContext(phone), q = await page(c), kb = () => q.evaluate(() => [...document.querySelectorAll('input[type=text],input[type=search]')].filter(e => e.getAttribute('autocorrect') !== 'off' || e.getAttribute('spellcheck') !== 'false').map(e => e.id || e.placeholder));
await q.goto(site.url + '#owner-' + OWNER); await q.waitForSelector('#st-n'); let bad = await kb(); ok(!bad.length, 'the first Admin page: nothing is corrected while typing: ' + bad);
const r = await page(await b.newContext(phone)); await r.goto(site.url); await r.waitForSelector('#u'); ok(await r.getAttribute('#u', 'autocorrect') === 'off' && await r.getAttribute('#u', 'spellcheck') === 'false', 'nor the username at sign-in');
await r.fill('#u', 'boss'); await r.fill('#p', '482913'); await r.click('.btn.main'); await r.waitForSelector('.top');
for (const at of ['names', 'winners', 'team']) { await r.evaluate(h => { location.hash = h; }, at); await r.waitForTimeout(400); if (at === 'names') await r.locator('[aria-label^="Fix"]').first().click(); const left = await r.evaluate(() => [...document.querySelectorAll('input[type=text],input[type=search]')].filter(e => e.getAttribute('autocorrect') !== 'off' || e.getAttribute('spellcheck') !== 'false').map(e => e.id || e.placeholder)); ok(!left.length, `nor on ${at}: ${left}`); await r.keyboard.press('Escape'); }

// The site can't start: one plain sentence instead of "Loading" for ever.
const d = await page(await b.newContext(phone), false); await d.route('**/js/app.js', x => x.fulfill({ contentType: 'text/javascript', body: 'this is not a program(' })); await d.goto(site.url);
await d.waitForTimeout(1200); const late = d.locator('.boot small'); ok(await late.count() === 1 && !await late.isVisible(), 'at first it only says it is loading');
await d.waitForTimeout(7800); ok(await late.count() === 1 && await late.isVisible(), 'after a while it says what to do'); await d.screenshot({ path: out + 'older-cannot-start.png' });
await b.close(); site.close(); done('older phones', { errs, missing: [] }); process.exit();
