// Opens the site with no internet. The internet comes first; the copy saved here is used when it is gone or too slow.
// The database (/api/) is never touched. build.mjs fills in the file list and the version.
const NAME = 'yes-__VERSION__', FILES = __FILES__, WAIT = 3000;
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('yes-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));

async function answer(request) {
  const saved = await (await caches.open(NAME)).match(request, { ignoreSearch: true });
  if (!saved) return fetch(request);
  let t; const slow = new Promise((_, no) => { t = setTimeout(no, WAIT); });
  try { const r = await Promise.race([fetch(request), slow]); return r.ok ? r : saved; }
  catch { return saved; } finally { clearTimeout(t); }
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'GET' && u.origin === self.location.origin && !u.pathname.startsWith('/api/')) e.respondWith(answer(e.request));
});
