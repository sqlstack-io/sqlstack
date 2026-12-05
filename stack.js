// The hero stacks, drawn like the SQLStack mark: a column of dot-shaded discs on the mark's swoosh
// brim. The discs turn slowly; the swoosh keeps its shape, and its dots flow along it at the same
// speed. Each layer has a real link laid over it, clipped to the shapes it draws, so hover, click
// and keyboard focus all come from the links; the canvas only draws. A tool in both stacks lights
// up in both. Links marked data-brim are the brim's strips, top first; the rest are discs, top first.
(() => {
  const TILT = 0.47; // camera elevation in radians
  const SIN = Math.sin(TILT);
  const COS = Math.cos(TILT);
  const TAU = Math.PI * 2;
  // In units of the column's radius. Heights are measured up from the column's base.
  const COLUMN_HEIGHT = 0.95;
  const LAYER_GAP = 0.09;
  const BRIM_INNER = 1.1;
  const BRIM_WIDTH = 0.62;
  const BRIM_THICK = 0.09;
  const STRIP_GAP = 0.1;
  const STRIP_GROWTH = 0.28; // a lower strip reaches further out, so its lip shows
  const T0 = (-100 * Math.PI) / 180; // the swoosh's left tip; 0 is the front
  const T1 = (118 * Math.PI) / 180; // its back-right tip
  const BRIM_LIFT = 0.02;
  // The brim dips at the front and rises on the right, like the mark; the whole hat turns a little left.
  const ROTATE_Z = [Math.cos(0.34), Math.sin(0.34)];
  const ROTATE_X = [Math.cos(0.1), Math.sin(0.1)];
  const ROTATE_Y = [Math.cos(-0.15), Math.sin(-0.15)];
  const TURN_SECONDS = 48;
  const SPOKES = 96;
  const ROWS = 3;
  const RINGS = 5;
  const FLOW_STEPS = 72;
  const LANE_SPACING = 0.15;
  const SEGMENTS = 96;
  const LIGHT = (() => {
    const v = [-0.62, 0.55, 0.56];
    const n = Math.hypot(...v);
    return v.map((c) => c / n);
  })();
  const CAP_LIGHT = 0.25 + 0.75 * Math.max(0, LIGHT[1]);
  const wallLight = (nx, nz) => 0.2 + 0.8 * Math.max(0, nx * LIGHT[0] + nz * LIGHT[2]);

  function hexToRgb(value) {
    const hex = value.trim().replace('#', '');
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mix(a, b, t) {
    return a.map((c, i) => Math.round(c + (b[i] - c) * t));
  }

  // The swoosh: tapers to a point at both tips, widest at the front left.
  const tAt = (u) => T0 + (T1 - T0) * u;
  const widthAt = (u, strip) => (1 + STRIP_GROWTH * strip) * BRIM_WIDTH * Math.sin(Math.PI * u ** 0.7) ** 0.85;

  function rotate([x, y, z]) {
    [x, y] = [x * ROTATE_Z[0] - y * ROTATE_Z[1], x * ROTATE_Z[1] + y * ROTATE_Z[0]];
    [y, z] = [y * ROTATE_X[0] - z * ROTATE_X[1], y * ROTATE_X[1] + z * ROTATE_X[0]];
    [x, z] = [x * ROTATE_Y[0] + z * ROTATE_Y[1], -x * ROTATE_Y[1] + z * ROTATE_Y[0]];
    return [x, y, z];
  }

  // A point on brim strip `strip` (0 is the top one), at distance r from the axis and height y on it.
  function brimPoint(strip, u, r, y) {
    const t = tAt(u);
    const p = rotate([Math.sin(t) * r, y - strip * (BRIM_THICK + STRIP_GAP), Math.cos(t) * r]);
    p[1] += BRIM_LIFT;
    return p;
  }

  // Where each strip is in front of the column and where behind it, as runs of segments.
  function brimRuns(strip) {
    const runs = [];
    for (let i = 0; i < SEGMENTS; i += 1) {
      const u = (i + 0.5) / SEGMENTS;
      const front = brimPoint(strip, u, BRIM_INNER + widthAt(u, strip) / 2, 0)[2] >= 0;
      const last = runs[runs.length - 1];
      if (last && last.front === front) last.to = i + 1;
      else runs.push({ front, from: i, to: i + 1 });
    }
    return runs;
  }

  // Projected extent of a stack with this many strips, at scale 1 around the origin.
  function extent(strips) {
    const box = [Infinity, -Infinity, Infinity, -Infinity];
    const add = ([x, y, z]) => {
      const sx = x;
      const sy = z * SIN - y * COS;
      box[0] = Math.min(box[0], sx); box[1] = Math.max(box[1], sx);
      box[2] = Math.min(box[2], sy); box[3] = Math.max(box[3], sy);
    };
    for (let s = 0; s < 64; s += 1) {
      const t = (s / 64) * TAU;
      add([Math.sin(t), COLUMN_HEIGHT, Math.cos(t)]);
      add([Math.sin(t), 0, Math.cos(t)]);
    }
    for (let strip = 0; strip < strips; strip += 1) {
      for (let i = 0; i <= SEGMENTS; i += 1) {
        const u = i / SEGMENTS;
        for (const r of [BRIM_INNER, BRIM_INNER + widthAt(u, strip)]) {
          add(brimPoint(strip, u, r, 0));
          add(brimPoint(strip, u, r, -BRIM_THICK));
        }
      }
    }
    return box;
  }
  // Every stack is fitted as if it had two strips, so the columns match in size and place.
  const REFERENCE = extent(2);

  function init(root) {
    const canvas = root.querySelector('canvas');
    const links = [...root.querySelectorAll('[data-layer]')];
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const discs = links.filter((link) => !link.hasAttribute('data-brim'));
    const strips = links.filter((link) => link.hasAttribute('data-brim'));
    const own = extent(strips.length);
    const height = (COLUMN_HEIGHT - (discs.length - 1) * LAYER_GAP) / discs.length;

    const hit = (link) => {
      const span = document.createElement('span');
      span.className = 'hit';
      link.prepend(span);
      return span;
    };
    const layers = links.map((link) => ({ link, glow: 0, target: 0 }));
    const layerOf = new Map(layers.map((layer) => [layer.link, layer]));
    const discParts = discs.map((link, i) => ({
      layer: layerOf.get(link),
      top: COLUMN_HEIGHT - i * (height + LAYER_GAP),
      span: hit(link),
    }));
    const stripParts = strips.map((link, strip) => ({
      layer: layerOf.get(link),
      strip,
      runs: brimRuns(strip).map((run) => ({ ...run, span: hit(link) })),
      dots: flowDots(strip),
    }));

    let width = 0;
    let scale = 0;
    let cx = 0;
    let cy = 0;
    let dpr = 1;
    let ink = [23, 26, 31];
    let background = [255, 255, 255];
    let angle = 0.6;
    let last = 0;
    let frame = 0;
    let onScreen = true;

    const project = ([x, y, z]) => [cx + scale * x, cy + scale * (z * SIN - y * COS)];

    function readColours() {
      const style = getComputedStyle(document.documentElement);
      ink = hexToRgb(style.getPropertyValue('--ink'));
      background = hexToRgb(style.getPropertyValue('--background'));
      for (const layer of layers) {
        layer.accent = hexToRgb(getComputedStyle(layer.link).getPropertyValue('--accent'));
      }
    }

    // Quads with the same winding, so their union fills under the nonzero rule.
    function quad(points) {
      let area = 0;
      points.forEach(([x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length];
        area += x1 * y2 - x2 * y1;
      });
      if (area < 0) points.reverse();
      return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
    }

    function discOutline(part) {
      const r = scale;
      const ry = r * SIN;
      const topY = cy - scale * part.top * COS;
      const bottomY = cy - scale * (part.top - height) * COS;
      const f = (n) => n.toFixed(1);
      return `M${f(cx - r)} ${f(topY)}A${f(r)} ${f(ry)} 0 0 1 ${f(cx + r)} ${f(topY)}L${f(cx + r)} ${f(bottomY)}`
        + `A${f(r)} ${f(ry)} 0 0 1 ${f(cx - r)} ${f(bottomY)}Z`;
    }

    function runOutline(strip, run) {
      let d = '';
      for (let i = run.from; i < run.to; i += 1) {
        const ua = i / SEGMENTS;
        const ub = (i + 1) / SEGMENTS;
        const ra = BRIM_INNER + widthAt(ua, strip);
        const rb = BRIM_INNER + widthAt(ub, strip);
        const p = (u, r, y) => project(brimPoint(strip, u, r, y));
        const [iA, iB, oA, oB] = [p(ua, BRIM_INNER, 0), p(ub, BRIM_INNER, 0), p(ua, ra, 0), p(ub, rb, 0)];
        const [jA, jB, qA, qB] = [p(ua, BRIM_INNER, -BRIM_THICK), p(ub, BRIM_INNER, -BRIM_THICK), p(ua, ra, -BRIM_THICK), p(ub, rb, -BRIM_THICK)];
        d += quad([iA, oA, oB, iB]) + quad([oA, qA, qB, oB]) + quad([iA, jA, jB, iB]);
      }
      return d;
    }

    function layout() {
      width = root.clientWidth;
      if (!width) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(root.clientHeight * dpr);
      const floor = width * 0.86;
      scale = Math.min((width * 0.94) / (REFERENCE[1] - REFERENCE[0]), (width * 0.8) / (REFERENCE[3] - REFERENCE[2]));
      cx = width / 2 - (scale * (REFERENCE[0] + REFERENCE[1])) / 2;
      // Stand every stack on the same floor, whatever its height.
      cy = floor - scale * own[3];
      const caption = floor + 14;
      root.style.setProperty('--caption-y', `${caption}px`);
      for (const link of links) {
        link.style.setProperty('--label-x', `${width / 2}px`);
        link.style.setProperty('--label-y', `${caption}px`);
      }

      // Each shape gets a hit area in the order it is painted, so the one on top takes the pointer.
      let order = 0;
      const place = (span, d) => {
        span.style.clipPath = `path('${d}')`;
        span.style.zIndex = String((order += 1));
        return new Path2D(d);
      };
      const runs = (front) => [...stripParts].reverse().flatMap((part) => part.runs.filter((run) => run.front === front).map((run) => [part, run]));
      for (const [part, run] of runs(false)) run.path = place(run.span, runOutline(part.strip, run));
      for (const part of [...discParts].reverse()) part.path = place(part.span, discOutline(part));
      for (const [part, run] of runs(true)) run.path = place(run.span, runOutline(part.strip, run));
    }

    // Dots on one strip. The swoosh holds still; each dot slides along it by `phase`, a fraction of
    // its length, so the brim seems to turn with the discs. Lanes thin out where the swoosh narrows.
    function flowDots(strip) {
      const lanes = Math.ceil(((1 + STRIP_GROWTH * strip) * BRIM_WIDTH) / LANE_SPACING);
      const items = [];
      for (let i = 0; i < FLOW_STEPS; i += 1) {
        const u = i / FLOW_STEPS;
        for (let lane = 0; lane < lanes; lane += 1) items.push({ u, lane });
        items.push({ u, edge: true });
        for (let row = 0; row < 2; row += 1) items.push({ u, row });
      }
      const clamp = (x) => Math.max(0, Math.min(1, x));
      return (phase) => items.map((item) => {
        const u = (((item.u + phase) % 1) + 1) % 1;
        const w = widthAt(u, strip);
        if (item.lane !== undefined) {
          const visible = clamp((w - (item.lane + 0.5) * LANE_SPACING) / 0.015);
          const point = brimPoint(strip, u, BRIM_INNER + item.lane * LANE_SPACING, 0);
          return { point, light: CAP_LIGHT * (0.85 + (0.15 * item.lane) / lanes), visible };
        }
        if (item.edge) return { point: brimPoint(strip, u, BRIM_INNER + w, 0), light: CAP_LIGHT, visible: clamp(w / 0.02) };
        const t = tAt(u);
        const [nx, ny, nz] = rotate([Math.sin(t), 0, Math.cos(t)]);
        // The outer wall shows only where it faces the camera.
        const facing = ny * SIN + nz * COS > -0.05;
        const point = brimPoint(strip, u, BRIM_INNER + w, -((item.row + 0.5) / 2) * BRIM_THICK);
        return { point, light: wallLight(nx, nz), visible: facing ? clamp(w / 0.05) : 0 };
      });
    }

    function paintDots(layer, points, lit) {
      const colour = mix(ink, layer.accent, layer.glow);
      const fade = 1 - 0.55 * (lit - layer.glow);
      const dot = (width * 0.4) / 165;
      const buckets = [[], [], [], [], []];
      for (const { at, light, visible } of points) {
        if (visible > 0.01) buckets[Math.min(4, Math.floor(light * 5))].push(at, visible);
      }
      buckets.forEach((items, b) => {
        if (!items.length) return;
        const light = (b + 0.5) / 5;
        const radius = dot * (0.45 + 1.1 * light) * (1 + 0.25 * layer.glow);
        ctx.beginPath();
        for (let i = 0; i < items.length; i += 2) {
          const [x, y] = items[i];
          const r = radius * items[i + 1];
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
        }
        ctx.globalAlpha = Math.min(1, (0.3 + 0.7 * light) * fade);
        ctx.fillStyle = `rgb(${colour})`;
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }

    function paintDisc(part, lit) {
      const points = [];
      for (let s = 0; s < SPOKES; s += 1) {
        const theta = (s / SPOKES) * TAU + angle;
        const nx = Math.sin(theta);
        const nz = Math.cos(theta);
        if (nz < -0.05) continue;
        const light = wallLight(nx, nz);
        for (let row = 0; row < ROWS; row += 1) {
          const y = part.top - ((row + 0.5) / ROWS) * height;
          points.push({ at: project([nx, y, nz]), light, visible: 1 });
        }
      }
      for (let ring = 1; ring <= RINGS; ring += 1) {
        const rho = ring / RINGS;
        const spokes = Math.round(SPOKES * rho);
        for (let s = 0; s < spokes; s += 1) {
          const theta = (s / spokes) * TAU + angle;
          const nx = Math.sin(theta);
          const nz = Math.cos(theta);
          // A little shading towards the light keeps the cap from reading flat.
          const light = CAP_LIGHT * (0.75 + (0.25 * rho * (nx * LIGHT[0] + nz * LIGHT[2] + 1)) / 2);
          points.push({ at: project([rho * nx, part.top, rho * nz]), light, visible: 1 });
        }
      }
      paintDots(part.layer, points, lit);
    }

    function draw() {
      if (!width) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, canvas.height);
      const lit = Math.max(...layers.map((layer) => layer.glow));
      const phase = angle / (T1 - T0);
      const flows = stripParts.map((part) => part.dots(phase));
      // Back to front: the brim behind the column, the column from its base up, then the brim in front.
      // Each shape first hides whatever it covers.
      const paintStrips = (front) => {
        for (let k = stripParts.length - 1; k >= 0; k -= 1) {
          const part = stripParts[k];
          ctx.fillStyle = `rgb(${background})`;
          for (const run of part.runs) if (run.front === front) ctx.fill(run.path);
          const points = flows[k]
            .filter(({ point }) => (point[2] >= 0) === front)
            .map(({ point, light, visible }) => ({ at: project(point), light, visible }));
          paintDots(part.layer, points, lit);
        }
      };
      paintStrips(false);
      for (let i = discParts.length - 1; i >= 0; i -= 1) {
        ctx.fillStyle = `rgb(${background})`;
        ctx.fill(discParts[i].path);
        paintDisc(discParts[i], lit);
      }
      paintStrips(true);
    }

    function moving() {
      return !reduced.matches && onScreen && !document.hidden;
    }

    function settling() {
      return layers.some((layer) => Math.abs(layer.glow - layer.target) > 0.01);
    }

    function tick(now) {
      frame = 0;
      const elapsed = last ? Math.min(now - last, 100) : 0;
      // Thirty frames a second is plenty for a slow turn.
      if (last && elapsed < 32) {
        frame = requestAnimationFrame(tick);
        return;
      }
      last = now;
      if (moving()) angle += (elapsed / 1000) * (TAU / TURN_SECONDS);
      const step = reduced.matches ? 1 : Math.min(1, elapsed / 160) || 0.2;
      for (const layer of layers) layer.glow += (layer.target - layer.glow) * step;
      draw();
      if (moving() || settling()) frame = requestAnimationFrame(tick);
      else last = 0;
    }

    function wake() {
      if (!frame) frame = requestAnimationFrame(tick);
    }

    // The tool being pointed at, in this stack or the other one.
    document.addEventListener('stack:active', ({ detail }) => {
      for (const layer of layers) {
        layer.target = layer.link.dataset.layer === detail.tool ? 1 : 0;
        layer.link.classList.toggle('is-active', layer.link === detail.link);
      }
      wake();
    });

    const announce = (link) => {
      document.dispatchEvent(new CustomEvent('stack:active', { detail: { tool: link?.dataset.layer ?? null, link } }));
    };
    // On a touch screen a tap picks a layer instead of opening its site: the layer lights up and
    // the tool card below switches to it, and the card links to the site. Tapping anywhere else
    // puts the layer out. A mouse click, Enter or a screen reader's activation still opens it.
    let tapped = null;
    for (const layer of layers) {
      layer.link.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') announce(layer.link); });
      layer.link.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') announce(null); });
      layer.link.addEventListener('pointerdown', (event) => {
        tapped = event.pointerType === 'touch' ? layer.link : null;
      });
      layer.link.addEventListener('click', (event) => {
        const tap = tapped;
        tapped = null;
        if (tap !== layer.link) return;
        event.preventDefault();
        // Safari doesn't focus a tapped link; the tool cards pick a focused layer straight away.
        layer.link.focus({ preventScroll: true });
        announce(layer.link);
      });
      layer.link.addEventListener('focus', () => announce(layer.link));
      layer.link.addEventListener('blur', () => announce(null));
    }
    document.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch' || event.target.closest?.('.stack-labels a')) return;
      if (layers.some((layer) => layer.link.classList.contains('is-active'))) announce(null);
    });

    new ResizeObserver(() => {
      layout();
      draw();
    }).observe(root);
    new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      wake();
    }).observe(root);
    new MutationObserver(() => {
      readColours();
      draw();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', wake);
    reduced.addEventListener('change', wake);

    readColours();
    layout();
    draw();
    wake();
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-stack]').forEach(init);
  });
})();
