import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { drawHistory } from '../scripts/update-history.mjs';

// A point on screen where this hero layer is the one on top. Each layer's link covers its whole
// stack and takes the pointer only over the shapes it draws, so the link's centre may be another layer.
function pointOn(layer) {
  return layer.evaluate((link) => {
    link.scrollIntoView({ block: 'center' });
    const box = link.getBoundingClientRect();
    for (let y = box.bottom - 1; y > box.top; y -= 3) {
      for (let x = box.left + 1; x < box.right; x += 3) {
        if (document.elementFromPoint(x, y)?.closest('a') === link) return [x, y];
      }
    }
    throw new Error(`no visible point on ${link.dataset.layer}`);
  });
}

for (const system of ['light', 'dark']) {
  test(`theme follows ${system} system preference until an explicit keyboard choice`, async ({ page }) => {
    const other = system === 'light' ? 'dark' : 'light';
    await page.emulateMedia({ colorScheme: system });
    await page.goto('/');
    const toggle = page.getByRole('button', { name: 'Dark mode', exact: true });
    await expect(page.locator('html')).toHaveCSS('color-scheme', system);
    await expect(toggle).toHaveAttribute('aria-pressed', String(system === 'dark'));
    await expect(page.locator('[data-favicon]')).toHaveAttribute('href', `assets/favicon${system === 'dark' ? '-dark' : ''}-32.png?v=2`);

    await page.emulateMedia({ colorScheme: other });
    await expect(page.locator('html')).toHaveCSS('color-scheme', other);
    await expect(page.locator('[data-favicon]')).toHaveAttribute('href', `assets/favicon${other === 'dark' ? '-dark' : ''}-32.png?v=2`);
    await page.emulateMedia({ colorScheme: system });
    await expect(page.locator('html')).toHaveCSS('color-scheme', system);

    await toggle.focus();
    await page.keyboard.press(system === 'light' ? 'Space' : 'Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', String(other === 'dark'));
    await expect(page.locator('html')).toHaveCSS('color-scheme', other);
    await page.reload();
    await expect(page.locator('html')).toHaveCSS('color-scheme', other);
    await page.emulateMedia({ colorScheme: other });
    await page.emulateMedia({ colorScheme: system });
    await expect(page.locator('html')).toHaveCSS('color-scheme', other);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', other === 'dark' ? '#0d0f12' : '#ffffff');
    await expect(page.locator('[data-favicon]')).toHaveAttribute('href', `assets/favicon${system === 'dark' ? '-dark' : ''}-32.png?v=2`);
  });
}

test('theme control remains usable when browser storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage is blocked', 'SecurityError'); },
    });
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Dark mode', exact: true }).click();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
});

test('tools, stack layers, sharing assets and responsive layout work in both themes', async ({ page, request }) => {
  const tools = [
    ['SQLBuild', 'https://sqlbuild.com'],
    ['SQLTide', 'https://sqltide.io/'],
    ['SQLLoad', 'https://sqlload.io'],
    ['SQLClean', 'https://sqlclean.io'],
    ['Fensu', 'https://fensu.io/'],
    ['SQLBabel', 'https://sqlbabel.io'],
  ];
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The data platform a team of three can run.');
    await expect(page.locator('.hero .lede')).toHaveText('SQL is easy to write now. Knowing it’s right, and keeping it that way, is the work.', { useInnerText: true });
    await expect(page.locator('.hero .actions')).toContainText('Use one, or use them all.');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('Independent tools. Shared foundations.');
    const logo = page.getByRole('link', { name: 'SQLStack home', exact: true }).locator('img:visible');
    await expect(logo).toHaveAttribute('src', `assets/icons/sqlstack-lockup${theme === 'dark' ? '-dark' : ''}.png`);
    await expect(page.getByRole('link', { name: 'SQLStack on GitHub', exact: true })).toHaveAttribute('href', 'https://github.com/sqlstack-io');
    await expect(page.getByRole('link', { name: 'SQLStack on Discord', exact: true })).toHaveAttribute('href', 'https://discord.com/invite/gATNYuBK6');

    const grid = page.locator('.tool-grid');
    const names = page.getByRole('navigation', { name: 'All tools' });
    const batch = page.getByRole('navigation', { name: 'Batch tools' });
    const streaming = page.getByRole('navigation', { name: 'Streaming tools' });
    for (const [name, website] of tools) {
      // One card shows at a time; focusing a tool's name beside the mark picks it, and the name links to its site.
      const label = names.getByRole('link', { name, exact: true });
      await expect(label).toHaveAttribute('href', website);
      await label.focus();
      await expect(label).toHaveClass(/is-on/);
      await expect(grid.getByRole('link', { name: /website$/ })).toHaveCount(1);
      await expect(grid.getByRole('link', { name: `${name} website`, exact: true })).toHaveAttribute('href', website);
      const panel = grid.getByRole('link', { name: `${name} at ${new URL(website).host}`, exact: true });
      await expect(panel).toHaveAttribute('href', website);
      // Picking out the panel also picks out the header link to the same site.
      const headName = grid.locator('.tool-name:visible');
      await expect(headName).toHaveCSS('text-decoration-line', 'none');
      await panel.focus();
      await expect(headName).toHaveCSS('text-decoration-line', 'underline');
      const layer = (name === 'SQLTide' ? streaming : batch).getByRole('link', { name: new RegExp(`^${name} `) });
      await expect(layer).toHaveAttribute('href', website);
    }
    await expect(batch.getByRole('link')).toHaveCount(5);
    await expect(streaming.getByRole('link')).toHaveCount(3);
    await expect(streaming.getByRole('link', { name: /^SQLBuild / })).toHaveCount(0);

    // A layer's name shows only while it is pointed at, in place of its stack's caption.
    await page.setViewportSize({ width: 1280, height: 800 });
    const tide = streaming.getByRole('link', { name: /^SQLTide / });
    const caption = page.locator('.stack-visual', { has: streaming }).locator('.stack-caption');
    await expect(tide).toHaveAccessibleName('SQLTide Streaming pipelines for ClickHouse');
    await expect(tide.locator('.label')).toHaveCSS('opacity', '0');
    await expect(caption).toHaveText('Streaming');
    await page.mouse.move(...await pointOn(tide));
    await expect(tide.locator('.label')).toHaveCSS('opacity', '1');
    await expect(caption).toHaveCSS('opacity', '0');
    await page.mouse.move(5, 5);
    await expect(tide.locator('.label')).toHaveCSS('opacity', '0');
    await names.getByRole('link', { name: 'SQLBuild', exact: true }).focus();
    await expect(page.getByRole('article', { name: 'SQLBuild', exact: true })).toHaveAccessibleDescription(/^SQL and Python transformations and orchestration\. /);

    for (const width of [320, 390, 700, 768, 1101, 1536]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Snippets wrap rather than run past the card edge.
      expect(await page.locator('.tool .terminal').evaluateAll((panels) => panels.filter((panel) => panel.scrollWidth > panel.clientWidth).length)).toBe(0);
      await page.evaluate(() => scrollTo(0, 0));
      await expect(page.getByRole('button', { name: 'Dark mode', exact: true })).toBeInViewport();
    }
    await page.getByRole('link', { name: 'Skip to tools', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#tools$/);
    await page.keyboard.press('Tab');
    await expect(names.getByRole('link', { name: 'SQLClean', exact: true })).toBeFocused();
  }

  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://sqlstack.io/');
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', 'https://sqlstack.io/');
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
    await expect(page.locator(selector)).toHaveAttribute('content', 'https://sqlstack.io/assets/og-sqlstack-card.png');
  }
  for (const [path, width, height] of [
    ['/assets/og-sqlstack-card.png', 1200, 630],
    ['/assets/icons/sqlstack-lockup.png', 432, 102],
    ['/assets/icons/sqlstack-lockup-dark.png', 432, 102],
    ['/assets/favicon-16.png', 16, 16],
    ['/assets/favicon-32.png', 32, 32],
    ['/assets/favicon-dark-32.png', 32, 32],
    ['/assets/apple-touch-icon.png', 180, 180],
  ]) {
    const response = await request.get(path);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toBe('image/png');
    const png = await response.body();
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
  }
  const icon = await request.get('/favicon.ico');
  expect(icon.ok()).toBe(true);
  const ico = await icon.body();
  expect(ico.readUInt16LE(2)).toBe(1);
  expect(ico.readUInt16LE(4)).toBe(3);
  expect([ico[6], ico[22], ico[38]]).toEqual([16, 32, 48]);

  for (const path of ['/assets/favicon-16.png', '/assets/favicon-32.png', '/assets/favicon-dark-32.png', '/favicon.ico']) {
    const pixels = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const corners = [0, canvas.width - 1, canvas.width * (canvas.height - 1), canvas.width * canvas.height - 1];
      return {
        corners: corners.map((pixel) => data[pixel * 4 + 3]),
        opaquePixels: Array.from(data).filter((value, index) => index % 4 === 3 && value === 255).length,
      };
    }, path);
    expect(pixels.corners, path).toEqual([0, 0, 0, 0]);
    expect(pixels.opaquePixels, path).toBeGreaterThan(0);
  }
});

test('the tool card stays on SQLBuild until another tool in the list is pointed at', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/#tools');
  const shown = page.locator('article.tool.is-active');
  await page.clock.fastForward(30_000);
  await expect(shown).toHaveAccessibleName('SQLBuild');
  // Passing over the hero lights its layer but leaves the card alone.
  const layer = page.getByRole('navigation', { name: 'Batch tools' }).getByRole('link', { name: /^SQLClean / });
  await page.mouse.move(...await pointOn(layer));
  await expect(layer).toHaveClass(/is-active/);
  await page.clock.runFor(1000);
  await expect(shown).toHaveAccessibleName('SQLBuild');
  // So does passing over a layer that still has focus.
  await layer.focus();
  await page.mouse.move(5, 5);
  const list = page.getByRole('navigation', { name: 'All tools' });
  await list.getByRole('link', { name: 'SQLBuild', exact: true }).locator('.label').hover();
  await page.clock.runFor(1000);
  await expect(shown).toHaveAccessibleName('SQLBuild');
  await page.mouse.move(...await pointOn(layer));
  await page.clock.runFor(1000);
  await expect(shown).toHaveAccessibleName('SQLBuild');
  const name = list.getByRole('link', { name: 'SQLClean', exact: true });
  await name.locator('.label').hover();
  await page.clock.runFor(1000);
  await expect(shown).toHaveAccessibleName('SQLClean');
});

test('the SQLBuild, SQLTide and SQLBabel UIs draw at a readable size in the page theme', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, sidebar] of [[320, false], [390, false], [768, false], [1000, false], [1101, false], [1280, false], [1440, true], [1669, true]]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto('/');
      for (const [tool, prefix] of [['SQLBuild', 'sqb'], ['SQLTide', 'sqt'], ['SQLBabel', 'sbl']]) {
        await page.getByRole('navigation', { name: 'All tools' }).getByRole('link', { name: tool, exact: true }).focus();
        const holder = page.locator('article.tool.is-active .ui-window');
        await holder.scrollIntoViewIfNeeded();
        const ui = holder.locator(`.${prefix}-win`);
        await expect(ui).toBeVisible();
        if (tool !== 'SQLBabel') {
          await expect(ui.locator(`.${prefix}-side`)).toBeVisible({ visible: sidebar });
          await expect(ui.locator('img:visible')).toHaveCount(sidebar ? 1 : 0);
        }
        const light = await ui.evaluate((element) => getComputedStyle(element).backgroundColor === 'rgb(255, 255, 255)');
        expect(light).toBe(theme === 'light');
        // Drawn at its own size or larger, filling the card, with nothing cut off at the sides.
        const [drawn, laidOut, room] = await ui.evaluate((element) => [element.getBoundingClientRect().width, element.offsetWidth, element.closest('.ui-window').clientWidth]);
        expect(drawn).toBeGreaterThanOrEqual(laidOut - 0.5);
        expect(Math.abs(drawn - room)).toBeLessThan(1);
        const parts = ui.locator({ sqb: '.sqb-main, .sqb-metrics > div', sqt: '.sqt-main', sbl: '.sbl-code pre, .sbl-panel' }[prefix]);
        expect(await parts.evaluateAll((all) => all.filter((part) => part.scrollWidth > part.clientWidth).length), `${tool} at ${width}`).toBe(0);
      }
    }
  }
});

test('the part of a demo that is on screen is never empty, before it plays or while it waits', async ({ page }) => {
  // The words in the demo's panel that are inside the window. A terminal's first frame is its prompt.
  const shown = (key) => page.locator(`article.${key} [data-ui]`).evaluate((demo) => {
    const prompt = demo.querySelector('.cmd');
    const elements = [...demo.querySelectorAll('*')].filter((element) => {
      const box = element.getBoundingClientRect();
      const words = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.data.trim());
      return (words || element === prompt) && !element.closest('.demo-bar') && box.height > 0 && box.top < innerHeight && box.bottom > 0
        && getComputedStyle(element).visibility === 'visible';
    });
    return elements.length;
  });
  for (const [width, height] of [[1990, 1300], [2560, 1300], [1440, 900], [1280, 1600], [768, 1366], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const top = await page.locator('article.sqlbuild [data-ui]').evaluate((demo) => demo.getBoundingClientRect().top);
    if (width === 1990) expect(top).toBeLessThan(height - 200); // the window this went wrong in
    if (top < height - 60) expect(await shown('sqlbuild'), `at load, ${width}x${height}`).toBeGreaterThan(0);
    for (const key of ['sqltide', 'sqlload', 'sqlclean', 'fensu', 'sqlbabel', 'sqlbuild']) {
      // Pick it, with only its top edge showing.
      await page.evaluate((tool) => {
        document.querySelector(`.tool-mark a[data-layer="${tool}"]`).focus({ preventScroll: true });
        scrollBy(0, document.querySelector(`article.${tool} [data-ui]`).getBoundingClientRect().top - innerHeight + 80);
      }, key);
      expect(await shown(key), `${key}, ${width}x${height}`).toBeGreaterThan(0);
      // The drawn pointer starts outside the window it is about to move into.
      const inside = await page.locator(`article.${key} svg[class$="-cursor"]`).evaluateAll((cursors) => cursors.filter((cursor) => cursor.getBoundingClientRect().left < cursor.parentElement.getBoundingClientRect().right).length);
      expect(inside, `${key} pointer, ${width}x${height}`).toBe(0);
    }
  }
});

test('a UI plays only while its card is on screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 640 });
  await page.goto('/');
  const build = page.locator('.sqb-win');
  await page.waitForTimeout(3500);
  await expect(build).toHaveAttribute('data-phase', 'idle');
  await page.locator('article.sqlbuild .ui-window').scrollIntoViewIfNeeded();
  await expect(build).toHaveAttribute('data-phase', 'running', { timeout: 10_000 });

  // Off screen or in a hidden tab it stops where it is, then goes on from there.
  const built = async () => Number((await build.textContent()).match(/(\d+) of 15 built/)?.[1] ?? 0);
  const hideTab = (hidden) => page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  for (const [pause, resume] of [
    [() => page.evaluate(() => scrollTo(0, 0)), () => page.locator('article.sqlbuild .ui-window').scrollIntoViewIfNeeded()],
    [() => hideTab(true), () => hideTab(false)],
  ]) {
    await expect.poll(built).toBeGreaterThan(0);
    await pause();
    await page.waitForTimeout(400);
    const paused = await built();
    await page.waitForTimeout(1000);
    expect(await built()).toBe(paused);
    await resume();
    // Starting over would take 3 s to build its first node.
    await expect.poll(built, { timeout: 1500 }).toBeGreaterThan(paused);
  }

  // Hidden behind another card it stops too, and starts again from the beginning when picked.
  const names = page.getByRole('navigation', { name: 'All tools' });
  await names.getByRole('link', { name: 'SQLTide', exact: true }).focus();
  await expect(page.locator('.sqt-win')).toBeVisible();
  await page.waitForTimeout(500);
  const hidden = await build.textContent();
  await page.waitForTimeout(1000);
  expect(await build.textContent()).toBe(hidden);
  await names.getByRole('link', { name: 'SQLBuild', exact: true }).focus();
  await expect(build).toHaveAttribute('data-phase', 'idle');
  await expect(build).toContainText('15 nodes out of date');
  await expect(build).toHaveAttribute('data-phase', 'running', { timeout: 10_000 });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.locator('article.sqlbuild .ui-window').scrollIntoViewIfNeeded();
  await expect(build).toBeVisible();
  await page.waitForTimeout(3500);
  await expect(build).toHaveAttribute('data-phase', 'idle');
});

for (const [tool, first, last] of [
  ['SQLLoad', 'sqlload plan', 'peak memory'],
  ['SQLClean', 'sqlclean check', 'Found 2 problems'],
  ['Fensu', 'fensu check', 'Found 1 fault'],
  ['SQLBabel', 'Parse as Snowflake', 'Translated and ran'],
]) {
  test(`the ${tool} demo plays once, rests on its result and starts again when picked`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.locator('.tool-grid').scrollIntoViewIfNeeded();
    const names = page.getByRole('navigation', { name: 'All tools' });
    const demo = page.locator(`article.${tool.toLowerCase()} [data-ui]`);
    const start = demo.getByText(first).first();
    const end = demo.getByText(last).first();
    const heights = new Set();
    const settle = async () => {
      while (!await end.isVisible()) {
        heights.add(await demo.evaluate((element) => element.offsetHeight));
        await page.waitForTimeout(100);
      }
      heights.add(await demo.evaluate((element) => element.offsetHeight));
    };
    const shown = () => demo.evaluate((element) => element.innerText);

    for (let round = 0; round < 2; round += 1) {
      await names.getByRole('link', { name: tool, exact: true }).focus();
      await expect(start).toBeVisible();
      await expect(end).toBeHidden();
      await settle();
      const result = await shown();
      await page.waitForTimeout(4000);
      expect(await shown()).toBe(result);
      await names.getByRole('link', { name: 'SQLBuild', exact: true }).focus();
    }
    expect(heights.size).toBe(1);

    // Without motion it shows the result straight away.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await names.getByRole('link', { name: tool, exact: true }).focus();
    await expect(end).toBeVisible({ timeout: 1000 });
  });
}

test('a demo picked again while it was still playing starts over cleanly, and reduced motion ends it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.locator('.tool-grid').scrollIntoViewIfNeeded();
  const names = page.getByRole('navigation', { name: 'All tools' });
  const load = names.getByRole('link', { name: 'SQLLoad', exact: true });
  await load.focus();
  await expect(page.locator('article.sqlload').getByText('Loads (3)')).toBeVisible();
  // Which lines show, sampled from the moment it is picked again, as '1' or '0' for each line.
  const samples = await page.evaluate(async () => {
    const link = (key) => document.querySelector(`.tool-mark a[data-layer="${key}"]`);
    link('sqlbuild').focus();
    link('sqlload').focus();
    const seen = [];
    for (let i = 0; i < 30; i += 1) {
      seen.push([...document.querySelectorAll('article.sqlload .ln')].map((line) => (line.style.visibility === 'hidden' ? 0 : 1)).join(''));
      await new Promise((done) => setTimeout(done, 50));
    }
    return seen;
  });
  expect(samples[0]).toMatch(/^10+$/); // only the prompt
  expect(samples.at(-1)).toMatch(/^11/);
  // Only ever from the top down: the run that was cut short would show its next lines out of turn.
  for (const lines of samples) expect(lines).toMatch(/^1*0*$/);

  const end = page.locator('article.sqlload').getByText('peak memory');
  await expect(end).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(end).toBeVisible({ timeout: 500 });
});

test('the page text and metadata never say "AI" or a word starting with "agent"', async ({ page }) => {
  await page.goto('/');
  // Read node by node, so words in neighbouring elements don't run together.
  const texts = await page.evaluate(() => {
    const found = [];
    const nodes = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      if (!nodes.currentNode.parentElement.closest('script, style')) found.push(nodes.currentNode.data);
    }
    for (const attribute of ['content', 'alt', 'title', 'aria-label']) {
      for (const element of document.querySelectorAll(`[${attribute}]`)) found.push(element.getAttribute(attribute));
    }
    return found;
  });
  expect(texts).toContain(await page.title());
  expect(texts.filter((text) => /\b(ai\b|agent)/i.test(text))).toEqual([]);
});

for (const motion of ['no-preference', 'reduce']) {
  test(`the stack ${motion === 'reduce' ? 'holds still' : 'turns'} with prefers-reduced-motion: ${motion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto('/');
    const canvas = page.locator('.stack-visual canvas').first();
    const frame = () => canvas.evaluate((element) => element.toDataURL());
    await page.waitForTimeout(300);
    const first = await frame();
    await page.waitForTimeout(600);
    expect(await frame() !== first).toBe(motion === 'no-preference');
  });
}

for (const input of ['touch', 'mouse']) {
  test(`a stack layer ${input === 'touch' ? 'is picked by a tap' : 'opens its site on a click'} with a ${input}`, async ({ browser }) => {
    const context = await browser.newContext(input === 'touch'
      ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1280, height: 800 } });
    await context.route('https://sqlbuild.com/**', (route) => route.fulfill({ body: 'SQLBuild' }));
    const page = await context.newPage();
    await page.goto('/');
    const layer = page.locator('.stack-labels a[data-layer="sqlload"]').first();
    const at = await pointOn(layer);

    if (input === 'mouse') {
      await page.mouse.click(...await pointOn(page.locator('.stack-labels a[data-layer="sqlbuild"]').first()));
      await page.waitForURL('https://sqlbuild.com/');
    } else {
      for (let tap = 0; tap < 2; tap += 1) {
        await page.touchscreen.tap(...at);
        await expect(layer).toHaveClass(/is-active/);
        await expect(layer.locator('.name')).toBeVisible();
        await expect(page.locator('article.tool.sqlload')).toHaveClass(/is-active/);
        expect(new URL(page.url()).hostname).toBe('127.0.0.1');
      }
      await page.touchscreen.tap(8, 8);
      await expect(layer).not.toHaveClass(/is-active/);
    }
    await context.close();
  });
}

test('a tool name beside the mark shows its card when pointed at and opens its site on a click, and a click on a layer picks it', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.route('https://sqltide.io/**', (route) => route.fulfill({ body: 'SQLTide' }));
  const page = await context.newPage();
  await page.goto('/#tools');
  const name = page.getByRole('navigation', { name: 'All tools' }).getByRole('link', { name: 'SQLTide', exact: true });
  const box = await name.locator('.label').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y - 40);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await expect(name).toHaveClass(/is-on/);
  await expect(page.locator('article.tool.sqltide')).toHaveClass(/is-active/);
  // Tabbing quickly past the last name lands in its card, not in the card that is fading out.
  const names = page.getByRole('navigation', { name: 'All tools' }).getByRole('link');
  await names.first().focus();
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('Tab', { delay: 20 });
  await expect(page.getByRole('link', { name: 'SQLLoad website', exact: true })).toBeFocused();
  // A click on a layer of the mark picks its tool and stays on the page.
  const disc = await page.locator('.tool-mark a[data-layer="fensu"]').evaluate((link) => {
    const box = link.getBoundingClientRect();
    for (let y = box.top + 1; y < box.bottom; y += 3) {
      for (let x = box.left + 1; x < box.right; x += 3) {
        if (document.elementFromPoint(x, y)?.matches('.hit') && document.elementFromPoint(x, y).parentElement === link) return [x, y];
      }
    }
    throw new Error('no visible point on the Fensu disc');
  });
  await page.mouse.click(...disc);
  await expect(page.locator('article.tool.fensu')).toHaveClass(/is-active/);
  await expect(page).toHaveURL(/#tools$/);
  await name.locator('.label').click();
  await page.waitForURL('https://sqltide.io/');
  await context.close();
});

// Opens the page with its chart drawn from this history. It is a real page load, because Chromium 156 sends no
// pointerleave in a page put in place with setContent.
async function openHistory(page, history, now) {
  const body = drawHistory(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), { releases: 0, ...history }, Date.parse(now));
  await page.unrouteAll();
  await page.route((url) => url.pathname === '/', (route) => route.fulfill({ contentType: 'text/html', body }));
  await page.goto('/');
}

test('the history chart has a bar for each whole day, and one for each week on phones', async ({ browser }) => {
  // 1 to 9 December: 2 commits on the 1st, 1 on the 2nd, 4 on the 9th. The 10th isn't over.
  const commits = ['2026-12-01T23:59:59Z', '2026-12-10T00:00:00Z', '2026-12-02T01:30:00+01:00', '2026-12-01T00:00:00Z', ...Array(4).fill('2026-12-09T23:59:59Z')].map((time) => Date.parse(time));
  const history = [{ commits, releases: 1234 }, '2026-12-10T18:00:00Z'];
  const heights = (page, name) => page.locator(`#history-${name}`).evaluate((path) => [...path.getAttribute('d').matchAll(/M([\d.]+) 100v-([\d.]+)/g)].map(([, x, height]) => [Math.floor(x), Number(height)]));

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await openHistory(desktop, ...history);
  await expect(desktop.locator('#history-title')).toHaveText('7 commits and 1,234 releases since December 2026');
  await expect(desktop.locator('.history-weeks')).toBeHidden();
  expect(await heights(desktop, 'days')).toEqual([[0, 50], [1, 25], [8, 100]]);
  const plot = desktop.locator('.history-plot');
  await plot.scrollIntoViewIfNeeded();
  const readout = desktop.locator('.history-readout');
  const { width, height } = await plot.boundingBox();
  for (const [day, text] of [[0, '1 Dec 2026 · 2 commits'], [1, '2 Dec 2026 · 1 commit'], [2, '3 Dec 2026 · 0 commits'], [8, '9 Dec 2026 · 4 commits']]) {
    await plot.hover({ position: { x: ((day + 0.5) / 9) * width, y: height / 2 } });
    await expect(readout).toHaveText(text);
    await expect(readout).toHaveCSS('opacity', '1');
  }
  await desktop.mouse.move(0, 0);
  await expect(readout).toHaveCSS('opacity', '0');
  await desktop.setViewportSize({ width: 600, height: 900 }); // what was pointed at last doesn't stay behind, off the page
  expect(await desktop.evaluate(() => document.documentElement.scrollWidth)).toBe(600);
  await desktop.close();

  // Weeks end on the last day: 1 and 2 December, then the 3rd to the 9th.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const phone = await context.newPage();
  await openHistory(phone, ...history);
  await expect(phone.locator('.history-days')).toBeHidden();
  expect(await heights(phone, 'weeks')).toEqual([[0, 75], [2, 100]]);
  const weeks = phone.locator('.history-plot');
  await weeks.scrollIntoViewIfNeeded();
  const box = await weeks.boundingBox();
  for (const [day, text] of [[1.8, '1 Dec – 2 Dec 2026 · 3 commits'], [2.2, '3 Dec – 9 Dec 2026 · 4 commits']]) {
    await weeks.tap({ position: { x: (day / 9) * box.width, y: 40 } });
    await expect(phone.locator('.history-readout')).toHaveText(text);
    await expect(phone.locator('.history-readout')).toHaveCSS('opacity', '1');
  }
  await phone.locator('.history-note').tap();
  await expect(phone.locator('.history-readout')).toHaveCSS('opacity', '0');
  await context.close();
});

test('the history chart stays readable as it grows', async ({ page }) => {
  for (const now of ['2026-12-27', '2027-04-10', '2027-12-20', '2029-06-20']) {
    await openHistory(page, { commits: [Date.parse('2026-05-03T12:00:00Z')] }, `${now}T12:00:00Z`);
    for (const width of [1440, 901, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const problems = await page.evaluate(() => {
        const box = (element) => element.getBoundingClientRect();
        const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const found = [];
        const labels = [...document.querySelectorAll('.history-marks .mark')].concat(...document.querySelectorAll('.history-months span'));
        labels.forEach((label, index) => {
          if (box(label).left < 0 || box(label).right > innerWidth) found.push(`${label.textContent} is cut off`);
          for (const other of labels.slice(index + 1)) if (overlap(box(label), box(other))) found.push(`${label.textContent} touches ${other.textContent}`);
        });
        if (innerWidth > 900) for (const mark of document.querySelectorAll('.history-marks li')) {
          const x = mark.classList.contains('is-flipped') ? box(mark).right : box(mark).left;
          for (const label of document.querySelectorAll('.history-marks .mark')) {
            const { left, right, top } = box(label);
            if (x > left + 1 && x < right - 1 && top > box(mark).top + 1) found.push(`the stem of ${mark.textContent} crosses ${label.textContent}`);
          }
        }
        if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways');
        return found;
      });
      expect(problems, `${now} at ${width}`).toEqual([]);
    }
  }
});
