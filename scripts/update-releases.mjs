// Redraws the releases chart in index.html from GitHub: every published release of the tools on the
// page, from the first one until now, one bar a week. .github/workflows/releases.yml runs it daily.
//
//   node scripts/update-releases.mjs        (GITHUB_TOKEN raises GitHub's rate limit)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const WEEK = 7 * 24 * 60 * 60 * 1000;
const format = (date, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(date);
const shortMonth = (date) => format(date, { month: 'long' }).slice(0, 3);

// The page with its chart redrawn for releases published at `dates`, as of `now`.
export function drawReleases(html, dates, now) {
  const first = new Date(Math.min(...dates));
  // Weeks count back from now, so the last bar is always a whole week and never looks like a drop.
  const weeks = Math.floor((now - first) / WEEK) + 1;
  const start = now - weeks * WEEK;
  const counts = Array(weeks).fill(0);
  for (const date of dates) counts[weeks - 1 - Math.floor((now - date) / WEEK)] += 1;
  const most = Math.max(...counts);
  const bars = counts.map((count) => `<span style="height:${((count / most) * 100).toFixed(1)}%"></span>`).join('');

  // The first release's month, then the start of each later month, thinned out to at most 10 or so, which fit a phone.
  const ticks = [`<span style="left:0.0%">${shortMonth(first)}</span>`];
  const months = weeks / 4.35;
  const step = [1, 2, 3, 6].find((size) => months / size <= 10) ?? 12;
  for (let month = first.getUTCMonth() + 1; ; month += 1) {
    const date = new Date(Date.UTC(first.getUTCFullYear(), month));
    const left = ((date - start) / (now - start)) * 100;
    if (left > 94) break; // no room left for its label
    if (date.getUTCMonth() % step || left < 7.5) continue; // or it would touch the first label
    ticks.push(`<span style="left:${left.toFixed(1)}%">${date.getUTCMonth() ? shortMonth(date) : date.getUTCFullYear()}</span>`);
  }

  const day = { day: 'numeric', month: 'long', year: 'numeric' };
  const replace = (pattern, text) => {
    if (!pattern.test(html)) throw new Error(`index.html has no match for ${pattern}`);
    html = html.replace(pattern, (_, before, after) => before + text + after);
  };
  replace(/(<span id="releases-title">).*?(<\/span>)/, `<strong>${dates.length.toLocaleString('en-GB')} releases</strong> since ${format(first, { month: 'long', year: 'numeric' })}`);
  replace(/(<div class="release-bars" role="img" aria-label=").*?(<\/div>)/, `Releases per week across the tools above, ${format(first, day)} to ${format(now, day)}.">${bars}`);
  replace(/(<div class="release-axis" aria-hidden="true">).*?(<\/div>)/, ticks.join(''));
  return html;
}

async function releaseDates(repository) {
  const dates = [];
  const headers = process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
  for (let page = 1; ; page += 1) {
    const response = await fetch(`https://api.github.com/repos/sqlstack-io/${repository}/releases?per_page=100&page=${page}`, { headers });
    if (!response.ok) throw new Error(`${repository}: GitHub answered ${response.status}`);
    const releases = await response.json();
    for (const release of releases) if (!release.draft) dates.push(Date.parse(release.published_at));
    if (releases.length < 100) break;
  }
  if (!dates.length) throw new Error(`${repository}: no releases found`);
  return dates;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = new URL('../index.html', import.meta.url);
  const html = readFileSync(page, 'utf8');
  const tools = [...html.matchAll(/<article class="tool (\w+)"/g)].map(([, tool]) => tool); // named as their repositories
  const dates = (await Promise.all(tools.map(releaseDates))).flat();
  writeFileSync(page, drawReleases(html, dates, Date.now()));
  console.log(`${dates.length} releases of ${tools.join(', ')}`);
}
