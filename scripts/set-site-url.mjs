// Changes the site's public address in every file that needs the full URL
// (canonical link, social sharing tags, structured data, robots.txt, sitemap.xml).
// Run it once a custom domain is pointed at the site:
//   node scripts/set-site-url.mjs https://www.example.pt
import { readFileSync, writeFileSync } from 'node:fs';

const FILES = ['index.html', 'galeria.html', 'robots.txt', 'sitemap.xml'];
const CURRENT = 'https://bt-paint-body-website.onrender.com';

const next = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https:\/\/[a-z0-9.-]+$/i.test(next)) {
  console.error('Usage: node scripts/set-site-url.mjs https://www.example.pt');
  process.exit(1);
}

const self = new URL(import.meta.url);
for (const file of [...FILES, 'scripts/set-site-url.mjs']) {
  const path = new URL('../' + file, self);
  const text = readFileSync(path, 'utf8');
  const count = text.split(CURRENT).length - 1;
  if (count) writeFileSync(path, text.replaceAll(CURRENT, next));
  console.log(`${file}: ${count} replaced`);
}
