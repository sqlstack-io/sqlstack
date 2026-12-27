// Captures the control plane UIs that sqlbuild.com and sqltide.io show in their heroes, for the tool
// cards. Run it again when either site changes its hero:
//
//   node scripts/capture-ui.mjs
//
// Each UI is saved in both themes at three crops, which index.html picks from by card width: the whole
// window, the page without its sidebar, and the sites' own compact window for phones.
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const out = new URL('../assets/ui/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
for (const [tool, site] of [['sqlbuild', 'https://sqlbuild.com/'], ['sqltide', 'https://sqltide.io/']]) {
  for (const colorScheme of ['light', 'dark']) {
    for (const [crop, width] of [['window', 760], ['page', 760], ['compact', 420]]) {
      // With reduced motion the sites hold the UI on its first state.
      const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, colorScheme, reducedMotion: 'reduce' });
      await page.goto(site);
      await page.addStyleTag({ content: `
        [data-uilive] { width: ${width}px !important; max-width: none !important; flex: none !important; }
        .uil-win { border: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
        .uil-cursor { display: none !important; }` });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1000);
      const clip = await page.evaluate((whole) => {
        const box = document.querySelector(whole ? '.uil-win' : '.uil-main').getBoundingClientRect();
        // The page ends a margin below its last panel.
        const bottom = whole ? box.bottom : Math.max(...[...document.querySelectorAll('.uil-main .uil-panel')].map((panel) => panel.getBoundingClientRect().bottom)) + 12;
        return { x: Math.ceil(box.left), y: Math.ceil(box.top), width: Math.floor(box.width), height: Math.floor(bottom - box.top) };
      }, crop !== 'page');
      const file = `${out}${tool}-${crop}${colorScheme === 'dark' ? '-dark' : ''}.webp`;
      // Lossless WebP keeps the small text sharp.
      execFileSync('magick', ['png:-', '-define', 'webp:lossless=true', file], { input: await page.screenshot({ clip }) });
      console.log(file.slice(out.length), `${clip.width}x${clip.height}`);
      await page.close();
    }
  }
}
await browser.close();
