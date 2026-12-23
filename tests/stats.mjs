import assert from 'node:assert/strict';
// Chi-square limit for one test that fails by luck 5 times in a million (z = 4.42, Wilson and Hilferty).
// There are about 20 such tests, so the whole run fails by luck about once in ten thousand.
export const limit = df => df * (1 - 2 / (9 * df) + 4.42 * Math.sqrt(2 / (9 * df))) ** 3;
export function even(counts, what, expected) {
  const N = counts.reduce((a, b) => a + b, 0), e = expected || counts.map(() => N / counts.length);
  const chi = counts.reduce((a, x, i) => a + (x - e[i]) ** 2 / e[i], 0), df = counts.length - 1;
  if (df) assert.ok(chi < limit(df), `${what}: chi-square ${chi.toFixed(1)}, limit ${limit(df).toFixed(1)}`);
}
