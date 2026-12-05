// The tool section as the hero's dotted discs, opened up: one disc per tool, with its name beside
// it, next to the card for the tool that is picked. The picked disc lights in its tool's colour
// and the stack opens around it; a click on the stack knocks the disc it hits. Each name links to
// its tool's site. Without this script the cards show as a plain grid.
(() => {
  const TOWER = ['sqlload', 'sqltide', 'sqlbuild', 'sqlbabel', 'fensu', 'sqlclean']; // bottom to top
  const CYCLE_MS = 4500;
  const DWELL_MS = 50; // how long the pointer stays on a disc before it takes over

  function init(section) {
    const grid = section.querySelector('.tool-grid');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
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
    let movedAt = -Infinity;
    window.addEventListener('pointermove', (event) => {
      moved = event.clientX !== lastX || event.clientY !== lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      if (moved) movedAt = performance.now();
    }, { capture: true, passive: true });
    // A hero layer announces itself on pointerenter, just before the pointermove that caused it.
    const ifPointerMoved = (fn) => setTimeout(() => {
      if (performance.now() - movedAt < 60) fn();
    });
    const logos = (tool) => [...tool.article.querySelectorAll('.tool-head img')].map((img) => img.cloneNode());

    const layout = document.createElement('div');
    layout.className = 'tool-x';
    const stack = document.createElement('div');
    stack.className = 'tool-x-stack';
    const tower = document.createElement('div');
    tower.className = 'tool-x-discs';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    tower.append(canvas);
    const ctx = canvas.getContext('2d');
    const TILT = 0.5;
    const SIN = Math.sin(TILT);
    const COS = Math.cos(TILT);
    const H = 0.12; // disc thickness
    const G = 0.3; // gap between discs at rest
    const OPEN = 0.14; // extra room above and below the picked disc
    const SPOKES = 96;
    const ROWS = 3;
    const RINGS = 5;
    const TURN_SECONDS = 48;
    const LIGHT = [-0.62, -0.55, 0.56].map((c, _, v) => c / Math.hypot(...v));
    const n = TOWER.length;
    const total = n * H + (n - 1) * G;
    // Top to bottom, as drawn; a column of discs on a wider base, like the hero.
    const discs = [...TOWER].reverse().map((key, t) => ({
      key,
      t,
      radius: t === n - 1 ? 1 : 0.8 + (0.06 * t) / (n - 2),
      top: -total / 2 + t * (H + G),
      glow: 0,
      target: 0,
      shift: 0,
      o: { x: 0, y: 0, vx: 0, vy: 0 },
    }));
    const kicks = [];
    let width = 0;
    let height = 0;
    let scale = 0;
    let cx = 0;
    let cy = 0;
    let dpr = 1;
    let ink = [23, 26, 31];
    let bg = [255, 255, 255];
    // On a light page the dots are drawn larger and more opaque, or the discs fade into the white.
    let weight = { size: 1, alpha: 0.3 };
    let angle = 0.6;
    let last = 0;
    let frame = 0;
    let onScreen = true;
    const rgb = (value) => {
      let hex = value.trim().replace('#', '');
      if (hex.length === 3) hex = hex.replace(/./g, '$&$&');
      const v = parseInt(hex, 16);
      return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    };
    const mix = (a, b, k) => a.map((c, i) => Math.round(c + (b[i] - c) * k));

    // Each tool's name beside its disc, top to bottom, links to its site. Pointing at it or
    // focusing it lights the disc and shows the card; clicking it opens the site.
    const chips = document.createElement('nav');
    chips.className = 'tool-x-chips';
    chips.setAttribute('aria-label', 'All tools');
    for (const disc of discs) {
      const tool = byKey(disc.key);
      const chip = document.createElement('a');
      chip.href = tool.article.querySelector('.tool-head').getAttribute('href');
      chip.className = `tool-x-chip ${tool.key}`;
      chip.dataset.tool = tool.key;
      chip.append(...logos(tool), tool.name);
      chip.addEventListener('focus', () => pick(tool.key, true));
      chip.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'mouse' && moved) aim(tool.key, event);
      });
      chips.append(chip);
    }
    tower.append(chips);
    stack.append(tower);

    function colours() {
      const style = getComputedStyle(document.documentElement);
      ink = rgb(style.getPropertyValue('--ink'));
      bg = rgb(style.getPropertyValue('--background'));
      weight = bg[0] + bg[1] + bg[2] > 3 * 128 ? { size: 1.3, alpha: 0.75 } : { size: 1, alpha: 0.3 };
      for (const disc of discs) disc.accent = rgb(getComputedStyle(chips.querySelector(`[data-tool="${disc.key}"]`)).getPropertyValue('--accent'));
    }
    function sizeDiscs() {
      width = tower.clientWidth;
      if (!width) return;
      // Centre the discs and their names together, and shrink the discs when the names need room.
      const names = Math.max(...[...chips.children].map((chip) => chip.offsetWidth));
      scale = Math.max(40, Math.min(170, width * 0.3, (width - names - 38) / 2.06));
      cx = Math.max(0, (width - (scale * 2.06 + 30 + names)) / 2) + scale * 1.03;
      height = Math.ceil(scale * ((total + 2 * OPEN) * COS + 2 * SIN) + 24);
      cy = height / 2;
      tower.style.height = `${height}px`;
      dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      // Far enough out that even the lit leader stays clear of the widest disc's dots.
      tower.style.setProperty('--label-x', `${cx + scale * 1.03 + 30}px`);
    }
    function placeLabels() {
      // Each name is no taller than the gap between discs, so neighbouring names never overlap.
      const room = `${Math.min(32, scale * (H + G) * COS - 2)}px`;
      for (const disc of discs) {
        const chip = chips.querySelector(`[data-tool="${disc.key}"]`);
        chip.style.minHeight = room;
        chip.style.top = `${cy + disc.o.y + scale * (disc.top + disc.shift + H / 2) * COS}px`;
      }
    }
    function dots(points, size, colour, alpha) {
      ctx.beginPath();
      for (let p = 0; p < points.length; p += 2) {
        ctx.moveTo(points[p] + size, points[p + 1]);
        ctx.arc(points[p], points[p + 1], size, 0, Math.PI * 2);
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `rgb(${colour})`;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    function draw() {
      if (!width) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const dot = scale / 150;
      const lit = Math.max(...discs.map((d) => d.glow));
      const baseCx = cx;
      const baseCy = cy;
      for (let t = n - 1; t >= 0; t -= 1) {
        const d = discs[t];
        const r = d.radius * scale;
        const top = d.top + d.shift;
        // Towards the names, a knocked disc eases to a stop short of their dashes.
        const room = scale * (1.03 - d.radius) + 6;
        const cx = baseCx + (d.o.x > 0 ? room * Math.tanh(d.o.x / room) : d.o.x);
        const cy = baseCy + d.o.y;
        const topY = cy + scale * top * COS;
        const botY = cy + scale * (top + H) * COS;
        ctx.beginPath();
        ctx.ellipse(cx, topY, r, r * SIN, 0, Math.PI, Math.PI * 2);
        ctx.lineTo(cx + r, botY);
        ctx.ellipse(cx, botY, r, r * SIN, 0, 0, Math.PI);
        ctx.closePath();
        ctx.fillStyle = `rgb(${bg})`;
        ctx.fill();
        const base = mix(ink, d.accent, 0.35); // each disc faintly in its tool's colour
        const colour = mix(base, d.accent, d.glow);
        const fade = 1 - 0.5 * (lit - d.glow);
        const buckets = [[], [], [], [], []];
        const add = (x, y, light) => buckets[Math.min(4, Math.floor(light * 5))].push(x, y);
        for (let s = 0; s < SPOKES; s += 1) {
          const th = (s / SPOKES) * Math.PI * 2 + angle;
          const nx = Math.cos(th);
          const nz = Math.sin(th);
          if (nz < -0.05) continue;
          const light = 0.2 + 0.8 * Math.max(0, nx * LIGHT[0] + nz * LIGHT[2]);
          for (let row = 0; row < ROWS; row += 1) add(cx + r * nx, cy + scale * (top + ((row + 0.5) / ROWS) * H) * COS + r * nz * SIN, light);
        }
        const cap = 0.25 + 0.75 * Math.max(0, -LIGHT[1]);
        for (let ring = 1; ring <= RINGS; ring += 1) {
          const rho = ring / RINGS;
          const m = Math.round(SPOKES * rho);
          for (let s = 0; s < m; s += 1) {
            const th = (s / m) * Math.PI * 2 + angle;
            const nx = Math.cos(th);
            const nz = Math.sin(th);
            add(cx + r * rho * nx, topY + r * rho * nz * SIN, cap * (0.75 + (0.25 * rho * (nx * LIGHT[0] + nz * LIGHT[2] + 1)) / 2));
          }
        }
        buckets.forEach((pts, b) => {
          if (!pts.length) return;
          const l = (b + 0.5) / 5;
          dots(pts, dot * weight.size * (0.45 + 1.1 * l) * (1 + 0.25 * d.glow), colour, Math.min(1, (weight.alpha + (1 - weight.alpha) * l) * fade));
        });
      }
    }
    // Which disc a point is on, as drawn: the upper discs are drawn last, so they win where two
    // overlap. The picked disc never moves and its neighbours move away from it, so this can't flicker.
    function discAt(x, y) {
      for (let t = 0; t < n; t += 1) {
        const d = discs[t];
        const r = d.radius * scale;
        const dx = x - cx;
        if (Math.abs(dx) > r) continue;
        const e = r * SIN * Math.sqrt(1 - (dx / r) ** 2);
        const top = d.top + d.shift;
        if (y >= cy + scale * top * COS - e && y <= cy + scale * (top + H) * COS + e) return d.key;
      }
      return null;
    }
    function tick(t) {
      frame = 0;
      const dt = last ? Math.min(t - last, 100) : 0;
      if (last && dt < 15) {
        frame = requestAnimationFrame(tick);
        return;
      }
      last = t;
      const moving = !reduced.matches && onScreen && !document.hidden;
      if (moving) angle += (dt / 1000) * ((Math.PI * 2) / TURN_SECONDS);
      const step = reduced.matches ? 1 : Math.min(1, dt / 90) || 0.3;
      for (const d of discs) d.glow += (d.target - d.glow) * step;
      // Discs above the picked one rise and the ones below it sink, by how lit it is.
      for (const d of discs) {
        d.shift = discs.reduce((sum, o) => sum + (o.t === d.t ? 0 : (o.t > d.t ? -1 : 1) * OPEN * o.glow), 0);
      }
      // Knocked discs spring back, with a little overshoot.
      while (kicks.length && kicks[0].at <= t) {
        const k = kicks.shift();
        k.o.vx += k.vx;
        k.o.vy += k.vy;
      }
      let bouncing = kicks.length > 0;
      const sub = dt / 1000 / 4;
      for (const d of discs) {
        const o = d.o;
        for (let i = 0; i < 4; i += 1) {
          o.vx += (-90 * o.x - 6 * o.vx) * sub;
          o.vy += (-90 * o.y - 6 * o.vy) * sub;
          o.x += o.vx * sub;
          o.y += o.vy * sub;
        }
        if (Math.abs(o.x) + Math.abs(o.y) + (Math.abs(o.vx) + Math.abs(o.vy)) / 20 > 0.05) bouncing = true;
        else o.x = o.y = o.vx = o.vy = 0;
      }
      placeLabels();
      draw();
      const settling = discs.some((d) => Math.abs(d.glow - d.target) > 0.005);
      if (moving || settling || bouncing) frame = requestAnimationFrame(tick);
      else last = 0;
    }
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const point = (event) => {
      const box = canvas.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top];
    };
    canvas.addEventListener('pointermove', (event) => {
      const key = discAt(...point(event));
      canvas.style.cursor = key ? 'pointer' : '';
      if (key && event.pointerType === 'mouse' && moved) aim(key, event);
    });
    canvas.addEventListener('click', (event) => {
      const [x, y] = point(event);
      const key = discAt(x, y);
      if (key) pick(key, true);
      if (reduced.matches) return;
      knock(x, y);
      wake();
    });
    // The disc nearest the click is pushed away from it, and the push runs on through the others.
    function knock(x, y) {
      const at = performance.now();
      const V = scale * 3;
      const mid = discs.map((d) => cy + scale * (d.top + d.shift + H / 2) * COS);
      const near = mid.reduce((b, m, i) => (Math.abs(m - y) < Math.abs(mid[b] - y) ? i : b), 0);
      const reach = Math.max(0.35, 1 - Math.max(0, Math.hypot(x - cx, y - mid[near]) - scale * 1.1) / (scale * 2));
      const dx = cx - x;
      const dy = (mid[near] - y) * 0.5;
      const len = Math.hypot(dx, dy) || 1;
      discs.forEach((d, i) => {
        const f = reach * 0.55 ** Math.abs(i - near);
        kicks.push({ o: d.o, at: at + 60 * Math.abs(i - near), vx: (dx / len) * V * f, vy: (dy / len) * V * f });
      });
      kicks.sort((a, b) => a.at - b.at);
    }
    const discUnder = (x, y) => {
      const box = canvas.getBoundingClientRect();
      return discAt(x - box.left, y - box.top);
    };
    // Colours are read once the stack is on the page; a detached element has no styles.
    new ResizeObserver(() => {
      colours();
      sizeDiscs();
      placeLabels();
      draw();
    }).observe(tower);
    // The names' font can arrive after the first layout and change how much room they need.
    document.fonts?.ready.then(() => {
      sizeDiscs();
      placeLabels();
      draw();
    });
    new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      wake();
    }).observe(tower);
    new MutationObserver(() => {
      colours();
      draw();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', wake);
    reduced.addEventListener('change', wake);
    const lightUp = (key) => {
      for (const d of discs) d.target = d.key === key ? 1 : 0;
      wake();
    };
    grid.before(layout);
    layout.append(stack, grid);
    section.classList.add('is-exploded');

    let current = null;
    let timer = null;
    let visible = false;

    // Hover picks a disc once the pointer has stayed on it for DWELL_MS, and not while the pointer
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
        pick(candidate, true);
        return;
      }
      // Check again shortly: by then the pointer has either stopped here or moved on.
      dwell = setTimeout(() => {
        from = null;
        const under = discUnder(lastX, lastY) || document.elementFromPoint(lastX, lastY)?.closest('.tool-x-chip')?.dataset.tool;
        if (candidate && under === candidate) pick(candidate, true);
      }, heading ? DWELL_MS * 2 : due);
    }
    canvas.addEventListener('pointerleave', () => {
      clearTimeout(dwell);
      candidate = null;
      from = null;
    });
    function pick(key, byPerson) {
      if (byPerson) stopCycle();
      if (key === current) return;
      current = key;
      lightUp(key);
      for (const chip of chips.children) chip.classList.toggle('is-on', chip.dataset.tool === key);
      for (const tool of tools) {
        tool.article.classList.toggle('is-active', tool.key === key);
        // A card fading out stays visible for a moment; inert keeps Tab from landing in it.
        tool.article.inert = tool.key !== key;
      }
    }
    function stopCycle() {
      clearInterval(timer);
      timer = 'stopped';
    }
    // Until someone picks a tool, show each in turn while the section is on screen. Not on a phone,
    // where the card sits below the stack at its own height, so cycling would move the page.
    if (!reduced.matches && !matchMedia('(max-width: 620px)').matches) {
      timer = setInterval(() => {
        if (!visible || document.hidden) return;
        const at = tools.findIndex((tool) => tool.key === current);
        pick(tools[(at + 1) % tools.length].key, false);
      }, CYCLE_MS);
    }
    reduced.addEventListener('change', () => { if (reduced.matches) stopCycle(); });
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { threshold: 0.4 }).observe(layout);
    // Pointing at a layer in the hero shows that tool here too.
    document.addEventListener('stack:active', ({ detail }) => {
      if (!detail.tool || !byKey(detail.tool)) return;
      if (detail.link === document.activeElement) pick(detail.tool, true);
      else ifPointerMoved(() => pick(detail.tool, true));
    });
    pick(tools[0].key, false);
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.tools').forEach(init);
  });
})();
