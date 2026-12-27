// The tool section as the SQLStack mark (stack.js), opened up: SQLBuild, SQLTide and SQLLoad as the
// brim's strips, the other tools as the discs above them, each named beside its layer, next to the
// card for the tool that is picked. The picked layer lights in its tool's colour and the stack opens
// around it; a click on the mark knocks the layer it hits. Each name links to its tool's site.
// Without this script the cards show as a plain grid.
(() => {
  const TOWER = ['sqlclean', 'fensu', 'sqlbabel', 'sqlbuild', 'sqltide', 'sqlload']; // top to bottom
  const BRIM = ['sqlbuild', 'sqltide', 'sqlload'];
  const DWELL_MS = 50; // how long the pointer stays on a layer before it takes over

  function init(section) {
    const grid = section.querySelector('.tool-grid');
    const tools = [...grid.querySelectorAll(':scope > .tool')].map((article) => {
      const key = [...article.classList].find((name) => name !== 'tool');
      article.id = `tool-${key}`;
      return { key, article, name: article.querySelector('.tool-name').textContent };
    });
    const byKey = (key) => tools.find((tool) => tool.key === key);
    // Scrolling under a still pointer fires pointerenter on whatever is now beneath it. Hover
    // picks a tool only when the pointer itself moved, so scrolling never undoes a choice.
    let lastX = null;
    let lastY = null;
    let moved = false; // whether the pointermove being dispatched moved the pointer
    window.addEventListener('pointermove', (event) => {
      moved = event.clientX !== lastX || event.clientY !== lastY;
      lastX = event.clientX;
      lastY = event.clientY;
    }, { capture: true, passive: true });
    const logos = (tool) => [...tool.article.querySelectorAll('.tool-head img')].map((img) => img.cloneNode());

    const layout = document.createElement('div');
    layout.className = 'tool-x';
    const stack = document.createElement('div');
    stack.className = 'tool-x-stack';
    const mark = document.createElement('div');
    mark.className = 'stack-visual tool-mark';
    mark.setAttribute('data-labels-beside', '');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const names = document.createElement('nav');
    names.className = 'stack-labels';
    names.setAttribute('aria-label', 'All tools');
    for (const key of TOWER) {
      const tool = byKey(key);
      const link = document.createElement('a');
      link.href = tool.article.querySelector('.tool-head').getAttribute('href');
      link.className = key;
      link.dataset.layer = key;
      if (BRIM.includes(key)) link.setAttribute('data-brim', '');
      const label = document.createElement('span');
      label.className = 'label';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = tool.name;
      label.append(...logos(tool), name);
      link.append(label);
      names.append(link);
    }
    mark.append(canvas, names);
    stack.append(mark);
    grid.before(layout);
    layout.append(stack, grid);
    section.classList.add('is-exploded');
    window.SQLStackMark(mark);

    // A layer or name of the mark under the pointer, if any.
    const layerAt = (x, y) => document.elementFromPoint(x, y)?.closest('.tool-mark a[data-layer]')?.dataset.layer;
    mark.addEventListener('pointermove', (event) => {
      const key = event.target.closest?.('a[data-layer]')?.dataset.layer;
      if (key && event.pointerType === 'mouse' && moved) aim(key, event);
    });
    mark.addEventListener('pointerleave', () => {
      clearTimeout(dwell);
      candidate = null;
      from = null;
    });
    // A click on a layer picks its tool (stack.js knocks it).
    mark.addEventListener('stack:choose', ({ detail }) => pick(detail));

    let current = null;

    // Hover picks a layer once the pointer has stayed on it for DWELL_MS, and not while the pointer
    // is heading for the card, so moving across to the card doesn't switch tools on the way.
    let candidate = null;
    let since = 0;
    let dwell = null;
    let from = null; // where the pointer was a moment ago, to tell which way it is going
    function headingForCard(x, y) {
      if (!from) return false;
      const dx = x - from.x;
      const dy = y - from.y;
      if (Math.hypot(dx, dy) < 2) return false;
      const card = grid.getBoundingClientRect();
      // Does the ray from `from` through (x, y) reach the card?
      let near = 0;
      let far = Infinity;
      for (const [d, p, lo, hi] of [[dx, from.x, card.left, card.right], [dy, from.y, card.top, card.bottom]]) {
        if (d === 0) {
          if (p < lo || p > hi) return false;
          continue;
        }
        const a = (lo - p) / d;
        const b = (hi - p) / d;
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
      }
      return near <= far;
    }
    function aim(key, event) {
      const now = performance.now();
      if (key !== candidate) {
        candidate = key;
        since = now;
      }
      const heading = headingForCard(event.clientX, event.clientY);
      if (!from || now - from.t > 40) from = { x: event.clientX, y: event.clientY, t: now };
      clearTimeout(dwell);
      if (candidate === current) return;
      const due = Math.max(0, since + DWELL_MS - now);
      if (!heading && due === 0) {
        pick(candidate);
        return;
      }
      // Check again shortly: by then the pointer has either stopped here or moved on.
      dwell = setTimeout(() => {
        from = null;
        if (candidate && layerAt(lastX, lastY) === candidate) pick(candidate);
      }, heading ? DWELL_MS * 2 : due);
    }
    function pick(key) {
      if (key === current) return;
      current = key;
      mark.dispatchEvent(new CustomEvent('stack:pick', { detail: key }));
      for (const tool of tools) {
        tool.article.classList.toggle('is-active', tool.key === key);
        // A card fading out stays visible for a moment; inert keeps Tab from landing in it.
        tool.article.inert = tool.key !== key;
      }
      const demo = demos.find((each) => each.key === key);
      if (demo?.play) start(demo);
      playDemos();
    }

    // Each card plays its product's demo, from the beginning every time its tool is picked, and only
    // while it is on screen. A product's UI (ui/) loads the first time its card shows, then registers
    // through SQLStackDemo: `reset` draws the first frame, `play` runs the demo with the sleep it is
    // given, and `rest` draws the end of a demo that plays once. With reduced motion the demo doesn't
    // play: it shows `rest`, or the first frame of one that loops.
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const demos = [...grid.querySelectorAll('[data-ui]')].map((root) => ({ root, key: root.dataset.ui, onScreen: false, playing: false, loaded: false, run: 0, wake: null }));
    window.SQLStackDemo = (root, steps) => {
      const demo = demos.find((each) => each.root === root);
      Object.assign(demo, steps);
      start(demo);
    };
    function start(demo) {
      demo.run += 1; // a run already under way stops at its next step
      demo.wake = null;
      const { run } = demo;
      demo.reset();
      if (reduced.matches) {
        demo.rest?.();
        return;
      }
      const showing = () => (demo.playing ? Promise.resolve() : new Promise((done) => { demo.wake = done; }));
      const sleep = (ms) => new Promise((done) => {
        setTimeout(() => { if (run === demo.run) done(); }, ms);
      }).then(showing);
      showing().then(() => demo.play(sleep));
    }
    function load(demo) {
      demo.loaded = true;
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = demo.root.dataset.style;
      style.onload = () => {
        const script = document.createElement('script');
        script.src = demo.root.dataset.src;
        document.head.append(script);
      };
      document.head.append(style);
    }
    function playDemos() {
      for (const demo of demos) {
        demo.playing = demo.onScreen && demo.key === current && !document.hidden;
        if (!demo.playing) continue;
        if (demo.root.dataset.src && !demo.loaded) load(demo);
        demo.wake?.();
        demo.wake = null;
      }
    }

    // A terminal types its commands and prints their output a line at a time, as on the tool's site.
    // Lines hold their place while hidden, so the card keeps its height.
    for (const { root } of demos.filter((demo) => !demo.root.dataset.src)) {
      const lines = [...root.querySelectorAll('.ln:not(.tl)')].map((line) => {
        const command = line.querySelector('.cmd');
        return { line, command, text: command?.textContent };
      });
      window.SQLStackDemo(root, {
        reset() {
          for (const { line } of lines) line.style.visibility = 'hidden';
        },
        async play(sleep) {
          await sleep(500);
          for (const { line, command, text } of lines) {
            if (command) command.textContent = '';
            line.style.visibility = '';
            for (let typed = 1; typed <= text?.length; typed += 1) {
              command.textContent = text.slice(0, typed);
              await sleep(typed < text.length ? 26 : 360);
            }
            if (!command) await sleep(line.textContent === '…' ? 380 : 55);
          }
        },
        rest() {
          for (const { line, command, text } of lines) {
            line.style.visibility = '';
            if (command) command.textContent = text;
          }
        },
      });
    }

    // On screen once it has cleared the bottom quarter, so a demo that plays once isn't over before
    // someone scrolling down reaches it.
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) demos.find((demo) => demo.root === entry.target).onScreen = entry.isIntersecting;
      playDemos();
    }, { rootMargin: '0px 0px -25% 0px' });
    for (const { root } of demos) observer.observe(root);
    document.addEventListener('visibilitychange', playDemos);
    reduced.addEventListener('change', () => {
      for (const demo of demos) if (demo.play) start(demo);
    });

    // Focusing a name here, or focusing or tapping a layer in the hero, shows that tool. Pointing at
    // this mark goes through aim() above instead, and passing over the hero leaves the card alone.
    document.addEventListener('stack:active', ({ detail }) => {
      if (byKey(detail.tool) && !detail.hover) pick(detail.tool);
    });
    pick(tools[0].key); // SQLBuild, until someone picks another
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.tools').forEach(init);
  });
})();
