// The site inside a sandboxed frame with a strict content policy, the way claude.ai shows it: no pop-ups, no outside files,
// with and without saving, with full screen refused and allowed. The Admin path and one draw must work in each.
import { chromium, root, ok, done, out, pin } from './lib.mjs'; import http from 'http'; import fs from 'fs'; import path from 'path';
const mt = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' }, csp = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; media-src 'self' data: blob:; worker-src 'self' blob:", missing = [];
const sv = http.createServer((q, s) => {
  const [u, query = ''] = q.url.split('?');
  if (u === '/outer') { const o = new URLSearchParams(query); s.writeHead(200, { 'content-type': 'text/html' }); return s.end(`<body style="margin:0"><iframe name="art" sandbox="allow-scripts allow-forms${o.get('save') === '1' ? ' allow-same-origin' : ''}" allow="fullscreen ${o.get('full') === '1' ? '*' : "'none'"}" style="border:0;width:100vw;height:100vh" src="/index.html"></iframe>`); }
  fs.readFile(path.join(root, u), (e, d) => { if (e && u !== '/favicon.ico') missing.push(u); s.writeHead(e ? 404 : 200, { 'content-type': mt[path.extname(u)] || 'text/plain', 'content-security-policy': csp, 'access-control-allow-origin': '*' }); s.end(e ? '' : d); });
}).listen(0); await new Promise(r => sv.once('listening', r)); sv.unref();
const b = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), errs = [];
async function run(save, full) {
  const mode = `[saving ${save ? 'on' : 'off'}, full screen ${full ? 'allowed' : 'refused'}]`, p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.setDefaultTimeout(6000); let at = 'open';
  p.on('pageerror', e => errs.push(mode + ' PAGE ' + e.message)); p.on('console', m => m.type() === 'error' && !/404|fullscreen is not allowed|[Pp]ermissions policy|Disallowed/.test(m.text()) && errs.push(mode + ' ' + m.text().slice(0, 200)));
  await p.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: undefined }); });
  try {
    await p.goto(`http://localhost:${sv.address().port}/outer?save=${+save}&full=${+full}`); const f = p.frame('art');
    await f.waitForSelector('#st-n'); const a = { pin: pin() };
    at = 'first Admin'; await f.fill('#st-n', 'Frame Admin'); await f.fill('#st-u', 'boss'); await f.fill('#st-p', a.pin); await f.click('text=Create the Admin sign-in'); await f.waitForSelector('#nm');
    if (!save) ok(await f.evaluate(() => /not saving/i.test(document.body.innerText)), mode + ' says so when the browser will not save');
    at = 'sign out and in'; await f.getByRole('button', { name: 'Sign out' }).click(); await f.fill('#u', 'boss'); await f.fill('#p', a.pin); await f.press('#p', 'Enter'); await f.waitForSelector('#u', { state: 'detached' });
    at = 'add a name'; await f.waitForSelector('#nm'); await f.fill('#nm', 'Only Person'); await f.press('#nm', 'Enter'); await p.keyboard.type('4'); await p.keyboard.type('k'); await p.keyboard.press('Enter'); ok((await f.textContent('.count b')).trim() === '1', mode + ' a name is added');
    at = 'Run page'; await f.click('header a[href="#run"]'); await f.waitForSelector('.big .main');
    at = 'Present full screen'; await f.getByRole('button', { name: 'Present full screen' }).click(); await f.waitForSelector('.frame.on'); await p.waitForTimeout(500);
    const real = await f.evaluate(() => !!document.fullscreenElement); ok(real === full, `${mode} real full screen is ${real}`);
    ok(await f.evaluate(() => { const r = document.querySelector('.frame').getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1 && r.left <= 0 && r.top <= 0; }), mode + ' the stage fills the window');
    const press = async k => { await p.waitForTimeout(420); await p.keyboard.press(k); }, until = s => f.locator(`.frame[data-phase=${s}], .frame [data-phase=${s}]`).first().waitFor({ state: 'attached', timeout: 14000 });
    at = 'get ready'; await press('Space'); await until('ready'); at = 'start'; await press('Space'); await until('run'); at = 'winner called'; await until('called'); await p.waitForTimeout(2600); await p.screenshot({ path: `${out}journey-frame-${+save}${+full}.png` }); at = 'Enter gives it'; await press('Enter'); await until('given'); ok(true, mode + ' one draw runs');
    at = 'leave full screen'; await p.mouse.move(600, 400); await f.getByRole('button', { name: 'Leave full screen' }).click(); await f.waitForSelector('.frame.on', { state: 'detached' }); ok(!await f.$('.bar'), mode + ' leaves full screen');
    at = 'Winners'; await f.click('header a[href="#winners"]'); await f.waitForSelector('tbody tr'); ok(/Only Person/.test(await f.textContent('tbody')), mode + ' the winner is listed');
  } catch (e) { ok(false, `${mode} stopped at "${at}": ${e.message.split('\n').slice(0, 3).join(' | ')}`); await p.screenshot({ path: `${out}journey-frame-${+save}${+full}-stopped.png` }).catch(() => {}); }
  await p.close();
}
await Promise.all([run(true, true), run(false, false)]); await Promise.all([run(true, false), run(false, true)]);
await b.close(); sv.close(); done('inside a sandboxed frame', { errs, missing }); process.exit();
