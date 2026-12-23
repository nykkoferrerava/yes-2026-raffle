// The Netlify function, unchanged, against the blobs package's own local server.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs'; import { BlobsServer } from '@netlify/blobs/server';
import api, { config } from '../netlify/functions/api.mjs';

const OWNER = 'owner-code-for-tests-only-0123456789', hex = () => randomBytes(8).toString('hex');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-blobs-')), seen = [];
const server = new BlobsServer({ directory: dir, token: 'test-token', logger: () => {}, onRequest: r => seen.push(r) });
// The package's local server checks a condition and then writes in two steps, so two writes against one version can both
// get in (seen: 4 of 10). Netlify does both as one step. To test the same promise, writes are passed to it one at a time.
const real = globalThis.fetch, writes = []; let line = Promise.resolve();
globalThis.fetch = (url, o = {}) => {
  if (String(o.method).toUpperCase() !== 'PUT') return real(url, o);
  const h = o.headers || {}; writes.push({ url: String(url), match: h['if-match'], isNew: h['if-none-match'] });
  const r = line.then(() => real(url, o)); line = r.catch(() => {}); return r;
};
test.before(async () => {
  const { port } = await server.start(), url = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, token: 'test-token', siteID: 'test-site' })).toString('base64');
  process.env.OWNER_CODE = OWNER;
});
test.after(async () => { await server.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = async (name, body = {}, token, ip = '1.1.1.1') => {
  const r = await api(new Request('https://yes.example/api/' + name, { method: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {}, body: JSON.stringify(body) }), { ip });
  return { status: r.status, headers: r.headers, body: await r.json() };
};
let boss;
const batch = name => { const id = hex(); return { id: hex(), at: Date.now(), ops: [[`people/${id}`, { id, name, purok: 'P1', group: 'BUK', at: Date.now() }]], note: '' }; };

test('owner link, sign-in and saving work through the function, and nothing is cached', async () => {
  assert.equal(config.path, '/api/*');
  assert.equal((await call('owner', { code: 'wrong', name: 'B', user: 'boss', pin: '111111' })).status, 403);
  const r = await call('owner', { code: OWNER, name: 'Boss', user: 'boss', pin: '111111' }); assert.equal(r.status, 200, r.body.why); boss = r.body;
  assert.equal(r.headers.get('cache-control'), 'no-store'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const s = await call('sync', { device: hex(), batches: [batch('Juan Cruz')] }, boss.token); assert.equal(s.body.done.length, 1);
  assert.equal(Object.keys((await call('sync', {}, boss.token)).body.recs).filter(k => k.startsWith('people/')).length, 1);
});
test('the visitor\'s address is the one Netlify reports', async () => {
  for (let i = 0; i < 5; i++) await call('in', { user: 'boss', pin: '000000' }, '', '9.9.9.9');
  assert.equal((await call('in', { user: 'boss', pin: '111111' }, '', '9.9.9.9')).status, 429);
  assert.equal((await call('in', { user: 'boss', pin: '111111' }, '', '8.8.8.8')).status, 200);
});
test('ten people adding thirty names each at once lose none and save none twice', async () => {
  const crew = [];
  for (let i = 0; i < 10; i++) { await call('team', { act: 'add', user: 'enc' + i, name: 'Enc ' + i, role: 'Encoder', pin: '222222' }, boss.token); crew.push((await call('in', { user: 'enc' + i, pin: '222222' })).body.token); }
  let busy = 0; const t = Date.now();
  await Promise.all(crew.map(async (token, i) => {
    for (let j = 0; j < 30; j++) {
      const b = batch(`Person ${i} ${j}`);
      for (let tries = 0; ; tries++) { const r = await call('sync', { device: hex(), batches: [b] }, token); if (r.status === 503 && tries < 20) { busy++; continue; } assert.equal(r.status, 200, r.body.why); assert.deepEqual(r.body.refused, []); break; }
    }
  }));
  const names = Object.entries((await call('sync', {}, boss.token)).body.recs).filter(([k]) => k.startsWith('people/')).map(([, v]) => v.name);
  console.log(`  ${names.length} names, ${busy} busy answers retried, ${Date.now() - t} ms`);
  assert.equal(names.length, 301); assert.equal(new Set(names).size, 301);
});
test('every save says which version it replaces, and sign-in tries are kept apart from the names', () => {
  for (const name of ['site', 'auth']) {
    const w = writes.filter(x => new RegExp(`/${name}(\\?|$)`).test(x.url)); assert.ok(w.length, name);
    assert.equal(w.filter(x => x.isNew === '*').length, 1, 'only the very first save may make it new: ' + name);
    assert.equal(w.filter(x => !x.match && !x.isNew).length, 0, name);
  }
});
test('wipe puts a spare copy under another key first', async () => {
  const r = await call('wipe', { word: 'DELETE' }, boss.token); assert.equal(r.status, 200, r.body.why);
  const store = getStore({ name: 'yes2026', consistency: 'strong' }), { blobs } = await store.list();
  const kept = blobs.filter(b => b.key.startsWith('kept/')); assert.equal(kept.length, 1);
  assert.ok(JSON.stringify(await store.get(kept[0].key, { type: 'json' })).includes('Juan Cruz'));
  assert.ok(!JSON.stringify(await store.get('site', { type: 'json' })).includes('Juan Cruz'));
});
