/**
 * Price Compare page UI — /compare (Wise-inspired layout)
 * Uses PpxCompareEngine + window.ppxCompareBridge from app-home-core.
 */
(function () {
  'use strict';

  var FUEL_KEYS = new Set(['entry', 'regular', 'premium', 'diesel', 'my_budi95', 'my_budiesel', 'premium_diesel']);
  var FUEL_LABELS = {
    entry: 'Entry',
    regular: 'Regular',
    premium: 'Premium',
    diesel: 'Diesel',
    my_budi95: 'BUDI95',
    my_budiesel: 'BudiDiesel',
    premium_diesel: 'Premium Diesel',
  };
  var _wired = false;
  var _compareChart = null;
  var _compareChartResizeT = 0;
  var _compareInitializedFromUrl = false;
  var _compareUserPicked = false;
  var COMPARE_HISTORY_COLOR_B = '#2563eb';
  var COMPARE_HISTORY_COLOR_C = '#059669';
  var _state = {
    markets: [],
    fuel: 'regular',
  };
  var COMPARE_MAX_MARKETS = 20;
  var COMPARE_MAX_CHART_SERIES = 6;

  function normalizeCompareFuel(f) {
    var s = f != null ? String(f).trim() : '';
    if (s === 'mid') s = 'regular';
    return FUEL_KEYS.has(s) ? s : 'regular';
  }

  function marketEntry(locationId, fuel) {
    return { locationId: String(locationId).trim(), fuel: normalizeCompareFuel(fuel || _state.fuel) };
  }

  function findMarketIndex(locId) {
    var id = locId != null ? String(locId).trim() : '';
    if (!id) return -1;
    return (_state.markets || []).findIndex(function (m) {
      return m && String(m.locationId).trim() === id;
    });
  }

  function marketFuelLabel(fuel) {
    return FUEL_LABELS[fuel] || fuel || '';
  }

  function isComparePage() {
    return !!document.getElementById('ppx-compare-page');
  }

  function engine() {
    return typeof PpxCompareEngine !== 'undefined' ? PpxCompareEngine : null;
  }

  function bridge() {
    return typeof window.ppxCompareBridge === 'object' && window.ppxCompareBridge ? window.ppxCompareBridge : null;
  }

  function syncUrl() {
    var eng = engine();
    if (!eng || !isComparePage()) return;
    // Only persist to the address bar once there is genuine intent: either the
    // user picked/added a market, or the page was opened from a shared deep link.
    // Auto-applied defaults must NOT be written back, otherwise a reload would
    // re-initialize "from URL" and skip defaults — pinning stale auto-picks.
    if (!_compareUserPicked && !_compareInitializedFromUrl) return;
    try {
      var q = { markets: _state.markets || [], fuel: _state.fuel };
      var qs = eng.buildCompareQuery(q);
      var next = '/compare' + qs;
      if (window.location.pathname + window.location.search !== next) {
        history.replaceState(null, '', next);
      }
    } catch (_) {}
  }

  function cssVarCompare(name, fallback) {
    if (typeof cssVar === 'function') return cssVar(name, fallback);
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (_) {
      return fallback;
    }
  }

  function compareHistoryColorA() {
    return cssVarCompare('--orange', '#ea580c');
  }

  function fmtCompareShortDate(raw) {
    try {
      var t =
        typeof parseRowDateMs === 'function'
          ? parseRowDateMs(raw)
          : Number.isFinite(Date.parse(String(raw)))
            ? Date.parse(String(raw))
            : NaN;
      if (!Number.isFinite(t)) return String(raw == null ? '' : raw);
      return new Date(t).toLocaleDateString(ppxIntlLocale(), { month: 'short', day: 'numeric' });
    } catch (_) {
      return String(raw == null ? '' : raw);
    }
  }

  function destroyCompareChart() {
    if (_compareChart) {
      try {
        _compareChart.destroy();
      } catch (_) {}
      _compareChart = null;
    }
    var wrapEl = document.querySelector('.ppx-compare-history-chart-wrap');
    if (wrapEl) wrapEl.classList.remove('is-drawing');
  }

  var _compareHistoryClosing = false;
  var _compareHistoryCloseT = 0;

  function comparePrefersReducedMotion() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (_) {
      return false;
    }
  }

  function showCompareHistorySection(section) {
    if (!section) return;
    if (_compareHistoryCloseT) {
      clearTimeout(_compareHistoryCloseT);
      _compareHistoryCloseT = 0;
    }
    _compareHistoryClosing = false;
    section.classList.remove('is-closing');
    section.hidden = false;
    if (comparePrefersReducedMotion()) {
      section.classList.add('is-shown');
      return;
    }
    section.classList.remove('is-shown');
    void section.offsetWidth;
    section.classList.add('is-shown');
  }

  function hideCompareHistorySection(section) {
    if (!section || section.hidden) return;
    if (_compareHistoryClosing) return;
    section.classList.remove('is-shown');
    if (comparePrefersReducedMotion()) {
      section.hidden = true;
      section.classList.remove('is-closing');
      return;
    }
    _compareHistoryClosing = true;
    section.classList.add('is-closing');
    var finish = function () {
      _compareHistoryClosing = false;
      section.hidden = true;
      section.classList.remove('is-closing');
    };
    var onEnd = function (ev) {
      if (ev.target !== section) return;
      if (ev.propertyName && ev.propertyName !== 'opacity' && ev.propertyName !== 'transform') return;
      section.removeEventListener('transitionend', onEnd);
      if (_compareHistoryCloseT) {
        clearTimeout(_compareHistoryCloseT);
        _compareHistoryCloseT = 0;
      }
      finish();
    };
    section.addEventListener('transitionend', onEnd);
    _compareHistoryCloseT = window.setTimeout(function () {
      section.removeEventListener('transitionend', onEnd);
      finish();
    }, 220);
  }

  // Chart.js index mode drops skipped (null y) points, so sparse merged series only
  // tooltip one line. Force both datasets at the hovered x-index into active elements.
  var _ppxCompareDualTooltipPlugin = {
    id: 'ppxCompareDualTooltip',
    defaults: { order: 100 },
    afterEvent: function (chart, args) {
      try {
        var e = args && args.event;
        if (!e || !args.inChartArea) return;
        if (e.type !== 'mousemove' && e.type !== 'mouseenter') return;
        var datasets = chart.data && chart.data.datasets;
        if (!datasets || datasets.length < 2) return;
        var tooltip = chart.tooltip;
        if (!tooltip || !tooltip.options || !tooltip.options.enabled) return;
        var hits = chart.getElementsAtEventForMode(
          e,
          tooltip.options.mode || 'index',
          { intersect: false, axis: 'x' },
          false
        );
        if (!hits || !hits.length || !Number.isFinite(hits[0].index)) return;
        var idx = hits[0].index;
        tooltip._active = datasets.map(function (_ds, datasetIndex) {
          return {
            datasetIndex: datasetIndex,
            index: idx,
            element: chart.getDatasetMeta(datasetIndex).data[idx],
          };
        });
        tooltip._eventPosition = { x: e.x, y: e.y };
        tooltip.update(true);
        args.changed = true;
      } catch (_) {}
    },
  };

  function mergeCompareHistories(a, b, c) {
    var dateMap = new Map();
    function ingest(src, key) {
      if (!src || !src.labels || !src.values) return;
      for (var i = 0; i < src.labels.length; i++) {
        var d = src.labels[i];
        var t =
          typeof parseRowDateMs === 'function'
            ? parseRowDateMs(d)
            : Number.isFinite(Date.parse(String(d)))
              ? Date.parse(String(d))
              : NaN;
        if (!Number.isFinite(t)) continue;
        if (!dateMap.has(t)) dateMap.set(t, { date: d, a: null, b: null, c: null });
        var entry = dateMap.get(t);
        entry[key] = src.values[i];
        entry.date = d;
      }
    }
    ingest(a, 'a');
    ingest(b, 'b');
    ingest(c, 'c');
    var sorted = Array.from(dateMap.entries()).sort(function (x, y) {
      return x[0] - y[0];
    });
    return {
      labels: sorted.map(function (pair) {
        return pair[1].date;
      }),
      dataA: sorted.map(function (pair) {
        return pair[1].a;
      }),
      dataB: sorted.map(function (pair) {
        return pair[1].b;
      }),
      dataC: sorted.map(function (pair) {
        return pair[1].c;
      }),
    };
  }

  function compareHistoryPalette(n) {
    var out = [];
    var colorA = compareHistoryColorA();
    var palette = [colorA, COMPARE_HISTORY_COLOR_B, COMPARE_HISTORY_COLOR_C, '#7c3aed', '#db2777', '#f59e0b'];
    for (var i = 0; i < n; i++) out.push(palette[i % palette.length]);
    return out;
  }

  function mergeCompareHistoriesN(list) {
    var dateMap = new Map();
    var n = Array.isArray(list) ? list.length : 0;
    function ingest(src, idx) {
      if (!src || !src.labels || !src.values) return;
      for (var i = 0; i < src.labels.length; i++) {
        var d = src.labels[i];
        var t =
          typeof parseRowDateMs === 'function'
            ? parseRowDateMs(d)
            : Number.isFinite(Date.parse(String(d)))
              ? Date.parse(String(d))
              : NaN;
        if (!Number.isFinite(t)) continue;
        if (!dateMap.has(t)) {
          var entry = { date: d, values: new Array(n) };
          for (var j = 0; j < n; j++) entry.values[j] = null;
          dateMap.set(t, entry);
        }
        var e = dateMap.get(t);
        e.values[idx] = src.values[i];
        e.date = d;
      }
    }
    for (var k = 0; k < n; k++) ingest(list[k], k);
    var sorted = Array.from(dateMap.entries()).sort(function (x, y) {
      return x[0] - y[0];
    });
    return {
      labels: sorted.map(function (pair) {
        return pair[1].date;
      }),
      series: Array.from({ length: n }).map(function (_, idx) {
        return sorted.map(function (pair) {
          return pair[1].values[idx];
        });
      }),
    };
  }

  function compareHistoryHasFinite(data) {
    return (data || []).some(function (v) {
      return v != null && Number.isFinite(+v);
    });
  }

  /** True when two merged series share the same finite values at every index (lines fully overlap). */
  function compareHistorySeriesOverlap(dataA, dataB) {
    if (!dataA || !dataB || dataA.length !== dataB.length) return false;
    var sawFinite = false;
    for (var i = 0; i < dataA.length; i++) {
      var a = dataA[i];
      var b = dataB[i];
      if (a == null && b == null) continue;
      if (a == null || b == null) return false;
      if (!Number.isFinite(+a) || !Number.isFinite(+b)) continue;
      sawFinite = true;
      if (Math.abs(+a - +b) > 1e-6) return false;
    }
    return sawFinite;
  }

  /** Same numbers at every point (nulls line up too)? */
  function compareSeriesMatches(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return false;
    for (var i = 0; i < a.length; i++) {
      var x = a[i] == null || a[i] === '' ? null : +a[i];
      var y = b[i] == null || b[i] === '' ? null : +b[i];
      if (x === null && y === null) continue;
      if (x === null || y === null) return false;
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x - y) > 1e-9) return false;
    }
    return true;
  }

  /**
   * Index of the earlier series each series duplicates, or -1.
   * Two markets quoting one national price (East/West Malaysia) produce identical
   * histories, and Chart.js then draws the second line exactly under the first —
   * it simply disappears, with nothing telling the reader why.
   */
  function compareDuplicateFlags(merged) {
    var series = (merged && merged.series) || [];
    var out = [];
    for (var i = 0; i < series.length; i++) {
      var dupOf = -1;
      for (var j = 0; j < i; j++) {
        if (compareSeriesMatches(series[i], series[j])) {
          dupOf = j;
          break;
        }
      }
      out.push(dupOf);
    }
    return out;
  }

  function renderCompareHistoryLegendN(items, dupOf) {
    var legendEl = document.getElementById('ppx-compare-history-legend');
    if (!legendEl) return;
    if (!Array.isArray(items) || !items.length) {
      legendEl.innerHTML = '';
      return;
    }
    var colors = compareHistoryPalette(items.length);
    var html = '';
    items.forEach(function (it, idx) {
      if (!it) return;
      var label = it.label || '';
      var fuelLabel = it.fuelLabel || '';
      var txt = fuelLabel ? label + ' · ' + fuelLabel : label;
      var dup = Array.isArray(dupOf) && dupOf[idx] >= 0;
      html +=
        '<span class="ppx-compare-history-legend-item">' +
        '<span class="ppx-compare-history-legend-swatch' +
        (dup ? ' is-dashed' : '') +
        '" style="' +
        (dup ? '--swatch-color:' : 'background:') +
        colors[idx] +
        '"></span>' +
        '<span class="ppx-compare-history-legend-text">' +
        (txt || 'Market') +
        '</span></span>';
    });
    legendEl.innerHTML = html;
  }

  function paintCompareChartN(merged, labels, dupOf) {
    var canvas = document.getElementById('ppx-compare-history-chart');
    if (!canvas || typeof window.Chart === 'undefined') return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var tickColor = cssVarCompare('--chart-tick', 'rgba(0,0,0,0.45)');
    var gridColor = cssVarCompare('--chart-grid-muted', 'rgba(0,0,0,0.035)');
    var n = merged && merged.series ? merged.series.length : 0;
    var colors = compareHistoryPalette(n);
    var datasets = [];
    for (var i = 0; i < n; i++) {
      /* A series identical to an earlier one is drawn dashed: the two lines sit
         on exactly the same pixels, so a solid one would be invisible.
         `order: -1` is what makes the dashes actually show — Chart.js paints
         datasets in reverse index order, so without it the earlier (solid) line
         is drawn last and covers the dashed one completely. */
      var dup = Array.isArray(dupOf) && dupOf[i] >= 0;
      datasets.push({
        label: (labels && labels[i]) || 'Market',
        data: merged.series[i],
        borderColor: colors[i],
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderDash: dup ? [6, 4] : undefined,
        order: dup ? -1 : 0,
        pointRadius: 0,
        pointHitRadius: 8,
        showLine: true,
        tension: 0.35,
        cubicInterpolationMode: 'monotone',
        spanGaps: true,
        fill: false,
      });
    }

    var chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { top: 6, bottom: 2, left: 0, right: 0 } },
      interaction: { mode: 'index', intersect: false, axis: 'x', includeInvisible: true },
      hover: { mode: 'index', intersect: false, axis: 'x', includeInvisible: true },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: true,
          mode: 'index',
          intersect: false,
          filter: function () {
            return true;
          },
          callbacks: {
            title: function (items) {
              if (!items || !items.length) return '';
              return fmtCompareShortDate(items[0].label);
            },
            label: function (ctx) {
              var v = ctx.parsed && ctx.parsed.y;
              if (v == null || !Number.isFinite(v)) return ctx.dataset.label + ': —';
              return ctx.dataset.label + ': $' + v.toFixed(2) + '/L';
            },
          },
        },
      },
      scales: {
        x: {
          border: { display: false },
          grid: { display: false },
          ticks: {
            color: tickColor,
            autoSkip: true,
            maxTicksLimit: 4,
            font: { size: 10 },
            callback: function (value) {
              var label =
                typeof this.getLabelForValue === 'function' ? this.getLabelForValue(value) : value;
              return fmtCompareShortDate(label);
            },
          },
        },
        y: {
          border: { display: false },
          grid: { display: true, color: gridColor, lineWidth: 1 },
          ticks: {
            color: tickColor,
            font: { size: 10 },
            maxTicksLimit: 3,
            callback: function (v) {
              if (typeof formatPriceChartYTick === 'function') {
                return formatPriceChartYTick(v, { usdMode: true, isoCurrency: 'USD' });
              }
              return '$' + Number(v).toFixed(2);
            },
          },
        },
      },
    };

    if (_compareChart) {
      try {
        _compareChart.data.labels = merged.labels;
        _compareChart.data.datasets = datasets;
        _compareChart.options.interaction = chartOptions.interaction;
        _compareChart.options.hover = chartOptions.hover;
        _compareChart.options.plugins = _compareChart.options.plugins || {};
        _compareChart.options.plugins.tooltip = chartOptions.plugins.tooltip;
        _compareChart.update('none');
        return;
      } catch (_) {
        destroyCompareChart();
      }
    }

    if (!comparePrefersReducedMotion()) {
      chartOptions.animation = { duration: 280, easing: 'easeOutQuart' };
    }
    var wrapEl = canvas.closest('.ppx-compare-history-chart-wrap');
    if (wrapEl) wrapEl.classList.add('is-drawing');

    _compareChart = new window.Chart(ctx, {
      type: 'line',
      data: { labels: merged.labels, datasets: datasets },
      options: chartOptions,
      plugins: [_ppxCompareDualTooltipPlugin],
    });
  }

  function scheduleCompareChartResize() {
    clearTimeout(_compareChartResizeT);
    _compareChartResizeT = window.setTimeout(function () {
      _compareChartResizeT = 0;
      try {
        if (_compareChart) _compareChart.resize();
      } catch (_) {}
    }, 120);
  }

  function renderCompareHistory() {
    var section = document.getElementById('ppx-compare-history');
    var emptyEl = document.getElementById('ppx-compare-history-empty');
    var wrapEl = section ? section.querySelector('.ppx-compare-history-chart-wrap') : null;
    var noteEl = document.getElementById('ppx-compare-chart-note');
    if (!section) return;

    var chosenCount = (_state.markets || []).filter(function (m) {
      return m && m.locationId;
    }).length;
    if (chosenCount < 2) {
      hideCompareHistorySection(section);
      section.classList.remove('is-shown');
      if (emptyEl) emptyEl.hidden = true;
      if (noteEl) noteEl.hidden = true;
      destroyCompareChart();
      return;
    }

    var b = bridge();
    if (!b || typeof b.historyUsdForSide !== 'function') {
      hideCompareHistorySection(section);
      section.classList.remove('is-shown');
      if (noteEl) noteEl.hidden = true;
      destroyCompareChart();
      return;
    }

    var chosen = (_state.markets || []).filter(function (m) {
      return m && m.locationId;
    });
    var visible = chosen.slice(0, Math.max(2, Math.min(COMPARE_MAX_CHART_SERIES, chosen.length)));
    var histories = visible.map(function (entry) {
      return b.historyUsdForSide(entry.locationId, entry.fuel);
    });
    var merged = mergeCompareHistoriesN(histories);
    var hasData = (merged.series || []).some(function (s) {
      return compareHistoryHasFinite(s);
    });

    showCompareHistorySection(section);
    if (!hasData) {
      if (wrapEl) wrapEl.hidden = true;
      if (emptyEl) {
        emptyEl.hidden = false;
        emptyEl.textContent =
          histories.some(function (h) {
            return h && h.comparable;
          })
            ? 'Not enough price history for this period.'
            : 'This fuel grade has no history for the selected markets.';
      }
      destroyCompareChart();
      if (emptyEl && emptyEl.hidden === false) {
        var legendEl = document.getElementById('ppx-compare-history-legend');
        if (legendEl) legendEl.innerHTML = '';
      }
      if (noteEl) noteEl.hidden = true;
      return;
    }

    if (wrapEl) wrapEl.hidden = false;
    if (emptyEl) emptyEl.hidden = true;
    var dupOf = compareDuplicateFlags(merged);
    renderCompareHistoryLegendN(histories, dupOf);
    if (noteEl) {
      var notes = [];
      if (chosen.length > visible.length) {
        notes.push('Chart shows ' + visible.length + ' of ' + chosen.length + ' selected markets.');
      }
      /* Say it outright: an invisible line that turns out to be a perfect overlap
         is otherwise indistinguishable from a broken chart. */
      dupOf.forEach(function (src, idx) {
        if (src < 0) return;
        var a = histories[idx] && histories[idx].label ? histories[idx].label : 'This market';
        var bLbl = histories[src] && histories[src].label ? histories[src].label : 'the other market';
        notes.push(a + ' matches ' + bLbl + ' over this range — shown dashed.');
      });
      if (notes.length) {
        noteEl.hidden = false;
        noteEl.textContent = notes.join(' ');
      } else {
        noteEl.hidden = true;
      }
    }

    var ensureChart =
      typeof b.ensureChartJs === 'function'
        ? b.ensureChartJs
        : function () {
            return Promise.resolve();
          };
    ensureChart()
      .then(function () {
        paintCompareChartN(
          merged,
          histories.map(function (h) {
            return h && h.label ? h.label : 'Market';
          }),
          dupOf
        );
        scheduleCompareChartResize();
      })
      .catch(function () {});
  }

  // Legacy list view removed: compare table now shows only selected markets.

  function flagIso2ForSide(side) {
    var b = bridge();
    if (!b || typeof b.flagIso2ForCountryId !== 'function' || !side || !side.row) return null;
    return b.flagIso2ForCountryId(side.row.countryId);
  }

  var COMPARE_PICKER_GLOBE_SVG =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M2 12h20"></path><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>';

  // The picker button is a static "Pick your market" call-to-action now —
  // selected markets are shown via the chips row below it, not this button's
  // label — so it no longer reflects the current selection's flag/name.
  function setPicker() {
    var iconEl = document.getElementById('ppx-compare-side-a-flag');
    var codeEl = document.getElementById('ppx-compare-side-a-code');
    if (iconEl && iconEl.getAttribute('data-ppx-icon') !== 'globe') {
      iconEl.className = 'ppx-compare-picker-icon';
      iconEl.innerHTML = COMPARE_PICKER_GLOBE_SVG;
      iconEl.setAttribute('data-ppx-icon', 'globe');
    }
    if (codeEl) {
      codeEl.textContent = 'Pick your market';
    }
  }

  function applyDefaultsIfNeeded() {
    if (_compareUserPicked) return;
    var cur = (_state.markets || []).filter(function (m) {
      return m && m.locationId;
    });
    if (cur.length >= 2) return;
    var b = bridge();
    if (!b) return;

    if (cur.length === 1 && typeof b.getContrastForLocation === 'function') {
      var fillB = b.getContrastForLocation(cur[0].locationId, cur[0].fuel);
      if (fillB) {
        cur[1] = marketEntry(fillB, cur[0].fuel);
        _state.markets = cur.slice(0, 2);
        return;
      }
    }
    if (_compareInitializedFromUrl) return;

    // Fresh, completely empty-state load (no URL markets, no user pick yet):
    // default to a single geolocated market with the Regular fuel preset
    // instead of the old hardcoded/candidate-based two-market pair.
    if (cur.length === 0) {
      if (typeof b.getGeoDefaultLocation === 'function') {
        var geoLoc = b.getGeoDefaultLocation();
        if (geoLoc) {
          _state.fuel = 'regular';
          _state.markets = [marketEntry(geoLoc, 'regular')];
          return;
        }
      }
      // Geo hasn't resolved yet — wait for it rather than locking in a stale
      // hardcoded pair; a later call (post whenGeoReady) will retry this.
      if (typeof b.isGeoResolved === 'function' && !b.isGeoResolved()) return;
    }

    if (typeof b.getDefaultPair !== 'function') return;
    var pair = b.getDefaultPair(_state.fuel);
    if (!pair) return;
    if (cur.length === 0) {
      _state.markets = [marketEntry(pair.sideA, _state.fuel), marketEntry(pair.sideB, _state.fuel)].filter(
        function (m) {
          return m.locationId;
        },
      );
    } else if (cur.length === 1) {
      _state.markets = [cur[0], marketEntry(pair.sideB, cur[0].fuel || _state.fuel)].filter(function (m) {
        return m.locationId;
      });
    }
  }

  function tryApplyCompareDefaults() {
    applyDefaultsIfNeeded();
    renderCompare();
  }

  function ensureMarketsNormalized() {
    var cur = Array.isArray(_state.markets) ? _state.markets : [];
    var seen = new Set();
    var out = [];
    var defaultFuel = normalizeCompareFuel(_state.fuel);
    cur.forEach(function (entry) {
      var locId = '';
      var fuel = defaultFuel;
      if (entry && typeof entry === 'object' && entry.locationId != null) {
        locId = String(entry.locationId).trim();
        fuel = normalizeCompareFuel(entry.fuel || _state.fuel);
      } else if (entry != null && entry !== '') {
        locId = String(entry).trim();
        fuel = defaultFuel;
      }
      if (!locId || seen.has(locId)) return;
      seen.add(locId);
      out.push({ locationId: locId, fuel: fuel });
    });
    if (out.length > COMPARE_MAX_MARKETS) out.length = COMPARE_MAX_MARKETS;
    _state.markets = out;
  }

  /** Bridge for home search sheet: selected (locationId, fuel) pairs in the compare set. */
  function syncSelectedLocationIds() {
    ensureMarketsNormalized();
    window.ppxCompareSelectedMarkets = (_state.markets || []).map(function (m) {
      return { locationId: m.locationId, fuel: m.fuel };
    });
    // Default fuel for the next pick only — does not retroactively change existing markets.
    window.ppxCompareFuelPreset = _state.fuel;
    window.ppxCompareSelectedLocationIds = (_state.markets || []).map(function (m) {
      return m.locationId;
    });
  }

  function removeMarket(locId) {
    if (!locId) return;
    ensureMarketsNormalized();
    var id = String(locId).trim();
    _state.markets = (_state.markets || []).filter(function (m) {
      return m && String(m.locationId).trim() !== id;
    });
  }

  function flashCompareChip(locId) {
    if (!locId) return;
    window.setTimeout(function () {
      var chip = document.querySelector(
        '.ppx-compare-chip[data-loc="' + String(locId).replace(/"/g, '') + '"]',
      );
      if (!chip) return;
      chip.classList.remove('ppx-compare-chip--flash');
      // Force reflow so re-adding the class restarts the animation.
      void chip.offsetWidth;
      chip.classList.add('ppx-compare-chip--flash');
      window.setTimeout(function () {
        try {
          chip.classList.remove('ppx-compare-chip--flash');
        } catch (_) {}
      }, 900);
    }, 0);
  }

  function clearCompareSearchForNextPick() {
    var searchInput = document.getElementById('app-home-region-search');
    if (searchInput) {
      try {
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (_) {}
    }
    window.setTimeout(function () {
      var inp = document.getElementById('app-home-region-search');
      if (!inp) return;
      try {
        inp.focus();
      } catch (_) {}
    }, 0);
  }

  function renderCompareChips(resolvedList) {
    var wrap = document.getElementById('ppx-compare-chips');
    if (!wrap) return;
    var chosen = (_state.markets || []).filter(function (m) {
      return m && m.locationId;
    });
    var frag = document.createDocumentFragment();
    chosen.forEach(function (entry, idx) {
      var locId = entry.locationId;
      var resolved = resolvedList && resolvedList[idx] ? resolvedList[idx] : null;
      var label = resolved && resolved.label ? resolved.label : locId;
      var fuelLabel =
        (resolved && resolved.fuelLabel) || marketFuelLabel(entry.fuel) || marketFuelLabel(_state.fuel);
      var chip = document.createElement('span');
      chip.className = 'ppx-compare-chip';
      chip.setAttribute('data-loc', locId);
      chip.setAttribute('data-fuel', entry.fuel || '');
      chip.innerHTML =
        '<span class="ppx-compare-chip__label"></span>' +
        '<button type="button" class="ppx-compare-chip__x" aria-label="Remove market" title="Remove">×</button>';
      var lbl = chip.querySelector('.ppx-compare-chip__label');
      if (lbl) lbl.textContent = fuelLabel ? label + ' · ' + fuelLabel : label;
      var btn = chip.querySelector('.ppx-compare-chip__x');
      if (btn) {
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          removeMarket(locId);
          _compareUserPicked = true;
          renderCompare();
        });
      }
      frag.appendChild(chip);
    });
    wrap.replaceChildren(frag);
  }

  function renderSelectedMarketsTable(resolvedList) {
    var section = document.getElementById('ppx-compare-selected');
    var tbody = document.getElementById('ppx-compare-selected-tbody');
    var emptyEl = document.getElementById('ppx-compare-selected-empty');
    if (!section || !tbody) return;
    var chosen = (_state.markets || []).filter(function (m) {
      return m && m.locationId;
    });
    if (!chosen.length) {
      section.hidden = true;
      section.setAttribute('aria-hidden', 'true');
      tbody.replaceChildren();
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    section.hidden = false;
    section.setAttribute('aria-hidden', 'false');
    if (emptyEl) emptyEl.hidden = true;
    var frag = document.createDocumentFragment();
    chosen.forEach(function (entry, i) {
      var locId = entry.locationId;
      var r = resolvedList && resolvedList[i] ? resolvedList[i] : null;
      var tr = document.createElement('tr');
      tr.className = 'app-home-row ppx-compare-selected-row';
      tr.setAttribute('data-loc', locId);
      tr.setAttribute('data-fuel', entry.fuel || '');

      var iso2 = flagIso2ForSide(r);
      var name = r && r.label ? r.label : '—';
      var price = r && r.spotFormatted ? r.spotFormatted : '—';
      var pct =
        r && typeof r.monthPct === 'number' && Number.isFinite(r.monthPct)
          ? r.monthPct
          : null;
      var pctHtml =
        typeof homePctCellHtml === 'function'
          ? homePctCellHtml(pct)
          : pct == null
            ? '<span class="app-dsh-pct app-dsh-pct--na">—</span>'
            : '<span class="app-dsh-pct">' + Math.abs(+pct).toFixed(1) + '%</span>';

      tr.innerHTML =
        '<td class="app-home-td app-home-td--rank">' +
        String(i + 1) +
        '</td>' +
        '<td class="app-home-td app-home-td--name">' +
        '<div class="app-home-region-cell">' +
        '<span class="app-home-flag ' +
        (iso2 ? 'fi fi-' + iso2 : 'app-home-flag--placeholder') +
        '" aria-hidden="true"></span>' +
        '<div class="app-home-search-suggest-text app-home-near-table-text">' +
        '<div class="app-home-region-name"></div>' +
        '<div class="app-home-region-meta"></div>' +
        '</div>' +
        '</div>' +
        '</td>' +
        '<td class="app-home-td app-home-td--price"><span class="ppx-price-val"></span></td>' +
        '<td class="app-home-td app-home-td--chg">' +
        pctHtml +
        '</td>' +
        '<td class="app-home-td app-home-td--act">' +
        '<button type="button" class="ppx-compare-row-remove" aria-label="Remove market" title="Remove">×</button>' +
        '</td>';

      var nameEl = tr.querySelector('.app-home-region-name');
      if (nameEl) nameEl.textContent = name;

      var metaEl = tr.querySelector('.app-home-region-meta');
      if (metaEl) {
        var meta =
          (r && r.fuelLabel) || marketFuelLabel(entry.fuel) || marketFuelLabel(_state.fuel) || '';
        metaEl.textContent = meta;
      }

      var priceEl = tr.querySelector('.ppx-price-val');
      if (priceEl) priceEl.textContent = price;
      if (r && r.updatedMs && typeof homeFreshness === 'function') {
        try {
          var f = homeFreshness(r.updatedMs);
          if (typeof appendFreshnessTo === 'function') {
            appendFreshnessTo(tr.querySelector('.app-home-td--price'), f);
          }
        } catch (_) {}
      }

      if (r && r.isSubsidized && typeof homeSubsidizedBadgeHtml === 'function') {
        try {
          var nm = tr.querySelector('.app-home-region-name');
          if (nm) {
            nm.insertAdjacentHTML('beforeend', ' ' + homeSubsidizedBadgeHtml(true));
          }
        } catch (_) {}
      }

      var removeBtn = tr.querySelector('.ppx-compare-row-remove');
      if (removeBtn) {
        removeBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          removeMarket(locId);
          _compareUserPicked = true;
          renderCompare();
        });
      }

      frag.appendChild(tr);
    });
    tbody.replaceChildren(frag);
  }

  function renderCompare() {
    if (!isComparePage()) return;
    var b = bridge();
    if (!b) return;

    ensureMarketsNormalized();
    syncSelectedLocationIds();
    var chosen = (_state.markets || []).filter(function (m) {
      return m && m.locationId;
    });
    var resolvedList = chosen.map(function (entry) {
      return b.resolveSide(entry.locationId, entry.fuel);
    });
    setPicker();

    renderCompareChips(resolvedList);
    renderSelectedMarketsTable(resolvedList);
    syncUrl();
    renderCompareHistory();
  }

  function openComparePicker() {
    // The single remaining picker row always opens the multi-select ADD sheet
    // (ticks/checkmarks, stays open across picks) — it's the sole entry point
    // for building the market selection now that per-side pickers are gone.
    window.ppxComparePickerSide = 'ADD';
    window.ppxCompareFuelPreset = _state.fuel;
    syncSelectedLocationIds();
    window.ppxRegionSearchReturnFocus = document.getElementById('ppx-compare-side-a');
    window.ppxCompareOnRegionPick = function (rowKey) {
      var b = bridge();
      if (!b) return;
      var pick =
        typeof b.pickFromRowKey === 'function'
          ? b.pickFromRowKey(rowKey)
          : {
              locationId:
                typeof b.locationIdFromRowKey === 'function' ? b.locationIdFromRowKey(rowKey) : null,
              fuelPreset:
                typeof b.fuelPresetFromRowKey === 'function' ? b.fuelPresetFromRowKey(rowKey) : null,
            };
      var locId = pick && pick.locationId;
      if (!locId) return;
      var pickFuel =
        pick.fuelPreset && FUEL_KEYS.has(pick.fuelPreset)
          ? pick.fuelPreset
          : normalizeCompareFuel(_state.fuel);
      // Default for the next pick only — existing markets keep their own fuel.
      _state.fuel = pickFuel;
      ensureMarketsNormalized();
      var idx = findMarketIndex(locId);
      var added = false;
      if (idx !== -1) {
        var existing = _state.markets[idx];
        if (existing.fuel === pickFuel) {
          removeMarket(locId);
        } else {
          existing.fuel = pickFuel;
        }
      } else if ((_state.markets || []).length < COMPARE_MAX_MARKETS) {
        _state.markets = (_state.markets || []).concat([marketEntry(locId, pickFuel)]).slice(0, COMPARE_MAX_MARKETS);
        added = true;
      }
      _compareUserPicked = true;
      // Multi-add: keep sheet open AND keep the current search text/results
      // (don't reset the query on each pick); just refresh selection ticks.
      syncSelectedLocationIds();
      renderCompare();
      if (added) flashCompareChip(locId);
      if (typeof window.ppxCompareRefreshSuggestTicks === 'function') {
        window.ppxCompareRefreshSuggestTicks();
      }
    };
    var input = document.getElementById('app-home-region-search');
    if (input) {
      try {
        input.value = '';
      } catch (_) {}
    }
    if (typeof window.showHomeSearchSuggestions === 'function') {
      window.showHomeSearchSuggestions();
    }
    window.setTimeout(function () {
      var searchInput = document.getElementById('app-home-region-search');
      if (searchInput) {
        try {
          searchInput.focus();
        } catch (_) {}
      }
    }, 0);
  }

  function applyQueryToState() {
    var eng = engine();
    if (!eng) return false;
    try {
      var params = new URLSearchParams(window.location.search || '');
      var parsed = eng.parseCompareQuery({
        compare: params.get('compare'),
        B: params.get('B'),
        C: params.get('C'),
        m: params.get('m'),
        fuel: params.get('fuel'),
      });
      if (!parsed.valid) return false;
      if (Array.isArray(parsed.markets) && parsed.markets.length) {
        _state.markets = parsed.markets.slice(0, COMPARE_MAX_MARKETS).map(function (m) {
          if (m && typeof m === 'object' && m.locationId) {
            return marketEntry(m.locationId, m.fuel || parsed.fuel || _state.fuel);
          }
          return marketEntry(m, parsed.fuel || _state.fuel);
        });
      } else {
        _state.markets = [parsed.sideA, parsed.sideB, parsed.sideC]
          .filter(Boolean)
          .map(function (locId) {
            return marketEntry(locId, parsed.fuel || _state.fuel);
          });
      }
      if (parsed.fuel) {
        if (parsed.fuel === 'mid') parsed.fuel = 'regular';
        if (FUEL_KEYS.has(parsed.fuel)) _state.fuel = parsed.fuel;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function wireComparePageOnce() {
    if (_wired || !isComparePage()) return;
    _wired = true;

    var sideA = document.getElementById('ppx-compare-side-a');
    if (sideA) {
      sideA.addEventListener('click', function () {
        ensureMarketsNormalized();
        if ((_state.markets || []).length >= COMPARE_MAX_MARKETS) return;
        openComparePicker();
      });
    }

    window.addEventListener('resize', scheduleCompareChartResize, { passive: true });
  }

  function onHomeDataReady() {
    if (!isComparePage()) return;
    var statusEl = document.getElementById('ppx-compare-status');
    if (statusEl) statusEl.textContent = '';
    wireComparePageOnce();
    var b = bridge();
    // Try defaults immediately (geo may have won the race vs bundle). If geo ids not yet
    // available this is a no-op; the waiter below (or ppxCompareOnGeoReady) will apply later.
    tryApplyCompareDefaults();
    var afterGeo = function () {
      tryApplyCompareDefaults();
    };
    if (b && typeof b.whenGeoReady === 'function') {
      b.whenGeoReady().then(afterGeo).catch(afterGeo);
    }
  }

  window.ppxCompareOnHomeDataReady = onHomeDataReady;
  window.ppxCompareOnGeoReady = function () {
    if (!isComparePage() || _compareUserPicked) return;
    // Defaults only fill the first two; third is opt-in via +Add.
    if (!(_state.markets || []).length || (_state.markets || []).length < 2) tryApplyCompareDefaults();
  };
  window.ppxCompareCloseIfOpen = function () {};

  document.addEventListener('DOMContentLoaded', function () {
    if (!isComparePage()) return;
    wireComparePageOnce();
    _compareInitializedFromUrl = applyQueryToState();
    renderCompare();
  });
})();
