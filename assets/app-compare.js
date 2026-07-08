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
      return new Date(t).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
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

  function comparePickerFuelLabel(resolved) {
    if (!resolved) return FUEL_LABELS[_state.fuel] || 'Regular';
    if (resolved.fuelLabel) return resolved.fuelLabel;
    if (resolved.preset && FUEL_LABELS[resolved.preset]) return FUEL_LABELS[resolved.preset];
    return FUEL_LABELS[_state.fuel] || 'Regular';
  }

  function comparePickerRegionLabel(resolved, locId) {
    if (!locId) return 'Choose market';
    var region = resolved && resolved.regionLabel ? resolved.regionLabel : resolved ? 'National' : '···';
    var fuel = comparePickerFuelLabel(resolved);
    return fuel ? region + ' · ' + fuel : region;
  }

  function renderCompareHistoryLegendN(items) {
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
      html +=
        '<span class="ppx-compare-history-legend-item">' +
        '<span class="ppx-compare-history-legend-swatch" style="background:' +
        colors[idx] +
        '"></span>' +
        '<span>' +
        (txt || 'Market') +
        '</span></span>';
    });
    legendEl.innerHTML = html;
  }

  function paintCompareChartN(merged, labels) {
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
      datasets.push({
        label: (labels && labels[i]) || 'Market',
        data: merged.series[i],
        borderColor: colors[i],
        backgroundColor: 'transparent',
        borderWidth: 2,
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

    var chosenCount = (_state.markets || []).filter(Boolean).length;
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

    var chosen = (_state.markets || []).filter(Boolean);
    var visible = chosen.slice(0, Math.max(2, Math.min(COMPARE_MAX_CHART_SERIES, chosen.length)));
    var histories = visible.map(function (locId) {
      return b.historyUsdForSide(locId, _state.fuel);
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
    renderCompareHistoryLegendN(histories);
    if (noteEl) {
      if (chosen.length > visible.length) {
        noteEl.hidden = false;
        noteEl.textContent = 'Chart shows ' + visible.length + ' of ' + chosen.length + ' selected markets.';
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
          })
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

  function setPicker(sideKey, resolved, locId) {
    var up = (sideKey || 'A').toUpperCase();
    var suffix = up === 'C' ? 'c' : up === 'B' ? 'b' : 'a';
    var flagEl = document.getElementById('ppx-compare-side-' + suffix + '-flag');
    var codeEl = document.getElementById('ppx-compare-side-' + suffix + '-code');
    var labelEl = document.getElementById('ppx-compare-side-' + suffix + '-label');
    var iso2 = flagIso2ForSide(resolved);
    if (flagEl) {
      if (iso2) {
        flagEl.className = 'ppx-compare-picker-flag fi fi-' + iso2;
      } else {
        flagEl.className = 'ppx-compare-picker-flag ppx-compare-picker-flag--placeholder';
      }
    }
    if (codeEl) {
      var title = '—';
      if (!locId) {
        title = '—';
      } else if (resolved && resolved.countryName) {
        title = resolved.countryName;
      } else if (resolved && resolved.row) {
        var bName = bridge();
        if (bName && typeof bName.countryNameForCountryId === 'function') {
          title = bName.countryNameForCountryId(resolved.row.countryId) || '···';
        } else {
          title = '···';
        }
      } else {
        title = '···';
      }
      codeEl.textContent = title;
    }
    if (labelEl) {
      labelEl.textContent = comparePickerRegionLabel(resolved, locId);
    }
  }

  function applyDefaultsIfNeeded() {
    if (_compareUserPicked) return;
    var cur = (_state.markets || []).filter(Boolean);
    if (cur.length >= 2) return;
    var b = bridge();
    if (!b) return;

    if (cur.length === 1 && typeof b.getContrastForLocation === 'function') {
      var fillB = b.getContrastForLocation(cur[0], _state.fuel);
      if (fillB) {
        cur[1] = fillB;
        _state.markets = cur.slice(0, 2);
        return;
      }
    }
    if (_compareInitializedFromUrl) return;

    if (typeof b.getDefaultPair !== 'function') return;
    var pair = b.getDefaultPair(_state.fuel);
    if (!pair) return;
    if (cur.length === 0) {
      _state.markets = [pair.sideA, pair.sideB].filter(Boolean);
    } else if (cur.length === 1) {
      _state.markets = [cur[0], pair.sideB].filter(Boolean);
    }
  }

  function tryApplyCompareDefaults() {
    applyDefaultsIfNeeded();
    renderCompare();
  }

  function isThirdEnabled() {
    return (_state.markets || []).filter(Boolean).length >= 3;
  }

  function addThirdMarket() {
    // Retained for back-compat with existing UI flows; in the new UI, users
    // can add via "+ Add market".
    if (isThirdEnabled()) return;
    var b = bridge();
    var cur = (_state.markets || []).filter(Boolean);
    if (cur.length < 2) return;
    if (b && typeof b.pickAdditionalLocation === 'function') {
      try {
        var third = b.pickAdditionalLocation(cur[0], cur[1], _state.fuel);
        if (third) {
          cur[2] = third;
          _state.markets = cur.slice(0, 3);
          _compareUserPicked = true;
          renderCompare();
        }
      } catch (_) {}
    }
  }

  function removeThirdMarket() {
    var cur = (_state.markets || []).filter(Boolean);
    if (cur.length < 3) return;
    cur.splice(2, 1);
    _state.markets = cur;
    renderCompare();
  }

  function ensureMarketsNormalized() {
    var cur = Array.isArray(_state.markets) ? _state.markets : [];
    var seen = new Set();
    var out = [];
    cur.forEach(function (id) {
      var s = id != null ? String(id).trim() : '';
      if (!s) return;
      if (seen.has(s)) return;
      seen.add(s);
      out.push(s);
    });
    if (out.length > COMPARE_MAX_MARKETS) out.length = COMPARE_MAX_MARKETS;
    _state.markets = out;
  }

  /** Bridge for home search sheet: which locationIds are already in the compare set. */
  function syncSelectedLocationIds() {
    window.ppxCompareSelectedLocationIds = (_state.markets || []).filter(Boolean).slice();
  }

  function setMarketAt(index, locId) {
    ensureMarketsNormalized();
    var cur = (_state.markets || []).slice();
    while (cur.length < index) cur.push(null);
    if (locId && cur[index] !== locId) {
      // Avoid duplicates by removing existing instance.
      cur = cur.filter(function (x, i) {
        return i === index || x !== locId;
      });
    }
    cur[index] = locId;
    // Remove null-ish tail.
    cur = cur.filter(Boolean);
    _state.markets = cur.slice(0, COMPARE_MAX_MARKETS);
  }

  function removeMarket(locId) {
    if (!locId) return;
    ensureMarketsNormalized();
    _state.markets = (_state.markets || []).filter(function (x) {
      return x !== locId;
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
    var chosen = (_state.markets || []).filter(Boolean);
    if (!chosen.length) {
      wrap.replaceChildren();
      return;
    }
    var frag = document.createDocumentFragment();
    chosen.forEach(function (locId, idx) {
      var resolved = resolvedList && resolvedList[idx] ? resolvedList[idx] : null;
      var label = resolved && resolved.label ? resolved.label : locId;
      var chip = document.createElement('span');
      chip.className = 'ppx-compare-chip';
      chip.setAttribute('data-loc', locId);
      chip.innerHTML =
        '<span class="ppx-compare-chip__label"></span>' +
        '<button type="button" class="ppx-compare-chip__x" aria-label="Remove market" title="Remove">×</button>';
      var lbl = chip.querySelector('.ppx-compare-chip__label');
      if (lbl) lbl.textContent = label;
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
    var chosen = (_state.markets || []).filter(Boolean);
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
    chosen.forEach(function (locId, i) {
      var r = resolvedList && resolvedList[i] ? resolvedList[i] : null;
      var tr = document.createElement('tr');
      tr.className = 'app-home-row ppx-compare-selected-row';
      tr.setAttribute('data-loc', locId);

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
        var meta = r && r.fuelLabel ? r.fuelLabel : (FUEL_LABELS[_state.fuel] || '');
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

  function renderCompareHeading(resolvedList) {
    var titleEl = document.getElementById('ppx-compare-title');
    if (!titleEl) return;
    var chosen = (_state.markets || []).filter(Boolean);
    if (!chosen.length) {
      titleEl.textContent = 'Compare Markets';
      return;
    }
    var labels = chosen
      .map(function (_locId, i) {
        var r = resolvedList && resolvedList[i] ? resolvedList[i] : null;
        return r && r.label ? r.label : null;
      })
      .filter(Boolean);
    if (!labels.length) {
      titleEl.textContent = 'Compare Markets';
      return;
    }
    if (labels.length <= 3) {
      titleEl.textContent = 'Compare ' + labels.join(' vs ');
      return;
    }
    titleEl.textContent = 'Compare ' + labels[0] + ' vs ' + labels[1] + ' +' + String(labels.length - 2) + ' more';
  }

  function renderCompare() {
    if (!isComparePage()) return;
    var b = bridge();
    if (!b) return;

    ensureMarketsNormalized();
    syncSelectedLocationIds();
    var chosen = (_state.markets || []).filter(Boolean);
    var resolvedList = chosen.map(function (locId) {
      return b.resolveSide(locId, _state.fuel);
    });
    var resolvedA = chosen[0] ? resolvedList[0] : { comparable: false, label: 'Choose market' };
    var resolvedB = chosen[1] ? resolvedList[1] : { comparable: false, label: 'Choose market' };
    var resolvedC = chosen[2] ? resolvedList[2] : null;

    setPicker('A', resolvedA, chosen[0] || null);
    setPicker('B', resolvedB, chosen[1] || null);
    setPicker('C', resolvedC, chosen[2] || null);

    // Manage third picker + add affordance visibility
    var cBtn = document.getElementById('ppx-compare-side-c');
    var addBtn = document.getElementById('ppx-compare-add-third');
    var pickersWrap = document.querySelector('.ppx-compare-pickers');
    var thirdEnabled = chosen.length >= 3;
    if (cBtn) cBtn.hidden = !thirdEnabled;
    if (addBtn) addBtn.hidden = true;
    if (pickersWrap) {
      if (thirdEnabled) pickersWrap.classList.add('has-third');
      else pickersWrap.classList.remove('has-third');
    }

    renderCompareChips(resolvedList);
    renderCompareHeading(resolvedList);
    renderSelectedMarketsTable(resolvedList);
    syncUrl();
    renderCompareHistory();
  }

  function openComparePicker(side) {
    var sideKey = side === 'ADD' ? 'ADD' : side === 'C' ? 'C' : side === 'B' ? 'B' : 'A';
    window.ppxComparePickerSide = sideKey;
    window.ppxCompareFuelPreset = _state.fuel;
    syncSelectedLocationIds();
    var suf = sideKey === 'C' ? 'c' : sideKey === 'B' ? 'b' : 'a';
    window.ppxRegionSearchReturnFocus =
      sideKey === 'ADD'
        ? document.getElementById('ppx-compare-add-market')
        : document.getElementById('ppx-compare-side-' + suf);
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
      if (pick.fuelPreset && FUEL_KEYS.has(pick.fuelPreset)) {
        _state.fuel = pick.fuelPreset;
      }
      var isAdd = window.ppxComparePickerSide === 'ADD';
      if (isAdd) {
        ensureMarketsNormalized();
        var already = (_state.markets || []).indexOf(locId) !== -1;
        var added = false;
        if (already) {
          // Toggle off: tap a ticked market again to deselect.
          removeMarket(locId);
        } else if ((_state.markets || []).length < COMPARE_MAX_MARKETS) {
          _state.markets = (_state.markets || []).concat([locId]).slice(0, COMPARE_MAX_MARKETS);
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
        return;
      }
      if (window.ppxComparePickerSide === 'C') setMarketAt(2, locId);
      else if (window.ppxComparePickerSide === 'B') setMarketAt(1, locId);
      else setMarketAt(0, locId);
      _compareUserPicked = true;
      window.ppxComparePickerSide = null;
      window.ppxCompareOnRegionPick = null;
      window.ppxRegionSearchReturnFocus = null;
      if (typeof window.homeCloseRegionSearchSheetIfOpen === 'function') {
        window.homeCloseRegionSearchSheetIfOpen();
      }
      renderCompare();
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
        _state.markets = parsed.markets.slice(0, COMPARE_MAX_MARKETS);
      } else {
        _state.markets = [parsed.sideA, parsed.sideB, parsed.sideC].filter(Boolean);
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
    var sideB = document.getElementById('ppx-compare-side-b');
    var sideC = document.getElementById('ppx-compare-side-c');
    var addBtn = document.getElementById('ppx-compare-add-third');
    var addMarketBtn = document.getElementById('ppx-compare-add-market');
    var removeC = document.getElementById('ppx-compare-side-c-remove');

    if (sideA) sideA.addEventListener('click', function () { openComparePicker('A'); });
    if (sideB) sideB.addEventListener('click', function () { openComparePicker('B'); });
    if (sideC) {
      sideC.addEventListener('click', function (e) {
        if (e.target && (e.target.id === 'ppx-compare-side-c-remove' || e.target.closest('#ppx-compare-side-c-remove'))) return;
        openComparePicker('C');
      });
    }
    if (removeC) {
      removeC.addEventListener('click', function (e) {
        e.stopPropagation();
        e.preventDefault();
        removeThirdMarket();
      });
    }
    if (addBtn) {
      addBtn.addEventListener('click', addThirdMarket);
    }
    if (addMarketBtn) {
      addMarketBtn.addEventListener('click', function () {
        ensureMarketsNormalized();
        if ((_state.markets || []).length >= COMPARE_MAX_MARKETS) return;
        openComparePicker('ADD');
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
