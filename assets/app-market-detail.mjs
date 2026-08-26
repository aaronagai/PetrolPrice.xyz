/**
 * Shared market-detail pull-up card (petrol, electricity, later energy pages).
 *
 * New energy pages pass `{ title, subtitle, series, unit, currency }` to
 * `mountMarketDetail(sheet).open(payload)` and get this card: the same Chart.js
 * scales petrol uses (no y-axis labels, no horizontal grid), NumberFlow on the
 * settled big price, and the in-house digit-roll while the pointer inspects
 * history (hover or pointer-down — not only on release). A subtitle that is
 * never replaced with a hovered date. The date follows the crosshair on the
 * x-follow label only.
 *
 * Petrol's dashboard still owns fuel-only extras (forecast, My Car, grade chips)
 * in `app-home-core.js`. Chart scale options live here so those extras cannot
 * fork a second sparkline — `homeDetailUpdateChart` reads `detailChartScaleOptions`.
 */

const CHART_JS_SRC = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js';
const DIGIT_RE = /[0-9]/;
const RANGE_DAYS = { '1w': 7, '1m': 30, '1y': 365, '5y': 1825 };
const TREND_UP = '#dc2626';
const TREND_DOWN = '#16a34a';
const TREND_FLAT = '#9ca3af';

let chartJsPromise = null;

function cssVar(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback || '';
  } catch (_) {
    return fallback || '';
  }
}

function withAlpha(color, a) {
  if (!color) return color;
  const s = String(color).trim();
  if (/^rgba?\(/i.test(s)) {
    return s.replace(/^rgba?\(([^)]+)\)/i, (_, inner) => {
      const parts = inner.split(',').map((p) => p.trim());
      return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${a})`;
    });
  }
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (!m) return color;
  let hex = m[1];
  if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function prefersReducedMotion() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (_) {
    return false;
  }
}

/** Territory · class · currency. The hovered date lives on the x-follow label, never here. */
export function chartHeaderSubtitle(parts) {
  return (Array.isArray(parts) ? parts.filter(Boolean) : []).join(' · ');
}

export function detailChartScaleOptions(opts) {
  const o = opts || {};
  const tickColor = o.tickColor || cssVar('--chart-tick', 'rgba(0,0,0,0.45)');
  const yTickColor = o.yTickColor || cssVar('--chart-tick-muted', 'rgba(0,0,0,0.32)');
  const yGridColor = o.yGridColor || cssVar('--chart-grid-muted', 'rgba(0,0,0,0.035)');
  const fmtShortDate = typeof o.fmtShortDate === 'function' ? o.fmtShortDate : function (v) { return v; };
  const yTickCallback = typeof o.yTickCallback === 'function' ? o.yTickCallback : function (v) { return v; };
  return {
    x: {
      border: { display: false },
      grid: { display: false },
      ticks: {
        display: false,
        color: tickColor,
        autoSkip: true,
        maxTicksLimit: 7,
        callback: function (value) {
          const label = typeof this.getLabelForValue === 'function' ? this.getLabelForValue(value) : value;
          return fmtShortDate(label);
        },
      },
    },
    y: {
      display: false,
      border: { display: false },
      suggestedMin: o.suggestedMin,
      suggestedMax: o.suggestedMax,
      grid: { display: false, color: yGridColor, lineWidth: 1 },
      ticks: {
        display: false,
        color: yTickColor,
        font: { size: 11 },
        maxTicksLimit: 4,
        callback: yTickCallback,
      },
    },
  };
}

function ensureChartJs() {
  if (typeof window !== 'undefined' && typeof window.Chart !== 'undefined') {
    return Promise.resolve(window.Chart);
  }
  if (!chartJsPromise) {
    chartJsPromise = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = CHART_JS_SRC;
      s.onload = function () { resolve(window.Chart); };
      s.onerror = function () { reject(new Error('chart.js')); };
      document.head.appendChild(s);
    });
  }
  return chartJsPromise;
}

function nfReady() {
  try {
    return !!(window.customElements && customElements.get('number-flow'));
  } catch (_) {
    return false;
  }
}

function cancelDigitFinalize(el) {
  if (!el) return;
  if (el._ppxDigitFinalizeTimer) {
    clearTimeout(el._ppxDigitFinalizeTimer);
    el._ppxDigitFinalizeTimer = null;
  }
  el._ppxDigitTargetText = null;
}

function renderDigitSpans(el, prevText, newText, opts) {
  const chars = newText.split('');
  const aligned = prevText.length === chars.length;
  const scrubbing = !!(opts && opts.scrubbing);
  const dirY = opts && opts.dirY === -1 ? -1 : 1;
  const blurPx = opts && Number.isFinite(opts.blurPx) ? opts.blurPx : 2;
  const frag = document.createDocumentFragment();
  for (let ci = 0; ci < chars.length; ci++) {
    const ch = chars[ci];
    const prevCh = aligned ? prevText[ci] : null;
    const changed = !aligned || prevCh !== ch;
    if (changed && aligned && DIGIT_RE.test(ch) && prevCh != null && DIGIT_RE.test(prevCh)) {
      const wrap = document.createElement('span');
      wrap.className = 't-digit-roll';
      const sizeSpan = document.createElement('span');
      sizeSpan.className = 't-digit-roll-size';
      sizeSpan.setAttribute('aria-hidden', 'true');
      sizeSpan.textContent = ch;
      const oldSpan = document.createElement('span');
      oldSpan.className = 't-digit-roll-old';
      oldSpan.textContent = prevCh;
      oldSpan.style.setProperty('--digit-roll-exit-y', (dirY >= 0 ? -100 : 100) + '%');
      oldSpan.style.setProperty('--digit-roll-blur', (blurPx * 1.5).toFixed(1) + 'px');
      const newSpan = document.createElement('span');
      newSpan.className = 't-digit-roll-new';
      newSpan.textContent = ch;
      newSpan.style.setProperty('--digit-roll-enter-y', (dirY >= 0 ? 100 : -100) + '%');
      newSpan.style.setProperty('--digit-roll-blur', (blurPx * 1.5).toFixed(1) + 'px');
      wrap.appendChild(sizeSpan);
      wrap.appendChild(oldSpan);
      wrap.appendChild(newSpan);
      frag.appendChild(wrap);
    } else {
      const spanEl = document.createElement('span');
      spanEl.className = changed ? 't-digit' : 't-digit-static';
      spanEl.textContent = ch;
      if (changed) {
        spanEl.style.setProperty('--digit-pop-y', (8 * dirY) + 'px');
        spanEl.style.setProperty('--digit-pop-blur', blurPx.toFixed(1) + 'px');
      }
      if (changed && !scrubbing) {
        if (ci === chars.length - 2) spanEl.dataset.stagger = '1';
        else if (ci === chars.length - 1) spanEl.dataset.stagger = '2';
      }
      frag.appendChild(spanEl);
    }
  }
  el.replaceChildren(frag);
  el._ppxDigitTargetText = newText;
  if (el._ppxDigitFinalizeTimer) clearTimeout(el._ppxDigitFinalizeTimer);
  const finalizeDur = opts && Number.isFinite(opts.durationMs) ? opts.durationMs : 500;
  el._ppxDigitFinalizeTimer = setTimeout(function () {
    el._ppxDigitFinalizeTimer = null;
    if (el._ppxDigitTargetText !== newText) return;
    el.classList.remove('is-animating');
    el.textContent = newText;
  }, finalizeDur + 260);
}

function bigPriceLayers(el) {
  let layers = el._ppxBigLayers;
  if (layers && layers.nf.parentNode === el && layers.roll.parentNode === el) return layers;
  el.textContent = '';
  const nf = document.createElement('number-flow');
  nf.className = 'app-home-bigprice-nf';
  const roll = document.createElement('span');
  roll.className = 'app-home-bigprice-roll';
  roll.hidden = true;
  el.appendChild(nf);
  el.appendChild(roll);
  layers = { nf: nf, roll: roll };
  el._ppxBigLayers = layers;
  return layers;
}

function formatGrouped(value, decimals) {
  const dec = Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2;
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
    useGrouping: true,
  });
}

export function formatDetailPrice(value, currency, decimals) {
  if (!Number.isFinite(value)) return '—';
  const prefix = currency ? String(currency) + ' ' : '';
  return prefix + formatGrouped(value, decimals);
}

function resetPriceAnimState(el) {
  if (!el) return;
  cancelDigitFinalize(el);
  try { delete el.dataset.ppxPriceInit; } catch (_) {}
  try { delete el.dataset.ppxPriceLast; } catch (_) {}
  try { delete el.dataset.ppxPriceText; } catch (_) {}
  el._ppxBigLayers = null;
}

export function applyBigPrice(el, raw, opts) {
  if (!el) return;
  const o = opts || {};
  const x = typeof raw === 'number' ? raw : parseFloat(String(raw == null ? '' : raw).replace(/,/g, '').trim());
  const currency = o.currency || '';
  const dec = Number.isFinite(o.decimals) && o.decimals >= 0 ? Math.min(20, Math.floor(o.decimals)) : 2;
  const prefix = currency ? String(currency) + ' ' : '';

  if (!Number.isFinite(x)) {
    resetPriceAnimState(el);
    el.textContent = '—';
    return;
  }

  const targetText = formatDetailPrice(x, currency, dec);
  const reduced = prefersReducedMotion();
  const initOn = el.dataset && el.dataset.ppxPriceInit === '1';
  const last = parseFloat(String(el.dataset && el.dataset.ppxPriceLast ? el.dataset.ppxPriceLast : '').trim());
  const hasLast = Number.isFinite(last);
  const changed = hasLast && Math.abs(x - last) >= 1e-9;
  const prevText = String((el.dataset && el.dataset.ppxPriceText) || el.textContent || '');

  try { el.dataset.ppxPriceInit = '1'; } catch (_) {}
  try { el.dataset.ppxPriceLast = String(x); } catch (_) {}
  try { el.dataset.ppxPriceText = targetText; } catch (_) {}

  if (!nfReady()) {
    applyBigPriceRoll(el, x, targetText, {
      scrub: o.scrub,
      extraBlurPx: o.extraBlurPx,
      durationMs: o.durationMs,
      animate: o.animate,
      initOn: initOn,
      hasLast: hasLast,
      changed: changed,
      last: last,
      reduced: reduced,
      prevText: prevText,
    });
    return;
  }

  const layers = bigPriceLayers(el);
  const nf = layers.nf;
  const roll = layers.roll;

  if (o.scrub) {
    /* Keep NumberFlow's internal value on the hovered price so pointer-up
       can NumberFlow-animate back to idle. Do that while the host is hidden —
       NumberFlow's WAAPI path is what we are opting out of for the live scrub. */
    nf.hidden = true;
    try {
      nf.animated = false;
      nf.update(x);
    } catch (_) {}
    const prevTextS = String(roll.dataset.ppxRollText || roll.textContent || '');
    const wasHidden = !!roll.hidden;
    if (wasHidden && prevTextS && !String(roll.textContent || '').trim()) {
      roll.textContent = prevTextS;
    }
    roll.hidden = false;
    if (wasHidden) void roll.offsetWidth;
    const popDurS = Number.isFinite(o.durationMs)
      ? Math.max(120, Math.min(500, Math.floor(o.durationMs)))
      : 340;
    if (!initOn || reduced || !hasLast || !changed) {
      cancelDigitFinalize(roll);
      roll.className = 'app-home-bigprice-roll';
      roll.textContent = targetText;
      try { roll.dataset.ppxRollText = targetText; } catch (_) {}
      return;
    }
    roll.className = 'app-home-bigprice-roll t-digit-group is-animating';
    roll.style.setProperty('--digit-dur', popDurS + 'ms');
    const extraBlurS = Number.isFinite(o.extraBlurPx) ? o.extraBlurPx : 0;
    renderDigitSpans(roll, prevTextS, targetText, {
      scrubbing: true,
      durationMs: popDurS,
      dirY: x >= last ? 1 : -1,
      blurPx: extraBlurS > 0.05 ? 2 + extraBlurS : 2,
    });
    try { roll.dataset.ppxRollText = targetText; } catch (_) {}
    return;
  }

  cancelDigitFinalize(roll);
  try { roll.dataset.ppxRollText = targetText; } catch (_) {}
  roll.hidden = true;
  nf.hidden = false;
  nf.numberPrefix = prefix;
  nf.numberSuffix = '';
  nf.locales = 'en-US';
  nf.format = {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
    useGrouping: true,
  };
  nf.animated = !!(initOn && changed && !reduced && o.animate !== false);
  nf.update(x);
}

function applyBigPriceRoll(el, x, targetText, state) {
  if (!state.initOn || state.reduced || state.animate === false || !state.hasLast) {
    cancelDigitFinalize(el);
    el.classList.remove('is-animating');
    el.textContent = targetText;
    return;
  }
  if (!state.changed) {
    if (String(el.dataset.ppxPriceText || '') !== targetText) {
      cancelDigitFinalize(el);
      el.classList.remove('is-animating');
      el.textContent = targetText;
    }
    return;
  }
  const prevText = String(state.prevText || el.textContent || '');
  const popDur = Number.isFinite(state.durationMs)
    ? Math.max(120, Math.min(500, Math.floor(state.durationMs)))
    : 340;
  el.classList.add('t-digit-group', 'is-animating');
  el.style.setProperty('--digit-dur', popDur + 'ms');
  const extraBlur = Number.isFinite(state.extraBlurPx) ? state.extraBlurPx : 0;
  renderDigitSpans(el, prevText, targetText, {
    scrubbing: !!state.scrub,
    durationMs: popDur,
    dirY: x >= state.last ? 1 : -1,
    blurPx: extraBlur > 0.05 ? 2 + extraBlur : 2,
  });
}

function formatDelta(cur, prev, currency, decimals) {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || Math.abs(prev) < 1e-12) {
    return { text: '—', dir: 'flat' };
  }
  const dRaw = cur - prev;
  if (Math.abs(dRaw) < 1e-12) return { text: '—', dir: 'flat' };
  const pct = (dRaw / prev) * 100;
  const up = dRaw > 0;
  const dec = Number.isFinite(decimals) && decimals >= 0 ? decimals : 2;
  const unit = currency ? String(currency) + ' ' : '';
  const mag = formatGrouped(Math.abs(dRaw), dec);
  const pctStr = Math.abs(pct).toFixed(2);
  return {
    dir: up ? 'up' : 'down',
    text: (up ? '↑' : '↓') + ' ' + unit + mag + ' (' + (up ? '+' : '-') + pctStr + '%)',
  };
}

function paintDelta(el, delta) {
  if (!el) return;
  const dir = delta && delta.dir ? delta.dir : 'flat';
  el.classList.toggle('is-up', dir === 'up');
  el.classList.toggle('is-down', dir === 'down');
  el.textContent = (delta && delta.text) || '—';
}

function fmtDateLabel(iso) {
  try {
    const raw = String(iso || '').slice(0, 10);
    const t = Date.parse(raw + 'T00:00:00Z');
    if (!Number.isFinite(t)) return String(iso || '');
    return new Date(t).toLocaleDateString('en-US-u-nu-latn', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  } catch (_) {
    return String(iso || '');
  }
}

function fmtShortDate(raw) {
  try {
    const t = Date.parse(String(raw).slice(0, 10) + 'T00:00:00Z');
    if (!Number.isFinite(t)) return String(raw == null ? '' : raw);
    return new Date(t).toLocaleDateString('en-US-u-nu-latn', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  } catch (_) {
    return String(raw == null ? '' : raw);
  }
}

function sliceSeries(points, range) {
  if (!points || !points.length) return [];
  const days = RANGE_DAYS[range] || 30;
  const last = points[points.length - 1];
  const endMs = Date.parse(String(last.date).slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(endMs)) return points.slice();
  const cut = endMs - days * 86400000;
  return points.filter(function (p) {
    const t = Date.parse(String(p.date).slice(0, 10) + 'T00:00:00Z');
    return Number.isFinite(t) && t >= cut && Number.isFinite(p.value);
  });
}

function visibleRanges(points) {
  const all = ['1w', '1m', '1y', '5y'];
  const out = [];
  for (let i = 0; i < all.length; i++) {
    if (sliceSeries(points, all[i]).length >= 2) out.push(all[i]);
  }
  if (!out.length && points && points.length >= 2) out.push('5y');
  return out;
}

function trendStroke(data) {
  let first = null;
  let last = null;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (v == null || !Number.isFinite(v)) continue;
    if (first === null) first = v;
    last = v;
  }
  if (first === null || last === null || Math.abs(last - first) < 1e-12) return TREND_FLAT;
  return last > first ? TREND_UP : TREND_DOWN;
}

function suggestedBand(data) {
  const plotted = data.filter(function (v) { return typeof v === 'number' && Number.isFinite(v); });
  if (!plotted.length) return { min: undefined, max: undefined };
  const dataMin = Math.min.apply(null, plotted);
  const dataMax = Math.max.apply(null, plotted);
  const spread = dataMax - dataMin;
  const mid = (dataMax + dataMin) / 2;
  if (spread <= Math.abs(mid) * 0.002) {
    const halfBand = Math.max(Math.abs(mid) * 0.08, 0.01);
    return { min: mid - halfBand, max: mid + halfBand };
  }
  return { min: undefined, max: undefined };
}

function pointStyle(data) {
  let n = 0;
  for (let i = 0; i < data.length; i++) {
    if (typeof data[i] === 'number' && Number.isFinite(data[i])) n++;
  }
  if (n === 0) return { pointRadius: 0, showLine: false, fill: false };
  if (n === 1) return { pointRadius: 5, showLine: true, fill: true };
  if (n === 2) return { pointRadius: 3, showLine: true, fill: true };
  return { pointRadius: 0, showLine: true, fill: true };
}

const emptyChartPlugin = {
  id: 'ppxMarketDetailEmpty',
  afterDraw: function (chart) {
    try {
      const msg = chart && chart.$ppxEmptyMessage;
      if (!msg) return;
      const c = chart.ctx;
      const area = chart.chartArea;
      if (!c || !area) return;
      c.save();
      c.fillStyle = cssVar('--chart-tick-muted', 'rgba(0,0,0,0.45)');
      c.font = '12px system-ui, -apple-system, Segoe UI, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(msg), (area.left + area.right) / 2, (area.top + area.bottom) / 2);
      c.restore();
    } catch (_) {}
  },
};

function makeCrosshairPlugin() {
  return {
    id: 'ppxMarketDetailCrosshair',
    _wm: typeof WeakMap !== 'undefined' ? new WeakMap() : null,
    _getState: function (chart) {
      if (this._wm) {
        let s = this._wm.get(chart);
        if (!s) {
          s = { orig: null, animUntil: 0, raf: 0, lastIndex: null, lastIndexAt: 0, revealRaf: 0 };
          this._wm.set(chart, s);
        }
        return s;
      }
      chart.__ppxMarketDetailCrosshairState = chart.__ppxMarketDetailCrosshairState || {
        orig: null, animUntil: 0, raf: 0, lastIndex: null, lastIndexAt: 0, revealRaf: 0,
      };
      return chart.__ppxMarketDetailCrosshairState;
    },
    _runReveal: function (chart, st, opts) {
      if (st.revealRaf) {
        try { cancelAnimationFrame(st.revealRaf); } catch (_) {}
        st.revealRaf = 0;
      }
      if (opts && opts.reducedMotion) {
        chart.$ppxRevealProgress = 1;
        return;
      }
      const duration = (opts && opts.duration) || 650;
      const start = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      chart.$ppxRevealProgress = 0;
      const step = function () {
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const t = Math.max(0, Math.min(1, (now - start) / duration));
        chart.$ppxRevealProgress = 1 - Math.pow(1 - t, 4);
        try { chart.draw(); } catch (_) {}
        if (t < 1) st.revealRaf = requestAnimationFrame(step);
        else {
          st.revealRaf = 0;
          chart.$ppxRevealProgress = 1;
        }
      };
      st.revealRaf = requestAnimationFrame(step);
    },
    startReveal: function (chart, opts) {
      try {
        if (!chart) return;
        this._runReveal(chart, this._getState(chart), opts);
      } catch (_) {}
    },
    _hasActive: function (chart) {
      try {
        const actives = typeof chart.getActiveElements === 'function' ? chart.getActiveElements() : [];
        return !!(actives && actives.length && actives[0] && actives[0].element);
      } catch (_) {
        return false;
      }
    },
    _activeEl: function (chart) {
      try {
        const actives = typeof chart.getActiveElements === 'function' ? chart.getActiveElements() : [];
        return actives && actives[0] ? actives[0] : null;
      } catch (_) {
        return null;
      }
    },
    _splitX: function (chart, area, snappedX) {
      const raw = chart && chart.$ppxScrubCursorX;
      const x = Number.isFinite(raw) ? raw : snappedX;
      if (!Number.isFinite(x)) return null;
      return Math.max(area.left, Math.min(area.right, x));
    },
    _mkFill: function (ctx, top, bottom, stroke, alphaTop, alphaBottom) {
      try {
        const t = Number(top);
        const b = Number(bottom);
        if (!Number.isFinite(t) || !Number.isFinite(b) || b <= t) return withAlpha(stroke, alphaTop || 0.12);
        const g = ctx.createLinearGradient(0, t, 0, b);
        g.addColorStop(0, withAlpha(stroke, alphaTop));
        g.addColorStop(1, withAlpha(stroke, alphaBottom != null ? alphaBottom : 0));
        return g;
      } catch (_) {
        return withAlpha(stroke, alphaTop || 0.12);
      }
    },
    _strokeColor: function (ds) {
      return String((ds && ds.borderColor) || TREND_DOWN);
    },
    _parseRgbTriplet: function (color) {
      if (!color) return null;
      const s = String(color).trim();
      const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
      if (m) return [+m[1], +m[2], +m[3]];
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) {
        const hex = s.slice(1);
        const full = hex.length === 3 ? hex.split('').map(function (ch) { return ch + ch; }).join('') : hex;
        return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
      }
      return null;
    },
    _prefersDarkScheme: function () {
      try {
        if (typeof window !== 'undefined' && typeof window.ppxResolvedTheme === 'function') {
          return window.ppxResolvedTheme() === 'dark';
        }
        /* An explicit data-theme on <html> settles it before the device does. The
           dashboard loads utils.js and is handled above; /electricity does not, and
           it is pinned light — without this the chart strokes would still darken on
           a dark OS while the page around them stayed white. */
        const pinned = typeof document !== 'undefined' &&
          document.documentElement.getAttribute('data-theme');
        if (pinned === 'light' || pinned === 'dark') return pinned === 'dark';
        return !!(typeof window !== 'undefined' && window.matchMedia &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      } catch (_) {
        return false;
      }
    },
    _inactiveStrokeColor: function (stroke) {
      const rgb = this._parseRgbTriplet(stroke);
      if (!rgb) return stroke;
      const g = this._prefersDarkScheme() ? 100 : 180;
      const t = 0.6;
      return 'rgb(' +
        Math.round(rgb[0] + (g - rgb[0]) * t) + ',' +
        Math.round(rgb[1] + (g - rgb[1]) * t) + ',' +
        Math.round(rgb[2] + (g - rgb[2]) * t) + ')';
    },
    _applyRoundLineStyle: function (ctx, ds) {
      if (ds) {
        ds.borderCapStyle = 'round';
        ds.borderJoinStyle = 'round';
      }
      if (ctx) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
    },
    _fillStops: function (kind) {
      const isInactive = kind === 'inactive';
      const top = parseFloat(cssVar(isInactive ? '--chart-inactive-fill-top' : '--chart-active-fill-top', isInactive ? '0.10' : '0.35'));
      const bottom = parseFloat(cssVar(isInactive ? '--chart-inactive-fill-bottom' : '--chart-active-fill-bottom', '0.0'));
      return {
        top: Number.isFinite(top) ? top : (isInactive ? 0.10 : 0.35),
        bottom: Number.isFinite(bottom) ? bottom : 0,
      };
    },
    _applyAreaFill: function (chart, ds, stroke, kind) {
      if (!chart || !ds || ds.fill === false) return;
      const area = chart.chartArea;
      const ctx = chart.ctx;
      if (!area || !ctx) return;
      const stops = this._fillStops(kind);
      ds.backgroundColor = this._mkFill(ctx, area.top, area.bottom, stroke, stops.top, stops.bottom);
    },
    _drawLineStroke: function (chart, meta, controller) {
      const ctx = chart && chart.ctx;
      const ds = chart && chart.data && chart.data.datasets && meta && meta.index != null
        ? chart.data.datasets[meta.index]
        : null;
      if (!ctx || !controller || !ds || typeof controller.draw !== 'function') return;
      const savedFill = ds.fill;
      const savedBg = ds.backgroundColor;
      try {
        ds.fill = false;
        ds.backgroundColor = 'transparent';
        this._applyRoundLineStyle(ctx, ds);
        controller.draw();
      } finally {
        ds.fill = savedFill;
        ds.backgroundColor = savedBg;
      }
    },
    _drawFillThenLine: function (chart, meta, controller, stroke, fillKind, lineAlpha) {
      const ctx = chart && chart.ctx;
      const ds = chart && chart.data && chart.data.datasets && meta && meta.index != null
        ? chart.data.datasets[meta.index]
        : null;
      if (!ctx || !controller || !ds) return;
      if (Number.isFinite(lineAlpha)) {
        try { ctx.globalAlpha = lineAlpha; } catch (_) {}
      }
      this._applyRoundLineStyle(ctx, ds);
      if (fillKind) this._applyAreaFill(chart, ds, stroke, fillKind);
      try {
        const line = meta && meta.dataset;
        if (line && line.options && ds) line.options.backgroundColor = ds.backgroundColor;
      } catch (_) {}
      this._drawLineStroke(chart, meta, controller);
      try { ctx.globalAlpha = 1; } catch (_) {}
    },
    beforeDatasetDraw: function (chart, args) {
      try {
        if (!chart || !args || args.index !== 0) return;
        const ds = chart.data && chart.data.datasets && chart.data.datasets[0];
        if (!ds || !ds.showLine) return;
        args.cancel = true;
      } catch (_) {}
    },
    beforeDatasetsDraw: function (chart) {
      try {
        if (!chart) return;
        const area = chart.chartArea;
        if (!area) return;
        const ds = chart.data && chart.data.datasets && chart.data.datasets[0];
        if (!ds) return;
        const ctx = chart.ctx;
        if (!ctx) return;
        if (!this._hasActive(chart)) {
          this._applyRoundLineStyle(ctx, ds);
          this._applyAreaFill(chart, ds, this._strokeColor(ds), 'active');
        }
      } catch (_) {}
    },
    afterDatasetsDraw: function (chart) {
      try {
        if (!chart) return;
        const area = chart.chartArea;
        if (!area) return;
        const ctx = chart.ctx;
        if (!ctx) return;
        const ds = chart.data && chart.data.datasets && chart.data.datasets[0];
        if (!ds) return;
        const meta = typeof chart.getDatasetMeta === 'function' ? chart.getDatasetMeta(0) : null;
        const controller = meta && meta.controller ? meta.controller : null;
        if (!controller || typeof controller.draw !== 'function') return;
        const h = area.bottom - area.top;
        if (!Number.isFinite(h) || h <= 0) return;

        if (!this._hasActive(chart)) {
          if (!ds.showLine) return;
          const idleStroke = this._strokeColor(ds);
          this._applyRoundLineStyle(ctx, ds);
          const reveal = chart.$ppxRevealProgress;
          if (Number.isFinite(reveal) && reveal < 1) {
            const revealX = area.left + (area.right - area.left) * Math.max(0, reveal);
            ctx.save();
            ctx.beginPath();
            ctx.rect(area.left, area.top, Math.max(0, revealX - area.left), h);
            ctx.clip();
            this._drawFillThenLine(chart, meta, controller, idleStroke, 'active', 1);
            ctx.restore();
          } else {
            this._drawFillThenLine(chart, meta, controller, idleStroke, 'active', 1);
          }
          return;
        }

        const a = this._activeEl(chart);
        if (!a || !a.element) return;
        const el = a.element;
        const dotX = el.x;
        const y = el.y;
        if (!Number.isFinite(dotX) || !Number.isFinite(y)) return;
        const splitX = this._splitX(chart, area, dotX);
        if (!Number.isFinite(splitX)) return;

        let inactiveAlpha = parseFloat(cssVar('--chart-inactive-alpha', '0.25'));
        if (!Number.isFinite(inactiveAlpha)) inactiveAlpha = 0.25;
        inactiveAlpha = Math.max(0.12, Math.min(0.45, inactiveAlpha));
        const stroke = this._strokeColor(ds);
        const inactiveStroke = this._inactiveStrokeColor(stroke);

        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, area.top, Math.max(0, area.right - splitX), h);
        ctx.clip();
        ds.borderColor = inactiveStroke;
        this._drawFillThenLine(chart, meta, controller, inactiveStroke, 'inactive', inactiveAlpha);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(area.left, area.top, Math.max(0, splitX - area.left), h);
        ctx.clip();
        ds.borderColor = stroke;
        this._drawFillThenLine(chart, meta, controller, stroke, 'active', 1);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.strokeStyle = cssVar('--chart-hover-line', cssVar('--chart-crosshair', 'rgba(0,0,0,0.14)'));
        let lineW = parseFloat(cssVar('--chart-hover-line-width', '0.75'));
        if (!Number.isFinite(lineW)) lineW = 0.75;
        ctx.lineWidth = Math.max(0.5, Math.min(1.25, lineW));
        let lineA = parseFloat(cssVar('--chart-hover-line-alpha', '0.08'));
        if (!Number.isFinite(lineA)) lineA = 0.08;
        ctx.globalAlpha = Math.min(1, Math.max(0.04, lineA));
        ctx.moveTo(splitX, area.top);
        ctx.lineTo(splitX, area.bottom);
        ctx.stroke();
        ctx.restore();

        const st = this._getState(chart);
        const idx = Number.isFinite(a.index) ? a.index : null;
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (idx != null && st.lastIndex !== idx) {
          st.lastIndex = idx;
          st.lastIndexAt = now;
          st.animUntil = now + 260;
        }
        let t = 0;
        if (st.lastIndexAt) t = Math.max(0, Math.min(1, (now - st.lastIndexAt) / 240));
        const ease = 1 - Math.pow(1 - t, 3);
        const r = 3.2 + 0.8 * (1 - ease);

        ctx.save();
        ctx.beginPath();
        ctx.fillStyle = stroke;
        ctx.globalAlpha = 1;
        ctx.arc(dotX, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.strokeStyle = cssVar('--chart-hover-dot-stroke', cssVar('--chart-crosshair-dot-stroke', 'rgba(255,255,255,0.9)'));
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.28;
        ctx.arc(dotX, y, r + 0.6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        if (st.animUntil && now < st.animUntil && !st.raf) {
          st.raf = requestAnimationFrame(function () {
            try { st.raf = 0; chart.draw(); } catch (_) { st.raf = 0; }
          });
        }
      } catch (_) {}
    },
  };
}

function eventCanvasX(ev, chart) {
  if (!ev || !chart) return null;
  try {
    const ChartLib = typeof window !== 'undefined' ? window.Chart : null;
    if (ChartLib && ChartLib.helpers && typeof ChartLib.helpers.getRelativePosition === 'function') {
      const pos = ChartLib.helpers.getRelativePosition(ev, chart);
      if (pos && Number.isFinite(pos.x)) return pos.x;
    }
  } catch (_) {}
  try {
    const canvas = chart.canvas;
    const area = chart.chartArea;
    if (!canvas || !area) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return null;
    const rx = (ev.clientX - rect.left) / rect.width;
    return area.left + rx * (area.right - area.left);
  } catch (_) {
    return null;
  }
}

function queryEls(sheet) {
  return {
    sheet: sheet,
    title: sheet.querySelector('.app-home-detail-chart-title'),
    sub: sheet.querySelector('.app-home-detail-chart-sub'),
    price: sheet.querySelector('.app-home-detail-chart-price'),
    delta: sheet.querySelector('.app-home-detail-chart-delta'),
    flag: sheet.querySelector('.app-home-detail-chart-title-row .app-home-flag'),
    canvas: sheet.querySelector('.chart-wrap canvas'),
    wrap: sheet.querySelector('.chart-wrap'),
    xfollow: sheet.querySelector('.app-home-detail-chart-xfollow'),
    tabs: sheet.querySelector('.app-home-detail-chart-tabs'),
  };
}

/**
 * Bind the petrol-identical chart + header onto an existing detail-sheet root.
 * The caller owns open/close/drag/share chrome; this owns the card internals.
 */
export function mountMarketDetail(sheet) {
  if (!sheet) throw new Error('mountMarketDetail: missing sheet');
  const els = queryEls(sheet);
  const plugin = makeCrosshairPlugin();
  const state = {
    payload: null,
    range: '1m',
    chart: null,
    sliced: [],
    idleValue: null,
    idleDelta: null,
    subtitle: '',
    scrubActive: false,
    scrubPointerId: null,
    scrubPointerType: null,
    scrubRaf: 0,
    pendingEv: null,
    lastIndex: null,
    lastMousePt: null,
    hoverOrigin: null,
    cursorX: null,
    lastSplitX: null,
    velX: null,
    velAt: null,
    blurPx: 0,
    resizeT: 0,
    bound: false,
  };

  function destroyChart() {
    if (state.chart) {
      try { state.chart.destroy(); } catch (_) {}
      state.chart = null;
    }
  }

  function setXFollow(xPx, text) {
    const el = els.xfollow;
    const chart = state.chart;
    if (!el) return;
    if (!text) {
      el.textContent = '';
      el.classList.remove('is-on');
      return;
    }
    el.textContent = String(text);
    el.classList.add('is-on');
    try {
      const area = chart && chart.chartArea;
      if (!area) return;
      const x = Number(xPx);
      if (!Number.isFinite(x)) return;
      const xc = Math.max(area.left + 10, Math.min(area.right - 10, x));
      el.style.left = xc + 'px';
      el.style.transform = 'translateX(-50%)';
    } catch (_) {}
  }

  function applyIdleHeader() {
    const p = state.payload;
    if (!p) return;
    if (els.sub) els.sub.textContent = state.subtitle;
    applyBigPrice(els.price, state.idleValue, {
      currency: p.currency,
      decimals: p.decimals,
    });
    paintDelta(els.delta, state.idleDelta);
    setXFollow(0, '');
  }

  function applyPoint(i, opts) {
    const p = state.payload;
    const pt = state.sliced[i];
    if (!p || !pt || !Number.isFinite(pt.value)) return;
    const base = state.sliced[0];
    const baseVal = base && Number.isFinite(base.value) ? base.value : pt.value;
    /* Always the in-house odometer while the pointer is inspecting history —
       desktop hover included. `scrubActive` is only pointer-down (capture /
       sheet-dismiss); gating the roll on it left hover on NumberFlow, which
       does not keep up with pointermove and only visibly spun on pointerup. */
    applyBigPrice(els.price, pt.value, {
      currency: p.currency,
      decimals: p.decimals,
      scrub: true,
      extraBlurPx: state.blurPx,
      durationMs: 150,
    });
    paintDelta(els.delta, formatDelta(pt.value, baseVal, p.currency, p.decimals));
    /* Subtitle stays territory · class · currency. Date is x-follow only. */
    const labelX = opts && Number.isFinite(opts.cursorX) ? opts.cursorX : null;
    try {
      const meta = state.chart && state.chart.getDatasetMeta && state.chart.getDatasetMeta(0);
      const elPt = meta && meta.data && meta.data[i];
      const x = labelX != null ? labelX : (elPt && Number.isFinite(elPt.x) ? elPt.x : 0);
      setXFollow(x, fmtDateLabel(pt.date));
    } catch (_) {
      setXFollow(0, fmtDateLabel(pt.date));
    }
  }

  function blurFromCursor(cursorX) {
    if (!Number.isFinite(cursorX)) return 0;
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    let blur = 0;
    if (Number.isFinite(state.velX) && Number.isFinite(state.velAt)) {
      const dt = Math.max(1, now - state.velAt);
      const dx = Math.abs(cursorX - state.velX);
      blur = Math.max(0, Math.min(6, (dx / dt - 0.15) * 3));
    }
    state.velX = cursorX;
    state.velAt = now;
    return blur;
  }

  function setActiveIndex(idx, opts) {
    if (!state.chart || !state.sliced.length) return;
    const i = Math.max(0, Math.min(state.sliced.length - 1, idx));
    const cursorX = opts && Number.isFinite(opts.cursorX) ? opts.cursorX : null;
    if (cursorX != null) {
      state.cursorX = cursorX;
      state.chart.$ppxScrubCursorX = cursorX;
    }
    const indexChanged = state.lastIndex !== i;
    const cursorChanged = cursorX != null && state.lastSplitX !== cursorX;
    if (!indexChanged && !cursorChanged) return;
    state.lastSplitX = cursorX;
    state.lastIndex = i;
    try {
      if (typeof state.chart.setActiveElements === 'function') {
        state.chart.setActiveElements([{ datasetIndex: 0, index: i }]);
      }
      state.chart.update('none');
    } catch (_) {}
    applyPoint(i, { cursorX: cursorX });
  }

  function scrubFromEvent(ev) {
    if (!state.chart || !ev) return;
    const cursorX = eventCanvasX(ev, state.chart);
    state.blurPx = blurFromCursor(cursorX);
    let idx = null;
    try {
      const hits = typeof state.chart.getElementsAtEventForMode === 'function'
        ? state.chart.getElementsAtEventForMode(ev, 'index', { intersect: false }, false)
        : [];
      if (hits && hits.length && hits[0] && Number.isFinite(hits[0].index)) idx = hits[0].index;
    } catch (_) {}
    if (idx == null) return;
    setActiveIndex(idx, { cursorX: cursorX });
  }

  function scrubEnd() {
    state.scrubActive = false;
    state.scrubPointerId = null;
    state.scrubPointerType = null;
    state.lastIndex = null;
    state.velX = null;
    state.velAt = null;
    state.blurPx = 0;
    if (state.scrubRaf) {
      cancelAnimationFrame(state.scrubRaf);
      state.scrubRaf = 0;
    }
    if (els.wrap) els.wrap.classList.remove('is-chart-scrubbing');
    if (state.chart) {
      try {
        state.chart.$ppxScrubCursorX = null;
        if (typeof state.chart.setActiveElements === 'function') state.chart.setActiveElements([]);
        state.chart.update('none');
      } catch (_) {}
    }
    state.cursorX = null;
    state.lastSplitX = null;
    applyIdleHeader();
  }

  function scheduleResize() {
    if (state.resizeT) window.clearTimeout(state.resizeT);
    state.resizeT = window.setTimeout(function () {
      state.resizeT = 0;
      try { if (state.chart) state.chart.resize(); } catch (_) {}
    }, 72);
  }

  function syncTabs() {
    const wrap = els.tabs;
    if (!wrap || !state.payload) return;
    const vis = visibleRanges(state.payload.series || []);
    if (vis.length && vis.indexOf(state.range) === -1) state.range = vis[0];
    const tabs = wrap.querySelectorAll('.app-home-detail-chart-tab');
    for (let i = 0; i < tabs.length; i++) {
      const r = tabs[i].getAttribute('data-range');
      const on = vis.indexOf(r) !== -1;
      tabs[i].hidden = !on;
      const active = r === state.range;
      tabs[i].classList.toggle('is-active', active);
      tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    const pill = wrap.querySelector('.app-home-detail-chart-tabs-pill');
    const activeBtn = wrap.querySelector('.app-home-detail-chart-tab[aria-selected="true"]');
    if (pill && activeBtn && activeBtn.offsetWidth) {
      const instant = !pill.dataset.ppxPlaced;
      if (instant) pill.style.transition = 'none';
      pill.style.width = activeBtn.offsetWidth + 'px';
      pill.style.height = activeBtn.offsetHeight + 'px';
      pill.style.top = activeBtn.offsetTop + 'px';
      pill.style.transform = 'translateX(' + activeBtn.offsetLeft + 'px)';
      if (instant) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }
      pill.dataset.ppxPlaced = '1';
    } else if (pill) {
      delete pill.dataset.ppxPlaced;
    }
  }

  function drawChart() {
    destroyChart();
    setXFollow(0, '');
    const cv = els.canvas;
    const p = state.payload;
    if (!cv || !p) return Promise.resolve();
    let sliced = sliceSeries(p.series || [], state.range);
    if (sliced.length < 2) sliced = (p.series || []).filter(function (pt) { return Number.isFinite(pt.value); });
    state.sliced = sliced;
    const idle = sliced.length ? sliced[sliced.length - 1].value : p.value;
    const first = sliced.length ? sliced[0].value : idle;
    state.idleValue = idle;
    state.idleDelta = formatDelta(idle, first, p.currency, p.decimals);
    applyIdleHeader();

    return ensureChartJs().then(function (Chart) {
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      if (sliced.length < 2) {
        state.chart = new Chart(ctx, {
          type: 'line',
          data: { labels: ['—'], datasets: [{ label: 'No data', data: [null], borderColor: cssVar('--chart-empty', '#d4d4d4'), showLine: false }] },
          plugins: [emptyChartPlugin],
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 14, bottom: 6, left: 0, right: 0 } },
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: detailChartScaleOptions({ fmtShortDate: fmtShortDate }),
          },
        });
        try { state.chart.$ppxEmptyMessage = 'No price history for this period'; } catch (_) {}
        scheduleResize();
        return;
      }
      const labels = sliced.map(function (pt) { return pt.date; });
      const data = sliced.map(function (pt) { return pt.value; });
      const stroke = trendStroke(data);
      const pt = pointStyle(data);
      const band = suggestedBand(data);
      const reduced = prefersReducedMotion();
      state.chart = new Chart(ctx, {
        type: 'line',
        data: {
          labels: labels,
          datasets: [{
            data: data,
            borderColor: stroke,
            backgroundColor: withAlpha(stroke, 0.35),
            borderWidth: 2,
            pointRadius: pt.pointRadius,
            pointBackgroundColor: stroke,
            pointBorderColor: stroke,
            showLine: pt.showLine,
            fill: pt.fill,
            borderCapStyle: pt.showLine ? 'round' : 'butt',
            borderJoinStyle: pt.showLine ? 'round' : 'miter',
            tension: pt.showLine ? 0.4 : 0,
            cubicInterpolationMode: pt.showLine ? 'monotone' : undefined,
            spanGaps: true,
          }],
        },
        plugins: [plugin],
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          layout: { padding: { top: 14, bottom: 6, left: 0, right: 0 } },
          interaction: { mode: 'index', intersect: false, axis: 'x' },
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
          scales: detailChartScaleOptions({
            fmtShortDate: fmtShortDate,
            suggestedMin: band.min,
            suggestedMax: band.max,
          }),
        },
      });
      plugin.startReveal(state.chart, { reducedMotion: reduced });
      scheduleResize();
    }).catch(function () { /* chart optional */ });
  }

  function bind() {
    if (state.bound) return;
    state.bound = true;
    window.addEventListener('pointermove', function (ev) {
      if (ev && ev.pointerType === 'mouse') {
        state.lastMousePt = { x: ev.clientX, y: ev.clientY };
      }
    }, { passive: true, capture: true });

    if (els.canvas) {
      els.canvas.addEventListener('pointerdown', function (ev) {
        if (!ev || (ev.button != null && ev.button !== 0)) return;
        if (!state.chart) return;
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        state.scrubActive = true;
        state.scrubPointerId = ev.pointerId;
        state.scrubPointerType = ev.pointerType || null;
        if (els.wrap) els.wrap.classList.add('is-chart-scrubbing');
        try { els.canvas.setPointerCapture(ev.pointerId); } catch (_) {}
        scrubFromEvent(ev);
      });
      els.canvas.addEventListener('pointermove', function (ev) {
        if (!state.chart) return;
        if (!state.scrubActive) {
          if (ev && ev.pointerType === 'mouse') {
            if (state.hoverOrigin) {
              if (
                Math.abs(ev.clientX - state.hoverOrigin.x) < 3 &&
                Math.abs(ev.clientY - state.hoverOrigin.y) < 3
              ) return;
              state.hoverOrigin = null;
            }
            state.pendingEv = ev;
            if (state.scrubRaf) return;
            state.scrubRaf = requestAnimationFrame(function () {
              state.scrubRaf = 0;
              scrubFromEvent(state.pendingEv);
            });
          }
          return;
        }
        if (state.scrubPointerId != null && ev.pointerId !== state.scrubPointerId) return;
        state.pendingEv = ev;
        if (state.scrubRaf) return;
        state.scrubRaf = requestAnimationFrame(function () {
          state.scrubRaf = 0;
          scrubFromEvent(state.pendingEv);
        });
      });
      const end = function (ev) {
        if (!state.scrubActive) {
          if (ev && ev.pointerType === 'mouse') scrubEnd();
          return;
        }
        if (state.scrubPointerId != null && ev && ev.pointerId !== state.scrubPointerId) return;
        try { if (ev) els.canvas.releasePointerCapture(ev.pointerId); } catch (_) {}
        scrubEnd();
      };
      els.canvas.addEventListener('pointerup', end);
      els.canvas.addEventListener('pointercancel', end);
      els.canvas.addEventListener('pointerleave', function (ev) {
        if (state.scrubActive) scrubEnd();
        else if (ev && ev.pointerType === 'mouse') scrubEnd();
      });
    }

    if (els.tabs) {
      els.tabs.addEventListener('click', function (ev) {
        const tab = ev.target && ev.target.closest && ev.target.closest('.app-home-detail-chart-tab');
        if (!tab || tab.hidden) return;
        const r = tab.getAttribute('data-range');
        if (!r || r === state.range) return;
        state.range = r;
        syncTabs();
        drawChart();
      });
    }
  }

  function open(payload) {
    bind();
    const series = Array.isArray(payload && payload.series) ? payload.series : [];
    const decimals = Number.isFinite(payload && payload.decimals)
      ? payload.decimals
      : (series.some(function (pt) { return Number.isFinite(pt.value) && Math.abs(pt.value) < 1; }) ? 3 : 2);
    state.payload = {
      title: payload && payload.title || '—',
      subtitle: payload && payload.subtitle || '',
      iso2: payload && payload.iso2 || '',
      series: series,
      currency: payload && payload.currency || '',
      decimals: decimals,
      unit: payload && payload.unit || '',
      value: payload && Number.isFinite(payload.value) ? payload.value : (series.length ? series[series.length - 1].value : NaN),
    };
    state.subtitle = state.payload.subtitle;
    state.range = '1m';
    state.hoverOrigin = state.lastMousePt ? { x: state.lastMousePt.x, y: state.lastMousePt.y } : null;
    if (els.title) els.title.textContent = state.payload.title;
    if (els.sub) els.sub.textContent = state.subtitle;
    if (els.flag) {
      if (state.payload.iso2) els.flag.className = 'app-home-flag fi fi-' + String(state.payload.iso2).toLowerCase();
      else els.flag.className = 'app-home-flag app-home-flag--placeholder';
    }
    resetPriceAnimState(els.price);
    if (els.tabs) {
      const pill = els.tabs.querySelector('.app-home-detail-chart-tabs-pill');
      if (pill) delete pill.dataset.ppxPlaced;
    }
    syncTabs();
    return drawChart();
  }

  function close() {
    scrubEnd();
    destroyChart();
    state.payload = null;
    state.sliced = [];
  }

  return {
    open: open,
    close: close,
    destroy: close,
    resize: scheduleResize,
    isScrubbing: function () { return state.scrubActive; },
    setRange: function (range) {
      if (!range || range === state.range) return;
      state.range = range;
      syncTabs();
      return drawChart();
    },
  };
}

const api = {
  mountMarketDetail: mountMarketDetail,
  detailChartScaleOptions: detailChartScaleOptions,
  chartHeaderSubtitle: chartHeaderSubtitle,
  applyBigPrice: applyBigPrice,
  formatDetailPrice: formatDetailPrice,
};

if (typeof window !== 'undefined') {
  window.PpxMarketDetail = api;
}

export default api;
