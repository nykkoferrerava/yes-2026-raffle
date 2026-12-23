// The Encoder's pages on an iPhone, in Safari's engine (WebKit): sizes at every iPhone width, then the real work.
// Usage: PLAYWRIGHT_FROM=<folder with a Playwright that has this Mac's WebKit>/ node iphone.mjs   Pictures: out/iphone/
// WebKit on a Mac is not Safari on an iPhone: it drew the old zoom-and-trigonometry sizes correctly while a real iPhone drew them
// 1.5 times too big. So that mechanism is refused by name, and IPHONE_FAULT=1.5 draws the client's picture to prove the measuring catches it.
import { ok, done, out } from './lib.mjs';
import { createRequire } from 'module'; import fs from 'fs'; import os from 'os'; import path from 'path';
import { start, OWNER } from '../../server/local.mjs'; import { build } from '../../server/build.mjs'; import { handle } from '../../server/core.mjs';
const { webkit, devices } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const dir = out + 'iphone/'; fs.mkdirSync(dir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-iphone-')); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const site = await start({ dir: await build({ url: 'http://localhost', out: tmp }) });

// [width, what is left of the screen's height once Safari's bars have taken about 190]
const PHONES = [[320, 378], [375, 477], [390, 654], [393, 662], [402, 684], [430, 742], [440, 766]];
// The approved picture, 390 wide: [width, height] of each box, and lettering sizes. Every other width is this times width/390.
const BOX = {
  door: { '#u': [342, 46], '#p': [262, 46], '.pin .btn': [72, 46], '.door .btn.main': [342, 52] },
  names: { '#nm': [358, 58], '.pick.p button': [46, 46], '.pick.g button': [85.5, 46], '.entry .btn.main': [358, 58], '.top .btn': [87, 44] },
};
const TYPE = { door: { '.door h1': 44, '.door label': 17 }, names: { '.top strong': 21, '.entry label': 17 } };

const faults = fs.readFileSync(path.join(tmp, 'css/site.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').match(/atan2\(|(?<![\w-])zoom\s*:/g);
ok(!faults, `site.css sizes with no zoom and no trigonometry (found ${[...new Set(faults)].join(' ')})`);

// The team, put in the way the server takes it.
const say = (p, body, token) => handle({ path: p, method: 'POST', body: JSON.stringify(body), token, ip: '1' }, site.db, { ownerCode: OWNER });
const PIN = '482913', PEOPLE = [['rafael', 'Rafael Moreno'], ['maria', 'Maria Concepcion Villanueva-Delos Santos']];
const boss = (await say('owner', { code: OWNER, name: 'Ann Reyes', user: 'boss', pin: PIN })).body;
for (const [user, name] of PEOPLE) await say('team', { act: 'add', user, name, role: 'Encoder', pin: PIN }, boss.token);

const b = await webkit.launch(), errs = [];
let shooting = false; // to take a picture WebKit's driver adds a stylesheet of its own, which the site's security rule refuses and reports
const shot = async (p, name) => { shooting = true; await p.screenshot({ path: `${dir}${name}.png`, scale: 'css', caret: 'initial' }); await p.waitForTimeout(30); shooting = false; };
async function phone() {
  const c = await b.newContext({ ...devices['iPhone 15'], viewport: { width: 393, height: 662 }, serviceWorkers: 'block', bypassCSP: !!process.env.IPHONE_FAULT });
  await c.addInitScript(() => { for (const k of ['AudioContext', 'webkitAudioContext', 'speechSynthesis']) Object.defineProperty(window, k, { value: undefined }); }); // this Mac would make noise
  if (process.env.IPHONE_FAULT) await c.addInitScript(z => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = `:root:root{--z:${z}!important;zoom:${z}!important}`; document.head.append(s); }), process.env.IPHONE_FAULT);
  const p = await c.newPage(); p.setDefaultTimeout(6000);
  p.on('pageerror', e => errs.push('PAGE ' + e.message));
  p.on('console', m => m.type() === 'error' && !(shooting && /Refused to apply a stylesheet/.test(m.text())) && !/Failed to load resource|access control checks|offline|401|403|404|409/i.test(m.text()) && errs.push('CONSOLE ' + m.text().slice(0, 200)));
  return { c, p };
}

// One line per kind of fault, with every width it happens at.
const found = new Map(), note = (text, w) => found.set(text, (found.get(text) || new Set()).add(w));
let checks = 0; const seenAt = [];
async function measure(p, where, w, kind) {
  await p.evaluate(() => document.fonts.ready);
  const m = await p.evaluate(([boxes, type]) => {
    const W = document.documentElement.clientWidth, zoom = +getComputedStyle(document.documentElement).zoom || 1, bad = [], sizes = {};
    const shown = e => e.getBoundingClientRect().width > 0 && e.checkVisibility({ checkVisibilityCSS: true }) && !e.closest('[inert]');
    const inked = e => { const out = [], walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n; (n = walk.nextNode());) { if (!n.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); out.push(...[...r.getClientRects()].filter(x => x.width > 0)); } return out; };
    const dialog = document.querySelector('dialog[open]'), scope = dialog || document;
    for (const sel of boxes) { const e = [...scope.querySelectorAll(sel)].find(shown); if (e) { const r = e.getBoundingClientRect(); sizes[sel] = [r.width, r.height]; } }
    for (const sel of type) { const e = [...scope.querySelectorAll(sel)].find(shown); if (e) sizes['type ' + sel] = parseFloat(getComputedStyle(e).fontSize) * zoom; }
    if (document.documentElement.scrollWidth > W) bad.push(`sideways scroll of ${document.documentElement.scrollWidth - W}px`);
    for (const e of scope.querySelectorAll('button,a,input,select')) {
      if (!shown(e)) continue;
      const r = e.getBoundingClientRect(), what = (e.getAttribute('aria-label') || e.textContent || e.id || e.type).slice(0, 24).replace(/Maria.*|Juan.*|Pedro.*/, 'a name');
      if (r.height < 43.5 || r.width < (e.closest('.pick.p') ? 34 : 43.5)) bad.push(`under 44: ${what} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
      if (r.right > W + .5 || r.left < -.5) bad.push('off the side: ' + what);
      if (e.matches('input,select') && parseFloat(getComputedStyle(e).fontSize) * zoom < 15.95) bad.push(`Safari would zoom in: ${what} has ${(parseFloat(getComputedStyle(e).fontSize) * zoom).toFixed(1)}px text`);
      if (e.matches('button') && parseFloat(getComputedStyle(e).borderLeftWidth) > 0) for (const t of inked(e)) {
        const room = Math.min(t.left - r.left, r.right - t.right);
        if (room < 4 || t.top < r.top - 1 || t.bottom > r.bottom + 1) bad.push(`text of ${what} has ${room.toFixed(1)}px at the side`);
      }
    }
    const top = document.querySelector('.top');
    if (top && !dialog) {
      const bits = [...top.querySelectorAll('strong,.who span,nav a,button')].filter(shown).map(e => ({ n: e.matches('button') ? 'Sign out' : e.matches('strong') ? 'YES 2026' : e.matches('span') ? 'the name' : e.textContent, r: e.matches('button') ? [e.getBoundingClientRect()] : inked(e) }));
      for (const [i, x] of bits.entries()) {
        if (x.r.some(r => r.left < -.5 || r.right > W + .5)) bad.push(`top bar: ${x.n} is off the side`);
        for (const y of bits.slice(i + 1)) if (x.r.some(r => y.r.some(s => Math.min(r.right, s.right) - Math.max(r.left, s.left) > .5 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > .5))) bad.push(`top bar: ${x.n} runs over ${y.n}`);
      }
      if (bits.find(x => x.n === 'YES 2026')?.r.length !== 1) bad.push('top bar: YES 2026 is broken over two lines');
    }
    const pick = [...document.querySelectorAll('.pick.p button')].filter(shown);
    if (pick.length) { const row = pick.filter(x => Math.abs(x.getBoundingClientRect().top - pick[0].getBoundingClientRect().top) < 1).length; if (row !== 7) bad.push(`${row} Puroks in a row`); }
    return { bad, sizes, zoom, down: document.documentElement.scrollHeight - innerHeight };
  }, [Object.keys(BOX[kind] || {}), Object.keys(TYPE[kind] || {})]);
  checks++; for (const x of new Set(m.bad)) note(`${where}: ${x}`, w);
  const s = w / 390;
  for (const [sel, [bw, bh]] of Object.entries(BOX[kind] || {})) {
    const got = m.sizes[sel]; if (!got) { note(`${where}: ${sel} is not there`, w); continue; }
    // nothing tappable goes under 44, so there the picture stops shrinking; a row's widths follow the screen less its margins
    [['wide', bw * s, got[0]], ['high', Math.max(44, bh * s), got[1]]].forEach(([side, want, is]) => { if (Math.abs(is - want) > Math.max(want * .03, .6)) note(`${where}: ${sel} is ${(is / want * 100 - 100 > 0 ? 'too big' : 'too small')} ${side}, e.g. ${is.toFixed(1)} for ${want.toFixed(1)} at ${w}`, w); });
  }
  for (const [sel, size] of Object.entries(TYPE[kind] || {})) { const is = m.sizes['type ' + sel], want = size * s; if (is && Math.abs(is - want) > want * .03) note(`${where}: lettering of ${sel} is ${is.toFixed(1)} for ${want.toFixed(1)} at ${w}`, w); }
  return m;
}
const everyWidth = async (p, where, kind, ready, prepare) => {
  for (const [w, h] of PHONES) {
    await p.setViewportSize({ width: w, height: h }); await p.reload(); await p.waitForSelector(ready); await prepare?.(); await p.waitForTimeout(60);
    const m = await measure(p, where, w, kind); if (where === 'names, Rafael') seenAt.push(`${w}: name ${m.sizes['#nm']?.[1].toFixed(1)}, Purok ${m.sizes['.pick.p button']?.map(x => x.toFixed(1)).join('x')}, Group ${m.sizes['.pick.g button']?.[1].toFixed(1)}, Add ${m.sizes['.entry .btn.main']?.[1].toFixed(1)}, zoom ${(+m.zoom).toFixed(2)}`);
    if (kind === 'door') { if (h >= 650 && m.down > 1) note(`sign in: scrolls ${m.down}px although it all fits`, w); await p.locator('.door .btn.main').scrollIntoViewIfNeeded(); }
  }
  await p.setViewportSize({ width: 393, height: 662 }); await p.reload(); await p.waitForSelector(ready);
};

const { c, p } = await phone();
let step = '';
const tap = sel => p.locator(sel).first().tap(), count = n => p.waitForFunction(n => document.querySelectorAll('.p-names tbody tr').length === n, n);
const fillForm = async (name, purok, group) => { await p.fill('#nm', name); await p.locator('.pick.p button', { hasText: new RegExp(`^${purok}$`) }).tap(); await p.locator('.pick.g button', { hasText: group }).tap(); };
const add = async (...x) => { await fillForm(...x); await tap('.entry .btn.main'); };
const signIn = async (p, user) => { await p.fill('#u', user); await p.fill('#p', PIN); await p.locator('.door .btn.main').tap(); await p.waitForSelector('#nm'); };
const stored = () => Object.entries(site.db.look().recs).filter(([k, x]) => k.startsWith('people/') && x.v).map(([, x]) => x.v.name);
const rest = () => p.evaluate(() => { document.activeElement?.blur(); getSelection().removeAllRanges(); scrollTo(0, 0); });
// The pictures to look at: 390 to lay beside the approved ones, and two real iPhone sizes.
const pictures = async (name, open) => {
  for (const [w, h] of [[390, 763], [393, 662], [440, 766]]) { await p.setViewportSize({ width: w, height: h }); await rest(); await p.waitForTimeout(80); await shot(p, `${name}-${w}`); }
  await p.setViewportSize({ width: 393, height: 662 });
};

try {
  step = 'sign in page';
  await p.goto(site.url); await p.waitForSelector('#u'); await everyWidth(p, 'sign in', 'door', '#u'); await pictures('signin');
  step = 'sign in';
  await signIn(p, 'rafael'); ok(true, 'signed in by touch');
  step = 'names, empty';
  await everyWidth(p, 'names, Rafael', 'names', '#nm'); await pictures('empty');

  step = 'add names';
  await add('Juan Santos', 'P1', 'BUK'); await count(1); ok(/Added Juan Santos, P1, BUK/.test(await p.locator('.status').innerText()), 'a name is added and said');
  await add('Maria Reyes', 'P10', 'KAD'); await count(2); await p.waitForFunction(() => !document.querySelector('td.waiting'));
  step = 'form filled';
  await rest(); await fillForm('Rowena Castillo', 'P9', 'KAD'); await pictures('filled'); await measure(p, 'form filled', 393, 'names');
  step = 'duplicate';
  await p.fill('#nm', 'juan  santos'); await tap('.entry .btn.main'); ok(/Already on the list: Juan Santos, P1, BUK/.test(await p.locator('#nm-err').innerText()), 'a name already on the list is refused, with the reason');
  ok(await p.locator('.p-names tbody tr').count() === 2, 'and not added twice'); await pictures('refused');
  await everyWidth(p, 'refused name', 'names', '#nm', async () => { await p.fill('#nm', 'Juan Santos'); await rest(); });

  step = 'fix';
  const openFix = async () => { await p.locator('.list .btn[aria-label="Fix Maria Reyes"]').tap(); await p.waitForSelector('dialog[open]'); await p.evaluate(() => { document.activeElement.blur(); getSelection().removeAllRanges(); }); };
  await everyWidth(p, 'Fix window', null, '#nm', openFix);
  for (const [w, h] of [[390, 763], [393, 662], [440, 766]]) { await p.setViewportSize({ width: w, height: h }); await openFix(); await shot(p, `fix-${w}`); await p.reload(); await p.waitForSelector('#nm'); }
  await p.setViewportSize({ width: 393, height: 662 }); await openFix(); await p.fill('#fx-n', 'Maria L. Reyes'); await tap('dialog >> text=Save');
  await p.waitForSelector('td:has-text("Maria L. Reyes")'); ok(!await p.locator('dialog[open]').count(), 'Fix saves and closes');

  step = 'find';
  await p.fill('input[type=search]', 'juan'); await count(1); ok((await p.locator('.p-names tbody').innerText()).includes('Juan Santos'), 'a name is found');
  await p.fill('input[type=search]', 'zzz'); await count(0); ok((await p.locator('.more-names').innerText()).includes('No name matches'), 'and says when none matches'); await p.fill('input[type=search]', ''); await count(2);

  step = 'no internet';
  await p.waitForFunction(() => !document.querySelector('.netbar').textContent);
  await c.setOffline(true); await add('Pedro Cruz', 'P3', 'BIN'); await count(3); await p.waitForSelector('.netbar p');
  ok(/Not sent yet/.test(await p.locator('.status').innerText()) && await p.locator('td.waiting').count() === 1, 'no internet: said beside the name');
  ok(/No internet\. 1 name waiting on this phone\./.test(await p.locator('.netbar').innerText()), 'and at the bottom'); await measure(p, 'no internet', 393, 'names'); await shot(p, 'offline-393');
  await c.setOffline(false); await p.waitForFunction(() => !document.querySelector('td.waiting') && !document.querySelector('.netbar').textContent, null, { timeout: 12000 });
  ok(stored().includes('Pedro Cruz') && stored().length === 3, 'back online it is sent: ' + stored().join(', '));

  step = 'sign out';
  await rest(); await tap('text=Sign out'); await p.waitForSelector('#u'); ok(true, 'signed out');

  step = 'the 40-letter name';
  await signIn(p, 'maria'); await everyWidth(p, 'names, 40 letters', 'names', '#nm'); await pictures('long-name');
  await p.locator('.top .btn').tap(); await p.waitForSelector('#u');
} catch (e) { ok(false, `${step}: ${e.message.split('\n').slice(0, 3).join(' ')}`); await shot(p, 'stopped').catch(() => {}); }

for (const [text, ws] of found) console.log('  FAIL', text, `[at ${[...ws].join(' ')}]`);
ok(!found.size, `${found.size} kinds of size or layout fault in ${checks} screens measured`);
console.log('  ' + seenAt.join('\n  '));
await b.close(); site.close(); done('iphone', { errs, missing: [] }); process.exit();
