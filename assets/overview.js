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
    return (m[3] ? +m[3] + ' ' : '') + MONTHS[+m[2] - 1];
  }
  function monthLabel(ym) {
    var m = /^(\d{4})-(\d{2})/.exec(String(ym || ''));
    return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : ym;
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
    if (!c) return fail(key, 'Unavailable right now.');
    el.innerHTML =
      spark(c.points || []) +
      '<div class="ov-cell-row"><span class="ov-cell-name">' + esc(c.name) + '</span>' + delta(c.change, c.suffix) + '</div>' +
      '<div class="ov-cell-val">' + c.value + '</div>' +
      '<div class="ov-cell-code">' + esc(c.code) + '</div>';
  }

  function renderFuel(m) {
    if (!m) {
      fail('fuel', 'No pump prices for your market yet.');
      fail('diesel', 'No diesel price for your market yet.');
      return;
    }
    [
      { key: 'fuel', grade: 'RON95', name: 'Petrol 95', line: m.line, fuel: 'regular' },
      { key: 'diesel', grade: 'diesel', name: 'Diesel', line: m.dieselLine, fuel: 'diesel' },
    ].forEach(function (g) {
      if (m.prices[g.grade] == null) return fail(g.key, 'No ' + g.name.toLowerCase() + ' price for ' + m.name + '.');
      renderCell(g.key, {
        name: g.name,
        value: price(m.prices[g.grade], m.currency, 'L'),
        code: m.name + ' · ' + shortDate(m.updated_at),
        change: m.change30[g.grade],
        suffix: ' 30d',
        points: g.line || [],
      });
      var a = $(g.key);
      var slug = (index[m.iso2] || {}).s;
      if (a && slug) a.setAttribute('href', '/petrol?country=' + slug + '&fuel=' + g.fuel);
    });
  }

  function renderBrent(b) {
    if (!b) return fail('brent', 'Brent is unavailable right now.');
    renderCell('brent', {
      name: 'Brent',
      value: price(b.latest, 'USD', 'bbl', 2),
      code: 'Crude oil · ' + shortDate(b.date),
      change: b.change30,
      suffix: ' 30d',
      points: b.line || [],
    });
  }

  function renderJet(j) {
    if (!j) return fail('jet', 'No benchmark yet.');
    renderCell('jet', {
      name: 'Jet fuel',
      value: price(j.latest.usdL, 'USD', 'L'),
      code: 'US Gulf · ' + monthLabel(j.latest.m),
      change: j.change1m,
      suffix: ' 1m',
      points: j.months.map(function (m) { return [m.m, m.usdL]; }),
    });
  }

  /* ---- biggest moves: Origin's "sectors at a glance" ---------------------
     One list, biggest rise at the top, biggest fall at the bottom; two bar
     tracks meet in the middle, rises fill right, falls fill left. */
  function renderMovers(mv) {
    var el = $('movers');
    if (!el) return;
    if (!mv || (!mv.up.length && !mv.down.length)) return fail('movers', 'No moves this week.');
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
          '<span class="ov-mv-name">' + flag(m.iso2) + '<span>' + esc(m.name) + '</span></span>' +
          '<span class="ov-mv-bars" aria-hidden="true">' +
          '<span class="ov-mv-track ov-mv-track--neg">' + (m.pct < 0 ? '<i style="width:' + w + '%"></i>' : '') + '</span>' +
          '<span class="ov-mv-track ov-mv-track--pos">' + (m.pct > 0 ? '<i style="width:' + w + '%"></i>' : '') + '</span>' +
          '</span>' + delta(m.pct).replace(/ [↗↘]/, '') + '</a>'
        );
      }).join('') +
      '</div>' +
      '<p class="ov-note">Petrol 95, change over 7 days · ' + mv.markets + ' markets moved</p>';
  }

  /* ---- near you: your market and its neighbours, per grade, in US$ ------- */
  var GRADES = [
    { grade: 'RON95', label: 'Regular' },
    { grade: 'RON97', label: 'Premium' },
    { grade: 'diesel', label: 'Diesel' },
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
    if (head) head.textContent = ccyLabel(to) + ' per ' + (gallons() ? 'gallon' : 'litre');
    var near = others.slice().sort(function (a, b) {
      var x = usdOf(a, 'RON95');
      var y = usdOf(b, 'RON95');
      return (x == null ? 1e9 : x) - (y == null ? 1e9 : y);
    });
    var rows = (own ? [own] : []).concat(near).slice(0, 5);
    if (!rows.length) return fail('near', 'No neighbouring prices yet.');
    var best = GRADES.map(function (g) {
      var v = rows.map(function (m) { return usdOf(m, g.grade); }).filter(function (x) { return x != null; });
      return v.length > 1 ? Math.min.apply(null, v) : null;
    });
    el.innerHTML =
      '<table class="ov-near"><thead><tr><th scope="col">Market</th>' +
      GRADES.map(function (g) { return '<th scope="col">' + g.label + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      rows.map(function (m, i) {
        var slug = (index[m.iso2] || {}).s;
        return (
          '<tr' + (i === 0 && own ? ' class="ov-near-you"' : '') + '><th scope="row">' +
          '<a href="' + esc(slug ? '/petrol?country=' + slug : '/petrol') + '">' + flag(m.iso2) + '<span>' + esc(m.name) + '</span></a></th>' +
          GRADES.map(function (g, gi) {
            var v = usdOf(m, g.grade);
            if (v == null) return '<td class="ov-near-none">—</td>';
            var cheapest = best[gi] != null && v === best[gi];
            return '<td>' + (cheapest ? '<span class="ov-best" title="Cheapest here"></span>' : '') + num(v, 2) + '</td>';
          }).join('') +
          '</tr>'
        );
      }).join('') +
      '</tbody></table>';
  }

  /* ---- household bills: Origin's watchlist rows --------------------------- */
  var BILL = {
    electricity: { label: 'Electricity', unit: 'kWh', path: '/electricity' },
    gas: { label: 'Natural gas', unit: 'kWh', path: '/natural-gas' },
    water: { label: 'Water', unit: 'm³', path: '/water' },
  };
  function renderBill(key, u, iso2) {
    var el = $(key);
    if (!el) return;
    var b = BILL[key];
    var mine = u && iso2 && u.markets[iso2];
    if (mine && mine.id) el.setAttribute('href', b.path + '?market=' + encodeURIComponent(mine.id));
    el.innerHTML =
      '<span class="ov-watch-label"><span>' + b.label + '</span><span class="ov-watch-sub">' +
      (mine
        ? (mine.rank ? ordinal(mine.rank) + ' cheapest of ' + u.n : 'Per ' + b.unit)
        : u && u.n ? 'Not tracked here yet · ' + u.n + ' markets' : 'Unavailable right now') +
      '</span></span>' +
      (mine
        ? '<span class="ov-watch-val">' + price(mine.v, mine.c, b.unit) + '</span>' + pill(mine.yoy, ' 1y').replace(/ [↗↘]/, '')
        : '');
  }

  function renderAi(a) {
    var el = $('ai');
    if (!el) return;
    if (!a || !a.advanced.length) return fail('ai', 'No token prices yet.');
    el.innerHTML =
      '<ul class="ov-ai">' +
      a.advanced.map(function (m) {
        return (
          '<li><span class="ov-watch-label"><span>' + esc(m.model) + '</span><span class="ov-watch-sub">' + esc(m.provider) + '</span></span>' +
          '<span class="ov-watch-val">' + price(m.perM, 'USD', '1M', 2) + '</span></li>'
        );
      }).join('') +
      '</ul><p class="ov-note">Flagship models, per million tokens, 3 in : 1 out · ' + a.models + ' tracked</p>';
  }

  var index = {};

  /* ---- load ---------------------------------------------------------------- */

  /* The title is today's date, as Origin's is; the reader's market sits right. */
  function intro(m) {
    var d = $('date');
    if (d) d.textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    var el = $('where');
    if (el) el.innerHTML = m ? 'Prices for ' + flag(m.iso2) + '<span>' + esc(m.name) + '</span>' : '&nbsp;';
  }
  intro(null);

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
    Promise.all([own, idx, slow])
      .then(function (r) {
        var d = r[0];
        renderFuel(d.market);
        renderBrent(d.brent);
        intro(d.market);
      })
      .catch(function () {
        fail('fuel', 'Pump prices are unavailable right now.');
        fail('diesel', 'Pump prices are unavailable right now.');
        fail('brent', 'Brent is unavailable right now.');
      });
    slow.then(function (s) {
      if (!s) {
        ['electricity', 'gas', 'water', 'jet', 'ai', 'near'].forEach(function (k) { fail(k, 'Unavailable right now.'); });
        return;
      }
      renderBill('electricity', s.electricity, iso2);
      renderBill('gas', s.gas, iso2);
      renderBill('water', s.water, iso2);
      renderJet(s.jet);
      renderAi(s.ai);
      /* Neighbours: each its own cached read, one market per request. */
      var near = (s.near && s.near[iso2]) || [];
      Promise.all([own.catch(function () { return null; }), idx].concat(near.map(function (n) {
        return getJSON('/api/overview?country=' + n).catch(function () { return null; });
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

  Promise.all([getJSON('/api/overview?part=movers'), idx])
    .then(function (r) { renderMovers(r[0].movers); })
    .catch(function () { fail('movers', 'Unavailable right now.'); });
})();
