// Proves that the website looks like the approved version: the same pages, in the same moments, picture against picture.
// The approved pictures are in tests/browser/approved/ (made-up names only).
// Usage: node same.mjs            compares the online website with them
//        node same.mjs local      compares the practice copy (the artifact) with them
//        node same.mjs approve <site folder>   takes the approved pictures again from that folder. Only when a new look has been approved.
process.setMaxListeners(60); import http from 'http'; import fs from 'fs'; import path from 'path'; import { chromium, out, root } from './lib.mjs';
const mode = process.argv[2] || 'online', here = path.join(root, '..'), good = path.join(here, 'tests/browser/approved/'), made = out + 'same/' + mode + '/'; for (const d of [good, made]) fs.mkdirSync(d, { recursive: true });
const NOW = new Date('2026-12-23T18:30:00+08:00').getTime(), mt = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
const serve = async dir => { const sv = http.createServer((q, s) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/index.html'; fs.readFile(path.join(dir, u), (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': mt[path.extname(u)] || 'text/plain' }); s.end(e ? '' : d); }); }).listen(0); await new Promise(r => sv.once('listening', r)); sv.unref(); return `http://localhost:${sv.address().port}/`; };

// The same small event for every version: 60 names, a few draws, one missed.
const F = ['Marites Dimaano', 'Rodel Magsino', 'Cristina Abad', 'Efren Malabanan', 'Jocelyn Baltazar', 'Ma. Teresa Delos Santos y Peña'], P = Array.from({ length: 60 }, (_, i) => ({ id: 'person' + String(i).padStart(4, '0'), name: i < 6 ? F[i] : `Name ${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i % 26]}${i} Test`, purok: 'P' + (i % 13 + 1), group: ['BUK', 'KAD', 'BIN', 'PNK'][i % 4], by: i % 3 ? 'Liza Ramos' : 'Ann Reyes', u: i % 3 ? 'liza' : 'boss', at: NOW - 9e6 + i * 60000 }));
const D = [[0, 'given'], [1, 'missed'], [2, 'given']].map(([i, status], n) => ({ id: 'drawdraw' + n, person: P[i].id, cat: 'minor', key: P[i].purok, at: NOW - 6e5 + n * 60000, by: 'Ann Reyes', status, done: NOW - 59e4 + n * 60000 }));
const LOG = D.map((d, n) => ({ at: d.at, who: 'Ann Reyes', what: 'Drew a name for the Minor Prize ' + n })).reverse(), called = { id: 'drawdraw9', person: P[4].id, cat: 'minor', key: 'P5', at: NOW, by: 'Ann Reyes', status: 'called' };
const live = (phase, x = {}) => ({ phase, cat: 'minor', at: NOW, ...x }), on = { pick: P[4].id, draw: 'drawdraw9', secs: 20, since: NOW - 5000 };
// name, who is signed in, page, what is on stage, what to do first
const SHOTS = [
  ['signin', null, 'signin'], ['names-empty', 'liza', 'names', null, null, true], ['names-encoder', 'liza', 'names'], ['names-admin', 'boss', 'names'], ['run-standby', 'boss', 'run'], ['run-ready', 'boss', 'run', live('ready')], ['run-called', 'boss', 'run', live('called', { ...on, until: NOW + 13500 })], ['run-given', 'boss', 'run', live('given', on)], ['run-missed', 'boss', 'run', live('missed', on)],
  ['winners', 'boss', 'winners'], ['prizes', 'boss', 'prizes'], ['team', 'boss', 'team'], ['setup', 'boss', 'setup'],
  ['fix', 'liza', 'names', null, async p => { await p.locator('.list .btn', { hasText: 'Fix' }).first().click(); await p.evaluate(() => { document.activeElement.blur(); getSelection().removeAllRanges(); }); }],
  ['typed', 'liza', 'names', null, async p => { await p.fill('#nm', 'Rowena Castillo'); await p.locator('.pick.p button', { hasText: /^P9$/ }).click(); await p.locator('.pick.g button', { hasText: 'KAD' }).click(); await p.evaluate(() => document.activeElement.blur()); }],
  ['twice', 'liza', 'names', null, async p => { await p.fill('#nm', 'Rodel Magsino'); await p.evaluate(() => document.activeElement.blur()); }],
  ['screen-standby', 'boss', 'screen'], ['screen-ready', 'boss', 'screen', live('ready')], ['screen-called', 'boss', 'screen', live('called', { ...on, until: NOW + 13500 })], ['screen-given', 'boss', 'screen', live('given', on)], ['screen-missed', 'boss', 'screen', live('missed', on)],
];
const SIZES = [['laptop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 763 }]], TEAM = [{ user: 'boss', name: 'Ann Reyes', role: 'Admin', pin: 'x' }, { user: 'liza', name: 'Liza Ramos', role: 'Encoder', pin: 'x' }];

const net = mode === 'online' ? await import('../../server/local.mjs') : null, dir = mode === 'approve' ? path.resolve(process.argv[3]) : process.env.SITE ? path.resolve(process.env.SITE) : root;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
async function shoot([size, viewport], [name, user, page, stage, act, none]) {
  const c = await b.newContext({ viewport, reducedMotion: 'reduce', isMobile: size === 'phone', hasTouch: size === 'phone', deviceScaleFactor: 1 }); await c.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: undefined }); Math.random = () => .5; });
  const S = { v: 2, event: { name: 'Year-End Socializing', short: 'YES 2026', secs: 20, fx: true, voice: true, vol: 70, closed: false }, people: none ? [] : P, draws: none ? [] : stage && stage.draw ? [...D, { ...called, status: stage.phase === 'called' ? 'called' : stage.phase }] : D, log: LOG, team: TEAM, live: stage || { phase: 'standby' } }; let url, sv = null;
  if (net) { // the same event, put straight into the database, then opened the way a person does: with a sign-in
    sv = await net.start({}); const { handle } = await import('../../server/core.mjs'), say = (path, body, token) => handle({ path, method: 'POST', body: JSON.stringify(body), token, ip: '1' }, sv.db, { ownerCode: net.OWNER });
    const a = (await say('owner', { code: net.OWNER, name: 'Ann Reyes', user: 'boss', pin: '482913' })).body; await say('team', { act: 'add', user: 'liza', name: 'Liza Ramos', role: 'Encoder', pin: '204816' }, a.token);
    const { doc, etag } = await sv.db.read(); let r = doc.rev; const put = (k, v) => { doc.recs[k] = { r: ++r, v }; }; for (const k of Object.keys(doc.recs)) if (k.startsWith('log/')) delete doc.recs[k];
    const shift = Date.now() - NOW, t = x => { const y = { ...x }; for (const k of ['at', 'until', 'since', 'done']) if (y[k]) y[k] += shift; return y; };
    S.people.forEach(p => put('people/' + p.id, t(p))); S.draws.forEach(d => put('draws/' + d.id, t(d))); S.log.forEach((l, i) => put('log/loglogl' + i, t(l))); if (stage) { put('desk', { device: 'laptop00', by: 'Ann Reyes', at: Date.now() }); put('live', { ...t(stage), device: 'laptop00' }); } doc.rev = r; await sv.db.write(doc, etag); url = sv.url;
    await c.addInitScript(() => { localStorage.setItem('yes2026:net/device', 'laptop00'); });
  } else url = await (shoot.sites ||= serve(dir));
  const p = await c.newPage(); p.setDefaultTimeout(9000); await p.clock.install({ time: NOW });
  if (!net) { await p.addInitScript(([S, u]) => { if (!localStorage.getItem('yes2026:v2')) localStorage.setItem('yes2026:v2', JSON.stringify({ ...S, prizes: undefined, rev: 1 })); if (u) sessionStorage.setItem('yes2026:v2:me', u); }, [{ ...S, live: { ...S.live, driver: 'nobody' } }, user]); await p.addInitScript(() => { const s = JSON.parse(localStorage.getItem('yes2026:v2')); if (!s.prizes) { const each = (k, n) => Object.fromEntries(k.map(x => [x, typeof n === 'function' ? n(x) : n])), PU = Array.from({ length: 13 }, (_, i) => 'P' + (i + 1)); s.prizes = [{ id: 'minor', label: 'Minor Prize', by: 'purok', count: each(PU, 2) }, { id: 'major', label: 'Major Prize', by: 'purok', count: each(PU, 2) }, { id: 'grand', label: 'Grand Prize', by: 'group', count: each(['BUK', 'KAD', 'BIN', 'PNK'], k => (k === 'BUK' ? 4 : 3)) }, { id: 'wild', label: 'Wild Card', by: 'back', count: { all: 1 } }, { id: 'general', label: 'General draw', by: 'all', count: null }]; localStorage.setItem('yes2026:v2', JSON.stringify(s)); } }); await p.goto(url + '#' + page); }
  else { await p.goto(url + '#signin'); if (user) { await p.fill('#u', user); await p.fill('#p', user === 'boss' ? '482913' : '204816'); await p.click('.btn.main'); await p.waitForSelector('#u', { state: 'detached' }); await p.evaluate(h => { location.hash = h; }, page); await p.reload(); } } // opened again, so nothing stays lit from the tap on Sign in
  await p.waitForSelector({ signin: '#u', names: '#nm', run: '.run', winners: '.winners', prizes: '.page h1', team: '#tm-n', setup: '.set', screen: '.screenpage' }[page]); await p.evaluate(() => document.fonts.ready); await p.clock.runFor(900);
  if (page !== 'signin' && !none) await p.waitForFunction(n => !document.querySelector('.boot'), null, { polling: 50 }); await act?.(p); await p.clock.runFor(5200); await p.evaluate(() => { document.activeElement?.blur?.(); scrollTo(0, 0); }); await p.clock.runFor(60);
  // Chrome can smear its first long picture while it is also drawing a 3D stage: on the plain pages, where nothing moves, it counts once two in a row are identical
  const take = () => p.screenshot({ fullPage: page !== 'screen', animations: 'disabled', caret: 'hide' }); let buf = await take(); for (let i = 0; i < 5 && !/screen|run/.test(page); i++) { const next = await take(), same = next.equals(buf); buf = next; if (same) break; } await c.close(); sv?.close(); return [`${size}-${name}`, buf];
}
// Counts the pixels that clearly differ, in a browser page, so nothing extra has to be installed.
const judge = await b.newPage(); const compare = (x, y) => judge.evaluate(async ([x, y]) => {
  const im = async s => createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), [a, b] = [await im(x), await im(y)], w = Math.max(a.width, b.width), h = Math.max(a.height, b.height), px = i => { const c = new OffscreenCanvas(w, h).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, w, h); };
  const A = px(a), B = px(b); let n = 0; const o = new ImageData(w, h); for (let i = 0; i < A.data.length; i += 4) { const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2])) > 24; if (d) n++; o.data.set(d ? [224, 32, 124, 255] : [A.data[i], A.data[i + 1], A.data[i + 2], 70], i); }
  const c = new OffscreenCanvas(w, h); c.getContext('2d').putImageData(o, 0, 0); const buf = new Uint8Array(await (await c.convertToBlob()).arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x); return { part: n / (w * h) * 100, size: a.width === b.width && a.height === b.height ? '' : `${a.width}x${a.height} became ${b.width}x${b.height}`, png: btoa(s) };
}, [x.toString('base64'), y.toString('base64')]);

const jobs = SIZES.flatMap(z => SHOTS.map(s => [z, s])).filter(([z, s]) => !process.env.ONLY || `${z[0]}-${s[0]}`.includes(process.env.ONLY)); let bad = 0, n = 0;
// The Team page online has the address and the scan code, which the approved version could not have.
const EXPECTED = mode === 'online' ? { 'laptop-team': 'has the address and scan code', 'phone-team': 'has the address and scan code' } : {};
await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) {
  const name = `${j[0][0]}-${j[1][0]}`; let buf; try { [, buf] = await shoot(...j); } catch (e) { bad++; n++; console.log(`  FAIL ${name}: ${e.message.split('\n')[0]}`); continue; }
  if (mode === 'approve') { fs.writeFileSync(good + name + '.png', buf); n++; continue; }
  fs.writeFileSync(`${made}${name}.png`, buf); const r = await compare(fs.readFileSync(good + name + '.png'), buf); n++;
  if (r.part > (/screen|run/.test(name) ? .5 : .05) || r.size) { fs.writeFileSync(`${made}${name}-diff.png`, Buffer.from(r.png, 'base64')); if (EXPECTED[name]) console.log(`  ${name} ${EXPECTED[name]}`); else { bad++; console.log(`  FAIL ${name}: ${r.part.toFixed(2)}% differs ${r.size}`); } }
} }));
if (mode !== 'approve') { const before = path.join(here, '_previous/before-database/site/'); if (fs.existsSync(before)) for (const f of ['js/stage.js', 'css/stage.css', 'js/spin.js', 'js/sound.js', 'js/lines.js', 'js/rules.js']) { n++; if (!fs.readFileSync(before + f).equals(fs.readFileSync(path.join(root, f)))) { bad++; console.log('  FAIL changed since it was approved:', f); } } }
console.log(mode === 'approve' ? `${n - bad} approved pictures taken` : `looks the same as approved (${mode}): ${n - bad}/${n} pass`); await b.close(); process.exit(bad ? 1 : 0);
