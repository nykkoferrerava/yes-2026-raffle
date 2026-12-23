// The Encoder's pages on the Android phones people carry, in Chrome's engine. Database in memory, nothing leaves this computer.
// Usage: node tests/browser/encoder-phones.mjs   Pictures: out/encoder-phones/
// Not lib.mjs: it stops any check after 70 seconds, and this one walks ten phones.
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { start, OWNER } from '../../server/local.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out/encoder-phones/'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
setTimeout(() => { console.log('STOPPED after 9 minutes'); process.exit(1); }, 540000).unref();

// name, width, height of the screen. Page heights: a browser's bars take 130, an in-app browser (Messenger, Facebook) 190.
const PHONES = [['320', 320, 568], ['360-small', 360, 640], ['360-tall', 360, 800], ['384', 384, 854], ['393', 393, 873], ['412', 412, 915], ['432', 432, 960], ['fold-closed', 344, 882], ['fold-open', 673, 841], ['sideways', 800, 360]];
const heights = (w, h) => (w > h ? { browser: h - 80, inapp: h - 110, keys: 130 } : { browser: h - 130, inapp: h - 190, keys: Math.max(h - 130 - 300, 130) });
const PICS = { '360-small': '360', '412': '412', 'fold-open': '673', sideways: 'sideways' };
const ENCODERS = [['rafael', 'Rafael Moreno'], ['maria', 'Maria Concepcion Dela Cruz-Villanueva'], ['forty', 'Bartholomewmaximiliankristofferjohnsonsy']];
const PIN = '482913';

const fails = new Map(); let checks = 0;
const ok = (v, what, where) => { checks++; if (!v) { if (!fails.has(what)) fails.set(what, new Set()); fails.get(what).add(where); } };
const errs = [];
const site = await start(), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });

// A browser of its own. viewport: null, so the only screen emulation is ours: a keyboard changes the page, never the screen.
async function open(w, h, sw = w, sh = h + 130, { touch = true } = {}) {
  const c = await b.newContext({ viewport: null, hasTouch: touch, serviceWorkers: 'block', userAgent: touch ? 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' : undefined });
  const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push('PAGE ' + e.message));
  p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && errs.push('CONSOLE ' + m.text().slice(0, 200)));
  const cdp = await c.newCDPSession(p);
  p.size = async (w, h, sw = w, sh = h, dsf = 1) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, screenWidth: sw, screenHeight: sh, deviceScaleFactor: dsf, mobile: touch, screenOrientation: sw > sh ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
    await p.waitForTimeout(120);
  };
  await p.size(w, h, sw, sh); p.cdp = cdp; return p;
}
const settle = p => p.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
const top = p => p.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); document.querySelector('.toast')?.remove(); });
// Straight from Chrome: Playwright's own screenshot would put the screen emulation back to nothing.
const shot = async (p, n) => fs.writeFileSync(dir + n + '.png', Buffer.from((await p.cdp.send('Page.captureScreenshot')).data, 'base64'));

// What a person would see wrong. Runs in the page. `room` is the least space left of and right of a label inside its button.
const look = (p, room = 3) => p.evaluate(room => {
  const bad = [], W = document.documentElement.clientWidth, z = +getComputedStyle(document.documentElement).zoom || 1;
  const dlg = document.querySelector('dialog[open]'), scope = dlg || document;
  const seen = e => e.checkVisibility() && !e.closest('[inert]') && e.getBoundingClientRect().width > 1;
  const textRects = e => { const out = [], it = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n; (n = it.nextNode());) { if (!n.data.trim() || !n.parentElement.checkVisibility() || n.parentElement.closest('select')) continue; const r = document.createRange(); r.selectNodeContents(n); out.push(...[...r.getClientRects()].filter(x => x.width > 1)); } return out; };
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
  const name = e => (e.getAttribute('aria-label') || e.textContent || e.id || e.type).trim().slice(0, 22);
  const px = n => Math.round(n * 10) / 10;
  if (document.documentElement.scrollWidth > W + 1) bad.push(`sideways scroll of ${document.documentElement.scrollWidth - W}px`);
  // the top bar: YES 2026, who is signed in, Sign out
  const bar = scope === document && document.querySelector('.top');
  if (bar) {
    const span = bar.querySelector('.who span'), cut = span.scrollHeight > span.clientHeight + 1 && getComputedStyle(span).overflowY !== 'visible';
    if (cut) bad.push(`top bar: the name ends in "…" (needs ${Math.round(span.scrollHeight / parseFloat(getComputedStyle(span).lineHeight))} lines, 2 are shown)`);
    const parts = [['YES 2026', textRects(bar.querySelector('strong'))], ['the name', cut ? [span.getBoundingClientRect()] : textRects(span)], ['Sign out', [bar.querySelector('.who .btn').getBoundingClientRect()]]], box = bar.getBoundingClientRect();
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (parts[i][1].some(a => parts[j][1].some(b => hit(a, b)))) bad.push(`top bar: ${parts[i][0]} runs over ${parts[j][0]}`);
    for (const [what, rs] of parts) if (rs.some(r => r.left < -1 || r.right > W + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)) bad.push(`top bar: ${what} is cut or outside the bar`);
    for (const e of [bar.querySelector('strong'), ...(cut ? [] : [span, bar.querySelector('.who')])]) if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflowX !== 'visible') bad.push(`top bar: ${name(e)} is cut at the side`);
    const s = bar.querySelector('.who .btn'), r = s.getBoundingClientRect();
    if (scrollY === 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== s) bad.push('Sign out cannot be tapped');
  }
  const targets = [...scope.querySelectorAll('button,a,input,select')].filter(seen);
  for (const e of targets) {
    const r = e.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 37.5) bad.push(`too small to tap: ${name(e)} ${px(r.width)}x${px(r.height)}`);
    if (r.right > W + 1 || r.left < -1) bad.push(`off the side: ${name(e)}`);
    if (e.matches('input,select') && parseFloat(getComputedStyle(e).fontSize) * z < 15.95) bad.push(`text under 16px (would zoom): ${name(e)} ${px(parseFloat(getComputedStyle(e).fontSize) * z)}`);
    if (e.matches('button:not(.quiet),a.btn')) /* .quiet is an underlined link: it has no box to touch */ for (const t of textRects(e)) {
      const side = Math.min(t.left - r.left, r.right - t.right);
      if (side < room) bad.push(`label has ${px(side)}px at its side: ${name(e)}`);
      if (t.top < r.top - 3 || t.bottom > r.bottom + 3) bad.push(`label sticks out above or below: ${name(e)}`);
    }
    if (e.matches('select,input[placeholder]:not([placeholder=""])')) { // the words in a box, against the room in the box
      const s = getComputedStyle(e), g = document.createElement('canvas').getContext('2d'); g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const words = e.tagName === 'SELECT' ? e.selectedOptions[0]?.text || '' : e.value ? '' : e.placeholder, free = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (e.tagName === 'SELECT' ? 16 : 0);
      if (g.measureText(words).width > free + 1) bad.push(`words cut in the box: "${words}"`);
    }
  }
  const rs = targets.map(e => [e, e.getBoundingClientRect()]);
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (hit(rs[i][1], rs[j][1]) && !rs[i][0].closest('.netbar,.top') === !rs[j][0].closest('.netbar,.top')) bad.push(`two controls overlap: ${name(rs[i][0])} and ${name(rs[j][0])}`);
  // any two pieces of writing on top of each other
  const words = [...scope.querySelectorAll('h1,h2,p,label,.lab,td,th,.count b,.count span,li')].filter(e => seen(e) && !e.closest('.netbar,.toast,.head h1')).flatMap(e => textRects(e).map(r => [e, r]));
  for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) { const [a, ra] = words[i], [c, rc] = words[j]; if (a !== c && !a.contains(c) && !c.contains(a) && hit(ra, rc)) bad.push(`writing overlaps: "${name(a)}" and "${name(c)}"`); }
  for (const [e, r] of words) if (r.right > W + 1 || r.left < -1) bad.push(`writing off the side: "${name(e)}"`);
  return [...new Set(bad)];
}, room);
const check = async (p, what, where, room) => { await settle(p); for (const m of await look(p, room)) ok(false, `${what}: ${m}`, where); checks++; };

// the whole of it between the top and the bottom of what is left, not under the line at the bottom or a stuck header, and nothing on top of it
const inView = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(), bar = document.querySelector('.netbar.note')?.getBoundingClientRect(); if (!(r.height > 0 && r.top >= -1 && r.bottom <= (bar && !e.closest('.netbar,dialog') ? bar.top : innerHeight) + 1)) return false; const at = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2); return e === at || e.contains(at); }, sel);
const sizes = p => p.evaluate(() => {
  const r = s => document.querySelector(s).getBoundingClientRect(), f = s => parseFloat(getComputedStyle(document.querySelector(s)).fontSize) * (+getComputedStyle(document.documentElement).zoom || 1), z = +getComputedStyle(document.documentElement).zoom || 1;
  const picks = [...document.querySelectorAll('.pick.p button')];
  return { nameH: r('#nm').height, nameW: r('#nm').width, purokH: picks[0].getBoundingClientRect().height, purokW: picks[0].getBoundingClientRect().width, groupH: r('.pick.g button').height, groupW: r('.pick.g button').width, addH: r('.entry .btn.main').height, addY: r('.entry .btn.main').top + scrollY, barH: r('.top').height, signW: r('.top .who .btn').width, nameFont: f('#nm'), brandFont: f('.top strong'), purokFont: f('.pick.p button'), row: picks.filter(x => Math.abs(x.getBoundingClientRect().top - picks[0].getBoundingClientRect().top) < 1).length, z };
});

async function signIn(p, user) { await p.goto(site.url); await p.locator('#u').fill(user); await p.locator('#p').fill(PIN); await p.locator('.door .btn.main').tap(); await p.waitForSelector('#nm'); }
const add = async (p, name, purok, group) => {
  await p.locator('#nm').tap(); await p.keyboard.type(name); await p.keyboard.press('Enter');
  await p.locator('.pick.p button', { hasText: new RegExp(`^${purok}$`) }).tap(); await p.locator('.pick.g button', { hasText: group }).tap(); await p.locator('.entry .btn.main').tap();
};
const st = (p, code, arg) => p.evaluate(async ([code, arg]) => new Function('st', 'arg', 'return ' + code)(await import('/js/store.js'), arg), [code, arg]);

let step = 'set up';
try {
  const lap = await open(1366, 768, 1366, 768, { touch: false });
  await lap.goto(site.url + '#owner-' + OWNER); await lap.fill('#st-n', 'Ann Reyes'); await lap.fill('#st-u', 'ann'); await lap.fill('#st-p', PIN); await lap.press('#st-p', 'Enter'); await lap.waitForSelector('#nm');
  for (const [u, n] of ENCODERS) ok(await st(lap, "st.addMember({ name: arg[1], user: arg[0], role: 'Encoder', pin: '482913' })", [u, n]) === '', `could not add encoder ${n}`, 'set up');

  /* ---- every phone, three encoders ---- */
  const phones = [], sample = ['Marites Dimaano', 'Rodel Magsino', 'Maria Concepcion Villanueva-Delos Santos'];
  for (const [i, [user]] of ENCODERS.entries()) {
    const p = await open(390, 714, 390, 844); await signIn(p, user); phones.push(p);
    if (!i) { for (const [k, n] of sample.entries()) { await add(p, n, ['P1', 'P12', 'P10'][k], ['BUK', 'PNK', 'KAD'][k]); } await p.waitForFunction(() => document.querySelectorAll('.p-names tbody tr').length === 3 && !document.querySelector('td.waiting')); }
  }
  step = 'sizes at 390';
  await phones[0].reload(); await phones[0].waitForSelector('#nm'); await settle(phones[0]); const base = await sizes(phones[0]); await top(phones[0]); await shot(phones[0], 'approved-size-390');
  console.log('at 390:', JSON.stringify(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, +v.toFixed(1)]))));
  for (const [k, v] of [['nameH', 58], ['purokH', 46], ['groupH', 46], ['addH', 58]]) ok(Math.abs(base[k] - v) < 1.5, `${k} at 390 is ${base[k].toFixed(1)}, approved ${v}`, '390');

  const table = [];
  for (const [id, w, h] of PHONES) {
    step = id; const H = heights(w, h), side = w > h, s = Math.min(w / 390, 1.25);
    for (const [i, p] of phones.entries()) {
      const who = ['short name', 'long name', '40 letters'][i];
      await p.size(w, H.browser, w, h); await p.reload(); await p.waitForSelector('#nm'); await top(p); await settle(p);
      await check(p, `Names, ${who}`, id);
      if (PICS[id]) await shot(p, `${PICS[id]}-names-${ENCODERS[i][0]}`);
      if (i) continue;
      const m = await sizes(p); table.push({ phone: id, page: `${w}x${H.browser}`, name: m.nameH, purok: `${m.purokW.toFixed(1)}x${m.purokH.toFixed(1)}`, group: m.groupH, add: m.addH, font: m.nameFont, row: m.row });
      if (!side) {
        ok(m.row === 7, `${m.row} Puroks in the first row, not 7`, id);
        for (const [k, v, floor] of [['nameH', 58, 0], ['purokH', 46, 44], ['groupH', 46, 44], ['addH', 58, 44]]) { const want = Math.max(floor, v * s); ok(Math.abs(m[k] - want) <= 1.5, `${k} is ${m[k].toFixed(1)}, should be ${want.toFixed(1)}`, id); }
        // the rest of the picture against the 390 one; widths only while the page is not wider than the limit
        for (const k of ['barH', 'brandFont', 'nameFont', 'purokFont', ...(w <= 487 ? ['purokW', 'groupW', 'nameW', 'signW', ...(46 * s >= 44 ? ['addY'] : [])] : [])]) { const want = k === 'nameFont' ? Math.max(16, base[k] * s) : ['barH', 'signW'].includes(k) ? Math.max(44, base[k] * s) : base[k] * s; ok(Math.abs(m[k] - want) <= Math.max(2.5, want * .03), `not the 390 picture scaled: ${k} is ${m[k].toFixed(1)}, scaled would be ${want.toFixed(1)}`, id); }
      }
      await p.evaluate(() => scrollTo(0, 1e6)); await check(p, 'Names, scrolled to the end', id);
      // an in-app browser takes more: same sizes, everything still sound
      await top(p); await p.size(w, H.inapp, w, h); await check(p, 'in-app browser', id); const n = await sizes(p);
      ok(['nameH', 'purokH', 'groupH', 'addH', 'nameFont'].every(k => Math.abs(n[k] - m[k]) < 1), 'sizes change when the browser bars are taller', id);
      // the keyboard open: tap the box, type, then the page gets 300 shorter
      await p.size(w, H.browser, w, h); await top(p); await p.locator('#nm').tap(); await p.keyboard.type('Maria Concepcion Villanueva');
      await p.size(w, H.keys, w, h); await p.waitForTimeout(350); await settle(p);
      ok(await inView(p, '#nm'), 'keyboard open: the name box is not fully visible', id);
      if (PICS[id]) await shot(p, `${PICS[id]}-keyboard`);
      const k = await sizes(p); ok(['nameH', 'purokH', 'addH', 'nameFont'].every(x => Math.abs(k[x] - m[x]) < 1), `sizes change when the keyboard opens (name box ${m.nameH.toFixed(1)} to ${k.nameH.toFixed(1)}, Purok ${m.purokH.toFixed(1)} to ${k.purokH.toFixed(1)})`, id);
      await check(p, 'keyboard open', id);
      await p.locator('.entry .btn.main').scrollIntoViewIfNeeded(); ok(await inView(p, '.entry .btn.main'), 'keyboard open: Add cannot be reached', id);
      await p.locator('#nm').fill(''); await p.locator('#nm').fill('rodel magsino'); await p.evaluate(() => { const n = document.querySelector('#nm'); n.blur(); n.focus(); n.parentElement.scrollIntoView({ block: 'nearest' }); }); await p.waitForTimeout(100);
      ok(await inView(p, '#nm') && await inView(p, '#nm-err') || H.keys < 190, 'keyboard open: box and "Already on the list" do not fit on the screen together', id);
      await p.locator('#nm').fill(''); await top(p);
    }
  }
  console.table(table);

  /* ---- the phone's larger text ---- */
  step = 'text 130 percent';
  const big = () => { const all = [...document.querySelectorAll('body, body *')].map(e => [e, parseFloat(getComputedStyle(e).fontSize)]); for (const [e, f] of all) e.style.fontSize = f * 1.3 + 'px'; };
  for (const [id, w, h] of [['320', 320, 568], ['360-small', 360, 640], ['fold-closed', 344, 882], ['412', 412, 915]]) for (const [i, p] of phones.entries()) {
    await p.size(w, h - 130, w, h); await p.reload(); await p.waitForSelector('#nm'); await top(p); await settle(p);
    await p.evaluate(big); await check(p, `every letter 1.3 times, ${['short name', 'long name', '40 letters'][i]}`, id, 1);
    if (!i && PICS[id]) await shot(p, `${PICS[id]}-text130`); if (i === 1 && id === '360-small') await shot(p, '360-text130-long-name');
  }
  // Chrome's own page zoom at 130 percent: the page is told it is narrower. And Chrome's default font size raised from 16 to 21.
  const one = phones[0];
  for (const [id, w, h] of [['320', 320, 568], ['360-small', 360, 640], ['412', 412, 915]]) {
    await one.size(Math.round(w / 1.3), Math.round((h - 130) / 1.3), Math.round(w / 1.3), Math.round(h / 1.3), 1.3); await one.reload(); await one.waitForSelector('#nm'); await top(one); await check(one, 'page zoom 130 percent', id); if (id === '360-small') await shot(one, '360-zoom130');
    await one.size(w, h - 130, w, h); const was = await sizes(one); await one.cdp.send('Page.enable'); await one.cdp.send('Page.setFontSizes', { fontSizes: { standard: 21 } }); await one.reload(); await one.waitForSelector('#nm'); await top(one); await check(one, 'default font 21px', id);
    console.log(`default font 16 to 21 at ${id}: name text ${was.nameFont.toFixed(1)} to ${(await sizes(one)).nameFont.toFixed(1)}`); await one.cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
  }
  for (const p of phones) await p.context().close();

  /* ---- the whole job by touch, on a small phone ---- */
  step = 'sign in';
  const W = 360, FULL = 640, H = FULL - 130, p = await open(W, H, W, FULL);
  await p.goto(site.url); await p.waitForSelector('#u'); await check(p, 'Sign in', '360-small'); await shot(p, '360-signin');
  for (const [id, w, h] of [['320', 320, 568], ['fold-closed', 344, 882], ['412', 412, 915], ['fold-open', 673, 841], ['sideways', 800, 360]]) { await p.size(w, heights(w, h).browser, w, h); await check(p, 'Sign in', id); if (PICS[id]) await shot(p, `${PICS[id]}-signin`); }
  await p.size(W, H, W, FULL);
  await p.locator('#u').tap(); await p.keyboard.type('maria'); await p.keyboard.press('Enter'); ok(await p.evaluate(() => document.activeElement.id) === 'p', 'Next does not go to the PIN', '360');
  await p.size(W, H - 300, W, FULL); await p.keyboard.type('111111'); await p.keyboard.press('Enter'); await p.waitForSelector('.door .err:has-text("do not match")'); await p.waitForTimeout(200);
  ok(await inView(p, '#p') && await inView(p, '.door .err'), 'wrong PIN, keyboard open: PIN box and the reason are not both visible', '360'); await check(p, 'wrong PIN', '360'); await shot(p, '360-wrong-pin');
  await p.locator('#p').fill(PIN); await p.keyboard.press('Enter'); await p.waitForSelector('#nm'); await p.size(W, H, W, FULL);

  step = 'five names';
  await p.evaluate(() => scrollTo(0, 0));
  for (const [i, n] of [['Efren Malabanan', 'P11', 'BIN'], ['Jocelyn Baltazar', 'P13', 'KAD'], ['Noel Panganiban', 'P2', 'BUK'], ['Aileen Macaraig', 'P10', 'PNK'], ['Ricardo Hernandez', 'P12', 'BIN']].entries()) {
    await p.size(W, H, W, FULL); await add(p, ...n);
    ok(await p.evaluate(() => document.activeElement.id) === 'nm', 'after Add the cursor is not back in Name', '360');
    await p.size(W, H - 300, W, FULL); await p.waitForTimeout(600); ok(await inView(p, '#nm'), `after Add ${i + 1}, keyboard open: the name box is not visible`, '360'); const said = await p.evaluate(() => { const box = document.querySelector('#nm').getBoundingClientRect(), whole = e => e && e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight, t = document.querySelector('.toast'), r = t?.getBoundingClientRect(); return { seen: !!(whole(t) || whole(document.querySelector('.status'))), over: r ? Math.round(Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top)) : 0 }; }); // the toast lets taps through, so it is measured, not hit
    ok(said.seen, 'after Add, keyboard open: "Added" is not visible', '360'); ok(said.over <= 0, `after Add, keyboard open: the "Added" message lies over the name box (${said.over}px of it)`, '360'); if (!i) await shot(p, '360-added-keyboard');
  }
  await p.size(W, H, W, FULL); await p.waitForFunction(() => document.querySelectorAll('.p-names tbody tr').length === 8); await top(p); await check(p, 'list of eight', '360');
  await p.size(W, 2000, W, FULL); await shot(p, '360-list-full'); await p.size(W, H, W, FULL);

  step = 'already on the list';
  await p.locator('#nm').tap(); await p.size(W, H - 300, W, FULL); await p.keyboard.type('jocelyn  baltazar'); await p.waitForTimeout(150);
  ok(/Already on the list: Jocelyn Baltazar, P13, KAD/.test(await p.locator('#nm-err').innerText()), 'duplicate is not said', '360'); ok(await inView(p, '#nm') && await inView(p, '#nm-err'), 'duplicate, keyboard open: box and warning not both visible', '360'); await check(p, 'duplicate', '360'); await shot(p, '360-duplicate');
  await p.locator('#nm').fill(''); await p.size(W, H, W, FULL);

  step = 'no internet';
  await p.context().setOffline(true); await add(p, 'Lorna Catapang', 'P6', 'BIN'); await p.waitForSelector('.netbar p');
  ok(/1 name waiting/.test(await p.locator('.netbar').innerText()), 'no line saying a name is waiting', '360'); await top(p); await check(p, 'no internet', '360'); await shot(p, '360-offline');
  await p.context().setOffline(false); await p.waitForFunction(() => !document.querySelector('td.waiting'));
  await p.context().setOffline(true); await add(p, 'Teresita Lualhati', 'P8', 'PNK');
  await lap.fill('#nm', 'Teresita Lualhati'); await lap.press('#nm', 'Enter'); await lap.keyboard.type('3'); await lap.keyboard.type('bu'); await lap.keyboard.press('Enter'); await lap.waitForTimeout(700);
  await p.context().setOffline(false); await p.waitForSelector('.refused li'); await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(200);
  ok(await inView(p, '.netbar .err'), 'refused name: the line at the bottom is not visible', '360'); await p.locator('.netbar .err').tap(); await p.waitForTimeout(250); ok(await inView(p, '.refused li b'), 'tapping the line does not show the refused name', '360'); await check(p, 'refused name', '360'); await shot(p, '360-refused');
  await p.locator('.refused >> text=Put back in the form').tap(); ok(await p.inputValue('#nm') === 'Teresita Lualhati', 'Put back in the form did not', '360');
  await p.locator('#nm').fill('Teresita R. Lualhati'); await p.locator('.entry .btn.main').tap(); await p.waitForSelector('.refused li', { state: 'detached' });

  step = 'fix';
  const fixBtn = () => p.locator('.p-names .btn[aria-label="Fix Noel Panganiban"], .p-names .btn[aria-label="Fix Noel M. Panganiban"]').first().tap();
  await top(p); await fixBtn(); await p.waitForSelector('dialog[open]'); await check(p, 'Fix this name', '360'); await shot(p, '360-fix');
  await p.locator('#fx-n').tap(); await p.locator('#fx-n').fill('Noel M. Panganiban'); await p.size(W, H - 300, W, FULL); await p.waitForTimeout(300); ok(await inView(p, '#fx-n'), 'Fix, keyboard open: the box is not visible', '360'); await shot(p, '360-fix-keyboard');
  await p.locator('dialog .btn.main').scrollIntoViewIfNeeded(); ok(await inView(p, 'dialog .btn.main'), 'Fix, keyboard open: Save cannot be reached', '360');
  await p.locator('dialog >> text=Save').tap(); await p.waitForSelector('td:has-text("Noel M. Panganiban")'); await p.size(W, H, W, FULL);

  step = 'find and filter';
  const rows = () => p.locator('.p-names tbody tr').count();
  await top(p); await p.locator('[aria-label="Find a name"]').tap(); await p.keyboard.type('baltazar'); ok(await rows() === 1, 'find does not leave one row', '360');
  await p.size(W, H - 300, W, FULL); await p.waitForTimeout(400); ok(await inView(p, '[aria-label="Find a name"]'), 'find, keyboard open: the box is not visible', '360'); await check(p, 'find', '360'); await shot(p, '360-find'); await p.size(W, H, W, FULL);
  await p.locator('[aria-label="Find a name"]').fill(''); await p.selectOption('[aria-label="Show one Purok"]', 'P13'); ok(await rows() === 1, 'Purok filter wrong', '360'); await p.selectOption('[aria-label="Show one Group"]', 'BUK'); ok(await rows() === 0 && await p.locator('text=No name matches.').count() === 1, 'no "No name matches"', '360'); await check(p, 'filtered', '360');
  await p.selectOption('[aria-label="Show one Purok"]', ''); await p.selectOption('[aria-label="Show one Group"]', '');

  step = 'dialogs on the smallest screen';
  const dialog = async (what, id, w, h, full, pic) => {
    await p.size(w, h, w, full); await check(p, what, id);
    const out = await p.evaluate(() => [...document.querySelectorAll('dialog[open] button')].filter(b => { const r = b.getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth; }).map(b => b.textContent));
    ok(!out.length, `${what}: button not visible without scrolling: ${out}`, id); if (pic) await shot(p, pic);
  };
  await top(p); await p.size(W, H, W, FULL); await fixBtn(); await p.waitForSelector('dialog[open]');
  await dialog('Fix dialog', '320', 320, 438, 568, '320-dialog-fix'); await dialog('Fix dialog in-app', '320-inapp', 320, 378, 568); await dialog('Fix dialog', 'fold-closed', 344, 752, 882); await dialog('Fix dialog', '412', 412, 785, 915, '412-fix'); await dialog('Fix dialog', 'fold-open', 673, 711, 841, '673-fix');
  await p.locator('dialog >> text=Cancel').tap(); await p.size(W, H, W, FULL);
  await p.context().setOffline(true); await add(p, 'Rowena Bautista', 'P2', 'PNK'); await top(p); await p.locator('.top >> text=Sign out').tap(); await p.waitForSelector('dialog[open]');
  await dialog('Sign out dialog', '320', 320, 438, 568, '320-dialog-signout'); await dialog('Sign out dialog in-app', '320-inapp', 320, 378, 568); await p.size(W, H, W, FULL); await shot(p, '360-signout-dialog');
  await p.locator('dialog >> text=Cancel').tap(); await p.context().setOffline(false); await p.waitForFunction(() => !document.querySelector('td.waiting'));

  step = 'closed list';
  await lap.click('text=Close the list'); await lap.click('dialog button.main'); await p.waitForSelector('.entry[inert]', { state: 'attached', timeout: 20000 });
  await top(p); ok(/The list is closed/.test(await p.locator('.head').innerText()) && await p.locator('.entry').isHidden(), 'closed list: not said, or the form is still there', '360'); await check(p, 'closed list', '360'); await shot(p, '360-closed');
  await p.size(320, 438, 320, 568); await check(p, 'closed list', '320'); await p.size(W, H, W, FULL);

  step = 'sign out';
  await p.locator('.top >> text=Sign out').tap(); await p.waitForSelector('#u'); ok(true, 'signed out', '360');
  await p.size(320, 438, 320, 568); await p.locator('text=Forgot your sign-in?').tap(); await p.waitForSelector('dialog[open]'); await dialog('Forgot dialog', '320', 320, 438, 568, '320-dialog-forgot'); await dialog('Forgot dialog in-app', '320-inapp', 320, 378, 568); await p.locator('dialog button').tap();
} catch (e) { ok(false, `STOPPED: ${e.message.split('\n').slice(0, 4).join(' ')}`, step); }
await b.close(); site.close();
console.log(`\n${checks} checks, ${fails.size} different problems`);
for (const [what, where] of fails) console.log(`  FAIL ${what}  [${[...where].join(', ')}]`);
console.log(errs.length ? 'PAGE ERRORS ' + [...new Set(errs)].join(' | ') : 'no page errors');
process.exit(fails.size || errs.length ? 1 : 0);
