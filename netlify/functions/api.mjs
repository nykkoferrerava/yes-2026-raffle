// The website's database on Netlify: core.mjs decides everything, this only reads and writes its documents.
import { randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { handle } from '../../server/core.mjs';

// Strong reads, and a write that only counts if nobody else wrote since the read.
// A preview of the site has its own database, so trying something out never touches the real names.
const database = context => {
  const store = getStore({ name: !context?.deploy || context.deploy.context === 'production' ? 'yes2026' : 'yes2026-try', consistency: 'strong' });
  return {
    async read(name = 'site') {
      const x = await store.getWithMetadata(name, { type: 'json' }); if (!x) return { doc: null, etag: null };
      if (!x.etag) throw new Error('The database gave no version mark, so saving would not be safe.'); // without one, a write would overwrite blindly
      return { doc: x.data, etag: x.etag };
    },
    async write(doc, etag, name = 'site') { return (await store.setJSON(name, doc, etag ? { onlyIfMatch: etag } : { onlyIfNew: true })).modified === true; },
    async keep(doc) { await store.setJSON(`kept/${new Date().toISOString()}-${randomBytes(4).toString('hex')}`, doc); },
  };
};

export default async (req, context) => {
  let out;
  try {
    out = await handle({ path: new URL(req.url).pathname.replace(/^\/api\//, ''), method: req.method, body: await req.text(), token: (req.headers.get('authorization') || '').replace(/^Bearer /, ''), ip: context?.ip || '' }, database(context), { ownerCode: process.env.OWNER_CODE });
  } catch (e) { console.error(e); out = { status: 500, body: { why: 'Something went wrong. It will try again.' } }; }
  return Response.json(out.body, { status: out.status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
};
// One connection may ask 1,200 times a minute. A whole hall behind one Wi-Fi address uses about a quarter of that; a script trying to use up the month does not get through.
export const config = { path: '/api/*', rateLimit: { windowLimit: 2400, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
