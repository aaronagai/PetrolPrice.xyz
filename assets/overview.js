/**
 * `/home` — fills the bento tiles rendered by scripts/lib/overview-page.mjs.
 *
 *   /api/v1/geo                  → the reader's market (falls back to the US)
 *   /api/overview?country=XX     → their pump prices, 30-day change, Brent
 *   /api/overview?part=movers    → the week's biggest RON95 moves
 *   /assets/overview-data.json   → electricity, water, gas, jet fuel, tokens
 *
 * Prices stay in each market's own currency with its ISO code (DESIGN.md);
 * price deltas are read from the driver's side: up = red, down = green.
 * Every tile renders on its own, so one failed source is one quiet tile, not a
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
  function money(ccy, v, dp) {
    return '<span class="ov-ccy">' + esc(ccy) + '</span>' + num(v, dp);
  }
  function usd(v) {
    return isFinite(v) ? 'US$' + num(v) : '';
  }
  function delta(p, suffix) {
    if (p == null || !isFinite(p)) return '<span class="ov-delta ov-delta--flat">—</span>';
    var r = Math.round(p * 10) / 10;
    var cls = r > 0 ? 'ov-delta--up' : r < 0 ? 'ov-delta--down' : 'ov-delta--flat';
    var arrow = r > 0 ? '▲' : r < 0 ? '▼' : '';
    return '<span class="ov-delta ' + cls + '">' + arrow + ' ' + Math.abs(r).toFixed(1) + '%' + (suffix || '') + '</span>';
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

  /* A line and a soft area under it; scaled to its own range. */
  function spark(points, cls) {
    var vals = points.map(function (p) { return p[1]; }).filter(isFinite);
    if (vals.length < 2) return '';
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    var span = max - min || 1;
    var W = 100;
    var H = 32;
    var step = W / (vals.length - 1);
    var pts = vals.map(function (v, i) {
      return [i * step, H - 2 - ((v - min) / span) * (H - 4)];
    });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2); }).join(' ');
    var area = line + ' L' + W + ' ' + H + ' L0 ' + H + ' Z';
    return (
      '<svg class="ov-spark ' + (cls || '') + '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="ov-spark-area" d="' + area + '"/>' +
      '<path class="ov-spark-line" d="' + line + '" vector-effect="non-scaling-stroke"/></svg>'
    );
  }

  function fail(key, msg) {
    var el = $(key);
    if (el) el.innerHTML = '<p class="ov-empty">' + esc(msg) + '</p>';
  }

  /* ---- tiles --------------------------------------------------------------- */

  var GRADE_LABEL = { RON95: 'Petrol 95', RON97: 'Petrol 97+', diesel: 'Diesel' };

  function renderFuel(m) {
    var el = $('fuel');
    if (!el) return;
    if (!m) return fail('fuel', 'No pump prices for your market yet.');
    var rows = ['RON95', 'RON97', 'diesel']
      .filter(function (g) { return m.prices[g] != null; })
      .map(function (g) {
        return (
          '<div class="ov-row"><span class="ov-row-label">' + GRADE_LABEL[g] + '</span>' +
          '<span class="ov-row-val">' + money(m.currency, m.prices[g]) + '<span class="ov-unit">/L</span></span>' +
          delta(m.change30[g]) + '</div>'
        );
      })
      .join('');
    el.innerHTML =
      '<div class="ov-market">' + flag(m.iso2) + '<span>' + esc(m.name) + '</span></div>' +
      '<div class="ov-rows">' + rows + '</div>' +
      (m.line && m.line.length > 1
        ? '<div class="ov-chart">' + spark(m.line, 'ov-spark--tall') +
          '<div class="ov-axis"><span>' + esc(shortDate(m.line[0][0])) + '</span><span>Petrol 95</span><span>' +
          esc(shortDate(m.line[m.line.length - 1][0])) + '</span></div></div>'
        : '') +
      '<p class="ov-foot">Updated ' + esc(shortDate(m.updated_at)) + ' · change over 30 days</p>';
  }

  function renderBrent(b) {
    var el = $('brent');
    if (!el) return;
    if (!b) return fail('brent', 'Brent is unavailable right now.');
    el.innerHTML =
      '<div class="ov-big">' + money('USD', b.latest, 2) + '<span class="ov-unit">/bbl</span></div>' +
      '<div class="ov-meta">' + delta(b.change30, ' 30d') + '</div>' +
      spark(b.line) +
      '<p class="ov-foot">Europe Brent spot · ' + esc(shortDate(b.date)) + '</p>';
  }

  function renderUtility(key, u, unit, iso2) {
    var el = $(key);
    if (!el) return;
    if (!u || !u.n) return fail(key, 'No figures yet.');
    var mine = iso2 && u.markets[iso2];
    if (mine) {
      el.innerHTML =
        '<div class="ov-market">' + flag(iso2) + '<span>' + esc(mine.name) + '</span></div>' +
        '<div class="ov-big">' + money(mine.c, mine.v) + '<span class="ov-unit">/' + unit + '</span></div>' +
        '<div class="ov-meta">' +
        (mine.rank ? '<strong>' + ordinal(mine.rank) + '</strong> cheapest of ' + u.n : esc(usd(mine.usd))) +
        '</div>' +
        '<p class="ov-foot">Household' + (mine.since ? ' · since ' + esc(shortDate(mine.since)) : '') + '</p>';
      return;
    }
    var row = function (lbl, r) {
      return r
        ? '<div class="ov-pair"><span class="ov-pair-label">' + lbl + '</span>' +
            '<span class="ov-pair-line">' + flag(r.iso2) + '<span class="ov-pair-name">' + esc(r.name) + '</span>' +
            '<span class="ov-row-usd">' + esc(usd(r.usd)) + '</span></span></div>'
        : '';
    };
    el.innerHTML =
      '<div class="ov-rows">' + row('Cheapest', u.cheapest) + row('Dearest', u.dearest) + '</div>' +
      '<p class="ov-foot">Household, per ' + unit + ', ' + u.n + ' markets · none for yours yet</p>';
  }

  function renderMovers(mv) {
    var el = $('movers');
    if (!el) return;
    if (!mv || (!mv.up.length && !mv.down.length)) return fail('movers', 'No moves this week.');
    var list = function (arr) {
      return arr
        .map(function (m) {
          return '<li>' + flag(m.iso2) + '<span class="ov-mv-name">' + esc(m.name) + '</span>' + delta(m.pct) + '</li>';
        })
        .join('');
    };
    el.innerHTML =
      '<div class="ov-movers-cols">' +
      '<div><p class="ov-col-head">Rising</p><ul class="ov-list">' + list(mv.up) + '</ul></div>' +
      '<div><p class="ov-col-head">Falling</p><ul class="ov-list">' + list(mv.down) + '</ul></div>' +
      '</div>' +
      '<p class="ov-foot">Petrol 95, change over 7 days, across ' + mv.markets + ' markets that moved</p>';
  }

  function renderJet(j) {
    var el = $('jet');
    if (!el) return;
    if (!j) return fail('jet', 'No benchmark yet.');
    var max = Math.max.apply(null, j.months.map(function (m) { return m.usdL; }));
    var bars = j.months
      .map(function (m) {
        var h = max > 0 ? Math.max(6, Math.round((m.usdL / max) * 100)) : 0;
        return '<span class="ov-bar" style="height:' + h + '%" title="' + esc(monthLabel(m.m) + ': US$' + num(m.usdL) + '/L') + '"></span>';
      })
      .join('');
    el.innerHTML =
      '<div class="ov-big">' + money('USD', j.latest.usdL) + '<span class="ov-unit">/L</span></div>' +
      '<div class="ov-meta">' + delta(j.change1m, ' 1m') + '</div>' +
      '<div class="ov-bars" aria-hidden="true">' + bars + '</div>' +
      '<p class="ov-foot">US Gulf Coast benchmark · ' + esc(monthLabel(j.latest.m)) + '</p>';
  }

  function renderAi(a) {
    var el = $('ai');
    if (!el) return;
    if (!a || !a.advanced.length) return fail('ai', 'No token prices yet.');
    var list = function (arr) {
      return arr
        .map(function (m) {
          return (
            '<li><span class="ov-ai-model">' + esc(m.model) + '<span class="ov-ai-vendor">' + esc(m.provider) + '</span></span>' +
            '<span class="ov-row-val">' + money('USD', m.perM, 2) + '</span></li>'
          );
        })
        .join('');
    };
    el.innerHTML =
      '<p class="ov-col-head">Cheapest flagship models</p><ul class="ov-list">' + list(a.advanced) + '</ul>' +
      '<p class="ov-foot">Per million tokens, 3 input : 1 output, list price · ' + a.models + ' models</p>';
  }

  /* Highlights, as the dashboard's were: per grade, your market and its
     neighbours, in USD so they compare, cheapest neighbour first. */
  var NEAR = [
    { key: 'near-RON95', grade: 'RON95' },
    { key: 'near-RON97', grade: 'RON97' },
    { key: 'near-diesel', grade: 'diesel' },
  ];
  function renderNear(own, others, fx) {
    NEAR.forEach(function (n) {
      var el = $(n.key);
      if (!el) return;
      var row = function (m) {
        var p = m && m.prices[n.grade];
        var rate = m && fx[m.currency];
        return p != null && rate ? { m: m, usd: p * rate, d: m.change30[n.grade] } : null;
      };
      var mine = row(own);
      var near = others.map(row).filter(Boolean).sort(function (a, b) { return a.usd - b.usd; });
      var rows = (mine ? [mine] : []).concat(near).slice(0, 5); // your market + its (up to four) neighbours
      if (!rows.length) return fail(n.key, 'No ' + (n.grade === 'diesel' ? 'diesel' : 'grade') + ' prices near you.');
      el.innerHTML =
        '<ul class="ov-list">' +
        rows.map(function (r, i) {
          return '<li>' + flag(r.m.iso2) + '<span class="ov-near-name' + (i === 0 && mine ? ' ov-near-you' : '') + '">' + esc(r.m.name) + '</span>' +
            '<span class="ov-near-price">' + money('US$', r.usd, 2) + '<span class="ov-unit">/L</span></span>' +
            delta(r.d) + '</li>';
        }).join('') +
        '</ul><p class="ov-foot">Per litre in US dollars · change over 30 days</p>';
      var tileEl = el.closest('a');
      if (tileEl) {
        var slugs = rows.map(function (r) { return (index[r.m.iso2] || {}).s; }).filter(Boolean);
        var tok = n.grade === 'RON95' ? 'regular' : n.grade === 'RON97' ? 'premium' : 'diesel';
        tileEl.setAttribute('href', '/?country=' + slugs.join(',') + '&fuel=' + tok);
      }
    });
  }
  var index = {};

  /* ---- load ---------------------------------------------------------------- */

  function where(name) {
    var el = $('where');
    if (!el) return;
    var today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    el.textContent = (name ? name + ' · ' : '') + today;
  }

  var geo = getJSON('/api/v1/geo')
    .then(function (g) { return (g && g.country_code) || FALLBACK_COUNTRY; })
    .catch(function () { return FALLBACK_COUNTRY; });

  var slow = getJSON('/assets/overview-data.json').catch(function () { return null; });

  geo.then(function (iso2) {
    var own = getJSON('/api/overview?country=' + encodeURIComponent(iso2));
    own
      .then(function (d) {
        renderFuel(d.market);
        renderBrent(d.brent);
        where(d.market && d.market.name);
      })
      .catch(function () {
        fail('fuel', 'Pump prices are unavailable right now.');
        fail('brent', 'Brent is unavailable right now.');
        where('');
      });
    slow.then(function (s) {
      if (!s) {
        ['electricity', 'gas', 'water', 'jet', 'ai'].forEach(function (k) { fail(k, 'Unavailable right now.'); });
        return;
      }
      renderUtility('electricity', s.electricity, 'kWh', iso2);
      renderUtility('gas', s.gas, 'kWh', iso2);
      renderUtility('water', s.water, 'm³', iso2);
      renderJet(s.jet);
      renderAi(s.ai);
      /* Neighbours: each its own cached read, the same one search uses. */
      var near = (s.near && s.near[iso2]) || [];
      Promise.all([
        own.catch(function () { return null; }),
        getJSON('/assets/search-index.json').catch(function () { return []; }),
      ].concat(near.map(function (n) {
        return getJSON('/api/overview?country=' + n).catch(function () { return null; });
      }))).then(function (all) {
        (all[1] || []).forEach(function (m) { index[m.i] = m; });
        var mine = all[0] && all[0].market;
        var others = all.slice(2).map(function (d) { return d && d.market; }).filter(Boolean);
        renderNear(mine, others, s.fx || { USD: 1 });
      });
    });
  });

  getJSON('/api/overview?part=movers')
    .then(function (d) { renderMovers(d.movers); })
    .catch(function () { fail('movers', 'Unavailable right now.'); });
})();
