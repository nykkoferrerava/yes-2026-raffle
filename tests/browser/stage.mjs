// The raffle screen on its own (dev.html): timing, the stop, nothing given away early, every screen shape, and no graphics card.
import { open, ok, done, out } from './lib.mjs';

const PRIZE = /minor|major|grand|prize|wild card|general draw|winner \d/i;
const LONG = ['Bo Y', 'Maria Concepcion Evangeline Villanueva-Dimaculangan Jr. III', 'Ma. Teresa de los Santos y Peña III', 'Ñoño Ibañez-Muñoz', 'Christopherson-Bartholomew Macaraeg', 'Juan Dela Cruz Jr.'];
const SHAPES = [[1920, 1080], [1366, 768], [1280, 800], [1024, 768], [2560, 1080], [390, 844]];

async function start(opts = {}, before) {
  const x = await open(opts), p = await x.page(); if (before) await before(p);
  await p.goto(x.url + 'dev.html'); await p.waitForFunction(() => window.scr); await p.evaluate(() => document.fonts.ready);
  return { x, p };
}
// People with ids that can be searched for in the page.
const put = (p, names) => p.evaluate(names => store.change(S => { S.event.fx = false; S.event.voice = false; S.people = names.map((name, i) => ({ id: 'qz' + i + 'zq', name, purok: 'P' + (i % 13 + 1), group: ['BUK', 'KAD', 'BIN', 'PNK'][i % 4] })); S.draws = []; S.live = { phase: 'standby' }; }), names);
const pageText = p => p.evaluate(() => document.getElementById('s').textContent);
const many = Array.from({ length: 80 }, (_, i) => `Person ${String.fromCharCode(65 + i % 26)}${String.fromCharCode(97 + (i / 26 | 0))}son Reyes`);

// One real spin, watched from inside the page every frame.
async function watched(p) {
  return p.evaluate(() => new Promise(res => {
    const seen = [], leaks = new Set(); let t0 = 0, last = null, frames = 0, slow = 0, prev = 0, n = 0;
    game.ready('minor');
    setTimeout(() => {
      t0 = performance.now(); game.start();
      const L = store.get().live, who = store.get().people.find(x => x.id === L.pick);
      const tick = now => {
        const live = store.get().live, q = scr.probe();
        if (live.phase === 'run') {
          frames++; if (prev && now - prev > 25) slow++; prev = now; last = q.off; seen.push(Math.abs(q.off));
          if (n++ % 6 === 0) { const html = document.documentElement.outerHTML; if (html.includes(who.id)) leaks.add('id'); if (html.includes(who.name)) leaks.add('name'); if (document.getElementById('s').innerText.includes(who.name)) leaks.add('text'); }
          requestAnimationFrame(tick);
        } else res({ took: performance.now() - t0, last, early: seen.slice(0, Math.floor(seen.length * .5)), leaks: [...leaks], fps: frames / ((performance.now() - t0) / 1000), slow, who: who.name, phase: live.phase });
      };
      requestAnimationFrame(tick);
    }, 600);
  }));
}

async function screens() {
  const { x, p } = await start({ w: 1920, h: 1080 });
  await put(p, []); await p.waitForTimeout(700);
  ok((await pageText(p)) === '', 'no names: standby has a caption: ' + await pageText(p));
  await put(p, many); await p.waitForTimeout(300);
  ok((await pageText(p)).includes('80 names in the draw'), 'standby count: ' + await pageText(p));
  ok(await p.evaluate(() => scr.probe().flat === false), 'the 3D stage did not start');
  const r = await watched(p);
  ok(r.phase === 'called' && Math.abs(r.took - 5000) <= 150, `Start to called took ${Math.round(r.took)} ms`);
  ok(r.last !== null && Math.abs(r.last) <= 4, `winner is ${r.last?.toFixed(1)} wall pixels off centre at the stop`);
  ok(Math.min(...r.early) > 200, 'the winner was near the middle in the first half of the spin');
  ok(!r.leaks.length, 'page gives the winner away during the spin: ' + r.leaks);
  // On a low battery Chrome runs every page at 30 pictures a second, so the stage is held to what an empty page gets.
  const most = await (async () => { const e = await x.page(); await e.setContent('<p>empty'); const f = await e.evaluate(() => new Promise(r => { let n = 0; const t = performance.now(), f = now => { n++; now - t > 1000 ? r(n / (now - t) * 1000) : requestAnimationFrame(f); }; requestAnimationFrame(f); })); await e.close(); await p.bringToFront(); return f; })();
  if (most < 50) console.log(`  this computer is limited to ${most.toFixed(0)} pictures a second right now (low battery?), so 60 was not tested`);
  ok(most < 50 ? r.fps >= most * .92 : r.fps >= 55 && r.slow <= 6, `frame rate ${r.fps.toFixed(0)}, ${r.slow} slow frames`);
  await p.waitForTimeout(1500);
  ok(await p.evaluate(w => scr.probe().shown === w && document.querySelector('.w-name').textContent === w, r.who), 'the name shown is not the name drawn');
  ok(!PRIZE.test(await pageText(p)), 'a prize word on screen: ' + await pageText(p));
  await p.screenshot({ path: out + 'stage-called.png' });
  await p.evaluate(() => game.present()); await p.waitForTimeout(300);
  ok((await pageText(p)).includes('Congratulations') && !PRIZE.test(await pageText(p)), 'given caption: ' + await pageText(p));

  // every shape of screen with awkward names, on the wall and in the captions
  for (const [w, h] of SHAPES) {
    await p.setViewportSize({ width: w, height: h });
    for (const name of LONG) {
      const bad = await p.evaluate(async name => {
        store.change(S => { S.people = [{ id: 'long', name, purok: 'P13', group: 'KAD' }]; S.draws = [{ id: 'd' + name, person: 'long', cat: 'minor', key: 'P13', status: 'called' }]; S.live = { phase: 'called', cat: 'minor', pick: 'long', draw: 'd' + name, until: Date.now() + 9e4, secs: 90, at: Date.now() }; });
        await new Promise(r => setTimeout(r, 90)); scr.size();
        const q = scr.probe(), [a, b, c, d] = q.box, out = [], W = innerWidth, H = innerHeight;
        if (q.shown !== name) out.push('wall shows ' + q.shown);
        if (a < 0 || b < 0 || c > W || d > H) out.push('name cut off ' + q.box.map(Math.round));
        for (const e of document.querySelectorAll('.words .w-from, .words .w-secs, .words .w-come')) { const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > W || r.bottom > H) out.push(e.className + ' cut off'); if (r.left < c && r.right > a && r.top + r.height * .15 < d && r.bottom > b) out.push(e.className + ' covers the name'); }
        const t = document.querySelector('.w-time').getBoundingClientRect(), f = document.querySelector('.w-from').getBoundingClientRect(); if (f.right > t.left && f.left < t.right && f.bottom > t.top && f.top < t.bottom) out.push('captions overlap');
        return out;
      }, name);
      ok(!bad.length, `${w}x${h} "${name}": ${bad.join('; ')}`);
    }
    await p.waitForTimeout(150); await p.screenshot({ path: `${out}stage-long-${w}x${h}.png` });
  }
  // a small preview that becomes full screen is drawn at once
  const lit = await p.evaluate(async () => {
    const s = document.getElementById('s'); s.style.cssText = 'width:480px;height:270px'; await new Promise(r => setTimeout(r, 200));
    s.style.cssText = ''; scr.size(); const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d'); g.drawImage(s.querySelector('canvas'), 0, 0, 64, 36);
    return { max: Math.max(...g.getImageData(0, 0, 64, 36).data.filter((_, i) => i % 4 === 0)), w: s.querySelector('canvas').width, host: s.clientWidth };
  });
  ok(lit.max > 100 && lit.w === lit.host, 'blank or soft right after a new size: ' + JSON.stringify(lit));
  return x;
}

// The winner goes by on the wall like everybody else, so nobody can work out early who it will be: the one name that never passes.
async function fairWall() {
  const { x, p } = await start({ w: 800, h: 450 }, async p => { await noGl(p); await p.clock.install(); }); const bad = []; // both stages share this row; the flat one is quicker to run
  for (const n of [1, 2, 3, 5, 9, 14, 30, 80]) for (let i = 0; i < 6; i++) {
    await put(p, many.slice(0, n)); await p.clock.runFor(100); await p.evaluate(() => { game.ready('minor'); game.start(); }); await p.clock.runFor(60);
    const { row, calm, win } = await p.evaluate(() => { const S = store.get(), q = scr.probe(); return { row: q.row, calm: q.calm, win: S.people.find(x => x.id === S.live.pick).name.toUpperCase() }; });
    for (const [what, list] of [['wall', row], ['less motion', calm]]) {
      const before = list.slice(0, -1), missing = many.slice(0, n).map(t => t.toUpperCase()).filter(t => !before.includes(t));
      if (list.at(-1) !== win) bad.push(`${what}, ${n} names: does not end on the winner`);
      if (n <= 14 && missing.length) bad.push(`${what}, ${n} names: ${missing.length} never pass${missing.includes(win) ? ', the winner too' : ''}`);
      if (n > 1 && before.at(-1) === win) bad.push(`${what}, ${n} names: the winner shows twice side by side`);
    }
    await p.clock.fastForward(5000); await p.clock.fastForward(900); await p.evaluate(() => { game.present(); game.standby(); });
  }
  ok(!bad.length, `${bad.length} spins could give the winner away: ${[...new Set(bad)].slice(0, 4).join(' / ')}`);
  return x;
}

// Twenty draws on a pretend clock: the name on the wall is always the name on record.
async function twenty() {
  const { x, p } = await start({ w: 800, h: 450 }, p => p.clock.install());
  await put(p, [...LONG, ...many.slice(0, 34)]); await p.clock.runFor(200);
  let wrong = [], off = 0;
  for (let i = 0; i < 20; i++) {
    await p.evaluate(() => { if (store.get().live.phase === 'standby') game.ready('minor'); game.start(); });
    await p.clock.fastForward(4990); await p.clock.runFor(8); off = Math.max(off, await p.evaluate(() => Math.abs(scr.probe().off ?? 0)));
    await p.clock.runFor(120);
    const r = await p.evaluate(() => { const S = store.get(), d = S.draws.at(-1), name = S.people.find(x => x.id === d?.person)?.name; return { name, phase: S.live.phase, n: S.draws.length, wall: scr.probe().shown, dom: document.querySelector('.w-name')?.textContent }; });
    if (r.phase !== 'called' || r.n !== i + 1 || r.wall !== r.name || r.dom !== r.name) wrong.push(JSON.stringify(r));
    await p.clock.runFor(800); await p.evaluate(() => { game.present(); game.next(); }); // Present waits until the name can be read
  }
  ok(!wrong.length, `${wrong.length} of 20 spins showed something else: ${wrong[0]}`);
  ok(off <= 4, `worst stop was ${off.toFixed(1)} wall pixels off centre`);
  // one name in the draw still spins and stops on it
  await put(p, ['Only One']); await p.evaluate(() => { game.ready('minor'); game.start(); }); await p.clock.fastForward(2500); await p.clock.runFor(50);
  ok(await p.evaluate(() => store.get().live.phase === 'run' && Number.isFinite(scr.probe().off)), 'one name: no spin');
  await p.clock.fastForward(2600); await p.clock.runFor(900);
  ok(await p.evaluate(() => scr.probe().shown === 'Only One'), 'one name: not shown');
  // reloaded half way: still lands on time and on the same person
  await p.clock.runFor(4000); await p.evaluate(() => { game.miss(); }); ok(await p.evaluate(() => store.get().live.phase === 'missed'), 'one name: Not here did not end the claim'); await put(p, many); const pick = await p.evaluate(() => { game.ready('minor'); game.start(); return store.get().live.pick; });
  await p.clock.fastForward(2500); await p.reload(); await p.waitForFunction(() => window.scr); await p.clock.runFor(100);
  const mid = await p.evaluate(() => scr.probe().off);
  await p.evaluate(() => game.resume()); await p.clock.runFor(3600);
  ok(mid !== null && await p.evaluate(id => store.get().live.pick === id && scr.probe().shown === store.get().people.find(x => x.id === id).name, pick), 'after a reload the draw did not land on the same person');
  return x;
}

async function flat(label, opts, before, lose) {
  const { x, p } = await start(opts, before);
  await put(p, many); await p.waitForTimeout(200);
  if (lose) { await p.evaluate(() => document.querySelector('.pic canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()); await p.waitForTimeout(300); ok(await p.evaluate(() => scr.probe().flat), label + ': did not switch when the graphics card was lost'); }
  else if (before) ok(await p.evaluate(() => scr.probe().flat), label + ': not drawn flat');
  const r = await watched(p); await p.waitForTimeout(900);
  ok(Math.abs(r.took - 5000) <= 150 && Math.abs(r.last) <= 4 && !r.leaks.length, `${label}: ${JSON.stringify({ ...r, early: 0 })}`);
  ok(await p.evaluate(w => scr.probe().shown === w, r.who), label + ': wrong name');
  ok((await pageText(p)).includes('Please come forward'), label + ': no caption');
  await p.screenshot({ path: `${out}stage-${label.replace(/ /g, '-')}.png` });
  await p.waitForFunction(() => store.get().live.until > 0); await p.evaluate(() => game.miss()); await p.waitForTimeout(400); // Not here waits for the timer
  ok((await pageText(p)).includes('Not here'), label + ': no Not here caption');
  return x;
}

const noGl = p => p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return t === 'webgl2' ? null : g.call(this, t, o); }; });
const a = (async () => [await screens()])();
const b = (async () => { const xs = []; for (const f of [twenty, () => flat('less motion', { w: 1280, h: 720, reduced: true }), () => flat('no graphics card', { w: 1280, h: 720 }, noGl), () => flat('card lost', { w: 1280, h: 720 }, null, true)]) { const x = await f(); xs.push(x); await x.close(); } return xs; })();
const c = (async () => { const x = await fairWall(); await x.close(); return [x]; })();
const xs = (await Promise.all([a, b, c])).flat(); await xs[0].close();
done('stage', ...xs); process.exit();
