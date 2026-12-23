// The rules of the raffle. No page, storage or drawing code in here, so every rule can be tested on its own.
export const PUROKS = Array.from({ length: 13 }, (_, i) => 'P' + (i + 1));
export const GROUPS = ['BUK', 'KAD', 'BIN', 'PNK'];
export const ROUNDS = ['minor', 'major', 'grand']; // drawn in this order; the next one opens when the one before it is finished
export const EXTRAS = ['wild', 'general']; // open after the last round
const each = (keys, n) => Object.fromEntries(keys.map(k => [k, typeof n === 'function' ? n(k) : n]));

// count: how many times each Purok or Group can win that prize. Every Purok wins twice in Minor and twice in Major.
export const defaultPrizes = () => [
  { id: 'minor', label: 'Minor Prize', by: 'purok', count: each(PUROKS, 2) },
  { id: 'major', label: 'Major Prize', by: 'purok', count: each(PUROKS, 2) },
  { id: 'grand', label: 'Grand Prize', by: 'group', count: each(GROUPS, k => (k === 'BUK' ? 4 : 3)) },
  { id: 'wild', label: 'Wild Card', by: 'back', count: { all: 1 } },
  { id: 'general', label: 'General draw', by: 'all', count: null },
];

// Secure and even: throws away the few values that would favour the first names.
export function pickIndex(n) {
  if (!(n > 0)) throw new Error('Nobody to pick from');
  const u = new Uint32Array(1), top = 2 ** 32 - (2 ** 32 % n);
  do crypto.getRandomValues(u); while (u[0] >= top);
  return u[0] % n;
}

export const cleanName = s => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim();
export const sameKey = s => cleanName(s).toLocaleLowerCase('en').replace(/[.,'’-]/g, ' ').replace(/\s+/g, ' ').trim();
export const findSame = (S, name, exceptId) => S.people.find(p => p.id !== exceptId && sameKey(p.name) === sameKey(name));

export const prize = (S, cat) => S.prizes.find(p => p.id === cat);
export const personById = (S, id) => S.people.find(p => p.id === id);
export const keyOf = (S, cat, person) => ({ purok: person.purok, group: person.group })[prize(S, cat).by] || 'all'; // whose place this person would take
export const purokName = k => 'Purok ' + k.slice(1);

// in | called | won | missed | back | out
export function stateMap(S) {
  const m = new Map(S.people.map(p => [p.id, 'in']));
  for (const d of S.draws) {
    const now = m.get(d.person);
    if (now === undefined || now === 'won') continue;
    if (d.status === 'given') m.set(d.person, 'won');
    else if (d.status === 'called') m.set(d.person, 'called');
    else if (d.cat === 'wild') m.set(d.person, 'out');
    else if (now !== 'out') m.set(d.person, d.back ? 'back' : 'missed');
  }
  return m;
}

// A missed draw gives its place back, so the same Purok still gets its two winners.
export const filled = (S, cat, key) => S.draws.filter(d => d.cat === cat && d.key === key && d.status !== 'missed').length;
export const total = (S, cat, key) => { const p = prize(S, cat); return p.count ? p.count[key] ?? 0 : Infinity; };
export const openSlots = (S, cat, key) => Math.max(0, total(S, cat, key) - filled(S, cat, key));

// Everyone who can win this prize right now. One name is one chance, whichever Purok it is from.
export function pool(S, cat, states = stateMap(S)) {
  const want = prize(S, cat).by === 'back' ? 'back' : 'in', open = new Map();
  const has = k => { if (!open.has(k)) open.set(k, openSlots(S, cat, k) > 0); return open.get(k); };
  return S.people.filter(p => states.get(p.id) === want && has(keyOf(S, cat, p)));
}

// The round being drawn now. Empty when Minor, Major and Grand are all finished.
export const current = (S, states = stateMap(S)) => ROUNDS.find(c => pool(S, c, states).length) || '';

// Why this prize can't be drawn, in words an Admin can act on. Empty when it can.
export function blocked(S, cat) {
  const now = current(S), p = prize(S, cat);
  if (ROUNDS.includes(cat)) { if (cat === now) return ''; return pool(S, cat).length ? `Finish the ${prize(S, now).label} first.` : `The ${p.label} is finished.`; }
  if (now) return `Opens when the ${prize(S, ROUNDS.at(-1)).label} is finished.`;
  if (!Object.keys(p.count || { all: 1 }).some(k => openSlots(S, cat, k))) return `The ${p.label} has been drawn.`;
  return pool(S, cat).length ? '' : cat === 'wild' ? 'Nobody has been marked as back in the hall.' : 'Nobody is left to draw.';
}

// Numbers for the team side. stuck: places that can't be filled, because that Purok or Group has nobody left.
export function progress(S, cat, states = stateMap(S)) {
  const p = prize(S, cat), mine = S.draws.filter(d => d.cat === cat), given = mine.filter(d => d.status === 'given').length, called = mine.filter(d => d.status === 'called').length;
  if (!p.count) return { given, called, total: null, left: null, stuck: [] };
  const keys = Object.keys(p.count), can = new Set(pool(S, cat, states).map(x => keyOf(S, cat, x)));
  return { given, called, total: keys.reduce((a, k) => a + p.count[k], 0), left: keys.reduce((a, k) => a + openSlots(S, cat, k), 0), stuck: keys.filter(k => openSlots(S, cat, k) && !can.has(k)) };
}

// Puroks with too few names to win everything they are due, so an Admin knows before the raffle starts.
export const short = S => PUROKS.map(k => ({ purok: k, have: S.people.filter(p => p.purok === k).length, need: total(S, 'minor', k) + total(S, 'major', k) })).filter(x => x.have < x.need);
// The same, in words for an Admin, as a list of lines.
export function shortText(S) {
  const s = S.people.length ? short(S) : [];
  if (s.length <= 3) return s.map(x => `${x.purok} has ${x.have ? x.have + (x.have === 1 ? ' name' : ' names') : 'no names'} and needs ${x.need} to win every Minor and Major Prize.`);
  const needs = new Set(s.map(x => x.need)), each = needs.size === 1 ? ` Each needs ${s[0].need}.` : '';
  if (s.length === PUROKS.length) return [`No Purok has enough names yet to win every Minor and Major Prize.${each}`];
  return [`${s.length} Puroks have fewer names than they need to win every Minor and Major Prize: ${s.map(x => x.purok).join(', ')}.${each}`];
}
