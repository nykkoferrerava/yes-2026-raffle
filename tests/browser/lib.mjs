// Shared by every browser check. Each check stops itself after 70 seconds, so none can hang.
import { createRequire } from 'module'; import fs from 'fs'; import http from 'http'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), r = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url); export const { chromium } = r('playwright');
export const root = path.join(here, '../../site'), out = path.join(here, 'out/'); fs.mkdirSync(out, { recursive: true });
const open_ = new Set(); const quit = async (code, why) => { if (why) console.log('  STOPPED', why); await Promise.race([Promise.all([...open_].map(b => b.close())), new Promise(r => setTimeout(r, 3000))]); process.exit(code); };
setTimeout(() => quit(1, 'took longer than 70 seconds'), 70000).unref(); process.on('unhandledRejection', e => quit(1, String(e?.message || e).slice(0, 400)));
const mt = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
export async function open({ w = 1440, h = 900, reduced = false, mobile = false } = {}) {
  const missing = [], sv = http.createServer((q, s) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/index.html'; const f = path.join(root, u); fs.readFile(f, (e, d) => { if (e) missing.push(u); s.writeHead(e ? 404 : 200, { 'content-type': mt[path.extname(f)] || 'text/plain' }); s.end(e ? '' : d); }); }).listen(0); await new Promise(r => sv.once('listening', r)); sv.unref();
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }); open_.add(b);
  const c = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? 'reduce' : 'no-preference', hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1 }); await c.grantPermissions(['clipboard-read', 'clipboard-write']); await c.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: undefined }); });
  const errs = [], page = async () => { const p = await c.newPage(); p.on('pageerror', e => errs.push('PAGE ' + e.message)); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errs.push('CONSOLE ' + m.text().slice(0, 300))); p.setDefaultTimeout(9000); return p; };
  return { b, c, page, url: `http://localhost:${sv.address().port}/`, errs, missing, close: async () => { await b.close(); open_.delete(b); sv.close(); } };
}
let n = 0, bad = 0; export const ok = (v, t) => { n++; if (!v) { bad++; console.log('  FAIL', t); } };
export const done = (name, ...xs) => { const e = [...new Set(xs.flatMap(x => x.errs))], m = [...new Set(xs.flatMap(x => x.missing))].filter(m => m !== '/favicon.ico'); console.log(`${name}: ${n - bad}/${n} pass`, e.length ? 'ERRORS ' + e.join(' | ') : 'no page errors', m.length ? 'MISSING ' + m : ''); if (bad || e.length || m.length) process.exitCode = 1; };
export const KEY = 'yes2026:v2';
export const S = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);

/* ---- helpers that work only through the page, like a person would ---- */
export const pin = () => String(100000 + Math.floor(Math.random() * 899999));
export const phase = p => p.evaluate(k => JSON.parse(localStorage.getItem(k))?.live?.phase, KEY);
export const waitPhase = (p, want, ms = 12000) => p.waitForFunction(([k, w]) => JSON.parse(localStorage.getItem(k))?.live?.phase === w, [KEY, want], { timeout: ms, polling: 100 });
export const waitTimer = (p, ms = 12000) => p.waitForFunction(k => { const l = JSON.parse(localStorage.getItem(k))?.live; return l?.phase === 'called' && l.until; }, KEY, { timeout: ms, polling: 100 });
export async function makeAdmin(p, a = { name: 'Test Admin', user: 'boss', pin: pin() }) { // on an empty site
  await p.fill('#st-n', a.name); await p.fill('#st-u', a.user); await p.fill('#st-p', a.pin); await p.click('text=Create the Admin sign-in'); await p.waitForSelector('#st-n', { state: 'detached' }); return a;
}
export async function signIn(p, a) { await p.fill('#u', a.user); await p.fill('#p', a.pin); await p.press('#p', 'Enter'); await p.waitForSelector('#u', { state: 'detached' }); }
export async function signOut(p) { await p.getByRole('button', { name: 'Sign out' }).click(); await p.waitForSelector('#u'); }
// Name, Enter, Purok number, first letters of the Group, Enter. The cursor must be in Name (or it is clicked first).
export async function typeName(p, name, purok, group) {
  const k = p.keyboard; if (!await p.evaluate(() => document.activeElement?.id === 'nm')) await p.click('#nm');
  await k.type(name); await k.press('Enter'); await k.type(String(purok)); if (String(purok) === '1') await k.press('Enter'); await k.type({ BUK: 'bu', KAD: 'k', BIN: 'bi', PNK: 'p' }[group]); await k.press('Enter');
}
