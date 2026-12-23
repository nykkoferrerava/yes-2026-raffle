// The whole website on this computer, with the database kept in memory. For trying and testing, never for the event.
// Usage: node server/local.mjs [port]   Tests import start().
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { handle } from './core.mjs'; import { build } from './build.mjs'; import { headers } from './headers.mjs';
const mt = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
export const memory = ({ wait = 0 } = {}) => { // the same promise as the real one: a write only counts if nobody else wrote since the read
  const docs = new Map(), kept = [], rest = () => wait && new Promise(r => setTimeout(r, Math.random() * wait)), at = name => docs.get(name) || { text: null, tag: 0 };
  return {
    kept, look: (name = 'site') => JSON.parse(at(name).text),
    async read(name = 'site') { await rest(); const { text, tag } = at(name); return { doc: text && JSON.parse(text), etag: text && String(tag) }; },
    async write(d, etag, name = 'site') { const t = JSON.stringify(d); await rest(); const was = at(name); if ((was.text ? String(was.tag) : null) !== (etag ?? null)) return false; docs.set(name, { text: t, tag: was.tag + 1 }); return true; },
    async keep(d) { kept.push(structuredClone(d)); },
  };
};
export const OWNER = 'owner-code-for-tests-only-0123456789';
export async function start({ port = 0, wait = 0, dir } = {}) {
  const db = memory({ wait }), net = { down: false, seen: [] }, safe = headers(); // net.down: the venue's internet is off for everyone
  const sv = http.createServer((q, s) => {
    if (net.down) return q.socket.destroy();
    let u; try { u = decodeURIComponent(q.url.split('?')[0]); } catch { s.writeHead(400, safe); return s.end(); }
    if (u.startsWith('/api/')) { let body = ''; q.on('data', c => { body += c; }); q.on('end', async () => { const r = await handle({ path: u.slice(5), method: q.method, body, token: (q.headers.authorization || '').replace(/^Bearer /, ''), ip: q.headers['x-test-ip'] || q.socket.remoteAddress }, db, { ownerCode: OWNER }); net.seen.push([u, r.status]); s.writeHead(r.status, { ...safe, 'content-type': 'application/json', 'cache-control': 'no-store' }); s.end(JSON.stringify(r.body)); }); return; }
    const f = path.join(dir, u === '/' ? 'index.html' : path.normalize(u)); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { ...safe, 'content-type': mt[path.extname(f)] || 'text/plain', 'cache-control': 'no-cache' }); s.end(e ? '' : d); });
  }).listen(port, '127.0.0.1'); /* this computer only, never the Wi-Fi: the test owner code is no secret */ await new Promise(r => sv.once('listening', r));
  const url = `http://localhost:${sv.address().port}/`;
  // Each server gets its own copy of the site, so tests running side by side never rebuild under each other.
  let temp = '';
  if (!dir) { temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-site-')); process.once('exit', () => fs.rmSync(temp, { recursive: true, force: true })); dir = await build({ url, out: temp }); }
  return { url, db, net, dir, close: () => { sv.closeAllConnections(); sv.close(); if (temp) fs.rmSync(temp, { recursive: true, force: true }); } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const s = await start({ port: +process.argv[2] || 4400 }); console.log(`${s.url}#owner-${OWNER}`); process.on('SIGINT', () => process.exit()); }
