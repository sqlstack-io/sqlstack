// The window in sqlbabel.io's hero (website/public/pg-hero.js in sqlstack-io/sqlbabel): the SQLBabel
// playground, built in HTML so it stays sharp. It plays once: SQLBabel refuses one query and says
// why, then the pointer opens a query that translates and runs, and the window rests on its result.
// The SQL, diagnostics and results are the playground's real output for its own examples, trimmed
// where marked "…". styles.css sets the size it is laid out at (--w by --h) from the card's width,
// and tools.js loads it once the card shows, then plays it.
(function () {
  var root = document.querySelector('[data-ui="sqlbabel"]');
  // The size the window is laid out at.
  var W;
  var H;
  var AWAY = 800; // where the pointer waits, past the right edge at any size

  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  // A light highlighter for the window's SQL: keywords, functions, strings and numbers.
  var KW = /\b(SELECT|FROM|WHERE|GROUP|BY|ORDER|AS|CAST|CASE|WHEN|THEN|ELSE|END|DESC|NULLS|FIRST|DECIMAL|VARCHAR)\b/g;
  var FN = /\b(IFF|SUM|COUNT|HASH|sum|count)\(/g;
  function sql(s) {
    return esc(s)
      .replace(/'[^']*'/g, function (m) {
        return '<i class="s">' + m + '</i>';
      })
      .replace(KW, '<b>$1</b>')
      .replace(FN, '<u>$1</u>(')
      .replace(/\b(\d+)\b/g, '<em>$1</em>');
  }
  function lines(n) {
    var out = '';
    for (var i = 1; i <= n; i += 1) out += '<span>' + i + '</span>';
    return out;
  }
  function code(text, n) {
    return '<div class="sbl-code"><div class="sbl-gut">' + lines(n) + '</div><pre>' + text + '</pre></div>';
  }

  var SCENES = {
    runs: {
      file: 'converts_and_runs.sql',
      sql: "SELECT customer_id,\n       SUM(total) AS revenue,\n       IFF(COUNT(*) > 1, 'repeat', 'new') AS segment\nFROM orders\nWHERE status = 'shipped'\nGROUP BY customer_id\nORDER BY revenue DESC",
      out: code(
        sql(
          'SELECT\n    "ORDERS"."CUSTOMER_ID" AS "CUSTOMER_ID",\n    CAST(sum("ORDERS"."TOTAL") AS DECIMAL(24, 2)) AS …\n    (\n        CASE\n            WHEN (CAST(count(*) AS DECIMAL(18, 0)) > …\n            THEN CAST(\'repeat\' AS VARCHAR)\n            ELSE CAST(\'new\' AS VARCHAR)\n        END\n    ) AS "SEGMENT"\nFROM "ORDERS"\n…'
        ),
        12,
      ),
      kind: 'translated · read-only',
      stages: [
        ['pass', '1 statement'],
        ['pass', 'rejections, names and scopes'],
        ['pass', 'the defaults'],
        ['pass', '2 rows · 6 ms'],
      ],
      tab: 'results',
      panel:
        '<div class="sbl-rows"><span>CUSTOMER_ID</span><span>REVENUE</span><span>SEGMENT</span><span>12</span><span>310.00</span><span>new</span><span>10</span><span>200.50</span><span>repeat</span></div>',
      status: ['ok', '✓ Translated and ran'],
      pos: 'Ln 7, Col 22',
    },
    refused: {
      file: 'translation_refused.sql',
      sql: 'SELECT order_id,\n       HASH(customer_id) AS bucket\nFROM orders',
      mark: 'HASH(customer_id)',
      out: '<div class="sbl-none"><b>Not translated</b><span>HASH gives a different value in DuckDB.</span><span>See Problems below.</span></div>',
      kind: '',
      stages: [
        ['pass', '1 statement'],
        ['pass', 'rejections, names and scopes'],
        ['no', 'SBL0008 · not translated'],
        ['skip', 'skipped'],
      ],
      tab: 'problems',
      panel:
        '<pre class="sbl-diag"><b class="warn">error[SBL0008]</b>: HASH gives a different value in DuckDB\n --&gt; query.sql:2:8\n  |\n2 |        HASH(customer_id) AS bucket\n  |        <b class="warn">^^^^^^^^^^^^^^^^^</b> DuckDB computes its own hash, never Snowflake\'s\n  <i>= help:</i> allow it with hash = true under [allow] in sqlbabel.toml</pre>',
      status: ['warn', '! Not translated · SBL0008'],
      pos: 'Ln 2, Col 8',
    },
  };
  var ICON = { pass: '✓', no: '!', skip: '–', wait: '' };
  var NAMES = ['Parse as Snowflake', 'Snowflake checks', 'Translate to DuckDB', 'Run in DuckDB'];

  root.innerHTML =
    '<div class="sbl-scale"><div class="sbl-win" aria-hidden="true">' +
    '<div class="sbl-chrome"><i></i><i></i><i></i><span>sqlbabel.io/playground</span></div>' +
    '<ol class="sbl-rail">' +
    NAMES.map(function (name) {
      return '<li data-state="wait"><span></span><div><b>' + name + '</b><small></small></div></li>';
    }).join('') +
    '</ol>' +
    '<div class="sbl-split">' +
    '<div class="sbl-pane"><div class="sbl-tabs">' +
    '<span class="sbl-file" data-file="refused"><i class="warn"></i>translation_refused.sql</span>' +
    '<span class="sbl-file" data-file="runs"><i class="ok"></i>converts_and_runs.sql</span>' +
    '</div><div class="sbl-code sbl-editor"><div class="sbl-gut" data-gut></div><pre data-editor></pre></div></div>' +
    '<div class="sbl-pane"><div class="sbl-phead"><b>DuckDB SQL</b><span data-kind></span></div><div class="sbl-out" data-out></div></div>' +
    '</div>' +
    '<div class="sbl-panel"><div class="sbl-ptabs"><span data-tab="results">Results</span><span data-tab="problems">Problems <em>1</em></span><small>DuckDB v2.0.0 in your browser</small></div><div class="sbl-pbody" data-panel></div></div>' +
    '<div class="sbl-status" data-status><span data-verdict></span><span class="sbl-route">Snowflake → DuckDB</span><em data-pos></em></div>' +
    '<svg class="sbl-cursor" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-6 1.5L9.5 19z" /></svg>' +
    '</div></div>';

  var win = root.querySelector('.sbl-win');
  var scaler = root.querySelector('.sbl-scale');
  var cursor = root.querySelector('.sbl-cursor');
  var editor = root.querySelector('[data-editor]');
  var gut = root.querySelector('[data-gut]');
  var rail = root.querySelectorAll('.sbl-rail li');
  var files = {};
  root.querySelectorAll('[data-file]').forEach(function (el) {
    files[el.dataset.file] = el;
  });
  var q = function (sel) {
    return root.querySelector(sel);
  };

  // Laid out no wider than the card, so its text is never drawn smaller than in the playground. A card
  // too narrow for the panes side by side gets the compact window, with them stacked.
  function fit() {
    var style = getComputedStyle(root);
    var design = Number(style.getPropertyValue('--w'));
    W = Math.min(design, root.clientWidth);
    H = Number(style.getPropertyValue('--h'));
    win.classList.toggle('is-compact', design < 760);
    scaler.style.width = W + 'px';
    win.style.height = H + 'px';
    scaler.style.transform = 'scale(' + root.clientWidth / W + ')';
  }
  new ResizeObserver(fit).observe(root);
  fit();

  function setStage(i, state, note) {
    rail[i].dataset.state = state;
    rail[i].querySelector('span').textContent = ICON[state];
    rail[i].querySelector('small').textContent = note;
  }
  function setStatus(tone, text, pos) {
    q('[data-status]').className = 'sbl-status ' + tone;
    q('[data-verdict]').textContent = text;
    if (pos) q('[data-pos]').textContent = pos;
  }

  // Open a scene's file, with every stage waiting.
  function open(name) {
    var sc = SCENES[name];
    Object.keys(files).forEach(function (k) {
      files[k].classList.toggle('is-on', k === name);
    });
    var text = sql(sc.sql);
    if (sc.mark) text = text.replace(sql(sc.mark), '<mark>' + sql(sc.mark) + '</mark>');
    editor.innerHTML = text;
    editor.classList.remove('is-marked');
    gut.innerHTML = lines(Math.max(12, sc.sql.split('\n').length));
    // The last run's output fades out rather than vanishing; each step fades its own part back in.
    q('[data-out]').classList.add('is-clear');
    q('[data-panel]').classList.add('is-clear');
    q('[data-kind]').textContent = '';
    for (var i = 0; i < 4; i += 1) setStage(i, 'wait', '');
    setStatus('', 'Running…', sc.pos);
  }

  function showTab(name) {
    root.querySelectorAll('[data-tab]').forEach(function (t) {
      t.classList.toggle('is-on', t.dataset.tab === name);
    });
    q('[data-tab="problems"] em').hidden = name !== 'problems';
  }

  // Finish stage `n` of a scene, drawing only what that stage changes: Translate fills the DuckDB
  // pane, and Run fills the panel below and the status bar.
  function finish(name, n) {
    var sc = SCENES[name];
    setStage(n - 1, sc.stages[n - 1][0], sc.stages[n - 1][1]);
    if (n === 3) {
      q('[data-out]').innerHTML = sc.out;
      q('[data-out]').classList.remove('is-clear');
      q('[data-kind]').textContent = sc.kind;
      editor.classList.toggle('is-marked', !!sc.mark);
    }
    if (n === 4) {
      q('[data-panel]').innerHTML = sc.panel;
      q('[data-panel]').classList.remove('is-clear');
      showTab(sc.tab);
      setStatus(sc.status[0], sc.status[1]);
    }
  }

  function move(x, y, ms) {
    cursor.style.transitionDuration = ms + 'ms';
    cursor.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
  }
  function at(el) {
    var w = win.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    var s = w.width / W;
    return [(r.left - w.left + r.width * 0.45) / s, (r.top - w.top + r.height * 0.6) / s];
  }

  // Run a scene's four stages in turn.
  async function run(sleep, name) {
    for (var n = 1; n <= 4; n += 1) {
      await sleep(n === 1 ? 450 : 520);
      finish(name, n);
    }
  }

  function reset() {
    files.runs.classList.remove('is-pressed');
    open('refused');
    showTab('results');
    move(AWAY, H - 60, 0);
  }

  async function play(sleep) {
    await sleep(500);
    await run(sleep, 'refused');
    await sleep(3200);
    var p = at(files.runs);
    move(p[0], p[1], 1200);
    await sleep(1320);
    files.runs.classList.add('is-pressed');
    await sleep(160);
    files.runs.classList.remove('is-pressed');
    open('runs');
    move(AWAY, p[1] + 150, 1500);
    await run(sleep, 'runs');
  }

  // The result it rests on.
  function rest() {
    open('runs');
    for (var n = 1; n <= 4; n += 1) finish('runs', n);
  }

  window.SQLStackDemo(root, { reset: reset, play: play, rest: rest });
})();
