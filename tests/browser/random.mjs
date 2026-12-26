// A whole raffle through the real pages with random numbers: every number typed on the Prizes page, a random amount of names in each Purok,
// people who are not here, and numbers changed in the middle. What should happen is worked out here, without the website's own rules.
// Usage: node random.mjs [seed]     The seed is printed, so a raffle that goes wrong can be played again.
import { open, ok, done, out, S, phase, makeAdmin } from './lib.mjs';
import { madeUp } from '../names.mjs';
const seed = Number(process.argv[2]) || Math.floor(Math.random() * 1e6), t0 = Date.now(); let z = seed;
const rnd = n => { z = (z + 0x6D2B79F5) | 0; let t = Math.imul(z ^ (z >>> 15), 1 | z); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
const CATS = ['minor', 'major', 'grand'], LABEL = { minor: 'Minor Prize', major: 'Major Prize', grand: 'Grand Prize' }, P = Array.from({ length: 13 }, (_, i) => 'P' + (i + 1)), sum = o => Object.values(o).reduce((a, b) => a + b, 0), word = n => `${n} ${n === 1 ? 'name' : 'names'}`;
const x = await open({ w: 1280, h: 900, reduced: true }), p = await x.page(); p.setDefaultTimeout(6000); let at = 'start';
try {
  await p.clock.install(); const go = async ms => { await p.clock.fastForward(ms); await p.clock.runFor(40); };
  await p.goto(x.url); await p.clock.runFor(300); await makeAdmin(p); await p.waitForSelector('#nm');
  const size = Object.fromEntries(P.map(k => [k, rnd(4) ? 5 + rnd(10) : rnd(5)])), people = madeUp(14).filter((_, i) => i % 14 < size[P[Math.floor(i / 14)]]), from = new Map(people.map(a => [a.id, a.purok]));
  await p.evaluate(async list => (await import('/js/store.js')).change(S => { S.people.push(...list); }), people);
  const num = Object.fromEntries(CATS.map(c => [c, Object.fromEntries(P.map(k => [k, c === 'minor' ? rnd(5) : rnd(4)]))]));
  // worked out from the draws alone
  const taken = (s, c, k) => s.draws.filter(d => d.cat === c && from.get(d.person) === k && d.status !== 'missed').length, left = s => people.filter(a => !s.draws.some(d => d.person === a.id));
  const can = (s, c) => left(s).filter(a => taken(s, c, a.purok) < num[c][a.purok]), now = s => CATS.find(c => can(s, c).length) || '';
  const page = async k => { await p.evaluate(k => { location.hash = k; }, k); await p.waitForSelector('main.p-' + k + ' h1'); await go(150); };
  const type = async (c, k, v) => { await p.fill(`#n-${c}-${k}`, String(v)); await p.press(`#n-${c}-${k}`, 'Enter'); await p.clock.runFor(20); };
  const totals = async when => { const s = await S(p); for (const c of CATS) { const t = (await p.locator(`[data-cat=${c}] > div`).first().innerText()).replace(/\s+/g, ' ').trim(), all = sum(num[c]), given = s.draws.filter(d => d.cat === c && d.status === 'given').length, used = P.reduce((a, k) => a + taken(s, c, k), 0), want = `${LABEL[c]} ${all} in all ${given} given${all - used ? `, ${word(can(s, c).length)} can win` : ''}`; ok(t === want, `Prizes page ${when}: says "${t}", should be "${want}"`); } };
  at = 'typing 39 numbers'; await page('prizes'); for (const c of CATS) for (const k of P) await type(c, k, num[c][k]); await totals('at the start');
  await page('run'); const big = p.locator('.big .main'), tap = async l => { await go(950); await l.click(); await p.clock.runFor(40); };
  let n = 0, missed = 0, changes = 0, order = 0, counts = 0, opened = [];
  for (; n < 200; n++) {
    let s = await S(p); const c = now(s); if (!c) break;
    at = `draw ${n + 1}, ${c}`; for (let i = 0; i < 4 && !((s = await S(p)).live.phase === 'ready' && s.live.cat === c); i++) await tap(big);
    if (s.live.phase !== 'ready' || s.live.cat !== c) throw new Error(`should be ready for ${c}, is ${s.live.phase} ${s.live.cat}, the button says "${(await big.textContent()).trim()}"`);
    if (opened.at(-1) !== c) opened.push(c);
    const pool = can(s, c), why = (await p.locator('.run .why').textContent()).trim(); counts++; if (why !== `${word(pool.length)} can win the ${LABEL[c]}.`) ok(false, `draw ${n + 1}: the Run page says "${why}", should be ${pool.length} for ${c}`);
    await tap(big); await go(5100); for (let i = 0; i < 8 && !(await S(p)).live.until; i++) await go(700); s = await S(p); if (!s.live.until) throw new Error('no name was called, phase ' + s.live.phase);
    if (!pool.some(a => a.id === s.live.pick)) ok(false, `draw ${n + 1}: ${from.get(s.live.pick)} was drawn for ${c} but had no place`); else order++;
    if (rnd(8) === 0) { await tap(p.getByRole('button', { name: 'Not here' }).first()); ok(await phase(p) === 'missed', 'Not here ends as missed'); missed++; } else { await tap(big); if (await phase(p) !== 'given') throw new Error('Present did not give the prize'); }
    if (rnd(7) === 0) { // a number changes in the middle: any prize, any Purok, never below its winners
      at += ', changing a number'; s = await S(p); await page('prizes'); for (let i = 1 + rnd(3); i--;) { const c2 = CATS[rnd(3)], k = P[rnd(13)], low = taken(s, c2, k), v = rnd(6); await type(c2, k, v); num[c2][k] = Math.max(low, v); ok(await p.inputValue(`#n-${c2}-${k}`) === String(num[c2][k]), `${c2} ${k}: typed ${v} with ${low} winners, shows ${await p.inputValue(`#n-${c2}-${k}`)}`); changes++; } await totals(`after draw ${n + 1}`); await page('run');
    }
  }
  at = 'the end'; const s = await S(p), given = s.draws.filter(d => d.status === 'given'), row = c => P.map(k => given.filter(d => d.cat === c && from.get(d.person) === k).length);
  ok(!now(s), 'nobody can win anything any more'); ok(new Set(s.draws.map(d => d.person)).size === s.draws.length, 'nobody was drawn twice'); ok(order === n, `every name drawn had a place: ${order} of ${n}`);
  const free = left(s); let full = 0, dry = 0; for (const c of CATS) for (const [i, k] of P.entries()) { const got = row(c)[i]; if (got === num[c][k]) full++; else { ok(got < num[c][k] && !free.some(a => a.purok === k), `${c} ${k}: ${got} winners, the number is ${num[c][k]}, and ${free.filter(a => a.purok === k).length} names are left`); dry++; } }
  ok(full + dry === 39, 'all 39 numbers checked'); await page('prizes'); await totals('at the end'); await page('run'); for (let i = 0; i < 3 && await phase(p) !== 'standby'; i++) await tap(big); await p.screenshot({ path: `${out}random-${seed}.png` });
  ok(await p.getByRole('button', { name: /general draw/i }).first().isEnabled(), 'General draw is open at the end');
  console.log(`  seed ${seed}: ${people.length} names (${P.map(k => size[k]).join(' ')})\n  numbers ${CATS.map(c => `${c} ${P.map(k => num[c][k]).join(' ')}`).join(' | ')}\n  winners ${CATS.map(c => `${c} ${row(c).join(' ')}`).join(' | ')}\n  ${n} draws, ${given.length} given, ${missed} not here, ${changes} numbers changed in the middle; ${full} of 39 exactly right, ${dry} ran out of names; rounds: ${opened.join(', ')}`);
} catch (e) { ok(false, `seed ${seed} stopped at "${at}": ${e.message.split('\n').slice(0, 3).join(' | ')}`); await p.screenshot({ path: `${out}random-${seed}-stopped.png` }).catch(() => {}); }
await x.close(); done(`random raffle, seed ${seed}, ${((Date.now() - t0) / 1000).toFixed(0)} s`, x);
