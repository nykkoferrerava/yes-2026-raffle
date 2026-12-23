// The television stage: a curved LED wall in a truss frame, a polished floor, light blades that go out as the time runs down.
// The wall is painted on a flat canvas first. With a graphics card it is hung in the 3D studio; without one it is shown as it is.
import * as T from '../vendor/three.js';
import { bestLines, measure } from './lines.js';
import { travel } from './spin.js';
const TICKS = 60; // names the sound ticks for in one spin; the pointers and the lights step with it
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = u => { const x = clamp(u); return x * x * (3 - 2 * x); }, easeOut = u => 1 - Math.pow(1 - clamp(u), 3);
const font = (s, w = 800) => `${w} ${s}px "Sofia Cond","Sofia Sans",sans-serif`;
const WHITE = '#fff', INK = '#0b0e18';
// The colours of the show. Neighbours in this order always differ clearly. Each has the lettering that reads best on it.
const SHOW = [['#1f5cff', WHITE], ['#ff8a14', INK], ['#e0207c', WHITE], ['#14b4ee', INK], ['#7a35ea', WHITE], ['#ffc928', INK]], N = SHOW.length;
// The colour a draw lands in. It comes from the draw, not from the person, so it says nothing about who it will be.
const hueOf = draw => { let h = 7; for (const c of draw || '') h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % N; };
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Is there a real graphics card? A browser that would have to draw 3D on the processor says no.
let can;
export function hardware() {
  if (can === undefined) try { const x = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); can = !!x; x?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { can = false; }
  return can;
}
// A shuffle that comes out the same for the same draw, so a reload half way shows the same names passing.
function shuffled(list, seed) {
  let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => { h = (h + 0x6d2b79f5) >>> 0; let t = Math.imul(h ^ (h >>> 15), h | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// When each name appears if motion is turned down: quick at first, then slower, the winner at the very end.
const CALM = (() => { const r = 1.12, n = 15, first = (r - 1) / (r ** n - 1), out = [0]; for (let i = 0; i < n; i++) out.push(out[i] + first * r ** i); out[n] = 1; return out; })();

/* ------------------------------------------------ what is on the wall ------------------------------------------------ */
function painter() {
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  let W = 2304, H = 720, ROWS = 5, RH = 144, F = 118, k = 1, m = { phase: 'standby', names: [] }, rows = [], plan = null, calm = null, since = 0, drift = 0, last = 0, dirty = true, big = null, flat = false;
  const probe = { off: null, shown: '' };
  const width = measure('800 $ "Sofia Cond","Sofia Sans",sans-serif');
  // Every name is treated the same: one too wide for the wall is set smaller, winner or not.
  const item = t => { const up = t.toLocaleUpperCase('en'), w = width(up) * F, s = Math.min(1, W * .9 / w); return { t: up, s, w: w * s }; };
  const gap = () => F * .85;
  const after = (...near) => { let c = (near[0] + 1) % N; while (near.includes(c)) c = (c + 1) % N; return c; }; // the next colour, never the same as a neighbour

  function loops() { // rows that go round and round, for Ready and for the rows beside the middle one
    const seed = m.draw || m.cat || 'ready', list = shuffled(m.names.length ? m.names : [m.short || ''], seed);
    const share = list.length >= ROWS * 8; // with enough names every row has its own, so nobody is on the wall twice
    rows = Array.from({ length: ROWS }, (_, r) => {
      const mine = share ? list.filter((_, i) => i % ROWS === r) : list, seq = []; let x = 0, i = share ? 0 : Math.floor(list.length * r / ROWS);
      while (seq.length < Math.min(60, mine.length) || x < W * (share ? 1.2 : 1.6)) { const s = item(mine[i++ % mine.length]); seq.push({ ...s, x, c: (seq.length + r * 2) % N }); x += s.w + gap(); }
      if (seq.length > 2 && seq.at(-1).c === seq[0].c) seq.at(-1).c = after(seq.at(-2).c, seq[0].c);
      return { mine, seq, len: x, off: (r * 0.37 % 1) * x, dir: r % 2 ? -1 : 1 };
    });
  }
  const mid = () => (ROWS - 1) / 2;
  function aim() { // the middle row: what is on it now, then more names, then the winner a fixed distance ahead
    const M = rows[mid()], seq = [];
    for (const s of M.seq) for (const add of [-M.len, 0, M.len]) { const x = s.x + add - M.off; if (x + s.w > -W * .1 && x < W * 1.05) seq.push({ ...s, x }); }
    seq.sort((a, b) => a.x - b.x);
    const inPool = new Set(m.names), going = M.mine.filter(t => inPool.has(t)), onWall = new Set(seq.map(s => s.t)), big = t => t.toLocaleUpperCase('en');
    // The winner passes like everybody else. Left out, a short list would give them away: the one name that never goes by.
    const mixed = shuffled(going.length ? going : [m.win], m.draw + 'mid'), list = [...mixed.filter(t => !onWall.has(big(t))), ...mixed.filter(t => onWall.has(big(t)))]; // names not on the wall yet come first
    let x = seq.length ? seq.at(-1).x + seq.at(-1).w + gap() : 0, i = 0, n = seq.filter(s => s.x > W / 2).length;
    const add = () => { const s = item(list[i++ % list.length]); seq.push({ ...s, x, c: ((seq.at(-1)?.c ?? 0) + 1) % N }); x += s.w + gap(); };
    while (x < W * 1.2 || x - W / 2 < W * 5 || (n < 22 && x - W / 2 < W * 8.5)) { add(); n++; }
    const same = big(m.win), rest = list.filter(t => t !== m.win).length, near = Math.min(2, rest); // but never right beside the place it stops, where the name would show twice
    while (near && seq.slice(-near).some(s => s.t === same)) add();
    const win = { ...item(m.win), x, c: hueOf(m.draw), win: true }; if (seq.at(-1)?.c === win.c) seq.at(-1).c = after(win.c, seq.at(-2)?.c); seq.push(win); x += win.w + gap();
    const D = win.x + win.w / 2 - W / 2;
    while (x < D + W * 1.2) { if (rest && list[i % list.length] === m.win) i++; add(); }
    plan = { seq, D, win };
    const last = CALM.length - 1, skip = rest && list[(last - 1) % list.length] === m.win ? 1 : 0;
    calm = CALM.map((_, j) => (j === last ? win : { ...item(list[(j + skip) % list.length]), c: (win.c + last - j) % N }));
    probe.row = seq.slice(0, seq.indexOf(win) + 1).map(s => s.t); probe.calm = calm.map(s => s.t);
  }
  const u = () => clamp((Date.now() - m.at) / m.land); // how much of the five seconds has gone, by the clock

  function tile(x, y, w, h, c, alpha = 1) { g.globalAlpha = alpha; g.fillStyle = SHOW[c][0]; g.fillRect(x, y, w, h); }
  const lift = (c, alpha) => (alpha < 1 && SHOW[c][1] === INK ? Math.min(1, alpha * 1.36) : alpha);
  function words(list, off, r, alpha, blur) { // names on their coloured tiles
    const y = baseline(r), slit = RH * .07, side = (gap() - slit) / 2;
    for (const s of list) {
      const x = s.x - off; if (x - side >= W || x + s.w + side + blur <= 0 || alpha <= .004) continue;
      tile(x - side, RH * r + slit / 2, s.w + side * 2, RH - slit, s.c, lift(s.c, alpha));
      g.font = font(F * .82 * s.s); g.fillStyle = SHOW[s.c][1];
      // a smear as long as the distance covered in one picture, so fast names streak instead of doubling
      const n = Math.min(6, 1 + Math.floor(blur / 12)); g.globalAlpha = Math.min(1, alpha * 1.5) * (n === 1 ? 1 : Math.min(1, 1.7 / n));
      for (let i = n - 1; i >= 0; i--) g.fillText(s.t, x + s.w * .09 + (n === 1 ? 0 : blur * .45 * i / n), y);
    }
  }
  const baseline = r => RH * r + RH / 2 + F * .82 * .345;
  function loopRow(R, r, off, alpha, blur) { const o = ((off % R.len) + R.len) % R.len; for (const add of [0, R.len, -R.len]) words(R.seq, o - add, r, alpha, blur); }
  const GROW = .8; // how much larger the middle row gets as it slows, so the back of the hall can read the last names go by
  const grown = (z, f) => { g.save(); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2); f(); g.restore(); };
  function marks(a, z, flick = 0) { // two pointers over and under the middle row, well clear of the letters; they kick with each tick
    if (a <= .01) return; g.globalAlpha = a; g.fillStyle = WHITE; const s = RH * (.24 + .05 * flick), far = RH * (.62 * z + .06);
    for (const d of [1, -1]) { const y = H / 2 - d * far; g.beginPath(); g.moveTo(W / 2 - s, y - d * s); g.lineTo(W / 2 + s, y - d * s); g.lineTo(W / 2, y); g.fill(); }
  }

  function layout(name) { // the name as large as the wall allows
    const up = name.toLocaleUpperCase('en'), heavy = measure('900 $ "Sofia Cond","Sofia Sans",sans-serif');
    const N = bestLines(up, W * .9, H * .9, .88, heavy, H > W * .5 ? 5 : 4), s = Math.min(N.size, H * .7), lh = s * .88;
    const wide = Math.max(...N.lines.map(heavy)) * s, y0 = H / 2 - (N.lines.length - 1) * lh / 2 + s * .345;
    return { lines: N.lines, s, lh, y0, box: [W / 2 - wide / 2, y0 - s * .9, W / 2 + wide / 2, y0 + (N.lines.length - 1) * lh + s * .24] };
  }
  function drawName(B, scale, alpha, ink, shade) {
    g.save(); g.translate(W / 2, H / 2); g.scale(scale, scale); g.translate(-W / 2, -H / 2); g.textAlign = 'center'; g.font = font(B.s, 900); g.globalAlpha = alpha; g.fillStyle = ink; if (shade) { g.shadowColor = 'rgba(4,6,14,.85)'; g.shadowBlur = B.s * .16 * k; }
    B.lines.forEach((l, i) => g.fillText(l, W / 2, B.y0 + i * B.lh)); g.restore();
  }
  function heading() {
    const t = (m.short || '').toLocaleUpperCase('en'), e = m.event || '', heavy = measure('900 $ "Sofia Cond","Sofia Sans",sans-serif'), light = measure('600 $ "Sofia Cond","Sofia Sans",sans-serif');
    const A = bestLines(t, W * .86, H * (e ? .55 : .7), .9, heavy, 2), a = Math.min(A.size, H * .56);
    const B = e ? bestLines(e, W * .8, H * .26, 1, light, 3) : { lines: [], size: 0 }, b = Math.min(B.size, H * .17, a * .42);
    const h = a * .74 * A.lines.length + a * .16 * (A.lines.length - 1) + (e ? a * .16 + b * B.lines.length * 1.02 : 0); let y = (H - h) / 2 + a * .72;
    g.textAlign = 'center'; g.globalAlpha = 1; g.fillStyle = WHITE; g.shadowColor = 'rgba(4,6,14,.85)'; g.shadowBlur = a * .17 * k; g.font = font(a, 900); A.lines.forEach(l => { g.fillText(l, W / 2, y); y += a * .9; });
    y += -a * .9 + a * .16 + b * .92; g.font = font(b, 600); B.lines.forEach(l => { g.fillText(l, W / 2, y); y += b * 1.02; });
    g.shadowBlur = 0; g.shadowColor = 'transparent'; probe.shown = ''; big = { box: [W * .07, (H - h) / 2, W * .93, (H + h) / 2] };
  }

  const REST = .62; // the rows above and below the middle one; tiles with dark letters stay a little brighter so they can be read
  function bars(light) { // the backdrop of the flat picture: slanted bars in every colour, dark enough for white letters
    const w = W / 7, lean = H * .35; g.globalAlpha = light;
    for (let i = -2; i < 9; i++) { g.fillStyle = SHOW[(i + N * 2) % N][0]; g.beginPath(); g.moveTo(i * w + lean, 0); g.lineTo((i + 1) * w + lean + 1, 0); g.lineTo((i + 1) * w - lean + 1, H); g.lineTo(i * w - lean, H); g.fill(); }
    g.globalAlpha = 1;
  }

  // Draws the wall if anything on it has changed. Gives true when it did.
  function paint(now) {
    const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
    const p = m.phase, age = (now - since) / 1000, moving = (p === 'ready' && !still.matches) || p === 'run' || (p === 'called' && age < .8);
    if (!moving && !dirty) return false; dirty = false;
    g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    // where nothing is painted the wall's own moving backdrop shows; the flat picture has none, so it gets still bars
    g.clearRect(0, 0, W, H); probe.off = null;
    if (flat || p === 'ready' || p === 'run') { g.fillStyle = '#03050c'; g.fillRect(0, 0, W, H); }
    if (flat && (p === 'standby' || p === 'given')) bars(p === 'given' ? .8 : .62);
    if (p === 'standby') heading();
    else if (p === 'ready') {
      drift += dt; big = null; probe.shown = '';
      if (still.matches) { g.textAlign = 'left'; rows.forEach((R, r) => loopRow(R, r, R.off, r === mid() ? 1 : REST, 0)); }
      else rows.forEach((R, r) => { R.off = (((R.off + R.dir * dt * (r === mid() ? 60 : 38)) % R.len) + R.len) % R.len; loopRow(R, r, R.off, r === mid() ? 1 : REST, 0); });
    } else if (p === 'run') {
      big = null; probe.shown = '';
      const x = u();
      if (still.matches) {
        let i = 0; while (i < CALM.length - 1 && x >= CALM[i + 1]) i++;
        const a = x >= 1 ? 1 : clamp((x - CALM[i]) * m.land / Math.min(220, (CALM[i + 1] - CALM[i]) * m.land * .6));
        const one = (s, al) => { const z = Math.min(F * 2.1, W * .86 / width(s.t)); tile(0, 0, W, H, s.c, al); g.fillStyle = SHOW[s.c][1]; g.font = font(z); g.textAlign = 'center'; g.fillText(s.t, W / 2, H / 2 + z * .34); }; // one name at a time, so it can be large
        if (i && a < 1) one(calm[i - 1], 1 - a); one(calm[i], a); if (x >= 1) probe.off = 0;
      } else {
        const t = travel(x), was = travel(x - 16 / m.land), dim = smooth((x - .68) / .2);
        rows.forEach((R, r) => { if (r === mid()) return; const d = W * (4 + (r % 3) * .8) * R.dir; loopRow(R, r, R.off + d * t, REST * (1 - dim), Math.abs(d * (t - was))); });
        const off = plan.D * t, z = 1 + GROW * dim; grown(z, () => words(plan.seq, off, mid(), 1, plan.D * (t - was)));
        probe.off = plan.win.x - off + plan.win.w / 2 - W / 2;
        marks(dim, z, x < 1 ? Math.max(0, 1 - ((t * TICKS) % 1) * 2.5) : 0);
      }
    } else {
      const B = layout(m.name || ''), e = still.matches || p !== 'called' ? 1 : easeOut(age / .6), // the name grows out of the wheel once, when it stops
         from = Math.min(1, F * .82 * (plan?.win.s || 1) * (still.matches ? 1 : 1 + GROW) / B.s), c = hueOf(m.draw), grey = p === 'missed';
      if (e < 1 && plan) { g.textAlign = 'left'; const rest = plan.seq.filter(s => !s.win); g.fillStyle = '#03050c'; g.fillRect(0, 0, W, H); grown(1 + GROW, () => words(rest, plan.D, mid(), clamp(1 - e * 2.2), 0));
        // the winner's tile opens until its colour is the whole wall
        const z = 1 + GROW, tw = (plan.win.w + gap()) * z, th = RH * z, o = easeOut(age / .45), w = tw + (W - tw) * o, h = th + (H - th) * o; tile((W - w) / 2, (H - h) / 2, w, h, c); }
      else if (flat && p === 'called') tile(0, 0, W, H, c);
      const fading = still.matches && p === 'called' && age < .4; drawName(B, from + (1 - from) * e, fading ? clamp(age / .4) : 1, grey ? '#c6d0e6' : p === 'called' ? SHOW[c][1] : WHITE, p === 'given'); if (fading) dirty = true;
      big = B; probe.shown = m.name;
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; return true;
  }
  return {
    cv, probe, paint, get W() { return W; }, get H() { return H; }, get big() { return big; }, get state() { return m; }, get hue() { return hueOf(m.draw); }, age: now => (now - since) / 1000, u,
    // ratio: how wide the wall is for its height. sharp: canvas pixels for each wall unit.
    shape(ratio, sharp, isFlat) {
      const w = ratio >= 2.2 ? 2304 : 1600, h = Math.round(w / ratio), changed = w !== W || h !== H; W = w; H = h; k = sharp; flat = isFlat;
      ROWS = Math.max(5, Math.round(H / 144) | 1); RH = H / ROWS; F = RH * .82;
      const cw = Math.round(W * k), ch = Math.round(H * k), resized = cw !== cv.width || ch !== cv.height; if (resized) { cv.width = cw; cv.height = ch; }
      if (changed && (m.phase === 'ready' || m.phase === 'run')) { loops(); if (m.phase === 'run') aim(); }
      dirty = true; return resized;
    },
    set(next, first) {
      const was = m; m = next; dirty = true;
      const turned = first || was.phase !== m.phase || was.draw !== m.draw;
      if (turned) since = first ? -1e6 : performance.now();
      if (m.phase === 'ready' && (turned || was.names.join('\n') !== m.names.join('\n'))) { loops(); plan = null; }
      if (m.phase === 'run' && (turned || was.win !== m.win)) { if (!rows.length || was.phase !== 'ready') loops(); aim(); }
      if (first && m.phase !== 'ready' && m.phase !== 'run') { rows = []; plan = null; }
    },
    repaint() { if (m.phase === 'ready') loops(); else if (m.phase === 'run') { loops(); aim(); } dirty = true; },
  };
}

/* ------------------------------------------------------ the stage ----------------------------------------------------- */
const RAD = 15, WIDE = 14.6, ARC = WIDE / RAD, WZ = RAD - 3.4, BASE = .5, CAMZ = 12.9, CAMY = 1.75, EDGE = Math.sin(ARC / 2) * RAD, EDGEZ = WZ - Math.cos(ARC / 2) * RAD;
const onWall = (fx, y, out = 0) => { const a = (fx - .5) * ARC; return [Math.sin(a) * (RAD - out), y, WZ - Math.cos(a) * (RAD - out)]; };
const ratioFor = (w, h) => clamp(w / h * 1.8, .9, 3.2);
// Where the wall sits in the picture: fitted to the space above the captions, on any shape of screen.
function frameUp(w, h, unit, tall, tallness) {
  const top = BASE + tallness, pts = [[0, top, -3.4], [EDGE, top, EDGEZ], [-EDGE, top, EDGEZ], [EDGE, 0, EDGEZ], [0, 0, -3.4]].map(([x, y, z]) => [x / (CAMZ - z), (y - CAMY) / (CAMZ - z)]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const side = tall ? .035 : .068, above = h * (tall ? .08 : .125), below = unit * (tall ? 36 : 24), room = Math.max(h * .3, h - above - below);
  const S = Math.min(w * (1 - 2 * side) / (x1 - x0), room / (y1 - y0));
  return { S, cx: w / 2, cy: above + (room - S * (y1 - y0)) * .5 + S * y1 };
}

export function mount(host, { flat = false, lost } = {}) {
  const cv = document.createElement('canvas'); host.append(cv);
  const P = painter();
  let w = 0, h = 0, q = 1, unit = 8, tall = false, ratio = 3.2, fr = null, prev = 0, frames = 0, spent = 0, ease = 1, one = 0, gain = 1, push = 0;
  const probe = () => {
    const B = P.big, W = P.W, H = P.H, box = !B || !fr ? null : (() => {
      const [a, b, c, d] = B.box, pts = [];
      for (let i = 0; i <= 8; i++) for (const ly of [b, d]) pts.push(toScreen((a + (c - a) * i / 8) / W, ly / H));
      return [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
    })();
    return { flat, phase: P.state.phase, W, H, off: P.probe.off, shown: P.probe.shown, row: P.probe.row, calm: P.probe.calm, box, width: w, height: h, texture: P.cv.width, ratio: q };
  };
  let toScreen = () => [0, 0];
  const sharp = () => { const wallPx = fr ? fr.S * 2 * EDGE / (CAMZ - EDGEZ) * q : w * q; const base = ratio >= 2.2 ? 2304 : 1600; return clamp(wallPx * 1.1 / base, 1, 1.75); };
  const moving = () => P.state.phase === 'ready' || P.state.phase === 'run';

  if (flat) return flatStage();
  return studio();

  /* ---------------- without a graphics card: the same wall, drawn flat ---------------- */
  function flatStage() {
    const g = cv.getContext('2d');
    let rect = [0, 0, 1, 1];
    toScreen = (fx, fy) => [rect[0] + fx * rect[2], rect[1] + fy * rect[3]];
    function place() {
      const above = h * .04, below = unit * (tall ? 36 : 24), room = Math.max(h * .3, h - above - below);
      const rw = w * (tall ? .96 : .94), r = Math.max(rw / room, ratioFor(w, h) * .8);
      ratio = clamp(r, .9, 3.2); const W = Math.min(rw, room * ratio), H = W / ratio;
      rect = [(w - W) / 2, above + (room - H) / 2, W, H]; fr = { S: 1 };
      P.shape(ratio, clamp(W * q / (ratio >= 2.2 ? 2304 : 1600), .5, 1.75), true);
    }
    function frame(left) {
      const now = performance.now(), p = P.state.phase; P.paint(now);
      g.setTransform(q, 0, 0, q, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      const [x, y, W, H] = rect; g.globalAlpha = p === 'missed' ? .42 : 1; g.drawImage(P.cv, x, y, W, H); g.globalAlpha = 1;
      const n = 40, sy = y + H + Math.max(4, H * .03), sh = Math.max(3, H * .016);
      for (let i = 0; i < n; i++) { const far = Math.abs((i + .5) / n - .5) * 2, on = p === 'called' ? far <= left : p !== 'missed' && p !== 'run'; g.fillStyle = on ? (p === 'called' ? '#fff1dc' : SHOW[Math.floor(i / 4) % N][0]) : '#161b28'; g.fillRect(x + W / n * i + W / n * .1, sy, W / n * .8, sh); }
    }
    cv.style.width = cv.style.height = '100%';
    return {
      flat: true, probe,
      resize(a, b, qq, u, t) { w = a; h = b; q = qq; unit = u; tall = t; cv.width = Math.round(w * q); cv.height = Math.round(h * q); place(); },
      set(m, first) { P.set(m, first); },
      repaint() { P.repaint(); }, frame, dispose() { cv.remove(); },
    };
  }

  /* ---------------- the studio ---------------- */
  function studio() {
    const gl = new T.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' }); gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
    const map = new T.CanvasTexture(P.cv); map.colorSpace = T.SRGBColorSpace; map.minFilter = T.LinearMipmapLinearFilter; map.anisotropy = 8; map.premultiplyAlpha = true;
    const LIN = SHOW.map(([c]) => new T.Color(c)), lum = c => .2126 * c.r + .7152 * c.g + .0722 * c.b;
    const LIGHT = LIN.map(c => c.clone().multiplyScalar(Math.sqrt(.3 / lum(c)))), WARMLIGHT = new T.Color(1, .93, .8), field = new T.Color(), fieldLight = new T.Color(); // lamps in the same colours, evened out so blue and violet are not dimmer than yellow
    const scene = new T.Scene(); scene.background = new T.Color('#04060b');
    const cam = new T.PerspectiveCamera(33, 16 / 9, .1, 90);
    let comp = new T.EffectComposer(gl, new T.WebGLRenderTarget(16, 16, { type: T.HalfFloatType, samples: 4 }));
    comp.addPass(new T.RenderPass(scene, cam)); const bloom = new T.UnrealBloomPass(new T.Vector2(16, 16), .26, .55, .92); comp.addPass(bloom); comp.addPass(new T.OutputPass());
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost?.(); });

    const uni = { t: { value: map }, gain: { value: 1 }, time: { value: 0 }, bg: { value: 1 }, n: { value: new T.Vector2(480, 150) }, mood: { value: new T.Color() }, moodB: { value: new T.Color() }, glow: { value: 0 }, pal: { value: LIN }, field: { value: field }, bars: { value: 0 }, flood: { value: 0 }, vary: { value: 0 }, asp: { value: 3.2 } };
    // behind the lettering: slanted bars in every colour, or one colour for the winner
    const BACK = `uniform vec3 pal[${N}],field;uniform float bars,flood,vary,asp,time;
      vec3 backdrop(vec2 u){float s=(u.x*asp-u.y*.7)*1.55*pow(3.2/asp,.7)+time*.05,i=floor(s),f=s-i;vec3 c=mix(pal[int(mod(i-1.,${N}.))],pal[int(mod(i,${N}.))],smoothstep(0.,fwidth(s)*1.6,f));
      float fold=.42+.58*f*f+.5*pow(.5+.5*sin((u.x*1.3-u.y*.4-time*.16)*6.283),14.);return c*bars*fold+field*flood*mix(1.,.62+.42*f*f,vary);}`; // each bar is lit from one side like a folded panel, and a slow gleam crosses the wall
    const vs = 'varying vec2 u;varying vec3 w;void main(){u=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}';
    // the LED wall: square pixels in cabinets, a slow moving backdrop behind the lettering
    const wallMat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: uni, vertexShader: vs, fragmentShader: `varying vec2 u;uniform sampler2D t;uniform vec2 n;uniform float gain,bg;${BACK}
      void main(){vec2 p=u*n,c=(floor(p)+.5)/n,o=.25/n,f=fract(p)-.5;float fw=fwidth(p.x);
      float px=mix(1.,mix((1.-smoothstep(.38,.62,length(f)))*1.22,1.,smoothstep(.3,.65,fw)),.5);
      vec4 k4=.25*(textureLod(t,c+vec2(-o.x,-o.y),0.)+textureLod(t,c+vec2(o.x,-o.y),0.)+textureLod(t,c+vec2(-o.x,o.y),0.)+textureLod(t,c+vec2(o.x,o.y),0.));
      vec3 k=k4.rgb+backdrop(u)*(1.-k4.a),tone=vec3(.2,.42,1.);
      float low=(1.-u.y)*(1.-u.y),band=pow(.5+.5*sin(u.x*19.+time*.22+sin(u.y*2.6+time*.13)*1.7),5.),side=pow(abs(u.x-.5)*2.,2.);
      vec3 back=tone*(.004+.03*low+.016*band*(1.-u.y*.7)+.012*side)*bg;
      float seam=1.-.22*max(step(fract(p.x/48.),1./48.),step(fract(p.y/48.),1./48.));
      vec3 lit=pow(max(k,0.),vec3(1.2))*1.38;
      float off=1.-.22*side*side;
      gl_FragColor=vec4(((vec3(.0042,.0052,.0075)+back)*seam+lit*(1.-.04*(1.-seam)))*px*off*gain,1.);}` });
    const mirMat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: uni, vertexShader: vs, fragmentShader: `varying vec2 u;varying vec3 w;uniform sampler2D t;uniform float gain,bg;${BACK}
      void main(){float d=max(-w.y,0.);vec4 k4=vec4(0.);for(int i=0;i<11;i++){float o=(float(i)-5.)/5.;k4+=textureLod(t,u+vec2(sin(float(i)*4.1)*.0025,o*.02*(.3+d)),1.6+d*.8);}k4/=11.;vec3 k=k4.rgb+backdrop(u)*(1.-k4.a);
      vec3 tone=vec3(.2,.42,1.);
      gl_FragColor=vec4((k*.42+tone*.012*bg)*exp(-d*.55)*gain,1.);}` });

    // lights that model the metalwork, coloured by whatever the wall is doing
    const hemi = new T.HemisphereLight('#6f8fd0', '#04050a', .5), front = new T.DirectionalLight('#8fa6d8', .35); front.position.set(2, 6, 8);
    const sides = [-1, 1].map(s => { const l = new T.PointLight('#5c8cff', 10, 12, 1.8); l.position.set(s * 6.4, 2.6, .4); return l; });
    scene.add(hemi, front, ...sides);
    const metal = new T.MeshStandardMaterial({ color: '#69717f', metalness: .75, roughness: .38 }), dark = new T.MeshStandardMaterial({ color: '#171c27', metalness: .55, roughness: .5 }), black = new T.MeshStandardMaterial({ color: '#0b0e15', metalness: .4, roughness: .6 });
    const beamMat = () => new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { a: { value: 0 }, c: { value: new T.Color() }, k: { value: 0 } }, vertexShader: 'varying vec2 u;varying vec3 n,v;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec2 u;varying vec3 n,v;uniform float a,k;uniform vec3 c;void main(){float e=pow(abs(dot(normalize(n),normalize(v))),3.),l=pow(clamp(u.y,0.,1.),2.2);float h=.84+.16*sin(u.y*11.+k)*sin(u.x*14.+k*.7);gl_FragColor=vec4(c*e*l*h*a,1.);}' });

    let set = null, blades = [], strip = [], beams = [], lamps = [];
    function build() {
      if (set) { scene.remove(set); set.traverse(o => { o.geometry?.dispose(); if (o.material && ![metal, dark, black, wallMat, mirMat].includes(o.material)) { o.material.map?.dispose(); o.material.dispose(); } }); }
      set = new T.Group(); scene.add(set); blades = []; strip = []; beams = []; lamps = [];
      const TALL = WIDE * P.H / P.W, top = BASE + TALL, add = (...o) => (set.add(...o), o[0]);
      const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); return add(o); };
      const curve = (height, out, segs = 96, arc = ARC) => { const g = new T.CylinderGeometry(RAD - out, RAD - out, height, segs, 1, true, Math.PI - arc / 2, arc); g.scale(-1, 1, 1); return g; };
      mesh(curve(TALL, 0), wallMat, 0, TALL / 2 + BASE, WZ);
      const mir = mesh(curve(TALL, 0), mirMat, 0, -(TALL / 2 + BASE), WZ); mir.scale.y = -1;
      // the frame the panels hang in: a deep black surround with a thin lit edge of metal
      const trim = new T.MeshStandardMaterial({ color: '#2a3140', metalness: .8, roughness: .3, side: T.DoubleSide }), surround = new T.MeshStandardMaterial({ color: '#06080d', roughness: .8, side: T.DoubleSide });
      for (const [y, hh] of [[top + .09, .18], [BASE - .05, .1]]) mesh(curve(hh, .02, 96, ARC + .018), surround, 0, y, WZ);
      for (const y of [top + .2, BASE - .115]) mesh(curve(.035, .08, 96, ARC + .026), trim, 0, y, WZ);
      for (const s of [-1, 1]) { const p = onWall(.5 + s * .5, 0, .05), post = mesh(new T.BoxGeometry(.18, TALL + .42, .2), dark, p[0] + s * .08, BASE + TALL / 2 + .02, p[2]); post.rotation.y = -s * ARC / 2; }
      // truss: two towers beside the wall and one span over it
      const bars = [], bar = (a, b, r) => bars.push([new T.Vector3(...a), new T.Vector3(...b), r]);
      const truss = (from, to, size, n) => {
        const A = new T.Vector3(...from), B = new T.Vector3(...to), dir = B.clone().sub(A).normalize(), s1 = new T.Vector3(0, 0, 1).cross(dir).length() < .1 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 0, 1).cross(dir).normalize(), s2 = dir.clone().cross(s1).normalize();
        const corner = (t, i) => A.clone().lerp(B, t).addScaledVector(s1, (i === 0 || i === 3 ? -.5 : .5) * size).addScaledVector(s2, (i < 2 ? -.5 : .5) * size).toArray();
        for (let i = 0; i < 4; i++) { bar(corner(0, i), corner(1, i), .028); for (let k = 0; k < n; k++) { bar(corner(k / n, i), corner((k + 1) / n, (i + 1) % 4), .012); bar(corner(k / n, i), corner(k / n, (i + 1) % 4), .012); } }
      };
      const high = top + 1.15, TX = EDGE + .52, TZ = EDGEZ - .35;
      for (const s of [-1, 1]) { truss([s * TX, 0, TZ], [s * TX, high, TZ], .34, Math.round(high / .42)); mesh(new T.BoxGeometry(.62, .12, .62), black, s * TX, .06, TZ); }
      truss([-TX - .2, high, -4.1], [TX + .2, high, -4.1], .38, 36);
      const rod = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 6), metal, bars.length), m4 = new T.Matrix4(), quat = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
      bars.forEach(([a, b, r], i) => { const d = b.clone().sub(a), len = d.length(); quat.setFromUnitVectors(up, d.normalize()); m4.compose(a.clone().add(b).multiplyScalar(.5), quat, new T.Vector3(r, len, r)); rod.setMatrixAt(i, m4); }); add(rod);
      // moving heads under the span and on the towers, each with its beam through the haze
      const cone = new T.CylinderGeometry(.06, .78, 9, 32, 1, true); cone.translate(0, -4.62, 0);
      const lamp = (x, y, z, far, i, tower) => {
        mesh(new T.BoxGeometry(.2, .14, .2), black, x, y + .02, z);
        const head = new T.Group(); head.position.set(x, y - .17, z); add(head);
        const body = new T.Mesh(new T.CylinderGeometry(.13, .1, .3, 20), dark); head.add(body);
        const lens = new T.Mesh(new T.CircleGeometry(.1, 20), new T.MeshBasicMaterial()); lens.rotation.x = Math.PI / 2; lens.position.y = -.152; head.add(lens);
        const beam = new T.Mesh(cone, beamMat()); head.add(beam); beam.scale.set(1, far, 1);
        head.rotation.order = 'ZXY'; lamps.push(lens); beams.push({ head, beam, i, tower, s: Math.sign(x) || 1 });
      };
      [-6.3, -4.5, -2.7, -.9, .9, 2.7, 4.5, 6.3].forEach((x, i) => lamp(x, high - .2, -4.1, 1, i, false));
      for (const s of [-1, 1]) lamp(s * (TX + .42), high - .3, TZ, .85, s < 0 ? 8 : 9, true);
      [-1, -.45, .45, 1].forEach((k, j) => lamp(k * (TX - .75), high - .22, TZ - .1, .9, 10 + j, false));
      // blades at both sides, each on its own dark panel; wings behind them so a wide screen is never empty
      const haloMap = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d'), a = x.createLinearGradient(0, 0, 128, 0); [[0, 0], [.34, .1], [.47, .55], [.5, 1], [.53, .55], [.66, .1], [1, 0]].forEach(([p, v]) => a.addColorStop(p, `rgba(255,255,255,${v})`)); x.fillStyle = a; x.fillRect(0, 0, 128, 128); x.globalCompositeOperation = 'destination-in'; const b = x.createLinearGradient(0, 0, 0, 128); [[0, 0], [.14, 1], [.86, 1], [1, 0]].forEach(([p, v]) => b.addColorStop(p, `rgba(0,0,0,${v})`)); x.fillStyle = b; x.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })();
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
        const x = s * (TX + .55 + i * .56), z = TZ - .25 - i * .34, hh = TALL * (i < 5 ? .98 - i * .02 : .84) + .2;
        const panel = mesh(new T.BoxGeometry(.5, hh + .5, .1), i % 2 ? black : dark, x + s * .16, (hh + .5) / 2, z - .14); panel.rotation.y = -s * .34;
        const parts = [];
        for (const y of [1, -1]) {
          const core = new T.MeshBasicMaterial(), tube = mesh(new T.BoxGeometry(i < 5 ? .045 : .024, hh, .045), core, x, y * (hh / 2 + .14), z);
          const hm = new T.MeshBasicMaterial({ map: haloMap, transparent: true, blending: T.AdditiveBlending, depthWrite: false }); const halo = mesh(new T.PlaneGeometry(.55, hh * 1.04), hm, x, tube.position.y, z + .03);
          parts.push([core, y > 0 ? 1 : .13], [hm, y > 0 ? .16 : .04]); halo.renderOrder = 2;
        }
        blades.push({ i, s, v: .1, parts });
      }
      // the timer: a row of lamps under the wall
      const SEG = 40;
      for (let i = 0; i < SEG; i++) {
        const fx = (i + .5) / SEG, p = onWall(fx, 0, .14), mats = [1, .2].map((dim, j) => { const mt = new T.MeshBasicMaterial(), o = mesh(new T.BoxGeometry(WIDE / SEG * .78, .075, .05), mt, p[0], (j ? -1 : 1) * .2, p[2]); o.rotation.y = -(fx - .5) * ARC; return mt; });
        strip.push({ i, far: Math.abs(fx - .5) * 2, mt: mats, v: 0 });
      }
      mesh(curve(.13, .09, 96, ARC + .012), black, 0, .2, WZ);
      // stage floor: dark gloss with panel joints and the wall's light spilling over it, then a lip and a drop to the audience
      const floor = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni, blending: 5 /* add the light, darken the joints */, blendSrc: 201, blendDst: 205, vertexShader: vs, fragmentShader: `varying vec3 w;uniform vec3 mood,moodB;uniform float glow;
        float line(float x){float d=abs(fract(x)-.5);return smoothstep(.5-fwidth(x)*1.4,.5,d);}
        void main(){vec2 c=vec2(w.x,w.z-${WZ.toFixed(3)});float r=length(c),away=max(${RAD.toFixed(1)}-r,0.);float ang=atan(c.x,-c.y);
        float inArc=1.-smoothstep(${(ARC / 2 - .05).toFixed(3)},${(ARC / 2 + .12).toFixed(3)},abs(ang));
        float spill=exp(-away*.75)*inArc+.18*exp(-away*.25);
        float joint=max(line(w.x/1.5),line(w.z/1.5));
        vec3 col=mix(mood,moodB,smoothstep(-5.5,5.5,w.x))*glow*(spill*.085*(1.-.5*joint)+.004)+vec3(.012,.018,.032)*joint*.35;
        gl_FragColor=vec4(col,.16+.34*smoothstep(0.,7.,away)+.2*joint);}` });
      const fp = mesh(new T.PlaneGeometry(44, 8.6), floor, 0, .002, -.8); fp.rotation.x = -Math.PI / 2; fp.renderOrder = 1;
      const LIP = 3.1;
      mesh(new T.BoxGeometry(44, .09, .12), dark, 0, -.045, LIP);
      mesh(new T.BoxGeometry(2 * EDGE + 1.1, .012, .02), new T.MeshBasicMaterial(), 0, -.012, LIP + .07).name = 'lip';
      const apron = new T.ShaderMaterial({ uniforms: uni, vertexShader: vs, fragmentShader: 'varying vec3 w;uniform vec3 mood,moodB;uniform float glow;void main(){float d=max(-w.y-.09,0.);vec3 c=vec3(.0028,.0038,.0068)+mix(mood,moodB,smoothstep(-5.5,5.5,w.x))*glow*.014*exp(-d*3.2)*exp(-w.x*w.x*.012);c*=1.-.25*smoothstep(.47,.5,abs(fract(w.x/1.5)-.5))*exp(-d);gl_FragColor=vec4(c,1.);}' });
      mesh(new T.PlaneGeometry(44, 9), apron, 0, -4.59, LIP + .06);
      // haze behind the set, so the metal stands against light and not against nothing
      const haze = mesh(new T.PlaneGeometry(60, 40), new T.ShaderMaterial({ depthWrite: false, uniforms: uni, vertexShader: vs, fragmentShader: `varying vec3 w;uniform vec3 mood;uniform float glow;void main(){vec2 p=vec2(w.x/13.,(w.y-${(top + .2).toFixed(2)})/4.2);float d=exp(-dot(p,p)*1.7);float low=.0016+.0022*exp(-abs(w.y-2.)*.18);gl_FragColor=vec4(mood*glow*d*.12+vec3(.6,.8,1.4)*low,1.);}` }), 0, 4, -9); haze.renderOrder = -1;
      uni.n.value.set(ledX(), ledX() * P.H / P.W);
    }
    const ledX = () => clamp(Math.round((fr ? fr.S * 2 * EDGE / (CAMZ - EDGEZ) * q : 1600) / 3.2), 300, 960);
    function lens(k = 1) { // a shift lens: verticals stay upright and the wall lands where frameUp put it
      const n = .1, S = fr.S * k, cy = fr.cy + (fr.cy - h * .42) * (k - 1);
      cam.projectionMatrix.makePerspective(-fr.cx / S * n, (w - fr.cx) / S * n, cy / S * n, (cy - h) / S * n, n, 90);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      toScreen = (fx, fy) => { const [x, y, z] = onWall(fx, BASE + (1 - fy) * WIDE * P.H / P.W), d = cam.position.z - z; return [fr.cx + S * (x - cam.position.x) / d, cy - S * (y - cam.position.y) / d]; };
    }
    function reshape() {
      const sharpness = moving() ? Math.min(sharp(), q * w > 2600 ? 1.34 : 1) : sharp(), was = P.W + 'x' + P.H;
      if (P.shape(ratio, sharpness, false)) map.dispose();
      if (was !== P.W + 'x' + P.H || !set) build();
      map.needsUpdate = true;
    }
    function frame(left) {
      if (!fr) return;
      const now = performance.now(), dt = Math.min(.05, (now - prev) / 1000 || .016), m = P.state, p = m.phase; prev = now;
      if (P.paint(now)) map.needsUpdate = true;
      const run = p === 'run', u = run ? P.u() : 0, hot = p === 'called' || p === 'given', calmly = still.matches, hit = p === 'called' && !calmly ? Math.exp(-P.age(now) * 3.6) : 0; // the lights jump as the name lands, then settle
      const to = (v, t, speed) => v + (t - v) * Math.min(1, dt * speed);
      gain = to(gain, p === 'missed' ? .42 : 1, 2.5);
      const solo = p === 'called' ? 1 : 0; one = to(one, solo, p === 'called' ? 9 : 3); uni.gain.value = gain; // one: how far every lamp has gone over to the winner's colour
      if (hot) { field.copy(LIN[P.hue]); fieldLight.copy(LIGHT[P.hue]); }
      uni.bars.value = to(uni.bars.value, p === 'standby' ? .74 : p === 'given' ? .84 : 0, p === 'ready' || run ? 30 : 4); uni.flood.value = p === 'called' ? .9 : to(uni.flood.value, 0, 5); uni.vary.value = p === 'called' ? smooth((P.age(now) - .6) / 1.2) : uni.vary.value; uni.asp.value = P.W / P.H; uni.time.value = calmly ? 0 : now / 1000;
      uni.bg.value = to(uni.bg.value, p === 'standby' ? .8 : p === 'run' ? 1 - .75 * smooth((u - .68) / .25) : p === 'ready' ? .9 : p === 'missed' ? .7 : .5, 6);
      uni.mood.value.copy(LIGHT[4]).lerp(fieldLight, one); uni.moodB.value.copy(LIGHT[0]).lerp(fieldLight, one);
      uni.glow.value = to(uni.glow.value, p === 'missed' ? .36 : p === 'given' ? 1.25 : hot ? 1 + .9 * hit : run ? 1.15 - .55 * smooth((u - .7) / .3) : p === 'ready' ? .7 : .85, 3);
      const G = uni.glow.value, tint = (c, k, i, to = fieldLight) => c.copy(LIGHT[i % N]).lerp(to, one).multiplyScalar(k * 1.2);
      hemi.color.setRGB(.36, .42, .85); hemi.intensity = .25 + .55 * G; front.intensity = .1 + .3 * G;
      sides.forEach((l, j) => { l.color.copy(LIGHT[j ? 3 : 2]).lerp(fieldLight, one); l.intensity = 14 * G; });
      // the chase: fast while the names run, slowing with them, gone by the time they stop
      const wheel = run ? travel(u) * TICKS * .6 : 0, fade = 1 - smooth((u - .7) / .28);
      for (const b of blades) {
        let v = .1;
        if (p === 'standby') v = .46 + (calmly ? 0 : .12 * Math.sin(now / 1400 - b.i * .6));
        if (p === 'ready') v = .3;
        if (run) v = calmly ? .4 : .08 + 1.35 * Math.pow(.5 + .5 * Math.sin(wheel * 1.25 - b.i * .85), 5) * fade + .2 * (1 - fade);
        if (p === 'called') v = left > Math.min(b.i, 6) / 7 ? .95 + 1.5 * hit : .015;
        if (p === 'given') v = 1.2;
        if (p === 'missed') v = .035;
        b.v = to(b.v, v, 14); b.parts.forEach(([mt, k]) => tint(mt.color, b.v * k * (b.i < 5 ? 1.7 : .75), b.i + (b.s > 0 ? 3 : 0)));
      }
      strip.forEach(s => {
        let v = .07;
        if (p === 'standby') v = .3; if (p === 'ready') v = .2;
        if (run) v = calmly ? .4 : .06 + 1.25 * Math.pow(.5 + .5 * Math.sin(wheel * 1.6 - s.far * 9), 4) * fade + .2 * (1 - fade);
        if (p === 'called') v = s.far <= left && left > 0 ? 1.25 : .012; if (p === 'given') v = 1.3; if (p === 'missed') v = .008;
        s.v = to(s.v, v, 16); s.mt.forEach((mt, j) => tint(mt.color, s.v * (j ? .35 : 1.7), Math.floor(s.i / 4), WARMLIGHT));
      });
      set.getObjectByName('lip') && tint(set.getObjectByName('lip').material.color, .24 * G, 0);
      beams.forEach(({ head, beam, i, tower, s }) => {
        const k = (i - 3.5) / 3.5; let rx = .3, rz = k * .2, a = .075;
        if (tower) { rx = -.1; rz = s * .5; }
        const front = i >= 10; if (front) { rx = -.08; rz = s * .3; a = .036; }
        if (p === 'ready') a = .1;
        if (run) { a = .11 + .09 * fade; if (!calmly) { rx = .3 + .22 * Math.sin(wheel * .21 + i * 1.3) * fade; rz = (tower ? s * .5 : k * .2) + .42 * Math.sin(wheel * .29 + i * .9) * fade; if (front) { rx = -.08; rz = s * .3 + .34 * Math.sin(wheel * .23 + i * 2) * fade; } } if (front) a = .03 + .05 * fade; }
        if (hot) { rz = tower ? s * .42 : -k * .34; a = p === 'given' ? .2 : .14 + .3 * hit; if (front) { rz = s * .66; a = p === 'given' ? .075 : .045; } }
        if (p === 'missed') a = .006;
        const speed = run ? 6 : 2.6; head.rotation.x = to(head.rotation.x, rx, speed); head.rotation.z = to(head.rotation.z, rz, speed);
        const q = beam.material.uniforms; q.a.value = to(q.a.value, a, 3); q.k.value = calmly ? i : now / 1100 + i; tint(q.c.value, 1, i + 1);
      });
      lamps.forEach((l, i) => tint(l.material.color, (p === 'missed' ? .05 : 1.1) * (.5 + beams[i].beam.material.uniforms.a.value * 4), beams[i].i + 1));
      push = to(push, hot ? 1 : run ? smooth((u - .55) / .45) * .6 : 0, 1.4);
      cam.position.set(calmly ? 0 : Math.sin(now / 8000) * .16, CAMY, CAMZ);
      lens(1 + (calmly ? 0 : .022 * push));
      comp.render(dt);
      // a slow computer gets a softer picture rather than a stuttering one
      if (dt < .05) { spent += dt; if (++frames >= 90) { if (spent / frames > .024 && ease > .55) { ease -= .2; resize(w, h, q, unit, tall, true); } frames = 0; spent = 0; } }
    }
    function resize(a, b, qq, u, t, again) {
      w = a; h = b; q = qq; unit = u; tall = t; ratio = ratioFor(w, h); if (!again) ease = 1;
      const px = Math.min(q, 2) * ease;
      gl.setPixelRatio(px); gl.setSize(w, h, false);
      const samples = w * h * px * px > 4.2e6 ? 2 : 4; for (const rt of [comp.renderTarget1, comp.renderTarget2]) if (rt.samples !== samples) { rt.samples = samples; rt.dispose(); }
      comp.setPixelRatio(px); comp.setSize(w, h);
      fr = frameUp(w, h, unit, tall, WIDE / (ratio >= 2.2 ? 2304 : 1600) * Math.round((ratio >= 2.2 ? 2304 : 1600) / ratio));
      reshape(); uni.n.value.set(ledX(), ledX() * P.H / P.W); lens();
    }
    return {
      flat: false, probe, resize, frame,
      set(m, first) { const was = P.state.phase; P.set(m, first); if (fr && (first || was !== m.phase)) reshape(); },
      repaint() { P.repaint(); },
      dispose() { set?.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); map.dispose(); comp.dispose(); gl.dispose(); gl.forceContextLoss(); cv.remove(); },
    };
  }
}
