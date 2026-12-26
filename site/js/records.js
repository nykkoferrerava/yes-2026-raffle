// The online database keeps the site as small records, so two people typing at once never overwrite each other:
// event, prizes, live, desk, people/<id>, draws/<id>, team/<user>, log/<id>. The server uses this file too.
import { fresh } from './base.js';
import { upToDate } from './rules.js';
const LISTS = { people: 'id', draws: 'id', team: 'user' };
export function flatten(S) {
  const m = new Map([['event', S.event], ['prizes', S.prizes], ['live', S.live]]);
  if (S.desk) m.set('desk', S.desk);
  for (const [k, id] of Object.entries(LISTS)) for (const x of S[k]) m.set(`${k}/${x[id]}`, x);
  return m;
}
export function assemble(recs) {
  const S = fresh();
  for (const [k, v] of Object.entries(recs)) { if (v == null) continue; const i = k.indexOf('/'); if (i < 0) S[k] = v; else S[k.slice(0, i)]?.push(v); }
  for (const k of Object.keys(LISTS)) S[k].sort((a, b) => (a.at || 0) - (b.at || 0));
  S.log.sort((a, b) => b.at - a.at); return upToDate(S);
}
