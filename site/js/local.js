// Saves in this browser only. This is what the practice copy uses: nothing here is shared with another device.
import { uid, TAB, fresh, hashPin, NOMATCH, TAKEN } from './base.js';
import { upToDate } from './rules.js';
export { uid, TAB, fresh, hashPin };
const KEY = 'yes2026:v2';
let S, blocked = false, unsaved = false; // blocked: this browser never lets us save. unsaved: the last save failed, the next change tries again
const subs = new Set();
const bc = typeof BroadcastChannel === 'function' ? new BroadcastChannel(KEY) : null;
const parse = t => { try { const s = JSON.parse(t); return s?.event && Array.isArray(s.people) ? upToDate(s) : null; } catch { return null; } };
function read() {
  let t; try { t = localStorage.getItem(KEY); } catch { blocked = true; return null; }
  if (!t) return null; const s = parse(t) || parse(localStorage.getItem(KEY + ':copy')); if (s) return s;
  try { localStorage.setItem(KEY + ':damaged', t); } catch {} return { ...fresh(), damaged: true };
}
function write() {
  if (blocked) return; S.rev = (S.rev || 0) + 1; // rev: which copy is newer
  try { const t = JSON.stringify(S); localStorage.setItem(KEY, t); unsaved = false; bc?.postMessage(TAB); try { localStorage.setItem(KEY + ':copy', t); } catch {} } catch { unsaved = true; bc?.postMessage({ full: S }); } // the storage is full: hand the other windows a copy, so the raffle screen keeps up
}
S = read() || fresh();
if (!blocked && !localStorage.getItem(KEY)) write();
const tell = () => subs.forEach(f => f(S));
const newer = s => (s.rev || 0) > (S.rev || 0);
const other = () => { const n = blocked ? null : read(); if (n && (!unsaved || newer(n))) { S = n; unsaved = false; tell(); } };
bc?.addEventListener('message', e => { const s = e.data?.full; if (!s) other(); else if (!blocked && newer(s)) { S = s; unsaved = true; tell(); } });
addEventListener('storage', e => e.key === KEY && other());

export const get = () => S;
export const isTemporary = () => blocked || unsaved;
export const subscribe = f => { subs.add(f); return () => subs.delete(f); };
// Every change goes through here: read the newest copy, change it, save it, tell every page.
export function change(fn, note) {
  const newest = blocked || unsaved ? null : read();
  if (newest) S = newest;
  const out = fn(S);
  if (typeof note === 'function') note = note(S);
  if (note) { S.log.unshift({ at: Date.now(), who: me()?.name || 'Raffle', what: note }); S.log.length = Math.min(S.log.length, 2000); }
  write(); tell();
  return out;
}
export function replaceAll(next) { next.rev = Math.max(next.rev || 0, S.rev || 0); S = next; write(); tell(); }

let meUser = null;
try { meUser = sessionStorage.getItem(KEY + ':me'); } catch {}
export const me = () => S.team.find(t => t.user === meUser) || null;
export function setMe(u) { meUser = u; try { u ? sessionStorage.setItem(KEY + ':me', u) : sessionStorage.removeItem(KEY + ':me'); } catch {} tell(); }
export const isAdmin = () => me()?.role === 'Admin';

/* ---- signing in and the team. Each one gives back '' or the reason it was refused. ---- */
export async function signIn(user, pin) { const hash = await hashPin(user, pin), t = S.team.find(t => t.user === user); if (!t || t.pin !== hash) return NOMATCH; setMe(t.user); return ''; }
export async function firstAdmin({ name, user, pin }) {
  const hash = await hashPin(user, pin);
  const made = change(S => { delete S.damaged; if (S.team.length) return false; S.team.push({ user, name, role: 'Admin', pin: hash }); return true; }, `Made the first Admin sign-in, ${name}`);
  if (made) setMe(user); return made ? '' : 'An Admin sign-in was already made. Sign in with it.';
}
export async function addMember({ name, user, role, pin }) {
  const hash = await hashPin(user, pin);
  return change(S => { if (!isAdmin() || S.team.some(t => t.user === user)) return false; S.team.push({ user, name, role, pin: hash }); return true; }, () => `Added ${name} as ${role}`) ? '' : TAKEN;
}
export async function newPin(t, pin) { const hash = await hashPin(t.user, pin); change(S => { const x = S.team.find(x => x.user === t.user); if (x) x.pin = hash; }, 'New PIN for ' + t.name); return ''; }
export async function removeMember(t) { change(S => { if (isAdmin() && t.user !== me().user) S.team = S.team.filter(x => x.user !== t.user); }, 'Removed ' + t.name + ' from the team'); return ''; }
export async function wipe() { replaceAll(fresh()); setMe(null); return ''; }
export const signOut = () => setMe(null);

/* ---- only the online database has these ---- */
export const online = false, here = () => true, watched = () => false, present = () => {}, ask = async () => '', asks = () => [], reply = () => {}, net = () => null, atDoor = () => null, unsent = () => false, takeDesk = () => {}, forget = () => {}, owner = () => false;
