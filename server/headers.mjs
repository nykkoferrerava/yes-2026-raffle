// The security headers, read from netlify.toml so this computer and Netlify can not drift apart.
import fs from 'node:fs';
export function headers() {
  const toml = fs.readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8'), part = toml.split('[headers.values]')[1]?.split(/^\s*\[/m)[0] || '';
  const out = Object.fromEntries([...part.matchAll(/^\s*([\w-]+)\s*=\s*"(.*)"\s*$/gm)].map(m => [m[1].toLowerCase(), m[2]]));
  if (!out['content-security-policy']) throw new Error('netlify.toml has no security headers');
  return out;
}
