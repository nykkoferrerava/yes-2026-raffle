// The online website on an Encoder's Android phone (with its database kept in memory), and the Admin's laptop beside it.
// Usage: node android.mjs   Pictures: out/android/
import { chromium, ok, done, out } from './lib.mjs';
import { createRequire } from 'module'; import fs from 'fs'; import os from 'os'; import path from 'path';
import { start, OWNER } from '../../server/local.mjs'; import { build } from '../../server/build.mjs';
const { devices } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const dir = out + 'android/'; fs.mkdirSync(dir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-android-'));
const site = await start({ dir: await build({ url: 'http://localhost', out: tmp }) });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] }), errs = [];
async function device(options) {
  const c = await b.newContext(options); await c.grantPermissions(['clipboard-read', 'clipboard-write']); const p = await c.newPage(); p.setDefaultTimeout(6000);
  p.on('pageerror', e => errs.push('PAGE ' + e.message)); // failed requests are expected while the internet is off
  p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_|403|404|409|401/.test(m.text()) && errs.push('CONSOLE ' + m.text().slice(0, 200))); return { c, p };
}
const laptop = await device({ viewport: { width: 1366, height: 768 } });
const small = { ...devices['Galaxy S8'], viewport: { width: 360, height: 640 }, screen: { width: 360, height: 740 } }, phone = await device(small), a = laptop.p, p = phone.p;
let step = '';
const shot = n => p.screenshot({ path: `${dir}${n}.png` }), rest = ms => p.waitForTimeout(ms);
const tap = sel => p.locator(sel).first().tap();
const text = sel => p.locator(sel).first().innerText();
// the whole of it is on the screen, between the top and the bottom, and not under the line at the bottom
const visible = sel => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(), bar = document.querySelector('.netbar')?.getBoundingClientRect(); return r.height > 0 && r.top >= -1 && r.bottom <= (bar?.height > 2 && !e.closest('.netbar') ? bar.top : innerHeight) + 1; }, sel);
// thumbs: nothing smaller than 44px, nothing off the side
const audit = async (where, pg = p) => {
  const bad = await pg.evaluate(() => {
    const W = document.documentElement.clientWidth, list = [];
    if (document.documentElement.scrollWidth > W) list.push(`page ${document.documentElement.scrollWidth - W}px too wide`);
    for (const e of document.querySelectorAll('button,a,input,select')) {
      const r = e.getBoundingClientRect(); if (!r.width || !e.checkVisibility() || e.closest('[inert]')) continue;
      const what = (e.textContent || e.getAttribute('aria-label') || e.id || e.type).slice(0, 24);
      if (r.height < 43.5 || r.width < (e.closest('.pick.p') ? 34 : 43.5)) // seven Puroks to a row are narrower than they are tall list.push(`small ${what} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
      if (r.right > W + 1 || r.left < -1) list.push('off the side: ' + what);
      if (e.matches('input,select') && parseFloat(getComputedStyle(e).fontSize) < 16) list.push('would zoom: ' + what);
    }
    return [...new Set(list)].slice(0, 5);
  });
  ok(!bad.length, `${where}: ${bad.join('; ')}`);
};
const add = async (name, purok, group) => {
  await tap('#nm'); await p.keyboard.type(name); await p.keyboard.press('Enter');
  await p.locator('.pick.p button', { hasText: new RegExp(`^${purok}$`) }).tap(); await p.locator('.pick.g button', { hasText: group }).tap(); await tap('.entry .btn.main');
};
const count = n => p.waitForFunction(n => document.querySelectorAll('.p-names tbody tr').length === n, n);
const bar = async () => (await p.locator('.netbar').innerText()).trim();

try {
  step = 'owner link';
  await a.goto(site.url); await a.waitForSelector('#u'); ok(!await a.$('#st-n'), 'without the owner link there is no first Admin page');
  await a.goto('about:blank'); await a.goto(site.url + '#owner-' + OWNER); await a.waitForSelector('#st-n');
  ok(!a.url().includes(OWNER), 'the code is taken out of the address'); ok((await a.textContent('.door')).includes('gets this new PIN'), 'says what a used username does');
  await a.screenshot({ path: dir + 'laptop-owner.png' });
  await a.fill('#st-n', 'Ann Reyes'); await a.fill('#st-u', 'ann'); await a.fill('#st-p', '482915'); await a.press('#st-p', 'Enter'); await a.waitForSelector('#nm');

  step = 'team page';
  await a.click('nav >> text=Team'); await a.waitForSelector('.join');
  ok((await a.textContent('.join .url')) === site.url, 'the address is shown'); await a.click('text=Copy address'); ok(await a.evaluate(() => navigator.clipboard.readText()) === site.url, 'the address copies');
  await rest(300); ok(fs.existsSync(tmp + '/qr.svg') ? await a.locator('.join img').evaluate(e => e.complete && e.getBoundingClientRect().width >= 240) : !await a.$('.join img'), 'the scan code is large, or not there at all');
  await a.fill('#tm-n', 'Liza Ramos'); await a.fill('#tm-u', 'liza'); await a.fill('#tm-p', '204816'); await a.click('text=Add person'); await a.waitForSelector('td:has-text("liza")');
  await a.screenshot({ path: dir + 'laptop-team.png' });

  step = 'sign in';
  await p.goto(site.url); await p.waitForSelector('#u'); ok(!await p.$('#st-n'), 'a new phone gets Sign in'); await audit('sign in');
  await tap('#u'); await p.keyboard.type('liza'); await p.keyboard.press('Enter'); ok(await p.evaluate(() => document.activeElement.id) === 'p', 'Next goes to the PIN');
  ok(await p.getAttribute('#p', 'inputmode') === 'numeric', 'number keyboard for the PIN');
  await p.setViewportSize({ width: 360, height: 330 }); await p.keyboard.type('111111'); await p.keyboard.press('Enter');
  await p.waitForSelector('.door .err:has-text("do not match")'); await rest(150); ok(await visible('#p') && await visible('.door .err'), 'keyboard open: PIN and why it was refused are both seen'); await shot('01-wrong-pin-keyboard');
  await p.fill('#p', '204816'); await p.keyboard.press('Enter'); await p.waitForSelector('#nm'); await p.setViewportSize(small.viewport);
  await tap('text=Sign out'); await p.waitForSelector('#u'); await tap('text=Forgot your sign-in?'); await p.waitForSelector('dialog[open]');
  ok((await text('dialog')).includes('Nothing is erased') && await p.locator('dialog button').count() === 1, 'forgot: explains, offers to erase nothing'); await shot('02-forgot'); await tap('dialog button');
  await p.fill('#u', 'liza'); await p.fill('#p', '204816'); await tap('.btn.main'); await p.waitForSelector('#nm'); await shot('03-names-empty'); await audit('names, empty');

  step = 'ten names';
  const names = [['Marites Dimaano', 'P1', 'BUK'], ['Rodel Magsino', 'P4', 'KAD'], ['Cristina Abad', 'P7', 'PNK'], ['Efren Malabanan', 'P11', 'BIN'], ['Jocelyn Baltazar', 'P9', 'KAD'], ['Noel Panganiban', 'P2', 'BUK'], ['Aileen Macaraig', 'P13', 'PNK'], ['Ricardo Hernandez', 'P5', 'BIN'], ['Maria Concepcion Villanueva-Delos Santos', 'P12', 'KAD'], ['Dennis Ilagan', 'P3', 'BUK']];
  for (const [i, n] of names.entries()) {
    await add(...n); if (!i) { ok(await p.evaluate(() => document.activeElement.id) === 'nm', 'after Add the keyboard comes back for the next name');
      await p.setViewportSize({ width: 360, height: 340 }); await rest(600); ok(await visible('#nm') && await visible('.toast'), 'keyboard open after Add: the box and "Added" are both seen'); await shot('04-added-keyboard'); await p.setViewportSize(small.viewport); }
  }
  await count(10); ok(true, '10 names typed by touch'); await a.click('nav >> text=Names'); await a.waitForFunction(() => document.querySelectorAll('tbody tr').length === 10); ok(true, 'and they reach the laptop');
  await p.evaluate(() => scrollTo(0, 0)); await audit('names, ten');

  step = 'duplicate';
  await tap('#nm'); await p.setViewportSize({ width: 360, height: 340 }); await p.keyboard.type('rodel  magsino'); await rest(200);
  ok(/Already on the list: Rodel Magsino, P4, KAD, added by Liza Ramos/.test(await text('#nm-err')), 'duplicate is said'); ok(await visible('#nm') && await visible('#nm-err'), 'keyboard open: the box and the warning are both seen'); await shot('05-duplicate-keyboard'); await p.fill('#nm', ''); await p.setViewportSize(small.viewport);

  step = 'no internet';
  await phone.c.setOffline(true); await add('Lorna Catapang', 'P6', 'BIN');
  ok(/Not sent yet/.test(await text('.status')), 'the Added message says it is not sent: ' + await text('.status'));
  await count(11); ok(await p.locator('td.waiting').count() === 1, '"Not sent yet" beside the name');
  await p.waitForSelector('.netbar p'); ok(/No internet\. 1 name waiting on this phone\./.test(await bar()), 'the line at the bottom: ' + await bar());
  const at = () => p.evaluate(() => document.querySelector('#nm').getBoundingClientRect().top);
  await tap('#nm'); await p.keyboard.type('Arnel Din'); const was = await at();
  await add2(); async function add2() { await a.fill('#nm', 'Grace Atienza'); await a.press('#nm', 'Enter'); await a.keyboard.type('8'); await a.keyboard.type('k'); await a.keyboard.press('Enter'); }
  await phone.c.setOffline(false); await count(12);
  await p.waitForFunction(() => !document.querySelector('td.waiting') && !document.querySelector('.netbar').textContent);
  ok(true, 'sent, and the line is gone'); ok(await p.inputValue('#nm') === 'Arnel Din' && await p.evaluate(() => document.activeElement.id) === 'nm' && Math.abs(await at() - was) < 2, 'names arriving left the typing, the focus and the box where they were');
  await p.fill('#nm', '');

  step = 'refused name';
  await phone.c.setOffline(true); await add('Teresita Lualhati', 'P8', 'PNK'); await p.evaluate(() => scrollTo(0, 0));
  await a.fill('#nm', 'Teresita Lualhati'); await a.press('#nm', 'Enter'); await a.keyboard.type('3'); await a.keyboard.type('bu'); await a.keyboard.press('Enter'); await rest(500);
  await tap('#nm'); await p.keyboard.type('Half typed'); const before = await at();
  await phone.c.setOffline(false); await p.waitForSelector('.refused li');
  await rest(200); ok(await p.inputValue('#nm') === 'Half typed' && await p.evaluate(() => document.activeElement.id) === 'nm' && Math.abs(await at() - before) < 2, `a refused name did not move the box being typed in (${before.toFixed(0)} to ${(await at()).toFixed(0)})`);
  ok(await visible('.netbar .err'), 'and it is announced at the bottom'); await shot('06-refused-while-typing');
  await p.fill('#nm', ''); await p.evaluate(() => document.activeElement.blur()); await tap('.netbar .err'); await rest(200); ok(await visible('.refused li'), 'tapping the line shows it');
  ok(/Teresita Lualhati/.test(await text('.refused')) && /Already on the list.*Ann Reyes/.test(await text('.refused')), 'with the reason: ' + await text('.refused')); await audit('refused'); await shot('07-refused');
  await tap('text=Put back in the form'); ok(await p.inputValue('#nm') === 'Teresita Lualhati' && await p.getAttribute('.pick.p [aria-checked=true]', 'aria-checked') === 'true', 'put back in the form to fix');
  await p.fill('#nm', 'Teresita R. Lualhati'); await tap('.entry .btn.main'); await p.waitForSelector('.refused li', { state: 'detached' }); ok(true, 'fixed, added, and no longer listed');
  await phone.c.setOffline(true); await add('Danilo Ramirez', 'P10', 'KAD');
  await a.fill('#nm', 'Danilo Ramirez'); await a.press('#nm', 'Enter'); await a.keyboard.type('10'); await a.keyboard.type('k'); await a.keyboard.press('Enter'); await rest(500); await phone.c.setOffline(false);
  await p.waitForSelector('.refused li'); await p.evaluate(() => document.querySelector('.refused').scrollIntoView()); await tap('.refused >> text=Dismiss'); await p.waitForSelector('.refused li', { state: 'detached' }); ok(await bar() === '', 'dismissed, and the line is gone');

  step = 'fix a name';
  await p.locator('.p-names .btn[aria-label="Fix Dennis Ilagan"]').tap(); await p.fill('#fx-n', 'Dennis M. Ilagan'); await p.setViewportSize({ width: 360, height: 340 }); await audit('fix, keyboard open'); await shot('08-fix-keyboard');
  await tap('dialog >> text=Save'); await p.waitForSelector('td:has-text("Dennis M. Ilagan")'); await p.setViewportSize(small.viewport); ok(true, 'a name is fixed');

  step = 'other sizes';
  await p.evaluate(() => scrollTo(0, 0)); await shot('09-list-360'); await p.screenshot({ path: dir + '10-full-360.png', fullPage: true });
  await p.setViewportSize({ width: 412, height: 915 }); await rest(150); await audit('412 wide'); await shot('11-412');
  await p.setViewportSize({ width: 740, height: 360 }); await rest(150); await p.evaluate(() => scrollTo(0, 0)); await audit('on its side'); await shot('12-landscape');
  await p.locator('.entry .btn.main').scrollIntoViewIfNeeded(); ok(await visible('.entry .btn.main'), 'on its side, Add can be reached'); await p.setViewportSize(small.viewport);
  // text at 130 percent, as Android's text size setting does it
  await p.evaluate(() => { const all = [...document.querySelectorAll('body *')].map(e => [e, parseFloat(getComputedStyle(e).fontSize)]); for (const [e, s] of all) e.style.fontSize = s * 1.3 + 'px'; });
  await p.evaluate(() => scrollTo(0, 0)); await rest(150); await audit('text at 130 percent'); await p.screenshot({ path: dir + '13-text-130.png', fullPage: true });
  await p.reload(); await p.waitForSelector('#nm');

  step = 'every width';
  await p.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
  const widths = [320, 344, 360, 375, 390, 412, 430, 480, 540, 600, 700], seenAt = [];
  for (const w of widths) {
    await p.setViewportSize({ width: w, height: Math.round(w * 1.95) }); await rest(200); await p.evaluate(() => scrollTo(0, 0));
    const m = await p.evaluate(() => {
      const box = e => e.getBoundingClientRect(), pick = [...document.querySelectorAll('.pick.p button')], nm = document.querySelector('#nm'), form = box(document.querySelector('.entry')), z = +getComputedStyle(document.documentElement).zoom || 1;
      return { side: document.documentElement.scrollWidth - innerWidth, left: form.left, right: innerWidth - form.right, row: pick.filter(b => box(b).top === box(pick[0]).top).length, pw: box(pick[0]).width, ph: box(pick[0]).height, nh: box(nm).height, text: parseFloat(getComputedStyle(nm).fontSize) * z, form: form.width };
    });
    seenAt.push(m); ok(m.side <= 0, `${w}: no sideways scroll`); ok(m.left < 26 && m.right < 26 && Math.abs(m.left - m.right) < 1.5, `${w}: the form fills the width (${m.left.toFixed(0)} and ${m.right.toFixed(0)} at the sides)`);
    ok(m.row === 7, `${w}: seven Puroks in a row, got ${m.row}`); ok(m.ph >= 43.5 && m.nh >= 43.5 && m.text >= 15.9, `${w}: Purok ${m.ph.toFixed(1)} and Name ${m.nh.toFixed(1)} tall, text ${m.text.toFixed(1)}`);
    await audit(`${w} wide`); if ([320, 360, 430, 600].includes(w)) { await shot(`width-${w}`); }
  }
  console.log('  width, Purok w x h, Name h, text: ' + widths.map((w, i) => `${w}: ${seenAt[i].pw.toFixed(0)}x${seenAt[i].ph.toFixed(0)}, ${seenAt[i].nh.toFixed(0)}, ${seenAt[i].text.toFixed(1)}`).join(' | '));
  for (const k of ['pw', 'ph', 'nh', 'text']) ok(seenAt.every((m, i) => !i || (m[k] >= seenAt[i - 1][k] - .1 && m[k] - seenAt[i - 1][k] <= seenAt[i - 1][k] * (widths[i] / widths[i - 1] - 1) + 3)), `${k} grows with the width without a jump: ${seenAt.map(m => m[k].toFixed(1)).join(' ')}`);
  await p.setViewportSize(small.viewport);

  step = 'list closed';
  await a.click('text=Close the list'); await a.click('dialog button.main'); await p.waitForSelector('.entry[inert]', { state: 'attached', timeout: 9000 });
  ok(/The list is closed\. Ask an Admin/.test(await text('.head')) && await p.locator('.entry').isHidden(), 'list closed: said, and the form is gone'); await shot('14-closed'); await audit('closed');
  await a.click('text=Open the list again'); await p.waitForSelector('.entry:not([inert])', { timeout: 9000 });

  step = 'sign out with unsent names';
  await phone.c.setOffline(true); await add('Rowena Bautista', 'P2', 'PNK'); await p.evaluate(() => scrollTo(0, 0)); await tap('text=Sign out'); await p.waitForSelector('dialog[open]');
  ok(/1 name has not been sent\. It stays on this phone and is sent when you sign in again/.test(await text('dialog')), 'sign out says so first: ' + await text('dialog')); await shot('15-sign-out');
  await tap('dialog >> text=Cancel'); ok(await p.$('#nm'), 'Cancel stays signed in'); await tap('text=Sign out'); await tap('dialog button.main'); await p.waitForSelector('#u');
  await tap('.btn.main'); await p.fill('#u', 'liza'); await p.fill('#p', '204816'); await tap('.btn.main'); await p.waitForSelector('.door .err:has-text("No internet")'); ok(true, 'no internet: sign in says so'); await shot('16-sign-in-no-internet');
  await phone.c.setOffline(false); await p.fill('#p', '204816'); await tap('.btn.main'); await p.waitForSelector('#nm');
  await a.waitForFunction(() => document.querySelector('tbody').textContent.includes('Rowena Bautista'), null, { timeout: 9000 }); ok(true, 'and the name is sent after signing in again');

  step = 'raffle screen';
  const other = await device(small); await other.p.goto(site.url + '#screen'); await other.p.waitForSelector('#u', { timeout: 15000 });
  ok((await other.p.textContent('.door')).includes('Sign in as an Admin') && other.p.url().endsWith('#screen') && (await other.p.textContent('h1')) === 'YES 2026', 'raffle screen without an Admin: the event name and the way to sign in');
  await other.p.fill('#u', 'ann'); await other.p.fill('#p', '482915'); await other.p.press('#p', 'Enter'); await other.p.waitForSelector('#u', { state: 'detached' }); await other.p.waitForTimeout(800); ok(other.p.url().endsWith('#screen') && await other.p.$('canvas, .screenpage'), 'after an Admin signs in, the screen opens');
  await other.c.close();
} catch (e) { ok(false, `${step}: ${e.message.split('\n').slice(0, 3).join(' ')}`); await shot('stopped').catch(() => {}); await a.screenshot({ path: dir + 'stopped-laptop.png' }).catch(() => {}); }
await b.close(); site.close(); fs.rmSync(tmp, { recursive: true, force: true }); done('android', { errs, missing: [] }); process.exit();
