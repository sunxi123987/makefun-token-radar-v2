// Token Radar's plain dashboard (radar-7). It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, a filterable table, a per-protocol detail drawer
// with the model's own inputs and the protocol's farm plan, plus the live-token and set-aside
// views. No network: every byte it shows is in data.js.
//
// The model in one function: the page recomputes a row from the snapshot figures and checks
// the number board.json carries, so the page's code and the board's data are visibly the same
// arithmetic. Implied value is the fitted value of a token for a protocol of this size, times
// the fitted launch odds (age in years and the category's token rate), times 0.5 on a
// parent-recorded off-list row. The sandbox lets a reader change how much the odds matter,
// what weight seven-day growth would carry in the odds if it mattered (fitted: it does
// not — the growth coefficient defaults to 0), and the deposit the farm verdict is priced
// on, and watch the ranking move; board.json always uses the default model. Every value
// term was kept only after two held-out tests (see the terms table). A log-age term in
// the size curve was tested for this version and dropped: it wins walk-forward but loses
// 5-fold, and one win is not two.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var W = DATA.odds.coefficients;
  var DEFAULTS = { odds_exp: 1, growth_coef: 0, deposit: DATA.model.verdict_deposit_usd };
  var state = { q: '', category: 'all', chain: 'all', minValue: 0, watchlistOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null, odds_exp: DEFAULTS.odds_exp, growth_coef: DEFAULTS.growth_coef, deposit: DEFAULTS.deposit };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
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
  function sandboxActive() {
    return state.odds_exp !== DEFAULTS.odds_exp || state.growth_coef !== DEFAULTS.growth_coef || state.deposit !== DEFAULTS.deposit;
  }
  // The model, recomputed in the page: the fitted launch odds from the row's own figures
  // (age in years and the category's token rate) under the fitted coefficients, raised to
  // the sandbox exponent, times the fitted value, times the row's value factor (0.5 on a
  // parent-recorded off-list row). Same arithmetic as main.ts. The growth term is the
  // sandbox's what-if: the fitted model gives growth no weight in the odds (coefficient
  // 0 — it adds nothing held out), and the slider lets a reader ask what would change
  // if it did.
  function oddsOf(row, exp, gc) {
    var age = row.age_days === null || row.age_days === undefined ? DATA.model.unknown_age_days : row.age_days;
    var growth = Math.min(120, Math.max(-60, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d)) / 100;
    var z = W[0] + W[1] * (age / 365) + W[2] * row.category_token_rate + (gc === undefined ? state.growth_coef : gc) * growth;
    var c = Math.max(-30, Math.min(30, z));
    return 1 / (1 + Math.exp(-c));
  }
  function impliedOf(row) {
    var odds = oddsOf(row);
    return Math.max(1, Math.round(row.fdv_usd * Math.pow(odds, state.odds_exp) * (row.value_factor === undefined ? 1 : row.value_factor)));
  }
  function shownImplied(row) {
    return sandboxActive() ? impliedOf(row) : row.implied_value_usd;
  }
  function shownOdds(row) {
    return sandboxActive() ? oddsOf(row) : row.launch_odds;
  }
  // The same arithmetic under the default model, ignoring the sandbox: what the
  // self-check compares board.json against.
  function baseImpliedOf(row) {
    return Math.max(1, Math.round(row.fdv_usd * oddsOf(row, 1, 0) * (row.value_factor === undefined ? 1 : row.value_factor)));
  }
  // The farm verdict, recomputed in the page from the same prior main.ts uses: the airdrop
  // is 10% of the launch value, shared pro-rata by TVL, so a deposit expects
  // (deposit / TVL) x 10% x implied; what it nets is that minus the plan's gas and the
  // T-bill interest the deposit would earn over the hold. FARM earns at least $25 an
  // active hour; THIN nets more than $0; SKIP nets $0 or less; WAIT tripped the exit rule.
  function verdictOf(row) {
    var g = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    if (g <= DATA.model.wait_drop_pct) return { verdict: 'wait', net: row.verdict_net_usd, perHour: row.net_per_hour_usd };
    var net = (state.deposit / row.tvl_usd) * DATA.model.airdrop_share * shownImplied(row) - row.gas_usd - (state.deposit * DATA.model.tbill_rate * row.hold_days) / 365;
    var hrs = 0.25 + Math.ceil(row.hold_days / 7) * (10 / 60) + 10 / 60 + 15 / 60;
    var ph = net / hrs;
    return { verdict: ph >= DATA.model.farm_net_hourly_threshold ? 'farm' : net > 0 ? 'thin' : 'skip', net: net, perHour: ph };
  }
  function shownVerdict(row) {
    return sandboxActive() ? verdictOf(row) : { verdict: row.verdict, net: row.verdict_net_usd, perHour: row.net_per_hour_usd };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('min')) state.minValue = Number(params.get('min')) || 0;
    if (params.get('wl') === '1') state.watchlistOnly = true;
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('oe')) state.odds_exp = Number(params.get('oe'));
    if (params.get('gc')) state.growth_coef = Number(params.get('gc'));
    if (params.get('dep')) state.deposit = Number(params.get('dep'));
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.minValue) params.set('min', String(state.minValue));
    if (state.watchlistOnly) params.set('wl', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    if (sandboxActive()) { params.set('oe', String(state.odds_exp)); params.set('gc', String(state.growth_coef)); params.set('dep', String(state.deposit)); }
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.minValue && shownImplied(r) < state.minValue) return false;
      if (state.watchlistOnly && DATA.watchlist_slugs.indexOf(r.slug) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'comp') { av = a.fdv_multiple; bv = b.fdv_multiple; }
      else if (key === 'odds') { av = shownOdds(a); bv = shownOdds(b); }
      else { av = shownImplied(a); bv = shownImplied(b); }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var L = DATA.ledger;
    var giants = L.giants.map(function (g) { return g.name + ' (' + fmtUsd(g.tvl_usd) + ')'; }).join(', ');
    var farm = DATA.rows.filter(function (r) { return r.verdict === 'farm'; }).length;
    var thin = DATA.rows.filter(function (r) { return r.verdict === 'thin'; }).length;
    var skip = DATA.rows.filter(function (r) { return r.verdict === 'skip'; }).length;
    var wait = DATA.rows.filter(function (r) { return r.verdict === 'wait'; }).length;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.board_size + ' pre-token protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds every genuine launch candidate below that floor — ' + DATA.early_size + ' of them — and the off-list radar adds the ' + DATA.off_list_size + ' above the floor left off only because a parent protocol is recorded for them, ranked at half value. Implied value is a fitted value times fitted launch odds, not a hand-set multiple. Wrapped, staked and bridged products of tokens that already trade are never ranked.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Off-list at half value' }), el('b', { text: String(DATA.off_list_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Farm / thin / skip / wait' }), el('b', { text: farm + ' / ' + thin + ' / ' + skip + ' / ' + wait }))
      )
    );
  }

  // The cover self-check, recomputed live from the snapshot figures: the board on screen
  // must be the board board.json carries, or the strip says so.
  function selfCheck() {
    var rec = 0, sb = 0, sr = 0, ordered = true;
    DATA.rows.forEach(function (r, i) {
      var v = baseImpliedOf(r);
      if (v === r.implied_value_usd) rec++;
      sb += r.implied_value_usd; sr += v;
      if (i > 0 && r.implied_value_usd > DATA.rows[i - 1].implied_value_usd) ordered = false;
    });
    var wl = DATA.watchlist_slugs.filter(function (s) { return !DATA.rows.some(function (r) { return r.slug === s; }); }).length;
    var bad = DATA.rows.filter(function (r) { return (r.farm_steps || []).length !== 10 || (r.farm_steps || []).some(function (x) { return x.length < 20 || x.length > 600; }); }).length;
    var acc = DATA.rows.length + DATA.set_aside.length + DATA.ledger.live_token;
    var checks = [
      [rec === DATA.rows.length, rec + ' of ' + DATA.rows.length + ' rows recomputed = board.json'],
      [ordered, 'ranks 1–' + DATA.rows.length + ' in order, values never rise'],
      [sb === sr, 'totals equal: ' + fmtUsd(sb)],
      [wl === 0, 'watchlist ' + (DATA.watchlist_size - wl) + ' of ' + DATA.watchlist_size + ' ranked'],
      [acc === DATA.ledger.total, 'ledger ' + acc + ' of ' + DATA.ledger.total + ' protocols'],
      [bad === 0, DATA.rows.length + ' plans x 10 costed steps']
    ];
    return el('section', { class: 'selfcheck' },
      el('h2', { text: 'Checked against the board, in this browser' }),
      el('ul', null, checks.map(function (c) { return el('li', { class: c[0] ? 'ok' : 'bad', text: (c[0] ? '✓ ' : '✗ ') + c[1] }); }))
    );
  }

  function ledgerStrip() {
    var L = DATA.ledger;
    var giants = L.giants.map(function (g) { return g.name + ' (' + fmtUsd(g.tvl_usd) + ')'; }).join(', ');
    return el('section', { class: 'ledger-wrap' },
      el('div', { class: 'ledger' },
        el('div', { class: 'fact' }, el('b', { text: String(L.total) }), el('span', { text: 'protocols in the snapshot, every one accounted for' })),
        el('div', { class: 'fact' }, el('b', { text: String(L.ranked) }), el('span', { text: 'ranked by implied value' })),
        el('div', { class: 'fact' }, el('b', { text: String(L.set_aside) }), el('span', { text: 'pre-token, set aside with reasons' })),
        el('div', { class: 'fact' }, el('b', { text: String(L.live_token) }), el('span', { text: 'live-token, already trading' }))
      ),
      el('div', { class: 'giants' },
        el('p', null, el('b', { text: 'The largest protocols this radar never ranks: ' }), giants + '. All five are exchanges or products of tokens that already trade, so there is no new token to launch.')
      )
    );
  }

  function integrityStrip() {
    var V = DATA.validation;
    var checks = [
      'Deterministic: the same snapshot always builds the same board — no randomness, no network, no clock',
      'Every detail view recomputes its row from the snapshot figures and checks it against board.json',
      'Size curve held out twice: x' + Math.exp(V.comp_loglog_median_log_err).toFixed(2) + ' (5-fold) and x' + Math.exp(V.comp_wf_median_log_err).toFixed(2) + ' (walk-forward)',
      'Launch odds held out twice: Brier ' + V.odds_brier.toFixed(3) + ' (5-fold) and ' + V.odds_brier_wf.toFixed(3) + ' (walk-forward)'
    ];
    return el('section', { class: 'integrity' },
      el('h2', { text: 'Integrity: what this radar checks about itself' }),
      el('ul', null, checks.map(function (c) { return el('li', { text: c }); }))
    );
  }

  function top10() {
    var cards = DATA.rows.slice(0, 10).map(function (r) {
      return el('button', { type: 'button', class: 'top-card', onclick: function () { openDetail(r.slug); } },
        el('span', { class: 'rank', text: '#' + r.rank }),
        el('span', { class: 'name', text: r.name }),
        el('span', { class: 'val', text: fmtUsd(shownImplied(r)) }),
        el('span', { class: 'odds', text: 'odds ' + Math.round(shownOdds(r) * 100) + '%' })
      );
    });
    return el('section', { class: 'top10' }, el('h2', { text: 'Top 10 by implied value' }), cards);
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var minSelect = el('select', { id: 'min', 'aria-label': 'Minimum implied value' },
      [0, 1e7, 5e7, 1e8, 5e8].map(function (v) {
        return el('option', { value: String(v), text: v === 0 ? 'Any implied value' : 'Implied ≥ ' + fmtUsd(v), selected: v === state.minValue ? 'selected' : null });
      })
    );
    minSelect.addEventListener('change', function () { state.minValue = Number(minSelect.value); writeHash(); render(); });
    var wl = el('input', { type: 'checkbox', id: 'wl', checked: state.watchlistOnly ? 'checked' : null });
    wl.addEventListener('change', function () { state.watchlistOnly = wl.checked; writeHash(); render(); });
    var tabBtns = [['pre-token', 'Pre-token'], ['live', 'Live token'], ['aside', 'Set aside']].map(function (t) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === t[0] ? 'true' : 'false', text: t[1], onclick: function () { state.tab = t[0]; render(); } });
    });
    var countText = state.tab === 'pre-token' ? rows().length + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : DATA.set_aside.length + ' set aside';
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('label', { for: 'min', text: 'Implied value' }), minSelect),
      el('label', { class: 'check', for: 'wl' }, wl, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, tabBtns)),
      el('span', { class: 'count', text: countText })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function verdictBadge(r) {
    var sv = shownVerdict(r);
    var label = sv.verdict === 'farm' ? 'FARM' : sv.verdict === 'thin' ? 'THIN' : sv.verdict === 'wait' ? 'WAIT' : 'SKIP';
    return el('div', { class: 'verdict-cell' },
      el('span', { class: 'verdict ' + sv.verdict, text: label }),
      el('span', { class: 'sub', text: (sv.net >= 0 ? '+' : '−') + '$' + Math.abs(sv.net).toFixed(2) + ' net · ' + (sv.perHour >= 0 ? '+' : '−') + '$' + Math.abs(sv.perHour).toFixed(2) + '/hr' })
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.minValue = 0; state.watchlistOnly = false; writeHash(); render(); } })
      ));
    }
    var max = Math.max.apply(null, list.map(function (r) { return shownImplied(r); })) || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name + (r.off_list ? ' ½' : '') }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.off_list ? ' · off-list at half value' : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: 'x' + r.fdv_multiple.toFixed(2) + (r.fdv_source === 'global' ? ' *' : '') }),
        el('td', { class: 'num', text: Math.round(shownOdds(r) * 100) + '%' }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((shownImplied(r) / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(shownImplied(r)) + (sandboxActive() ? ' (sandbox)' : '') }),
          el('span', { class: 'sub', text: 'range ' + fmtUsd(r.range_lo_usd) + '–' + fmtUsd(r.range_hi_usd) })
        )),
        el('td', { class: 'num', text: '#' + r.rank_lo + '–#' + r.rank_hi }),
        el('td', null, verdictBadge(r))
      );
      tbody.appendChild(tr);
    });
    var V = DATA.validation;
    var kpi = el('div', { class: 'kpi' },
      el('div', { class: 'fact' }, el('b', { text: 'x' + Math.exp(V.comp_loglog_median_log_err).toFixed(2) + ' vs x' + Math.exp(V.comp_flat_median_log_err).toFixed(2) }), el('span', { text: 'held-out pricing miss, fitted curve vs flat median (5-fold)' })),
      el('div', { class: 'fact' }, el('b', { text: V.odds_brier.toFixed(3) + ' vs ' + V.odds_base_brier.toFixed(3) + ' · AUC ' + V.odds_auc.toFixed(2) }), el('span', { text: 'launch-odds Brier vs base rate (5-fold)' })),
      el('div', { class: 'fact' }, el('b', { text: String((V.terms || []).filter(function (t) { return t.outcome === 'kept'; }).length) + ' of ' + String((V.terms || []).length) }), el('span', { text: 'value terms kept after two held-out tests' })),
      el('div', { class: 'fact' }, el('b', { text: Math.round(V.range_p25_75 * 100) + '% inside P25–P75 · ' + Math.round(V.range_p10_90 * 100) + '% inside P10–P90' }), el('span', { text: 'held-out range honesty, ' + V.range_n + ' live-token protocols (stated 50% / 80%)' }))
    );
    return el('div', { class: 'panel' },
      kpi,
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan. * = global size curve; ½ = off-list at half value. Implied range is the printed P25–P75 prediction interval. Verdict is costed on a ' + fmtUsd(DATA.model.verdict_deposit_usd) + ' deposit: net and net per active hour after gas and forgone T-bill interest. Rank range is the row’s rank over 200 bootstrap refits (5th–95th percentile). WAIT: the last week broke the exit rule.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('comp', 'Fitted value'),
            sortHeader('odds', 'Launch odds'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Rank range' }),
            el('th', { scope: 'col', text: 'Verdict' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. The live view shows the 24 largest non-exchange tokens; their market-cap / TVL ratios are the data the size curves are fitted on.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function asideTable() {
    var tbody = el('tbody');
    DATA.set_aside.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'aside' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: r.category || 'Other' }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { text: r.reason }),
        el('td', null, el('span', { class: 'status aside', text: 'not a launch' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token on record, but not a launch: wrapped, staked or bridged products of a token that already trades, exchanges and versioned pools. The radar names them instead of ranking them.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Why it is set aside' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var V = DATA.validation;
    var compRows = DATA.curves.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: c.slope.toFixed(3) }),
        el('td', { class: 'num', text: c.intercept.toFixed(3) }),
        el('td', { text: c.source === 'category' ? 'category fit' : 'global fit' })
      );
    });
    var coefNames = ['Intercept', 'Age in years', 'Category token rate'];
    var coefRows = DATA.odds.coefficients.map(function (w, i) {
      return el('tr', null,
        el('td', { text: coefNames[i] }),
        el('td', { class: 'num', text: (w >= 0 ? '+' : '') + w.toFixed(3) })
      );
    });
    var oe = el('input', { type: 'number', id: 'oe', min: '0', max: '2', step: '0.25', value: String(state.odds_exp), 'aria-label': 'Odds exponent' });
    oe.addEventListener('input', function () { var v = Number(oe.value); if (isFinite(v) && v >= 0 && v <= 2) { state.odds_exp = v; writeHash(); render(); } });
    var gc = el('input', { type: 'number', id: 'gc', min: '-2', max: '2', step: '0.05', value: String(state.growth_coef), 'aria-label': 'Growth coefficient inside the odds' });
    gc.addEventListener('input', function () { var v = Number(gc.value); if (isFinite(v) && v >= -2 && v <= 2) { state.growth_coef = v; writeHash(); render(); } });
    var dep = el('select', { id: 'dep', 'aria-label': 'Deposit the farm verdict is priced on' });
    [1000, 5000, 10000].forEach(function (d) {
      var opt = el('option', { value: String(d), text: '$' + d.toLocaleString('en-US') });
      if (state.deposit === d) opt.selected = true;
      dep.appendChild(opt);
    });
    dep.addEventListener('change', function () { state.deposit = Number(dep.value); writeHash(); render(); });
    var reset = el('button', { class: 'button', type: 'button', text: 'Reset to the board model', onclick: function () { state.odds_exp = DEFAULTS.odds_exp; state.growth_coef = DEFAULTS.growth_coef; state.deposit = DEFAULTS.deposit; writeHash(); render(); } });
    var flatErr = Math.exp(V.comp_flat_median_log_err);
    var logErr = Math.exp(V.comp_loglog_median_log_err);
    var wfErr = Math.exp(V.comp_wf_median_log_err);
    var wfFlatErr = Math.exp(V.comp_wf_flat_median_log_err);
    var termRows = (V.terms || []).map(function (t) {
      return el('tr', null,
        el('td', null, el('b', { text: t.term }), el('div', { class: 'sub', text: t.note })),
        el('td', { text: t.test_five_fold }),
        el('td', { text: t.test_walk_forward }),
        el('td', null, el('span', { class: 'verdict ' + (t.outcome === 'kept' ? 'farm' : t.outcome === 'rule' ? 'rule' : 'wait'), text: t.outcome.toUpperCase() }))
      );
    });
    var book = DATA.rows.slice().sort(function (a, b) { return (b.net_per_hour_usd) - (a.net_per_hour_usd); }).slice(0, 10).map(function (r) {
      return el('tr', null,
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('b', { text: r.name })),
        el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
        el('td', { class: 'num', text: fmtUsd(DATA.model.verdict_deposit_usd) }),
        el('td', { class: 'num', text: (r.net_per_hour_usd >= 0 ? '+' : '−') + '$' + Math.abs(r.net_per_hour_usd).toFixed(2) }),
        el('td', { class: 'num', text: (r.verdict_net_usd >= 0 ? '+' : '−') + '$' + Math.abs(r.verdict_net_usd).toFixed(2) })
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No name is special-cased, no row hand-picked. The fits are computed from this snapshot at run time.' }),
      el('div', { class: 'formula' },
        'implied = round( fitted_value(TVL) x launch_odds x value_factor )'
      ),
      el('p', { class: 'sub', text: 'Fitted value: the size curve predicts log(market cap) from log(TVL) over the live-token protocols with a market cap (' + V.comp_n + ' of them), per category with at least ' + m.comp_min_n + ' of them, else over all of them. A category slope is shrunk toward the global slope (' + m.comp_shrink_k + ' pseudo-observations) and capped at ' + m.comp_slope_cap + '. The implied multiple is clamped to x' + m.comp_floor + '–x' + m.comp_cap + ' of TVL. Launch odds: a logistic regression on the ' + DATA.odds.n + ' protocols listed at least two years — outcome "has a token", features age in years and the category token rate; an unlisted age uses ' + m.unknown_age_days + ' days. Value factor: 1, except 0.5 on an off-list row — above the floor but left off the watchlist because a parent protocol is recorded for it, ranked at half value so it never displaces a watchlist row. Growth does not enter the fitted value (tested and dropped — see the terms table), but it drives the WAIT verdict and the sandbox lets a reader give it weight. The printed range is the bootstrap P25–P75, widened by the held-out residual quantiles — a prediction interval, not a confidence interval.' }),
      el('h3', { text: 'Size curves: log(market cap) = slope x log(TVL) + intercept' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('caption', { class: 'sub', text: 'Fitted from this snapshot’s live-token protocols.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', class: 'num', text: 'Live comps' }), el('th', { scope: 'col', class: 'num', text: 'Slope' }), el('th', { scope: 'col', class: 'num', text: 'Intercept' }), el('th', { scope: 'col', text: 'Source' }))),
          el('tbody', null, compRows)
        )
      ),
      el('h3', { text: 'Launch odds: fitted coefficients' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('caption', { class: 'sub', text: 'Logistic regression on ' + DATA.odds.n + ' protocols listed at least two years; ' + Math.round(DATA.odds.base_rate * 100) + '% have a token.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Feature' }), el('th', { scope: 'col', class: 'num', text: 'Coefficient' }))),
          el('tbody', null, coefRows)
        )
      ),
      el('h3', { text: 'Held out twice: what the fits measured on data they were not trained on' }),
      el('div', { class: 'valid' },
        el('div', { class: 'cell' }, el('b', { text: 'x' + logErr.toFixed(2) + ' vs x' + flatErr.toFixed(2) }), el('span', { text: 'Median held-out pricing error, fitted curve vs the flat category median (5-fold, n=' + V.comp_n + '). Within a factor of 2: ' + Math.round(V.comp_loglog_within_2x * 100) + '% vs ' + Math.round(V.comp_flat_within_2x * 100) + '% flat.' })),
        el('div', { class: 'cell' }, el('b', { text: 'x' + wfErr.toFixed(2) + ' vs x' + wfFlatErr.toFixed(2) }), el('span', { text: 'Walk-forward pricing error: fitted before 2024-06-01, tested after (train ' + V.comp_wf_n_train + ', test ' + V.comp_wf_n_test + ').' })),
        el('div', { class: 'cell' }, el('b', { text: V.odds_brier.toFixed(3) + ' vs ' + V.odds_base_brier.toFixed(3) }), el('span', { text: 'Brier score of the fitted launch odds vs always predicting the base rate (5-fold, n=' + V.odds_n + ').' })),
        el('div', { class: 'cell' }, el('b', { text: V.odds_brier_wf.toFixed(3) + ' vs ' + V.odds_base_brier_wf.toFixed(3) }), el('span', { text: 'Walk-forward odds: trained before 2023-06-01, tested 2023-06-01 to 2024-06-01 (train ' + V.odds_wf_n_train + ', test ' + V.odds_wf_n_test + ').' })),
        el('div', { class: 'cell' }, el('b', { text: Math.round(V.range_p25_75 * 100) + '% inside P25–P75 · ' + Math.round(V.range_p10_90 * 100) + '% inside P10–P90' }), el('span', { text: 'Range honesty: the printed range, checked on the ' + V.range_n + ' held-out live-token protocols (stated 50% / 80%).' }))
      ),
      el('h3', { text: 'Every term, tested held out twice: kept, dropped or rejected' }),
      el('p', { class: 'sub', text: 'A term stays only if it wins both held-out tests: 5-fold (protocols shuffled by slug) and walk-forward (fitted on older listings, tested on newer). The placebo is the control: a noise term that must not help, and does not. The rank range on each row comes from ' + DATA.model.bootstrap_iters + ' bootstrap refits of the size curve (odds fixed), 5th to 95th percentile.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps terms' },
          el('caption', { class: 'sub', text: 'Computed from this snapshot at run time; the verdicts follow the numbers.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Term' }), el('th', { scope: 'col', text: 'Held out, 5-fold' }), el('th', { scope: 'col', text: 'Held out, walk-forward' }), el('th', { scope: 'col', text: 'Verdict' }))),
          el('tbody', null, termRows)
        )
      ),
      el('h3', { text: 'The farm book: where one budget earns the most' }),
      el('p', { class: 'sub', text: 'The verdict is costed: the airdrop is 10% of the launch value, shared pro-rata by TVL, so a ' + fmtUsd(DATA.model.verdict_deposit_usd) + ' deposit expects (deposit / TVL) x 10% x implied, minus gas and T-bill interest over the hold. FARM earns at least ' + fmtUsd(DATA.model.farm_net_hourly_threshold) + ' an active hour; THIN nets more than $0; SKIP nets $0 or less. The book is ranked by net per active hour.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'comps' },
          el('caption', { class: 'sub', text: 'Top 10 rows by net per active hour on a ' + fmtUsd(DATA.model.verdict_deposit_usd) + ' deposit.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', class: 'num', text: 'Rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', class: 'num', text: 'Implied value' }), el('th', { scope: 'col', class: 'num', text: 'Deposit' }), el('th', { scope: 'col', class: 'num', text: 'Net / active hour' }), el('th', { scope: 'col', class: 'num', text: 'Net' }))),
          el('tbody', null, book)
        )
      ),
      el('h3', { text: 'Farm plans: ten steps, costed and timed' }),
      el('p', { class: 'sub', text: 'Each row’s plan comes from its own record: the action from its category, a ' + fmtUsd(DATA.model.verdict_deposit_usd) + ' deposit (the sandbox re-prices it), the hold from its age, the gas from its chain, T-bills at ' + (m.tbill_rate * 100).toFixed(0) + '% a year over the hold, and WAIT when the last week fell ' + Math.abs(m.wait_drop_pct) + '% or more. Every step carries its cost and its time.' }),
      el('div', { class: 'sandbox' },
        el('div', { class: 'field' }, el('label', { for: 'oe', text: 'Sandbox: odds exponent (0 ignores the odds)' }), oe),
        el('div', { class: 'field' }, el('label', { for: 'gc', text: 'Sandbox: growth coefficient inside the odds (fitted: 0 — what if growth mattered?)' }), gc),
        el('div', { class: 'field' }, el('label', { for: 'dep', text: 'Sandbox: deposit the farm verdict is priced on' }), dep),
        reset,
        sandboxActive() ? el('span', { class: 'sandbox-note', text: 'Sandbox active: the board shows recomputed values. board.json uses the default model (odds exponent ' + DEFAULTS.odds_exp + ', growth coefficient ' + DEFAULTS.growth_coef.toFixed(3) + ', deposit ' + fmtUsd(DEFAULTS.deposit) + ').' }) : el('span', { class: 'sub', text: 'Change a value to watch the ranking move. board.json uses these defaults.' })
      )
    );
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // The detail view's size-curve plot: comparables as dots, the fitted curve as a line,
  // the row marked at its fitted value.
  function curvePlot(row) {
    var curve = null;
    DATA.curves.forEach(function (c) { if (c.category === (row.category || 'Uncategorised')) curve = c; });
    if (row.fdv_source === 'global' || !curve) curve = DATA.curves[DATA.curves.length - 1];
    var pts = DATA.curve_points.filter(function (p) { return row.fdv_source === 'global' ? true : p.category === (row.category || 'Uncategorised'); });
    if (pts.length < 2 || !curve) return el('p', { class: 'sub', text: 'Too few live comparables to plot this curve.' });
    var xs = pts.map(function (p) { return Math.log10(p.tvl_usd); }).concat([Math.log10(row.tvl_usd)]);
    var ys = pts.map(function (p) { return Math.log10(p.mcap_usd); }).concat([Math.log10(row.fdv_usd)]);
    var x0 = Math.min.apply(null, xs) - 0.3, x1 = Math.max.apply(null, xs) + 0.3;
    var y0 = Math.min.apply(null, ys) - 0.3, y1 = Math.max.apply(null, ys) + 0.3;
    var W = 560, H = 240, ML = 46, MR = 12, MT = 10, MB = 30;
    function X(v) { return ML + ((v - x0) / (x1 - x0)) * (W - ML - MR); }
    function Y(v) { return MT + (1 - (v - y0) / (y1 - y0)) * (H - MT - MB); }
    var dots = pts.map(function (p) { return '<circle cx="' + X(Math.log10(p.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(p.mcap_usd)).toFixed(1) + '" r="3" class="pt"/>'; }).join('');
    var yA = curve.slope * x0 + curve.intercept / Math.LN10;
    var yB = curve.slope * x1 + curve.intercept / Math.LN10;
    var line = '<line x1="' + X(x0).toFixed(1) + '" y1="' + Y(yA).toFixed(1) + '" x2="' + X(x1).toFixed(1) + '" y2="' + Y(yB).toFixed(1) + '" class="fit"/>';
    var px = X(Math.log10(row.tvl_usd)), py = Y(Math.log10(row.fdv_usd));
    var mark = '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="6" class="mark"/><text x="' + Math.min(px + 9, W - 140).toFixed(1) + '" y="' + Math.max(py - 8, 14).toFixed(1) + '" class="lbl">' + esc(row.name) + ' (fitted)</text>';
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve plot">' + dots + line + mark +
      '<text x="' + (W / 2) + '" y="' + (H - 8) + '" class="axis">TVL, log scale</text>' +
      '<text x="12" y="14" class="axis">Market cap, log scale</text></svg>';
    return el('div', { class: 'curve-plot' },
      el('div', { html: svg }),
      el('p', { class: 'sub', text: 'Each dot is a live-token protocol, plotted at its TVL and market cap; the line is the fitted size curve (' + curve.category + ', ' + curve.n + ' comparables, slope ' + curve.slope.toFixed(3) + '). The marked dot is this protocol at its fitted value. The scatter is the honest part: the curve prices a typical comparable within a factor of x' + Math.exp(DATA.validation.comp_loglog_median_log_err).toFixed(2) + ', not to the dollar.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = row.farm_steps || [];
    var recomputed = impliedOf(row);
    var checkText = sandboxActive()
      ? 'Sandbox model recomputes this row as ' + fmtUsd(recomputed) + '; board.json carries ' + fmtUsd(row.implied_value_usd) + ' under the default model.'
      : 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' An estimate, not a price.';
    var sv = shownVerdict(row);
    var expected = (state.deposit / row.tvl_usd) * DATA.model.airdrop_share * shownImplied(row);
    var tbill = (state.deposit * DATA.model.tbill_rate * row.hold_days) / 365;
    var verdictText = row.verdict === 'wait'
      ? 'WAIT: the protocol’s TVL fell ' + Math.abs(row.change_7d || 0).toFixed(1) + '% in the last week, past the ' + Math.abs(DATA.model.wait_drop_pct) + '% exit rule. Do not open a new position.'
      : (sv.verdict === 'farm' ? 'FARM' : sv.verdict === 'thin' ? 'THIN' : 'SKIP') + ': a ' + fmtUsd(state.deposit) + ' deposit expects ' + fmtUsd(expected) + ' of the airdrop (10% of the launch value, shared by TVL), minus $' + row.gas_usd + ' gas and ' + fmtUsd(tbill) + ' forgone interest over ' + row.hold_days + ' days, nets ' + fmtUsd(sv.net) + ' over ' + row.active_hours.toFixed(2) + ' active hours — ' + fmtUsd(sv.perHour) + ' an hour' +
        (sv.verdict === 'farm' ? ', above the ' + fmtUsd(DATA.model.farm_net_hourly_threshold) + ' bar.' : sv.verdict === 'thin' ? ', more than $0 but under the ' + fmtUsd(DATA.model.farm_net_hourly_threshold) + ' bar — worth doing only if the hours are spare.' : ' — $0 or less. The deposit earns more in Treasury bills than the airdrop expects to pay.');
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Fitted value (size curve, ' + row.fdv_n + ' comps' + (row.fdv_source === 'global' ? ', global' : '') + ')' }), el('b', { class: 'num', text: fmtUsd(row.fdv_usd) + ' (x' + row.fdv_multiple.toFixed(3) + ')' })),
        el('div', null, el('span', { text: 'Launch odds' }), el('b', { class: 'num', text: Math.round(shownOdds(row) * 100) + '%' })),
        el('div', null, el('span', { text: 'Value factor' }), el('b', { class: 'num', text: row.value_factor === 0.5 ? 'x0.5 (off-list)' : 'x1' })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Category token rate' }), el('b', { class: 'num', text: Math.round(row.category_token_rate * 100) + '%' })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(shownImplied(row)) })),
        el('div', null, el('span', { text: 'Implied range (P25–P75)' }), el('b', { class: 'num', text: fmtUsd(row.range_lo_usd) + '–' + fmtUsd(row.range_hi_usd) })),
        el('div', null, el('span', { text: 'Verdict net (' + fmtUsd(state.deposit) + ' deposit)' }), el('b', { class: 'num', text: fmtUsd(sv.net) + ' (' + fmtUsd(sv.perHour) + '/hr)' })),
        el('div', null, el('span', { text: 'Bootstrap rank range' }), el('b', { class: 'num', text: '#' + row.rank_lo + '–#' + row.rank_hi })),
        el('div', null, el('span', { text: 'Verdict' }), verdictBadge(row))
      ),
      el('p', { class: 'sub', text: 'Verdict on a ' + fmtUsd(state.deposit) + ' deposit: expects ' + fmtUsd(expected) + ' of the airdrop, minus $' + row.gas_usd + ' gas and ' + fmtUsd(tbill) + ' forgone interest over ' + row.hold_days + ' days, nets ' + fmtUsd(sv.net) + ' over ' + row.active_hours.toFixed(2) + ' active hours.' }),
      row.off_list ? el('p', { class: 'sub', text: 'Off-list: a parent protocol is recorded for this row, so it is ranked at half value (x0.5); the implied value and range already carry the haircut.' }) : null,
      el('p', { class: 'sub', text: 'Rank range #' + row.rank_lo + '–#' + row.rank_hi + ' over ' + DATA.model.bootstrap_iters + ' refits of the size curve, odds fixed (5th to 95th percentile).' }),
      curvePlot(row),
      el('p', { class: 'sub', text: checkText }),
      el('p', { class: 'sub', text: verdictText })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(ledgerStrip());
    shell.appendChild(selfCheck());
    shell.appendChild(integrityStrip());
    shell.appendChild(top10());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : state.tab === 'live' ? liveTable() : asideTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
