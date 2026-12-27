// Draws the history chart in index.html: commits a day to every public SQLStack repository, with the
// moments that matter marked on it. Cloudflare Pages runs it on every deploy (npm run build) and
// .github/workflows/daily-deploy.yml can ask for a deploy each day. It reads the repositories with git,
// so it needs no token.
//
//   npm run build
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

// Every public repository of the organization that isn't a fork. The daily workflow fails when one is missing.
const REPOSITORIES = ['.github', 'dagnet', 'docs-redirect', 'fensu', 'fensu-docs', 'sqlbabel', 'sqlbabel-evidence', 'sqlbuild', 'sqlclean', 'sqlload', 'sqlmetric', 'sqlstack', 'sqltide', 'streambuild-docs'];
// SQLBuild's earlier history was imported on its first morning, as commits timed a minute apart.
const IMPORTED = { repository: 'sqlbuild', before: Date.parse('2026-05-03T12:00:00Z') };
// A tool's first release has no `what`. Each links to the release or pull request that shows it. One that
// covers two pull requests has an `and` with its own link, and a `title` to say more when pointed at.
const MILESTONES = [
  { date: '2026-05-05', tool: 'SQLBuild', link: 'releases/tag/v0.2.0' },
  { date: '2026-07-19', tool: 'Fensu', link: 'releases/tag/v0.2.0' },
  { date: '2026-07-31', tool: 'SQLTide', link: 'releases/tag/v0.2.0' },
  { date: '2026-09-09', tool: 'Fensu', what: 'for Rust', link: 'releases/tag/v0.15.0' },
  { date: '2026-10-16', tool: 'SQLBuild', what: 'moves to Rust', link: 'pull/1116' },
  { date: '2026-10-31', tool: 'SQLClean', link: 'releases/tag/v0.1.0' },
  { date: '2026-11-03', tool: 'SQLLoad', link: 'releases/tag/v0.1.0' },
  { date: '2026-11-06', tool: 'SQLBuild', what: 'orchestrator', link: 'pull/1282', and: { what: 'UI', link: 'pull/1329' }, title: 'Orchestrator merged 5 Nov, UI merged 6 Nov' },
  { date: '2026-11-10', tool: 'SQLBabel', link: 'releases/tag/v0.3.0' },
  { date: '2026-12-20', tool: 'SQLMetric', link: 'releases/tag/v0.1.0' },
  { date: '2026-12-20', tool: 'DagNet', link: 'releases/tag/v0.0.2' },
];

const DAY = 24 * 60 * 60 * 1000;
const AVERAGE = 14; // days in the trend line
const NARROWEST = 820; // px: the chart's width in the narrowest window that shows a bar a day
const MARGIN = 24; // px: how far a label may run into the page's margin, which is 39px wide there

const format = (date, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(date);
const shortMonth = (date) => format(date, { month: 'long' }).slice(0, 3);
const round = (value) => Number(value.toFixed(2));

// Bars from [start, width, height] in days and hundredths of the tallest, standing on y = 100.
const barsPath = (bars) => bars.filter(([, , height]) => height).map(([x, width, height]) => `M${round(x)} 100v-${round(height)}h${round(width)}V100z`).join('');

// Rows for labels standing over their dates, so that no label or stem runs through another label. An
// earlier label goes above the ones it would run into; one near the right edge is written to the left.
function placeLabels(milestones, days) {
  const boxes = milestones.map(({ day, text, what }) => {
    const x = ((day + 0.5) / days) * NARROWEST;
    const width = text.length * (what ? 6.4 : 7.7) + 12; // a tool's name alone is set larger
    const flipped = x + width > NARROWEST + MARGIN;
    return { x, flipped, left: flipped ? x - width : x, right: flipped ? x : x + width, row: 0 };
  });
  const crosses = (upper, lower) => upper.x > lower.left && upper.x < lower.right;
  const clash = (a, b) => (a.row === b.row ? a.left < b.right && b.left < a.right : a.row > b.row ? crosses(a, b) : crosses(b, a));
  for (let index = boxes.length - 1; index >= 0; index -= 1) {
    const placed = boxes.slice(index + 1);
    while (placed.some((other) => clash(boxes[index], other)) && boxes[index].row < boxes.length) boxes[index].row += 1;
  }
  return boxes;
}

// The page with its chart redrawn. `commits` are the times of the commits it counts, and `now` ends it
// at the last whole day, because a day that has just begun would always look like a drop.
export function drawHistory(html, { commits, releases }, now, milestones = MILESTONES) {
  const start = Math.floor(Math.min(...commits) / DAY) * DAY;
  const end = Math.floor(now / DAY) * DAY;
  const days = (end - start) / DAY;
  const counts = Array(days).fill(0);
  for (const commit of commits) if (commit < end) counts[Math.floor((commit - start) / DAY)] += 1;
  const total = counts.reduce((sum, count) => sum + count, 0);
  const sum = (from, to) => counts.slice(Math.max(0, from), to).reduce((all, count) => all + count, 0);

  // Weeks for phones count back from the end, so only the first can be short.
  const weeks = [];
  for (let to = days; to > 0; to -= 7) weeks.unshift([Math.max(0, to - 7), to]);
  const mostDay = Math.max(...counts);
  const mostWeek = Math.max(...weeks.map(([from, to]) => sum(from, to)));
  const trend = (scale) => counts.map((_, day) => `${day ? 'L' : 'M'}${day + 0.5} ${round(100 - (sum(day - AVERAGE + 1, day + 1) / Math.min(day + 1, AVERAGE)) * scale)}`).join('');
  const draw = (name, bars, scale) => `<svg class="history-${name}" viewBox="0 0 ${days} 136" preserveAspectRatio="none" aria-hidden="true"><path id="history-${name}" class="bars" d="${barsPath(bars)}"/><use class="reflection" href="#history-${name}" transform="matrix(1 0 0 -.35 0 135)"/><path class="trend" d="${trend(scale)}"/></svg>`;

  const months = [`<span style="left:0%">${shortMonth(start)}</span>`];
  const step = [1, 2, 3, 6].find((size) => days / 30.4 / size <= 10) ?? 12;
  const first = new Date(start);
  for (let month = first.getUTCMonth() + 1; ; month += 1) {
    const date = new Date(Date.UTC(first.getUTCFullYear(), month));
    const left = ((date - start) / DAY / days) * 100;
    if (left > 92) break; // no room left for its label
    if (date.getUTCMonth() % step || left < 9) continue; // or it would touch the first label
    months.push(`<span style="left:${round(left)}%">${date.getUTCMonth() ? shortMonth(date) : date.getUTCFullYear()}</span>`);
  }

  const marks = milestones.map((mark) => ({ ...mark, day: (Date.parse(mark.date) - start) / DAY, text: [mark.tool, mark.what, mark.and && `and ${mark.and.what}`].filter(Boolean).join(' ') })).filter(({ day }) => day < days);
  const boxes = placeLabels(marks, days);
  const list = marks.map((mark, index) => {
    const { row, flipped } = boxes[index];
    const tool = mark.tool.toLowerCase();
    const link = (to, text) => `<a href="https://github.com/sqlstack-io/${tool}/${to}">${text}</a>`;
    const what = mark.what ? ` ${mark.what}` : '<span class="first">, first release</span>';
    return `<li class="${tool}${mark.what ? '' : ' is-first'}${flipped ? ' is-flipped' : ''}" style="--x:${round(((mark.day + 0.5) / days) * 100)}%;--row:${row}"><time datetime="${mark.date}">${format(Date.parse(mark.date), { day: 'numeric' })} ${shortMonth(Date.parse(mark.date))}</time><span class="mark"${mark.title ? ` title="${mark.title}"` : ''}>${link(mark.link, `<b>${mark.tool}</b>${what}`)}${mark.and ? ` and ${link(mark.and.link, mark.and.what)}` : ''}</span></li>`;
  }).join('');

  const number = (value) => value.toLocaleString('en-GB');
  const long = (date) => format(date, { day: 'numeric', month: 'long', year: 'numeric' });
  const through = end - DAY;
  const figure = `<figure class="history" aria-labelledby="history-title" data-start="${new Date(start).toISOString().slice(0, 10)}" data-through="${new Date(through).toISOString().slice(0, 10)}" data-commits="${counts.join(',')}" style="--rows:${Math.max(0, ...boxes.map(({ row }) => row)) + 1}">
          <figcaption>
            <span id="history-title"><strong>${number(total)} commits</strong> and <strong>${number(releases)} releases</strong> since ${format(start, { month: 'long', year: 'numeric' })}</span>
            <a href="https://github.com/sqlstack-io">Release notes on GitHub <span aria-hidden="true">↗</span></a>
          </figcaption>
          <div class="history-chart">
            <div class="history-plot" role="img" aria-label="Commits per day, ${long(start)} to ${long(through)}. The busiest day had ${mostDay}.">${draw('days', counts.map((count, day) => [day + 0.15, 0.7, (count / mostDay) * 100]), 100 / mostDay)}${draw('weeks', weeks.map(([from, to]) => [from, to - from - (to < days ? 1 : 0) || 0.5, (sum(from, to) / mostWeek) * 100]), 700 / mostWeek)}</div>
            <div class="history-months" aria-hidden="true">${months.join('')}</div>
            <ol class="history-marks" aria-label="Milestones">${list}</ol>
          </div>
          <p class="history-note">Commits to the main branch of every public SQLStack repository. The line is the ${AVERAGE}-day average.</p>
        </figure>`;
  const pattern = /<figure class="history"[\s\S]*?<\/figure>/;
  if (!pattern.test(html)) throw new Error('index.html has no history chart');
  return html.replace(pattern, () => figure);
}

async function readHistory() {
  const git = async (...parameters) => (await promisify(execFile)('git', parameters, { maxBuffer: 64 * 1024 * 1024 })).stdout.split('\n').filter(Boolean);
  const folder = mkdtempSync(join(tmpdir(), 'history-'));
  const history = { commits: [], releases: 0 };
  try {
    await Promise.all(REPOSITORIES.map(async (repository) => {
      const clone = join(folder, repository);
      await git('clone', '--quiet', '--bare', '--single-branch', '--filter=tree:0', `https://github.com/sqlstack-io/${repository}.git`, clone);
      // Every tag is a release. The clone itself lacks any that isn't on main, such as SQLClean's first.
      const tags = await git('-C', clone, 'ls-remote', '--tags', '--refs', 'origin');
      history.releases += tags.length;
      for (const line of await git('-C', clone, 'log', '--no-merges', '--format=%aI %an')) {
        const [time] = line.split(' ', 1);
        const commit = Date.parse(time);
        if (line.endsWith('[bot]')) continue;
        if (repository === IMPORTED.repository && commit < IMPORTED.before) continue;
        history.commits.push(commit);
      }
    }));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  return history;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = new URL('../index.html', import.meta.url);
  const history = await readHistory();
  writeFileSync(page, drawHistory(readFileSync(page, 'utf8'), history, Date.now()));
  console.log(`${history.commits.length} commits, ${history.releases} releases`);
}
