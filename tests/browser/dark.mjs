// Shown inside an app that is in dark mode, which forces its dark setting on this page: every page and every question must stay readable.
import { open, ok, done, out, S, makeAdmin, signOut, waitPhase, waitTimer } from './lib.mjs';
const x = await open({ w: 1280, h: 820 }), p = await x.page(); await p.emulateMedia({ colorScheme: 'dark' });
await p.addInitScript(() => { const go = () => { const s = document.createElement('style'); s.textContent = 'html{color-scheme:dark!important}'; document.documentElement.append(s); }; document.documentElement ? go() : addEventListener('DOMContentLoaded', go); });
// Every piece of text against the colour really behind it.
const faint = scope => p.evaluate(scope => {
  const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgba = c => { px.clearRect(0, 0, 1, 1); px.fillStyle = c; px.fillRect(0, 0, 1, 1); return [...px.getImageData(0, 0, 1, 1).data]; };
  const lum = ([r, g, b]) => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); }, bad = [];
  for (const e of document.querySelectorAll(scope + ' *')) {
    const text = e.matches('input:not([type=checkbox],[type=range]),select') ? 'field ' + e.id : [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data.trim()).join(' ').trim(); if (!text || !e.checkVisibility() || e.closest('.screen,.sr,option,:disabled')) continue;
    let b = e, bg; for (; b; b = b.parentElement) { bg = rgba(getComputedStyle(b).backgroundColor); if (bg[3] > 200) break; if (b.matches('dialog')) { bg = rgba('Canvas'); break; } } if (!b) bg = [255, 255, 255];
    const [a, c] = [lum(rgba(getComputedStyle(e).color)), lum(bg)].sort((m, n) => n - m), k = (a + .05) / (c + .05); if (k < 4.4) bad.push(`${text.slice(0, 30)} ${k.toFixed(1)}`);
    if (getComputedStyle(e).colorScheme !== 'light') bad.push(`${text.slice(0, 30)}: dark controls`);
  }
  return [...new Set(bad)].slice(0, 5);
}, scope);
const see = async (what, scope = 'body') => { const f = await faint(scope); ok(!f.length, `${what}: hard to read: ${f.join(' / ')}`); };
const question = async (what, press) => { await press(); await p.waitForSelector('dialog[open]'); await p.waitForTimeout(120); await see(what, 'dialog[open]'); await p.screenshot({ path: `${out}dark-${what.replace(/ /g, '-')}.png` }); await p.locator('dialog[open] button', { hasText: 'Cancel' }).click(); await p.waitForTimeout(120); };
const button = name => () => p.getByRole('button', { name, exact: true }).first().click();
await p.goto(x.url); await p.waitForSelector('#st-n'); await see('first Admin'); await makeAdmin(p); await p.waitForSelector('#nm'); await see('Names, empty');
await p.click('text=Add practice names'); await p.waitForTimeout(300); await see('Names'); await question('remove practice names', button('Remove practice names'));
for (const k of ['team', 'prizes', 'winners', 'setup', 'run']) { await p.evaluate(k => { location.hash = k; }, k); await p.waitForSelector('.p-' + k); await p.waitForTimeout(400); await see(k); if (k === 'setup') { await question('clear the draws', button('Clear the draws, keep the names')); await question('start again', button('Start again with nothing')); } }
await p.locator('.run .big .main').click(); await waitPhase(p, 'ready'); await p.waitForTimeout(500); await p.locator('.run .big .main').click(); await waitTimer(p); await p.waitForTimeout(600); await see('run, a name called'); await p.keyboard.press('Enter'); await waitPhase(p, 'given');
await question('put back', button('Put this draw back')); await p.evaluate(() => { location.hash = 'winners'; }); await p.waitForSelector('.p-winners'); await p.waitForTimeout(300); await see('winners, one given');
await signOut(p); await see('sign in'); await question('forgot your sign-in', button('Forgot your sign-in?'));
await x.close(); done('dark mode', x); process.exit();
