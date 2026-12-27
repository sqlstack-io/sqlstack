# SQLStack

The SQLStack website: Rust-backed SQL and Python tools for data engineers.

## Local preview

Serve this directory with any static web server. For example:

```sh
python3 -m http.server 4173
```

Open `http://localhost:4173`. No build step or package installation is required to preview the site.

The page uses self-hosted Inter and Space Grotesk fonts. Their licenses are included in
`assets/fonts/`. Product icons are optimized PNG derivatives of the original brand artwork.
The header uses the SQLStack logo lockup (mark and wordmark) as transparent light and dark PNGs in
`assets/icons/sqlstack-lockup.png` and `assets/icons/sqlstack-lockup-dark.png`.
`assets/icons/sqlstack.png` and `sqlstack-dark.png` are the mark alone, cropped from the same
artwork, for product sites that credit SQLStack.

Each tool card plays the demo from that product's front page. SQLBuild, SQLTide and SQLBabel show the
same HTML windows as the heroes of their sites: `ui/` holds each one's script and styles, adapted from
`website/public/ui-hero.js` (`pg-hero.js` for SQLBabel) and `styles.css` in that product's repository.
SQLLoad, SQLClean and Fensu type one of their front page's terminal panels, copied into `index.html`.
`tools.js` starts, pauses and restarts all six. Copy changes across by hand when a product's hero changes.

The history chart shows commits per day to every public SQLStack repository, without merges, `[bot]` commits
and SQLBuild's imported first commits. `npm run build` draws it into `index.html`, from the milestones and
repositories listed in `scripts/update-history.mjs`. Local previews and tests show the copy in the repository.

To keep the chart current without commits, set the Cloudflare Pages build command to `npm run build`, save a
Pages deploy hook for `main` as the `CLOUDFLARE_DEPLOY_HOOK` Actions secret, run the Daily deploy workflow
once, then uncomment its schedule. GitHub pauses the schedule after 60 days without repository activity.

The theme defaults to the system preference. The accessible header toggle saves an explicit
light/dark preference in the browser. Without JavaScript, the page remains usable in light mode.

## Checks

Browser tests cover theme selection and persistence, keyboard navigation, responsive layouts,
product statuses, sharing metadata, image dimensions and favicon transparency. They require Node.js and Python 3:

```sh
npm ci
npx playwright install chromium
npm test
```

After changing `styles.css` or a script, run `npm run stamp`. It gives the file a new content
stamp in `index.html`, so browsers fetch it again instead of reusing the copy from before the
deploy. CI fails when a stamp is out of date.

`CHROMIUM_EXECUTABLE_PATH` can point to an existing Chromium installation instead of downloading one.
The test server starts and stops automatically. The Website checks workflow in GitHub Actions runs
the same checks and deploys nothing.

## Sharing assets

`favicon.ico` contains transparent 16px, 32px and 48px icons. The PNG favicons preserve the same
original SQLStack mark without its former white backing. The existing theme script selects a white
variant for dark browser chrome using the system preference, independently of the page's theme
override. The 180px Apple home-screen icon retains its opaque background.
`assets/og-sqlstack-card.png` is an opaque 1200 × 630 sharing card using the original SQLStack
mark and the site's Inter typography on a near-black background. Its branding and text fit
inside the central 630px square so small thumbnail crops retain the complete message. The previous
`assets/og-sqlstack-dark.png` and `assets/og-sqlstack.png` remain available for cached metadata. These use the original raster artwork,
not replacement logos or SVG originals.

Canonical and Open Graph/Twitter URLs target `https://sqlstack.io/`. Local previews can verify the
metadata and assets, but public social-crawler validation requires a separately authorized deployment.
