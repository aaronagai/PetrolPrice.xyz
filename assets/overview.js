/**
 * `/home` — fills the panels rendered by scripts/lib/overview-page.mjs.
 *
 *   /api/v1/geo                  → the reader's market (falls back to the US)
 *   /api/overview?country=XX     → their pump prices, 30-day change, Brent
 *   /api/overview?part=movers    → the week's biggest RON95 moves
 *   /assets/overview-data.json   → electricity, water, gas, jet fuel, tokens
 *
 * Prices stay in each market's own currency with its ISO code (DESIGN.md);
 * price deltas are read from the driver's side: up = red, down = green.
 * Every slot renders on its own, so one failed source is one quiet slot, not a
 * blank page.
 */
(function () {
  'use strict';

  var FALLBACK_COUNTRY = 'US';

  /* Language (Settings → Language). The rail boots assets/i18n.js; T() keeps
     the English when a key or the dictionary is missing, so nothing renders
     as a raw key. Country names and dates come from the browser (Intl). */
  function T(key, en, vars) {
    var s = null;
    try { s = window.ppxT ? window.ppxT(key, vars) : null; } catch (_) {}
    if (s == null || s === key) {
      s = en;
      if (vars) s = String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? String(vars[k]) : m; });
    }
    return s;
  }
  function lang() {
    try { return window.ppxI18n ? window.ppxI18n.getLocale() : 'en'; } catch (_) { return 'en'; }
  }
  function intlLoc() {
    try { return window.ppxI18n ? window.ppxI18n.intlLocale() : 'en-GB'; } catch (_) { return 'en-GB'; }
  }
  function cname(iso2, en) {
    try { return window.ppxI18n ? window.ppxI18n.countryName(iso2, en) : en; } catch (_) { return en; }
  }
  /* Everything paints once the language is known; a dictionary that never
     arrives costs at most 1.5s and leaves English. */
  var ready = new Promise(function (resolve) {
    document.addEventListener('ppx:localeready', resolve);
    setTimeout(resolve, 1500);
  });
  /* A language picked on another page: repaint in it. */
  window.addEventListener('storage', function (e) {
    if (e.key === 'ppx:lang') location.reload();
  });

  function $(key) {
    return document.querySelector('[data-ov="' + key + '"]');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function getJSON(url) {
    return fetch(url, { headers: { accept: 'application/json' } }).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }

  /* Big currencies read as whole numbers, pump prices to the cent, utility
     rates to a tenth of a cent. */
  function num(v, dp) {
    if (!isFinite(v)) return '—';
    var a = Math.abs(v);
    var d = dp != null ? dp : a >= 100 ? 0 : a >= 1 ? 2 : 3;
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  /* ---- Settings → Currency and Units ----------------------------------------
     The same keys and link overrides the dashboard reads (app-home-core.js
     ppxCurrencyPref, utils.js ppxUnitPref): currency is an ISO code or 'local'
     (each price in its own currency), default USD; units are 'L', 'gal' or
     auto, and auto means gallons only for a reader in the US. Rates are the
     deploy-time USD multipliers in overview-data.json. */
  var CURRENCIES = ['local', 'USD', 'EUR', 'GBP', 'CNY', 'JPY', 'RUB', 'AED', 'SAR', 'MXN', 'MYR', 'SGD'];
  var GALLON_L = 3.785411784;
  var FX = { USD: 1 };
  var readerIso = '';
  function currencyPref() {
    try {
      var raw = String(new URLSearchParams(location.search).get('currency') || '').trim();
      if (raw && CURRENCIES.indexOf(raw) !== -1) return raw;
    } catch (_) {}
    try {
      var v = localStorage.getItem('ppx:currency');
      if (v && CURRENCIES.indexOf(v) !== -1) return v;
      if (localStorage.getItem('app_highlight_usd') === '1') return 'USD';
    } catch (_) {}
    return 'USD';
  }
  function unitPref() {
    try {
      var raw = String(new URLSearchParams(location.search).get('unit') || '').trim().toLowerCase();
      if (raw === 'l' || raw === 'litre' || raw === 'liter') return 'L';
      if (raw === 'gal' || raw === 'gallon') return 'gal';
    } catch (_) {}
    try {
      var v = localStorage.getItem('ppx:unit');
      return v === 'L' || v === 'gal' ? v : 'auto';
    } catch (_) {
      return 'auto';
    }
  }
  function gallons() {
    var u = unitPref();
    return u === 'gal' || (u === 'auto' && readerIso === 'US');
  }
  /* The currency a price shows in: the Settings pick, or under 'local' the
     price's own (or `local`, when a row of different markets must compare). */
  function targetCcy(ccy, local) {
    var pref = currencyPref();
    return pref === 'local' ? local || ccy : pref;
  }
  function convert(v, from, to) {
    if (from === to) return v;
    var a = FX[from];
    var b = FX[to];
    return a > 0 && b > 0 ? (v * a) / b : null;
  }
  /* A price in the reader's currency and unit. `unit` 'L' is a volume and
     follows Units; anything else (bbl, kWh, m³, 1M) is shown as given. */
  function price(v, ccy, unit, dp, local) {
    var to = targetCcy(ccy, local);
    var x = convert(v, ccy, to);
    if (x == null) {
      x = v;
      to = ccy;
    }
    var vol = unit === 'L';
    if (vol && gallons()) x *= GALLON_L;
    return money(to, x, dp) + '<span class="ov-unit">/' + (vol ? (gallons() ? 'gal' : 'L') : unit) + '</span>';
  }
  function ccyLabel(c) {
    return c === 'USD' ? 'US$' : c;
  }

  function money(ccy, v, dp) {
    ccy = ccyLabel(ccy);
    return '<span class="ov-ccy">' + esc(ccy) + '</span>' + num(v, dp);
  }
  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'];
    var v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function flag(iso2) {
    return iso2 ? '<span class="fi fi-' + esc(String(iso2).toLowerCase()) + ' ov-flag" aria-hidden="true"></span>' : '';
  }
  /* Three-letter months everywhere ("22 Sep") — en-GB's "Sept" reads as a typo beside the others. */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function shortDate(iso) {
    var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(iso || ''));
    if (!m) return '';
    if (lang() !== 'en') {
      try {
        return new Date(Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1))).toLocaleDateString(intlLoc(), m[3] ? { day: 'numeric', month: 'short', timeZone: 'UTC' } : { month: 'short', timeZone: 'UTC' });
      } catch (_) {}
    }
    return (m[3] ? +m[3] + ' ' : '') + MONTHS[+m[2] - 1];
  }
  function monthLabel(ym) {
    var m = /^(\d{4})-(\d{2})/.exec(String(ym || ''));
    if (!m) return ym;
    if (lang() !== 'en') {
      try { return new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleDateString(intlLoc(), { month: 'short', year: 'numeric', timeZone: 'UTC' }); } catch (_) {}
    }
    return MONTHS[+m[2] - 1] + ' ' + m[1];
  }

  /* Direction over the whole line, read from the driver's side like every
     delta: a rise is red, a fall green, flat is ink. */
  function trend(vals) {
    if (vals.length < 2) return 'flat';
    var d = vals[vals.length - 1] - vals[0];
    return Math.abs(d) < Math.abs(vals[0]) * 0.001 ? 'flat' : d > 0 ? 'up' : 'down';
  }

  /* A line and a fading area under it, scaled to its own range (Origin's
     "markets at a glance" cells). */
  var sparkId = 0;
  function spark(points) {
    var vals = points.map(function (p) { return p[1]; }).filter(isFinite);
    if (vals.length < 2) return '<div class="ov-spark ov-spark--none"></div>';
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    var span = max - min || 1;
    var W = 100;
    var H = 40;
    var step = W / (vals.length - 1);
    var pts = vals.map(function (v, i) {
      return [i * step, H - 3 - ((v - min) / span) * (H - 6)];
    });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2); }).join(' ');
    var area = line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z';
    var id = 'ov-g' + ++sparkId;
    return (
      '<svg class="ov-spark ov-spark--' + trend(vals) + '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="currentColor" stop-opacity="0.22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#' + id + ')"/>' +
      '<path class="ov-spark-line" d="' + line + '" vector-effect="non-scaling-stroke"/></svg>'
    );
  }

  /* Signed change with Origin's trailing arrow. */
  function delta(p, suffix) {
    if (p == null || !isFinite(p)) return '<span class="ov-delta ov-delta--flat">—</span>';
    var r = Math.round(p * 10) / 10;
    var cls = r > 0 ? 'ov-delta--up' : r < 0 ? 'ov-delta--down' : 'ov-delta--flat';
    var arrow = r > 0 ? ' ↗' : r < 0 ? ' ↘' : '';
    return '<span class="ov-delta ' + cls + '">' + (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(1) + '%' + (suffix || '') + arrow + '</span>';
  }
  function pill(p, suffix) {
    return delta(p, suffix).replace('class="ov-delta ', 'class="ov-delta ov-pill ');
  }

  function fail(key, msg) {
    var el = $(key);
    if (el) el.innerHTML = '<p class="ov-empty">' + esc(msg) + '</p>';
  }

  /* ---- prices at a glance ------------------------------------------------ */

  function renderCell(key, c) {
    var el = $(key);
    if (!el) return;
    if (!c) return fail(key, T('ov.unavailable', 'Unavailable right now.'));
    el.innerHTML =
      spark(c.points || []) +
      '<div class="ov-cell-name">' + esc(c.name) + '</div>' +
      '<div class="ov-cell-val">' + c.value + '</div>' +
      /* The change shares the source line, not the price's: price + change
         overflowed a 180px cell (2026-09-27). The source gives way first. */
      '<div class="ov-cell-row ov-cell-sub"><span class="ov-cell-code">' + esc(c.code) + '</span>' + delta(c.change, c.suffix) + '</div>';
  }

  function renderFuel(m) {
    if (!m) {
      fail('fuel', T('ov.noPump', 'No pump prices for your market yet.'));
      fail('diesel', T('ov.noPump', 'No pump prices for your market yet.'));
      return;
    }
    [
      { key: 'fuel', grade: 'RON95', name: T('ov.petrol95', 'Petrol 95'), line: m.line, fuel: 'regular' },
      { key: 'diesel', grade: 'diesel', name: T('fuel.diesel', 'Diesel'), line: m.dieselLine, fuel: 'diesel' },
    ].forEach(function (g) {
      if (m.prices[g.grade] == null) return fail(g.key, T('ov.noPriceFor', 'No {grade} price for {market}.', { grade: g.name, market: cname(m.iso2, m.name) }));
      renderCell(g.key, {
        name: g.name,
        value: price(m.prices[g.grade], m.currency, 'L'),
        code: cname(m.iso2, m.name) + ' · ' + shortDate(m.updated_at),
        change: m.change30[g.grade],
        suffix: ' ' + T('ov.d30', '30d'),
        points: g.line || [],
      });
      var a = $(g.key);
      var slug = (index[m.iso2] || {}).s;
      if (a && slug) a.setAttribute('href', '/petrol?country=' + slug + '&fuel=' + g.fuel);
    });
  }

  function renderBrent(b) {
    if (!b) return fail('brent', T('ov.unavailable', 'Unavailable right now.'));
    renderCell('brent', {
      name: T('ov.brent', 'Brent'),
      value: price(b.latest, 'USD', 'bbl', 2),
      code: T('ov.crudeOil', 'Crude oil') + ' · ' + shortDate(b.date),
      change: b.change30,
      suffix: ' ' + T('ov.d30', '30d'),
      points: b.line || [],
    });
  }

  function renderJet(j) {
    if (!j) return fail('jet', T('ov.noBenchmark', 'No benchmark yet.'));
    renderCell('jet', {
      name: T('ov.jetShort', 'Jet fuel'),
      value: price(j.latest.usdL, 'USD', 'L'),
      code: T('ov.usGulf', 'US Gulf') + ' · ' + monthLabel(j.latest.m),
      change: j.change1m,
      suffix: ' ' + T('ov.m1', '1m'),
      points: j.months.map(function (m) { return [m.m, m.usdL]; }),
    });
  }

  /* ---- biggest moves: Origin's "sectors at a glance" ---------------------
     One list, biggest rise at the top, biggest fall at the bottom; two bar
     tracks meet in the middle, rises fill right, falls fill left. */
  function renderMovers(mv) {
    var el = $('movers');
    if (!el) return;
    if (!mv || (!mv.up.length && !mv.down.length)) return fail('movers', T('ov.noMoves', 'No moves this week.'));
    var rows = mv.up.concat(mv.down.slice().reverse());
    /* Square-root lengths: one +28% outlier would shrink every 1–2% move to a
       dot. Still one scale for both sides, and still longer means bigger. */
    var max = Math.sqrt(Math.max.apply(null, rows.map(function (m) { return Math.abs(m.pct); }))) || 1;
    el.innerHTML =
      '<div class="ov-mv">' +
      rows.map(function (m) {
        var w = Math.max(4, Math.round((Math.sqrt(Math.abs(m.pct)) / max) * 100));
        var slug = (index[m.iso2] || {}).s;
        var href = slug ? '/petrol?country=' + slug + '&fuel=regular' : '/petrol';
        return (
          '<a class="ov-mv-row" href="' + esc(href) + '">' +
          '<span class="ov-mv-name">' + flag(m.iso2) + '<span>' + esc(cname(m.iso2, m.name)) + '</span></span>' +
          '<span class="ov-mv-bars" aria-hidden="true">' +
          '<span class="ov-mv-track ov-mv-track--neg">' + (m.pct < 0 ? '<i style="width:' + w + '%"></i>' : '') + '</span>' +
          '<span class="ov-mv-track ov-mv-track--pos">' + (m.pct > 0 ? '<i style="width:' + w + '%"></i>' : '') + '</span>' +
          '</span>' + delta(m.pct).replace(/ [↗↘]/, '') + '</a>'
        );
      }).join('') +
      '</div>' +
      '<p class="ov-note">' + esc(T('ov.movesNote', 'Petrol 95, change over 7 days · {n} markets moved', { n: mv.markets })) + '</p>';
  }

  /* ---- near you: your market and its neighbours, per grade, in US$ ------- */
  var GRADES = [
    { grade: 'RON95', label: 'Regular', key: 'fuel.regular' },
    { grade: 'RON97', label: 'Premium', key: 'fuel.premium' },
    { grade: 'diesel', label: 'Diesel', key: 'fuel.diesel' },
  ];
  function renderNear(own, others, fx) {
    var el = $('near');
    if (!el) return;
    /* One currency and unit for the whole table so it compares: the Settings
       pick, or under 'local' the reader's own market's currency. */
    var to = targetCcy('USD', own && own.currency);
    if (!(FX[to] > 0)) to = 'USD';
    var mult = gallons() ? GALLON_L : 1;
    var usdOf = function (m, g) {
      var p = m && m.prices[g];
      var rate = m && fx[m.currency];
      return p != null && rate ? (p * rate * mult) / FX[to] : null;
    };
    var head = $('near-unit');
    if (head) head.textContent = gallons() ? T('ov.perGallon', '{ccy} per gallon', { ccy: ccyLabel(to) }) : T('ov.perLitre', '{ccy} per litre', { ccy: ccyLabel(to) });
    var near = others.slice().sort(function (a, b) {
      var x = usdOf(a, 'RON95');
      var y = usdOf(b, 'RON95');
      return (x == null ? 1e9 : x) - (y == null ? 1e9 : y);
    });
    var rows = (own ? [own] : []).concat(near).slice(0, 5);
    if (!rows.length) return fail('near', T('ov.noNear', 'No neighbouring prices yet.'));
    var best = GRADES.map(function (g) {
      var v = rows.map(function (m) { return usdOf(m, g.grade); }).filter(function (x) { return x != null; });
      return v.length > 1 ? Math.min.apply(null, v) : null;
    });
    el.innerHTML =
      '<table class="ov-near"><thead><tr><th scope="col">' + esc(T('table.market', 'Market')) + '</th>' +
      GRADES.map(function (g) { return '<th scope="col">' + esc(T(g.key, g.label)) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      rows.map(function (m, i) {
        var slug = (index[m.iso2] || {}).s;
        return (
          '<tr' + (i === 0 && own ? ' class="ov-near-you"' : '') + '><th scope="row">' +
          '<a href="' + esc(slug ? '/petrol?country=' + slug : '/petrol') + '">' + flag(m.iso2) + '<span>' + esc(cname(m.iso2, m.name)) + '</span></a></th>' +
          GRADES.map(function (g, gi) {
            var v = usdOf(m, g.grade);
            if (v == null) return '<td class="ov-near-none">—</td>';
            var cheapest = best[gi] != null && v === best[gi];
            return '<td>' + (cheapest ? '<span class="ov-best" title="' + esc(T('ov.cheapestHere', 'Cheapest here')) + '"></span>' : '') + num(v, 2) + '</td>';
          }).join('') +
          '</tr>'
        );
      }).join('') +
      '</tbody></table>';
  }

  /* ---- household bills: Origin's watchlist rows --------------------------- */
  var BILL = {
    electricity: { label: 'Electricity', key: 'nav.electricity', unit: 'kWh', path: '/electricity' },
    gas: { label: 'Natural gas', key: 'nav.gas', unit: 'kWh', path: '/natural-gas' },
    water: { label: 'Water', key: 'nav.water', unit: 'm³', path: '/water' },
  };
  function renderBill(key, u, iso2) {
    var el = $(key);
    if (!el) return;
    var b = BILL[key];
    var mine = u && iso2 && u.markets[iso2];
    if (mine && mine.id) el.setAttribute('href', b.path + '?market=' + encodeURIComponent(mine.id));
    el.innerHTML =
      '<span class="ov-watch-label"><span>' + esc(T(b.key, b.label)) + '</span><span class="ov-watch-sub">' +
      (mine
        ? (mine.rank ? T('ov.rankOf', '{ord} cheapest of {n}', { ord: lang() === 'en' ? ordinal(mine.rank) : mine.rank, rank: mine.rank, n: u.n }) : T('ov.perUnit', 'Per {unit}', { unit: b.unit }))
        : u && u.n ? T('ov.notTracked', 'Not tracked here yet · {n} markets', { n: u.n }) : T('ov.unavailable', 'Unavailable right now.')) +
      '</span></span>' +
      (mine
        ? '<span class="ov-watch-val">' + price(mine.v, mine.c, b.unit) + '</span>' + pill(mine.yoy, ' ' + T('ov.y1', '1y')).replace(/ [↗↘]/, '')
        : '');
  }

  function renderAi(a) {
    var el = $('ai');
    if (!el) return;
    if (!a || !a.advanced.length) return fail('ai', T('ov.noTokens', 'No token prices yet.'));
    el.innerHTML =
      '<ul class="ov-ai">' +
      a.advanced.map(function (m) {
        return (
          '<li><span class="ov-watch-label"><span>' + esc(m.model) + '</span><span class="ov-watch-sub">' + esc(m.provider) + '</span></span>' +
          '<span class="ov-watch-val">' + price(m.perM, 'USD', '1M', 2) + '</span></li>'
        );
      }).join('') +
      '</ul><p class="ov-note">' + esc(T('ov.aiNote', 'Flagship models, per million tokens, 3 in : 1 out · {n} tracked', { n: a.models })) + '</p>';
  }

  var index = {};

  /* ---- watchlist: Origin's, for every price we publish --------------------
     The reader's own list, kept in this browser (`ppx:watchlist`, newest last,
     at most 12). An item is any result the sidebar's search (⌘K) returns — a
     pump grade, a state or fuel company, an electricity, gas or water tariff —
     saved by its id (energy|ISO|grade|place, app-rail.js ppxSearch) and
     resolved back to today's price on every visit. The add box shows exactly
     the ⌘K results. A first visit starts the list with the reader's regular
     petrol; their own bills and neighbours sit under it with a star to add.
     Separate from the dashboard's pins (`ppx:pinned`). */
  var WATCH_KEY = 'ppx:watchlist';
  var WATCH_MAX = 12;
  var STAR = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.9L12 3.5Z"/></svg>';
  var markets = {};
  function marketData(iso2) {
    if (!markets[iso2]) {
      markets[iso2] = getJSON('/api/overview?country=' + encodeURIComponent(iso2)).catch(function () { return null; });
    }
    return markets[iso2];
  }
  function search() {
    return window.ppxSearch || null;
  }
  var ID_RE = /^(fuel|electricity|water|gas)\|[A-Z]{2}\|/;
  function watchGet() {
    try {
      var raw = localStorage.getItem(WATCH_KEY);
      if (raw == null) return null;
      var a = JSON.parse(raw);
      if (!Array.isArray(a)) return [];
      /* The first watchlist (2026-09-27) held bare ISO codes: petrol 95. */
      return a
        .map(function (x) { return typeof x === 'string' && /^[A-Z]{2}$/.test(x) ? 'fuel|' + x + '|RON95|' : x; })
        .filter(function (x) { return typeof x === 'string' && ID_RE.test(x); })
        .slice(0, WATCH_MAX);
    } catch (_) {
      return [];
    }
  }
  function watchSet(list) {
    try { localStorage.setItem(WATCH_KEY, JSON.stringify(list.slice(0, WATCH_MAX))); } catch (_) {}
  }
  function watchToggle(id) {
    var list = watchGet() || [];
    var at = list.indexOf(id);
    if (at === -1) {
      if (list.length >= WATCH_MAX) return;
      list.push(id);
    } else list.splice(at, 1);
    watchSet(list);
    try {
      if (window.posthog && window.posthog.capture) window.posthog.capture(at === -1 ? 'home_watch_added' : 'home_watch_removed', { item: id });
    } catch (_) {}
    renderWatch();
  }

  /* Suggestions: the reader's own market first (each energy we price there),
     then their neighbours' regular petrol. */
  var suggestIds = [];
  function buildSuggestions(iso2, near) {
    var sx = search();
    if (!sx) return Promise.resolve();
    return sx.marketRows(iso2).then(function (rows) {
      var seen = {};
      var own = [];
      rows.forEach(function (r) {
        if (r.kind !== 'result' || !r.id || seen[r.energy]) return;
        seen[r.energy] = 1;
        own.push(r.id);
      });
      suggestIds = own.concat(near.map(function (n) { return 'fuel|' + n + '|RON95|'; }));
    });
  }

  function watchRowHtml(id, watched) {
    var btn =
      '<button type="button" class="ov-wl-star' + (watched ? ' is-on' : '') + '" data-watch="' + esc(id) + '" aria-pressed="' + watched + '">' + STAR + '</button>';
    return (
      '<li class="ov-wl-row' + (watched ? '' : ' ov-wl-row--suggest') + '" data-id="' + esc(id) + '" hidden>' +
      '<a class="ov-wl-link" href="/petrol">' + flag(id.split('|')[1]) +
      '<span class="ov-watch-label"><span data-wl-name></span><span class="ov-watch-sub" data-wl-sub></span></span>' +
      (watched ? '<span class="ov-watch-val" data-wl-val></span><span data-wl-pill></span>' : '') +
      '</a>' + btn + '</li>'
    );
  }

  /* One saved id → today's row, painted in the reader's currency and unit. */
  function fillWatchRow(li) {
    var sx = search();
    var id = li.getAttribute('data-id');
    if (!sx) return;
    sx.resolve(id).then(function (r) {
      var watched = !li.classList.contains('ov-wl-row--suggest');
      if (!r && /^fuel\|[A-Z]{2}\|RON95\|$/.test(id)) {
        /* A market with no petrol 95 (Brunei quotes premium and diesel):
           take its first pump grade instead, and remember that one. */
        return sx.marketRows(id.split('|')[1]).then(function (rows) {
          var alt = rows.filter(function (x) { return x.kind === 'result' && x.energy === 'fuel' && x.id; })[0];
          if (!alt) return paint(null);
          var list = watchGet() || [];
          var at = list.indexOf(id);
          if (watched && at !== -1 && list.indexOf(alt.id) === -1) {
            list[at] = alt.id;
            watchSet(list);
          }
          li.setAttribute('data-id', alt.id);
          li.querySelector('[data-watch]').setAttribute('data-watch', alt.id);
          paint(alt);
        });
      }
      paint(r);
    });
    function paint(r) {
      var watched = !li.classList.contains('ov-wl-row--suggest');
      if (!r) {
        /* A market or tariff we no longer publish: say so rather than vanish. */
        if (!watched) return;
        li.hidden = false;
        li.querySelector('[data-wl-name]').textContent = cname(id.split('|')[1], id.split('|')[1]);
        li.querySelector('[data-wl-sub]').textContent = T('ov.noPriceYet', 'No price yet');
        return;
      }
      var name = r.market.label;
      var sub = r.label + (r.where ? ' · ' + r.where : '');
      li.hidden = false;
      li.querySelector('.ov-wl-link').setAttribute('href', r.href);
      li.querySelector('[data-wl-name]').textContent = name;
      li.querySelector('[data-wl-sub]').textContent = sub;
      var star = li.querySelector('[data-watch]');
      star.setAttribute('aria-label', watched
        ? T('ov.removeFrom', 'Remove {name} from watchlist', { name: name + ' · ' + sub })
        : T('ov.addTo', 'Add {name} to watchlist', { name: name + ' · ' + sub }));
      if (!watched) return;
      li.querySelector('[data-wl-val]').innerHTML = price(r.v, r.c, r.unit);
      /* Origin's pills carry the change alone; the period is in the title. */
      var span = r.span === '1y' ? T('ov.y1', '1y') : T('ov.m1', '1m');
      var pl = li.querySelector('[data-wl-pill]');
      if (pl) pl.outerHTML = pill(r.d, '').replace(/ [↗↘]/, '').replace('<span class="ov-delta', '<span title="' + esc(span) + '" class="ov-delta');
    }
  }

  function renderWatch() {
    var el = $('watch');
    if (!el) return;
    var list = watchGet() || [];
    var room = Math.max(0, 4 - list.length);
    var sugg = suggestIds.filter(function (x) { return list.indexOf(x) === -1; }).slice(0, Math.min(3, Math.max(1, room)));
    if (list.length >= 6) sugg = [];
    el.innerHTML =
      '<ul class="ov-wl">' +
      list.map(function (x) { return watchRowHtml(x, true); }).join('') +
      sugg.map(function (x) { return watchRowHtml(x, false); }).join('') +
      '</ul>' +
      (list.length < WATCH_MAX
        ? '<div class="ov-wl-add"><input type="search" class="ov-wl-input" placeholder="' + esc(T('ov.addMarket', 'Add a market…')) + '" aria-label="' + esc(T('ov.addMarketAria', 'Add a market to your watchlist')) + '" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="ov-wl-results" aria-autocomplete="list" />' +
          '<ul class="ov-wl-results ppx-cmdk-list" id="ov-wl-results" role="listbox" hidden></ul></div>'
        : '<p class="ov-note ov-wl-full">' + esc(T('ov.watchFull', 'Your watchlist is full · {n} markets', { n: WATCH_MAX })) + '</p>');
    Array.prototype.forEach.call(el.querySelectorAll('.ov-wl-row'), fillWatchRow);
  }

  /* ---- add: the ⌘K results, in a dropdown under the box ------------------- */
  var watchHits = [];
  var watchActive = -1;
  function pickable(i) {
    return watchHits[i] && watchHits[i].kind === 'result' && !watchHits[i].wait;
  }
  function stepTo(from, dir) {
    for (var i = from; i >= 0 && i < watchHits.length; i += dir) if (pickable(i)) return i;
    return watchActive;
  }
  function paintResults(input, keep) {
    var box = document.getElementById('ov-wl-results');
    var sx = search();
    if (!box || !sx) return;
    var q = input.value.trim();
    var list = watchGet() || [];
    watchHits = sx.query(q).filter(function (r) { return !r.id || list.indexOf(r.id) === -1; });
    if (!keep || !pickable(watchActive)) watchActive = stepTo(0, 1);
    box.innerHTML = watchHits.length
      ? watchHits.map(function (r, i) { return sx.rowHtml(r, i, 'ov-wl-opt-', watchActive); }).join('')
      : q ? '<li class="ppx-cmdk-empty">' + esc(T('ov.noMarketCalled', 'No market called “{q}”', { q: q })) + '</li>' : '';
    box.hidden = !box.innerHTML;
    input.setAttribute('aria-expanded', String(!box.hidden));
    if (watchActive >= 0 && watchHits.length) input.setAttribute('aria-activedescendant', 'ov-wl-opt-' + watchActive);
    else input.removeAttribute('aria-activedescendant');
    var sel = box.querySelector('[aria-selected="true"]');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
  }
  function addHit(i) {
    if (!pickable(i)) return;
    watchToggle(watchHits[i].id);
    var input = document.querySelector('.ov-wl-input');
    if (input) input.focus();
  }
  document.addEventListener('click', function (e) {
    var star = e.target.closest && e.target.closest('[data-watch]');
    if (star) {
      e.preventDefault();
      watchToggle(star.getAttribute('data-watch'));
      return;
    }
    var opt = e.target.closest && e.target.closest('#ov-wl-results .ppx-cmdk-item');
    if (opt) {
      addHit(+opt.getAttribute('data-i'));
      return;
    }
    var box = document.getElementById('ov-wl-results');
    if (box && !box.hidden && !(e.target.closest && e.target.closest('.ov-wl-add'))) box.hidden = true;
  });
  document.addEventListener('mousemove', function (e) {
    var li = e.target.closest && e.target.closest('#ov-wl-results .ppx-cmdk-item');
    if (!li || +li.getAttribute('data-i') === watchActive) return;
    watchActive = +li.getAttribute('data-i');
    var input = document.querySelector('.ov-wl-input');
    if (input) paintResults(input, true);
  });
  document.addEventListener('input', function (e) {
    if (!e.target.classList || !e.target.classList.contains('ov-wl-input')) return;
    var input = e.target;
    var sx = search();
    if (sx) sx.load().then(function () { paintResults(input); });
  });
  document.addEventListener('keydown', function (e) {
    var input = e.target;
    if (!input.classList || !input.classList.contains('ov-wl-input')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!watchHits.length) return;
      e.preventDefault();
      watchActive = e.key === 'ArrowDown' ? stepTo(Math.min(watchHits.length - 1, watchActive + 1), 1) : stepTo(Math.max(0, watchActive - 1), -1);
      paintResults(input, true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      addHit(watchActive);
    } else if (e.key === 'Escape') {
      input.value = '';
      paintResults(input);
    }
  });
  /* Prices arrive a market at a time; repaint rows already on screen. */
  function hookSearch() {
    var sx = search();
    if (!sx) return;
    sx.onChange(function () {
      var input = document.querySelector('.ov-wl-input');
      var box = document.getElementById('ov-wl-results');
      if (input && box && !box.hidden) paintResults(input, true);
    });
  }
  /* Another tab changed the list. */
  window.addEventListener('storage', function (e) {
    if (e.key === WATCH_KEY) renderWatch();
  });

  /* ---- load ---------------------------------------------------------------- */

  /* The title is today's date, as Origin's is; the reader's market sits right. */
  function intro(m) {
    var d = $('date');
    if (d) d.textContent = new Date().toLocaleDateString(lang() === 'en' ? 'en-GB' : intlLoc(), { weekday: 'long', day: 'numeric', month: 'long' });
    var el = $('where');
    if (el) el.innerHTML = m ? esc(T('ov.pricesFor', 'Prices for')) + ' ' + flag(m.iso2) + '<span>' + esc(cname(m.iso2, m.name)) + '</span>' : '&nbsp;';
  }
  ready.then(function () { intro(null); });

  var geo = getJSON('/api/v1/geo')
    .then(function (g) { return (g && g.country_code) || FALLBACK_COUNTRY; })
    .catch(function () { return FALLBACK_COUNTRY; });

  var slow = getJSON('/assets/overview-data.json')
    .then(function (s) {
      if (s && s.fx) FX = s.fx;
      return s;
    })
    .catch(function () { return null; });

  /* Market slugs for links: the same static index ⌘K search reads. */
  var idx = getJSON('/assets/search-index.json')
    .then(function (list) { (list || []).forEach(function (m) { index[m.i] = m; }); })
    .catch(function () {});

  geo.then(function (iso2) {
    readerIso = iso2;
    var own = getJSON('/api/overview?country=' + encodeURIComponent(iso2));
    markets[iso2] = own.catch(function () { return null; });
    Promise.all([own, idx, slow, ready])
      .then(function (r) {
        var d = r[0];
        renderFuel(d.market);
        renderBrent(d.brent);
        intro(d.market);
      })
      .catch(function () {
        ready.then(function () {
          ['fuel', 'diesel', 'brent'].forEach(function (k) { fail(k, T('ov.unavailable', 'Unavailable right now.')); });
        });
      });
    Promise.all([slow, ready]).then(function (r) {
      var s = r[0];
      if (!s) {
        ['electricity', 'gas', 'water', 'jet', 'ai', 'near', 'watch'].forEach(function (k) { fail(k, T('ov.unavailable', 'Unavailable right now.')); });
        return;
      }
      /* First visit: the list starts with the reader's regular petrol. */
      if (watchGet() == null) watchSet(['fuel|' + iso2 + '|RON95|']);
      hookSearch();
      renderWatch();
      buildSuggestions(iso2, (s.near && s.near[iso2]) || []).then(renderWatch);
      renderBill('electricity', s.electricity, iso2);
      renderBill('gas', s.gas, iso2);
      renderBill('water', s.water, iso2);
      renderJet(s.jet);
      renderAi(s.ai);
      /* Neighbours: each its own cached read, one market per request. */
      var near = (s.near && s.near[iso2]) || [];
      Promise.all([own.catch(function () { return null; }), idx].concat(near.map(function (n) {
        return marketData(n);
      }))).then(function (all) {
        var mine = all[0] && all[0].market;
        var others = all.slice(2).map(function (d) { return d && d.market; }).filter(Boolean);
        renderNear(mine, others, s.fx || { USD: 1 });
      });
    });
  });

  /* Settings changed in another tab: every price here depends on it. */
  window.addEventListener('storage', function (e) {
    if (e.key === 'ppx:currency' || e.key === 'ppx:unit' || e.key === 'app_highlight_usd') location.reload();
  });

  Promise.all([getJSON('/api/overview?part=movers'), idx, ready])
    .then(function (r) { renderMovers(r[0].movers); })
    .catch(function () {
      ready.then(function () { fail('movers', T('ov.unavailable', 'Unavailable right now.')); });
    });
})();
