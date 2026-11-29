// The hero stack: six dot-shaded discs turning slowly, one per tool.
// Each layer has a real link laid over it, so hover, click and keyboard focus
// all come from the links; the canvas only draws.
(() => {
  const TILT = 0.42; // camera elevation in radians
  const SIN = Math.sin(TILT);
  const COS = Math.cos(TILT);
  const HEIGHT = 0.12; // disc thickness, in units of the bottom radius
  const GAP = 0.105;
  const TURN_SECONDS = 48;
  const SPOKES = 96;
  const ROWS = 3;
  const RINGS = 5;
  const LIGHT = (() => {
    const v = [-0.62, -0.55, 0.56];
    const n = Math.hypot(...v);
    return v.map((c) => c / n);
  })();

  function hexToRgb(value) {
    const hex = value.trim().replace('#', '');
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mix(a, b, t) {
    return a.map((c, i) => Math.round(c + (b[i] - c) * t));
  }

  function init(root) {
    const canvas = root.querySelector('canvas');
    const links = [...root.querySelectorAll('[data-layer]')];
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const count = links.length;
    const total = count * HEIGHT + (count - 1) * GAP;
    const layers = links.map((link, i) => ({
      link,
      // Like the mark: a column of discs on a wider base.
      radius: i === count - 1 ? 1 : 0.8 + (0.06 * i) / (count - 2),
      top: -total / 2 + i * (HEIGHT + GAP),
      glow: 0,
      target: 0,
    }));

    let size = 0;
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

    function readColours() {
      const style = getComputedStyle(document.documentElement);
      ink = hexToRgb(style.getPropertyValue('--ink'));
      background = hexToRgb(style.getPropertyValue('--background'));
      for (const layer of layers) {
        layer.accent = hexToRgb(getComputedStyle(layer.link).getPropertyValue('--accent'));
      }
    }

    function layout() {
      size = root.clientWidth;
      if (!size) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      scale = size * 0.35;
      cx = size * 0.36;
      cy = size * 0.5;
      const labelX = cx + scale + 22;
      // Each link spans its layer, from where the layer above hides it to its own front edge.
      let edge = cy + scale * (layers[0].top * COS - layers[0].radius * SIN);
      for (const layer of layers) {
        const bottom = cy + scale * ((layer.top + HEIGHT) * COS + layer.radius * SIN);
        const half = layer.radius * scale;
        Object.assign(layer.link.style, {
          left: `${cx - half}px`,
          width: `${half * 2}px`,
          top: `${edge}px`,
          height: `${bottom - edge}px`,
        });
        const side = cy + scale * ((layer.top + HEIGHT / 2) * COS + layer.radius * SIN);
        layer.link.style.setProperty('--label-x', `${labelX - (cx - half)}px`);
        layer.link.style.setProperty('--label-y', `${side - edge}px`);
        edge = bottom;
      }
    }

    function draw() {
      if (!size) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const lit = Math.max(...layers.map((layer) => layer.glow));
      const dot = scale / 165;

      for (let i = count - 1; i >= 0; i -= 1) {
        const layer = layers[i];
        const r = layer.radius * scale;
        const topY = cy + scale * layer.top * COS;
        const bottomY = cy + scale * (layer.top + HEIGHT) * COS;

        // Hide whatever this layer covers before drawing its dots.
        ctx.beginPath();
        ctx.ellipse(cx, topY, r, r * SIN, 0, Math.PI, Math.PI * 2);
        ctx.lineTo(cx + r, bottomY);
        ctx.ellipse(cx, bottomY, r, r * SIN, 0, 0, Math.PI);
        ctx.closePath();
        ctx.fillStyle = `rgb(${background})`;
        ctx.fill();

        const colour = mix(ink, layer.accent, layer.glow);
        const fade = 1 - 0.55 * (lit - layer.glow);
        const buckets = [[], [], [], [], []];
        const add = (x, y, light) => {
          buckets[Math.min(4, Math.floor(light * 5))].push(x, y);
        };

        for (let s = 0; s < SPOKES; s += 1) {
          const theta = (s / SPOKES) * Math.PI * 2 + angle;
          const nx = Math.cos(theta);
          const nz = Math.sin(theta);
          if (nz < -0.05) continue;
          const light = 0.2 + 0.8 * Math.max(0, nx * LIGHT[0] + nz * LIGHT[2]);
          for (let row = 0; row < ROWS; row += 1) {
            const y = layer.top + ((row + 0.5) / ROWS) * HEIGHT;
            add(cx + r * nx, cy + scale * (y * COS + layer.radius * nz * SIN), light);
          }
        }

        const capLight = 0.25 + 0.75 * Math.max(0, -LIGHT[1]);
        for (let ring = 1; ring <= RINGS; ring += 1) {
          const rho = ring / RINGS;
          const spokes = Math.round(SPOKES * rho);
          for (let s = 0; s < spokes; s += 1) {
            const theta = (s / spokes) * Math.PI * 2 + angle;
            const nx = Math.cos(theta);
            const nz = Math.sin(theta);
            // A little shading towards the light keeps the cap from reading flat.
            const light = capLight * (0.75 + 0.25 * rho * (nx * LIGHT[0] + nz * LIGHT[2] + 1) / 2);
            add(cx + r * rho * nx, topY + r * rho * nz * SIN, light);
          }
        }

        buckets.forEach((points, b) => {
          if (!points.length) return;
          const light = (b + 0.5) / 5;
          const radius = dot * (0.45 + 1.1 * light) * (1 + 0.25 * layer.glow);
          ctx.beginPath();
          for (let p = 0; p < points.length; p += 2) {
            ctx.moveTo(points[p] + radius, points[p + 1]);
            ctx.arc(points[p], points[p + 1], radius, 0, Math.PI * 2);
          }
          ctx.globalAlpha = Math.min(1, (0.3 + 0.7 * light) * fade);
          ctx.fillStyle = `rgb(${colour})`;
          ctx.fill();
        });
        ctx.globalAlpha = 1;
      }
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
      if (moving()) angle += (elapsed / 1000) * ((Math.PI * 2) / TURN_SECONDS);
      const step = reduced.matches ? 1 : Math.min(1, elapsed / 160);
      for (const layer of layers) layer.glow += (layer.target - layer.glow) * (reduced.matches ? 1 : step || 0.2);
      draw();
      if (moving() || settling()) frame = requestAnimationFrame(tick);
      else last = 0;
    }

    function wake() {
      if (!frame) frame = requestAnimationFrame(tick);
    }

    function setActive(active) {
      for (const layer of layers) {
        layer.target = layer.link === active ? 1 : 0;
        layer.link.classList.toggle('is-active', layer.link === active);
      }
      wake();
    }

    for (const layer of layers) {
      layer.link.addEventListener('pointerenter', () => setActive(layer.link));
      layer.link.addEventListener('pointerleave', () => setActive(null));
      layer.link.addEventListener('focus', () => setActive(layer.link));
      layer.link.addEventListener('blur', () => setActive(null));
    }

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
