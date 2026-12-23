// What gets published: the built folder, the installable files, and the headers both here and on Netlify.
import test from 'node:test'; import assert from 'node:assert/strict'; import net from 'node:net'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm';
import { build } from '../server/build.mjs'; import { start } from '../server/local.mjs'; import { headers } from '../server/headers.mjs';

const made = [], tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-build-')); made.push(d); return d; };
test.after(() => made.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
const pngSize = f => { const b = fs.readFileSync(f); assert.equal(b.toString('latin1', 1, 4), 'PNG'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('the built page is the online, installable one; the site folder is left alone', async () => {
  const before = fs.readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const d = await build({ url: 'https://yes.example', out: tmp() }), page = read(d, 'index.html');
  for (const x of ['name="yes-database"', 'rel="manifest"', 'name="theme-color"', 'rel="apple-touch-icon"', '<script src="register.js" defer></script>']) assert.ok(page.includes(x), x);
  assert.ok(!/<script(?![^>]*\bsrc=)/.test(page), 'no inline script'); assert.ok(!page.includes('claude:search'));
  assert.equal(fs.readFileSync(new URL('../site/index.html', import.meta.url), 'utf8'), before);
  assert.ok(!fs.existsSync(path.join(d, 'dev.html')));
});
test('manifest and icons are there at the sizes they say', async () => {
  const d = await build({ url: '', out: tmp() }), m = JSON.parse(read(d, 'app.webmanifest'));
  assert.equal(m.display, 'standalone'); assert.equal(m.start_url, './');
  assert.deepEqual(m.icons.map(i => [i.sizes, i.purpose || 'any']).sort(), [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']]);
  for (const i of m.icons) assert.equal(pngSize(path.join(d, i.src)).join('x'), i.sizes);
  assert.deepEqual(pngSize(path.join(d, 'apple-touch-icon.png')), [180, 180]);
});
test('the code to scan is written only when the address is known', async () => {
  const no = await build({ url: '', out: tmp() }); assert.ok(!fs.existsSync(path.join(no, 'qr.svg')));
  const yes = await build({ url: 'https://yes.example', out: tmp() }), svg = read(yes, 'qr.svg');
  assert.match(svg, /^<svg[^>]+viewBox=/); assert.ok(!/style=|<style|<script/.test(svg));
  const other = await build({ url: 'https://other.example', out: tmp() }); assert.notEqual(read(other, 'qr.svg'), svg);
});

async function worker(d, fetch_) { // runs sw.js against a small stand-in for the browser
  const on = {}, store = new Map(), key = r => new URL(typeof r === 'string' ? r : r.url, 'https://yes.example/').pathname;
  const cache = { async addAll(list) { for (const r of list) store.set(key(r), 'saved:' + key(r)); }, async match(r) { return store.get(key(r)); } };
  const ctx = { self: { addEventListener: (k, f) => { on[k] = f; }, location: new URL('https://yes.example/sw.js'), skipWaiting() {}, clients: { claim() {} } }, caches: { open: async () => cache, keys: async () => ['yes-old'], delete: async () => true }, fetch: fetch_, URL, Request: class { constructor(u) { this.url = new URL(u, 'https://yes.example/').href; } }, setTimeout: f => setImmediate(f), clearTimeout: clearImmediate };
  vm.runInNewContext(read(d, 'sw.js'), ctx);
  let wait; on.install({ waitUntil: p => { wait = p; } }); await wait;
  const get = async (p, init = {}) => { let out; on.fetch({ request: { url: 'https://yes.example' + p, method: 'GET', ...init }, respondWith: x => { out = x; } }); return out === undefined ? 'not handled' : out; };
  return { get, store };
}
test('the saved copy: every file, never the database, the internet first', async () => {
  const d = await build({ url: 'https://yes.example', out: tmp() }), net = async r => ({ ok: true, from: 'net' });
  const w = await worker(d, net);
  for (const f of ['/', '/index.html', '/js/app.js', '/js/net.js', '/css/site.css', '/app.webmanifest', '/icon-192.png', '/qr.svg']) if (f !== '/js/net.js' || fs.existsSync(path.join(d, 'js/net.js'))) assert.ok(w.store.has(f), f);
  assert.ok(!w.store.has('/sw.js')); assert.ok(!/__FILES__|__VERSION__/.test(read(d, 'sw.js')));
  assert.equal((await w.get('/js/app.js')).from, 'net');
  assert.equal(await w.get('/api/sync'), 'not handled'); assert.equal(await w.get('/js/app.js', { method: 'POST' }), 'not handled');
  const off = await worker(d, async () => { throw new TypeError('offline'); });
  assert.equal(await off.get('/js/app.js'), 'saved:/js/app.js'); assert.equal(await off.get('/?x=1'), 'saved:/');
  const slow = await worker(d, () => new Promise(() => {})); assert.equal(await slow.get('/js/app.js'), 'saved:/js/app.js');
});
test('the saved copy is renamed when any file changes', async () => {
  const name = d => /'(yes-[0-9a-f]+)'/.exec(read(d, 'sw.js'))[1];
  const a = await build({ url: 'https://a.example', out: tmp() }), b = await build({ url: 'https://a.example', out: tmp() }), c = await build({ url: 'https://c.example', out: tmp() });
  assert.equal(name(a), name(b)); assert.notEqual(name(a), name(c));
});

test('security headers: only the site itself, no framing, not listed by search engines', () => {
  const h = headers(), csp = h['content-security-policy'];
  for (const x of ["default-src 'self'", "script-src 'self'", "style-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'"]) assert.ok(csp.includes(x), x);
  assert.ok(!/unsafe|https?:|\*/.test(csp));
  assert.equal(h['x-content-type-options'], 'nosniff'); assert.equal(h['x-frame-options'], 'DENY'); assert.equal(h['referrer-policy'], 'no-referrer'); assert.match(h['x-robots-tag'], /noindex/);
});
test('the local server sends those same headers, survives odd addresses, and stays inside its folder', async () => {
  const s = await start();
  try {
    for (const p of ['', 'js/app.js', 'nothing']) { const r = await fetch(s.url + p); for (const [k, v] of Object.entries(headers())) assert.equal(r.headers.get(k), v, p + ' ' + k); await r.arrayBuffer(); }
    assert.equal((await fetch(s.url + '%E0%A4%A')).status, 400);
    assert.equal((await fetch(s.url + '..%2f..%2fpackage.json')).status, 404);
    assert.equal((await fetch(s.url)).status, 200);
  } finally { s.close(); }
});
test('the local server answers this computer only, not the Wi-Fi', async () => {
  const s = await start({ dir: tmp() });
  try {
    const outside = Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address);
    const reach = host => new Promise(ok => { const c = net.connect({ host, port: +new URL(s.url).port }, () => { c.destroy(); ok(true); }).on('error', () => ok(false)); c.setTimeout(1500, () => { c.destroy(); ok(false); }); });
    for (const a of outside) assert.equal(await reach(a), false, 'reachable from the network');
    assert.equal(await reach('127.0.0.1'), true); assert.ok(outside.length, 'no network address to try from');
  } finally { s.close(); }
});
