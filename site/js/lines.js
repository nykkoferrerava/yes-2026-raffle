// Splits a name over as many lines as make it largest in the space there is. Never strands an initial or a "De" at a line end.
const HANG = /^(de|del|dela|delos|dos|da|di|la|las|los|san|santa|santo|sta\.?|sto\.?|van|von|y)$/i;
export function bestLines(name, W, H, lead, width, maxLines = 4) { // width(text) is the text's width at size 1
  const w = name.split(' ').flatMap(x => x.split(/(?<=[^-]{3}-)(?=[^-]{3})/)), n = Math.min(w.length, 10); let best = null;
  const glue = (a, b) => (a.endsWith('-') ? a + b : a + ' ' + b);
  for (let mask = 0; mask < 2 ** (n - 1); mask++) {
    const lines = [w[0]]; let bad = 0;
    for (let i = 1; i < w.length; i++) if (mask >> (i - 1) & 1) { if (HANG.test(w[i - 1])) bad++; lines.push(w[i]); } else lines[lines.length - 1] = glue(lines.at(-1), w[i]);
    if (lines.length > maxLines) continue; if (lines.length > 1 && lines.some(l => l.replace('.', '').length < 2 || /^(jr|sr|ii|iii|iv)\.?$/i.test(l))) bad++; // an initial or a Jr. alone
    const ws = lines.map(width), wide = Math.max(...ws), size = Math.min(W / wide, H / (lines.length * lead)), score = size * (1 - .08 * (1 - Math.min(...ws) / wide)) * (1 - .35 * bad) * (1 - .06 * lines.length) * (lines.some(l => l.endsWith('-')) ? .86 : 1);
    if (!best || score > best.score) best = { lines, size, score };
  }
  return best;
}
const g = document.createElement('canvas').getContext('2d');
export const measure = font => { const f = font.replace('$', '100px'); return t => { g.font = f; return g.measureText(t).width / 100; }; }; // the font is set for every word, because all measures share one canvas
