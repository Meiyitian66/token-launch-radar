// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// inputs and the protocol's farm plan, and the live-token reference set. No network: every byte it
// shows is in data.js. State lives in the URL, so a view can be linked: ?q=&category=&watchlist=1
// &sort=implied|tvl|change|age&tab=board|live, and #detail=<slug> opens one protocol's drawer.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('app');
  if (!DATA || !app) return;
  app.setAttribute('aria-busy', 'false');

  var WATCHLIST = {};
  DATA.rows.forEach(function (r) { if (r.watchlist) WATCHLIST[r.slug] = true; });

  var params = new URLSearchParams(window.location.search);
  var state = {
    q: params.get('q') || '',
    category: params.get('category') || 'all',
    watchlist: params.get('watchlist') === '1',
    sort: params.get('sort') || 'implied',
    dir: -1,
    tab: params.get('tab') === 'live' ? 'live' : 'board',
    selected: null
  };
  var hash = window.location.hash || '';
  if (hash.indexOf('#detail=') === 0) state.selected = decodeURIComponent(hash.slice(8));

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return 'x' + n.toFixed(2); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { seen[r.category || 'Uncategorised'] = true; });
    return Object.keys(seen).sort();
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watchlist && !WATCHLIST[r.slug]) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var dir = state.dir;
    var key = state.sort;
    rows.sort(function (a, b) {
      var av, bv;
      if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'change') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av !== bv) return (bv - av) * (dir === -1 ? 1 : -1) * (key === 'implied' ? 1 : 1);
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
    if (key === 'implied' && dir === 1) rows.reverse();
    return rows;
  }

  function syncUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.watchlist) p.set('watchlist', '1');
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.tab !== 'board') p.set('tab', state.tab);
    var qs = p.toString();
    var url = window.location.pathname + (qs ? '?' + qs : '') + (state.selected ? '#detail=' + encodeURIComponent(state.selected) : '');
    window.history.replaceState(null, '', url);
  }

  function openDetail(slug) {
    state.selected = slug;
    syncUrl();
    render();
  }
  function closeDetail() {
    state.selected = null;
    syncUrl();
    render();
  }

  function renderHeader() {
    var head = el('header', null,
      el('p', { class: 'eyebrow', text: 'Token Radar · Sealed snapshot ' + DATA.as_of }),
      el('h1', { text: 'Pre-token protocols, ranked by what a launch would be worth' }),
      el('p', { class: 'lede' }, 'Every protocol below records no token. The board values each one the way the market already values the same kind of business: ',
        el('b', { text: 'its TVL times the median market-cap-to-TVL ratio of live-token peers in its category' }),
        ', adjusted for seven-day growth, how long it has run with no token, and how many chains it runs on. Click any row for the maths and the farm plan.')
    );
    var stats = el('div', { class: 'stats' },
      el('div', { class: 'stat' }, el('div', { class: 'k', text: 'Ranked' }), el('div', { class: 'v' }, String(DATA.board_size), el('span', { class: 'u', text: ' protocols' }))),
      el('div', { class: 'stat' }, el('div', { class: 'k', text: 'Watchlist' }), el('div', { class: 'v' }, String(DATA.watchlist_size), el('span', { class: 'u', text: ' covered' }))),
      el('div', { class: 'stat' }, el('div', { class: 'k', text: 'Watchlist floor' }), el('div', { class: 'v', text: fmtUsd(DATA.floor_usd) })),
      el('div', { class: 'stat' }, el('div', { class: 'k', text: 'Top implied value' }), el('div', { class: 'v', text: fmtUsd(DATA.rows[0] ? DATA.rows[0].implied_value_usd : 0) })),
      el('div', { class: 'stat' }, el('div', { class: 'k', text: 'Live reference' }), el('div', { class: 'v' }, String(DATA.live_size), el('span', { class: 'u', text: ' trading' })))
    );
    return el('div', null, head, stats);
  }

  function renderControls(onChange) {
    var search = el('input', { type: 'search', placeholder: 'Search name or slug…', value: state.q, 'aria-label': 'Search protocols' });
    search.addEventListener('input', function () { state.q = search.value; syncUrl(); onChange(); });
    var cat = el('select', { 'aria-label': 'Category' });
    cat.appendChild(el('option', { value: 'all', text: 'All categories' }));
    categories().forEach(function (c) {
      var opt = el('option', { value: c, text: c });
      if (c === state.category) opt.selected = true;
      cat.appendChild(opt);
    });
    cat.addEventListener('change', function () { state.category = cat.value; syncUrl(); onChange(); });
    var sort = el('select', { 'aria-label': 'Sort by' });
    [['implied', 'Sort: implied value'], ['tvl', 'Sort: TVL'], ['change', 'Sort: 7-day change'], ['age', 'Sort: age']].forEach(function (pair) {
      var opt = el('option', { value: pair[0], text: pair[1] });
      if (pair[0] === state.sort) opt.selected = true;
      sort.appendChild(opt);
    });
    sort.addEventListener('change', function () { state.sort = sort.value; state.dir = -1; syncUrl(); onChange(); });
    var wl = el('label', { class: 'chk' },
      el('input', { type: 'checkbox' }),
      'Watchlist only'
    );
    var wlInput = wl.querySelector('input');
    wlInput.checked = state.watchlist;
    wlInput.addEventListener('change', function () { state.watchlist = wlInput.checked; syncUrl(); onChange(); });
    return el('div', { class: 'controls' }, search, cat, sort, wl);
  }

  function renderTabs(onChange) {
    function tabBtn(tab, label) {
      var b = el('button', { type: 'button', 'aria-pressed': state.tab === tab ? 'true' : 'false', text: label });
      b.addEventListener('click', function () { state.tab = tab; syncUrl(); onChange(); });
      return b;
    }
    return el('div', { class: 'tabs' },
      tabBtn('board', 'Ranked board (' + DATA.board_size + ')'),
      tabBtn('live', 'Already trading (' + DATA.live_size + ')')
    );
  }

  function sortArrow(key) {
    if (state.sort !== key) return '';
    return state.dir === -1 ? ' ▼' : ' ▲';
  }

  function renderBoard() {
    var rows = filteredRows();
    var wrap = el('div', null);
    wrap.appendChild(el('p', { class: 'count' }, 'Showing ', el('b', { text: String(rows.length) }), ' of ' + DATA.board_size + ' ranked protocols. Ranks are by implied value; the table may be re-sorted.'));
    if (rows.length === 0) {
      wrap.appendChild(el('div', { class: 'empty', text: 'No protocol matches this filter. Clear the search or pick another category.' }));
      return wrap;
    }
    var table = el('table', { class: 'board' });
    var thead = el('thead', null, el('tr', null,
      el('th', { class: 'num', text: 'Rank' }),
      el('th', { text: 'Protocol' }),
      el('th', { text: 'Category' }),
      el('th', { text: 'Chains' }),
      el('th', { class: 'num', text: 'TVL' + sortArrow('tvl'), onclick: function () { state.sort = 'tvl'; state.dir = state.dir === -1 ? 1 : -1; syncUrl(); render(); } }),
      el('th', { class: 'num', text: '7d' + sortArrow('change'), onclick: function () { state.sort = 'change'; state.dir = state.dir === -1 ? 1 : -1; syncUrl(); render(); } }),
      el('th', { class: 'num', text: 'Age' + sortArrow('age'), onclick: function () { state.sort = 'age'; state.dir = state.dir === -1 ? 1 : -1; syncUrl(); render(); } }),
      el('th', { class: 'num', text: 'Peer ×' }),
      el('th', { class: 'num', text: 'Implied value' + sortArrow('implied'), onclick: function () { state.sort = 'implied'; state.dir = state.dir === -1 ? 1 : -1; syncUrl(); render(); } })
    ));
    table.appendChild(thead);
    var tbody = el('tbody', null);
    rows.forEach(function (r) {
      var tr = el('tr', { 'aria-selected': state.selected === r.slug ? 'true' : 'false' });
      tr.addEventListener('click', function () { openDetail(r.slug); });
      tr.appendChild(el('td', { class: 'num rank', text: String(r.rank) }));
      var nameCell = el('td', { class: 'name' }, el('b', { text: r.name }));
      var sub = el('span', { text: r.slug });
      nameCell.appendChild(sub);
      if (WATCHLIST[r.slug]) nameCell.appendChild(el('span', { class: 'pill watch', text: ' Watchlist' }));
      tr.appendChild(nameCell);
      tr.appendChild(el('td', { text: r.category || '—' }));
      tr.appendChild(el('td', { text: (r.chains || []).slice(0, 3).join(', ') || '—' }));
      tr.appendChild(el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }));
      var chg = el('td', { class: 'num ' + (r.change_7d === null ? 'muted' : (r.change_7d >= 0 ? 'up' : 'down')), text: fmtPct(r.change_7d) });
      tr.appendChild(chg);
      tr.appendChild(el('td', { class: 'num', text: fmtAge(r.age_days) }));
      tr.appendChild(el('td', { class: 'num', text: fmtMult(r.peer_multiple) }));
      tr.appendChild(el('td', { class: 'num value', text: fmtUsd(r.implied_value_usd) }));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function renderLive() {
    var wrap = el('div', null);
    wrap.appendChild(el('p', { class: 'count' }, 'These protocols already trade. They are shown for comparison only — the peer multiples above come from them — and they are never ranked on this board.'));
    var table = el('table', { class: 'mini' });
    table.appendChild(el('thead', null, el('tr', null,
      el('th', { text: 'Protocol' }), el('th', { text: 'Category' }),
      el('th', { class: 'num', text: 'TVL' }), el('th', { class: 'num', text: 'Market cap' }), el('th', { class: 'num', text: '7d' })
    )));
    var tbody = el('tbody', null);
    DATA.live.forEach(function (p) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('b', { text: p.name }), el('span', { class: 'muted', text: '  ' + p.slug })),
        el('td', { text: p.category || '—' }),
        el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }),
        el('td', { class: 'num ' + (p.change_7d === null ? 'muted' : (p.change_7d >= 0 ? 'up' : 'down')), text: fmtPct(p.change_7d) })
      ));
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function renderMethod() {
    var peers = Object.keys(DATA.peer_multiples).map(function (c) {
      return { category: c, multiple: DATA.peer_multiples[c].multiple, peers: DATA.peer_multiples[c].peers };
    }).sort(function (a, b) { return b.peers - a.peers; }).slice(0, 10);
    var table = el('table', { class: 'mini' });
    table.appendChild(el('thead', null, el('tr', null,
      el('th', { text: 'Category' }), el('th', { class: 'num', text: 'Live peers' }), el('th', { class: 'num', text: 'Peer multiple (median mcap / TVL)' })
    )));
    var tbody = el('tbody', null);
    peers.forEach(function (p) {
      tbody.appendChild(el('tr', null,
        el('td', { text: p.category }),
        el('td', { class: 'num', text: String(p.peers) }),
        el('td', { class: 'num', text: fmtMult(p.multiple) })
      ));
    });
    table.appendChild(tbody);
    var sec = el('section', { class: 'block' },
      el('h2', { text: 'How an implied value is computed' }),
      el('p', null, 'Base value is a protocol’s TVL times its category’s peer multiple — the median market-cap-to-TVL ratio of the live-token protocols in that category (at least three peers, else the global median). Then three adjustments: ',
        el('b', { text: 'growth' }), ' (seven-day TVL change, clamped, weighted 0.45), ',
        el('b', { text: 'maturity' }), ' (a square-root curve over up to four years with no token, so age helps but flattens), and ',
        el('b', { text: 'breadth' }), ' (+2.5% per extra chain, up to six). No protocol name is ever special-cased.'),
      table,
      el('p', { class: 'note', text: 'Say a protocol records no token, never that it has none: a protocol on this board may still hold a token its DefiLlama record does not carry. Implied values are this radar’s claim, not a prediction of whether or when a token is issued.' })
    );
    return sec;
  }

  function renderDrawer() {
    if (!state.selected) return null;
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === state.selected) row = r; });
    if (!row) return null;
    var base = Math.round(row.tvl_usd * row.peer_multiple);
    var backdrop = el('div', { class: 'backdrop', onclick: closeDetail });
    var drawer = el('div', { class: 'drawer', role: 'dialog', 'aria-label': row.name });
    drawer.appendChild(el('button', { class: 'close', type: 'button', text: 'Close ×', onclick: closeDetail }));
    drawer.appendChild(el('p', { class: 'eyebrow', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (WATCHLIST[row.slug] ? ' · Watchlist' : '') }));
    drawer.appendChild(el('h2', { text: row.name }));
    drawer.appendChild(el('p', { class: 'slug', text: row.slug + ' · ' + (row.category || 'Uncategorised') + ' · ' + (row.chains || []).join(', ') }));
    drawer.appendChild(el('p', { class: 'note', text: 'Records no token: the snapshot carries no market cap, CoinGecko id or symbol for this protocol.' }));
    var kv = el('div', { class: 'kv' });
    [['Implied value', fmtUsd(row.implied_value_usd), true], ['TVL', fmtUsd(row.tvl_usd), false],
     ['7-day change', fmtPct(row.change_7d), false], ['Age', fmtAge(row.age_days), false],
     ['Peer multiple', fmtMult(row.peer_multiple), false], ['Chains', String((row.chains || []).length), false]].forEach(function (pair) {
      kv.appendChild(el('div', null, el('div', { class: 'k', text: pair[0] }), el('div', { class: 'v' + (pair[2] ? ' amber' : ''), text: pair[1] })));
    });
    drawer.appendChild(kv);
    drawer.appendChild(el('h3', { text: 'The maths' }));
    drawer.appendChild(el('p', { class: 'math' },
      'base ', el('b', { text: fmtUsd(row.tvl_usd) }), ' × peer ', el('b', { text: fmtMult(row.peer_multiple) }), ' = ', el('b', { text: fmtUsd(base) }), '\n',
      '× growth ', el('b', { text: row.growth_factor.toFixed(2) }), '  × maturity ', el('b', { text: row.maturity_factor.toFixed(2) }), '  × breadth ', el('b', { text: row.breadth_factor.toFixed(2) }), '\n',
      '= ', el('b', { class: 'amber', text: fmtUsd(row.implied_value_usd) })
    ));
    drawer.appendChild(el('h3', { text: 'Farm plan — seven steps' }));
    var ol = el('ol', { class: 'farm' });
    row.farm_steps.forEach(function (s) {
      var cut = s.indexOf(' Cost: ');
      var main = cut === -1 ? s : s.slice(0, cut);
      var tail = cut === -1 ? '' : s.slice(cut + 1);
      var li = el('li', null, main + ' ');
      if (tail) li.appendChild(el('span', { class: 'cost', text: tail }));
      ol.appendChild(li);
    });
    drawer.appendChild(ol);
    return el('div', null, backdrop, drawer);
  }

  function render() {
    while (app.firstChild) app.removeChild(app.firstChild);
    app.appendChild(renderHeader());
    app.appendChild(renderControls(render));
    app.appendChild(renderTabs(render));
    app.appendChild(state.tab === 'live' ? renderLive() : renderBoard());
    app.appendChild(renderMethod());
    app.appendChild(el('footer', null, 'Built from the sealed DefiLlama snapshot of ' + DATA.as_of + '. Watchlist floor ' + fmtUsd(DATA.floor_usd) + '. Implied values are this radar’s claim, not a prediction of a launch. Model comps-1: peer multiple × growth × maturity × breadth.'));
    var drawer = renderDrawer();
    if (drawer) app.appendChild(drawer);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.selected) closeDetail();
    }, { once: true });
  }

  render();
})();
