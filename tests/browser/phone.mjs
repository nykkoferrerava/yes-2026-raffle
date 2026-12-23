// Pictures of everything an Encoder sees on an Android phone, on the online website. Made-up names only. Usage: node phone.mjs
// Makes out/phone/encoder-android-1.png and -2.png. The status bar, address bar, keyboard and gesture bar are drawn; everything else is the site.
import { chromium, out } from './lib.mjs';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { start, OWNER } from '../../server/local.mjs'; import { build } from '../../server/build.mjs';
const dir = out + 'phone/'; fs.mkdirSync(dir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-phone-')), site = await start({ dir: await build({ url: 'http://localhost', out: tmp }) });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
const W = 390, H = 732, KEYBOARD = 300, errs = [];
const device = async o => { const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(e.message)); return { c, p }; };
const { p: a } = await device({ viewport: { width: 1366, height: 768 } });
const phone = await device({ viewport: { width: W, height: H }, screen: { width: W, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36' }), p = phone.p;

await a.goto(site.url + '#owner-' + OWNER); await a.fill('#st-n', 'Ann Reyes'); await a.fill('#st-u', 'ann'); await a.fill('#st-p', '482915'); await a.press('#st-p', 'Enter'); await a.waitForSelector('#nm');
await a.click('nav >> text=Team'); await a.fill('#tm-n', 'Liza Ramos'); await a.fill('#tm-u', 'liza'); await a.fill('#tm-p', '204816'); await a.click('text=Add person'); await a.waitForSelector('td:has-text("liza")'); await a.click('nav >> text=Names');

const rest = ms => p.waitForTimeout(ms), snap = n => p.screenshot({ path: `${dir}${n}.png` }), top = () => p.evaluate(() => scrollTo(0, 0)), blur = () => p.evaluate(() => document.activeElement?.blur());
const pick = async (P, G) => { await p.locator('.pick.p button', { hasText: new RegExp(`^${P}$`) }).tap(); await p.locator('.pick.g button', { hasText: G }).tap(); };
const add = async (n, P, G) => { await p.fill('#nm', n); await pick(P, G); await p.locator('.entry .btn.main').tap(); await rest(120); };
const quiet = () => p.waitForSelector('.toast', { state: 'detached' });
await p.goto(site.url); await p.waitForSelector('#u'); await p.fill('#u', 'liza'); await p.fill('#p', '204816'); await blur(); await rest(300); await snap('1-sign-in');
await p.locator('.btn.main').tap(); await p.waitForSelector('#nm'); await blur(); await top();
for (const x of [['Marites Dimaano', 'P1', 'BUK'], ['Rodel Magsino', 'P4', 'KAD'], ['Cristina Abad', 'P7', 'PNK'], ['Efren Malabanan', 'P11', 'BIN']]) await add(...x);
await blur(); await quiet(); await top(); await p.setViewportSize({ width: W, height: H - KEYBOARD }); await p.locator('#nm').tap(); await p.keyboard.type('Jocelyn Balta'); await rest(400); await snap('2-typing'); await p.setViewportSize({ width: W, height: H });
await p.fill('#nm', 'Jocelyn Baltazar'); await pick('P9', 'KAD'); await blur(); await top(); await rest(200); await snap('3-filled');
await p.locator('.entry .btn.main').tap(); await rest(500); await blur(); await quiet(); await top(); await rest(200); await snap('4-added');
await p.fill('#nm', 'Rodel Magsino'); await blur(); await top(); await rest(300); await snap('5-duplicate'); await p.fill('#nm', '');
// no internet: a name is kept on the phone, and the Admin's laptop gets the same name first
await phone.c.setOffline(true); await add('Teresita Lualhati', 'P8', 'PNK'); await add('Danilo Ramirez', 'P10', 'KAD'); await blur(); await quiet(); await p.waitForSelector('.netbar p');
await p.evaluate(() => document.querySelector('.p-names .summary').scrollIntoView({ block: 'start' })); await rest(300); await snap('6-not-sent');
await a.fill('#nm', 'Teresita Lualhati'); await a.press('#nm', 'Enter'); await a.keyboard.type('3'); await a.keyboard.type('bu'); await a.keyboard.press('Enter'); await rest(600);
await top(); await phone.c.setOffline(false); await p.waitForSelector('.refused li'); await p.waitForFunction(() => !document.querySelector('.netbar p') && !document.querySelector('td.waiting')); await top(); await rest(400); await snap('7-refused');
await p.locator('.refused .btn', { hasText: 'Dismiss' }).tap(); await p.waitForSelector('.refused li', { state: 'detached' });
await a.click('text=Close the list'); await a.click('dialog button.main'); await p.waitForSelector('.entry[inert]', { state: 'attached' }); await top(); await rest(300); await snap('8-closed');
await phone.c.close(); site.close(); fs.rmSync(tmp, { recursive: true, force: true });

const img = n => `data:image/png;base64,${fs.readFileSync(`${dir}${n}.png`).toString('base64')}`, font = fs.readFileSync(new URL('../../site/fonts/sofia-latin.woff2', import.meta.url)).toString('base64');
const keys = ['qwertyuiop', 'asdfghjkl', '⇧zxcvbnm⌫'].map(r => `<div>${[...r].map(k => `<i class="${/[⇧⌫]/.test(k) ? 'w' : ''}">${k}</i>`).join('')}</div>`).join('') + '<div><i class="w">?123</i><i>,</i><i class="space"></i><i>.</i><i class="next">→</i></div>';
const status = '<div class="st"><b>9:41</b><span><svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 12 0 3.5a12 12 0 0 1 16 0z"/></svg><svg width="12" height="12" viewBox="0 0 12 12"><path d="M12 0v12H0z"/></svg><i class="bat"></i></span></div>';
const address = '<div class="bar"><svg width="20" height="20" viewBox="0 0 20 20"><path d="M3 9 10 3l7 6v8h-5v-5H8v5H3z" fill="none" stroke="#3c4043" stroke-width="1.6"/></svg><div class="url"><svg width="12" height="14" viewBox="0 0 12 14"><path d="M3 6V4a3 3 0 0 1 6 0v2h1.5v7h-9V6zm1.4 0h3.2V4a1.6 1.6 0 0 0-3.2 0z"/></svg>yes2026.example</div><span class="tabs">1</span><span class="dots">⋮</span></div>';
const frame = ([n, title, text, kb]) => `<figure><div class="ph">${status}${address}<img src="${img(n)}" style="height:${kb ? H - KEYBOARD : H}px">${kb ? `<div class="kb">${keys}</div>` : ''}<div class="nav"><u></u></div></div><figcaption><b>${title}</b>${text}</figcaption></figure>`;
const sheets = {
  'encoder-android-1': [['1-sign-in', '1. Sign in', 'With the username and PIN the Admin made.'], ['2-typing', '2. Type the name', 'From the paper form.', true], ['3-filled', '3. Tap Purok and Group', 'Then tap Add.'], ['4-added', '4. Added', 'The form is empty and ready for the next one.']],
  'encoder-android-2': [['5-duplicate', 'Typed twice', 'It says who added the name and when to use a middle initial.'], ['6-not-sent', 'No internet', 'Keep typing. The names wait on the phone and are sent by themselves.'], ['7-refused', 'A name that was not saved', 'Someone else added it first. Fix it or dismiss it.'], ['8-closed', 'List closed', 'Once the Admin closes the list, the form is gone.']] };
for (const [file, list] of Object.entries(sheets)) {
  const s = await b.newPage({ viewport: { width: 1840, height: 1070 }, deviceScaleFactor: 2 });
  await s.setContent(`<style>@font-face{font-family:S;src:url(data:font/woff2;base64,${font});font-weight:1 1000}body{margin:0;background:#dfe3e8;font:20px/1.35 S;color:#14171b}main{display:grid;grid-template-columns:repeat(4,406px);justify-content:center;gap:0 40px;padding-top:40px}figure{margin:0}
.ph{box-sizing:border-box;width:406px;height:860px;border:8px solid #14171b;border-radius:40px;background:#fff;overflow:hidden;display:flex;flex-direction:column}.ph img{display:block;width:${W}px;flex:none}
.st{flex:none;height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 18px;font:500 14px system-ui}.st span{display:flex;gap:6px;align-items:center}.bat{width:8px;height:13px;border-radius:2px;background:#14171b}
.bar{flex:none;height:56px;display:flex;align-items:center;gap:14px;padding:0 14px;border-bottom:1px solid #e0e3e7;box-sizing:border-box}.url{flex:1;height:38px;border-radius:19px;background:#eef0f3;display:flex;align-items:center;gap:10px;padding:0 16px;font:15px system-ui}.tabs{width:18px;height:18px;border:1.8px solid #3c4043;border-radius:4px;font:600 11px/18px system-ui;text-align:center}.dots{font:700 20px system-ui}
.kb{flex:none;height:${KEYBOARD - 24}px;background:#eceff3;padding:10px 3px 0;box-sizing:border-box}.kb div{display:flex;justify-content:center;gap:5px;margin-bottom:12px}.kb i{font:normal 21px/50px system-ui;width:33px;text-align:center;background:#fff;border-radius:6px;box-shadow:0 1px 0 #b4b9c0}.kb i.w{width:48px;background:#d3d8df;font-size:15px}.kb i.space{width:180px}.kb i.next{width:62px;background:#1f5a89;color:#fff;border-radius:25px}
.nav{flex:none;height:24px;margin-top:auto;display:grid;place-items:center}.nav u{width:108px;height:4px;border-radius:2px;background:#14171b}
figcaption{padding:18px 8px 0;color:#454c55}figcaption b{display:block;font-size:24px;color:#14171b}</style><main>${list.map(frame).join('')}</main>`);
  await s.evaluate(() => document.fonts.ready); await s.waitForTimeout(300); await s.screenshot({ path: `${dir}${file}.png` }); await s.close();
}
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'two sheets made, no page errors'); await b.close(); process.exit(errs.length ? 1 : 0);
