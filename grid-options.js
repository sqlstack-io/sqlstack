// Mock-up only: shows the tool section in one of several design options,
// picked with ?grid=1..4 or the switcher at the bottom of the page.
(() => {
  const OPTIONS = [
    ['0', 'Current'],
    ['1', '1 · Shared terminal'],
    ['2', '2 · One line each'],
    ['3', '3 · 3D carousel'],
    ['4', '4 · Exploded stack'],
  ];
  // Option 2: the lines each snippet keeps, first match of each pattern.
  const KEEP = {
    sqlbuild: [/^sqb compile/, /^error\[/, /= help:/],
    sqltide: [/promote --latest/, /^Promotion Complete/, /rollback --previous/, /^Rollback Complete/],
    sqlload: [/^sqlload plan/, /\(max\)/],
    sqlclean: [/^sqlclean check/, /^error\[/, /= fix:/],
    fensu: [/^from /, /^fensu check/, /^FFL102/],
    sqlbabel: [/^sqlbabel check/, /^error\[/, /= help:/],
  };
  // Option 4: bottom to top, as in the hero.
  const TOWER = ['sqlload', 'sqltide', 'sqlbuild', 'sqlbabel', 'fensu', 'sqlclean'];

  const params = new URLSearchParams(location.search);
  const choice = OPTIONS.some(([value]) => value === params.get('grid')) ? params.get('grid') : '0';
  document.documentElement.dataset.grid = choice;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const bare = (node) => {
    const copy = node.cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach((child) => child.removeAttribute('id'));
    return copy;
  };
  const replay = (node, className) => {
    if (reduced.matches) return;
    node.classList.remove(className);
    void node.offsetWidth;
    node.classList.add(className);
  };

  const grid = document.querySelector('.tool-grid');
  const tools = [...grid.querySelectorAll(':scope > .tool')].map((article) => ({
    key: [...article.classList].find((name) => name !== 'tool'),
    article,
    name: article.querySelector('.tool-name').textContent,
    head: article.querySelector('.tool-head'),
    what: article.querySelector('.tool-what'),
    line: article.querySelector('.tool-line'),
    snippet: article.querySelector('.snippet'),
    logos: [...article.querySelectorAll('.tool-head img')],
  }));
  const byKey = (key) => tools.find((tool) => tool.key === key);

  const fillCard = (node, tool) => {
    node.replaceChildren(bare(tool.head), bare(tool.what), bare(tool.line), bare(tool.snippet));
    return node;
  };
  const chip = (tool, className) => {
    const button = el('button', `${className} ${tool.key}`);
    button.type = 'button';
    button.dataset.tool = tool.key;
    button.append(...tool.logos.map(bare), el('span', '', tool.name));
    return button;
  };
  // Pointing at a layer in the hero picks that tool.
  const followHero = (select) => {
    document.addEventListener('stack:active', ({ detail }) => {
      if (detail.tool) select(detail.tool);
    });
  };

  function switcher() {
    if (params.get('bar') === '0') return;
    const nav = el('nav', 'go-switch');
    nav.setAttribute('aria-label', 'Design options');
    for (const [value, label] of OPTIONS) {
      const link = el('a', '', label);
      const next = new URLSearchParams(location.search);
      next.set('grid', value);
      link.href = `?${next}#tools`;
      if (value === choice) link.setAttribute('aria-current', 'true');
      nav.append(link);
    }
    document.body.append(nav);
  }

  // 1. Light cards, then one terminal for the tool you pick.
  function sharedTerminal() {
    const panel = el('div', 'go-panel');
    const tabs = el('div', 'go-tabs');
    tabs.setAttribute('role', 'tablist');
    const body = el('div', 'go-panel-body');
    let current = null;
    const select = (key) => {
      if (key === current) return;
      current = key;
      panel.className = `go-panel ${key}`;
      for (const tab of tabs.children) tab.setAttribute('aria-selected', String(tab.dataset.tool === key));
      for (const tool of tools) tool.article.classList.toggle('is-picked', tool.key === key);
      body.replaceChildren(bare(byKey(key).snippet));
      replay(body, 'go-fade');
    };
    for (const tool of tools) {
      const tab = chip(tool, 'go-tab');
      tab.setAttribute('role', 'tab');
      tab.addEventListener('click', () => select(tool.key));
      tabs.append(tab);
      tool.article.addEventListener('click', (event) => {
        if (!event.target.closest('a')) select(tool.key);
      });
    }
    panel.append(tabs, body);
    grid.after(panel);
    select(tools[0].key);
    followHero(select);
  }

  // 2. The grid, with each snippet cut to the lines that carry its message.
  function oneLine() {
    for (const tool of tools) {
      const lines = [...tool.snippet.querySelectorAll('.ln')];
      for (const pattern of KEEP[tool.key]) {
        const hit = lines.find((line) => !line.classList.contains('go-keep') && pattern.test(line.textContent.trim()));
        hit?.classList.add('go-keep');
      }
    }
  }

  // 3. The six cards on a turning ring; the front one is readable.
  function carousel() {
    const stage = el('div', 'go-ring-stage');
    stage.tabIndex = 0;
    stage.setAttribute('aria-label', 'Tools. Use the arrow keys to turn.');
    const ring = el('div', 'go-ring');
    const n = tools.length;
    const step = 360 / n;
    let turn = 0;
    let drag = 0;
    let radius = 0;
    let moved = false;
    const front = () => ((Math.round(turn) % n) + n) % n;
    const cards = tools.map((tool, i) => {
      const card = fillCard(el('article', `go-card go-ring-card ${tool.key}`), tool);
      card.style.setProperty('--a', `${i * step}deg`);
      card.addEventListener('click', (event) => {
        if (moved || !card.classList.contains('is-front')) {
          event.preventDefault();
          if (!moved) go(i);
        }
      });
      ring.append(card);
      return card;
    });
    const chips = el('div', 'go-chips');
    tools.forEach((tool, i) => {
      const button = chip(tool, 'go-chip');
      button.addEventListener('click', () => go(i));
      chips.append(button);
    });
    stage.append(ring);
    grid.after(stage, chips);

    function render() {
      ring.style.transform = `translateZ(${-radius}px) rotateY(${-turn * step + drag}deg)`;
      const at = front();
      cards.forEach((card, i) => card.classList.toggle('is-front', i === at));
      [...chips.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === at)));
    }
    function go(i, keepPlaying) {
      if (!keepPlaying) stop();
      let d = i - front();
      if (d > n / 2) d -= n;
      if (d < -n / 2) d += n;
      turn = Math.round(turn) + d;
      render();
    }
    function layout() {
      radius = Math.round((cards[0].offsetWidth / 2 / Math.tan(Math.PI / n)) * 1.1);
      stage.style.setProperty('--r', `${radius}px`);
      render();
    }

    let startX = null;
    // The cards hold links; a native link drag would take the pointer away from the ring.
    stage.addEventListener('dragstart', (event) => event.preventDefault());
    stage.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      startX = event.clientX;
      moved = false;
      ring.classList.add('is-dragging');
      stop();
    });
    stage.addEventListener('pointermove', (event) => {
      if (startX === null) return;
      drag = (event.clientX - startX) * 0.22;
      // Capture only once it's a drag, so a plain click still reaches the card's links.
      if (!moved && Math.abs(event.clientX - startX) > 6) {
        moved = true;
        stage.setPointerCapture(event.pointerId);
      }
      render();
    });
    const release = () => {
      if (startX === null) return;
      startX = null;
      ring.classList.remove('is-dragging');
      turn = Math.round(turn - drag / step);
      drag = 0;
      render();
      setTimeout(() => { moved = false; });
    };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') go(front() + 1);
      else if (event.key === 'ArrowLeft') go(front() - 1);
      else return;
      event.preventDefault();
    });

    let timer = null;
    let paused = false;
    let visible = false;
    function stop() {
      clearInterval(timer);
      timer = 1; // a person took over; don't start again
    }
    if (!reduced.matches) {
      timer = setInterval(() => {
        if (!paused && visible) go(front() + 1, true);
      }, 4500);
    }
    stage.addEventListener('pointerenter', () => { paused = true; });
    stage.addEventListener('pointerleave', () => { paused = false; });
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(stage);
    new ResizeObserver(layout).observe(stage);
    followHero((key) => go(tools.indexOf(byKey(key)), true));
    layout();
  }

  // 4. The tools as tilted panes in a stack; the one you pick lifts out flat.
  function exploded() {
    const wrap = el('div', 'go-x');
    const stack = el('div', 'go-x-stack');
    const tower = el('div', 'go-x-tower');
    const reader = el('article', 'go-card go-x-reader');
    let current = null;
    const planes = TOWER.map((key, i) => {
      const tool = byKey(key);
      const plane = el('button', `go-x-plane ${key}`);
      plane.type = 'button';
      plane.style.setProperty('--i', i);
      plane.setAttribute('aria-label', `Show ${tool.name}`);
      const name = el('span', 'go-x-name');
      name.append(...tool.logos.map(bare), el('span', '', tool.name));
      const mini = bare(tool.snippet.querySelector('pre'));
      mini.classList.add('go-mini');
      plane.append(name, mini);
      plane.addEventListener('pointerenter', () => { stop(); select(key); });
      plane.addEventListener('focus', () => { stop(); select(key); });
      tower.append(plane);
      return plane;
    });
    // Panes high in the stack cover most of the ones below, so chips pick any of them directly.
    const chips = el('div', 'go-chips go-x-chips');
    for (const key of [...TOWER].reverse()) {
      const button = chip(byKey(key), 'go-chip');
      button.addEventListener('click', () => { stop(); select(key); });
      chips.append(button);
    }
    stack.append(tower, chips);
    wrap.append(stack, reader);
    grid.after(wrap);

    function select(key) {
      if (key === current) return;
      current = key;
      planes.forEach((plane) => plane.classList.toggle('is-active', plane.classList.contains(key)));
      reader.className = `go-card go-x-reader ${key}`;
      chips.querySelectorAll('.go-chip').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.tool === key)));
      fillCard(reader, byKey(key));
      replay(reader, 'go-lift');
    }

    let timer = null;
    let visible = false;
    function stop() {
      clearInterval(timer);
    }
    if (!reduced.matches) {
      timer = setInterval(() => {
        if (!visible) return;
        const at = TOWER.indexOf(current);
        select(TOWER[(at + TOWER.length - 1) % TOWER.length]);
      }, 4000);
    }
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(wrap);
    followHero((key) => { stop(); select(key); });
    select('sqlbuild');
  }

  switcher();
  ({ 1: sharedTerminal, 2: oneLine, 3: carousel, 4: exploded })[choice]?.();
})();
