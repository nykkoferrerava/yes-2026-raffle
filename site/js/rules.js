// The rules of the raffle. No page, storage or drawing code in here, so every rule can be tested on its own.
export const PUROKS = Array.from({ length: 13 }, (_, i) => 'P' + (i + 1));
export const GROUPS = ['BUK', 'KAD', 'BIN', 'PNK'];
export const ROUNDS = ['minor', 'major', 'grand']; // drawn in this order; the next one opens when the one before it is finished
export const EXTRAS = ['wild', 'general']; // open after the last round
const each = (keys, n) => Object.fromEntries(keys.map(k => [k, typeof n === 'function' ? n(k) : n]));
export const MOST = 50; // the highest number for one Purok

// count: how many times each Purok can win that prize. Every Purok wins twice in Minor, twice in Major and once in Grand, until an Admin changes a number.
export const defaultPrizes = () => [
  { id: 'minor', label: 'Minor Prize', by: 'purok', count: each(PUROKS, 2) },
  { id: 'major', label: 'Major Prize', by: 'purok', count: each(PUROKS, 2) },
  { id: 'grand', label: 'Grand Prize', by: 'purok', count: each(PUROKS, 1) },
  { id: 'wild', label: 'Wild Card', by: 'back', count: { all: 1 } },
  { id: 'general', label: 'General draw', by: 'all', count: null },
];

// The numbers as saved, made safe to use. Only the counts are taken from them: who a prize goes by is decided here, so numbers saved when the
// Grand Prize went by Group become one for each Purok. Two devices can cross each other, one lowering a number while the other draws, so a
// number is never read as lower than the winners that Purok has already.
export function prizesFrom(saved, draws = []) {
  const list = Array.isArray(saved) ? saved : [];
  return defaultPrizes().map(p => {
    if (!p.count) return p; const was = list.find(x => x?.id === p.id)?.count, won = {};
    for (const d of draws) if (d.cat === p.id && d.status !== 'missed') won[d.key] = (won[d.key] || 0) + 1;
    return { ...p, count: each(Object.keys(p.count), k => Math.max(won[k] || 0, Number.isInteger(was?.[k]) && was[k] >= 0 && was[k] <= MOST ? was[k] : p.count[k])) };
  });
}

// Everything saved before the Grand Prize went by Purok, brought up to date: its winners take their Purok's place.
export function upToDate(S) {
  for (const d of S.draws) if (d.cat === 'grand' && !PUROKS.includes(d.key)) d.key = personById(S, d.person)?.purok || d.key;
  S.prizes = prizesFrom(S.prizes, S.draws); return S;
}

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
export const keyOf = (S, cat, person) => (prize(S, cat).by === 'purok' ? person.purok : 'all'); // whose place this person would take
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

// A missed draw gives its place back, so the same Purok still gets all its winners.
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

// Numbers for the team side. stuck: places that can't be filled, because that Purok has nobody left.
export function progress(S, cat, states = stateMap(S)) {
  const p = prize(S, cat), mine = S.draws.filter(d => d.cat === cat), given = mine.filter(d => d.status === 'given').length, called = mine.filter(d => d.status === 'called').length;
  if (!p.count) return { given, called, total: null, left: null, stuck: [] };
  const keys = Object.keys(p.count), can = new Set(pool(S, cat, states).map(x => keyOf(S, cat, x)));
  return { given, called, total: keys.reduce((a, k) => a + p.count[k], 0), left: keys.reduce((a, k) => a + openSlots(S, cat, k), 0), stuck: keys.filter(k => openSlots(S, cat, k) && !can.has(k)) };
}

// Puroks with too few names to win everything they are due, so an Admin knows before the raffle starts.
export const short = S => PUROKS.map(k => ({ purok: k, have: S.people.filter(p => p.purok === k).length, need: ROUNDS.reduce((n, cat) => n + total(S, cat, k), 0) })).filter(x => x.have < x.need);
const EVERY = 'every Minor, Major and Grand Prize';
export const shortLine = x => `${x.purok} has ${x.have ? x.have + (x.have === 1 ? ' name' : ' names') : 'no names'} and needs ${x.need} to win ${EVERY}.`;
// The same, in words for an Admin, as a list of lines.
export function shortText(S) {
  const s = S.people.length ? short(S) : [];
  if (s.length <= 3) return s.map(shortLine);
  const needs = new Set(s.map(x => x.need)), each = needs.size === 1 ? ` Each needs ${s[0].need}.` : '';
  if (s.length === PUROKS.length) return [`No Purok has enough names yet to win ${EVERY}.${each}`];
  return [`${s.length} Puroks have fewer names than they need to win ${EVERY}: ${s.map(x => x.purok).join(', ')}.${each}`];
}
