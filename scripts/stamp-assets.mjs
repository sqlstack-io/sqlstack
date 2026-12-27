// Stamps each stylesheet and script that index.html loads with a hash of its content, such as
// styles.css?v=3f2a9c1e. Their names don't change between deploys, so without it a browser can pair
// a new index.html with a stylesheet or script it cached before the deploy.
//
//   node scripts/stamp-assets.mjs           update the stamps in index.html
//   node scripts/stamp-assets.mjs --check   fail if a stamp is out of date (CI)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const page = new URL('../index.html', import.meta.url);
const html = readFileSync(page, 'utf8');
const stamped = html.replace(/(\s(?:href|src|data-style|data-src)=")([\w./-]+\.(?:css|js))(?:\?v=[^"]*)?(?=")/g, (_, before, file) => {
  const hash = createHash('sha256').update(readFileSync(new URL(`../${file}`, import.meta.url))).digest('hex').slice(0, 8);
  return `${before}${file}?v=${hash}`;
});

if (stamped === html) process.exit(0);
if (process.argv.includes('--check')) {
  console.error('index.html links a stylesheet or script with an out-of-date stamp. Run: npm run stamp');
  process.exit(1);
}
writeFileSync(page, stamped);
