// What both ways of saving share: this browser only (local.js) and the online database (net.js).
import { defaultPrizes } from './rules.js';
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
export const TAB = uid();
export const hashPin = async (user, pin) => {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('yes2026|' + user.toLowerCase() + '|' + pin));
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
};
export const NOMATCH = 'That username and PIN do not match.', TAKEN = 'That username is taken.';
export const fresh = () => ({
  v: 2,
  event: { name: 'Year-End Socializing', short: 'YES 2026', secs: 20, fx: true, voice: true, vol: 70, closed: false },
  people: [], prizes: defaultPrizes(), draws: [], log: [],
  team: [], // { user, name, role: 'Admin' | 'Encoder', pin }
  live: { phase: 'standby' },
});
