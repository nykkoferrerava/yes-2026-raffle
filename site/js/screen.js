// The raffle screen: turns the saved state into what the stage needs, and keeps the captions under the picture.
// The winner's name goes to the picture only. Nothing about it is put in the page until the wall has stopped.
import * as R from './rules.js';
import { get, subscribe, here } from './store.js';
import { mount, hardware } from './stage.js';

const SHOWN = ['called', 'given', 'missed'];
// What the wall shows at this moment. A spin can be known a moment before it starts, so that every screen starts together. And a screen
// that only watches doesn't wait to be told that five seconds have gone: it calls the name when the wall stops, like the raffle device.
// A start further away than that means this computer's clock was changed.
function due(L) {
  if (L.phase !== 'run') return L.phase; const t = Date.now();
  return t < L.at && L.at - t < 2500 ? 'ready' : !here() && t >= L.at + L.land ? 'called' : 'run';
}
export function model(S) {
  const L = S.live, now = due(L), m = { phase: now === 'called' && L.phase === 'run' && !R.pool(S, L.cat).some(p => p.id === L.pick) ? 'run' : now, cat: L.cat || '', draw: L.draw || '', at: L.at || 0, land: L.land || 5000, until: L.until || 0, early: !!L.early, secs: L.secs || S.event.secs, short: S.event.short, event: S.event.name, names: [], count: 0, any: S.people.length > 0 };
  if (m.phase === 'standby') { const st = R.stateMap(S); m.count = S.people.filter(p => st.get(p.id) === 'in').length; }
  else if (m.phase === 'ready' || m.phase === 'run') {
    m.names = R.pool(S, L.cat).map(p => p.name); m.count = m.names.length;
    if (m.phase === 'run') m.win = R.personById(S, L.pick)?.name || '';
  } else if (SHOWN.includes(m.phase)) { const w = R.personById(S, L.pick) || {}; m.name = w.name || ''; m.from = w.purok ? `${R.purokName(w.purok)}, ${w.group}` : ''; }
  return m;
}
const el = (c, t) => { const d = document.createElement('div'); d.className = c; if (t) d.textContent = t; return d; };
const names = n => n.toLocaleString('en') + (n === 1 ? ' name' : ' names');

export function createScreen(host, { small = false } = {}) {
  host.classList.add('screen'); if (small) host.classList.add('small');
  const pic = el('pic'), words = el('words'); host.append(pic, words); words.setAttribute('aria-live', 'polite');
  let art = null, m = null, raf = 0, dead = false, W = 0, H = 0;
  const left = () => (m.phase !== 'called' || !m.until ? 1 : Math.max(0, Math.min(1, (m.until - Date.now()) / 1000 / m.secs)));
  function build(flat) {
    art?.dispose(); pic.replaceChildren(); art = null;
    if (!flat && hardware()) try { art = mount(pic, { lost: () => !dead && build(true) }); } catch (e) { console.warn('The stage is drawn flat on this computer.', e.message); pic.replaceChildren(); }
    art ||= mount(pic, { flat: true });
    host.dataset.picture = art.flat ? 'flat' : 'stage';
    W = H = 0; if (m) art.set(m, true); size();
  }
  // Draws at once after a new size, so going full screen never shows an empty picture.
  function size() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    const tall = h > w * 1.1, u = tall ? w / 90 : Math.min(w / 160, h / 90);
    host.classList.toggle('tall', tall); host.style.setProperty('--u', u + 'px');
    if (w === W && h === H) return; W = w; H = h;
    art?.resize(w, h, Math.min(devicePixelRatio || 1, Math.max(1, 1920 / w), 2), u, tall);
    if (m) art?.frame(left());
  }
  function say() {
    host.dataset.phase = m.phase; words.replaceChildren(); const add = (c, t) => t && words.append(el(c, t));
    if (m.phase === 'standby') add('w-count', m.any ? names(m.count) + ' in the draw' : '');
    else if (m.phase === 'ready' || m.phase === 'run') add('w-count', names(m.count) + ' in this draw');
    else {
      const who = el('w-who'); who.append(el('w-name', m.name), el('w-from', m.from)); words.append(who);
      if (m.phase === 'called') { const t = el('w-time'); t.append(el('w-come', 'Please come forward'), el('w-secs')); words.append(t); clock(); }
      else add('w-done', m.phase === 'given' ? 'Congratulations' : m.early ? 'Not here' : "Time's up");
    }
  }
  function clock() { const s = words.querySelector('.w-secs'); if (!s) return; const t = String(m.until ? Math.max(0, Math.ceil((m.until - Date.now()) / 1000)) : m.secs); if (s.textContent !== t) s.textContent = t; }
  function update() {
    const next = model(get()), key = o => o && [o.phase, o.draw, o.cat, o.count, o.until, o.secs, o.name, o.from, o.win, o.event, o.short, o.any, o.names.join('\n')].join('|');
    const changed = key(next) !== key(m), first = !m; m = next; if (!changed) return; art?.set(m, first); say(); art?.frame(left());
  }
  const loop = () => { raf = requestAnimationFrame(loop); if (!art || !host.clientWidth) return; if (host.clientWidth !== W || host.clientHeight !== H) size(); if (m && due(get().live) !== m.phase) update(); clock(); art.frame(left()); };
  // the screen this is on must not go dark in the middle of the raffle
  let lock = null; const awake = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then(l => { if (dead) l.release(); else lock = l; }, () => {}); };
  document.addEventListener('visibilitychange', awake); awake();
  const ro = new ResizeObserver(size); ro.observe(host);
  const off = subscribe(update); update(); build(false); raf = requestAnimationFrame(loop);
  // The condensed letters arrive a moment after the page. Draw again once they are here.
  Promise.all([600, 800, 900].map(w => document.fonts?.load(`${w} 100px "Sofia Cond"`, 'AñŁ'))).then(() => !dead && art?.repaint(), () => {});
  return { size, probe: () => art?.probe(), destroy() { dead = true; document.removeEventListener('visibilitychange', awake); lock?.release().catch(() => {}); cancelAnimationFrame(raf); off(); ro.disconnect(); art?.dispose(); host.replaceChildren(); host.classList.remove('screen', 'small', 'tall'); } };
}
