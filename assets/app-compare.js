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
    sideA: null,
    sideB: null,
    fuel: 'regular',
  };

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
      var q = { sideA: _state.sideA, sideB: _state.sideB, fuel: _state.fuel };
      if ('sideC' in _state && _state.sideC) q.sideC = _state.sideC;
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

  function renderCompareHistoryLegend(labelA, labelB, labelC, fuelLabelA, fuelLabelB, fuelLabelC) {
    var legendEl = document.getElementById('ppx-compare-history-legend');
    if (!legendEl) return;
    function fmt(label, fuelLabel) {
      if (!label) return '';
      return fuelLabel ? label + ' · ' + fuelLabel : label;
    }
    var colorA = compareHistoryColorA();
    var html =
      '<span class="ppx-compare-history-legend-item">' +
      '<span class="ppx-compare-history-legend-swatch" style="background:' +
      colorA +
      '"></span>' +
      '<span>' +
      (fmt(labelA, fuelLabelA) || 'Side A') +
      '</span></span>' +
      '<span class="ppx-compare-history-legend-item">' +
      '<span class="ppx-compare-history-legend-swatch" style="background:' +
      COMPARE_HISTORY_COLOR_B +
      '"></span>' +
      '<span>' +
      (fmt(labelB, fuelLabelB) || 'Side B') +
      '</span></span>';
    if (labelC) {
      html +=
        '<span class="ppx-compare-history-legend-item">' +
        '<span class="ppx-compare-history-legend-swatch" style="background:' +
        COMPARE_HISTORY_COLOR_C +
        '"></span>' +
        '<span>' +
        fmt(labelC, fuelLabelC) +
        '</span></span>';
    }
    legendEl.innerHTML = html;
  }

  function paintCompareChart(merged, labelA, labelB, labelC) {
    var canvas = document.getElementById('ppx-compare-history-chart');
    if (!canvas || typeof window.Chart === 'undefined') return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var tickColor = cssVarCompare('--chart-tick', 'rgba(0,0,0,0.45)');
    var gridColor = cssVarCompare('--chart-grid-muted', 'rgba(0,0,0,0.035)');
    var colorA = compareHistoryColorA();
    var colorB = COMPARE_HISTORY_COLOR_B;
    var colorC = COMPARE_HISTORY_COLOR_C;
    var overlapAB = compareHistorySeriesOverlap(merged.dataA, merged.dataB);
    var overlapAC = labelC && merged.dataC ? compareHistorySeriesOverlap(merged.dataA, merged.dataC) : false;
    var datasets = [
      {
        label: labelA || 'Side A',
        data: merged.dataA,
        borderColor: colorA,
        backgroundColor: 'transparent',
        borderWidth: 2,
        pointRadius: 0,
        pointHitRadius: 8,
        showLine: true,
        tension: 0.35,
        cubicInterpolationMode: 'monotone',
        spanGaps: true,
        fill: false,
      },
      {
        label: labelB || 'Side B',
        data: merged.dataB,
        borderColor: colorB,
        backgroundColor: 'transparent',
        borderWidth: overlapAB ? 2.5 : 2,
        borderDash: overlapAB ? [6, 4] : [],
        pointRadius: 0,
        pointHitRadius: 8,
        showLine: true,
        tension: 0.35,
        cubicInterpolationMode: 'monotone',
        spanGaps: true,
        fill: false,
      },
    ];
    if (labelC && merged.dataC) {
      datasets.push({
        label: labelC,
        data: merged.dataC,
        borderColor: colorC,
        backgroundColor: 'transparent',
        borderWidth: overlapAC ? 2.5 : 2,
        borderDash: overlapAC ? [6, 4] : [],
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
    if (!section) return;

    var chosenCount = [_state.sideA, _state.sideB, _state.sideC].filter(Boolean).length;
    if (chosenCount < 2) {
      hideCompareHistorySection(section);
      section.classList.remove('is-shown');
      if (emptyEl) emptyEl.hidden = true;
      destroyCompareChart();
      return;
    }

    var b = bridge();
    if (!b || typeof b.historyUsdForSide !== 'function') {
      hideCompareHistorySection(section);
      section.classList.remove('is-shown');
      destroyCompareChart();
      return;
    }

    var histA = b.historyUsdForSide(_state.sideA, _state.fuel);
    var histB = b.historyUsdForSide(_state.sideB, _state.fuel);
    var histC = _state.sideC ? b.historyUsdForSide(_state.sideC, _state.fuel) : null;
    var merged = mergeCompareHistories(histA, histB, histC);
    var hasData = compareHistoryHasFinite(merged.dataA) || compareHistoryHasFinite(merged.dataB) || compareHistoryHasFinite(merged.dataC);

    showCompareHistorySection(section);
    if (!hasData) {
      if (wrapEl) wrapEl.hidden = true;
      if (emptyEl) {
        emptyEl.hidden = false;
        emptyEl.textContent =
          histA.comparable || histB.comparable || (histC && histC.comparable)
            ? 'Not enough price history for this period.'
            : 'This fuel grade has no history for the selected markets.';
      }
      destroyCompareChart();
      if (emptyEl && emptyEl.hidden === false) {
        var legendEl = document.getElementById('ppx-compare-history-legend');
        if (legendEl) legendEl.innerHTML = '';
      }
      return;
    }

    if (wrapEl) wrapEl.hidden = false;
    if (emptyEl) emptyEl.hidden = true;
    renderCompareHistoryLegend(
      histA.label,
      histB.label,
      histC ? histC.label : null,
      histA.fuelLabel,
      histB.fuelLabel,
      histC ? histC.fuelLabel : null
    );

    var ensureChart =
      typeof b.ensureChartJs === 'function'
        ? b.ensureChartJs
        : function () {
            return Promise.resolve();
          };
    ensureChart()
      .then(function () {
        paintCompareChart(merged, histA.label, histB.label, histC ? histC.label : null);
        scheduleCompareChartResize();
      })
      .catch(function () {});
  }

  function fillCompareFuelsSkeleton(tbody, count) {
    if (!tbody) return;
    var n = typeof count === 'number' && count > 0 ? count : 6;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < n; i++) {
      var tr = document.createElement('tr');
      tr.className = 'app-home-row app-home-row--skeleton';
      tr.setAttribute('aria-hidden', 'true');
      tr.innerHTML =
        '<td class="app-home-td app-home-td--rank"><span class="ppx-skel-bar" style="width:14px"></span></td>' +
        '<td class="app-home-td app-home-td--name"><div class="app-home-region-cell"><span class="app-home-flag app-home-flag--skeleton" aria-hidden="true"></span><span class="ppx-skel-bar" style="width:55%"></span></div></td>' +
        '<td class="app-home-td app-home-td--price"><span class="ppx-skel-bar"></span></td>' +
        '<td class="app-home-td app-home-td--chg"><span class="ppx-skel-bar"></span></td>';
      frag.appendChild(tr);
    }
    tbody.replaceChildren(frag);
  }

  function renderCompareFuelList() {
    var section = document.getElementById('ppx-compare-fuels');
    var tbody = document.getElementById('ppx-compare-fuels-tbody');
    var emptyEl = document.getElementById('ppx-compare-fuels-empty');
    var tableOuter = section && section.querySelector('.ppx-compare-fuels-table-outer');
    if (!section || !tbody) return;

    if (!_state.sideA && !_state.sideB && !_state.sideC) {
      section.hidden = true;
      section.setAttribute('aria-hidden', 'true');
      tbody.replaceChildren();
      if (emptyEl) emptyEl.hidden = true;
      return;
    }

    var b = bridge();
    if (!b || typeof b.fuelListForLocations !== 'function') {
      section.hidden = true;
      section.setAttribute('aria-hidden', 'true');
      return;
    }

    var payload = b.fuelListForLocations(_state.sideA, _state.sideB, _state.sideC);
    var countryIds = payload.countryIds || [];
    var items = payload.items || [];
    var ready = payload.ready !== false;

    if (!countryIds.length) {
      section.hidden = true;
      section.setAttribute('aria-hidden', 'true');
      tbody.replaceChildren();
      return;
    }

    section.hidden = false;
    section.setAttribute('aria-hidden', 'false');

    if (!ready) {
      if (tableOuter) tableOuter.hidden = false;
      if (emptyEl) emptyEl.hidden = true;
      fillCompareFuelsSkeleton(tbody, 6);
      return;
    }

    tbody.replaceChildren();
    if (!items.length) {
      if (tableOuter) tableOuter.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (tableOuter) tableOuter.hidden = false;
    if (emptyEl) emptyEl.hidden = true;
    var frag = document.createDocumentFragment();
    items.forEach(function (node) {
      if (node) frag.appendChild(node);
    });
    tbody.appendChild(frag);
  }

  function buildRateLine(resolvedList) {
    if (!Array.isArray(resolvedList)) resolvedList = resolvedList ? [resolvedList] : [];
    var comps = resolvedList.filter(function (r) {
      return r && r.comparable && r.spotFormatted;
    });
    if (comps.length === 0) {
      return 'Pick markets to compare';
    }
    if (comps.length === 1) {
      var c = comps[0];
      var txt = c.spotFormatted;
      if (c.updatedMs) {
        var f = (typeof homeFreshness === 'function') ? homeFreshness(c.updatedMs) : null;
        if (f && f.band && f.band !== 'dead' && Number.isFinite(f.days)) {
          var label = f.days === 0 ? 'today' : f.days + 'd';
          txt += ' <span class="ppx-freshness ppx-freshness--' + f.band + '"> ' + label + '</span>';
        }
      }
      if (c.isSubsidized) {
        txt += ' ' + (typeof homeSubsidizedBadgeHtml === 'function' ? homeSubsidizedBadgeHtml(true) : '<span class="ppx-subsidized-badge ppx-subsidized-badge--compact" tabindex="0" title="Government subsidised — price not market-driven" aria-label="Subsidised"><span class="ppx-subsidized-badge__surface" aria-hidden="true"><span class="ppx-subsidized-badge__letter">S</span><span class="ppx-subsidized-badge__label">Subsidised</span></span></span>');
      }
      return txt;
    }
    return comps.map(function (c) {
      var txt = c.spotFormatted;
      if (c.updatedMs) {
        var f = (typeof homeFreshness === 'function') ? homeFreshness(c.updatedMs) : null;
        if (f && f.band && f.band !== 'dead' && Number.isFinite(f.days)) {
          var label = f.days === 0 ? 'today' : f.days + 'd';
          txt += ' <span class="ppx-freshness ppx-freshness--' + f.band + '"> ' + label + '</span>';
        }
      }
      if (c.isSubsidized) {
        txt += ' ' + (typeof homeSubsidizedBadgeHtml === 'function' ? homeSubsidizedBadgeHtml(true) : '<span class="ppx-subsidized-badge ppx-subsidized-badge--compact" tabindex="0" title="Government subsidised — price not market-driven" aria-label="Subsidised"><span class="ppx-subsidized-badge__surface" aria-hidden="true"><span class="ppx-subsidized-badge__letter">S</span><span class="ppx-subsidized-badge__label">Subsidised</span></span></span>');
      }
      return txt;
    }).join(' vs ') + ' <span class="ppx-compare-rate-dot" aria-hidden="true"></span>';
  }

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
    if (_state.sideA && _state.sideB) return;
    var b = bridge();
    if (!b) return;

    if (_state.sideA && !_state.sideB && typeof b.getContrastForLocation === 'function') {
      var fillB = b.getContrastForLocation(_state.sideA, _state.fuel);
      if (fillB) {
        _state.sideB = fillB;
        return;
      }
    }
    if (!_state.sideA && _state.sideB && typeof b.getContrastForLocation === 'function') {
      var fillA = b.getContrastForLocation(_state.sideB, _state.fuel);
      if (fillA) {
        _state.sideA = fillA;
        return;
      }
    }
    if (_compareInitializedFromUrl) return;

    if (typeof b.getDefaultPair !== 'function') return;
    var pair = b.getDefaultPair(_state.fuel);
    if (!pair) return;
    _state.sideA = _state.sideA || pair.sideA;
    _state.sideB = _state.sideB || pair.sideB;
    // Never auto-add sideC on initial load — third is opt-in only.
  }

  function tryApplyCompareDefaults() {
    applyDefaultsIfNeeded();
    renderCompare();
  }

  function isThirdEnabled() {
    return 'sideC' in _state;
  }

  function addThirdMarket() {
    if (isThirdEnabled()) return;
    _state.sideC = null;
    var b = bridge();
    if (b && typeof b.pickAdditionalLocation === 'function') {
      try {
        var third = b.pickAdditionalLocation(_state.sideA, _state.sideB, _state.fuel);
        if (third) _state.sideC = third;
      } catch (_) {}
    }
    _compareUserPicked = true;
    renderCompare();
  }

  function removeThirdMarket() {
    if (!isThirdEnabled()) return;
    delete _state.sideC;
    renderCompare();
  }

  function renderCompare() {
    if (!isComparePage()) return;
    var b = bridge();
    if (!b) return;

    var rateLineEl = document.getElementById('ppx-compare-rate-line');
    var rateMetaEl = document.getElementById('ppx-compare-rate-meta');

    var resolvedA = _state.sideA ? b.resolveSide(_state.sideA, _state.fuel) : { comparable: false, label: 'Choose market' };
    var resolvedB = _state.sideB ? b.resolveSide(_state.sideB, _state.fuel) : { comparable: false, label: 'Choose market' };
    var resolvedC = 'sideC' in _state && _state.sideC ? b.resolveSide(_state.sideC, _state.fuel) : null;

    setPicker('A', resolvedA, _state.sideA);
    setPicker('B', resolvedB, _state.sideB);
    setPicker('C', resolvedC, _state.sideC);

    // Manage third picker + add affordance visibility
    var cBtn = document.getElementById('ppx-compare-side-c');
    var addBtn = document.getElementById('ppx-compare-add-third');
    var pickersWrap = document.querySelector('.ppx-compare-pickers');
    var thirdEnabled = 'sideC' in _state;
    if (cBtn) cBtn.hidden = !thirdEnabled;
    if (addBtn) addBtn.hidden = thirdEnabled;
    if (pickersWrap) {
      if (thirdEnabled) pickersWrap.classList.add('has-third');
      else pickersWrap.classList.remove('has-third');
    }

    if (rateLineEl) {
      var rateSides = [resolvedA, resolvedB, resolvedC].filter(Boolean);
      rateLineEl.innerHTML = buildRateLine(rateSides);
    }
    if (rateMetaEl) {
      var fuelLabel = FUEL_LABELS[_state.fuel] || 'Regular';
      rateMetaEl.textContent = fuelLabel + ' · USD-normalized comparison';
    }

    syncUrl();
    renderCompareHistory();
    renderCompareFuelList();
  }

  function openComparePicker(side) {
    var sideKey = side === 'C' ? 'C' : side === 'B' ? 'B' : 'A';
    window.ppxComparePickerSide = sideKey;
    window.ppxCompareFuelPreset = _state.fuel;
    var suf = sideKey === 'C' ? 'c' : sideKey === 'B' ? 'b' : 'a';
    window.ppxRegionSearchReturnFocus = document.getElementById('ppx-compare-side-' + suf);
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
      if (window.ppxComparePickerSide === 'C') _state.sideC = locId;
      else if (window.ppxComparePickerSide === 'B') _state.sideB = locId;
      else _state.sideA = locId;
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
        fuel: params.get('fuel'),
      });
      if (!parsed.valid) return false;
      if (parsed.sideA) _state.sideA = parsed.sideA;
      if (parsed.sideB) _state.sideB = parsed.sideB;
      if (parsed.sideC) _state.sideC = parsed.sideC;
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
    if (!_state.sideA || !_state.sideB) tryApplyCompareDefaults();
  };
  window.ppxCompareCloseIfOpen = function () {};

  document.addEventListener('DOMContentLoaded', function () {
    if (!isComparePage()) return;
    wireComparePageOnce();
    _compareInitializedFromUrl = applyQueryToState();
    renderCompare();
  });
})();
