/**
 * Region list for search, USD helpers for highlights, and the all-regions prices table.
 * Loaded after config.js + utils.js by dashboard.html.
 */
var _appCurrencyMult = null;

/** Search pull-up panels are full width; inset sync is a no-op (kept for resize wiring). */
var PPX_SEARCH_PULL_SHEET_MIN_INSET_PX = 0;

function ppxSearchPullSheetHeightRange() {
  let vh = 0;
  try {
    const ih = typeof window.innerHeight === 'number' ? window.innerHeight : 0;
    const vv = window.visualViewport && typeof window.visualViewport.height === 'number' ? window.visualViewport.height : 0;
    /* Keyboard shrinks `visualViewport`; use the larger dimension so inset math does not jitter/collapse while typing. */
    vh = Math.round(Math.max(ih, vv) || ih || vv || 640);
  } catch (_) {
    vh = 640;
  }
  const minH = Math.round(vh * 0.25);
  const maxH = Math.min(Math.round(vh * 0.92), 760);
  return { minH, maxH: Math.max(minH + 8, maxH) };
}

function ppxResolveSearchPullSheetForInset(panel) {
  if (!panel || typeof panel.closest !== 'function') return null;
  return panel.closest('.app-country-search-sheet, .app-dashboard-region-search-sheet');
}

function ppxSyncSearchPullSheetSideInset(panel) {
  if (!panel || typeof panel.getBoundingClientRect !== 'function') return;
  try {
    const sheet = ppxResolveSearchPullSheetForInset(panel);
    if (sheet && sheet.hidden) {
      try {
        delete panel.dataset.ppxPullInsetSessionMaxH;
      } catch (_) {}
      return;
    }
    const measuredH = Math.round(panel.getBoundingClientRect().height);
    if (!Number.isFinite(measuredH) || measuredH < 1) return;
    let prevMax = 0;
    try {
      const raw = panel.dataset.ppxPullInsetSessionMaxH;
      if (raw != null && raw !== '') prevMax = Math.max(0, parseInt(raw, 10) || 0);
    } catch (_) {}
    const sessionH = Math.max(prevMax, measuredH);
    try {
      panel.dataset.ppxPullInsetSessionMaxH = String(sessionH);
    } catch (_) {}
    const currentH = sessionH;
    const { minH, maxH } = ppxSearchPullSheetHeightRange();
    const span = maxH - minH;
    const t = span <= 0 ? 1 : (currentH - minH) / span;
    const tc = Math.max(0, Math.min(1, t));
    const inset = PPX_SEARCH_PULL_SHEET_MIN_INSET_PX <= 0
      ? 0
      : Math.round(PPX_SEARCH_PULL_SHEET_MIN_INSET_PX * (1 - tc));
    panel.style.setProperty('--pull-sheet-side-inset', inset + 'px');
    if (PPX_SEARCH_PULL_SHEET_MIN_INSET_PX <= 0) {
      panel.style.setProperty('--pull-sheet-top-radius', '20px');
    } else {
      const rBase = 8;
      const rExtra = 12;
      const topR = Math.round(rBase + (rExtra * inset) / PPX_SEARCH_PULL_SHEET_MIN_INSET_PX);
      panel.style.setProperty('--pull-sheet-top-radius', Math.max(rBase, Math.min(20, topR)) + 'px');
    }
  } catch (_) {}
}

window.__ppxSyncSearchPullSheetSideInset = ppxSyncSearchPullSheetSideInset;

function ppxWireSearchPullSheetInsetLayout(panel, sheet) {
  if (!panel || panel.dataset.ppxPullInsetWired === '1') return;
  panel.dataset.ppxPullInsetWired = '1';
  const run = function () {
    if (!sheet || sheet.hidden) {
      try {
        delete panel.dataset.ppxPullInsetSessionMaxH;
      } catch (_) {}
      return;
    }
    ppxSyncSearchPullSheetSideInset(panel);
  };
  if (typeof ResizeObserver !== 'undefined') {
    try {
      const ro = new ResizeObserver(run);
      ro.observe(panel);
    } catch (_) {}
  }
  window.addEventListener('resize', run);
  window.visualViewport?.addEventListener('resize', run);
}

window.__ppxWireSearchPullSheetInsetLayout = ppxWireSearchPullSheetInsetLayout;

/* `ppxYieldToMain` is defined in utils.js (MessageChannel + scheduler.yield)
   and shared across files. Function declarations in two scripts override each
   other in load order — keeping it out of dashboard-core preserves the faster
   utils.js implementation. */

var _dashboardTbodyRenderGen = 0;
/** First N rows painted synchronously to satisfy LCP — match `--ppx-dsh-visible-rows`
    (10 mobile / 15 desktop) so replacing skeleton rows does not collapse table height. */
function dashboardLcpFirstRows() {
  try {
    if (window.matchMedia('(min-width: 640px)').matches) return 15;
  } catch (_) {}
  return 10;
}
var DASHBOARD_TBODY_ROW_CHUNK = 24;
var _dashboardWarmPromise = null;
var _dashboardWarmFullPromise = null;
var _dashboardBundlePromise = null;

/**
 * localStorage hot-start key. Serves a single user's cached bundle as the
 * instant first paint on repeat visits; we still revalidate in the background.
 */
var DASHBOARD_BUNDLE_LS_KEY = 'ppx_dashboard_bundle_v1';
var DASHBOARD_BUNDLE_LS_TTL_MS = 30 * 60 * 1000;

function dashboardApplyBundleJson(json) {
  if (!json || typeof json !== 'object') return false;
  var preloadedTabs = 0;
  try {
    if (typeof json.my === 'string' && json.my && typeof preloadMyFuelJson === 'function') {
      preloadMyFuelJson(json.my);
    }
    const sheets = json.sheets || {};
    if (typeof window !== 'undefined' && typeof preloadSheetText === 'function') {
      const SHEET_ID_LOCAL = typeof SHEET_ID === 'string' ? SHEET_ID : null;
      if (SHEET_ID_LOCAL) {
        Object.keys(sheets).forEach(function (tab) {
          const text = sheets[tab];
          if (typeof text !== 'string') return;
          const url =
            `https://docs.google.com/spreadsheets/d/${SHEET_ID_LOCAL}` +
            `/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
          preloadSheetText(url, text);
          if (typeof isUsableSheetCsvText === 'function' && isUsableSheetCsvText(text)) {
            preloadedTabs += 1;
          }
        });
      }
    }
    if (typeof isDashboardBundleServeable === 'function' && isDashboardBundleServeable(json)) {
      return true;
    }
    /* Partial bundle (e.g. after rate limits): still skip 45 cold sheet fetches for filled tabs. */
    return preloadedTabs >= 12;
  } catch (_) {
    return false;
  }
}

/** Hydrate per-sheet preload caches from localStorage if still fresh (~30 min). */
function dashboardTryHotStartFromLocalStorage() {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(DASHBOARD_BUNDLE_LS_KEY);
    if (!raw) return false;
    const cached = JSON.parse(raw);
    if (!cached || typeof cached.t !== 'number') return false;
    if (Date.now() - cached.t > DASHBOARD_BUNDLE_LS_TTL_MS) return false;
    if (typeof isDashboardBundleServeable === 'function' && !isDashboardBundleServeable(cached)) {
      try {
        localStorage.removeItem(DASHBOARD_BUNDLE_LS_KEY);
      } catch (_) {}
      return false;
    }
    return dashboardApplyBundleJson(cached);
  } catch (_) {
    return false;
  }
}

/**
 * Single-request bundle fetch. Replaces ~45 separate `/api/sheet?sheet=...`
 * round-trips with one `/api/dashboard-bundle` request that fans out at the
 * edge. Stores the result in localStorage so repeat visits paint instantly.
 */
function fetchDashboardBundle() {
  if (_dashboardBundlePromise) return _dashboardBundlePromise;
  _dashboardBundlePromise = (async function () {
    try {
      var json = null;
      if (typeof window !== 'undefined' && window.__ppxDashboardBundleFetch) {
        json = await window.__ppxDashboardBundleFetch;
      }
      if (!json) {
        const res = await fetch('/api/dashboard-bundle', { cache: 'default' });
        if (!res.ok) {
          kickDashboardPhase1SheetPrefetches();
          return false;
        }
        json = await res.json();
      }
      if (json && json.error) {
        kickDashboardPhase1SheetPrefetches();
        return false;
      }
      const ok = dashboardApplyBundleJson(json);
      if (
        ok &&
        typeof isDashboardBundleServeable === 'function' &&
        isDashboardBundleServeable(json)
      ) {
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(
              DASHBOARD_BUNDLE_LS_KEY,
              JSON.stringify({ v: 1, t: Date.now(), my: json.my, sheets: json.sheets }),
            );
          }
        } catch (_) {}
      }
      return ok;
    } catch (_) {
      return false;
    }
  })();
  return _dashboardBundlePromise;
}

/** Start sheet + currency fetches as soon as dashboard-core parses (before DOMContentLoaded boot). */
function startDashboardWarmFetch() {
  if (!_dashboardWarmPromise) {
    var hot = false;
    try {
      hot = dashboardTryHotStartFromLocalStorage();
    } catch (_) {}
    const bundle = fetchDashboardBundle();
    const currencyPromise =
      typeof loadAppCurrencyRates === 'function'
        ? loadAppCurrencyRates().catch(function () {})
        : Promise.resolve();
    /* Repeat visits: parse preloaded CSV from localStorage while bundle revalidates in background. */
    const cachesPromise = hot
      ? preloadDashboardCaches()
      : bundle.then(function () {
        return preloadDashboardCaches();
      });
    _dashboardWarmPromise = Promise.all([currencyPromise, cachesPromise]);
    _dashboardWarmFullPromise = _dashboardWarmPromise;
  }
  return _dashboardWarmPromise;
}

/** Full ~45-market cache warm (phase 2 after first paint). */
function startDashboardWarmFetchFull() {
  startDashboardWarmFetch();
  return _dashboardWarmFullPromise;
}

/** Clear in-flight warm promises so pull-to-refresh fetches fresh bundle + sheets. */
function invalidateDashboardWarmFetch() {
  _dashboardWarmPromise = null;
  _dashboardWarmFullPromise = null;
  _dashboardBundlePromise = null;
  if (typeof window !== 'undefined') {
    try {
      delete window.__ppxDashboardBundleFetch;
    } catch (_) {
      window.__ppxDashboardBundleFetch = undefined;
    }
  }
}

/**
 * Pull down on the handle, search chrome, or (when scrolled to top) the list to close a search sheet.
 * @param {HTMLElement} panel
 * @param {{ onClose: () => void, scrollEl?: HTMLElement|null }} options
 */
function wirePullDownDismissSearchSheet(panel, options) {
  if (!panel || panel.dataset.ppxPullDismissWired === '1') return;
  panel.dataset.ppxPullDismissWired = '1';
  const onClose = options && typeof options.onClose === 'function' ? options.onClose : function () {};
  const scrollEl =
    (options && options.scrollEl) ||
    panel.querySelector('.app-country-search-sheet-scroll, .app-dashboard-region-search-sheet-scroll');
  const handleSelector =
    (options && options.handleSelector) || '.app-search-sheet-drag-handle';
  const chromeSelector =
    (options && options.chromeSelector) || '.app-search-sheet-drag-chrome';
  const blockDragSelector = (options && options.blockDragSelector) || '';

  const DISMISS_PX = 72;
  const DISMISS_FRAC = 0.12;
  const TAP_PX = 10;
  const SCROLL_DRAG_START_PX = 8;
  const BLOCK_DRAG_SEL = 'input, textarea';

  let dragging = false;
  let suppressClick = false;
  let startY = 0;
  let startX = 0;
  let activePointer = null;
  let captureEl = null;
  let tapOnHandle = false;
  /** @type {{ startY: number, startX: number, pointerId: number|null }|null} */
  let pendingScroll = null;

  const clearTransform = function (animate) {
    panel.classList.remove('is-sheet-dragging');
    panel.style.animation = '';
    panel.style.transition = animate ? 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)' : 'none';
    panel.style.transform = '';
    if (!animate) panel.style.transition = '';
  };

  const setTransformDy = function (dy) {
    const y = Math.max(0, dy);
    panel.style.transform = y > 0.5 ? 'translateY(' + y + 'px)' : '';
  };

  const unbindWindowDrag = function () {
    window.removeEventListener('pointermove', onPointerMove, true);
    window.removeEventListener('pointerup', onPointerEnd, true);
    window.removeEventListener('pointercancel', onPointerEnd, true);
  };

  const finishDrag = function (dy, totalMove) {
    unbindWindowDrag();
    const h = panel.getBoundingClientRect().height || 400;
    if (tapOnHandle && totalMove < TAP_PX) {
      clearTransform(false);
      onClose();
      return;
    }
    if (dy >= SCROLL_DRAG_START_PX) suppressClick = true;

    if (dy >= DISMISS_PX || dy >= h * DISMISS_FRAC) {
      let closed = false;
      const runClose = function () {
        if (closed) return;
        closed = true;
        clearTransform(false);
        onClose();
      };
      panel.style.transition = 'transform 0.25s cubic-bezier(0.4, 0, 1, 1)';
      panel.style.transform = 'translateY(' + Math.ceil(h + 48) + 'px)';
      const done = function () {
        panel.removeEventListener('transitionend', done);
        runClose();
      };
      panel.addEventListener('transitionend', done);
      window.setTimeout(runClose, 320);
      return;
    }
    clearTransform(true);
  };

  const beginDrag = function (ev, el, fromHandle) {
    dragging = true;
    tapOnHandle = !!fromHandle;
    captureEl = el || panel;
    startY = ev.clientY;
    startX = ev.clientX;
    activePointer = ev.pointerId != null ? ev.pointerId : null;
    panel.classList.add('is-sheet-dragging');
    panel.style.animation = 'none';
    panel.style.transition = 'none';
    if (scrollEl) scrollEl.style.touchAction = 'none';
    if (captureEl.setPointerCapture && activePointer != null) {
      try {
        captureEl.setPointerCapture(activePointer);
      } catch (_) {}
    }
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerEnd, true);
    window.addEventListener('pointercancel', onPointerEnd, true);
  };

  const onPointerDown = function (ev) {
    if (ev.button != null && ev.button !== 0) return;
    const sheet = panel.closest('.app-dashboard-bottom-sheet');
    if (sheet && sheet.hidden) return;
    const target = ev.target;
    if (target && target.closest && target.closest(BLOCK_DRAG_SEL)) return;
    if (blockDragSelector && target && target.closest && target.closest(blockDragSelector)) return;

    const onHandle = !!(target && target.closest && target.closest(handleSelector));
    const onChrome = !!(target && target.closest && target.closest(chromeSelector));
    const inScroll = !!(scrollEl && target && scrollEl.contains(target));

    if (onHandle) {
      beginDrag(ev, target.closest(handleSelector), true);
      if (ev.cancelable) ev.preventDefault();
      return;
    }

    if (onChrome) {
      beginDrag(ev, target.closest(chromeSelector), false);
      if (ev.cancelable) ev.preventDefault();
      return;
    }

    if (inScroll && scrollEl && (scrollEl.scrollTop || 0) <= 2) {
      pendingScroll = {
        startY: ev.clientY,
        startX: ev.clientX,
        pointerId: ev.pointerId != null ? ev.pointerId : null,
      };
    }
  };

  const onPointerMove = function (ev) {
    if (_dashboardDetailScrubActive) {
      if (pendingScroll) pendingScroll = null;
      if (dragging) {
        dragging = false;
        unbindWindowDrag();
        clearTransform(false);
        if (scrollEl) scrollEl.style.touchAction = '';
      }
      return;
    }
    if (pendingScroll && !dragging) {
      if (pendingScroll.pointerId != null && ev.pointerId !== pendingScroll.pointerId) return;
      const dy = ev.clientY - pendingScroll.startY;
      const dx = ev.clientX - pendingScroll.startX;
      if (dy > SCROLL_DRAG_START_PX && dy > Math.abs(dx) * 1.1) {
        if (scrollEl && (scrollEl.scrollTop || 0) > 2) {
          pendingScroll = null;
          return;
        }
        pendingScroll = null;
        beginDrag(ev, scrollEl, false);
        setTransformDy(dy);
        if (ev.cancelable) ev.preventDefault();
      }
      return;
    }

    if (!dragging) return;
    if (scrollEl && (scrollEl.scrollTop || 0) > 2 && ev.clientY - startY < 0) {
      dragging = false;
      unbindWindowDrag();
      clearTransform(false);
      if (scrollEl) scrollEl.style.touchAction = '';
      return;
    }
    const dy = ev.clientY - startY;
    if (dy > 0) setTransformDy(dy);
    else clearTransform(false);
    if (ev.cancelable) ev.preventDefault();
  };

  const onPointerEnd = function (ev) {
    if (pendingScroll) {
      if (pendingScroll.pointerId == null || ev.pointerId === pendingScroll.pointerId) pendingScroll = null;
      return;
    }
    if (!dragging) return;
    dragging = false;
    if (scrollEl) scrollEl.style.touchAction = '';
    if (captureEl && captureEl.releasePointerCapture && activePointer != null) {
      try {
        captureEl.releasePointerCapture(activePointer);
      } catch (_) {}
    }
    captureEl = null;
    activePointer = null;
    const dy = Math.max(0, ev.clientY - startY);
    const totalMove = Math.abs(ev.clientY - startY);
    finishDrag(dy, totalMove);
    if (ev.cancelable) ev.preventDefault();
  };

  panel.addEventListener('pointerdown', onPointerDown);
  panel.addEventListener('pointermove', onPointerMove);
  panel.addEventListener('pointerup', onPointerEnd);
  panel.addEventListener('pointercancel', onPointerEnd);
  panel.addEventListener(
    'click',
    function (ev) {
      if (!suppressClick) return;
      suppressClick = false;
      ev.preventDefault();
      ev.stopPropagation();
    },
    true,
  );

  const handle = panel.querySelector(handleSelector);
  if (handle) {
    handle.style.touchAction = 'none';
    handle.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const sheet = panel.closest('.app-dashboard-bottom-sheet');
      if (sheet && sheet.hidden) return;
      ev.preventDefault();
      onClose();
    });
  }
}

window.__ppxWirePullDownDismissSearchSheet = wirePullDownDismissSearchSheet;

function labelVietnamArea(areaKey) {
  const a = normalizeSheetString(areaKey).toLowerCase();
  const m = /^area[_-]?(\d+)$/.exec(a);
  if (m) return `Area ${m[1]}`;
  return normalizeSheetString(areaKey) || 'Area 1';
}

/** Search suggestions: MY regions, BN/TH/PH/KH national, VN areas + MM stations from sheets, SG providers, LA provinces, ID cities (matches terminal; list refetched when search opens). */
function buildDashboardStaticRegionsList() {
  const rows = [];
  const vnName = (COUNTRIES[704] && COUNTRIES[704].name) || 'Vietnam';
  MY_REGIONS.forEach((r) => {
    rows.push({
      countryId: 458,
      label: `${COUNTRIES[458].name} - ${r.label}`,
      myRegion: r.key,
    });
  });
  rows.push({ countryId: 96, label: `${COUNTRIES[96].name} - National` });
  rows.push({ countryId: 764, label: `${COUNTRIES[764].name} - National` });
  rows.push({ countryId: 608, label: `${COUNTRIES[608].name} - National` });
  if (COUNTRIES[156]) {
    rows.push({ countryId: 156, label: `${COUNTRIES[156].name} - National` });
  }
  if (COUNTRIES[158]) {
    rows.push({ countryId: 158, label: `${COUNTRIES[158].name} - National` });
  }
  if (COUNTRIES[392]) {
    rows.push({ countryId: 392, label: `${COUNTRIES[392].name} - National` });
  }
  if (COUNTRIES[410]) {
    rows.push({ countryId: 410, label: `${COUNTRIES[410].name} - National` });
  }
  if (COUNTRIES[496]) {
    rows.push({ countryId: 496, label: `${COUNTRIES[496].name} - National` });
  }
  if (COUNTRIES[586]) {
    rows.push({ countryId: 586, label: `${COUNTRIES[586].name} - National` });
  }
  if (COUNTRIES[50]) {
    rows.push({ countryId: 50, label: `${COUNTRIES[50].name} - National` });
  }
  if (COUNTRIES[144]) {
    rows.push({ countryId: 144, label: `${COUNTRIES[144].name} - National` });
  }
  if (COUNTRIES[524]) {
    rows.push({ countryId: 524, label: `${COUNTRIES[524].name} - National` });
  }
  if (COUNTRIES[64]) {
    rows.push({ countryId: 64, label: `${COUNTRIES[64].name} - National` });
  }
  if (COUNTRIES[462]) {
    rows.push({ countryId: 462, label: `${COUNTRIES[462].name} - National` });
  }
  if (COUNTRIES[4]) {
    rows.push({ countryId: 4, label: `${COUNTRIES[4].name} - National` });
  }
  if (COUNTRIES[398]) {
    rows.push({ countryId: 398, label: `${COUNTRIES[398].name} - National` });
  }
  if (COUNTRIES[860]) {
    rows.push({ countryId: 860, label: `${COUNTRIES[860].name} - National` });
  }
  if (COUNTRIES[417]) {
    rows.push({ countryId: 417, label: `${COUNTRIES[417].name} - National` });
  }
  if (COUNTRIES[762]) {
    rows.push({ countryId: 762, label: `${COUNTRIES[762].name} - National` });
  }
  if (COUNTRIES[795]) {
    rows.push({ countryId: 795, label: `${COUNTRIES[795].name} - National` });
  }
  if (COUNTRIES[784]) {
    rows.push({ countryId: 784, label: `${COUNTRIES[784].name} - National` });
  }
  if (COUNTRIES[682]) {
    rows.push({ countryId: 682, label: `${COUNTRIES[682].name} - National` });
  }
  if (COUNTRIES[634]) {
    rows.push({ countryId: 634, label: `${COUNTRIES[634].name} - National` });
  }
  if (COUNTRIES[414]) {
    rows.push({ countryId: 414, label: `${COUNTRIES[414].name} - National` });
  }
  if (COUNTRIES[48]) {
    rows.push({ countryId: 48, label: `${COUNTRIES[48].name} - National` });
  }
  if (COUNTRIES[512]) {
    rows.push({ countryId: 512, label: `${COUNTRIES[512].name} - National` });
  }
  if (COUNTRIES[626]) {
    rows.push({ countryId: 626, label: `${COUNTRIES[626].name} - National` });
  }
  if (COUNTRIES[376]) {
    rows.push({ countryId: 376, label: `${COUNTRIES[376].name} - National` });
  }
  if (COUNTRIES[400]) {
    rows.push({ countryId: 400, label: `${COUNTRIES[400].name} - National` });
  }
  if (COUNTRIES[422]) {
    rows.push({ countryId: 422, label: `${COUNTRIES[422].name} - National` });
  }
  if (COUNTRIES[368]) {
    rows.push({ countryId: 368, label: `${COUNTRIES[368].name} - National` });
  }
  if (COUNTRIES[364]) {
    rows.push({ countryId: 364, label: `${COUNTRIES[364].name} - National` });
  }
  if (COUNTRIES[887]) {
    rows.push({ countryId: 887, label: `${COUNTRIES[887].name} - National` });
  }
  if (COUNTRIES[801]) {
    rows.push({
      countryId: 801,
      searchGroupId: 36,
      label: `${COUNTRIES[801].name} - National`,
      auState: '',
    });
  }
  rows.push({ countryId: 704, label: `${vnName} - National`, vnArea: '' });
  rows.push({ countryId: 116, label: `${COUNTRIES[116].name} - National` });
  rows.push({ countryId: 104, label: `${COUNTRIES[104].name} - National`, mmRegion: '' });
  rows.push({ countryId: 702, label: `${COUNTRIES[702].name} - National` });
  if (COUNTRIES[344]) {
    rows.push({ countryId: 344, label: `${COUNTRIES[344].name} - National` });
  }
  if (COUNTRIES[356]) {
    rows.push({ countryId: 356, label: `${COUNTRIES[356].name} - National`, inRegion: '' });
  }
  if (COUNTRIES[840]) {
    rows.push({ countryId: 840, label: `${COUNTRIES[840].name} - National`, usState: '' });
  }
  if (COUNTRIES[124]) {
    rows.push({ countryId: 124, label: `${COUNTRIES[124].name} - National`, caProvince: '' });
  }
  if (COUNTRIES[484]) {
    rows.push({ countryId: 484, label: `${COUNTRIES[484].name} - National`, mxState: '' });
  }
  if (COUNTRIES[320]) {
    rows.push({ countryId: 320, label: `${COUNTRIES[320].name} - National` });
  }
  if (COUNTRIES[188]) {
    rows.push({ countryId: 188, label: `${COUNTRIES[188].name} - National` });
  }
  if (COUNTRIES[591]) {
    rows.push({ countryId: 591, label: `${COUNTRIES[591].name} - National` });
  }
  if (COUNTRIES[826]) {
    rows.push({ countryId: 826, label: `${COUNTRIES[826].name} - National` });
  }
  if (COUNTRIES[372]) {
    rows.push({ countryId: 372, label: `${COUNTRIES[372].name} - National` });
  }
  if (COUNTRIES[250]) {
    rows.push({ countryId: 250, label: `${COUNTRIES[250].name} - National` });
  }
  if (COUNTRIES[276]) {
    rows.push({ countryId: 276, label: `${COUNTRIES[276].name} - National` });
  }
  if (COUNTRIES[528]) {
    rows.push({ countryId: 528, label: `${COUNTRIES[528].name} - National` });
  }
  if (COUNTRIES[56]) {
    rows.push({ countryId: 56, label: `${COUNTRIES[56].name} - National` });
  }
  if (COUNTRIES[756]) {
    rows.push({ countryId: 756, label: `${COUNTRIES[756].name} - National` });
  }
  if (COUNTRIES[40]) {
    rows.push({ countryId: 40, label: `${COUNTRIES[40].name} - National` });
  }
  if (COUNTRIES[380]) {
    rows.push({ countryId: 380, label: `${COUNTRIES[380].name} - National` });
  }
  if (COUNTRIES[724]) {
    rows.push({ countryId: 724, label: `${COUNTRIES[724].name} - National` });
  }
  if (COUNTRIES[620]) {
    rows.push({ countryId: 620, label: `${COUNTRIES[620].name} - National` });
  }
  if (COUNTRIES[554]) {
    rows.push({ countryId: 554, label: `${COUNTRIES[554].name} - National`, nzRegion: '' });
  }
  if (COUNTRIES[242]) {
    rows.push({ countryId: 242, label: `${COUNTRIES[242].name} - National` });
  }
  if (COUNTRIES[882]) {
    rows.push({ countryId: 882, label: `${COUNTRIES[882].name} - National` });
  }
  if (COUNTRIES[776]) {
    rows.push({ countryId: 776, label: `${COUNTRIES[776].name} - National` });
  }
  if (COUNTRIES[208]) {
    rows.push({ countryId: 208, label: `${COUNTRIES[208].name} - National` });
  }
  if (COUNTRIES[578]) {
    rows.push({ countryId: 578, label: `${COUNTRIES[578].name} - National` });
  }
  if (COUNTRIES[752]) {
    rows.push({ countryId: 752, label: `${COUNTRIES[752].name} - National` });
  }
  if (COUNTRIES[246]) {
    rows.push({ countryId: 246, label: `${COUNTRIES[246].name} - National` });
  }
  if (COUNTRIES[616]) {
    rows.push({ countryId: 616, label: `${COUNTRIES[616].name} - National` });
  }
  if (COUNTRIES[203]) {
    rows.push({ countryId: 203, label: `${COUNTRIES[203].name} - National` });
  }
  if (COUNTRIES[348]) {
    rows.push({ countryId: 348, label: `${COUNTRIES[348].name} - National` });
  }
  Object.keys(LA_PROVINCE_LONLAT)
    .sort((a, b) => a.localeCompare(b))
    .forEach((prov) => {
      rows.push({ countryId: 418, label: `${COUNTRIES[418].name} - ${prov}`, laProvince: prov });
    });
  Object.keys(ID_CITY_LONLAT)
    .sort((a, b) => a.localeCompare(b))
    .forEach((city) => {
      rows.push({ countryId: 360, label: `${COUNTRIES[360].name} - ${city}`, idCity: city });
    });
  return rows;
}

/** Replace national fallbacks with sheet-derived sub-regions when cache rows are available. */
function applySheetDerivedSearchRegions(rows, caches) {
  const vnName = (COUNTRIES[704] && COUNTRIES[704].name) || 'Vietnam';
  const dynamicIds = new Set([704, 104, 702, 344, 356, 840, 124, 484, 360, 801, 554]);
  const kept = rows.filter((r) => !dynamicIds.has(+r.countryId));
  const dynamic = [];
  const vnRows = caches && caches.vnRows ? caches.vnRows : [];
  const mmRows = caches && caches.mmRows ? caches.mmRows : [];
  const sgRows = caches && caches.sgRows ? caches.sgRows : [];
  const hkRows = caches && caches.hkRows ? caches.hkRows : [];
  const inRows = caches && caches.inRows ? caches.inRows : [];
  const idRows = caches && caches.idRows ? caches.idRows : [];
  const usRows = caches && caches.usRows ? caches.usRows : [];
  const caRows = caches && caches.caRows ? caches.caRows : [];
  const mxRows = caches && caches.mxRows ? caches.mxRows : [];
  const auRows = caches && caches.auRows ? caches.auRows : [];
  const nzRows = caches && caches.nzRows ? caches.nzRows : [];

  const vnAreas = [...new Set(vnRows.map((r) => canonVietnamAreaKey(r.area)).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  if (vnAreas.length) {
    vnAreas.forEach((ar) => {
      dynamic.push({
        countryId: 704,
        label: `${vnName} - ${labelVietnamArea(ar)}`,
        vnArea: ar,
      });
    });
  } else {
    dynamic.push({ countryId: 704, label: `${vnName} - National`, vnArea: '' });
  }

  const mmRegs = [...new Set(mmRows.map((r) => normalizeSheetString(r.region)).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  if (mmRegs.length) {
    mmRegs.forEach((reg) => {
      dynamic.push({ countryId: 104, label: `${COUNTRIES[104].name} - ${reg}`, mmRegion: reg });
    });
  } else {
    dynamic.push({ countryId: 104, label: `${COUNTRIES[104].name} - National`, mmRegion: '' });
  }

  const sgProvs = sortedSingaporeProviders(sgRows);
  if (sgProvs.length) {
    sgProvs.forEach((p) => {
      dynamic.push({ countryId: 702, label: `${COUNTRIES[702].name} - ${p}`, sgProvider: p });
    });
  } else {
    dynamic.push({ countryId: 702, label: `${COUNTRIES[702].name} - National` });
  }

  const hkProvs = sortedSingaporeProviders(hkRows);
  if (hkProvs.length) {
    hkProvs.forEach((p) => {
      dynamic.push({ countryId: 344, label: `${COUNTRIES[344].name} - ${p}`, hkProvider: p });
    });
  } else if (COUNTRIES[344]) {
    dynamic.push({ countryId: 344, label: `${COUNTRIES[344].name} - National` });
  }

  if (COUNTRIES[356]) {
    const inRegs = [...new Set(inRows.map((r) => normalizeSheetString(r.region)).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
    if (inRegs.length) {
      inRegs.forEach((reg) => {
        dynamic.push({ countryId: 356, label: `${COUNTRIES[356].name} - ${reg}`, inRegion: reg });
      });
    } else {
      dynamic.push({ countryId: 356, label: `${COUNTRIES[356].name} - National`, inRegion: '' });
    }
  }

  if (COUNTRIES[840]) {
    const usStates = [...new Set(usRows.map((r) => normalizeSheetString(r.state)).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
    if (usStates.length) {
      usStates.forEach((st) => {
        dynamic.push({ countryId: 840, label: `${COUNTRIES[840].name} - ${st}`, usState: st });
      });
    } else {
      dynamic.push({ countryId: 840, label: `${COUNTRIES[840].name} - National`, usState: '' });
    }
  }

  if (COUNTRIES[124]) {
    const caProvs = [...new Set(caRows.map((r) => normalizeSheetString(r.caProvince)).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b),
    );
    if (caProvs.length) {
      caProvs.forEach((prov) => {
        dynamic.push({ countryId: 124, label: `${COUNTRIES[124].name} - ${prov}`, caProvince: prov });
      });
    } else {
      dynamic.push({ countryId: 124, label: `${COUNTRIES[124].name} - National`, caProvince: '' });
    }
  }

  if (COUNTRIES[484]) {
    const mxStates = [...new Set(mxRows.map((r) => normalizeSheetString(r.mxState)).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b),
    );
    if (mxStates.length) {
      mxStates.forEach((st) => {
        dynamic.push({ countryId: 484, label: `${COUNTRIES[484].name} - ${st}`, mxState: st });
      });
    } else {
      dynamic.push({ countryId: 484, label: `${COUNTRIES[484].name} - National`, mxState: '' });
    }
  }

  if (COUNTRIES[801]) {
    const auStates = [...new Set(auRows.map((r) => normalizeSheetString(r.auState)).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b),
    );
    if (auStates.length) {
      auStates.forEach((st) => {
        dynamic.push({
          countryId: 801,
          searchGroupId: 36,
          label: `${COUNTRIES[801].name} - ${st}`,
          auState: st,
        });
      });
    } else {
      dynamic.push({
        countryId: 801,
        searchGroupId: 36,
        label: `${COUNTRIES[801].name} - National`,
        auState: '',
      });
    }
  }

  if (COUNTRIES[554]) {
    const nzRegions = [...new Set(nzRows.map((r) => normalizeSheetString(r.nzRegion)).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b),
    );
    if (nzRegions.length) {
      nzRegions.forEach((reg) => {
        dynamic.push({
          countryId: 554,
          label: `${COUNTRIES[554].name} - ${reg}`,
          nzRegion: reg,
        });
      });
    } else {
      dynamic.push({
        countryId: 554,
        label: `${COUNTRIES[554].name} - National`,
        nzRegion: '',
      });
    }
  }

  if (COUNTRIES[360]) {
    const fromSheet = [...new Set(idRows.map((r) => normalizeSheetString(r.city)).filter(Boolean))];
    const cities = fromSheet.length
      ? fromSheet.sort((a, b) => a.localeCompare(b))
      : (typeof ID_CITY_LONLAT !== 'undefined' ? Object.keys(ID_CITY_LONLAT) : []).sort((a, b) =>
          a.localeCompare(b),
        );
    if (cities.length) {
      cities.forEach(function (city) {
        dynamic.push({ countryId: 360, label: `${COUNTRIES[360].name} - ${city}`, idCity: city });
      });
    } else {
      dynamic.push({ countryId: 360, label: `${COUNTRIES[360].name} - National`, idCity: '' });
    }
  }

  const out = kept.concat(dynamic);
  if (!out.some((x) => +x.countryId === 704)) {
    const ins = out.findIndex((x) => +x.countryId === 116);
    const entry = { countryId: 704, label: `${vnName} - National`, vnArea: '' };
    if (ins === -1) out.push(entry);
    else out.splice(ins, 0, entry);
  }
  return out;
}

/** Rebuild region rows from the latest full sheet caches (after phase-2 warm). */
function scheduleDashboardListEnrich() {
  if (!_dashboardDataCache || !_dashboardDataCache.caches) return;
  const enrichToken = ++_dashboardListEnrichToken;
  const caches = _dashboardDataCache.caches;
  void buildSearchRegionsList(caches).then(async function (list) {
    if (enrichToken !== _dashboardListEnrichToken || !_dashboardDataCache) return;
    _dashboardDataCache.list = list;
    bumpDashboardDataVersion();
    await ppxYieldToMain();
    if (enrichToken !== _dashboardListEnrichToken || !_dashboardDataCache) return;
    void renderAppDashboardTbody();
    scheduleDashboardCarouselRender();
  });
}

async function buildSearchRegionsList(caches) {
  const staticRows = buildDashboardStaticRegionsList();
  if (caches) {
    return applySheetDerivedSearchRegions(staticRows, caches);
  }
  let vnRows = [];
  let mmRows = [];
  let sgRows = [];
  let hkRows = [];
  let inRows = [];
  let usRows = [];
  let caRows = [];
  let mxRows = [];
  try {
    [vnRows, mmRows, sgRows, hkRows, inRows, usRows, caRows, mxRows] = await Promise.all([
      ensureSheetRows(VN_SHEET_URL).catch(() => []),
      ensureSheetRows(MM_SHEET_URL).catch(() => []),
      ensureSheetRows(SG_SHEET_URL).catch(() => []),
      ensureSheetRows(HK_SHEET_URL).catch(() => []),
      ensureSheetRows(IN_SHEET_URL).catch(() => []),
      ensureSheetRows(US_SHEET_URL).catch(() => []),
      ensureSheetRows(CA_SHEET_URL).catch(() => []),
      ensureSheetRows(MX_SHEET_URL).catch(() => []),
    ]);
  } catch (_) {}
  return applySheetDerivedSearchRegions(staticRows, {
    vnRows,
    mmRows,
    sgRows,
    hkRows,
    inRows,
    usRows,
    caRows,
    mxRows,
  });
}

function appHighlightUsdOn() {
  try {
    return localStorage.getItem('app_highlight_usd') === '1';
  } catch (_) {
    return false;
  }
}

function getAppUsdMultiplier(sym) {
  const code = String(sym || '')
    .trim()
    .toUpperCase();
  /* Always prefer merged `USD_RATES` from the Currency sheet; `_appCurrencyMult` is only a fallback layout. */
  if (typeof USD_RATES !== 'undefined' && USD_RATES[code] != null) {
    const x = Number(USD_RATES[code]);
    if (Number.isFinite(x) && x > 0) return x;
  }
  if (_appCurrencyMult && Number.isFinite(_appCurrencyMult[code]) && _appCurrencyMult[code] > 0) {
    return _appCurrencyMult[code];
  }
  return null;
}

/**
 * Currency tab: columns `currency` (or `code`) + `to_usd` (multiply price/L in that currency to get USD/L).
 * Optional `local_per_usd` (e.g. IDR per $1) — multiplier = 1 / value.
 */
function buildCurrencyMapFromRows(rows) {
  const m = Object.create(null);
  for (const r of rows || []) {
    if (!r || typeof r !== 'object') continue;
    let code = '';
    for (const k of Object.keys(r)) {
      const kl = String(k || '')
        .toLowerCase()
        .replace(/_/g, '');
      if (kl === 'currency' || kl === 'code' || kl === 'ccy' || kl === 'symbol') {
        const raw = normalizeSheetString(r[k]).toUpperCase().replace(/[^A-Z]/g, '');
        if (raw.length >= 3) {
          code = raw.slice(0, 3);
          break;
        }
      }
    }
    if (!code) continue;
    let mult = typeof asNumSheetCell === 'function' ? asNumSheetCell(r.to_usd) : asNum(r.to_usd);
    if (mult == null) {
      for (const k of Object.keys(r)) {
        const kl = String(k || '')
          .toLowerCase()
          .replace(/_/g, '');
        if (
          kl === 'multiply' ||
          kl === 'rate' ||
          kl === 'usd' ||
          (kl.includes('usd') && (kl.includes('per') || kl.includes('to')))
        ) {
          const v = typeof asNumSheetCell === 'function' ? asNumSheetCell(r[k]) : asNum(r[k]);
          if (v != null && v > 0 && !String(k).toLowerCase().includes('local')) {
            mult = v;
            break;
          }
        }
      }
    }
    if (mult == null) {
      const inv = typeof asNumSheetCell === 'function'
        ? asNumSheetCell(r.local_per_usd ?? r.idr_per_usd ?? r.localperusd)
        : asNum(r.local_per_usd ?? r.idr_per_usd ?? r.localperusd);
      if (inv != null && inv > 0) mult = 1 / inv;
    }
    if (mult != null && mult > 0) {
      const adj =
        typeof normalizeCurrencySheetMultiplier === 'function'
          ? normalizeCurrencySheetMultiplier(code, mult)
          : mult;
      if (adj != null && Number.isFinite(adj) && adj > 0) m[code] = adj;
    }
  }
  return m;
}

async function loadAppCurrencyRates() {
  const url = typeof CURRENCY_SHEET_URL === 'string' ? CURRENCY_SHEET_URL.trim() : '';
  if (!url) return;
  try {
    let rows;
    if (typeof ensureSheetRows === 'function') {
      rows = await ensureSheetRows(url);
    } else {
      const fetchUrl =
        typeof googleSheetCsvFetchUrl === 'function' ? googleSheetCsvFetchUrl(url) : url;
      // Proxy already sets `s-maxage=300, stale-while-revalidate=600`.
      const text = await (await fetch(fetchUrl)).text();
      const rawLines = text.trim().split(/\r?\n/).filter((ln) => ln.length > 0);
      const lineArrays = rawLines.map((ln) => splitCSVLine(ln));
      const hi =
        typeof detectCurrencyHeaderRowIndex === 'function' ? detectCurrencyHeaderRowIndex(lineArrays) : 0;
      rows = parseCSV(text, { headerRowIndex: hi });
    }
    /**
     * Mutate shared `USD_RATES` (same as terminal). Fallback `_appCurrencyMult` only if the sheet
     * uses the alternate `currency` + `to_usd` layout instead of `country_name` + `fx_rate`.
     */
    let n = 0;
    if (typeof mergeCurrencySheetRowsIntoUsdRates === 'function' && typeof USD_RATES !== 'undefined') {
      n = mergeCurrencySheetRowsIntoUsdRates(rows, USD_RATES);
    }
    if (n > 0) {
      _appCurrencyMult = null;
    } else {
      _appCurrencyMult = buildCurrencyMapFromRows(rows);
      if (!_appCurrencyMult || !Object.keys(_appCurrencyMult).length) _appCurrencyMult = null;
    }
  } catch (e) {
    console.warn('Currency sheet load failed', e);
    _appCurrencyMult = null;
  }
}

const MS_PER_DAY = 86400000;

var _dashboardDataCache = null;
/* Bumped whenever `_dashboardDataCache` (or its `.list`) is replaced; lets us
   memoize derived enriched-row arrays for one render cycle. The carousel +
   search-suggestions paths re-derive the same rows 3–5 times per render. */
var _dashboardDataVersion = 0;
function bumpDashboardDataVersion() {
  _dashboardDataVersion = (_dashboardDataVersion + 1) | 0;
}
var _dashboardPeriodBound = false;
var _dashboardFuelBound = false;
var _dashboardCountryBound = false;
var _dashboardSortBound = false;
var _dashboardColumnHeadersBound = false;
var _dashboardRegionSearchBound = false;
var _dashboardLogoResetBound = false;
var _dashboardRegionSearchDebounce = null;
var _dashboardSearchSuggestHideTimer = null;
var _dashboardSearchSuggestionsOpen = false;
var _dashboardRegionSearchSheetUiBound = false;
var _dashboardRegionSearchSheetOpen = false;

/** Rows per section in the dashboard region search suggestion panel (cheapest / priciest / top 1M %). */
const DASHBOARD_SEARCH_SUGGESTIONS_PER_SECTION = 6;
/** Petrol Near You / Diesel Near You cards: geo neighbors/sub-markets, cheapest first. */
const DASHBOARD_NEAR_YOU_ROW_COUNT = 3;
/** Wider "Near You" table section between the carousel and the search bar. */
const DASHBOARD_NEAR_YOU_TABLE_ROW_COUNT = 8;
var _dashboardPullToRefreshBound = false;
var _dashboardPullToRefreshStartY = 0;
var _dashboardPullToRefreshPulled = false;
var _dashboardPullToRefreshActive = false;
var _dashboardGeoSuggestedIds = null;
var _dashboardGeoCountryId = null;
var _dashboardGeoFetchPromise = null;
var _dashboardGeoResolved = false;
var _dashboardNearYouBound = false;
var _dashboardCarouselDefaultScrollDone = false;
var _dashboardListEnrichToken = 0;
const DASHBOARD_FUEL_STATUS_LABELS = {
  all: 'All types',
  entry: 'Entry (87-92)',
  mid: 'Regular (93-95)',
  premium: 'Premium (97+)',
  diesel: 'Diesel',
};

/** Full labels for fuel trigger + bottom sheet. */
const DASHBOARD_FUEL_DISPLAY_LABELS = {
  all: 'All types',
  entry: 'Entry (87-92)',
  mid: 'Regular (93-95)',
  premium: 'Premium (97+)',
  diesel: 'Diesel',
};

/** Short tier labels for country detail highlight rows (not table/search/toolbar). */
const DASHBOARD_DETAIL_FUEL_LABELS = Object.freeze({
  entry: 'Entry',
  mid: 'Regular',
  premium: 'Premium',
  diesel: 'Diesel',
  premium_diesel: 'Diesel',
  my_budi95: 'BUDI95',
});

function dashboardDetailFuelLabel(preset) {
  return DASHBOARD_DETAIL_FUEL_LABELS[preset] || '';
}

/** Petrol tiers expanded when fuel = `all` (order matches sheet option list below `all`).
 * `premium_diesel` is an internal-only preset for countries with a second diesel tier
 * (e.g. Brunei V-Power Diesel); rows without a matching column get filtered by the spot check. */
const DASHBOARD_FUEL_PRESETS_ALL = Object.freeze(['entry', 'mid', 'premium', 'diesel', 'premium_diesel']);

const DASHBOARD_FUEL_KEYS = new Set(['all', 'entry', 'mid', 'premium', 'diesel']);

/** Toolbar defaults when no dashboard filter preference is stored (localStorage unset). */
const DASHBOARD_DEFAULT_FUEL_PRESETS = Object.freeze(['mid']);
const DASHBOARD_DEFAULT_PERIOD_KEY = 'm';

/** Sheet/API keys that are RON95-class (or HK “premium petrol” / AU P95) — not Entry (87–92) on the dashboard. */
const DASHBOARD_ENTRY_EXCLUDED_PRICE_KEYS = new Set([
  'ron95',
  'ron95_v',
  'ron95_iii',
  'ron95_budi95',
  'gasohol_95',
  'gasoline_95',
  'p95',
  'gasoline_premium',
  'premium_petrol',
]);

function dashboardEntryExcludedPriceKey(priceKey) {
  return priceKey != null && DASHBOARD_ENTRY_EXCLUDED_PRICE_KEYS.has(String(priceKey));
}

/** Malaysia has no 87–92 entry tier; BUDI95 is a separate `my_budi95` row beside regular RON95. */
function dashboardFuelPresetAllowedForRow(row, preset) {
  return !(+row.countryId === 458 && preset === 'entry');
}

/** Expand a toolbar fuel preset into row jobs (e.g. MY mid → mid + BUDI95; diesel → diesel + premium_diesel). */
function dashboardRowJobsForFuelPreset(row, preset) {
  const out = [];
  if (!dashboardFuelPresetAllowedForRow(row, preset)) return out;
  if (preset === 'mid' && +row.countryId === 458) {
    out.push({ row, preset: 'mid' });
    out.push({ row, preset: 'my_budi95' });
    return out;
  }
  if (preset === 'diesel') {
    out.push({ row, preset: 'diesel' });
    out.push({ row, preset: 'premium_diesel' });
    return out;
  }
  out.push({ row, preset });
  return out;
}

function dashboardSheetsSyncBodyScroll() {
  try {
    const fuelS = document.getElementById('app-dashboard-fuel-sheet');
    const countryS = document.getElementById('app-dashboard-country-sheet');
    const periodS = document.getElementById('app-dashboard-period-sheet');
    const detailS = document.getElementById('app-dashboard-detail-sheet');
    const searchS = document.getElementById('app-dashboard-region-search-sheet');
    const settingsS = document.getElementById('app-settings-sheet');
    const detailBlocksScroll =
      detailS &&
      !detailS.hidden &&
      !detailS.classList.contains('app-dashboard-detail-sheet--peek');
    const anyOpen =
      (fuelS && !fuelS.hidden) ||
      (countryS && !countryS.hidden) ||
      (periodS && !periodS.hidden) ||
      (searchS && !searchS.hidden) ||
      (settingsS && !settingsS.hidden) ||
      detailBlocksScroll;
    document.body.style.overflow = anyOpen ? 'hidden' : '';
  } catch (_) {}
}

function dashboardCloseFuelSheetIfOpen() {
  const fuelS = document.getElementById('app-dashboard-fuel-sheet');
  const fuelWrap = getDashboardFuelSelectEl();
  if (fuelS && !fuelS.hidden) {
    fuelS.hidden = true;
    fuelS.setAttribute('aria-hidden', 'true');
    if (fuelWrap) fuelWrap.setAttribute('aria-expanded', 'false');
    dashboardSheetsSyncBodyScroll();
  }
}

function dashboardClosePeriodSheetIfOpen() {
  const periodS = document.getElementById('app-dashboard-period-sheet');
  const periodT = document.getElementById('app-dashboard-period-trigger');
  if (periodS && !periodS.hidden) {
    periodS.hidden = true;
    periodS.setAttribute('aria-hidden', 'true');
    if (periodT) periodT.setAttribute('aria-expanded', 'false');
    dashboardSheetsSyncBodyScroll();
  }
}

function dashboardCloseCountrySheetIfOpen() {
  const countryS = document.getElementById('app-dashboard-country-sheet');
  const countryT = document.getElementById('app-dashboard-country-trigger');
  if (countryS && !countryS.hidden) {
    countryS.hidden = true;
    countryS.setAttribute('aria-hidden', 'true');
    if (countryT) countryT.setAttribute('aria-expanded', 'false');
    resetDashboardCountrySheetSearch();
    dashboardSheetsSyncBodyScroll();
  }
}

function dashboardOpenCountrySheet() {
  const sheet = document.getElementById('app-dashboard-country-sheet');
  const trigger = document.getElementById('app-dashboard-country-trigger');
  if (!sheet) return;
  closeAllDashboardBottomSheets('app-dashboard-country-sheet');
  sheet.hidden = false;
  sheet.setAttribute('aria-hidden', 'false');
  if (trigger) trigger.setAttribute('aria-expanded', 'true');
  dashboardSheetsSyncBodyScroll();
}

function dashboardCloseDetailSheetIfOpen() {
  const sheet = document.getElementById('app-dashboard-detail-sheet');
  if (sheet && !sheet.hidden) {
    // If already closing, don't re-enter.
    if (sheet.classList.contains('is-closing')) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const panel = sheet.querySelector('.app-dashboard-detail-sheet-panel');

    const finalize = function () {
      try {
        sheet.classList.remove('is-closing');
        sheet.hidden = true;
        sheet.setAttribute('aria-hidden', 'true');
        sheet.classList.remove('app-dashboard-detail-sheet--peek');
        sheet.style.removeProperty('--dashboard-detail-sheet-h');
        if (panel) {
          panel.classList.remove('is-sheet-dragging');
          panel.style.transition = '';
          panel.style.transform = '';
          panel.style.animation = '';
        }
        _dashboardDetailSnapIndex = 0;
        _dashboardDetailRenderEpoch += 1;
        dashboardDetailDestroyChart();
        dashboardDetailResetDeltaAnimState();
        _dashboardDetailSelectedPriceKey = null;
        _dashboardDetailActiveRow = null;
        _dashboardDetailActiveSeriesAsc = null;
        const body = document.getElementById('app-dashboard-detail-body');
        if (body) body.classList.remove('sheet-scrollable');
        dashboardSheetsSyncBodyScroll();
      } catch (_) {}
    };

    // Reduced motion: close immediately (no animation).
    if (prefersReducedMotion || !panel) {
      finalize();
    } else {
      // Start closing animation (CSS handles transform+opacity).
      sheet.classList.add('is-closing');
      sheet.setAttribute('aria-hidden', 'true');
      dashboardSheetsSyncBodyScroll();

      let done = false;
      const cleanup = function () {
        if (done) return;
        done = true;
        panel.removeEventListener('transitionend', onEnd);
        finalize();
      };
      const onEnd = function (ev) {
        // Only treat panel transform/opacity as the end signal.
        if (!ev || ev.target !== panel) return;
        if (ev.propertyName && ev.propertyName !== 'transform' && ev.propertyName !== 'opacity') return;
        cleanup();
      };
      panel.addEventListener('transitionend', onEnd);
      setTimeout(cleanup, 420);
    }
  }

  try {
    window.__ppxDashboardActiveRowKey = null;
    dashboardSyncActiveRowHighlight();
  } catch (_) {}
}

function dashboardSyncActiveRowHighlight() {
  const activeKey = window.__ppxDashboardActiveRowKey;
  document.querySelectorAll('tr.app-dashboard-row.app-dashboard-row--active').forEach(function (tr) {
    tr.classList.remove('app-dashboard-row--active');
  });
  if (!activeKey) return;
  const tr = document.querySelector(`tr.app-dashboard-row[data-dashboard-row-key="${CSS.escape(String(activeKey))}"]`);
  if (tr) tr.classList.add('app-dashboard-row--active');
}

let _dashboardDetailBound = false;
let _dashboardDetailSnapIndex = 0;

/** Detail sheet height stops: ~¼, ~½, expanded. */
function dashboardDetailViewportH() {
  return window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight;
}

/** Visible map strip above detail/country pull-ups — keep in sync with app.css `--dashboard-sheet-top-chrome`. */
const DASHBOARD_SHEET_TOP_CHROME_PX = 48;

function dashboardDetailHeights() {
  const vh = dashboardDetailViewportH();
  const top = DASHBOARD_SHEET_TOP_CHROME_PX;
  const quarter = Math.round(vh * 0.25);
  const half = Math.round(vh * 0.5);
  const expanded = Math.round(Math.min(vh - top, vh * 0.97));
  return { quarter, half, expanded };
}

/** Country filter sheet uses the same expanded height as the row-detail “country card”. */
function dashboardCountrySheetSyncHeight() {
  const sheet = document.getElementById('app-dashboard-country-sheet');
  if (!sheet || sheet.hidden) return;
  const { expanded } = dashboardDetailHeights();
  sheet.style.setProperty('--dashboard-country-sheet-h', `${expanded}px`);
}

let _dashboardDetailChart = null;
let _dashboardDetailChartJsPromise = null;
let _dashboardDetailRenderEpoch = 0;
let _dashboardDetailChartResizeT = 0;
let _dashboardDetailSelectedPriceKey = null;
let _dashboardDetailTimelineRange = '1w';
let _dashboardDetailActiveRow = null;
let _dashboardDetailActiveSeriesAsc = null;

const DASHBOARD_DETAIL_DELTA_POS_COLOR = '#16a34a';
const DASHBOARD_DETAIL_DELTA_NEG_COLOR = '#dc2626';
const DASHBOARD_DETAIL_DELTA_NEUTRAL_COLOR = '#9ca3af';
let _dashboardDetailDeltaAnimRaf = 0;
let _dashboardDetailDeltaAnimKey = '';
let _dashboardDetailLastDeltaNums = null;
let _dashboardDetailNumAnimEpoch = -1;

function dashboardDetailSetTimelineRange(range) {
  const r = String(range || '').toLowerCase();
  const ok = new Set(['1w', '1m', '1y']);
  _dashboardDetailTimelineRange = ok.has(r) ? r : '1w';
}

function dashboardDetailLookbackDays() {
  switch (_dashboardDetailTimelineRange) {
    case '1w': return 7;
    case '1m': return 30;
    case '1y': return 365;
    default: return 7;
  }
}

function dashboardDetailWindowSlice(seriesAsc) {
  const lb = dashboardDetailLookbackDays();
  try {
    return lb == null
      ? rowsWithinSheetPublishWindow(seriesAsc || [])
      : rowsForPriceChart(seriesAsc || [], lb);
  } catch (_) {
    return seriesAsc || [];
  }
}

function dashboardDetailHasFinitePrice(row, priceKey) {
  if (!priceKey || !row) return false;
  const v = typeof asNum === 'function' ? asNum(row[priceKey]) : NaN;
  return v != null && Number.isFinite(v);
}

/**
 * Detail chart rows for the active 1W / 1M / 1Y tab (rolling lookback from latest row).
 * Same window as delta — do not pad with older history or the chart mislabels the period.
 */
function dashboardDetailSeriesSlice(seriesAsc, priceKey) {
  void priceKey;
  return dashboardDetailWindowSlice(seriesAsc || []);
}

function dashboardDetailFinitePointCount(data) {
  let n = 0;
  for (let i = 0; i < (data || []).length; i++) {
    const v = data[i];
    if (v == null || v === '') continue;
    const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
    if (Number.isFinite(x)) n++;
  }
  return n;
}

/** Read chart y value; null when missing/non-finite. */
function dashboardDetailChartNum(v) {
  if (v == null || v === '') return null;
  const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(x) ? x : null;
}

/**
 * One finite point cannot draw line/fill on a category axis; pad so the crosshair plugin
 * can paint gradient fill + flat segment (Lebanon and other sparse sheet markets).
 */
function dashboardDetailPadSinglePointChart(labels, data) {
  const lbs = Array.isArray(labels) ? labels.slice() : [];
  const vals = Array.isArray(data) ? data.slice() : [];
  const finiteIdx = [];
  for (let i = 0; i < vals.length; i++) {
    if (dashboardDetailChartNum(vals[i]) != null) finiteIdx.push(i);
  }
  const n = finiteIdx.length;
  if (n !== 1) return { labels: lbs, data: vals, finite: n };
  const idx = finiteIdx[0];
  const v = dashboardDetailChartNum(vals[idx]);
  if (lbs.length >= 2) {
    const out = vals.slice();
    const j = idx > 0 ? idx - 1 : idx + 1 < out.length ? idx + 1 : -1;
    if (j >= 0 && dashboardDetailChartNum(out[j]) == null) out[j] = v;
    return { labels: lbs, data: out, finite: dashboardDetailFinitePointCount(out) };
  }
  const lab = lbs[idx] != null ? lbs[idx] : '—';
  return { labels: [lab, lab], data: [v, v], finite: 2 };
}

function dashboardDetailChartPointStyle(data) {
  const n = dashboardDetailFinitePointCount(data);
  if (n === 0) return { pointRadius: 0, showLine: false, fill: false };
  if (n === 1) return { pointRadius: 5, showLine: true, fill: true };
  if (n === 2) return { pointRadius: 3, showLine: true, fill: true };
  return { pointRadius: 0, showLine: true, fill: true };
}

function dashboardDetailWindowDeltaSpec(seriesAsc, key) {
  const k = String(key || '').trim();
  if (!k) return { curRow: null, prevRow: null, dir: 'flat', pct: null };
  const rows = dashboardDetailWindowSlice(seriesAsc || []);
  if (!rows || !rows.length) return { curRow: null, prevRow: null, dir: 'flat', pct: null };

  const readNum = function (v) {
    if (v == null || v === '') return NaN;
    return typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, '').trim());
  };

  let iStart = -1;
  for (let i = 0; i < rows.length; i++) {
    const n = readNum(rows[i] && rows[i][k]);
    if (Number.isFinite(n)) { iStart = i; break; }
  }

  let iEnd = -1;
  for (let i = rows.length - 1; i >= 0; i--) {
    const n = readNum(rows[i] && rows[i][k]);
    if (Number.isFinite(n)) { iEnd = i; break; }
  }
  if (iStart < 0 || iEnd < 0) return { curRow: null, prevRow: null, dir: 'flat', pct: null };

  const curRow = rows[iEnd] || null;
  const prevRow = iStart !== iEnd ? (rows[iStart] || null) : null;
  if (!prevRow) return { curRow: curRow, prevRow: null, dir: 'flat', pct: null };

  const cur = readNum(curRow && curRow[k]);
  const prev = readNum(prevRow && prevRow[k]);
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || Math.abs(prev) < 1e-12) {
    return { curRow: curRow, prevRow: prevRow, dir: 'flat', pct: null };
  }
  const d = cur - prev;
  if (Math.abs(d) < 1e-12) return { curRow: curRow, prevRow: prevRow, dir: 'flat', pct: 0 };
  const pct = (d / prev) * 100;
  return { curRow: curRow, prevRow: prevRow, dir: d > 0 ? 'up' : 'down', pct: pct };
}

function dashboardDetailSyncTimelineTabsUi() {
  const root = document.getElementById('app-dashboard-detail-chart-card');
  if (!root) return;
  const tabs = root.querySelectorAll('.app-dashboard-detail-chart-tab');
  if (!tabs || !tabs.length) return;
  tabs.forEach(function (btn) {
    const on = String(btn.getAttribute('data-range') || '').toLowerCase() === _dashboardDetailTimelineRange;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}

function dashboardDetailResolveSelectedKey(row) {
  if (_dashboardDetailSelectedPriceKey) return _dashboardDetailSelectedPriceKey;
  const presetRaw = getDashboardFuelPreset ? getDashboardFuelPreset() : 'mid';
  let preset = presetRaw === 'all' ? 'mid' : presetRaw;
  if (!dashboardFuelPresetAllowedForRow(row, preset)) preset = 'mid';
  const meta = dashboardFuelMetaForRow ? dashboardFuelMetaForRow(row, preset) : null;
  return meta && meta.key && meta.key !== '__none__' ? meta.key : null;
}

function dashboardDetailUsdInfo(countryId, isoCurrency) {
  const ccy = isoCurrency || (countryId != null ? DASHBOARD_DETAIL_CHART_CCY[countryId] : null);
  let usdMult = 1;
  let usdMode = false;
  if (ccy && appHighlightUsdOn()) {
    const m = getAppUsdMultiplier(ccy);
    if (m != null && Number.isFinite(m) && m > 0) {
      usdMult = m;
      usdMode = true;
      if (+countryId === 840) usdMult *= ppxUsGallonLiters();
    }
  }
  return { ccy: ccy, usdMult: usdMult, usdMode: usdMode };
}

function dashboardDetailFmtBigPrice(sym, n, decimals, usdInfo) {
  const x = parseFloat(String(n == null ? '' : n).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) return '—';
  if (usdInfo && usdInfo.usdMode) return `$${formatNumberCommas(x * usdInfo.usdMult, 2, 2)}`;
  const dec = Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2;
  const tag = sym ? `${sym} ` : '';
  return `${tag}${formatNumberCommas(x, dec, dec)}`;
}

// Big price count-up animation (detail sheet header price).
var _dashboardDetailPriceAnimRaf = 0;
var _dashboardDetailPriceAnimEl = null;
var _dashboardDetailPriceAnimCur = NaN;
var _dashboardDetailPriceAnimTo = NaN;
var _dashboardDetailPriceAnimStartMs = 0;
var _dashboardDetailPriceAnimDurMs = 320;
var _dashboardDetailPriceAnimSym = '';
var _dashboardDetailPriceAnimDec = 2;
var _dashboardDetailPriceAnimUsdInfo = null;

function dashboardDetailPrefersReducedMotion() {
  try {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)') &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch (_) {
    return false;
  }
}

function dashboardDetailResetHiRowNumAnim(container) {
  if (!container || !container.querySelectorAll) return;
  container.querySelectorAll('.hi-v, .hi-delta').forEach(function (node) {
    dashboardDetailCancelElNumAnim(node);
    try { delete node.dataset.ppxNumInit; } catch (_) {}
    try { delete node.dataset.ppxNumLast; } catch (_) {}
  });
}

/** Reset price/delta/hi init flags when a new detail open epoch starts (no count-up on first paint). */
function dashboardDetailSyncNumAnimEpoch(epoch, chartPriceEl, chartDeltaEl) {
  if (epoch == null || !Number.isFinite(epoch)) return;
  if (epoch === _dashboardDetailNumAnimEpoch) return;
  _dashboardDetailNumAnimEpoch = epoch;
  if (chartPriceEl) dashboardDetailResetPriceAnimState(chartPriceEl);
  dashboardDetailResetDeltaAnimState();
  const hiEl = document.getElementById('app-dashboard-detail-hi-lines');
  if (hiEl) {
    dashboardDetailResetHiRowNumAnim(hiEl);
    try { delete hiEl.dataset.ppxHiStruct; } catch (_) {}
    try { delete hiEl.dataset.ppxHiInit; } catch (_) {}
  }
}

function dashboardDetailDeltaScrubAnimKey(idleAnimKey) {
  const base = idleAnimKey != null ? String(idleAnimKey) : '';
  return base ? `scrub|${base}` : 'scrub';
}

function dashboardDetailCancelElNumAnim(el) {
  if (!el) return;
  const raf = el._ppxNumAnimRaf;
  if (raf) {
    cancelAnimationFrame(raf);
    el._ppxNumAnimRaf = 0;
  }
  el._ppxNumAnimTo = NaN;
}

/**
 * Generic count-up/down for any numeric detail value (hi-card prices, etc.).
 * formatFn(v) returns display text; opts.animate === false skips tween.
 */
function dashboardDetailAnimateNumber(el, num, formatFn, opts) {
  if (!el || typeof formatFn !== 'function') return;
  const x = parseFloat(String(num == null ? '' : num).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) {
    dashboardDetailCancelElNumAnim(el);
    el.textContent = (opts && opts.fallback) || '—';
    try { delete el.dataset.ppxNumInit; } catch (_) {}
    try { delete el.dataset.ppxNumLast; } catch (_) {}
    return;
  }
  const reduced = dashboardDetailPrefersReducedMotion();
  const initOn = el.dataset && el.dataset.ppxNumInit === '1';
  const last = parseFloat(String(el.dataset && el.dataset.ppxNumLast ? el.dataset.ppxNumLast : '').trim());
  const hasLast = Number.isFinite(last);
  const targetText = formatFn(x);
  if (!initOn || reduced || (opts && opts.animate === false) || !hasLast) {
    dashboardDetailCancelElNumAnim(el);
    el.textContent = targetText;
    try { el.dataset.ppxNumInit = '1'; } catch (_) {}
    try { el.dataset.ppxNumLast = String(x); } catch (_) {}
    return;
  }
  if (Math.abs(x - last) < 1e-9) {
    el.textContent = targetText;
    try { el.dataset.ppxNumLast = String(x); } catch (_) {}
    return;
  }
  const from = Number.isFinite(el._ppxNumAnimCur) ? el._ppxNumAnimCur : last;
  const dur =
    opts && Number.isFinite(opts.durationMs)
      ? Math.max(120, Math.min(900, Math.floor(opts.durationMs)))
      : 320;
  dashboardDetailCancelElNumAnim(el);
  el._ppxNumAnimCur = from;
  el._ppxNumAnimTo = x;
  const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  try { el.dataset.ppxNumInit = '1'; } catch (_) {}
  try { el.dataset.ppxNumLast = String(x); } catch (_) {}
  const step = function (now) {
    if (!Number.isFinite(el._ppxNumAnimTo)) return;
    const t = Math.min(1, (now - t0) / dur);
    const p = t >= 1 ? 1 : t <= 0 ? 0 : dashboardDetailEaseOutCubic(t);
    const v = el._ppxNumAnimCur + (el._ppxNumAnimTo - el._ppxNumAnimCur) * p;
    el.textContent = formatFn(v);
    if (t >= 1) {
      el.textContent = formatFn(el._ppxNumAnimTo);
      el._ppxNumAnimCur = el._ppxNumAnimTo;
      el._ppxNumAnimRaf = 0;
      return;
    }
    el._ppxNumAnimRaf = requestAnimationFrame(step);
  };
  el._ppxNumAnimRaf = requestAnimationFrame(step);
}

function dashboardDetailCancelPriceAnim() {
  if (_dashboardDetailPriceAnimRaf) {
    cancelAnimationFrame(_dashboardDetailPriceAnimRaf);
    _dashboardDetailPriceAnimRaf = 0;
  }
}

function dashboardDetailResetPriceAnimState(el) {
  dashboardDetailCancelPriceAnim();
  _dashboardDetailPriceAnimEl = null;
  _dashboardDetailPriceAnimCur = NaN;
  _dashboardDetailPriceAnimTo = NaN;
  _dashboardDetailPriceAnimStartMs = 0;
  _dashboardDetailPriceAnimDurMs = 320;
  _dashboardDetailPriceAnimSym = '';
  _dashboardDetailPriceAnimDec = 2;
  _dashboardDetailPriceAnimUsdInfo = null;
  if (el) {
    try { delete el.dataset.ppxPriceInit; } catch (_) {}
    try { delete el.dataset.ppxPriceLast; } catch (_) {}
  }
}

function dashboardDetailEaseOutCubic(t) {
  // t in [0,1]
  var x = 1 - t;
  return 1 - x * x * x;
}

function dashboardDetailApplyBigPrice(el, sym, raw, decimals, usdInfo, opts) {
  if (!el) return;

  var x = parseFloat(String(raw == null ? '' : raw).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) {
    dashboardDetailResetPriceAnimState(el);
    el.textContent = '—';
    return;
  }

  var reduced = dashboardDetailPrefersReducedMotion();
  var dec = Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2;
  var initOn = el.dataset && el.dataset.ppxPriceInit === '1';
  var last = parseFloat(String(el.dataset && el.dataset.ppxPriceLast ? el.dataset.ppxPriceLast : '').trim());
  var hasLast = Number.isFinite(last);

  // Always format via existing helper to preserve currency/decimals/usd-mode.
  var targetText = dashboardDetailFmtBigPrice(sym, x, dec, usdInfo);

  // Initial paint should never animate.
  if (!initOn || reduced || (opts && opts.animate === false) || !hasLast) {
    dashboardDetailCancelPriceAnim();
    el.textContent = targetText;
    try { el.dataset.ppxPriceInit = '1'; } catch (_) {}
    try { el.dataset.ppxPriceLast = String(x); } catch (_) {}
    _dashboardDetailPriceAnimEl = null;
    _dashboardDetailPriceAnimCur = x;
    _dashboardDetailPriceAnimTo = x;
    return;
  }

  // Only animate when numeric value changes (with a tiny epsilon).
  if (Math.abs(x - last) < 1e-9) {
    // Keep text stable and ensure metadata updated (no animation).
    el.textContent = targetText;
    try { el.dataset.ppxPriceLast = String(x); } catch (_) {}
    _dashboardDetailPriceAnimCur = x;
    _dashboardDetailPriceAnimTo = x;
    return;
  }

  // Retarget gracefully: animate from current displayed number if we have it,
  // otherwise from the previous target/last value.
  var from =
    _dashboardDetailPriceAnimEl === el && Number.isFinite(_dashboardDetailPriceAnimCur)
      ? _dashboardDetailPriceAnimCur
      : last;

  dashboardDetailCancelPriceAnim();
  _dashboardDetailPriceAnimEl = el;
  _dashboardDetailPriceAnimCur = from;
  _dashboardDetailPriceAnimTo = x;
  _dashboardDetailPriceAnimStartMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  _dashboardDetailPriceAnimDurMs =
    opts && Number.isFinite(opts.durationMs)
      ? Math.max(120, Math.min(900, Math.floor(opts.durationMs)))
      : 320;
  _dashboardDetailPriceAnimSym = sym || '';
  _dashboardDetailPriceAnimDec = dec;
  _dashboardDetailPriceAnimUsdInfo = usdInfo || null;

  // Ensure init stays on even if subsequent updates arrive rapidly.
  try { el.dataset.ppxPriceInit = '1'; } catch (_) {}
  try { el.dataset.ppxPriceLast = String(x); } catch (_) {}

  _dashboardDetailPriceAnimRaf = requestAnimationFrame(function step() {
    if (!_dashboardDetailPriceAnimEl) return;
    var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var t = (now - _dashboardDetailPriceAnimStartMs) / _dashboardDetailPriceAnimDurMs;
    if (!Number.isFinite(t)) t = 1;
    var p = t >= 1 ? 1 : t <= 0 ? 0 : dashboardDetailEaseOutCubic(t);
    var v = _dashboardDetailPriceAnimCur + (_dashboardDetailPriceAnimTo - _dashboardDetailPriceAnimCur) * p;
    // Update displayed text without parsing/reading layout.
    _dashboardDetailPriceAnimEl.textContent = dashboardDetailFmtBigPrice(
      _dashboardDetailPriceAnimSym,
      v,
      _dashboardDetailPriceAnimDec,
      _dashboardDetailPriceAnimUsdInfo
    );
    if (t >= 1) {
      _dashboardDetailPriceAnimEl.textContent = dashboardDetailFmtBigPrice(
        _dashboardDetailPriceAnimSym,
        _dashboardDetailPriceAnimTo,
        _dashboardDetailPriceAnimDec,
        _dashboardDetailPriceAnimUsdInfo
      );
      _dashboardDetailPriceAnimCur = _dashboardDetailPriceAnimTo;
      _dashboardDetailPriceAnimRaf = 0;
      return;
    }
    _dashboardDetailPriceAnimRaf = requestAnimationFrame(step);
  });
}

function dashboardDetailFmtDeltaLine(sym, curVal, prevVal, decimals, usdInfo) {
  const cur = parseFloat(String(curVal == null ? '' : curVal).replace(/,/g, '').trim());
  const prev = parseFloat(String(prevVal == null ? '' : prevVal).replace(/,/g, '').trim());
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || Math.abs(prev) < 1e-12) return { text: '—', dir: 'flat' };
  const dRaw = cur - prev;
  if (Math.abs(dRaw) < 1e-12) return { text: '—', dir: 'flat' };
  const d = usdInfo && usdInfo.usdMode ? dRaw * usdInfo.usdMult : dRaw;
  const pct = (dRaw / prev) * 100;
  const up = dRaw > 0;
  const dec = usdInfo && usdInfo.usdMode ? 2 : (Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2);
  const unit = usdInfo && usdInfo.usdMode ? '$' : (sym ? `${sym} ` : '');
  const spec = {
    dir: up ? 'up' : 'down',
    absMag: Math.abs(d),
    pctMag: Math.abs(pct),
    dec: dec,
    unit: unit,
  };
  spec.text = dashboardDetailFormatDeltaText(spec);
  return spec;
}

function dashboardDetailFormatDeltaText(spec) {
  if (!spec || spec.dir === 'flat' || !Number.isFinite(spec.absMag) || !Number.isFinite(spec.pctMag)) return '—';
  const up = spec.dir === 'up';
  const arrow = up ? '↑' : '↓';
  const mag = formatNumberCommas(Math.abs(spec.absMag), spec.dec, spec.dec);
  const pctStr = formatNumberCommas(Math.abs(spec.pctMag), 2, 2);
  const unit = spec.unit || '';
  return `${arrow} ${unit}${mag} (${up ? '+' : '-'}${pctStr}%)`;
}

function dashboardDetailDeltaAnimContextKey(row, priceKey) {
  const cid = row && row.countryId != null ? String(row.countryId) : '';
  const pk = priceKey != null ? String(priceKey) : '';
  return `${cid}|${pk}`;
}

function dashboardDetailCancelDeltaAnim() {
  if (_dashboardDetailDeltaAnimRaf) {
    cancelAnimationFrame(_dashboardDetailDeltaAnimRaf);
    _dashboardDetailDeltaAnimRaf = 0;
  }
}

function dashboardDetailResetDeltaAnimState() {
  dashboardDetailCancelDeltaAnim();
  _dashboardDetailDeltaAnimKey = '';
  _dashboardDetailLastDeltaNums = null;
}

function dashboardDetailApplyChartDelta(el, delta, opts) {
  if (!el) return;
  const dir = delta && delta.dir ? delta.dir : 'flat';
  el.classList.toggle('is-up', dir === 'up');
  el.classList.toggle('is-down', dir === 'down');

  if (!delta || dir === 'flat' || !Number.isFinite(delta.absMag) || !Number.isFinite(delta.pctMag)) {
    dashboardDetailCancelDeltaAnim();
    el.textContent = (delta && delta.text) || '—';
    _dashboardDetailDeltaAnimKey = '';
    _dashboardDetailLastDeltaNums = null;
    return;
  }

  const animate = !(opts && opts.animate === false);
  const prefersReducedMotion = dashboardDetailPrefersReducedMotion();
  const animKey = (opts && opts.animKey) || '';
  const from = opts && opts.from;
  const sameContext = animKey && animKey === _dashboardDetailDeltaAnimKey && from;
  const canTween =
    animate &&
    !prefersReducedMotion &&
    sameContext &&
    from.dir === dir &&
    Number.isFinite(from.absMag) &&
    Number.isFinite(from.pctMag);

  if (!canTween) {
    dashboardDetailCancelDeltaAnim();
    el.textContent = dashboardDetailFormatDeltaText(delta);
    _dashboardDetailDeltaAnimKey = animKey;
    _dashboardDetailLastDeltaNums = {
      dir: dir,
      absMag: delta.absMag,
      pctMag: delta.pctMag,
      dec: delta.dec,
      unit: delta.unit,
    };
    return;
  }

  dashboardDetailCancelDeltaAnim();
  const startAbs = from.absMag;
  const startPct = from.pctMag;
  const endAbs = delta.absMag;
  const endPct = delta.pctMag;
  const duration =
    opts && Number.isFinite(opts.durationMs)
      ? Math.max(120, Math.min(900, Math.floor(opts.durationMs)))
      : 420;
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();

  const tick = function (now) {
    const t = Math.min(1, (now - t0) / duration);
    const ease = 1 - Math.pow(1 - t, 3);
    const frame = {
      dir: dir,
      absMag: startAbs + (endAbs - startAbs) * ease,
      pctMag: startPct + (endPct - startPct) * ease,
      dec: delta.dec,
      unit: delta.unit,
    };
    el.textContent = dashboardDetailFormatDeltaText(frame);
    if (t < 1) {
      _dashboardDetailDeltaAnimRaf = requestAnimationFrame(tick);
      return;
    }
    _dashboardDetailDeltaAnimRaf = 0;
    el.textContent = dashboardDetailFormatDeltaText(delta);
    _dashboardDetailDeltaAnimKey = animKey;
    _dashboardDetailLastDeltaNums = {
      dir: dir,
      absMag: endAbs,
      pctMag: endPct,
      dec: delta.dec,
      unit: delta.unit,
    };
  };
  _dashboardDetailDeltaAnimRaf = requestAnimationFrame(tick);
}

function dashboardDetailScheduleChartResize() {
  clearTimeout(_dashboardDetailChartResizeT);
  _dashboardDetailChartResizeT = window.setTimeout(function () {
    _dashboardDetailChartResizeT = 0;
    try {
      if (_dashboardDetailChart) _dashboardDetailChart.resize();
    } catch (_) {}
  }, 72);
}

const DASHBOARD_DETAIL_CHART_CCY = {
  458: 'MYR', 702: 'SGD', 96: 'BND', 360: 'IDR', 764: 'THB', 608: 'PHP', 116: 'KHR',
  104: 'MMK', 704: 'VND', 418: 'LAK', 344: 'HKD', 156: 'CNY', 158: 'TWD', 392: 'JPY',
  410: 'KRW', 356: 'INR', 496: 'MNT', 586: 'PKR', 50: 'BDT', 144: 'LKR', 524: 'NPR',
  64: 'BTN', 462: 'MVR', 4: 'AFN', 398: 'KZT', 860: 'UZS', 762: 'TJS', 795: 'TMT',
  784: 'AED', 682: 'SAR', 634: 'QAR', 414: 'KWD', 48: 'BHD', 512: 'OMR', 801: 'AUD',
  626: 'USD', 376: 'ILS', 400: 'JOD', 422: 'LBP', 368: 'IQD', 364: 'IRR', 887: 'YER',
  840: 'USD', 124: 'CAD', 484: 'MXN', 320: 'GTQ', 188: 'CRC', 591: 'PAB',
  826: 'GBP', 372: 'EUR', 250: 'EUR', 276: 'EUR', 528: 'EUR', 56: 'EUR', 756: 'CHF',
  40: 'EUR', 380: 'EUR', 724: 'EUR', 620: 'EUR',
  208: 'EUR', 578: 'NOK', 752: 'EUR', 246: 'EUR', 616: 'EUR', 203: 'EUR', 348: 'EUR',
  554: 'NZD', 242: 'FJD', 882: 'WST', 776: 'TOP',
};

function dashboardFmtHiPerL(sym, n, decimals) {
  if (appHighlightUsdOn()) {
    const mult = getAppUsdMultiplier(sym);
    const x = parseFloat(String(n == null ? '' : n).replace(/,/g, '').trim());
    if (!Number.isFinite(x) || mult == null) return 'Unavailable';
    const usd = x * mult;
    return `$${formatNumberCommas(usd, 2, 2)}/L`;
  }
  const s = fmtPerL(sym, n, decimals);
  return s === '—' ? 'Unavailable' : s;
}

function dashboardFmtDeltaPerL(sym, currentVal, prevVal, decimals) {
  const cur = parseFloat(String(currentVal).replace(/,/g, ''));
  const prev = parseFloat(String(prevVal).replace(/,/g, ''));
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return '-';
  if (appHighlightUsdOn()) {
    const mult = getAppUsdMultiplier(sym);
    if (mult == null) return '-';
    const diff = cur * mult - prev * mult;
    if (Math.abs(diff) < 1e-9) return '-';
    const mag = formatNumberCommas(Math.abs(diff), 2, 2);
    return diff > 0 ? `+$${mag}` : `-$${mag}`;
  }
  const dec = Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2;
  if (cur.toFixed(dec) === prev.toFixed(dec)) return '-';
  const diff = cur - prev;
  const mag = formatNumberCommas(Math.abs(diff), dec, dec);
  return diff > 0 ? `+${sym} ${mag}` : `-${sym} ${mag}`;
}

function dashboardDetailHiFmtPrice(sym, n, dec) {
  const s = dashboardFmtHiPerL(sym, n, dec);
  return s === 'Unavailable' ? '—' : s;
}

function dashboardDetailHiDeltaDiffNum(sym, curVal, prevVal) {
  const cur = parseFloat(String(curVal == null ? '' : curVal).replace(/,/g, '').trim());
  const prev = parseFloat(String(prevVal == null ? '' : prevVal).replace(/,/g, '').trim());
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return NaN;
  if (appHighlightUsdOn()) {
    const mult = getAppUsdMultiplier(sym);
    if (mult == null) return NaN;
    return cur * mult - prev * mult;
  }
  return cur - prev;
}

function dashboardDetailRenderHiRows(rows) {
  const el = document.getElementById('app-dashboard-detail-hi-lines');
  if (!el) return;
  const list = rows || [];
  if (!list.length) {
    el.innerHTML = '';
    return;
  }

  // Status rows (loading / unavailable).
  if (list.length === 1 && list[0] && list[0].status != null) {
    try { delete el.dataset.ppxHiStruct; } catch (_) {}
    try { delete el.dataset.ppxHiInit; } catch (_) {}
    const msg = String(list[0].status);
    el.innerHTML =
      `<div class="hi-row"><span class="hi-k">${list[0].label || 'Prices'}</span><span class="hi-v hi-v--alone">${msg}</span></div>`;
    return;
  }

  const structKey = list
    .map(function (r) {
      return r && r.label != null ? String(r.label) : '';
    })
    .join('\0');
  const sameStruct = el.dataset.ppxHiStruct === structKey;
  if (!sameStruct) {
    el.dataset.ppxHiStruct = structKey;
    try { delete el.dataset.ppxHiInit; } catch (_) {}
    dashboardDetailResetHiRowNumAnim(el);
    el.innerHTML = list
      .map(function (r, i) {
        const k = r.label || '—';
        const hasDelta = r.prevRaw != null && String(r.prevRaw).trim() !== '';
        if (hasDelta) {
          return (
            `<div class="hi-row" data-hi-idx="${i}">` +
            `<span class="hi-k">${k}</span>` +
            `<div class="hi-price-block">` +
            `<span class="hi-v"></span>` +
            `<span class="hi-delta" aria-label="Change vs previous update"></span>` +
            `</div></div>`
          );
        }
        return (
          `<div class="hi-row" data-hi-idx="${i}">` +
          `<span class="hi-k">${k}</span>` +
          `<span class="hi-v hi-v--alone"></span>` +
          `</div>`
        );
      })
      .join('');
  }

  const hiInit = el.dataset.ppxHiInit === '1';
  const animateHi = hiInit && !dashboardDetailPrefersReducedMotion();

  list.forEach(function (r, i) {
    const rowEl = el.querySelector(`.hi-row[data-hi-idx="${i}"]`);
    if (!rowEl) return;
    const priceEl = rowEl.querySelector('.hi-v');
    const deltaEl = rowEl.querySelector('.hi-delta');
    const sym = r.sym;
    const dec = r.dec;
    if (priceEl) {
      dashboardDetailAnimateNumber(
        priceEl,
        r.priceRaw,
        function (v) {
          return dashboardDetailHiFmtPrice(sym, v, dec);
        },
        { animate: animateHi, durationMs: 300, fallback: '—' }
      );
    }
    if (deltaEl && r.prevRaw != null && String(r.prevRaw).trim() !== '') {
      const diffFmt = function (diff) {
        const cur = parseFloat(String(r.priceRaw == null ? '' : r.priceRaw).replace(/,/g, '').trim());
        const prev = parseFloat(String(r.prevRaw == null ? '' : r.prevRaw).replace(/,/g, '').trim());
        if (!Number.isFinite(cur) || !Number.isFinite(prev)) return '—';
        if (appHighlightUsdOn()) {
          const mult = getAppUsdMultiplier(sym);
          if (mult == null) return '—';
          const prevUsd = prev * mult;
          const curUsd = cur * mult;
          if (Math.abs(curUsd - prevUsd) < 1e-9) return '—';
          const mag = formatNumberCommas(Math.abs(diff), 2, 2);
          return diff > 0 ? `+$${mag}` : `-$${mag}`;
        }
        const d = Number.isFinite(dec) && dec >= 0 ? Math.min(20, Math.floor(dec)) : 2;
        if (cur.toFixed(d) === prev.toFixed(d)) return '—';
        const mag = formatNumberCommas(Math.abs(diff), d, d);
        return diff > 0 ? `+${sym} ${mag}` : `-${sym} ${mag}`;
      };
      const endDiff = dashboardDetailHiDeltaDiffNum(sym, r.priceRaw, r.prevRaw);
      dashboardDetailAnimateNumber(
        deltaEl,
        endDiff,
        diffFmt,
        { animate: animateHi && Number.isFinite(endDiff), durationMs: 300, fallback: '—' }
      );
    }
  });

  try { el.dataset.ppxHiInit = '1'; } catch (_) {}
}

function dashboardRowUsesPerProviderFuelTiers(row) {
  const cid = +row.countryId;
  if (cid === 702 && row.sgProvider != null && String(row.sgProvider).trim() !== '') return true;
  if (cid === 344 && row.hkProvider != null && String(row.hkProvider).trim() !== '') return true;
  return false;
}

/** Detail / chart fuel lines that actually exist in `seriesAsc` (per-provider SG/HK must not show empty grades). */
function dashboardDetailFuelsFromSeries(row, seriesAsc, presetList) {
  const fuels = [];
  const chartKeys = [];
  (presetList || ['entry', 'mid', 'premium', 'diesel', 'premium_diesel']).forEach(function (p) {
    const meta = dashboardFuelMetaForRow(row, p);
    if (!meta || meta.key === '__none__') return;
    if (seriesAsc && seriesAsc.length && dashboardLastNumericInSeries(seriesAsc, meta.key) == null) return;
    const label =
      p === 'premium_diesel'
        ? dashboardFuelTypeShortLabel(meta.key, row.countryId)
        : dashboardDetailFuelLabel(p);
    fuels.push({ label: label, key: meta.key, sym: meta.sym, dec: meta.dec });
    chartKeys.push({ key: meta.key, label: label });
  });
  return { fuels: fuels, chartKeys: chartKeys };
}

function dashboardDetailHighlightSpec(row, seriesAsc) {
  const cid = +row.countryId;
  const parts = dashboardRowDisplayParts(row);
  const cname = parts.country || dashboardCountryName(cid) || '—';

  if (cid === 458) {
    const isEast = row.myRegion === 'SabahSarawak';
    const dieselKey = isEast ? 'diesel_eastmsia' : 'diesel';
    const dieselLabel = dashboardDetailFuelLabel('diesel');
    return {
      title: isEast ? 'East Malaysia' : 'West Malaysia',
      countryName: cname,
      fuels: [
        { label: dashboardDetailFuelLabel('my_budi95'), key: 'ron95_budi95', sym: 'MYR', dec: 2 },
        { label: dashboardDetailFuelLabel('mid'), key: 'ron95', sym: 'MYR', dec: 2 },
        { label: dashboardDetailFuelLabel('premium'), key: 'ron97', sym: 'MYR', dec: 2 },
        { label: dieselLabel, key: dieselKey, sym: 'MYR', dec: 2 },
      ],
      chartKeys: [
        { key: 'ron95_budi95', label: dashboardDetailFuelLabel('my_budi95'), color: '#9333ea' },
        { key: 'ron95', label: dashboardDetailFuelLabel('mid'), color: '#fbbf24' },
        { key: 'ron97', label: dashboardDetailFuelLabel('premium'), color: '#16a34a' },
        { key: dieselKey, label: dieselLabel, color: cssVar('--chart-line-muted', '#111827') },
      ],
    };
  }

  if (cid === 702) {
    const prov = row.sgProvider ? String(row.sgProvider).trim() : 'National';
    const tiered = dashboardDetailFuelsFromSeries(row, seriesAsc, ['entry', 'mid', 'premium', 'diesel']);
    return {
      title: prov,
      countryName: cname,
      fuels: tiered.fuels,
      chartKeys: tiered.chartKeys,
    };
  }

  if (cid === 344) {
    const prov = row.hkProvider ? String(row.hkProvider).trim() : 'National';
    const vf = typeof HK_FUELS !== 'undefined' ? HK_FUELS : [
      { key: 'standard_petrol', label: 'Standard petrol' },
      { key: 'premium_petrol', label: 'Premium petrol' },
      { key: 'diesel', label: 'Diesel' },
    ];
    const hkDetailPreset = { standard_petrol: 'entry', premium_petrol: 'premium', diesel: 'diesel' };
    const fuels = [];
    const chartKeys = [];
    vf.forEach(function (f) {
      if (seriesAsc && seriesAsc.length && dashboardLastNumericInSeries(seriesAsc, f.key) == null) return;
      const preset = hkDetailPreset[f.key] || 'mid';
      fuels.push({ label: dashboardDetailFuelLabel(preset), key: f.key, sym: 'HKD', dec: 2 });
      chartKeys.push({ key: f.key, label: dashboardDetailFuelLabel(preset) });
    });
    return {
      title: prov,
      countryName: cname,
      fuels: fuels,
      chartKeys: chartKeys,
    };
  }

  const tiered = dashboardDetailFuelsFromSeries(row, seriesAsc, ['entry', 'mid', 'premium', 'diesel']);
  const fuels = tiered.fuels;
  const chartKeys = tiered.chartKeys;
  const title = parts.region && parts.region !== 'National' ? parts.region : cname;
  return { title: title, countryName: cname, fuels: fuels, chartKeys: chartKeys };
}

function dashboardEnsureChartJs() {
  if (typeof window.Chart !== 'undefined') return Promise.resolve();
  if (!_dashboardDetailChartJsPromise) {
    _dashboardDetailChartJsPromise = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js';
      s.defer = true;
      s.onload = function () { resolve(); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  return _dashboardDetailChartJsPromise;
}

function dashboardDetailDestroyChart() {
  if (_dashboardDetailChart) {
    try { _dashboardDetailChart.destroy(); } catch (_) {}
    _dashboardDetailChart = null;
  }
}

function dashboardDetailScrubEventCanvasX(ev, chart) {
  if (!ev || !chart) return null;
  try {
    var ChartLib = typeof Chart !== 'undefined' ? Chart : typeof window !== 'undefined' ? window.Chart : null;
    if (ChartLib && ChartLib.helpers && typeof ChartLib.helpers.getRelativePosition === 'function') {
      var pos = ChartLib.helpers.getRelativePosition(ev, chart);
      if (pos && Number.isFinite(pos.x)) return pos.x;
    }
  } catch (_) {}
  try {
    var canvas = chart.canvas;
    var area = chart.chartArea;
    if (!canvas || !area) return null;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width) return null;
    var rx = (ev.clientX - rect.left) / rect.width;
    return area.left + rx * (area.right - area.left);
  } catch (_) {
    return null;
  }
}

var _ppxDetailCrosshairPlugin = {
  id: 'ppxDetailCrosshair',
  // Split-opacity hover: manual fill + line per clip segment.
  // beforeDatasetDraw cancels default draw; afterDatasetsDraw paints inactive right then active left.
  _wm: typeof WeakMap !== 'undefined' ? new WeakMap() : null,
  _getState: function (chart) {
    try {
      if (this._wm) {
        var s = this._wm.get(chart);
        if (!s) {
          s = { orig: null, animUntil: 0, raf: 0, lastIndex: null, lastIndexAt: 0, inactiveCtxSave: false };
          this._wm.set(chart, s);
        }
        return s;
      }
    } catch (_) {}
    // Fallback: stash on chart instance (rare path; WeakMap should exist).
    chart.__ppxDetailCrosshairState = chart.__ppxDetailCrosshairState || { orig: null, animUntil: 0, raf: 0, lastIndex: null, lastIndexAt: 0, inactiveCtxSave: false };
    return chart.__ppxDetailCrosshairState;
  },
  _hasActive: function (chart) {
    try {
      var actives = typeof chart.getActiveElements === 'function' ? chart.getActiveElements() : [];
      return !!(actives && actives.length && actives[0] && actives[0].element);
    } catch (_) {
      return false;
    }
  },
  _activeEl: function (chart) {
    try {
      var actives = typeof chart.getActiveElements === 'function' ? chart.getActiveElements() : [];
      if (!actives || !actives.length) return null;
      return actives[0] || null;
    } catch (_) {
      return null;
    }
  },
  _splitX: function (chart, area, snappedX) {
    var raw = chart && chart.$ppxScrubCursorX;
    var x = Number.isFinite(raw) ? raw : snappedX;
    if (!Number.isFinite(x)) return null;
    return Math.max(area.left, Math.min(area.right, x));
  },
  _mkFill: function (ctx, top, bottom, stroke, alphaTop, alphaBottom) {
    try {
      var t = Number(top);
      var b = Number(bottom);
      if (!Number.isFinite(t) || !Number.isFinite(b) || b <= t) return withAlpha(stroke, alphaTop || 0.12);
      var g = ctx.createLinearGradient(0, t, 0, b);
      g.addColorStop(0, withAlpha(stroke, alphaTop));
      g.addColorStop(1, withAlpha(stroke, alphaBottom != null ? alphaBottom : 0));
      return g;
    } catch (_) {
      return withAlpha(stroke, alphaTop || 0.12);
    }
  },
  _strokeColor: function (ds, orig) {
    return String((orig && orig.borderColor) || (ds && ds.borderColor) || '#16a34a');
  },
  _prefersDarkScheme: function () {
    try {
      return typeof window !== 'undefined' && window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch (_) {
      return false;
    }
  },
  _parseRgbTriplet: function (color) {
    if (!color) return null;
    var s = String(color).trim();
    var m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
    if (m) return [+m[1], +m[2], +m[3]];
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) {
      var hex = s.slice(1);
      var full = hex.length === 3
        ? hex.split('').map(function (ch) { return ch + ch; }).join('')
        : hex;
      return [
        parseInt(full.slice(0, 2), 16),
        parseInt(full.slice(2, 4), 16),
        parseInt(full.slice(4, 6), 16),
      ];
    }
    return null;
  },
  _mixStrokeTowardsGrey: function (color, dark, amount) {
    var rgb = this._parseRgbTriplet(color);
    if (!rgb) return color;
    var t = amount == null ? 0.4 : Number(amount);
    if (!Number.isFinite(t)) t = 0.4;
    t = Math.max(0, Math.min(1, t));
    var g = dark ? 100 : 180;
    var r = Math.round(rgb[0] + (g - rgb[0]) * t);
    var gr = Math.round(rgb[1] + (g - rgb[1]) * t);
    var b = Math.round(rgb[2] + (g - rgb[2]) * t);
    return 'rgb(' + r + ', ' + gr + ', ' + b + ')';
  },
  _inactiveStrokeColor: function (stroke) {
    return this._mixStrokeTowardsGrey(stroke, this._prefersDarkScheme(), 0.6);
  },
  _drawLineStroke: function (chart, meta, controller) {
    var ctx = chart && chart.ctx;
    var ds = chart && chart.data && chart.data.datasets && meta && meta.index != null
      ? chart.data.datasets[meta.index]
      : null;
    if (!ctx || !controller || !ds || typeof controller.draw !== 'function') return;
    var savedFill = ds.fill;
    var savedBg = ds.backgroundColor;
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
    var ctx = chart && chart.ctx;
    var ds = chart && chart.data && chart.data.datasets && meta && meta.index != null
      ? chart.data.datasets[meta.index]
      : null;
    if (!ctx || !controller || !ds) return;
    if (Number.isFinite(lineAlpha)) {
      try { ctx.globalAlpha = lineAlpha; } catch (_) {}
    }
    this._applyRoundLineStyle(ctx, ds);
    if (fillKind) this._applyAreaFill(chart, ds, stroke, fillKind);
    this._syncLineFill(meta, ds);
    this._drawDatasetFill(chart, meta);
    this._drawLineStroke(chart, meta, controller);
    try { ctx.globalAlpha = 1; } catch (_) {}
  },
  beforeDatasetDraw: function (chart, args) {
    try {
      if (!chart || !args || args.index !== 0) return;
      var ds = chart.data && chart.data.datasets && chart.data.datasets[0];
      if (!ds || !ds.showLine) return;
      args.cancel = true;
    } catch (_) {}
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
    var isInactive = kind === 'inactive';
    var topKey = isInactive ? '--chart-inactive-fill-top' : '--chart-active-fill-top';
    var bottomKey = isInactive ? '--chart-inactive-fill-bottom' : '--chart-active-fill-bottom';
    var topDefault = isInactive ? '0.10' : '0.35';
    var bottomDefault = '0.0';
    var top = parseFloat(cssVar(topKey, topDefault));
    var bottom = parseFloat(cssVar(bottomKey, bottomDefault));
    if (!Number.isFinite(top)) top = parseFloat(topDefault);
    if (!Number.isFinite(bottom)) bottom = 0;
    return { top: top, bottom: bottom };
  },
  _applyAreaFill: function (chart, ds, stroke, kind) {
    if (!chart || !ds || ds.fill === false) return;
    var area = chart.chartArea;
    var ctx = chart.ctx;
    if (!area || !ctx) return;
    var stops = this._fillStops(kind);
    ds.backgroundColor = this._mkFill(ctx, area.top, area.bottom, stroke, stops.top, stops.bottom);
  },
  _syncLineFill: function (meta, ds) {
    try {
      var line = meta && meta.dataset;
      if (line && line.options && ds) line.options.backgroundColor = ds.backgroundColor;
    } catch (_) {}
  },
  _drawDatasetFill: function (chart, meta) {
    if (!chart || !meta || typeof chart.notifyPlugins !== 'function') return;
    try {
      chart.notifyPlugins('beforeDatasetDraw', {
        meta: meta,
        index: meta.index != null ? meta.index : 0,
        cancelable: true,
      });
    } catch (_) {}
  },
  _captureOrig: function (chart, ds) {
    return {
      borderColor: ds.borderColor,
      backgroundColor: ds.backgroundColor,
      borderWidth: ds.borderWidth,
      pointRadius: ds.pointRadius,
      pointBackgroundColor: ds.pointBackgroundColor,
      pointBorderColor: ds.pointBorderColor,
      pointBorderWidth: ds.pointBorderWidth,
      tension: ds.tension,
      stepped: ds.stepped,
      cubicInterpolationMode: ds.cubicInterpolationMode,
      borderCapStyle: ds.borderCapStyle,
      borderJoinStyle: ds.borderJoinStyle,
      fill: ds.fill,
      showLine: ds.showLine,
    };
  },
  _restore: function (ds, orig) {
    if (!orig) return;
    for (var k in orig) {
      try { ds[k] = orig[k]; } catch (_) {}
    }
  },
  beforeDatasetsDraw: function (chart) {
    try {
      if (!chart) return;
      var area = chart.chartArea;
      if (!area) return;
      var ds = chart.data && chart.data.datasets && chart.data.datasets[0] ? chart.data.datasets[0] : null;
      if (!ds) return;
      var ctx = chart.ctx;
      if (!ctx) return;

      // No scrub/hover: full-width gradient from chartArea top → bottom (rebuilt every frame for resize).
      if (!this._hasActive(chart)) {
        this._applyRoundLineStyle(ctx, ds);
        this._applyAreaFill(chart, ds, this._strokeColor(ds, null), 'active');
        return;
      }

      var a = this._activeEl(chart);
      if (!a || !a.element) return;
      var el = a.element;
      if (!Number.isFinite(el.x)) return;

      var st = this._getState(chart);
      if (!st.orig) st.orig = this._captureOrig(chart, ds);
      var h = area.bottom - area.top;
      if (!Number.isFinite(h) || h <= 0) return;

      var splitX = this._splitX(chart, area, el.x);
      if (!Number.isFinite(splitX)) return;

      // Hover: capture orig + inactive fill stops for manual split draw in afterDatasetsDraw.
      var inactiveAlpha = parseFloat(cssVar('--chart-inactive-alpha', '0.25'));
      if (!Number.isFinite(inactiveAlpha)) inactiveAlpha = 0.25;
      inactiveAlpha = Math.max(0.12, Math.min(0.45, inactiveAlpha));

      var stroke = String(st.orig.borderColor || ds.borderColor || '#16a34a');
      var inactiveStroke = this._inactiveStrokeColor(stroke);
      ds.borderColor = inactiveStroke;
      ds.borderWidth = st.orig.borderWidth || 2;
      ds.pointRadius = 0;
      ds.pointBorderWidth = 0;

      this._applyAreaFill(chart, ds, inactiveStroke, 'inactive');
      ds.fill = st.orig.fill !== false;

      this._applyRoundLineStyle(ctx, ds);
    } catch (_) {}
  },
  afterDatasetsDraw: function (chart) {
    try {
      if (!chart) return;
      var area = chart.chartArea;
      if (!area) return;
      var ctx = chart.ctx;
      if (!ctx) return;

      var stEarly = this._getState(chart);
      if (stEarly.inactiveCtxSave) {
        try { ctx.restore(); } catch (_) {}
        stEarly.inactiveCtxSave = false;
      }
      try { ctx.globalAlpha = 1; } catch (_) {}

      var ds = chart.data && chart.data.datasets && chart.data.datasets[0] ? chart.data.datasets[0] : null;
      if (!ds) return;
      var meta = typeof chart.getDatasetMeta === 'function' ? chart.getDatasetMeta(0) : null;
      var controller = meta && meta.controller ? meta.controller : null;
      if (!controller || typeof controller.draw !== 'function') return;

      var h = area.bottom - area.top;
      if (!Number.isFinite(h) || h <= 0) return;

      if (!this._hasActive(chart)) {
        if (!ds.showLine) return;
        var idleStroke = this._strokeColor(ds, null);
        this._applyRoundLineStyle(ctx, ds);
        this._drawFillThenLine(chart, meta, controller, idleStroke, 'active', 1);
        return;
      }

      var st = this._getState(chart);
      this._restore(ds, st.orig);

      var a = this._activeEl(chart);
      if (!a || !a.element) return;
      var el = a.element;
      var dotX = el.x;
      var y = el.y;
      if (!Number.isFinite(dotX) || !Number.isFinite(y)) return;

      var splitX = this._splitX(chart, area, dotX);
      if (!Number.isFinite(splitX)) return;

      var inactiveAlpha = parseFloat(cssVar('--chart-inactive-alpha', '0.25'));
      if (!Number.isFinite(inactiveAlpha)) inactiveAlpha = 0.25;
      inactiveAlpha = Math.max(0.12, Math.min(0.45, inactiveAlpha));

      var stroke = String(st.orig.borderColor || ds.borderColor || '#16a34a');
      ds.borderColor = stroke;
      ds.borderWidth = st.orig.borderWidth || 2;
      ds.pointRadius = 0;
      ds.pointBorderWidth = 0;
      if (st.orig) ds.fill = st.orig.fill !== false ? st.orig.fill : true;

      var activeStroke = stroke;
      var inactiveStroke = this._inactiveStrokeColor(stroke);

      // Inactive pass — right of pointer.
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, area.top, Math.max(0, area.right - splitX), h);
      ctx.clip();
      ds.borderColor = inactiveStroke;
      this._drawFillThenLine(chart, meta, controller, inactiveStroke, 'inactive', inactiveAlpha);
      ctx.restore();

      // Active pass — left of pointer.
      ctx.save();
      ctx.beginPath();
      ctx.rect(area.left, area.top, Math.max(0, splitX - area.left), h);
      ctx.clip();
      ds.borderColor = activeStroke;
      this._drawFillThenLine(chart, meta, controller, activeStroke, 'active', 1);
      ctx.restore();

      // Crosshair at pointer X (not snapped point X).
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = cssVar('--chart-hover-line', cssVar('--chart-crosshair', 'rgba(0,0,0,0.14)'));
      var lineW = parseFloat(cssVar('--chart-hover-line-width', '0.75'));
      if (!Number.isFinite(lineW)) lineW = 0.75;
      ctx.lineWidth = Math.max(0.5, Math.min(1.25, lineW));
      var lineA = parseFloat(cssVar('--chart-hover-line-alpha', '0.08'));
      if (!Number.isFinite(lineA)) lineA = 0.08;
      ctx.globalAlpha = Math.min(1, Math.max(0.04, lineA));
      ctx.moveTo(splitX, area.top);
      ctx.lineTo(splitX, area.bottom);
      ctx.stroke();
      ctx.restore();

      // Dot on nearest data point (snapped x/y).
      var idx = Number.isFinite(a.index) ? a.index : null;
      var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (idx != null && st.lastIndex !== idx) {
        st.lastIndex = idx;
        st.lastIndexAt = now;
        st.animUntil = now + 260;
      }
      var t = 0;
      if (st.lastIndexAt) t = Math.max(0, Math.min(1, (now - st.lastIndexAt) / 240));
      var ease = 1 - Math.pow(1 - t, 3);
      var r = 3.2 + 0.8 * (1 - ease);

      ctx.save();
      ctx.beginPath();
      ctx.fillStyle = activeStroke;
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

      // Keep animating the pulse for a short window without calling chart.update().
      if (st.animUntil && now < st.animUntil) {
        if (!st.raf) {
          st.raf = requestAnimationFrame(function () {
            try { st.raf = 0; chart.draw(); } catch (_) { st.raf = 0; }
          });
        }
      }
    } catch (_) {}
  },
  afterDraw: function (chart) {
    try {
      if (!chart) return;
      var st = this._getState(chart);
      if (st.inactiveCtxSave && chart.ctx) {
        try { chart.ctx.restore(); } catch (_) {}
        st.inactiveCtxSave = false;
        try { if ('filter' in chart.ctx) chart.ctx.filter = 'none'; } catch (_) {}
      }
      if (!this._hasActive(chart)) return;
      var ds = chart.data && chart.data.datasets && chart.data.datasets[0] ? chart.data.datasets[0] : null;
      if (!ds) return;
      this._restore(ds, st.orig);
      st.orig = null;
    } catch (_) {}
  },
};

var _dashboardDetailScrubActive = false;
var _dashboardDetailScrubPointerId = null;
var _dashboardDetailScrubPointerType = null;
var _dashboardDetailScrubRaf = 0;
var _dashboardDetailScrubCtx = null;
var _dashboardDetailScrubLastIndex = null;
var _dashboardDetailScrubLastHapticAt = 0;

function dashboardDetailScrubMaybeHapticTick() {
  if (!_dashboardDetailScrubActive) return;
  if (_dashboardDetailScrubPointerType === 'mouse') return;
  try {
    var vib = navigator && navigator.vibrate;
    if (typeof vib !== 'function') return;
  } catch (_) {
    return;
  }
  try {
    if (typeof window !== 'undefined' && window.matchMedia) {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    }
  } catch (_) {}
  var now = Date.now();
  if (now - (_dashboardDetailScrubLastHapticAt || 0) < 90) return;
  _dashboardDetailScrubLastHapticAt = now;
  try {
    navigator.vibrate(8);
  } catch (_) {}
}

function dashboardDetailSetXFollowLabel(xPx, text) {
  var ctx = _dashboardDetailScrubCtx;
  if (!ctx || !ctx.xFollowEl || !ctx.chart) return;
  var el = ctx.xFollowEl;
  if (!text) {
    el.textContent = '';
    el.classList.remove('is-on');
    return;
  }
  el.textContent = String(text);
  el.classList.add('is-on');
  // Position: follow crosshair X, clamped to chart area.
  try {
    var area = ctx.chart.chartArea;
    if (!area) return;
    var x = Number(xPx);
    if (!Number.isFinite(x)) return;
    var pad = 10;
    var minX = area.left + pad;
    var maxX = area.right - pad;
    var xc = Math.max(minX, Math.min(maxX, x));
    el.style.left = xc + 'px';
    el.style.transform = 'translateX(-50%)';
  } catch (_) {}
}

function dashboardDetailHasFiniteRowValue(row, key) {
  if (!row || !key) return false;
  try {
    var v = typeof asNum === 'function' ? asNum(row[key]) : parseFloat(String(row[key]).replace(/,/g, ''));
    return Number.isFinite(v);
  } catch (_) {
    return false;
  }
}

function dashboardDetailFirstFiniteRow(rows, key) {
  var src = rows || [];
  for (var i = 0; i < src.length; i++) {
    if (dashboardDetailHasFiniteRowValue(src[i], key)) return src[i];
  }
  return null;
}

function dashboardDetailApplyChartHeaderFromRow(pointRow, opts) {
  var ctx = _dashboardDetailScrubCtx;
  if (!ctx || !ctx.selectedSpec || !ctx.selectedKey) return;
  var selectedSpec = ctx.selectedSpec;
  var key = ctx.selectedKey;
  if (!pointRow || !dashboardDetailHasFiniteRowValue(pointRow, key)) return;
  var baseRow = ctx.baseRow;
  var chartSubEl = ctx.chartSubEl;
  var chartPriceEl = ctx.chartPriceEl;
  var chartDeltaEl = ctx.chartDeltaEl;
  var usdInfo = ctx.usdInfo;
  var regionLabel = ctx.regionLabel;
  var fuelLabel = ctx.fuelLabel;
  var ccyLabel = ctx.ccyLabel;
  if (chartSubEl) {
    var d = typeof fmtDateFromRow === 'function' ? fmtDateFromRow(pointRow) : String(pointRow.date || '');
    var chunks = (opts && opts.includeDate)
      ? [d, regionLabel, fuelLabel, ccyLabel].filter(Boolean)
      : [regionLabel, fuelLabel, ccyLabel].filter(Boolean);
    chartSubEl.textContent = chunks.join(' · ');
  }
  if (chartPriceEl) {
    var dur = _dashboardDetailScrubActive ? 240 : 340;
    dashboardDetailApplyBigPrice(chartPriceEl, selectedSpec.sym, pointRow[key], selectedSpec.dec, usdInfo, { durationMs: dur });
  }
  if (chartDeltaEl) {
    var delta = dashboardDetailFmtDeltaLine(
      selectedSpec.sym,
      pointRow[key],
      baseRow ? baseRow[key] : null,
      selectedSpec.dec,
      usdInfo
    );
    var scrubKey = dashboardDetailDeltaScrubAnimKey(ctx.idleAnimKey);
    var scrubFrom =
      _dashboardDetailLastDeltaNums && _dashboardDetailDeltaAnimKey === scrubKey
        ? _dashboardDetailLastDeltaNums
        : null;
    var scrubDur = _dashboardDetailScrubActive ? 220 : 300;
    dashboardDetailApplyChartDelta(chartDeltaEl, delta, {
      animate: true,
      animKey: scrubKey,
      from: scrubFrom,
      durationMs: scrubDur,
    });
  }
}

function dashboardDetailScrubSetActiveIndex(idx, opts) {
  var ctx = _dashboardDetailScrubCtx;
  if (!ctx || !ctx.chart || !ctx.sliceRows || !ctx.sliceRows.length) return;
  var chart = ctx.chart;
  var rows = ctx.sliceRows;
  var i = Math.max(0, Math.min(rows.length - 1, idx));

  // Walk outward to nearest finite value for selected key.
  var key = ctx.selectedKey;
  if (key) {
    if (!dashboardDetailHasFiniteRowValue(rows[i], key)) {
      var left = i - 1;
      var right = i + 1;
      var found = null;
      while (left >= 0 || right < rows.length) {
        if (left >= 0 && dashboardDetailHasFiniteRowValue(rows[left], key)) { found = left; break; }
        if (right < rows.length && dashboardDetailHasFiniteRowValue(rows[right], key)) { found = right; break; }
        left -= 1;
        right += 1;
      }
      if (found != null) i = found;
    }
  }

  var cursorX = opts && Number.isFinite(opts.cursorX) ? opts.cursorX : null;
  if (cursorX != null) {
    ctx.cursorCanvasX = cursorX;
    chart.$ppxScrubCursorX = cursorX;
  }
  var indexChanged = _dashboardDetailScrubLastIndex !== i;
  var cursorChanged = cursorX != null && ctx._lastSplitCursorX !== cursorX;
  if (!indexChanged && !cursorChanged) return;
  ctx._lastSplitCursorX = cursorX;
  _dashboardDetailScrubLastIndex = i;
  if (indexChanged) dashboardDetailScrubMaybeHapticTick();
  try {
    if (typeof chart.setActiveElements === 'function') {
      chart.setActiveElements([{ datasetIndex: 0, index: i }]);
    }
    chart.update('none');
  } catch (_) {}
  // Keep scrubbed date on the x-axis label only (not in the subtitle line).
  dashboardDetailApplyChartHeaderFromRow(rows[i], { includeDate: false });
  try {
    var actives = typeof chart.getActiveElements === 'function' ? chart.getActiveElements() : [];
    var el = actives && actives[0] && actives[0].element ? actives[0].element : null;
    var labelX = cursorX != null ? cursorX : el && Number.isFinite(el.x) ? el.x : null;
    if (labelX != null && Number.isFinite(labelX)) {
      var d = typeof fmtDateFromRow === 'function' ? fmtDateFromRow(rows[i]) : String(rows[i].date || '');
      dashboardDetailSetXFollowLabel(labelX, d);
    }
  } catch (_) {}
}

function dashboardDetailScrubUpdateFromEvent(ev) {
  var ctx = _dashboardDetailScrubCtx;
  if (!ctx || !ctx.chart || !ev) return;
  var chart = ctx.chart;
  var idx = null;
  try {
    var els =
      typeof chart.getElementsAtEventForMode === 'function'
        ? chart.getElementsAtEventForMode(ev, 'index', { intersect: false }, false)
        : [];
    if (els && els.length && els[0] && Number.isFinite(els[0].index)) idx = els[0].index;
  } catch (_) {}
  if (idx == null) return;
  var cursorX = dashboardDetailScrubEventCanvasX(ev, chart);
  dashboardDetailScrubSetActiveIndex(idx, { cursorX: cursorX });
}

function dashboardDetailScrubEnd() {
  _dashboardDetailScrubActive = false;
  _dashboardDetailScrubPointerId = null;
  _dashboardDetailScrubPointerType = null;
  _dashboardDetailScrubLastIndex = null;
  if (_dashboardDetailScrubRaf) {
    cancelAnimationFrame(_dashboardDetailScrubRaf);
    _dashboardDetailScrubRaf = 0;
  }
  try {
    var cv = document.getElementById('app-dashboard-detail-chart');
    var wrap = cv && cv.closest ? cv.closest('.chart-wrap') : null;
    if (wrap) wrap.classList.remove('is-chart-scrubbing');
  } catch (_) {}
  var ctx = _dashboardDetailScrubCtx;
  if (ctx && ctx.chart) {
    try {
      ctx.chart.$ppxScrubCursorX = null;
      if (typeof ctx.chart.setActiveElements === 'function') ctx.chart.setActiveElements([]);
      ctx.chart.update('none');
    } catch (_) {}
  }
  if (ctx) {
    ctx.cursorCanvasX = null;
    ctx._lastSplitCursorX = null;
  }
  // Restore idle header (latest + window delta) from the last paint.
  if (ctx && ctx.idleRow) {
    dashboardDetailApplyChartHeaderFromRow(ctx.idleRow, { includeDate: false });
    if (ctx.chartSubEl) ctx.chartSubEl.textContent = ctx.idleSubText || ctx.chartSubEl.textContent;
    if (ctx.xFollowEl) {
      ctx.xFollowEl.textContent = '';
      ctx.xFollowEl.classList.remove('is-on');
    }
    if (ctx.chartDeltaEl && ctx.idleDelta) {
      dashboardDetailApplyChartDelta(ctx.chartDeltaEl, ctx.idleDelta, { animate: true, animKey: ctx.idleAnimKey || '' });
    }
  }
}

var _ppxDetailEmptyChartPlugin = {
  id: 'ppxDetailEmptyChartMsg',
  afterDraw: function (chart) {
    try {
      var msg = chart && chart.$ppxEmptyMessage;
      if (!msg) return;
      var c = chart.ctx;
      var area = chart.chartArea;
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

function dashboardDetailEmptyChart(message) {
  dashboardDetailDestroyChart();
  const cv = document.getElementById('app-dashboard-detail-chart');
  if (!cv || typeof window.Chart === 'undefined') return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const msg =
    String(message || '').trim() || 'No price history for this period';
  _dashboardDetailChart = new Chart(ctx, {
    type: 'line',
    data: { labels: ['—'], datasets: [{ label: 'No data', data: [null], borderColor: cssVar('--chart-empty', '#d4d4d4'), showLine: false }] },
    plugins: [_ppxDetailEmptyChartPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 14, bottom: 6, left: 0, right: 0 } },
      plugins: { legend: { display: false } },
    },
  });
  try {
    _dashboardDetailChart.$ppxEmptyMessage = msg;
  } catch (_) {}
  dashboardDetailScheduleChartResize();
}

function dashboardDetailUpdateChart(payload) {
  const cv = document.getElementById('app-dashboard-detail-chart');
  if (!cv || typeof window.Chart === 'undefined') return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const fmtShortDate = function (raw) {
    try {
      const t =
        typeof parseRowDateMs === 'function'
          ? parseRowDateMs(raw)
          : Number.isFinite(Date.parse(String(raw))) ? Date.parse(String(raw)) : NaN;
      if (!Number.isFinite(t)) return String(raw == null ? '' : raw);
      return new Date(t).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' });
    } catch (_) {
      return String(raw == null ? '' : raw);
    }
  };
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)') &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const anim = prefersReducedMotion
    ? false
    : { duration: 320, easing: 'easeOutQuart' };
  const countryId = payload.countryId;
  const usdInfo = dashboardDetailUsdInfo(countryId, countryId != null ? DASHBOARD_DETAIL_CHART_CCY[countryId] : null);
  const mkFill = function (stroke) {
    /* Placeholder; ppxDetailCrosshair plugin rebuilds from chartArea each frame. */
    return withAlpha(stroke, 0.35);
  };
  let chartLabels = payload.labels || [];
  let chartFinite = 0;
  const nextDs = (payload.datasets || []).map(function (ds) {
    let data = (ds.data || []).map(function (v) {
      if (v == null || v === '') return v;
      const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
      return Number.isFinite(x) && usdInfo.usdMode ? x * usdInfo.usdMult : Number.isFinite(x) ? x : v;
    });
    const padded = dashboardDetailPadSinglePointChart(chartLabels, data);
    chartLabels = padded.labels;
    data = padded.data;
    chartFinite = padded.finite;
    const pt = dashboardDetailChartPointStyle(data);
    const smoothLine = !!pt.showLine;
    return {
      label: ds.label,
      data: data,
      borderColor: ds.color,
      backgroundColor: pt.fill === false ? 'transparent' : mkFill(ds.color),
      borderWidth: 2,
      pointRadius: pt.pointRadius,
      pointBackgroundColor: ds.color,
      pointBorderColor: ds.color,
      showLine: pt.showLine,
      stepped: false,
      borderCapStyle: smoothLine ? 'round' : 'butt',
      borderJoinStyle: smoothLine ? 'round' : 'miter',
      tension: smoothLine ? 0.4 : 0,
      cubicInterpolationMode: smoothLine ? 'monotone' : undefined,
      fill: pt.fill,
      spanGaps: true,
    };
  });
  if (!chartFinite) {
    dashboardDetailEmptyChart();
    return;
  }
  const tickColor = cssVar('--chart-tick', 'rgba(0,0,0,0.45)');
  const gridColor = cssVar('--chart-grid', 'rgba(0,0,0,0.06)');
  const yTickColor = cssVar('--chart-tick-muted', 'rgba(0,0,0,0.32)');
  const yGridColor = cssVar('--chart-grid-muted', 'rgba(0,0,0,0.035)');
  if (_dashboardDetailChart) {
    try {
      _dashboardDetailChart.options.animation = anim;
      _dashboardDetailChart.options.transitions = prefersReducedMotion
        ? undefined
        : { active: { animation: anim }, resize: { animation: false } };
      _dashboardDetailChart.options.layout = { padding: { top: 14, bottom: 6, left: 0, right: 0 } };
      _dashboardDetailChart.options.interaction = { mode: 'index', intersect: false, axis: 'x' };
      _dashboardDetailChart.options.plugins = _dashboardDetailChart.options.plugins || {};
      _dashboardDetailChart.options.plugins.tooltip = { enabled: false };
      _dashboardDetailChart.options.scales = _dashboardDetailChart.options.scales || {};
      _dashboardDetailChart.options.scales.x = Object.assign({}, _dashboardDetailChart.options.scales.x, {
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
      });
      _dashboardDetailChart.options.scales.y = Object.assign({}, _dashboardDetailChart.options.scales.y, {
        display: false,
        border: { display: false },
        grid: { display: false, color: yGridColor, lineWidth: 1 },
        ticks: {
          display: false,
          color: yTickColor,
          font: { size: 11 },
          maxTicksLimit: 4,
          callback: function (v) {
            if (typeof formatPriceChartYTick === 'function') {
              return formatPriceChartYTick(v, {
                usdMode: !!usdInfo.usdMode,
                countryId: countryId != null ? +countryId : null,
                isoCurrency: usdInfo && usdInfo.usdMode ? 'USD' : (usdInfo && usdInfo.ccy ? usdInfo.ccy : null),
              });
            }
            return v;
          },
        },
      });
      _dashboardDetailChart.data.labels = chartLabels;
      _dashboardDetailChart.data.datasets = nextDs;
      try {
        delete _dashboardDetailChart.$ppxEmptyMessage;
      } catch (_) {}
      _dashboardDetailChart.config.plugins = [_ppxDetailCrosshairPlugin];
      _dashboardDetailChart.update();
      dashboardDetailScheduleChartResize();
      return;
    } catch (_) {
      dashboardDetailDestroyChart();
    }
  }
  _dashboardDetailChart = new Chart(ctx, {
    type: 'line',
    data: { labels: chartLabels, datasets: nextDs },
    plugins: [_ppxDetailCrosshairPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: anim,
      layout: { padding: { top: 14, bottom: 6, left: 0, right: 0 } },
      interaction: { mode: 'index', intersect: false, axis: 'x' },
      plugins: {
        legend: { display: false },
        tooltip: { enabled: false },
      },
      scales: {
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
          grid: { display: false, color: yGridColor, lineWidth: 1 },
          ticks: {
            display: false,
            color: yTickColor,
            font: { size: 11 },
            maxTicksLimit: 4,
            callback: function (v) {
              if (typeof formatPriceChartYTick === 'function') {
                return formatPriceChartYTick(v, {
                  usdMode: !!usdInfo.usdMode,
                  countryId: countryId != null ? +countryId : null,
                  isoCurrency: usdInfo && usdInfo.usdMode ? 'USD' : (usdInfo && usdInfo.ccy ? usdInfo.ccy : null),
                });
              }
              return v;
            },
          },
        },
      },
    },
  });
  dashboardDetailScheduleChartResize();
}

function dashboardDetailShowShell(row) {
  const parts = dashboardRowDisplayParts(row);
  const spec = dashboardDetailHighlightSpec(row);
  const titleEl = document.getElementById('app-dashboard-detail-hi-title');
  const subEl = document.getElementById('app-dashboard-detail-hi-sub');
  const chartTitleEl = document.getElementById('app-dashboard-detail-chart-title');
  const chartSubEl = document.getElementById('app-dashboard-detail-chart-sub');
  const chartPriceEl = document.getElementById('app-dashboard-detail-chart-price');
  const chartDeltaEl = document.getElementById('app-dashboard-detail-chart-delta');
  dashboardDetailSyncChartFlag(row && row.countryId);
  if (titleEl) titleEl.textContent = spec.title || parts.region || parts.country || '—';
  if (subEl) subEl.textContent = '—';
  if (chartTitleEl) chartTitleEl.textContent = parts.country || spec.countryName || '—';
  if (chartSubEl) chartSubEl.textContent = '—';
  if (chartPriceEl) {
    dashboardDetailResetPriceAnimState(chartPriceEl);
    chartPriceEl.textContent = '—';
  }
  if (chartDeltaEl) {
    dashboardDetailResetDeltaAnimState();
    dashboardDetailApplyChartDelta(chartDeltaEl, { text: '—', dir: 'flat' }, { animate: false });
  }
  dashboardDetailRenderHiRows([{ label: 'Prices', status: 'Loading…' }]);
}

function dashboardDetailSyncChartFlag(countryId) {
  const flagEl = document.getElementById('app-dashboard-detail-chart-flag');
  if (!flagEl) return;
  const iso2 = dashboardFlagIso2ForCountryId(countryId);
  if (iso2) {
    flagEl.className = `app-dashboard-flag fi fi-${iso2}`;
    try { delete flagEl.dataset.countryId; } catch (_) {}
  } else {
    flagEl.className = 'app-dashboard-flag app-dashboard-flag--placeholder';
    const cid = countryId != null ? String(countryId) : '';
    if (cid) flagEl.dataset.countryId = cid;
    else {
      try { delete flagEl.dataset.countryId; } catch (_) {}
    }
  }
}

function dashboardDetailTitleCaseSubtitleRegion(text) {
  const s = String(text == null ? '' : text).trim();
  if (!s) return '';
  // Region strings often come in ALL_CAPS (e.g. "WEST MALAYSIA"); make them human-readable.
  return s.split(/\s+/).map(function (w) {
    if (!w) return w;
    // Only apply the transform when the token is already “all caps / no lowercase”.
    // This keeps special casing when the string is already reasonably formatted.
    if (!/[a-z]/.test(w) && /^[A-Za-z0-9-]+$/.test(w)) {
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }
    return w;
  }).join(' ');
}

function dashboardDetailTitleCaseSubtitleFuel(text) {
  const s = String(text == null ? '' : text).trim();
  if (!s) return '';
  // Fuel-grade strings sometimes come in ALL_CAPS (e.g. "BUDI95") or mixed-case (e.g. "BUDi95");
  // normalize to capitalized words (e.g. "Budi95").
  return s.split(/\s+/).map(function (w) {
    if (!w) return w;
    if (/^[A-Za-z0-9-]+$/.test(w)) {
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }
    return w;
  }).join(' ');
}

function dashboardDetailPaintFromSeries(row, seriesAsc, epoch) {
  if (epoch != null && epoch !== _dashboardDetailRenderEpoch) return;
  _dashboardDetailActiveRow = row || null;
  _dashboardDetailActiveSeriesAsc = seriesAsc || null;
  dashboardDetailScrubEnd();
  const chartPriceElEarly = document.getElementById('app-dashboard-detail-chart-price');
  const chartDeltaElEarly = document.getElementById('app-dashboard-detail-chart-delta');
  dashboardDetailSyncNumAnimEpoch(epoch, chartPriceElEarly, chartDeltaElEarly);
  if (!seriesAsc || !seriesAsc.length) {
    dashboardDetailRenderHiRows([{ label: 'Prices', status: 'Unavailable' }]);
    dashboardDetailEmptyChart();
    return;
  }
  const spec = dashboardDetailHighlightSpec(row, seriesAsc);
  const { row: rSel, prev: rPrev } = selectLatestHighlightRow(seriesAsc);
  const titleEl = document.getElementById('app-dashboard-detail-hi-title');
  const subEl = document.getElementById('app-dashboard-detail-hi-sub');
  const chartTitleEl = document.getElementById('app-dashboard-detail-chart-title');
  const chartSubEl = document.getElementById('app-dashboard-detail-chart-sub');
  const chartPriceEl = document.getElementById('app-dashboard-detail-chart-price');
  const chartDeltaEl = document.getElementById('app-dashboard-detail-chart-delta');
  dashboardDetailSyncChartFlag(row && row.countryId);
  if (titleEl) titleEl.textContent = spec.title;
  if (subEl) subEl.textContent = `As of ${fmtDateFromRow(rSel)} · ${spec.countryName}`;
  const selectedKey = dashboardDetailResolveSelectedKey(row);
  const selectedSpec = selectedKey ? (spec.fuels || []).find(function (f) { return f.key === selectedKey; }) : null;
  const selectedChartKey = selectedKey ? (spec.chartKeys || []).find(function (k) { return k.key === selectedKey; }) : null;
  const parts = dashboardRowDisplayParts(row);
  const fuelLabelRaw = selectedChartKey && selectedChartKey.label ? selectedChartKey.label : '';
  const fuelLabel = dashboardDetailTitleCaseSubtitleFuel(fuelLabelRaw);
  const usdInfo = dashboardDetailUsdInfo(+row.countryId, selectedSpec ? selectedSpec.sym : null);
  const wDelta = selectedSpec ? dashboardDetailWindowDeltaSpec(seriesAsc, selectedSpec.key) : { curRow: null, prevRow: null, dir: 'flat', pct: null };
  const wCur = wDelta && wDelta.curRow ? wDelta.curRow : rSel;
  const wPrev = wDelta && wDelta.prevRow ? wDelta.prevRow : null;
  const regionLabel = dashboardDetailTitleCaseSubtitleRegion(String(spec.title || parts.region || 'National').trim());
  const ccyLabel = usdInfo && usdInfo.usdMode ? 'USD' : (selectedSpec && selectedSpec.sym ? selectedSpec.sym : (usdInfo && usdInfo.ccy ? usdInfo.ccy : ''));
  if (chartTitleEl) chartTitleEl.textContent = parts.country || spec.countryName || '—';
  if (chartSubEl) {
    const chunks = [regionLabel, fuelLabel ? fuelLabel : null, ccyLabel ? ccyLabel : null].filter(Boolean);
    chartSubEl.textContent = chunks.join(' · ');
  }
  if (chartPriceEl) {
    if (!selectedSpec) {
      dashboardDetailResetPriceAnimState(chartPriceEl);
      chartPriceEl.textContent = '—';
    } else {
      dashboardDetailApplyBigPrice(
        chartPriceEl,
        selectedSpec.sym,
        wCur ? wCur[selectedSpec.key] : null,
        selectedSpec.dec,
        usdInfo,
        null
      );
    }
  }
  const idleAnimKey = dashboardDetailDeltaAnimContextKey(row, selectedKey);
  let idleDelta = selectedSpec
    ? dashboardDetailFmtDeltaLine(
        selectedSpec.sym,
        wCur ? wCur[selectedSpec.key] : null,
        wPrev ? wPrev[selectedSpec.key] : null,
        selectedSpec.dec,
        usdInfo
      )
    : { text: '—', dir: 'flat' };
  if (chartDeltaEl) {
    const delta = idleDelta;
    const animKey = idleAnimKey;
    const from =
      _dashboardDetailLastDeltaNums && animKey === _dashboardDetailDeltaAnimKey
        ? _dashboardDetailLastDeltaNums
        : null;
    dashboardDetailApplyChartDelta(chartDeltaEl, delta, { animate: true, animKey: animKey, from: from });
  }
  dashboardDetailSyncTimelineTabsUi();
  const hiRows = spec.fuels.map(function (f) {
    return {
      label: f.label,
      sym: f.sym,
      dec: f.dec,
      priceRaw: rSel[f.key],
      prevRaw: rPrev ? rPrev[f.key] : null,
    };
  });
  dashboardDetailRenderHiRows(hiRows);
  void dashboardEnsureChartJs().then(function () {
    if (epoch != null && epoch !== _dashboardDetailRenderEpoch) return;
    const sliceBase = selectedKey
      ? dashboardDetailSeriesSlice(seriesAsc, selectedKey)
      : dashboardDetailWindowSlice(seriesAsc);
    const sliceRows = (sliceBase || []).map(function (r) {
      return Object.assign({}, r, { __label: r.date });
    });
    const labels = sliceRows.map(function (r) { return r.__label; });
    const oneKey = selectedKey
      ? [{ key: selectedKey, label: fuelLabelRaw || '', color: null }]
      : [];
    const signedColor =
      wDelta && wDelta.dir === 'down'
        ? DASHBOARD_DETAIL_DELTA_NEG_COLOR
        : wDelta && wDelta.dir === 'up'
          ? DASHBOARD_DETAIL_DELTA_POS_COLOR
          : DASHBOARD_DETAIL_DELTA_NEUTRAL_COLOR;
    if (oneKey.length) oneKey[0].color = signedColor;
    const builtDs = labels.length ? buildChartSeries(sliceRows, oneKey, labels) : [];
    const firstData = builtDs[0] && builtDs[0].data ? builtDs[0].data : [];
    const finiteInWindow = dashboardDetailFinitePointCount(firstData);
    if (labels.length && finiteInWindow > 0) {
      dashboardDetailUpdateChart({
        labels: labels,
        datasets: builtDs,
        countryId: +row.countryId,
      });
      _dashboardDetailScrubCtx = {
        chart: _dashboardDetailChart,
        sliceRows: sliceRows,
        selectedKey: selectedKey,
        selectedSpec: selectedSpec,
        usdInfo: usdInfo,
        baseRow: selectedSpec ? dashboardDetailFirstFiniteRow(sliceRows, selectedSpec.key) : null,
        idleRow: wCur || rSel || null,
        idleDelta: idleDelta,
        idleAnimKey: idleAnimKey,
        idleSubText: (function () {
          const chunks = [regionLabel, fuelLabel ? fuelLabel : null, ccyLabel ? ccyLabel : null].filter(Boolean);
          return chunks.join(' · ');
        })(),
        xFollowEl: document.getElementById('app-dashboard-detail-chart-xfollow'),
        chartSubEl: chartSubEl,
        chartPriceEl: chartPriceEl,
        chartDeltaEl: chartDeltaEl,
        regionLabel: regionLabel,
        fuelLabel: fuelLabel,
        ccyLabel: ccyLabel,
      };
    } else {
      dashboardDetailEmptyChart(
        labels.length && !finiteInWindow
          ? 'No price history for this period'
          : undefined
      );
    }
  }).catch(function () {});
}

async function dashboardDetailFetchSeriesFallback(row) {
  const cid = +row.countryId;
  try {
    if (cid === 458) {
      const rows = await ensureMalaysiaRows();
      const caches = Object.assign({}, _dashboardDataCache && _dashboardDataCache.caches, { myRows: rows });
      return dashboardFilterSeries(row, caches);
    }
    const urlByCid = {
      702: typeof SG_SHEET_URL !== 'undefined' ? SG_SHEET_URL : null,
      156: typeof CN_SHEET_URL !== 'undefined' ? CN_SHEET_URL : null,
      344: typeof HK_SHEET_URL !== 'undefined' ? HK_SHEET_URL : null,
    };
    const url = urlByCid[cid];
    if (url) {
      const rows = await ensureSheetRows(url);
      const key = cid === 702 ? 'sgRows' : cid === 156 ? 'cnRows' : cid === 344 ? 'hkRows' : null;
      if (key) {
        const caches = Object.assign({}, _dashboardDataCache && _dashboardDataCache.caches);
        caches[key] = rows;
        return dashboardFilterSeries(row, caches);
      }
    }
  } catch (_) {}
  return [];
}

async function dashboardDetailPaintWhenReady(item, epoch) {
  try {
    let caches = _dashboardDataCache && _dashboardDataCache.caches;
    if (!caches) {
      const warm = startDashboardWarmFetchFull();
      const pair = await warm;
      caches = pair[1];
    }
    if (epoch !== _dashboardDetailRenderEpoch) return;
    let seriesAsc = caches ? dashboardFilterSeries(item.row, caches) : [];
    if (!seriesAsc.length) seriesAsc = await dashboardDetailFetchSeriesFallback(item.row);
    dashboardDetailPaintFromSeries(item.row, seriesAsc, epoch);
  } catch (_) {
    if (epoch === _dashboardDetailRenderEpoch) dashboardDetailRenderHiRows([{ label: 'Prices', status: 'Unavailable' }]);
  }
}

/** Native detail scroll: inner content scrolls at any sheet height (handle-only resize on dashboard). */
function dashboardDetailSyncNativeScroll(intendedHeightPx) {
  const body = document.getElementById('app-dashboard-detail-body');
  const sheet = document.getElementById('app-dashboard-detail-sheet');
  if (!body || !sheet || sheet.hidden) return;
  body.classList.add('sheet-scrollable');
  dashboardDetailScheduleChartResize();
}
function dashboardDetailApplyHeight(panel, sheet, px) {
  const rounded = Math.round(px);
  if (sheet) {
    sheet.style.setProperty('--dashboard-detail-sheet-h', `${rounded}px`);
  }
  dashboardDetailSyncNativeScroll(rounded);
}

function dashboardDetailNearestSnapIndex(h) {
  const { quarter, half, expanded } = dashboardDetailHeights();
  const snaps = [quarter, half, expanded];
  let best = 0;
  let d = Infinity;
  snaps.forEach((x, i) => {
    const dd = Math.abs(h - x);
    if (dd < d) {
      d = dd;
      best = i;
    }
  });
  return best;
}

function dashboardDetailSetSnap(i, panel, sheet, opts) {
  /* Detail sheet uses a single fixed height: expanded. */
  _dashboardDetailSnapIndex = 2;
  const { expanded } = dashboardDetailHeights();
  const target = expanded;
  const animate = !(opts && opts.instant);
  if (animate) {
    panel.style.transition = 'height 220ms cubic-bezier(0.32, 0.72, 0, 1)';
    const done = function (e) {
      if (e && e.propertyName && e.propertyName !== 'height') return;
      panel.removeEventListener('transitionend', done);
      panel.style.transition = '';
      dashboardDetailSyncNativeScroll();
      dashboardDetailScheduleChartResize();
    };
    panel.addEventListener('transitionend', done);
    setTimeout(done, 280);
    dashboardDetailApplyHeight(panel, sheet, target);
  } else {
    panel.style.transition = 'none';
    dashboardDetailApplyHeight(panel, sheet, target);
    requestAnimationFrame(function () {
      panel.style.transition = '';
    });
  }
}

function dashboardDetailOnViewportResize() {
  dashboardCountrySheetSyncHeight();
  const sheet = document.getElementById('app-dashboard-detail-sheet');
  if (!sheet || sheet.hidden) return;
  const panel = sheet.querySelector('.app-dashboard-detail-sheet-panel');
  if (!panel) return;
  dashboardDetailSetSnap(2, panel, sheet, { instant: true });
}

/**
 * Bind interactions on the row-detail pull-up sheet:
 * - Backdrop click closes the sheet.
 * - Top-right × closes the sheet (same path as backdrop).
 * - Sheet opens at a single expanded height.
 * - Pull down on the handle, chart header, or (when scrolled to top) the list to close.
 * - Escape key closes the sheet.
 */
function wireAppDashboardDetailSheet() {
  if (_dashboardDetailBound) return;
  const sheet = document.getElementById('app-dashboard-detail-sheet');
  if (!sheet) return;
  _dashboardDetailBound = true;
  const backdrop = document.getElementById('app-dashboard-detail-backdrop');
  const handle = document.getElementById('app-dashboard-detail-sheet-handle');
  const closeBtn = document.getElementById('app-dashboard-detail-sheet-close');
  const hiLink = document.getElementById('app-dashboard-detail-hi-link');
  const scrollEl = document.getElementById('app-dashboard-detail-scroll');
  const chartCard = document.getElementById('app-dashboard-detail-chart-card');
  const chartCanvas = document.getElementById('app-dashboard-detail-chart');
  const panel = sheet.querySelector('.app-dashboard-detail-sheet-panel');
  if (backdrop) {
    backdrop.addEventListener('click', function (ev) {
      ev.stopPropagation();
      dashboardCloseDetailSheetIfOpen();
    });
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      dashboardCloseDetailSheetIfOpen();
    });
  }
  if (hiLink && scrollEl && chartCard) {
    hiLink.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      try {
        chartCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (_) {
        chartCard.scrollIntoView();
      }
    });
  }
  const tabRoot = sheet.querySelector('.app-dashboard-detail-chart-tabs');
  if (tabRoot) {
    tabRoot.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest && ev.target.closest('.app-dashboard-detail-chart-tab');
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      const next = btn.getAttribute('data-range');
      dashboardDetailSetTimelineRange(next);
      dashboardDetailSyncTimelineTabsUi();
      if (_dashboardDetailActiveRow && _dashboardDetailActiveSeriesAsc) {
        dashboardDetailPaintFromSeries(_dashboardDetailActiveRow, _dashboardDetailActiveSeriesAsc, _dashboardDetailRenderEpoch);
      }
    });
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !sheet.hidden) dashboardCloseDetailSheetIfOpen();
  });

  if (panel) {
    wirePullDownDismissSearchSheet(panel, {
      onClose: dashboardCloseDetailSheetIfOpen,
      scrollEl: scrollEl,
      handleSelector: '.app-dashboard-detail-sheet-handle',
      chromeSelector: '.app-dashboard-detail-chart-head',
      blockDragSelector: '.chart-wrap, #app-dashboard-detail-chart',
    });
    window.addEventListener('resize', dashboardDetailOnViewportResize);
    window.visualViewport?.addEventListener('resize', dashboardDetailOnViewportResize);
  }

  if (chartCanvas && chartCanvas.dataset.ppxScrubWired !== '1') {
    chartCanvas.dataset.ppxScrubWired = '1';

    chartCanvas.addEventListener('pointerdown', function (ev) {
      if (!ev || ev.button != null && ev.button !== 0) return;
      if (!_dashboardDetailScrubCtx || !_dashboardDetailScrubCtx.chart) return;
      ev.stopPropagation();
      if (ev.cancelable) ev.preventDefault();
      _dashboardDetailScrubActive = true;
      _dashboardDetailScrubPointerId = ev.pointerId;
      _dashboardDetailScrubPointerType = ev.pointerType || null;
      var chartWrap = chartCanvas.closest('.chart-wrap');
      if (chartWrap) chartWrap.classList.add('is-chart-scrubbing');
      try { chartCanvas.setPointerCapture(ev.pointerId); } catch (_) {}
      dashboardDetailScrubUpdateFromEvent(ev);
    });

    chartCanvas.addEventListener('pointermove', function (ev) {
      if (!_dashboardDetailScrubCtx || !_dashboardDetailScrubCtx.chart) return;
      // Desktop: hover previews values without click/drag.
      if (!_dashboardDetailScrubActive) {
        if (ev && ev.pointerType === 'mouse') {
          if (_dashboardDetailScrubRaf) return;
          _dashboardDetailScrubRaf = requestAnimationFrame(function () {
            _dashboardDetailScrubRaf = 0;
            dashboardDetailScrubUpdateFromEvent(ev);
          });
        }
        return;
      }
      if (_dashboardDetailScrubPointerId != null && ev.pointerId !== _dashboardDetailScrubPointerId) return;
      if (_dashboardDetailScrubRaf) return;
      _dashboardDetailScrubRaf = requestAnimationFrame(function () {
        _dashboardDetailScrubRaf = 0;
        dashboardDetailScrubUpdateFromEvent(ev);
      });
    });

    function end(ev) {
      if (!_dashboardDetailScrubActive) return;
      if (_dashboardDetailScrubPointerId != null && ev && ev.pointerId !== _dashboardDetailScrubPointerId) return;
      try { if (ev) chartCanvas.releasePointerCapture(ev.pointerId); } catch (_) {}
      dashboardDetailScrubEnd();
    }

    chartCanvas.addEventListener('pointerup', end);
    chartCanvas.addEventListener('pointercancel', end);
    chartCanvas.addEventListener('pointerleave', function (ev) {
      // If the user is dragging, end scrub; otherwise (mouse hover), snap back to idle.
      if (_dashboardDetailScrubActive) dashboardDetailScrubEnd();
      else if (ev && ev.pointerType === 'mouse') dashboardDetailScrubEnd();
    });
  }
}

/**
 * Show the row-detail bottom sheet for a clicked dashboard row. Renders highlight +
 * history cards from in-memory dashboard cache (no iframe reload).
 */
function dashboardOpenDetailSheet(item) {
  if (!item || !item.row) return;
  const sheet = document.getElementById('app-dashboard-detail-sheet');
  if (!sheet) return;
  wireAppDashboardDetailSheet();
  closeAllDashboardBottomSheets('app-dashboard-detail-sheet');

  try {
    window.__ppxDashboardActiveRowKey = item.row ? dashboardEnrichedRowKey({ row: item.row, priceKey: item.priceKey }) : null;
    dashboardSyncActiveRowHighlight();
  } catch (_) {}

  const row = item.row;
  _dashboardDetailSelectedPriceKey = item.priceKey != null && String(item.priceKey).trim() !== '' ? String(item.priceKey).trim() : null;
  try { dashboardPersistRowSelectionForApp(row); } catch (_) {}
  dashboardDetailSetTimelineRange('1w');

  const epoch = ++_dashboardDetailRenderEpoch;
  const caches = _dashboardDataCache && _dashboardDataCache.caches;
  const seriesAsc = caches ? dashboardFilterSeries(row, caches) : [];
  if (seriesAsc.length) {
    dashboardDetailPaintFromSeries(row, seriesAsc, epoch);
  } else {
    dashboardDetailShowShell(row);
    void dashboardDetailPaintWhenReady(item, epoch);
  }

  const panel = sheet.querySelector('.app-dashboard-detail-sheet-panel');
  if (panel) dashboardDetailSetSnap(2, panel, sheet, { instant: true });
  sheet.hidden = false;
  sheet.setAttribute('aria-hidden', 'false');
  dashboardSheetsSyncBodyScroll();
  requestAnimationFrame(function () {
    dashboardDetailSyncNativeScroll();
    dashboardDetailScheduleChartResize();
  });
}

const DASHBOARD_SORT_STATUS_LABELS = {
  default: 'default order',
  region_az: 'A–Z',
  region_za: 'Z–A',
  price_low: 'price ↑',
  price_high: 'price ↓',
  change_high: 'change % ↓',
  change_low: 'change % ↑',
};

const DASHBOARD_SORT_MODES = new Set([
  'default',
  'region_az',
  'region_za',
  'price_low',
  'price_high',
  'change_high',
  'change_low',
]);

/** ISO 3166-1 alpha-2 for flag-icons (`fi fi-xx`), keyed by `COUNTRIES` id. */
const DASHBOARD_COUNTRY_FLAG_ISO2 = {
  36: 'au',
  458: 'my',
  702: 'sg',
  156: 'cn',
  158: 'tw',
  392: 'jp',
  410: 'kr',
  96: 'bn',
  360: 'id',
  764: 'th',
  608: 'ph',
  704: 'vn',
  116: 'kh',
  418: 'la',
  104: 'mm',
  801: 'au',
  344: 'hk',
  356: 'in',
  496: 'mn',
  586: 'pk',
  50: 'bd',
  144: 'lk',
  524: 'np',
  64: 'bt',
  462: 'mv',
  4: 'af',
  398: 'kz',
  860: 'uz',
  417: 'kg',
  762: 'tj',
  795: 'tm',
  784: 'ae',
  682: 'sa',
  634: 'qa',
  414: 'kw',
  48: 'bh',
  512: 'om',
  626: 'tl',
  376: 'il',
  400: 'jo',
  422: 'lb',
  368: 'iq',
  364: 'ir',
  887: 'ye',
  840: 'us',
  124: 'ca',
  484: 'mx',
  320: 'gt',
  188: 'cr',
  591: 'pa',
  826: 'gb',
  372: 'ie',
  250: 'fr',
  276: 'de',
  528: 'nl',
  56: 'be',
  756: 'ch',
  40: 'at',
  380: 'it',
  724: 'es',
  620: 'pt',
  554: 'nz',
  242: 'fj',
  882: 'ws',
  776: 'to',
  208: 'dk',
  578: 'no',
  752: 'se',
  246: 'fi',
  616: 'pl',
  203: 'cz',
  348: 'hu',
};

function dashboardFlagIso2ForCountryId(countryId) {
  const id = +countryId;
  return DASHBOARD_COUNTRY_FLAG_ISO2[id] || null;
}

function readStoredDashboardPeriod() {
  try {
    const s = localStorage.getItem('app_dashboard_period');
    if (s === 'w' || s === 'm' || s === '3m' || s === 'ytd' || s === 'y') return s;
  } catch (_) {}
  return DASHBOARD_DEFAULT_PERIOD_KEY;
}

function persistDashboardPeriod(key) {
  try {
    if (key === 'w' || key === 'm' || key === '3m' || key === 'ytd' || key === 'y') {
      localStorage.setItem('app_dashboard_period', key);
    }
  } catch (_) {}
}

function getDashboardPeriodRootEl() {
  return document.getElementById('app-dashboard-period');
}

function dashboardPeriodLabel(key) {
  if (key === 'm') return '1M %';
  if (key === '3m') return '3M %';
  if (key === 'ytd') return 'YTD %';
  if (key === 'y') return '1Y %';
  return '1W %';
}

/** Read period key from the dropdown root (avoid `data-value` + `dataset.value` — unreliable in some browsers). */
function getDashboardPeriodFromDom(wrap) {
  if (!wrap) return null;
  let v = wrap.getAttribute('data-period');
  if (v == null || v === '') v = wrap.getAttribute('data-value');
  if (v == null || v === '') return null;
  v = String(v).trim();
  if (v === 'w' || v === 'm' || v === '3m' || v === 'ytd' || v === 'y') return v;
  return null;
}

/** Active dashboard change window: 1W / 1M / 3M / 1Y / YTD */
function getDashboardPeriodKey() {
  const wrap = getDashboardPeriodRootEl();
  const fromDom = getDashboardPeriodFromDom(wrap);
  if (fromDom) return fromDom;
  return readStoredDashboardPeriod();
}

function dashboardPctForPeriod(st, key) {
  if (key === 'm') return st.m;
  if (key === '3m') return st.mo3;
  if (key === 'ytd') return st.ytd;
  if (key === 'y') return st.y;
  return st.w;
}

function syncDashboardPeriodSheetSelection(k) {
  const menu = document.getElementById('app-dashboard-period-menu');
  if (!menu) return;
  menu.querySelectorAll('.app-dashboard-period-option').forEach(function (btn) {
    const v = btn.getAttribute('data-period');
    btn.setAttribute('aria-selected', v === k ? 'true' : 'false');
  });
}

function wireAppDashboardPeriodSelect() {
  const wrap = getDashboardPeriodRootEl();
  const trigger = document.getElementById('app-dashboard-period-trigger');
  const menu = document.getElementById('app-dashboard-period-menu');
  const sheet = document.getElementById('app-dashboard-period-sheet');
  const backdrop = document.getElementById('app-dashboard-period-backdrop');
  const handle = document.getElementById('app-dashboard-period-sheet-handle');
  if (!wrap || !trigger || !menu || !sheet || !backdrop || _dashboardPeriodBound) return;
  _dashboardPeriodBound = true;

  /**
   * @param {string} k period key
   * @param {boolean} [fromSheet] when true (user picked in the sheet), sort by change % for that period
   */
  function applyPeriod(k, fromSheet) {
    wrap.setAttribute('data-period', k);
    try {
      wrap.removeAttribute('data-value');
    } catch (_) {}
    trigger.textContent = dashboardPeriodLabel(k);
    persistDashboardPeriod(k);
    syncDashboardPeriodSheetSelection(k);
    if (fromSheet) {
      const cur = getDashboardSortMode();
      const mode = cur === 'change_low' ? 'change_low' : 'change_high';
      applyDashboardSort(mode);
    } else if (_dashboardDataCache) {
      renderAppDashboardTbody();
    }
  }

  function syncFromStorage() {
    applyPeriod(readStoredDashboardPeriod(), false);
  }

  function openMenu() {
    closeAllDashboardBottomSheets('app-dashboard-period-sheet');
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    trigger.setAttribute('aria-expanded', 'true');
    dashboardSheetsSyncBodyScroll();
  }

  function closeMenu() {
    sheet.hidden = true;
    sheet.setAttribute('aria-hidden', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    dashboardSheetsSyncBodyScroll();
  }

  function toggleMenu() {
    if (sheet.hidden) openMenu();
    else closeMenu();
  }

  syncFromStorage();

  trigger.addEventListener('click', function (e) {
    e.stopPropagation();
    toggleMenu();
  });

  backdrop.addEventListener('click', function () {
    closeMenu();
  });

  if (handle) {
    handle.addEventListener('click', function () {
      closeMenu();
    });
  }

  menu.querySelectorAll('.app-dashboard-period-option').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const raw = btn.getAttribute('data-period') || btn.getAttribute('data-value');
      const v = raw != null ? String(raw).trim() : '';
      if (v !== 'w' && v !== 'm' && v !== '3m' && v !== 'ytd' && v !== 'y') return;
      applyPeriod(v, true);
      closeMenu();
      try {
        trigger.focus();
      } catch (_) {}
    });
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && sheet && !sheet.hidden) {
      closeMenu();
      try {
        trigger.focus();
      } catch (_) {}
    }
  });
}

function wireAppDashboardColumnHeaders() {
  const regionBtn = document.getElementById('app-dashboard-th-region');
  const priceBtn = document.getElementById('app-dashboard-th-price');
  if (!regionBtn || !priceBtn || _dashboardColumnHeadersBound) return;
  _dashboardColumnHeadersBound = true;

  regionBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    closeAllDashboardBottomSheets();
    const cur = getDashboardSortMode();
    const next = cur === 'region_az' ? 'region_za' : 'region_az';
    applyDashboardSort(next);
  });

  priceBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    closeAllDashboardBottomSheets();
    const cur = getDashboardSortMode();
    const next = cur === 'price_high' ? 'price_low' : 'price_high';
    applyDashboardSort(next);
  });
}

/**
 * Country ids that act as UI groups in the dashboard filter (not real data rows).
 * Selecting a group id should match any row whose `countryId` is in the associated list.
 * 36 (Australia) groups national AU sheet rows (801).
 */
const DASHBOARD_COUNTRY_GROUPS = Object.freeze({ 36: Object.freeze([801]) });

/**
 * Country ids that exist in data/config but should NOT appear as standalone options in
 * the dashboard country filter (they're surfaced through a group entry instead).
 * 801 rolls up under 36 (Australia).
 */
const DASHBOARD_COUNTRY_HIDDEN_FROM_FILTER = Object.freeze(new Set([801]));

function isDashboardSelectableCountryId(id) {
  if (!Number.isFinite(id)) return false;
  if (typeof COUNTRIES === 'undefined' || !COUNTRIES[id]) return false;
  if (DASHBOARD_COUNTRY_GROUPS[id]) return true;
  if (DASHBOARD_COUNTRY_HIDDEN_FROM_FILTER.has(id)) return false;
  return !COUNTRIES[id].searchGroupOnly;
}

/** Map a data row's countryId to the dashboard country-filter option id (handles group roll-ups). */
function dashboardCountryFilterIdForRowCountryId(countryId) {
  const id = +countryId;
  if (!Number.isFinite(id)) return null;
  if (isDashboardSelectableCountryId(id)) return id;
  for (const groupIdStr of Object.keys(DASHBOARD_COUNTRY_GROUPS)) {
    const groupId = +groupIdStr;
    const members = DASHBOARD_COUNTRY_GROUPS[groupId];
    if (Array.isArray(members) && members.some((m) => +m === id)) {
      if (isDashboardSelectableCountryId(groupId)) return groupId;
    }
  }
  return null;
}

function dashboardCountryFilterIdForRow(row) {
  if (!row || row.countryId == null) return null;
  return dashboardCountryFilterIdForRowCountryId(row.countryId);
}

/** Set country filter from a carousel/search suggestion row; returns applied filter id or null. */
function dashboardSyncCountryFilterForEnrichedRow(e) {
  const filterId = dashboardCountryFilterIdForRow(e && e.row);
  if (filterId != null) applyDashboardCountryFilterIds([filterId]);
  return filterId;
}

function readStoredDashboardCountryId() {
  try {
    const s = localStorage.getItem('app_dashboard_country');
    if (s == null || s === '') return null;
    const id = +s;
    if (isDashboardSelectableCountryId(id)) return id;
  } catch (_) {}
  return null;
}

function persistDashboardCountryId(id) {
  try {
    if (id == null) localStorage.removeItem('app_dashboard_country');
    else localStorage.setItem('app_dashboard_country', String(id));
  } catch (_) {}
}

function readStoredDashboardCountryIds() {
  try {
    const raw = localStorage.getItem('app_dashboard_countries');
    if (raw == null || raw === '') return null;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    const ids = arr
      .map((x) => +x)
      .filter((id) => Number.isFinite(id) && isDashboardSelectableCountryId(id));
    return Array.from(new Set(ids));
  } catch (_) {}
  return null;
}

function persistDashboardCountryIds(ids) {
  try {
    if (ids == null) localStorage.removeItem('app_dashboard_countries');
    else localStorage.setItem('app_dashboard_countries', JSON.stringify(ids));
  } catch (_) {}
}

function hasUserSetDashboardCountryFilter() {
  try {
    if (localStorage.getItem('app_dashboard_countries') != null) return true;
    if (localStorage.getItem('app_dashboard_country') != null) return true;
  } catch (_) {}
  return false;
}

function applyDashboardCountryFilterIds(ids, opts) {
  const persist = !opts || opts.persist !== false;
  const wrap = document.getElementById('app-dashboard-country');
  const trigger = document.getElementById('app-dashboard-country-trigger');
  const labelEl = wrap && wrap.querySelector('.app-dashboard-country-trigger-label');
  const iconEl = wrap && wrap.querySelector('.app-dashboard-country-trigger-icon');
  if (!wrap || !labelEl) return;
  const GLOBE_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M2 12h20"></path><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>';
  const arr = Array.isArray(ids) ? ids : [];
  const cleaned = arr
    .map((x) => +x)
    .filter((id) => Number.isFinite(id) && isDashboardSelectableCountryId(id));
  const uniq = Array.from(new Set(cleaned));
  if (!uniq.length) {
    wrap.setAttribute('data-countries', '');
    labelEl.textContent = 'All countries';
    if (trigger) {
      trigger.classList.remove('app-dashboard-country-tabs-trigger--filtered');
      trigger.setAttribute('aria-label', 'Filter by country, all countries');
    }
    if (iconEl) {
      iconEl.className = 'app-dashboard-country-trigger-icon';
      iconEl.innerHTML = GLOBE_SVG;
    }
    if (persist) persistDashboardCountryIds([]);
    syncDashboardCountrySheetSelection([]);
  } else {
    wrap.setAttribute('data-countries', uniq.join(','));
    const labelText =
      uniq.length === 1 && typeof COUNTRIES !== 'undefined' && COUNTRIES[uniq[0]]
        ? COUNTRIES[uniq[0]].name
        : `${uniq.length} countries`;
    labelEl.textContent = labelText;
    if (trigger) {
      trigger.classList.add('app-dashboard-country-tabs-trigger--filtered');
      trigger.setAttribute('aria-label', 'Filter by country, ' + labelText);
    }
    if (iconEl) {
      const iso2 = uniq.length === 1 ? dashboardFlagIso2ForCountryId(uniq[0]) : null;
      if (iso2) {
        iconEl.innerHTML = '';
        iconEl.className = 'app-dashboard-country-trigger-icon fi fi-' + iso2;
      } else {
        iconEl.className = 'app-dashboard-country-trigger-icon';
        iconEl.innerHTML = GLOBE_SVG;
      }
    }
    persistDashboardCountryIds(uniq);
    syncDashboardCountrySheetSelection(uniq);
  }
  try {
    localStorage.removeItem('app_dashboard_country');
  } catch (_) {}
  if (_dashboardDataCache) renderAppDashboardTbody();
}

function getDashboardCountryFilterIds() {
  const wrap = document.getElementById('app-dashboard-country');
  if (wrap) {
    const v = wrap.getAttribute('data-countries');
    if (v != null && String(v).trim() !== '') {
      const ids = String(v)
        .split(',')
        .map((s) => +String(s).trim())
        .filter((id) => Number.isFinite(id) && isDashboardSelectableCountryId(id));
      return Array.from(new Set(ids));
    }
  }
  const stored = readStoredDashboardCountryIds();
  if (stored != null) return stored;
  /* Back-compat: migrate legacy single-country selection if present. */
  const legacy = readStoredDashboardCountryId();
  if (legacy == null) return null;
  persistDashboardCountryIds([legacy]);
  return [legacy];
}

/** Back-compat: single-country readers use first selected id (or null). */
function getDashboardCountryFilterId() {
  const ids = getDashboardCountryFilterIds();
  if (ids == null || !ids.length) return null;
  return +ids[0];
}

function getDashboardSuggestedCountryIds(countryId) {
  const id = +countryId;
  const out = [];
  if (Number.isFinite(id) && isDashboardSelectableCountryId(id)) out.push(id);
  const neighbors =
    typeof DASHBOARD_COUNTRY_NEIGHBORS !== 'undefined' && DASHBOARD_COUNTRY_NEIGHBORS
      ? DASHBOARD_COUNTRY_NEIGHBORS[id]
      : null;
  if (Array.isArray(neighbors)) {
    neighbors.forEach(function (nid) {
      const n = +nid;
      if (Number.isFinite(n) && isDashboardSelectableCountryId(n) && !out.includes(n)) out.push(n);
    });
  }
  return out.slice(0, 8);
}

async function fetchDashboardGeoIso2FromApi() {
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 2500) : null;
    const res = await fetch('/api/v1/geo', {
      signal: ctrl ? ctrl.signal : undefined,
      cache: 'no-store',
    });
    if (t) clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    const iso2 = String(data.country_code || '')
      .trim()
      .toUpperCase();
    if (iso2.length === 2) return iso2;
  } catch (_) {}
  return null;
}

async function fetchDashboardGeoIso2FromIpapi() {
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 3500) : null;
    const res = await fetch('https://ipapi.co/json/', {
      signal: ctrl ? ctrl.signal : undefined,
      cache: 'no-store',
    });
    if (t) clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    const iso2 = String(data.country_code || data.country || '')
      .trim()
      .toUpperCase();
    if (iso2.length === 2) return iso2;
  } catch (_) {}
  return null;
}

async function detectDashboardUserCountryIso2() {
  try {
    if (window.__ppxDashboardGeoIso2) return window.__ppxDashboardGeoIso2;
    const fromApi = await fetchDashboardGeoIso2FromApi();
    if (fromApi) {
      /* Vercel often labels Malaysian IPs as SG; second opinion before locking filter. */
      if (fromApi === 'SG') {
        const fromIpapi = await fetchDashboardGeoIso2FromIpapi();
        if (fromIpapi === 'MY') {
          window.__ppxDashboardGeoIso2 = fromIpapi;
          return fromIpapi;
        }
      }
      window.__ppxDashboardGeoIso2 = fromApi;
      return fromApi;
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 3500) : null;
    const fromIpapi = await fetchDashboardGeoIso2FromIpapi();
    if (fromIpapi) {
      window.__ppxDashboardGeoIso2 = fromIpapi;
      return fromIpapi;
    }
  } catch (_) {}
  return null;
}

function dashboardCountryIdFromIso2(iso2) {
  const u = String(iso2 || '')
    .trim()
    .toLowerCase();
  if (!u) return null;
  if (u === 'au') return 36;
  for (const idStr of Object.keys(DASHBOARD_COUNTRY_FLAG_ISO2)) {
    const id = +idStr;
    if (DASHBOARD_COUNTRY_FLAG_ISO2[id] === u && isDashboardSelectableCountryId(id)) return id;
  }
  return null;
}

function restartDashboardGeoCountryFilter() {
  _dashboardGeoFetchPromise = null;
  return startDashboardGeoDetection();
}

function startDashboardGeoDetection() {
  if (!_dashboardGeoFetchPromise) {
    _dashboardGeoFetchPromise = (async function () {
      const iso2 = await detectDashboardUserCountryIso2();
      const id = dashboardCountryIdFromIso2(iso2);
      if (id != null) {
        _dashboardGeoCountryId = id;
        _dashboardGeoSuggestedIds = getDashboardSuggestedCountryIds(id);
        /* Auto-select from IP only before the user has saved any country filter
           (including an explicit "All countries"). */
        if (!hasUserSetDashboardCountryFilter()) {
          try {
            applyDashboardCountryFilterIds([id]);
          } catch (_) {}
        }
      }
      return id;
    })().catch(function () {
      return null;
    }).finally(function () {
      _dashboardGeoResolved = true;
      try {
        renderDashboardNearYouCard();
        populateAppDashboardCountryMenu();
      } catch (_) {}
    });
  }
  return _dashboardGeoFetchPromise;
}

/**
 * Fills the country bottom sheet: “All countries”, optional “Suggested”, then every selectable country A–Z.
 */
function populateAppDashboardCountryMenu() {
  const menu = document.getElementById('app-dashboard-country-menu');
  if (!menu) return;

  const frag = document.createDocumentFragment();
  function appendCountryOptionGlobe(parent) {
    const icon = document.createElement('span');
    icon.className = 'app-dashboard-country-option-flag app-dashboard-country-option-flag--globe';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="10"></circle><path d="M2 12h20"></path>' +
      '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>';
    parent.appendChild(icon);
  }

  function appendCountryOption(id, opts) {
    const options = opts || {};
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'option');
    btn.className = 'app-dashboard-country-option';
    if (options.suggested) btn.classList.add('app-dashboard-country-option--suggested');
    if (id == null || id === '') {
      btn.classList.add('app-dashboard-country-option--all');
      btn.setAttribute('data-country', '');
      const allLabel = document.createElement('span');
      allLabel.className = 'app-dashboard-country-option-label';
      allLabel.textContent = 'All countries';
      appendCountryOptionGlobe(btn);
      btn.appendChild(allLabel);
    } else {
      btn.setAttribute('data-country', String(id));
      const label = document.createElement('span');
      label.className = 'app-dashboard-country-option-label';
      label.textContent = COUNTRIES[id].name;
      const iso2 = dashboardFlagIso2ForCountryId(id);
      if (iso2) {
        const flagEl = document.createElement('span');
        flagEl.className = 'app-dashboard-country-option-flag fi fi-' + iso2;
        flagEl.setAttribute('aria-hidden', 'true');
        btn.appendChild(flagEl);
      } else {
        appendCountryOptionGlobe(btn);
      }
      btn.appendChild(label);
    }
    frag.appendChild(btn);
  }

  appendCountryOption(null);

  const suggestedSet = new Set();
  const suggestedIds = Array.isArray(_dashboardGeoSuggestedIds) ? _dashboardGeoSuggestedIds : [];
  const usableSuggested = suggestedIds.filter(function (id) {
    return Number.isFinite(+id) && isDashboardSelectableCountryId(+id);
  });
  if (usableSuggested.length) {
    const head = document.createElement('div');
    head.className = 'app-dashboard-country-sheet-section-label';
    head.textContent = 'Suggested';
    frag.appendChild(head);
    usableSuggested.forEach(function (id) {
      suggestedSet.add(+id);
      appendCountryOption(+id, { suggested: true });
    });
  }

  if (typeof COUNTRIES === 'undefined' || !COUNTRIES) {
    menu.innerHTML = '';
    menu.appendChild(frag);
    try {
      syncDashboardCountrySheetSelection(getDashboardCountryFilterIds() || []);
      syncDashboardCountrySheetSearchFilter();
    } catch (_) {}
    return;
  }

  const ids = Object.keys(COUNTRIES)
    .map((k) => +k)
    .filter((id) => isDashboardSelectableCountryId(id) && !suggestedSet.has(id))
    .sort((a, b) => String(COUNTRIES[a].name).localeCompare(String(COUNTRIES[b].name)));

  if (ids.length) {
    const head = document.createElement('div');
    head.className = 'app-dashboard-country-sheet-section-label';
    head.textContent = usableSuggested.length ? 'All countries' : 'Countries';
    frag.appendChild(head);
  }

  ids.forEach(function (id) {
    appendCountryOption(id);
  });

  menu.innerHTML = '';
  menu.appendChild(frag);
  try {
    syncDashboardCountrySheetSelection(getDashboardCountryFilterIds() || []);
    syncDashboardCountrySheetSearchFilter();
  } catch (_) {}
}

function readDashboardCountrySheetSearchNorm() {
  const input = document.getElementById('app-dashboard-country-search');
  if (!input) return '';
  return String(input.value || '')
    .trim()
    .toLowerCase();
}

/** Case-insensitive substring filter for the country sheet list (does not change selection). */
function syncDashboardCountrySheetSearchFilter() {
  const menu = document.getElementById('app-dashboard-country-menu');
  if (!menu) return;
  const norm = readDashboardCountrySheetSearchNorm();
  menu.querySelectorAll('.app-dashboard-country-option').forEach(function (btn) {
    const raw = btn.getAttribute('data-country');
    const v = raw != null ? String(raw).trim() : '';
    let match = true;
    if (norm) {
      if (v === '') {
        match = true;
      } else {
        const labelEl = btn.querySelector('.app-dashboard-country-option-label');
        const name = labelEl ? String(labelEl.textContent || '').trim() : '';
        match = name.toLowerCase().includes(norm);
      }
    }
    btn.classList.toggle('is-filtered-out', !match);
    btn.setAttribute('aria-hidden', match ? 'false' : 'true');
  });
  menu.querySelectorAll('.app-dashboard-country-sheet-section-label').forEach(function (label) {
    let el = label.nextElementSibling;
    let anyVisible = false;
    while (el) {
      if (el.classList.contains('app-dashboard-country-sheet-section-label')) break;
      if (
        el.classList.contains('app-dashboard-country-option') &&
        !el.classList.contains('is-filtered-out')
      ) {
        anyVisible = true;
        break;
      }
      el = el.nextElementSibling;
    }
    label.classList.toggle('is-filtered-out', !anyVisible);
    label.setAttribute('aria-hidden', anyVisible ? 'false' : 'true');
  });
}

function resetDashboardCountrySheetSearch() {
  const input = document.getElementById('app-dashboard-country-search');
  if (input) input.value = '';
  syncDashboardCountrySheetSearchFilter();
}

function syncDashboardCountrySheetSelection(selectedIds) {
  const menu = document.getElementById('app-dashboard-country-menu');
  if (!menu) return;
  const set = new Set((selectedIds || []).map((x) => String(x)));
  menu.querySelectorAll('.app-dashboard-country-option').forEach(function (btn) {
    const raw = btn.getAttribute('data-country');
    const v = raw != null ? String(raw).trim() : '';
    const selected = v === '' ? set.size === 0 : set.has(v);
    btn.setAttribute('aria-selected', selected ? 'true' : 'false');
  });
}

function wireAppDashboardCountryFilter() {
  const wrap = document.getElementById('app-dashboard-country');
  const trigger = document.getElementById('app-dashboard-country-trigger');
  const menu = document.getElementById('app-dashboard-country-menu');
  const sheet = document.getElementById('app-dashboard-country-sheet');
  const backdrop = document.getElementById('app-dashboard-country-backdrop');
  const handle = document.getElementById('app-dashboard-country-sheet-handle');
  const closeBtn = document.getElementById('app-dashboard-country-sheet-close');
  const searchInput = document.getElementById('app-dashboard-country-search');
  const labelEl = wrap && wrap.querySelector('.app-dashboard-country-trigger-label');
  if (!wrap || !trigger || !menu || !sheet || !backdrop || !labelEl || _dashboardCountryBound) return;
  _dashboardCountryBound = true;

  function applyCountries(ids) {
    applyDashboardCountryFilterIds(ids);
  }

  function syncFromStorage() {
    const storedIds = readStoredDashboardCountryIds();
    const legacyId = storedIds == null ? readStoredDashboardCountryId() : null;
    if (storedIds == null && legacyId == null) {
      applyDashboardCountryFilterIds([], { persist: false });
      return;
    }
    applyCountries(storedIds == null ? (legacyId != null ? [legacyId] : []) : storedIds);
  }

  function openMenu() {
    closeAllDashboardBottomSheets('app-dashboard-country-sheet');
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    trigger.setAttribute('aria-expanded', 'true');
    dashboardCountrySheetSyncHeight();
    syncDashboardCountrySheetSearchFilter();
    dashboardSheetsSyncBodyScroll();
    if (searchInput) {
      try {
        searchInput.focus({ preventScroll: true });
      } catch (_) {
        try {
          searchInput.focus();
        } catch (_2) {}
      }
    }
  }

  function closeMenu() {
    sheet.hidden = true;
    sheet.setAttribute('aria-hidden', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    resetDashboardCountrySheetSearch();
    dashboardSheetsSyncBodyScroll();
  }

  function toggleMenu() {
    if (sheet.hidden) openMenu();
    else closeMenu();
  }

  syncFromStorage();

  trigger.addEventListener('click', function (e) {
    e.stopPropagation();
    toggleMenu();
  });

  backdrop.addEventListener('click', function () {
    closeMenu();
  });

  if (handle) {
    handle.addEventListener('click', function () {
      closeMenu();
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', function () {
      closeMenu();
    });
  }

  window.addEventListener('resize', dashboardCountrySheetSyncHeight);
  window.visualViewport?.addEventListener('resize', dashboardCountrySheetSyncHeight);

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      syncDashboardCountrySheetSearchFilter();
    });
    searchInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        closeMenu();
        try {
          trigger.focus();
        } catch (_) {}
      }
    });
  }

  menu.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest && e.target.closest('.app-dashboard-country-option');
    if (!btn) return;
    e.stopPropagation();
    const raw = btn.getAttribute('data-country');
    const v = raw != null ? String(raw).trim() : '';
    if (v === '') {
      applyCountries([]);
      return;
    }
    const id = +v;
    if (!Number.isFinite(id) || !isDashboardSelectableCountryId(id)) return;
    const cur = getDashboardCountryFilterIds() || [];
    const set = new Set(cur.map((x) => +x));
    if (set.has(id)) set.delete(id);
    else set.add(id);
    applyCountries(Array.from(set));
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && sheet && !sheet.hidden) {
      closeMenu();
      try {
        trigger.focus();
      } catch (_) {}
    }
  });
}

function readStoredDashboardFuel() {
  try {
    const s = localStorage.getItem('app_dashboard_fuel');
    if (s == null || s === '') return null;
    if (s === 'default') return 'mid';
    if (s === 'all' || s === 'mid' || s === 'premium' || s === 'entry' || s === 'diesel') return s;
  } catch (_) {}
  return null;
}

function persistDashboardFuel(key) {
  try {
    if (key === 'all' || key === 'mid' || key === 'premium' || key === 'entry' || key === 'diesel') {
      localStorage.setItem('app_dashboard_fuel', key);
    }
  } catch (_) {}
}

function getDashboardFuelSelectEl() {
  return document.getElementById('app-dashboard-fuel');
}

function readStoredDashboardFuelPresets() {
  try {
    const raw = localStorage.getItem('app_dashboard_fuels');
    if (raw == null || raw === '') return null;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    const ids = arr.map((x) => String(x).trim()).filter((k) => DASHBOARD_FUEL_KEYS.has(k));
    return Array.from(new Set(ids));
  } catch (_) {}
  return null;
}

function persistDashboardFuelPresets(presets) {
  try {
    if (presets == null) localStorage.removeItem('app_dashboard_fuels');
    else localStorage.setItem('app_dashboard_fuels', JSON.stringify(presets));
  } catch (_) {}
}

function getDashboardFuelPresets() {
  const wrap = getDashboardFuelSelectEl();
  if (wrap) {
    const v = wrap.getAttribute('data-fuels');
    if (v != null && String(v).trim() !== '') {
      const presets = String(v)
        .split(',')
        .map((s) => String(s).trim())
        .filter((k) => DASHBOARD_FUEL_KEYS.has(k));
      return Array.from(new Set(presets));
    }
  }
  const storedMulti = readStoredDashboardFuelPresets();
  if (storedMulti != null) return storedMulti;
  /* Back-compat: migrate legacy single preset selection when that key exists. */
  const legacy = readStoredDashboardFuel();
  if (legacy != null) {
    persistDashboardFuelPresets([legacy]);
    return [legacy];
  }
  return [...DASHBOARD_DEFAULT_FUEL_PRESETS];
}

/** Back-compat: single-preset readers use first selected preset. */
function getDashboardFuelPreset() {
  const presets = getDashboardFuelPresets();
  if (!presets || !presets.length) return DASHBOARD_DEFAULT_FUEL_PRESETS[0];
  return presets.includes('all') ? 'all' : presets[0];
}

function wireAppDashboardFuelSelect() {
  const wrap = getDashboardFuelSelectEl();
  const sheet = document.getElementById('app-dashboard-fuel-sheet');
  const backdrop = document.getElementById('app-dashboard-fuel-backdrop');
  const handle = document.getElementById('app-dashboard-fuel-sheet-handle');
  const menu = document.getElementById('app-dashboard-fuel-menu');
  const tabScroll = wrap && wrap.querySelector('.app-dashboard-fuel-tabs-scroll');
  const tabs = wrap ? wrap.querySelectorAll('.app-dashboard-fuel-tab') : [];
  if (!wrap || !sheet || !backdrop || !menu || !tabScroll || !tabs.length || _dashboardFuelBound) return;
  _dashboardFuelBound = true;
  dashboardDecorateFuelFilterOptions(menu);
  wrap.setAttribute('aria-haspopup', 'dialog');
  wrap.setAttribute('aria-controls', 'app-dashboard-fuel-sheet');
  wrap.setAttribute('aria-expanded', 'false');

  let fuelTabLongPressTimer = null;
  let fuelTabLongPressOpened = false;

  function clearFuelTabLongPress() {
    if (fuelTabLongPressTimer) clearTimeout(fuelTabLongPressTimer);
    fuelTabLongPressTimer = null;
  }

  function applyFuels(modes) {
    const arr = Array.isArray(modes) ? modes : [];
    let uniq = arr.map((m) => String(m).trim()).filter((m) => DASHBOARD_FUEL_KEYS.has(m));
    uniq = Array.from(new Set(uniq));
    if (uniq.includes('all')) uniq = ['all'];
    if (!uniq.length) uniq = [...DASHBOARD_DEFAULT_FUEL_PRESETS];
    wrap.setAttribute('data-fuels', uniq.join(','));
    dashboardSyncFuelTabsUi(uniq);
    persistDashboardFuelPresets(uniq);
    try {
      localStorage.removeItem('app_dashboard_fuel');
    } catch (_) {}
    if (_dashboardDataCache) renderAppDashboardTbody();
  }

  function syncFromStorage() {
    applyFuels(getDashboardFuelPresets() || [...DASHBOARD_DEFAULT_FUEL_PRESETS]);
  }

  function openMenu() {
    closeAllDashboardBottomSheets('app-dashboard-fuel-sheet');
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    wrap.setAttribute('aria-expanded', 'true');
    dashboardSheetsSyncBodyScroll();
  }

  function closeMenu() {
    sheet.hidden = true;
    sheet.setAttribute('aria-hidden', 'true');
    wrap.setAttribute('aria-expanded', 'false');
    dashboardSheetsSyncBodyScroll();
  }

  syncFromStorage();

  tabScroll.addEventListener('pointerdown', function (e) {
    const btn = e.target && e.target.closest && e.target.closest('.app-dashboard-fuel-tab');
    if (!btn || e.button > 0) return;
    fuelTabLongPressOpened = false;
    clearFuelTabLongPress();
    fuelTabLongPressTimer = setTimeout(function () {
      fuelTabLongPressOpened = true;
      openMenu();
    }, 500);
  });

  tabScroll.addEventListener('pointerup', clearFuelTabLongPress);
  tabScroll.addEventListener('pointercancel', clearFuelTabLongPress);
  tabScroll.addEventListener('pointerleave', clearFuelTabLongPress);

  tabScroll.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest && e.target.closest('.app-dashboard-fuel-tab');
    if (!btn) return;
    if (fuelTabLongPressOpened) {
      fuelTabLongPressOpened = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    e.stopPropagation();
    const raw = btn.getAttribute('data-fuel');
    const v = raw != null ? String(raw).trim() : '';
    if (!DASHBOARD_FUEL_KEYS.has(v)) return;
    applyFuels([v]);
    syncSelectionUi();
    closeMenu();
  });

  backdrop.addEventListener('click', function () {
    closeMenu();
  });

  if (handle) {
    handle.addEventListener('click', function () {
      closeMenu();
    });
  }

  function syncSelectionUi() {
    const selected = getDashboardFuelPresets() || [];
    const set = new Set(selected.map((x) => String(x)));
    menu.querySelectorAll('.app-dashboard-fuel-option').forEach(function (btn) {
      const raw = btn.getAttribute('data-fuel');
      const v = raw != null ? String(raw).trim() : '';
      const sel = v === 'all' ? set.has('all') : set.has(v);
      btn.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
    dashboardSyncFuelTabsUi(selected);
  }

  syncSelectionUi();

  menu.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest && e.target.closest('.app-dashboard-fuel-option');
    if (!btn) return;
    e.stopPropagation();
    const raw = btn.getAttribute('data-fuel');
    const v = raw != null ? String(raw).trim() : '';
    if (!DASHBOARD_FUEL_KEYS.has(v)) return;
    if (v === 'all') {
      applyFuels(['all']);
      syncSelectionUi();
      return;
    }
    const cur = getDashboardFuelPresets() || [];
    const set = new Set(cur.map((x) => String(x)));
    set.delete('all');
    if (set.has(v)) set.delete(v);
    else set.add(v);
    applyFuels(Array.from(set));
    syncSelectionUi();
  });

  tabScroll.addEventListener('scroll', function () {
    dashboardPositionFuelTabIndicator(tabScroll);
  });
  window.addEventListener('resize', function () {
    dashboardPositionFuelTabIndicator(tabScroll);
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !sheet.hidden) {
      closeMenu();
      try {
        const active = tabScroll.querySelector('.app-dashboard-fuel-tab[aria-selected="true"]');
        (active || tabScroll.querySelector('.app-dashboard-fuel-tab')).focus();
      } catch (_) {}
    }
  });
}

function readStoredDashboardSort() {
  try {
    const s = localStorage.getItem('app_dashboard_sort');
    if (s && DASHBOARD_SORT_MODES.has(s)) return s;
  } catch (_) {}
  return 'price_low';
}

function persistDashboardSort(key) {
  try {
    if (key && DASHBOARD_SORT_MODES.has(key)) localStorage.setItem('app_dashboard_sort', key);
  } catch (_) {}
}

function getDashboardSortSelectEl() {
  return document.getElementById('app-dashboard-sort');
}

function getDashboardSortMode() {
  const wrap = getDashboardSortSelectEl();
  if (wrap) {
    const v = wrap.getAttribute('data-sort');
    if (v && DASHBOARD_SORT_MODES.has(v)) return v;
  }
  return readStoredDashboardSort();
}

function syncDashboardColumnHeaderSortState(mode) {
  const thRegion = document.getElementById('app-dashboard-th-region-col');
  const thPrice = document.getElementById('app-dashboard-th-price-col');
  const thPeriod = document.getElementById('app-dashboard-th-period-col');
  const regionBtn = document.getElementById('app-dashboard-th-region');
  const priceBtn = document.getElementById('app-dashboard-th-price');
  const periodTrigger = document.getElementById('app-dashboard-period-trigger');
  [thRegion, thPrice, thPeriod].forEach(function (th) {
    if (th) th.removeAttribute('aria-sort');
  });
  if (regionBtn) regionBtn.classList.remove('app-dashboard-col-head-btn--active');
  if (priceBtn) priceBtn.classList.remove('app-dashboard-col-head-btn--active');
  if (periodTrigger) periodTrigger.classList.remove('app-dashboard-period-btn--active');
  if (mode === 'region_az' || mode === 'region_za') {
    if (regionBtn) regionBtn.classList.add('app-dashboard-col-head-btn--active');
  } else if (mode === 'price_low' || mode === 'price_high') {
    if (priceBtn) priceBtn.classList.add('app-dashboard-col-head-btn--active');
  } else if (mode === 'change_high' || mode === 'change_low') {
    if (periodTrigger) periodTrigger.classList.add('app-dashboard-period-btn--active');
  }
  if (mode === 'region_az' && thRegion) thRegion.setAttribute('aria-sort', 'ascending');
  else if (mode === 'region_za' && thRegion) thRegion.setAttribute('aria-sort', 'descending');
  else if (mode === 'price_low' && thPrice) thPrice.setAttribute('aria-sort', 'ascending');
  else if (mode === 'price_high' && thPrice) thPrice.setAttribute('aria-sort', 'descending');
  else if (mode === 'change_low' && thPeriod) thPeriod.setAttribute('aria-sort', 'ascending');
  else if (mode === 'change_high' && thPeriod) thPeriod.setAttribute('aria-sort', 'descending');
}

function applyDashboardSort(mode) {
  if (!DASHBOARD_SORT_MODES.has(mode)) return;
  const wrap = getDashboardSortSelectEl();
  if (!wrap) return;
  wrap.setAttribute('data-sort', mode);
  persistDashboardSort(mode);
  syncDashboardColumnHeaderSortState(mode);
  if (_dashboardDataCache) renderAppDashboardTbody();
}

function wireAppDashboardSortSelect() {
  const wrap = getDashboardSortSelectEl();
  if (!wrap || _dashboardSortBound) return;
  _dashboardSortBound = true;
  applyDashboardSort(readStoredDashboardSort());
}

function dashboardCountryName(cid) {
  const c = typeof COUNTRIES !== 'undefined' && COUNTRIES[+cid];
  return (c && c.name) || `Country ${cid}`;
}

/**
 * Persist a dashboard row's sub-market keys so terminal.html can open to the same
 * region/provider when the user follows a deep link from the dashboard.
 */
function dashboardPersistRowSelectionForApp(row) {
  if (!row || row.countryId == null) return;
  const cid = +row.countryId;
  if (!Number.isFinite(cid)) return;
  try {
    if (row.myRegion) localStorage.setItem('terminal_my_region', String(row.myRegion));
    if (cid === 702) {
      if (row.sgProvider) localStorage.setItem('terminal_sg_provider', String(row.sgProvider));
      else localStorage.removeItem('terminal_sg_provider');
    }
    if (cid === 344) {
      if (row.hkProvider) localStorage.setItem('terminal_hk_provider', String(row.hkProvider));
      else localStorage.removeItem('terminal_hk_provider');
    }
    if (row.idCity) localStorage.setItem('terminal_id_city', String(row.idCity));
    if (row.laProvince) localStorage.setItem('terminal_la_province', String(row.laProvince));
    if (row.mmRegion) localStorage.setItem('terminal_mm_region', String(row.mmRegion));
    if (row.vnArea) localStorage.setItem('terminal_vn_area', String(row.vnArea));
    if (cid === 356) {
      if (row.inRegion) localStorage.setItem('terminal_in_region', String(row.inRegion));
      else localStorage.removeItem('terminal_in_region');
    }
    if (cid === 840) {
      if (row.usState) localStorage.setItem('terminal_us_state', String(row.usState));
      else localStorage.removeItem('terminal_us_state');
    }
    if (cid === 124) {
      if (row.caProvince) localStorage.setItem('terminal_ca_province', String(row.caProvince));
      else localStorage.removeItem('terminal_ca_province');
    }
    if (cid === 484) {
      if (row.mxState) localStorage.setItem('terminal_mx_state', String(row.mxState));
      else localStorage.removeItem('terminal_mx_state');
    }
    if (cid === 801) {
      if (row.auState) localStorage.setItem('terminal_au_state', String(row.auState));
      else localStorage.removeItem('terminal_au_state');
    }
    if (cid === 554) {
      if (row.nzRegion) localStorage.setItem('terminal_nz_region', String(row.nzRegion));
      else localStorage.removeItem('terminal_nz_region');
    }
  } catch (_) {}
}

/** Latest spot in USD/L for sorting (matches dashboard spot column). */
function dashboardLatestUsdForSort(seriesAsc, priceKey, sym) {
  if (!seriesAsc || !seriesAsc.length) return null;
  let latestVal = null;
  for (let i = seriesAsc.length - 1; i >= 0; i--) {
    const v = asNum(seriesAsc[i][priceKey]);
    if (v != null && Number.isFinite(v)) {
      latestVal = v;
      break;
    }
  }
  if (latestVal == null) return null;
  const m = getAppUsdMultiplier(sym);
  if (m == null || !Number.isFinite(m)) return null;
  return latestVal * m;
}

function compareDashboardSortRows(a, b, mode) {
  const tie = a.originalIndex - b.originalIndex;
  if (mode === 'default') return tie;
  const la = String(a.displayLabel != null ? a.displayLabel : a.row.label || '');
  const lb = String(b.displayLabel != null ? b.displayLabel : b.row.label || '');
  if (mode === 'region_az' || mode === 'region_za') {
    const ca = String(a.displayCountry != null ? a.displayCountry : '');
    const cb = String(b.displayCountry != null ? b.displayCountry : '');
    const ra = String(a.displayRegion != null ? a.displayRegion : '');
    const rb = String(b.displayRegion != null ? b.displayRegion : '');
    if (ca || cb) {
      const cmp =
        ca.localeCompare(cb, undefined, { sensitivity: 'base' }) ||
        ra.localeCompare(rb, undefined, { sensitivity: 'base' });
      return mode === 'region_az' ? cmp || tie : -cmp || tie;
    }
    return mode === 'region_az'
      ? la.localeCompare(lb, undefined, { sensitivity: 'base' }) || tie
      : lb.localeCompare(la, undefined, { sensitivity: 'base' }) || tie;
  }
  if (mode === 'price_low') {
    const av = a.usdSort;
    const bv = b.usdSort;
    if (av == null && bv == null) return tie;
    if (av == null) return 1;
    if (bv == null) return -1;
    return av - bv || tie;
  }
  if (mode === 'price_high') {
    const av = a.usdSort;
    const bv = b.usdSort;
    if (av == null && bv == null) return tie;
    if (av == null) return 1;
    if (bv == null) return -1;
    return bv - av || tie;
  }
  if (mode === 'change_high') {
    const av = a.pctSort;
    const bv = b.pctSort;
    if (av == null && bv == null) return tie;
    if (av == null) return 1;
    if (bv == null) return -1;
    return bv - av || tie;
  }
  if (mode === 'change_low') {
    const av = a.pctSort;
    const bv = b.pctSort;
    if (av == null && bv == null) return tie;
    if (av == null) return 1;
    if (bv == null) return -1;
    return av - bv || tie;
  }
  return tie;
}

/** Live trimmed query from the dashboard search field (empty if absent). */
function readDashboardRegionSearchFromDom() {
  const input = document.getElementById('app-dashboard-region-search');
  if (!input) return { norm: '', text: '' };
  const t = String(input.value || '').trim();
  return { norm: t ? t.toLowerCase() : '', text: t };
}

/** Sub-region / provider / state tag on a dashboard list row (empty = nationwide). */
function dashboardRowRegionTag(row) {
  return (
    row.myRegion ||
    row.sgProvider ||
    row.hkProvider ||
    row.idCity ||
    row.laProvince ||
    row.mmRegion ||
    row.vnArea ||
    row.inRegion ||
    row.usState ||
    row.caProvince ||
    row.mxState ||
    row.auState ||
    row.nzRegion ||
    ''
  );
}

/** Stable key for a dashboard table row (matches dedupe / suggestion targeting). */
function dashboardEnrichedRowKey(e) {
  const r = e.row;
  return `${r.countryId}|${dashboardRowRegionTag(r)}|${e.priceKey}`;
}

/**
 * Build enriched dashboard rows with the same filters as the table, before sort.
 * @param {string} searchNorm lowercase substring filter on display label; use '' when the search field is empty.
 * For the region search **pull-up** (cheapest / priciest / typeahead), use {@link buildAppMapSearchSuggestionEnrichedRows} instead — it ignores toolbar filters.
 */
function buildDashboardEnrichedVisibleRows(searchNorm) {
  if (!_dashboardDataCache) return [];
  const { list: fullList, caches } = _dashboardDataCache;
  let list = fullList;
  const countryFilterIds = getDashboardCountryFilterIds();
  if (countryFilterIds != null && countryFilterIds.length) {
    const allow = new Set();
    countryFilterIds.forEach((cid) => {
      const id = +cid;
      if (!Number.isFinite(id)) return;
      const groupIds = DASHBOARD_COUNTRY_GROUPS[id];
      if (groupIds && groupIds.length) groupIds.forEach((g) => allow.add(+g));
      else allow.add(id);
    });
    list = list.filter((r) => allow.has(+r.countryId));
  }
  const fuelPresetsRaw = getDashboardFuelPresets() || [...DASHBOARD_DEFAULT_FUEL_PRESETS];
  const fuelPresets = fuelPresetsRaw.includes('all') ? ['all'] : fuelPresetsRaw;
  const strictFuelMatch = !(fuelPresets.length === 1 && fuelPresets[0] === 'all');
  const rowJobs =
    fuelPresets.length === 1 && fuelPresets[0] === 'all'
      ? list.flatMap((row) => {
          const jobs = DASHBOARD_FUEL_PRESETS_ALL.filter((p) => dashboardFuelPresetAllowedForRow(row, p)).map(
            (p) => ({ row, preset: p })
          );
          if (+row.countryId === 458) jobs.push({ row, preset: 'my_budi95' });
          return jobs;
        })
      : list.flatMap((row) => {
          const out = [];
          fuelPresets.forEach((p) => {
            dashboardRowJobsForFuelPreset(row, p).forEach((job) => out.push(job));
          });
          return out;
        });

  let enriched = rowJobs.map((job, originalIndex) => {
    const { row, preset } = job;
    const series = dashboardFilterSeries(row, caches);
    const meta = dashboardBestFuelMetaForRow(row, preset, series, strictFuelMatch);
    const resolvedPreset = meta.resolvedPreset || preset;
    const parts = dashboardRowDisplayParts(row);
    const displayLabel = `${parts.country} ${parts.region}`.trim();
    const st = dashboardRowStats(series, meta.key, meta.sym, meta.dec, row.countryId);
    const usdSort = dashboardLatestUsdForSort(series, meta.key, meta.sym);
    const pctSort = dashboardPctForPeriod(st, getDashboardPeriodKey());
    return {
      row,
      originalIndex,
      st,
      usdSort,
      pctSort,
      displayCountry: parts.country,
      displayRegion: parts.region,
      displayLabel,
      priceKey: meta.key,
      preset: resolvedPreset,
    };
  });
  enriched = enriched.filter((e) => dashboardRowHasUsdSpot(e.st));
  enriched = enriched.filter((e) => e.priceKey && e.priceKey !== '__none__');
  enriched = enriched.filter((e) => dashboardFuelPresetAllowedForRow(e.row, e.preset));
  enriched = enriched.filter((e) => e.preset !== 'entry' || !dashboardEntryExcludedPriceKey(e.priceKey));
  if ((fuelPresets.length === 1 && fuelPresets[0] === 'all') || fuelPresets.length > 1) {
    const seen = new Set();
    enriched = enriched.filter((e) => {
      const r = e.row;
      const regionTag =
        r.myRegion ||
        r.sgProvider ||
        r.hkProvider ||
        r.idCity ||
        r.laProvince ||
        r.mmRegion ||
        r.vnArea ||
        r.inRegion ||
        r.usState ||
        r.caProvince ||
        r.mxState ||
        r.auState ||
        r.nzRegion ||
        '';
      const key = `${r.countryId}|${regionTag}|${e.priceKey}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const norm = String(searchNorm || '').trim().toLowerCase();
  if (norm) {
    enriched = enriched.filter(function (e) {
      const lab = `${e.displayCountry || ''} ${e.displayRegion || ''} ${e.displayLabel || e.row.label || ''}`
        .toLowerCase();
      return lab.includes(norm);
    });
  }
  return enriched;
}

/** Sort single-country market lists: cheapest → most expensive (USD spot). */
function dashboardNearTableRowSortCompare(a, b) {
  return compareDashboardSortRows(a, b, 'price_low');
}

var _countryAllFuelRowsMemos = Object.create(null);
var _countryAllFuelRowsMemoVersion = -1;

/**
 * Every fuel grade for one country (Near You table). Ignores toolbar country/fuel filters.
 * @param {number} countryId
 */
function buildDashboardCountryAllFuelEnrichedRows(countryId) {
  if (!_dashboardDataCache) return [];
  const cid = +countryId;
  if (!Number.isFinite(cid)) return [];
  if (_countryAllFuelRowsMemoVersion !== _dashboardDataVersion) {
    _countryAllFuelRowsMemos = Object.create(null);
    _countryAllFuelRowsMemoVersion = _dashboardDataVersion;
  }
  const memoKey = String(cid);
  if (_countryAllFuelRowsMemos[memoKey]) return _countryAllFuelRowsMemos[memoKey];
  const { list: fullList, caches } = _dashboardDataCache;
  const list = fullList.filter((r) => +r.countryId === cid);
  const rowJobs = list.flatMap((row) => {
    const jobs = DASHBOARD_FUEL_PRESETS_ALL.filter((p) => dashboardFuelPresetAllowedForRow(row, p)).map(
      (p) => ({ row, preset: p })
    );
    if (cid === 458) jobs.push({ row, preset: 'my_budi95' });
    return jobs;
  });
  let enriched = rowJobs.map((job, originalIndex) => {
    const { row, preset } = job;
    const series = dashboardFilterSeries(row, caches);
    const meta = dashboardBestFuelMetaForRow(row, preset, series, true);
    const resolvedPreset = meta.resolvedPreset || preset;
    const parts = dashboardRowDisplayParts(row);
    const displayLabel = `${parts.country} ${parts.region}`.trim();
    const st = dashboardRowStats(series, meta.key, meta.sym, meta.dec, row.countryId);
    const usdSort = dashboardLatestUsdForSort(series, meta.key, meta.sym);
    return {
      row,
      originalIndex,
      st,
      usdSort,
      displayCountry: parts.country,
      displayRegion: parts.region,
      displayLabel,
      priceKey: meta.key,
      preset: resolvedPreset,
    };
  });
  enriched = enriched.filter((e) => dashboardRowHasUsdSpot(e.st));
  enriched = enriched.filter((e) => e.priceKey && e.priceKey !== '__none__');
  enriched = enriched.filter((e) => dashboardFuelPresetAllowedForRow(e.row, e.preset));
  enriched = enriched.filter((e) => e.preset !== 'entry' || !dashboardEntryExcludedPriceKey(e.priceKey));
  const seen = new Set();
  enriched = enriched.filter((e) => {
    const key = dashboardEnrichedRowKey(e);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  enriched.sort(dashboardNearTableRowSortCompare);
  _countryAllFuelRowsMemos[memoKey] = enriched;
  return enriched;
}

/**
 * Enriched rows for map search suggestions and the **dashboard region search pull-up**.
 * Uses the full region list (not dashboard country / petrol-type toolbar filters): regular
 * column per region (+ Malaysia BUDI95), optional case-insensitive label substring `searchNorm`.
 * The “top monthly %” strip still uses 1M % (`st.m`), not the dashboard period picker.
 * @param {string} [searchNorm] lowercase substring filter on display label; omit or '' for all.
 */
/* Memoize the (expensive) full-list enrichment for one data version.
   Each carousel render invokes this several times (Near You, Diesel Near You,
   Cheapest, Gainers, search suggestions) — caching by data identity removes
   dup work without changing semantics. */
var _suggestionRowsMemos = Object.create(null);
var _suggestionRowsMemoVersion = -1;
function buildAppMapSearchSuggestionEnrichedRows(searchNorm, fuelPreset) {
  if (!_dashboardDataCache) return [];
  const norm = String(searchNorm || '').trim().toLowerCase();
  const presetKey = fuelPreset === 'diesel' ? 'diesel' : 'mid';
  if (_suggestionRowsMemoVersion !== _dashboardDataVersion) {
    _suggestionRowsMemos = Object.create(null);
    _suggestionRowsMemoVersion = _dashboardDataVersion;
  }
  let base = _suggestionRowsMemos[presetKey];
  if (!base) {
    const { list: fullList, caches } = _dashboardDataCache;
    const APP_SEARCH_EXCLUDED_IDS = new Set();
    const list = fullList.filter((r) => {
      const id = +r.countryId;
      if (!Number.isFinite(id) || APP_SEARCH_EXCLUDED_IDS.has(id)) return false;
      if (typeof COUNTRIES !== 'undefined' && COUNTRIES[id] && COUNTRIES[id].searchGroupOnly) return false;
      return true;
    });
    const fuelPresets = presetKey === 'diesel' ? ['diesel'] : ['mid'];
    const rowJobs = list.flatMap((row) => {
      const out = [];
      fuelPresets.forEach((p) => {
        dashboardRowJobsForFuelPreset(row, p).forEach((job) => out.push(job));
      });
      return out;
    });
    let enriched = rowJobs.map((job, originalIndex) => {
      const { row, preset } = job;
      const series = dashboardFilterSeries(row, caches);
      const meta = dashboardBestFuelMetaForRow(row, preset, series, true);
      const resolvedPreset = meta.resolvedPreset || preset;
      const parts = dashboardRowDisplayParts(row);
      const displayLabel = `${parts.country} ${parts.region}`.trim();
      const st = dashboardRowStats(series, meta.key, meta.sym, meta.dec, row.countryId);
      const usdSort = dashboardLatestUsdForSort(series, meta.key, meta.sym);
      return {
        row,
        originalIndex,
        st,
        usdSort,
        displayCountry: parts.country,
        displayRegion: parts.region,
        displayLabel,
        priceKey: meta.key,
        preset: resolvedPreset,
      };
    });
    enriched = enriched.filter((e) => dashboardRowHasUsdSpot(e.st));
    enriched = enriched.filter((e) => e.priceKey && e.priceKey !== '__none__');
    enriched = enriched.filter((e) => e.preset !== 'entry' || !dashboardEntryExcludedPriceKey(e.priceKey));
    base = enriched;
    _suggestionRowsMemos[presetKey] = base;
  }
  if (!norm) return base;
  return base.filter(function (e) {
    const lab = `${e.displayCountry || ''} ${e.displayRegion || ''} ${e.displayLabel || e.row.label || ''}`
      .toLowerCase();
    return lab.includes(norm);
  });
}

function syncDashboardRegionSearchSheetBody() {
  if (!_dashboardRegionSearchSheetOpen || !_dashboardDataCache) return;
  const input = document.getElementById('app-dashboard-region-search');
  const buckets = document.getElementById('app-dashboard-region-search-sheet-buckets');
  const filtWrap = document.getElementById('app-dashboard-search-filtered-wrap');
  if (!input || !buckets || !filtWrap) return;
  const q = String(input.value || '').trim();
  if (!q) {
    buckets.hidden = false;
    filtWrap.hidden = true;
    const listEl = document.getElementById('app-dashboard-search-filtered-list');
    if (listEl) listEl.innerHTML = '';
    renderDashboardSearchSuggestions();
  } else {
    buckets.hidden = true;
    filtWrap.hidden = false;
    renderDashboardSearchFilteredList();
  }
  const sh = document.getElementById('app-dashboard-region-search-sheet');
  const pnl = sh && sh.querySelector('.app-dashboard-region-search-sheet-panel');
  if (pnl && sh && !sh.hidden) ppxSyncSearchPullSheetSideInset(pnl);
}

function renderDashboardSearchFilteredList() {
  const listEl = document.getElementById('app-dashboard-search-filtered-list');
  if (!listEl || !_dashboardDataCache) return;
  const { norm } = readDashboardRegionSearchFromDom();
  if (!norm) {
    listEl.innerHTML = '';
    return;
  }
  let enriched = buildAppMapSearchSuggestionEnrichedRows(norm);
  enriched.sort((a, b) => compareDashboardSortRows(a, b, 'price_low'));
  const cap = 120;
  const slice = enriched.slice(0, cap);
  listEl.innerHTML = '';
  if (!slice.length) {
    const empty = document.createElement('div');
    empty.className = 'app-dashboard-search-suggest-empty';
    empty.textContent = 'No markets match your search';
    listEl.appendChild(empty);
    return;
  }
  slice.forEach(function (e) {
    const country = String(e.displayCountry != null ? e.displayCountry : '');
    const region = String(e.displayRegion != null ? e.displayRegion : '');
    const sub = dashboardEnrichedRowFuelLabel(e);
    const rowKey = dashboardEnrichedRowKey(e);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'app-dashboard-search-suggest-item';
    btn.setAttribute('data-dashboard-row-key', rowKey);
    btn.setAttribute('aria-label', 'Open details for ' + [country, region, sub].filter(Boolean).join(', '));

    const left = document.createElement('div');
    left.className = 'app-dashboard-search-suggest-item-main';
    const flagEl = document.createElement('span');
    flagEl.setAttribute('aria-hidden', 'true');
    const iso2 = dashboardFlagIso2ForCountryId(e.row.countryId);
    if (iso2) flagEl.className = 'app-dashboard-flag fi fi-' + iso2;
    else {
      flagEl.className = 'app-dashboard-flag app-dashboard-flag--placeholder';
      flagEl.dataset.countryId = String(e.row.countryId != null ? e.row.countryId : '');
    }
    const textWrap = document.createElement('div');
    textWrap.className = 'app-dashboard-search-suggest-text';
    textWrap.appendChild(dashboardBuildRegionLabelEl(country, region, e.preset));
    left.appendChild(flagEl);
    left.appendChild(textWrap);

    const right = document.createElement('div');
    right.className = 'app-dashboard-search-suggest-value';
    right.textContent = e.st && e.st.spot != null ? String(e.st.spot) : '—';

    btn.appendChild(left);
    btn.appendChild(right);
    listEl.appendChild(btn);
  });
  if (enriched.length > cap) {
    const note = document.createElement('div');
    note.className = 'app-dashboard-search-suggest-empty';
    note.textContent = 'Showing first ' + String(cap) + ' matches — keep typing to narrow';
    listEl.appendChild(note);
  }
}

function wireDashboardRegionSearchSheetUiOnce() {
  if (_dashboardRegionSearchSheetUiBound) return;
  const sheet = document.getElementById('app-dashboard-region-search-sheet');
  const backdrop = document.getElementById('app-dashboard-region-search-sheet-backdrop');
  const panel = sheet && sheet.querySelector('.app-dashboard-region-search-sheet-panel');
  if (!sheet || !backdrop) return;
  _dashboardRegionSearchSheetUiBound = true;
  if (panel) {
    wirePullDownDismissSearchSheet(panel, { onClose: hideDashboardSearchSuggestions });
  }
  backdrop.addEventListener('click', function () {
    hideDashboardSearchSuggestions();
    const openBtn = document.getElementById('app-dashboard-region-search-trigger');
    if (openBtn) {
      try {
        openBtn.focus();
      } catch (_) {}
    }
  });
  document.addEventListener(
    'keydown',
    function (ev) {
      if (ev.key !== 'Escape' || sheet.hidden) return;
      hideDashboardSearchSuggestions();
      const openBtn = document.getElementById('app-dashboard-region-search-trigger');
      if (openBtn) {
        try {
          openBtn.focus();
        } catch (_) {}
      }
      try {
        ev.preventDefault();
      } catch (_) {}
    },
    true,
  );
}

function hideDashboardSearchSuggestions() {
  const sheet = document.getElementById('app-dashboard-region-search-sheet');
  const panel = sheet && sheet.querySelector('.app-dashboard-region-search-sheet-panel');

  const finalize = function () {
    if (panel) {
      try {
        delete panel.dataset.ppxPullInsetSessionMaxH;
      } catch (_) {}
      panel.classList.remove('is-sheet-dragging');
      panel.style.transform = '';
      panel.style.transition = '';
      panel.style.animation = '';
    }
    if (sheet) {
      sheet.classList.remove('is-closing');
      sheet.hidden = true;
      sheet.setAttribute('aria-hidden', 'true');
    }
    const searchOpenBtn = document.getElementById('app-dashboard-region-search-trigger');
    if (searchOpenBtn) searchOpenBtn.setAttribute('aria-expanded', 'false');
    const inp = document.getElementById('app-dashboard-region-search');
    if (inp) {
      try {
        inp.blur();
      } catch (_) {}
    }
    _dashboardRegionSearchSheetOpen = false;
    _dashboardSearchSuggestionsOpen = false;
    dashboardSheetsSyncBodyScroll();
  };

  if (sheet && !sheet.hidden && !sheet.classList.contains('is-closing')) {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReducedMotion) {
      sheet.classList.add('is-closing');
      sheet.setAttribute('aria-hidden', 'true');
      dashboardSheetsSyncBodyScroll();
      window.setTimeout(finalize, 200);
      return;
    }
  }
  finalize();
}

function dashboardCloseSettingsSheetIfOpen() {
  try {
    if (typeof window.__appCloseSettingsSheet === 'function') window.__appCloseSettingsSheet();
  } catch (_) {}
}

/**
 * Close every dashboard pull-up sheet except an optional id (the sheet about to open).
 * Ensures at most one bottom sheet is visible; resets in-flight drag/close animations.
 * @param {string} [exceptId] element id to leave alone (must already be closed)
 */
function closeAllDashboardBottomSheets(exceptId) {
  const ex = exceptId != null ? String(exceptId) : '';
  if (ex !== 'app-dashboard-region-search-sheet') hideDashboardSearchSuggestions();
  if (ex !== 'app-dashboard-fuel-sheet') dashboardCloseFuelSheetIfOpen();
  if (ex !== 'app-dashboard-period-sheet') dashboardClosePeriodSheetIfOpen();
  if (ex !== 'app-dashboard-country-sheet') dashboardCloseCountrySheetIfOpen();
  if (ex !== 'app-dashboard-detail-sheet') dashboardCloseDetailSheetIfOpen();
  if (ex !== 'app-settings-sheet') dashboardCloseSettingsSheetIfOpen();
  dashboardSheetsSyncBodyScroll();
}

function showDashboardSearchSuggestions() {
  wireDashboardRegionSearchSheetUiOnce();
  closeAllDashboardBottomSheets('app-dashboard-region-search-sheet');
  const sheet = document.getElementById('app-dashboard-region-search-sheet');
  if (!sheet || !_dashboardDataCache) return;
  const panel = sheet.querySelector('.app-dashboard-region-search-sheet-panel');
  if (panel) {
    try {
      delete panel.dataset.ppxPullInsetSessionMaxH;
    } catch (_) {}
  }
  _dashboardRegionSearchSheetOpen = true;
  _dashboardSearchSuggestionsOpen = true;
  if (typeof window.__ppxSyncSafariViewport === 'function') {
    window.__ppxSyncSafariViewport();
  }
  sheet.hidden = false;
  sheet.setAttribute('aria-hidden', 'false');
  if (panel) {
    ppxWireSearchPullSheetInsetLayout(panel, sheet);
    requestAnimationFrame(function () {
      ppxSyncSearchPullSheetSideInset(panel);
    });
  }
  const searchOpenBtn = document.getElementById('app-dashboard-region-search-trigger');
  if (searchOpenBtn) searchOpenBtn.setAttribute('aria-expanded', 'true');
  dashboardSheetsSyncBodyScroll();
  syncDashboardRegionSearchSheetBody();
}

function maybeToggleDashboardSearchSuggestionsFromInput() {
  if (_dashboardRegionSearchSheetOpen) syncDashboardRegionSearchSheetBody();
}

function getDashboardNearYouCountryIds() {
  if (_dashboardGeoCountryId != null && Number.isFinite(+_dashboardGeoCountryId)) {
    return getDashboardSuggestedCountryIds(_dashboardGeoCountryId);
  }
  if (Array.isArray(_dashboardGeoSuggestedIds) && _dashboardGeoSuggestedIds.length) {
    return _dashboardGeoSuggestedIds.slice();
  }
  return [];
}

function dashboardNearYouSubMarketKey(e) {
  if (e.preset === 'my_budi95') return '__my_budi95__';
  const tag = String(dashboardRowRegionTag(e.row) || '').trim();
  return tag || '__national__';
}

function dashboardCountSubMarketsForCountry(countryId, listRows) {
  const tags = new Set();
  (listRows || []).forEach(function (r) {
    if (+r.countryId !== +countryId) return;
    tags.add(String(dashboardRowRegionTag(r) || '').trim());
  });
  return tags.size;
}

/**
 * Intra-country sub-markets when geo country splits regions/providers; else neighbors.
 * `limit` controls the result cap for the 3-row carousel slides
 * (DASHBOARD_NEAR_YOU_ROW_COUNT).
 */
function buildDashboardNearYouRowsFromBase(getBaseRows, limit) {
  const cap = Number.isFinite(+limit) && +limit > 0 ? +limit : DASHBOARD_NEAR_YOU_ROW_COUNT;
  const countryIds = getDashboardNearYouCountryIds();
  if (!countryIds.length || !_dashboardDataCache) return [];
  const base = getBaseRows('');
  const userCid =
    _dashboardGeoCountryId != null && Number.isFinite(+_dashboardGeoCountryId)
      ? +_dashboardGeoCountryId
      : +countryIds[0];
  const listRows = _dashboardDataCache.list || [];
  const subMarketCount = dashboardCountSubMarketsForCountry(userCid, listRows);

  if (subMarketCount > 1) {
    const byKey = new Map();
    base.forEach(function (e) {
      if (+e.row.countryId !== userCid) return;
      if (e.usdSort == null || !Number.isFinite(e.usdSort)) return;
      const key = dashboardNearYouSubMarketKey(e);
      const prev = byKey.get(key);
      if (!prev || e.usdSort < prev.usdSort) byKey.set(key, e);
    });
    const out = [...byKey.values()].sort(function (a, b) {
      return a.usdSort - b.usdSort || a.originalIndex - b.originalIndex;
    });

    /* Pad from neighbors when local sub-markets don't fill the cap (e.g.
       Malaysia diesel: West Malaysia + East MY only ⇒ add Singapore). */
    if (out.length < cap) {
      const present = new Set(out.map(dashboardEnrichedRowKey));
      const neighborAllow = new Set(countryIds.map(function (id) { return +id; }));
      const byNeighborCountry = new Map();
      base.forEach(function (e) {
        const cid = +e.row.countryId;
        if (cid === userCid || !neighborAllow.has(cid)) return;
        if (e.usdSort == null || !Number.isFinite(e.usdSort)) return;
        const prev = byNeighborCountry.get(cid);
        if (!prev || e.usdSort < prev.usdSort) byNeighborCountry.set(cid, e);
      });
      countryIds.forEach(function (cid) {
        if (out.length >= cap) return;
        if (+cid === userCid) return;
        const hit = byNeighborCountry.get(+cid);
        if (!hit) return;
        const k = dashboardEnrichedRowKey(hit);
        if (present.has(k)) return;
        out.push(hit);
        present.add(k);
      });
    }

    return out.slice(0, cap);
  }

  const allow = new Set(countryIds.map((id) => +id));
  const byCountry = new Map();
  base.forEach(function (e) {
    const cid = +e.row.countryId;
    if (!allow.has(cid)) return;
    if (e.usdSort == null || !Number.isFinite(e.usdSort)) return;
    const prev = byCountry.get(cid);
    if (!prev || e.usdSort < prev.usdSort) byCountry.set(cid, e);
  });
  const out = [];
  countryIds.forEach(function (cid) {
    const hit = byCountry.get(+cid);
    if (hit) out.push(hit);
  });
  return out
    .sort(function (a, b) {
      return a.usdSort - b.usdSort || a.originalIndex - b.originalIndex;
    })
    .slice(0, cap);
}

function buildDashboardNearYouRows() {
  return buildDashboardNearYouRowsFromBase(buildAppMapSearchSuggestionEnrichedRows);
}

function buildDashboardNearYouDieselRows() {
  return buildDashboardNearYouRowsFromBase(function (norm) {
    return buildAppMapSearchSuggestionEnrichedRows(norm, 'diesel');
  });
}

/** Wider country table between the carousel and the search bar — user's country, all fuel grades. */
function buildDashboardNearYouTableRows() {
  const userCid =
    _dashboardGeoCountryId != null && Number.isFinite(+_dashboardGeoCountryId)
      ? +_dashboardGeoCountryId
      : null;
  if (userCid == null) return [];
  return buildDashboardCountryAllFuelEnrichedRows(userCid).slice(0, DASHBOARD_NEAR_YOU_TABLE_ROW_COUNT);
}

function dashboardNearYouPickRow(rowKey) {
  if (!rowKey) return;
  const userCid =
    _dashboardGeoCountryId != null && Number.isFinite(+_dashboardGeoCountryId)
      ? +_dashboardGeoCountryId
      : null;
  let hit = null;
  if (userCid != null) {
    hit = buildDashboardCountryAllFuelEnrichedRows(userCid).find(
      (x) => dashboardEnrichedRowKey(x) === rowKey,
    );
  }
  if (!hit) {
    hit = buildAppMapSearchSuggestionEnrichedRows('').find(
      (x) => dashboardEnrichedRowKey(x) === rowKey,
    );
  }
  if (!hit) {
    hit = buildAppMapSearchSuggestionEnrichedRows('', 'diesel').find(
      (x) => dashboardEnrichedRowKey(x) === rowKey,
    );
  }
  if (!hit) return;
  const country = String(hit.displayCountry != null ? hit.displayCountry : '');
  const region = String(hit.displayRegion != null ? hit.displayRegion : '');
  const labelText = String(hit.displayLabel || '').trim();
  const ariaLabel = country && region ? `${country}, ${region}` : labelText || '';
  try {
    dashboardMaybeHaptic();
    dashboardOpenDetailSheet({
      row: hit.row,
      st: hit.st,
      displayLabel: ariaLabel,
      priceKey: hit.priceKey,
    });
  } catch (_) {}
}

function dashboardReplaceNearYouList(listEl, nodes) {
  if (!listEl) return;
  const frag = document.createDocumentFragment();
  (nodes || []).forEach(function (node) {
    if (node) frag.appendChild(node);
  });
  listEl.replaceChildren(frag);
}

function dashboardFillNearYouCardSkeleton(listEl, count) {
  if (!listEl) return;
  const nodes = [];
  for (let i = 0; i < count; i++) {
    const sk = document.createElement('div');
    sk.className = 'app-dashboard-near-you-skeleton';
    sk.setAttribute('aria-hidden', 'true');
    nodes.push(sk);
  }
  dashboardReplaceNearYouList(listEl, nodes);
}

function dashboardBuildNearYouCardRow(e) {
  if (!e) return null;
  const country = String(e.displayCountry != null ? e.displayCountry : '');
  const region = String(e.displayRegion != null ? e.displayRegion : '');
  const fuel = dashboardEnrichedRowFuelLabel(e);
  const rowKey = dashboardEnrichedRowKey(e);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'app-dashboard-search-suggest-item';
  btn.setAttribute('data-dashboard-row-key', rowKey);
  dashboardWirePressFeedback(btn);
  const ariaParts = [country, region, fuel].filter(Boolean);
  btn.setAttribute('aria-label', `Open details for ${ariaParts.join(', ')}`);

  const left = document.createElement('div');
  left.className = 'app-dashboard-search-suggest-item-main';
  const flagEl = document.createElement('span');
  flagEl.setAttribute('aria-hidden', 'true');
  const iso2 = dashboardFlagIso2ForCountryId(e.row.countryId);
  if (iso2) flagEl.className = `app-dashboard-flag fi fi-${iso2}`;
  else {
    flagEl.className = 'app-dashboard-flag app-dashboard-flag--placeholder';
    flagEl.dataset.countryId = String(e.row.countryId != null ? e.row.countryId : '');
  }
  const textWrap = document.createElement('div');
  textWrap.className = 'app-dashboard-search-suggest-text';
  textWrap.appendChild(dashboardBuildRegionLabelEl(country, region, e.preset));
  left.appendChild(flagEl);
  left.appendChild(textWrap);

  const right = document.createElement('div');
  right.className = 'app-dashboard-search-suggest-value';
  const priceSpan = document.createElement('span');
  priceSpan.className = 'app-dashboard-near-you-price';
  priceSpan.textContent = e.st && e.st.spot != null ? String(e.st.spot) : '—';
  const pctWrap = document.createElement('span');
  pctWrap.className = 'app-dashboard-near-you-pct';
  pctWrap.innerHTML = dashboardPctCellHtml(dashboardPctForPeriod(e.st, 'm'));
  right.appendChild(priceSpan);
  right.appendChild(pctWrap);

  btn.appendChild(left);
  btn.appendChild(right);
  return btn;
}

function dashboardWirePressFeedback(el) {
  if (!el || !el.addEventListener) return;
  if (el.dataset && el.dataset.ppxPressWired === '1') return;
  try {
    if (el.dataset) el.dataset.ppxPressWired = '1';
  } catch (_) {}
  el.addEventListener('pointerdown', function () {
    try { el.classList.add('ppx-press'); } catch (_) {}
  });
  const clear = function () {
    try { el.classList.remove('ppx-press'); } catch (_) {}
  };
  el.addEventListener('pointerup', clear);
  el.addEventListener('pointercancel', clear);
  el.addEventListener('pointerleave', clear);
}

function dashboardMaybeHaptic() {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  } catch (_) {}
  try {
    if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(10);
  } catch (_) {}
}

function dashboardAppendNearYouCardRow(listEl, e) {
  const btn = dashboardBuildNearYouCardRow(e);
  if (listEl && btn) listEl.appendChild(btn);
}

function buildDashboardCheapestCarouselRows() {
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return [...base]
    .filter((e) => e.usdSort != null && Number.isFinite(e.usdSort))
    .sort((a, b) => a.usdSort - b.usdSort || tie(a, b))
    .slice(0, DASHBOARD_NEAR_YOU_ROW_COUNT);
}

function buildDashboardMostExpensiveCarouselRows() {
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return [...base]
    .filter((e) => e.usdSort != null && Number.isFinite(e.usdSort))
    .sort((a, b) => b.usdSort - a.usdSort || tie(a, b))
    .slice(0, DASHBOARD_NEAR_YOU_ROW_COUNT);
}

function buildDashboardBiggestGainersCarouselRows() {
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return [...base]
    .filter((e) => e.st && e.st.m != null && Number.isFinite(e.st.m) && e.st.m > 0.0001)
    .sort((a, b) => b.st.m - a.st.m || tie(a, b))
    .slice(0, DASHBOARD_NEAR_YOU_ROW_COUNT);
}

function buildDashboardBiggestDroppersCarouselRows() {
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return [...base]
    .filter((e) => e.st && e.st.m != null && Number.isFinite(e.st.m) && e.st.m < -0.0001)
    .sort((a, b) => a.st.m - b.st.m || tie(a, b))
    .slice(0, DASHBOARD_NEAR_YOU_ROW_COUNT);
}

function ensureDashboardCarouselDefaultScroll() {
  if (_dashboardCarouselDefaultScrollDone) return;
  const carousel = document.getElementById('app-dashboard-cards-carousel');
  const petrol = document.getElementById('app-dashboard-near-you');
  if (!carousel || !petrol || petrol.hidden) return;
  try {
    carousel.scrollLeft = 0;
  } catch (_) {}
  _dashboardCarouselDefaultScrollDone = true;
}

function syncDashboardCardsCarouselVisibility() {
  const carousel = document.getElementById('app-dashboard-cards-carousel');
  if (!carousel) return;
  const slides = carousel.querySelectorAll('.app-dashboard-cards-carousel-slide');
  let anyVisible = false;
  slides.forEach(function (slide) {
    if (!slide.hidden) anyVisible = true;
  });
  /* Keep carousel in layout (reserved min-height) — never `hidden`, which collapses and causes CLS. */
  carousel.hidden = false;
  carousel.classList.toggle('app-dashboard-cards-carousel--empty', !anyVisible);
  ensureDashboardCarouselDefaultScroll();
}

var _dashboardCarouselRenderQueued = false;

/** Defer highlight carousel updates until after the prices table has painted (LCP priority).
    Idle timeout 4000 ms keeps carousel work out of the TBT window on mobile. */
function scheduleDashboardCarouselRender() {
  if (_dashboardCarouselRenderQueued) return;
  _dashboardCarouselRenderQueued = true;
  const run = function () {
    _dashboardCarouselRenderQueued = false;
    try {
      renderDashboardNearYouCard();
    } catch (_) {}
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 4000 });
  } else {
    requestAnimationFrame(function () {
      requestAnimationFrame(run);
    });
  }
}

function renderDashboardNearYouSlide() {
  const card = document.getElementById('app-dashboard-near-you');
  const listEl = document.getElementById('app-dashboard-near-you-list');
  if (!card || !listEl) return;

  const countryIds = getDashboardNearYouCountryIds();
  if (!countryIds.length) {
    if (!_dashboardGeoResolved && _dashboardGeoFetchPromise) {
      card.hidden = false;
      card.classList.add('app-dashboard-near-you-card--loading');
      dashboardFillNearYouCardSkeleton(listEl, DASHBOARD_NEAR_YOU_ROW_COUNT);
      ensureDashboardCarouselDefaultScroll();
      return;
    }
    card.hidden = true;
    card.classList.remove('app-dashboard-near-you-card--loading');
    dashboardReplaceNearYouList(listEl, []);
    return;
  }

  if (!_dashboardDataCache) {
    card.hidden = false;
    card.classList.add('app-dashboard-near-you-card--loading');
    dashboardFillNearYouCardSkeleton(listEl, DASHBOARD_NEAR_YOU_ROW_COUNT);
    ensureDashboardCarouselDefaultScroll();
    return;
  }

  const rows = buildDashboardNearYouRows();
  card.classList.remove('app-dashboard-near-you-card--loading');
  if (!rows.length) {
    card.hidden = true;
    dashboardReplaceNearYouList(listEl, []);
    return;
  }

  card.hidden = false;
  listEl.removeAttribute('aria-busy');
  dashboardReplaceNearYouList(
    listEl,
    rows.map(function (e) {
      return dashboardBuildNearYouCardRow(e);
    }),
  );
  ensureDashboardCarouselDefaultScroll();
}

function renderDashboardDieselNearYouSlide() {
  const card = document.getElementById('app-dashboard-card-diesel-near-you');
  const listEl = document.getElementById('app-dashboard-card-diesel-near-you-list');
  if (!card || !listEl) return;

  const countryIds = getDashboardNearYouCountryIds();
  if (!countryIds.length) {
    if (!_dashboardGeoResolved && _dashboardGeoFetchPromise) {
      card.hidden = false;
      card.classList.add('app-dashboard-near-you-card--loading');
      dashboardFillNearYouCardSkeleton(listEl, DASHBOARD_NEAR_YOU_ROW_COUNT);
      return;
    }
    card.hidden = true;
    card.classList.remove('app-dashboard-near-you-card--loading');
    dashboardReplaceNearYouList(listEl, []);
    return;
  }

  if (!_dashboardDataCache) {
    card.hidden = false;
    card.classList.add('app-dashboard-near-you-card--loading');
    dashboardFillNearYouCardSkeleton(listEl, DASHBOARD_NEAR_YOU_ROW_COUNT);
    return;
  }

  const rows = buildDashboardNearYouDieselRows();
  card.classList.remove('app-dashboard-near-you-card--loading');
  if (!rows.length) {
    card.hidden = false;
    const empty = document.createElement('div');
    empty.className = 'app-dashboard-search-suggest-empty';
    empty.textContent = 'No diesel prices near you';
    empty.setAttribute('role', 'status');
    dashboardReplaceNearYouList(listEl, [empty]);
    return;
  }

  card.hidden = false;
  dashboardReplaceNearYouList(
    listEl,
    rows.map(function (e) {
      return dashboardBuildNearYouCardRow(e);
    }),
  );
}

function renderDashboardCheapestSlide() {
  const card = document.getElementById('app-dashboard-card-cheapest');
  const listEl = document.getElementById('app-dashboard-card-cheapest-list');
  if (!card || !listEl) return;

  if (!_dashboardDataCache) {
    card.hidden = false;
    card.classList.add('app-dashboard-near-you-card--loading');
    dashboardFillNearYouCardSkeleton(listEl, DASHBOARD_NEAR_YOU_ROW_COUNT);
    return;
  }

  const rows = buildDashboardCheapestCarouselRows();
  card.classList.remove('app-dashboard-near-you-card--loading');
  if (!rows.length) {
    card.hidden = true;
    dashboardReplaceNearYouList(listEl, []);
    return;
  }

  card.hidden = false;
  listEl.removeAttribute('aria-busy');
  dashboardReplaceNearYouList(
    listEl,
    rows.map(function (e) {
      return dashboardBuildNearYouCardRow(e);
    }),
  );
}

function renderDashboardMostExpensiveSlide() {
  const card = document.getElementById('app-dashboard-card-most-expensive');
  const listEl = document.getElementById('app-dashboard-card-most-expensive-list');
  if (!card || !listEl) return;

  if (!_dashboardDataCache) {
    card.hidden = false;
    card.classList.add('app-dashboard-near-you-card--loading');
    dashboardFillNearYouCardSkeleton(listEl, DASHBOARD_NEAR_YOU_ROW_COUNT);
    return;
  }

  const rows = buildDashboardMostExpensiveCarouselRows();
  card.classList.remove('app-dashboard-near-you-card--loading');
  if (!rows.length) {
    card.hidden = true;
    dashboardReplaceNearYouList(listEl, []);
    return;
  }

  card.hidden = false;
  listEl.removeAttribute('aria-busy');
  dashboardReplaceNearYouList(
    listEl,
    rows.map(function (e) {
      return dashboardBuildNearYouCardRow(e);
    }),
  );
}

function renderDashboardGainersSlide() {
  const card = document.getElementById('app-dashboard-card-gainers');
  const listEl = document.getElementById('app-dashboard-card-gainers-list');
  if (!card || !listEl) return;

  if (!_dashboardDataCache) {
    card.hidden = false;
    card.classList.add('app-dashboard-near-you-card--loading');
    dashboardFillNearYouCardSkeleton(listEl, DASHBOARD_NEAR_YOU_ROW_COUNT);
    return;
  }

  const rows = buildDashboardBiggestGainersCarouselRows();
  card.classList.remove('app-dashboard-near-you-card--loading');
  if (!rows.length) {
    card.hidden = true;
    dashboardReplaceNearYouList(listEl, []);
    return;
  }

  card.hidden = false;
  dashboardReplaceNearYouList(
    listEl,
    rows.map(function (e) {
      return dashboardBuildNearYouCardRow(e);
    }),
  );
}

function renderDashboardDroppersSlide() {
  const card = document.getElementById('app-dashboard-card-droppers');
  const listEl = document.getElementById('app-dashboard-card-droppers-list');
  if (!card || !listEl) return;

  if (!_dashboardDataCache) {
    card.hidden = false;
    card.classList.add('app-dashboard-near-you-card--loading');
    dashboardFillNearYouCardSkeleton(listEl, DASHBOARD_NEAR_YOU_ROW_COUNT);
    return;
  }

  const rows = buildDashboardBiggestDroppersCarouselRows();
  card.classList.remove('app-dashboard-near-you-card--loading');
  if (!rows.length) {
    card.hidden = true;
    dashboardReplaceNearYouList(listEl, []);
    return;
  }

  card.hidden = false;
  dashboardReplaceNearYouList(
    listEl,
    rows.map(function (e) {
      return dashboardBuildNearYouCardRow(e);
    }),
  );
}

/* Each slide synchronously walks the full enriched-rows list and stamps DOM.
   With memoization in place the per-slide cost dropped, but on Moto G the
   five slides + visibility sync still combine into one ~30–60 ms task. Yield
   between them so each slide is its own short task and we don't spike TBT
   when the carousel renders inside the load-tracking window. */
async function renderDashboardNearYouCard() {
  try { renderDashboardNearYouSlide(); } catch (_) {}
  await ppxYieldToMain();
  try { renderDashboardNearYouTable(); } catch (_) {}
  await ppxYieldToMain();
  try { renderDashboardDieselNearYouSlide(); } catch (_) {}
  await ppxYieldToMain();
  try { renderDashboardCheapestSlide(); } catch (_) {}
  await ppxYieldToMain();
  try { renderDashboardMostExpensiveSlide(); } catch (_) {}
  await ppxYieldToMain();
  try { renderDashboardGainersSlide(); } catch (_) {}
  await ppxYieldToMain();
  try { renderDashboardDroppersSlide(); } catch (_) {}
  try { syncDashboardCardsCarouselVisibility(); } catch (_) {}
}

/**
 * Wider compact "Near You" table between the highlight carousel and the
 * search markets bar. Tap a row → opens the existing detail sheet (same
 * `dashboardNearYouPickRow` path as the carousel cards).
 */
function dashboardBuildNearYouTableRow(e, displayIdx) {
  if (!e) return null;
  const country = String(e.displayCountry != null ? e.displayCountry : '');
  const region = String(e.displayRegion != null ? e.displayRegion : '');
  const fuel = dashboardEnrichedRowFuelLabel(e);
  const ariaParts = [country, region, fuel].filter(Boolean);
  const ariaLabel = ariaParts.join(', ');
  const rowKey = dashboardEnrichedRowKey(e);

  const tr = document.createElement('tr');
  tr.className = 'app-dashboard-row app-dashboard-near-table-row';
  tr.setAttribute('role', 'button');
  tr.tabIndex = 0;
  tr.setAttribute('data-dashboard-row-key', rowKey);
  if (ariaLabel) tr.setAttribute('aria-label', `Open details for ${ariaLabel}`);

  const tdRank = document.createElement('td');
  tdRank.className = 'app-dashboard-td app-dashboard-td--rank';
  tdRank.textContent = String((displayIdx | 0) + 1);

  const tdName = document.createElement('td');
  tdName.className = 'app-dashboard-td app-dashboard-td--name';
  const wrap = document.createElement('div');
  wrap.className = 'app-dashboard-region-cell';
  const flagEl = document.createElement('span');
  flagEl.setAttribute('aria-hidden', 'true');
  const iso2 = dashboardFlagIso2ForCountryId(e.row.countryId);
  if (iso2) flagEl.className = `app-dashboard-flag fi fi-${iso2}`;
  else {
    flagEl.className = 'app-dashboard-flag app-dashboard-flag--placeholder';
    flagEl.dataset.countryId = String(e.row.countryId != null ? e.row.countryId : '');
  }
  wrap.appendChild(flagEl);
  const textWrap = document.createElement('div');
  textWrap.className = 'app-dashboard-search-suggest-text app-dashboard-near-table-text';
  textWrap.appendChild(dashboardBuildRegionLabelEl(country, region, e.preset));
  wrap.appendChild(textWrap);
  tdName.appendChild(wrap);

  const tdPrice = document.createElement('td');
  tdPrice.className = 'app-dashboard-td app-dashboard-td--price';
  tdPrice.textContent = e.st && e.st.spot != null ? String(e.st.spot) : '—';

  const tdChg = document.createElement('td');
  tdChg.className = 'app-dashboard-td app-dashboard-td--chg';
  tdChg.innerHTML = dashboardPctCellHtml(dashboardPctForPeriod(e.st, 'm'));

  tr.appendChild(tdRank);
  tr.appendChild(tdName);
  tr.appendChild(tdPrice);
  tr.appendChild(tdChg);
  return tr;
}

function dashboardFillNearYouTableSkeleton(tbody, count) {
  if (!tbody) return;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const tr = document.createElement('tr');
    tr.className = 'app-dashboard-row app-dashboard-row--skeleton';
    tr.setAttribute('aria-hidden', 'true');
    tr.innerHTML =
      '<td class="app-dashboard-td app-dashboard-td--rank"><span class="ppx-skel-bar" style="width:14px"></span></td>' +
      '<td class="app-dashboard-td app-dashboard-td--name"><div class="app-dashboard-region-cell"><span class="app-dashboard-flag app-dashboard-flag--skeleton" aria-hidden="true"></span><span class="ppx-skel-bar" style="width:55%"></span></div></td>' +
      '<td class="app-dashboard-td app-dashboard-td--price"><span class="ppx-skel-bar"></span></td>' +
      '<td class="app-dashboard-td app-dashboard-td--chg"><span class="ppx-skel-bar"></span></td>';
    frag.appendChild(tr);
  }
  tbody.replaceChildren(frag);
}

function renderDashboardNearYouTable() {
  const section = document.getElementById('app-dashboard-near-table-section');
  const tbody = document.getElementById('app-dashboard-near-table-body');
  const titleEl = section && section.querySelector('.app-dashboard-near-table-title');
  const tableEl = section && section.querySelector('.app-dashboard-near-table');
  if (!section || !tbody) return;

  const userCid =
    _dashboardGeoCountryId != null && Number.isFinite(+_dashboardGeoCountryId)
      ? +_dashboardGeoCountryId
      : null;
  if (!userCid) {
    if (!_dashboardGeoResolved && _dashboardGeoFetchPromise) {
      section.hidden = false;
      section.setAttribute('aria-hidden', 'false');
      if (titleEl) titleEl.textContent = '…';
      dashboardFillNearYouTableSkeleton(tbody, DASHBOARD_NEAR_YOU_TABLE_ROW_COUNT);
      return;
    }
    section.hidden = true;
    section.setAttribute('aria-hidden', 'true');
    return;
  }

  const countryName = dashboardCountryName(userCid);
  if (titleEl) titleEl.textContent = countryName;
  section.setAttribute('aria-label', countryName);
  if (tableEl) tableEl.setAttribute('aria-label', countryName);

  if (!_dashboardDataCache) {
    section.hidden = false;
    section.setAttribute('aria-hidden', 'false');
    dashboardFillNearYouTableSkeleton(tbody, DASHBOARD_NEAR_YOU_TABLE_ROW_COUNT);
    return;
  }

  const rows = buildDashboardNearYouTableRows();
  if (!rows.length) {
    section.hidden = true;
    section.setAttribute('aria-hidden', 'true');
    return;
  }

  section.hidden = false;
  section.setAttribute('aria-hidden', 'false');
  const frag = document.createDocumentFragment();
  rows.forEach(function (e, i) {
    const tr = dashboardBuildNearYouTableRow(e, i);
    if (tr) frag.appendChild(tr);
  });
  tbody.replaceChildren(frag);
}

function wireDashboardCardsCarouselDragScroll(carousel) {
  if (!carousel || carousel.dataset.ppDragScroll === '1') return;
  carousel.dataset.ppDragScroll = '1';

  let dragging = false;
  let moved = false;
  let startX = 0;
  let scrollStart = 0;
  let activePointer = null;

  carousel.addEventListener('pointerdown', function (ev) {
    if (ev.button !== 0) return;
    if (ev.target.closest('.app-dashboard-search-suggest-item')) return;
    dragging = true;
    moved = false;
    activePointer = ev.pointerId;
    startX = ev.clientX;
    scrollStart = carousel.scrollLeft;
    carousel.classList.add('app-dashboard-cards-carousel--dragging');
    try { carousel.setPointerCapture(ev.pointerId); } catch (_) {}
  });

  carousel.addEventListener('pointermove', function (ev) {
    if (!dragging || ev.pointerId !== activePointer) return;
    const dx = ev.clientX - startX;
    if (Math.abs(dx) > 5) moved = true;
    carousel.scrollLeft = scrollStart - dx;
  });

  function finishDrag(ev) {
    if (!dragging || (activePointer != null && ev.pointerId !== activePointer)) return;
    dragging = false;
    activePointer = null;
    carousel.classList.remove('app-dashboard-cards-carousel--dragging');
    try { carousel.releasePointerCapture(ev.pointerId); } catch (_) {}
    if (moved) carousel.dataset.ppDragMoved = '1';
  }

  carousel.addEventListener('pointerup', finishDrag);
  carousel.addEventListener('pointercancel', finishDrag);

  carousel.addEventListener('click', function (ev) {
    if (carousel.dataset.ppDragMoved === '1') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      carousel.removeAttribute('data-pp-drag-moved');
    }
  }, true);
}

function wireAppDashboardNearYouCard() {
  if (_dashboardNearYouBound) return;
  const carousel = document.getElementById('app-dashboard-cards-carousel');
  if (!carousel) return;
  _dashboardNearYouBound = true;

  try {
    carousel.scrollLeft = 0;
  } catch (_) {}

  wireDashboardCardsCarouselDragScroll(carousel);

  carousel.addEventListener('click', function (ev) {
    const btn = ev.target && ev.target.closest && ev.target.closest('.app-dashboard-search-suggest-item');
    if (!btn) return;
    const key = btn.getAttribute('data-dashboard-row-key');
    if (key) dashboardNearYouPickRow(key);
  });

  /* Tap a Near You table row → open detail sheet (same path as carousel). */
  const nearTable = document.getElementById('app-dashboard-near-table-section');
  if (nearTable) {
    nearTable.addEventListener('click', function (ev) {
      const tr = ev.target && ev.target.closest && ev.target.closest('.app-dashboard-near-table-row');
      if (!tr) return;
      const key = tr.getAttribute('data-dashboard-row-key');
      if (key) dashboardNearYouPickRow(key);
    });
    nearTable.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const tr = ev.target && ev.target.closest && ev.target.closest('.app-dashboard-near-table-row');
      if (!tr) return;
      ev.preventDefault();
      const key = tr.getAttribute('data-dashboard-row-key');
      if (key) dashboardNearYouPickRow(key);
    });
  }
}

function renderDashboardSearchSuggestions() {
  const panel = document.getElementById('app-dashboard-search-suggestions');
  if (!panel || !_dashboardDataCache) return;
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const n = DASHBOARD_SEARCH_SUGGESTIONS_PER_SECTION;
  const tie = (a, b) => a.originalIndex - b.originalIndex;

  const cheapest = [...base]
    .filter((e) => e.usdSort != null && Number.isFinite(e.usdSort))
    .sort((a, b) => a.usdSort - b.usdSort || tie(a, b))
    .slice(0, n);

  const priciest = [...base]
    .filter((e) => e.usdSort != null && Number.isFinite(e.usdSort))
    .sort((a, b) => b.usdSort - a.usdSort || tie(a, b))
    .slice(0, n);

  const topMonthUp = [...base]
    .filter((e) => e.st && e.st.m != null && Number.isFinite(e.st.m) && e.st.m > 0.0001)
    .sort((a, b) => b.st.m - a.st.m || tie(a, b))
    .slice(0, n);

  const topMonthDown = [...base]
    .filter((e) => e.st && e.st.m != null && Number.isFinite(e.st.m) && e.st.m < -0.0001)
    .sort((a, b) => a.st.m - b.st.m || tie(a, b))
    .slice(0, n);

  function fillSection(sectionEl, rows, valueKind) {
    if (!sectionEl) return;
    const listEl = sectionEl.querySelector('.app-dashboard-search-suggest-list');
    if (!listEl) return;
    listEl.innerHTML = '';
    if (!rows.length) {
      const empty = document.createElement('div');
      empty.className = 'app-dashboard-search-suggest-empty';
      empty.textContent = 'No comparable price data';
      listEl.appendChild(empty);
      return;
    }
    rows.forEach(function (e) {
      const country = String(e.displayCountry != null ? e.displayCountry : '');
      const region = String(e.displayRegion != null ? e.displayRegion : '');
      const sub = dashboardEnrichedRowFuelLabel(e);
      const rowKey = dashboardEnrichedRowKey(e);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'app-dashboard-search-suggest-item';
      btn.setAttribute('data-dashboard-row-key', rowKey);
      btn.setAttribute('aria-label', `Open details for ${[country, region, sub].filter(Boolean).join(', ')}`);

      const left = document.createElement('div');
      left.className = 'app-dashboard-search-suggest-item-main';
      const flagEl = document.createElement('span');
      flagEl.setAttribute('aria-hidden', 'true');
      const iso2 = dashboardFlagIso2ForCountryId(e.row.countryId);
      if (iso2) flagEl.className = `app-dashboard-flag fi fi-${iso2}`;
      else {
        flagEl.className = 'app-dashboard-flag app-dashboard-flag--placeholder';
        flagEl.dataset.countryId = String(e.row.countryId != null ? e.row.countryId : '');
      }
      const textWrap = document.createElement('div');
      textWrap.className = 'app-dashboard-search-suggest-text';
      textWrap.appendChild(dashboardBuildRegionLabelEl(country, region, e.preset));
      left.appendChild(flagEl);
      left.appendChild(textWrap);

      const right = document.createElement('div');
      right.className = 'app-dashboard-search-suggest-value';
      if (valueKind === 'pct') {
        right.innerHTML = dashboardPctCellHtml(dashboardPctForPeriod(e.st, 'm'));
      } else {
        right.textContent = e.st && e.st.spot != null ? String(e.st.spot) : '—';
      }

      btn.appendChild(left);
      btn.appendChild(right);
      listEl.appendChild(btn);
    });
  }

  fillSection(panel.querySelector('[data-suggest-section="cheapest"]'), cheapest, 'spot');
  fillSection(panel.querySelector('[data-suggest-section="priciest"]'), priciest, 'spot');
  fillSection(panel.querySelector('[data-suggest-section="month_up"]'), topMonthUp, 'pct');
  fillSection(panel.querySelector('[data-suggest-section="month_down"]'), topMonthDown, 'pct');
}

function dashboardScrollToRowKey(rowKey) {
  if (!rowKey) return;
  const tbody = document.getElementById('app-dashboard-tbody');
  if (!tbody) return;
  let tr = null;
  tbody.querySelectorAll('tr[data-dashboard-row-key]').forEach(function (r) {
    if (!tr && r.getAttribute('data-dashboard-row-key') === rowKey) tr = r;
  });
  if (!tr) return;
  try {
    tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (_) {
    try {
      tr.scrollIntoView(true);
    } catch (_) {}
  }
  tr.classList.add('app-dashboard-row--flash');
  setTimeout(function () {
    try {
      tr.classList.remove('app-dashboard-row--flash');
    } catch (_) {}
  }, 1600);
}

function wireAppDashboardRegionSearch() {
  const input = document.getElementById('app-dashboard-region-search');
  if (!input || _dashboardRegionSearchBound) return;
  _dashboardRegionSearchBound = true;
  wireDashboardRegionSearchSheetUiOnce();
  const field = input.closest('.search-field');

  function scheduleRender() {
    if (_dashboardRegionSearchDebounce) clearTimeout(_dashboardRegionSearchDebounce);
    _dashboardRegionSearchDebounce = setTimeout(function () {
      _dashboardRegionSearchDebounce = null;
      if (_dashboardDataCache) renderAppDashboardTbody();
    }, 200);
  }

  function onSuggestPick(btn) {
    const key = btn.getAttribute('data-dashboard-row-key');
    if (!key) return;
    hideDashboardSearchSuggestions();
    dashboardMaybeHaptic();
    dashboardNearYouPickRow(key);
    try {
      if (input) input.blur();
    } catch (_) {}
  }

  input.addEventListener('input', function () {
    maybeToggleDashboardSearchSuggestionsFromInput();
    scheduleRender();
  });
  input.addEventListener('change', function () {
    if (_dashboardDataCache) renderAppDashboardTbody();
  });
  input.addEventListener('blur', function () {
    if (_dashboardRegionSearchDebounce) {
      clearTimeout(_dashboardRegionSearchDebounce);
      _dashboardRegionSearchDebounce = null;
      if (_dashboardDataCache) renderAppDashboardTbody();
    }
  });

  if (field) {
    field.addEventListener('focusin', function (ev) {
      if (ev.target !== input) return;
      if (_dashboardDataCache) showDashboardSearchSuggestions();
    });
    field.addEventListener('focusout', function () {
      clearTimeout(_dashboardSearchSuggestHideTimer);
      _dashboardSearchSuggestHideTimer = setTimeout(function () {
        _dashboardSearchSuggestHideTimer = null;
        const sheet = document.getElementById('app-dashboard-region-search-sheet');
        const ae = document.activeElement;
        if (sheet && !sheet.hidden && ae && sheet.contains(ae)) return;
        if (field && ae && field.contains(ae)) return;
        hideDashboardSearchSuggestions();
      }, 120);
    });
    const panel = document.getElementById('app-dashboard-search-suggestions');
    if (panel && !panel.dataset.ppxSuggestUi) {
      panel.dataset.ppxSuggestUi = '1';
      panel.addEventListener('mousedown', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.app-dashboard-search-suggest-item')) {
          ev.preventDefault();
        }
      });
      panel.addEventListener('click', function (ev) {
        const btn = ev.target && ev.target.closest && ev.target.closest('.app-dashboard-search-suggest-item');
        if (!btn) return;
        onSuggestPick(btn);
      });
    }
    const filt = document.getElementById('app-dashboard-search-filtered-list');
    if (filt && !filt.dataset.ppxSuggestUi) {
      filt.dataset.ppxSuggestUi = '1';
      filt.addEventListener('mousedown', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.app-dashboard-search-suggest-item')) {
          ev.preventDefault();
        }
      });
      filt.addEventListener('click', function (ev) {
        const btn = ev.target && ev.target.closest && ev.target.closest('.app-dashboard-search-suggest-item');
        if (!btn) return;
        onSuggestPick(btn);
      });
    }
  }

  function openDashboardRegionSearchSheet(ev) {
    if (ev) {
      ev.preventDefault();
    }
    if (!_dashboardDataCache) return;
    showDashboardSearchSuggestions();
    window.setTimeout(function () {
      try {
        input.focus();
      } catch (_) {}
    }, 0);
  }

  const searchOpenBtn = document.getElementById('app-dashboard-region-search-trigger');
  if (searchOpenBtn && !searchOpenBtn.dataset.ppxDashSearchOpenBound) {
    searchOpenBtn.dataset.ppxDashSearchOpenBound = '1';
    searchOpenBtn.addEventListener('click', openDashboardRegionSearchSheet);
  }
}

/** Reset dashboard toolbar, search, and table to first-load defaults (in-app, no navigation). */
function dashboardResetToDefaults() {
  closeAllDashboardBottomSheets();
  if (_dashboardRegionSearchDebounce) {
    clearTimeout(_dashboardRegionSearchDebounce);
    _dashboardRegionSearchDebounce = null;
  }
  const input = document.getElementById('app-dashboard-region-search');
  if (input) {
    input.value = '';
    try {
      input.blur();
    } catch (_) {}
  }

  try {
    localStorage.removeItem('app_dashboard_countries');
    localStorage.removeItem('app_dashboard_country');
    localStorage.removeItem('app_dashboard_fuels');
    localStorage.removeItem('app_dashboard_fuel');
    localStorage.removeItem('app_dashboard_period');
    localStorage.removeItem('app_dashboard_sort');
  } catch (_) {}

  applyDashboardCountryFilterIds([], { persist: false });
  void restartDashboardGeoCountryFilter();

  const periodWrap = getDashboardPeriodRootEl();
  const periodTrigger = document.getElementById('app-dashboard-period-trigger');
  if (periodWrap && periodTrigger) {
    periodWrap.setAttribute('data-period', DASHBOARD_DEFAULT_PERIOD_KEY);
    try {
      periodWrap.removeAttribute('data-value');
    } catch (_) {}
    periodTrigger.textContent = dashboardPeriodLabel(DASHBOARD_DEFAULT_PERIOD_KEY);
    persistDashboardPeriod(DASHBOARD_DEFAULT_PERIOD_KEY);
    syncDashboardPeriodSheetSelection(DASHBOARD_DEFAULT_PERIOD_KEY);
  }

  const fuelWrap = getDashboardFuelSelectEl();
  const fuelMenu = document.getElementById('app-dashboard-fuel-menu');
  const fuelPresets = [...DASHBOARD_DEFAULT_FUEL_PRESETS];
  if (fuelMenu) dashboardDecorateFuelFilterOptions(fuelMenu);
  if (fuelWrap) {
    fuelWrap.setAttribute('data-fuels', fuelPresets.join(','));
    dashboardSyncFuelTabsUi(fuelPresets);
    persistDashboardFuelPresets(fuelPresets);
  }
  if (fuelMenu) {
    const set = new Set(fuelPresets);
    fuelMenu.querySelectorAll('.app-dashboard-fuel-option').forEach(function (btn) {
      const raw = btn.getAttribute('data-fuel');
      const v = raw != null ? String(raw).trim() : '';
      btn.setAttribute('aria-selected', v && set.has(v) ? 'true' : 'false');
    });
  }

  applyDashboardSort('price_low');

  const scroll = document.querySelector('.app-dashboard-scroll');
  if (scroll) {
    try {
      scroll.scrollTop = 0;
    } catch (_) {}
  }
}

function wireAppDashboardLogoReset() {
  const dash = document.getElementById('app-dashboard');
  const brand = dash && dash.querySelector('.app-dashboard-top .app-dashboard-brand');
  if (!brand || _dashboardLogoResetBound) return;
  _dashboardLogoResetBound = true;
  brand.addEventListener('click', function (e) {
    e.preventDefault();
    dashboardResetToDefaults();
  });
}

let _dashboardScrollTopBound = false;
function wireAppDashboardScrollTopBtn() {
  if (_dashboardScrollTopBound) return;
  const btn = document.getElementById('app-dashboard-scroll-top');
  const dash = document.getElementById('app-dashboard');
  const doc = document.scrollingElement || document.documentElement;
  if (!btn || (!dash && !doc)) return;
  _dashboardScrollTopBound = true;

  function isScrollable(el) {
    try {
      if (!el) return false;
      return el.scrollHeight > el.clientHeight + 2;
    } catch (_) {
      return false;
    }
  }
  function resolveScroller() {
    if (isScrollable(dash)) return dash;
    if (isScrollable(doc)) return doc;
    return dash || doc;
  }

  function sync() {
    const scroller = resolveScroller();
    const y = (scroller && scroller.scrollTop) || 0;
    const show = y > 120;
    btn.classList.toggle('is-visible', show);
    btn.hidden = !show;
  }

  if (dash) dash.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync, { passive: true });
  sync();

  btn.addEventListener('click', function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    const scroller = resolveScroller();
    try {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (_) {
      scroller.scrollTop = 0;
    }
  });
}

/** Mobile: deliberate pull-down at scroll top reloads dashboard data (not a full navigation). */
function wireAppDashboardPullToRefresh() {
  const scroller = document.getElementById('app-dashboard') || document.querySelector('.app-dashboard.app-dashboard--page');
  if (!scroller || _dashboardPullToRefreshBound) return;
  _dashboardPullToRefreshBound = true;

  const THRESHOLD_PX = 100;
  const MIN_GESTURE_MS = 320;
  let gestureStartMs = 0;
  let maxPullDy = 0;

  function isInteractiveTarget(t) {
    try {
      if (!t || typeof t.closest !== 'function') return false;
      return !!t.closest(
        '.app-dashboard-row, .app-dashboard-toolbar, .app-dashboard-fuel-tabs-actions, .app-dashboard-cards-carousel, .app-dashboard-near-you-card, .app-dashboard-table, button, a, input, textarea, select, label, [role="button"], .app-dashboard-region-search-sheet-field',
      );
    } catch (_) {
      return false;
    }
  }

  function canTrigger(ev) {
    try {
      if (isInteractiveTarget(ev && ev.target)) return false;
    } catch (_) {}
    return true;
  }

  scroller.addEventListener(
    'touchstart',
    function (ev) {
      _dashboardPullToRefreshPulled = false;
      _dashboardPullToRefreshActive = false;
      maxPullDy = 0;
      gestureStartMs = 0;
      if (!canTrigger(ev)) return;
      if (scroller.scrollTop > 2) return;
      const y = ev.touches && ev.touches[0] ? ev.touches[0].clientY : 0;
      _dashboardPullToRefreshStartY = y;
      _dashboardPullToRefreshActive = true;
      gestureStartMs = Date.now();
    },
    { passive: true },
  );

  scroller.addEventListener(
    'touchmove',
    function (ev) {
      if (!_dashboardPullToRefreshActive || !canTrigger(ev)) return;
      if (scroller.scrollTop > 2) {
        _dashboardPullToRefreshActive = false;
        _dashboardPullToRefreshPulled = false;
        return;
      }
      const y = ev.touches && ev.touches[0] ? ev.touches[0].clientY : 0;
      const dy = y - _dashboardPullToRefreshStartY;
      if (dy > 0) maxPullDy = Math.max(maxPullDy, dy);
      if (dy > THRESHOLD_PX) _dashboardPullToRefreshPulled = true;
    },
    { passive: true },
  );

  scroller.addEventListener(
    'touchend',
    function () {
      if (!_dashboardPullToRefreshActive) return;
      _dashboardPullToRefreshActive = false;
      const elapsed = Date.now() - gestureStartMs;
      if (
        _dashboardPullToRefreshPulled &&
        maxPullDy >= THRESHOLD_PX &&
        elapsed >= MIN_GESTURE_MS &&
        scroller.scrollTop <= 2
      ) {
        _dashboardPullToRefreshPulled = false;
        try {
          invalidateDashboardWarmFetch();
          void loadAndRenderAppDashboard();
        } catch (_) {}
      }
      _dashboardPullToRefreshPulled = false;
      maxPullDy = 0;
      gestureStartMs = 0;
    },
    { passive: true },
  );

  scroller.addEventListener(
    'touchcancel',
    function () {
      _dashboardPullToRefreshActive = false;
      _dashboardPullToRefreshPulled = false;
      maxPullDy = 0;
      gestureStartMs = 0;
    },
    { passive: true },
  );
}

async function renderAppDashboardTbody() {
  const tbody = document.getElementById('app-dashboard-tbody');
  const statusEl = document.getElementById('app-dashboard-status');
  if (!tbody || !_dashboardDataCache) return;
  const renderGen = ++_dashboardTbodyRenderGen;
  const { norm: regionSearchNorm, text: regionSearchText } = readDashboardRegionSearchFromDom();
  const countryFilterIds = getDashboardCountryFilterIds();
  const fuelPresetsRaw = getDashboardFuelPresets() || [...DASHBOARD_DEFAULT_FUEL_PRESETS];
  const fuelPresets = fuelPresetsRaw.includes('all') ? ['all'] : fuelPresetsRaw;
  const fuelLabel =
    fuelPresets.length === 1
      ? (DASHBOARD_FUEL_STATUS_LABELS[fuelPresets[0]] || DASHBOARD_FUEL_DISPLAY_LABELS[fuelPresets[0]] || '')
      : `${fuelPresets.length} types`;
  const sortMode = getDashboardSortMode();
  const countryStatus =
    countryFilterIds == null || !countryFilterIds.length
      ? 'all countries'
      : countryFilterIds.length === 1
        ? `${dashboardCountryName(countryFilterIds[0])} only`
        : `${countryFilterIds.length} countries`;
  const effectiveSortMode =
    countryFilterIds != null && countryFilterIds.length === 1 ? 'price_low' : sortMode;
  const sortLabel = DASHBOARD_SORT_STATUS_LABELS[effectiveSortMode] || '';

  const period = getDashboardPeriodKey();
  let enriched = buildDashboardEnrichedVisibleRows(regionSearchNorm);
  enriched.sort((a, b) => compareDashboardSortRows(a, b, effectiveSortMode));

  function appendDashboardTbodyRow(frag, item, displayIdx) {
    const { row, st, displayCountry, displayRegion, displayLabel } = item;
    const tr = document.createElement('tr');
    tr.className = 'app-dashboard-row';
    tr.dataset.dashboardRowKey = dashboardEnrichedRowKey(item);
    tr.tabIndex = 0;
    tr.setAttribute('role', 'button');
    const country = String(displayCountry != null ? displayCountry : '');
    const region = String(displayRegion != null ? displayRegion : '');
    const fuelAria = dashboardFuelCheckmarkAlt(item.preset);
    const ariaLabel = [country, region, fuelAria].filter(Boolean).join(', ') ||
      String(displayLabel != null ? displayLabel : row.label || '');
    if (ariaLabel) tr.setAttribute('aria-label', `Open details for ${ariaLabel}`);
    const detailItem = { row, st, displayLabel: ariaLabel, priceKey: item.priceKey };
    const activate = function () {
      try {
        dashboardMaybeHaptic();
        dashboardOpenDetailSheet(detailItem);
      } catch (_) {}
    };
    tr.addEventListener('click', activate);
    tr.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        activate();
      }
    });
    dashboardWirePressFeedback(tr);
    const tdRank = document.createElement('td');
    tdRank.className = 'app-dashboard-td app-dashboard-td--rank';
    tdRank.textContent = String(displayIdx + 1);
    const tdName = document.createElement('td');
    tdName.className = 'app-dashboard-td app-dashboard-td--name';
    const regionWrap = document.createElement('div');
    regionWrap.className = 'app-dashboard-region-cell';
    const flagEl = document.createElement('span');
    flagEl.setAttribute('aria-hidden', 'true');
    const iso2 = dashboardFlagIso2ForCountryId(row.countryId);
    if (iso2) {
      flagEl.className = `app-dashboard-flag fi fi-${iso2}`;
    } else {
      flagEl.className = 'app-dashboard-flag app-dashboard-flag--placeholder';
      flagEl.dataset.countryId = String(row.countryId != null ? row.countryId : '');
    }
    regionWrap.appendChild(flagEl);
    regionWrap.appendChild(dashboardBuildRegionLabelEl(country, region, item.preset));
    tdName.appendChild(regionWrap);
    const tdPrice = document.createElement('td');
    tdPrice.className = 'app-dashboard-td app-dashboard-td--price';
    tdPrice.textContent = st.spot;
    const tdChg = document.createElement('td');
    tdChg.className = 'app-dashboard-td app-dashboard-td--chg';
    tdChg.innerHTML = dashboardPctCellHtml(dashboardPctForPeriod(st, period));
    tr.appendChild(tdRank);
    tr.appendChild(tdName);
    tr.appendChild(tdPrice);
    tr.appendChild(tdChg);
    frag.appendChild(tr);
    return tr;
  }

  const lcpEnd = Math.min(enriched.length, dashboardLcpFirstRows());
  const fragLcp = document.createDocumentFragment();
  for (let displayIdx = 0; displayIdx < lcpEnd; displayIdx++) {
    if (renderGen !== _dashboardTbodyRenderGen) return;
    appendDashboardTbodyRow(fragLcp, enriched[displayIdx], displayIdx);
  }
  if (renderGen !== _dashboardTbodyRenderGen) return;
  tbody.replaceChildren(fragLcp);

  // Update the status label immediately after the first visible rows are swapped.
  // Tail rendering can get aborted when a newer render starts; without this,
  // the rows may update but the status text can remain stale.
  if (statusEl) {
    const shown = enriched.length;
    const searchFrag = regionSearchText ? ` · matching "${regionSearchText}"` : '';
    const unitMode =
      typeof appHighlightUsdOn === 'function' && appHighlightUsdOn() ? 'USD' : 'local';
    statusEl.textContent = `${shown} markets · ${countryStatus} · ${fuelLabel}${searchFrag} · ${sortLabel} · ${unitMode}`;
  }

  if (enriched.length > lcpEnd) {
    /* Yield BEFORE starting the tail so the LCP paint commits and the browser
       can flush input/render. Without this, the first 24-row tail chunk
       executes in the same task as the LCP paint and inflates TBT. */
    await ppxYieldToMain();
    if (renderGen !== _dashboardTbodyRenderGen) return;

    const fragTail = document.createDocumentFragment();
    let tailSinceYield = 0;
    for (let displayIdx = lcpEnd; displayIdx < enriched.length; displayIdx++) {
      if (renderGen !== _dashboardTbodyRenderGen) return;
      appendDashboardTbodyRow(fragTail, enriched[displayIdx], displayIdx);
      tailSinceYield += 1;
      if (
        tailSinceYield >= DASHBOARD_TBODY_ROW_CHUNK &&
        displayIdx < enriched.length - 1
      ) {
        while (fragTail.firstChild) tbody.appendChild(fragTail.firstChild);
        tailSinceYield = 0;
        await ppxYieldToMain();
      }
    }
    if (renderGen !== _dashboardTbodyRenderGen) return;
    while (fragTail.firstChild) tbody.appendChild(fragTail.firstChild);
  }
  syncDashboardPriceColumnHeader(countryFilterIds, enriched);
  if (_dashboardSearchSuggestionsOpen) {
    try {
      syncDashboardRegionSearchSheetBody();
    } catch (_) {}
  }
}

function dashboardFindValueAtOrBefore(sortedAsc, priceKey, targetMs) {
  for (let i = sortedAsc.length - 1; i >= 0; i--) {
    const t = parseRowDateMs(sortedAsc[i].date);
    if (!Number.isFinite(t) || t > targetMs) continue;
    const v = asNum(sortedAsc[i][priceKey]);
    if (v != null && Number.isFinite(v)) return v;
  }
  return null;
}

/** UTC midnight 1 Jan of the calendar year containing `ms` (matches {@link parseRowDateMs}). */
function dashboardYearStartUtcMs(ms) {
  if (!Number.isFinite(ms)) return NaN;
  const y = new Date(ms).getUTCFullYear();
  return Date.UTC(y, 0, 1);
}

function dashboardPctChange(latest, past) {
  if (!Number.isFinite(latest) || !Number.isFinite(past) || past === 0) return null;
  return ((latest - past) / past) * 100;
}

function dashboardPctCellHtml(p) {
  if (p == null || !Number.isFinite(p)) return '<span class="app-dsh-pct app-dsh-pct--na">—</span>';
  const up = p > 0.0001;
  const down = p < -0.0001;
  const arrow = up ? '▲' : down ? '▼' : '';
  const cls = up ? 'app-dsh-pct app-dsh-pct--up' : down ? 'app-dsh-pct app-dsh-pct--down' : 'app-dsh-pct app-dsh-pct--flat';
  const s = `${Math.abs(p).toFixed(1)}%`;
  return `<span class="${cls}">${arrow} ${s}</span>`;
}

/** Europe + Pacific sheet markets sharing regular/premium/diesel column shapes. */
const DASHBOARD_EU_REG_PREM_DIESEL = new Set([
  826, 250, 276, 528, 56, 756, 40, 380, 724, 620,
  208, 578, 752, 246, 616, 203, 348,
]);
const DASHBOARD_REG_DIESEL_ONLY = new Set([372, 242, 882, 776]);

function dashboardSymForEuropePacific(cid) {
  if (cid === 826) return 'GBP';
  if (cid === 756) return 'CHF';
  if (cid === 578) return 'NOK';
  if (cid === 554) return 'NZD';
  if (cid === 242) return 'FJD';
  if (cid === 882) return 'WST';
  if (cid === 776) return 'TOP';
  if (DASHBOARD_EU_REG_PREM_DIESEL.has(cid) || DASHBOARD_REG_DIESEL_ONLY.has(cid)) return 'EUR';
  return 'EUR';
}

function dashboardPriceMetaForRow(row) {
  const cid = +row.countryId;
  if (cid === 458) {
    return row.myRegion === 'SabahSarawak'
      ? { key: 'diesel_eastmsia', sym: 'MYR', dec: 2 }
      : { key: 'ron95', sym: 'MYR', dec: 2 };
  }
  if (cid === 702) return { key: 'ron95', sym: 'SGD', dec: 2 };
  if (cid === 156) return { key: 'ron95', sym: 'CNY', dec: 2 };
  if (cid === 158) return { key: 'ron95', sym: 'TWD', dec: 2 };
  if (cid === 392) return { key: 'ron90', sym: 'JPY', dec: 0 };
  if (cid === 410) return { key: 'ron92', sym: 'KRW', dec: 0 };
  if (cid === 356) return { key: 'ron95', sym: 'INR', dec: 2 };
  if (cid === 496) return { key: 'ron95', sym: 'MNT', dec: 0 };
  if (cid === 586) return { key: 'ron95', sym: 'PKR', dec: 2 };
  if (cid === 50) return { key: 'ron95', sym: 'BDT', dec: 2 };
  if (cid === 144) return { key: 'ron92', sym: 'LKR', dec: 0 };
  if (cid === 524) return { key: 'ron91', sym: 'NPR', dec: 0 };
  if (cid === 64) return { key: 'ron91', sym: 'BTN', dec: 2 };
  if (cid === 462) return { key: 'ron92', sym: 'MVR', dec: 2 };
  if (cid === 4) return { key: 'ron92', sym: 'AFN', dec: 0 };
  if (cid === 398) return { key: 'ron92', sym: 'KZT', dec: 0 };
  if (cid === 860) return { key: 'ron92', sym: 'UZS', dec: 0 };
  if (cid === 417) return { key: 'ron92', sym: 'KGS', dec: 1 };
  if (cid === 762) return { key: 'ron92', sym: 'TJS', dec: 1 };
  if (cid === 795) return { key: 'ron95', sym: 'TMT', dec: 2 };
  if (cid === 784) return { key: 'ron95', sym: 'AED', dec: 2 };
  if (cid === 682) return { key: 'ron95', sym: 'SAR', dec: 2 };
  if (cid === 634) return { key: 'ron95', sym: 'QAR', dec: 2 };
  if (cid === 414) return { key: 'ron95', sym: 'KWD', dec: 3 };
  if (cid === 48) return { key: 'ron95', sym: 'BHD', dec: 3 };
  if (cid === 512) return { key: 'ron95', sym: 'OMR', dec: 3 };
  if (cid === 626) return { key: 'ron92', sym: 'USD', dec: 2 };
  if (cid === 376) return { key: 'ron95', sym: 'ILS', dec: 2 };
  if (cid === 400) return { key: 'ron95', sym: 'JOD', dec: 3 };
  if (cid === 422) return { key: 'ron95', sym: 'LBP', dec: 0 };
  if (cid === 368) return { key: 'ron95', sym: 'IQD', dec: 0 };
  if (cid === 364) return { key: 'ron95', sym: 'IRR', dec: 0 };
  if (cid === 887) return { key: 'ron92', sym: 'YER', dec: 0 };
  if (cid === 840) return { key: 'midgrade', sym: 'USD', dec: 3 };
  if (cid === 124) return { key: 'ron92', sym: 'CAD', dec: 2 };
  if (cid === 484) return { key: 'ron92', sym: 'MXN', dec: 2 };
  if (cid === 801) return { key: 'ron95', sym: 'AUD', dec: 2 };
  if (cid === 320) return { key: 'ron92', sym: 'GTQ', dec: 2 };
  if (cid === 188) return { key: 'ron92', sym: 'CRC', dec: 0 };
  if (cid === 591) return { key: 'ron92', sym: 'PAB', dec: 2 };
  if (DASHBOARD_EU_REG_PREM_DIESEL.has(cid)) {
    return { key: 'ron95', sym: dashboardSymForEuropePacific(cid), dec: 2 };
  }
  if (DASHBOARD_REG_DIESEL_ONLY.has(cid)) {
    return { key: 'ron95', sym: dashboardSymForEuropePacific(cid), dec: 2 };
  }
  if (cid === 554) return { key: 'ron95', sym: 'NZD', dec: 2 };
  if (cid === 344) return { key: 'standard_petrol', sym: 'HKD', dec: 2 };
  if (cid === 96) return { key: 'gasoline', sym: 'BND', dec: 2 };
  if (cid === 764) return { key: 'gasohol_95', sym: 'THB', dec: 2 };
  if (cid === 608) return { key: 'ron95', sym: 'PHP', dec: 2 };
  if (cid === 360) return { key: 'ron95', sym: 'IDR', dec: 0 };
  if (cid === 116) return { key: 'ron92', sym: 'KHR', dec: 0 };
  if (cid === 104) return { key: 'ron92', sym: 'MMK', dec: 0 };
  if (cid === 704) return { key: 'ron95_v', sym: 'VND', dec: 0 };
  if (cid === 418) return { key: 'gasoline_95', sym: 'LAK', dec: 0 };
  return { key: 'ron95', sym: 'MYR', dec: 2 };
}

/**
 * Maps a dashboard fuel preset to sheet/API column keys (see app highlights + config fuel lists).
 * Unknown presets fall back to regular (mid).
 */
function dashboardFuelMetaForRow(row, preset) {
  const cidEarly = +row.countryId;
  /** Malaysia BUDI Madani tier (`ron95_budi95`) — extra dashboard row paired with regular RON95. */
  if (preset === 'my_budi95' && cidEarly === 458) {
    return { key: 'ron95_budi95', sym: 'MYR', dec: 2 };
  }

  const p = ['mid', 'premium', 'entry', 'diesel', 'premium_diesel'].includes(preset) ? preset : 'mid';
  const cid = +row.countryId;
  const myEast = cid === 458 && row.myRegion === 'SabahSarawak';

  if (p === 'premium_diesel') {
    if (cid === 96) return { key: 'vpower_diesel', sym: 'BND', dec: 2 };
    if (cid === 360) return { key: 'premium_diesel', sym: 'IDR', dec: 0 };
    if (cid === 104) return { key: 'premium_diesel', sym: 'MMK', dec: 0 };
    if (cid === 344) return { key: 'diesel', sym: 'HKD', dec: 2 };
    return { key: '__none__', sym: 'USD', dec: 2 };
  }

  if (cid === 458) {
    if (p === 'diesel') return { key: myEast ? 'diesel_eastmsia' : 'diesel', sym: 'MYR', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'MYR', dec: 2 };
    if (p === 'premium') return { key: 'ron97', sym: 'MYR', dec: 2 };
    /* Entry = 87–92: MY national sheet has no RON92-class column; BUDI95 is exposed as a second row next to regular RON95 (`my_budi95`). */
    if (p === 'entry') return { key: '__none__', sym: 'MYR', dec: 2 };
    return { key: 'ron95', sym: 'MYR', dec: 2 };
  }
  if (cid === 702) {
    if (p === 'diesel') return { key: 'diesel', sym: 'SGD', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'SGD', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'SGD', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'SGD', dec: 2 };
    return { key: 'ron95', sym: 'SGD', dec: 2 };
  }
  if (cid === 156) {
    if (p === 'diesel') return { key: 'diesel', sym: 'CNY', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'CNY', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'CNY', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'CNY', dec: 2 };
    return { key: 'ron95', sym: 'CNY', dec: 2 };
  }
  if (cid === 158) {
    if (p === 'diesel') return { key: 'diesel', sym: 'TWD', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'TWD', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'TWD', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'TWD', dec: 2 };
    return { key: 'ron95', sym: 'TWD', dec: 2 };
  }
  if (cid === 392) {
    /* Japan sheet: ron90 (entry), ron96 (nearest premium; no 93–95 column). */
    if (p === 'diesel') return { key: 'diesel', sym: 'JPY', dec: 0 };
    if (p === 'entry') return { key: 'ron90', sym: 'JPY', dec: 0 };
    if (p === 'mid') return { key: '__none__', sym: 'JPY', dec: 0 };
    if (p === 'premium') return { key: 'ron96', sym: 'JPY', dec: 0 };
    return { key: 'ron90', sym: 'JPY', dec: 0 };
  }
  if (cid === 410) {
    /* South Korea sheet: `gasoline` header is canonicalized to `ron92` at parse (entry band only). */
    if (p === 'diesel') return { key: 'diesel', sym: 'KRW', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'KRW', dec: 0 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'KRW', dec: 0 };
    return { key: 'ron92', sym: 'KRW', dec: 0 };
  }
  if (cid === 356) {
    if (p === 'diesel') return { key: 'diesel', sym: 'INR', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'INR', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'INR', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'INR', dec: 2 };
    return { key: 'ron95', sym: 'INR', dec: 2 };
  }
  if (cid === 496) {
    if (p === 'diesel') return { key: 'diesel', sym: 'MNT', dec: 0 };
    if (p === 'mid') return { key: 'ron95', sym: 'MNT', dec: 0 };
    if (p === 'premium') return { key: 'ron98', sym: 'MNT', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'MNT', dec: 0 };
    return { key: 'ron95', sym: 'MNT', dec: 0 };
  }
  if (cid === 586) {
    if (p === 'diesel') return { key: 'diesel', sym: 'PKR', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'PKR', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'PKR', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'PKR', dec: 2 };
    return { key: 'ron95', sym: 'PKR', dec: 2 };
  }
  if (cid === 50) {
    if (p === 'diesel') return { key: 'diesel', sym: 'BDT', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'BDT', dec: 2 };
    if (p === 'entry' || p === 'premium') return { key: '__none__', sym: 'BDT', dec: 2 };
    return { key: 'ron95', sym: 'BDT', dec: 2 };
  }
  if (cid === 144) {
    if (p === 'diesel') return { key: 'diesel', sym: 'LKR', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'LKR', dec: 0 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'LKR', dec: 0 };
    return { key: 'ron92', sym: 'LKR', dec: 0 };
  }
  if (cid === 524) {
    if (p === 'diesel') return { key: 'diesel', sym: 'NPR', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'NPR', dec: 0 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'NPR', dec: 0 };
    return { key: 'ron92', sym: 'NPR', dec: 0 };
  }
  if (cid === 64) {
    if (p === 'diesel') return { key: 'diesel', sym: 'BTN', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'BTN', dec: 2 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'BTN', dec: 2 };
    return { key: 'ron92', sym: 'BTN', dec: 2 };
  }
  if (cid === 462) {
    if (p === 'diesel') return { key: 'diesel', sym: 'MVR', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'MVR', dec: 2 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'MVR', dec: 2 };
    return { key: 'ron92', sym: 'MVR', dec: 2 };
  }
  if (cid === 4) {
    if (p === 'diesel') return { key: 'diesel', sym: 'AFN', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'AFN', dec: 0 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'AFN', dec: 0 };
    return { key: 'ron92', sym: 'AFN', dec: 0 };
  }
  if (cid === 398) {
    if (p === 'diesel') return { key: 'diesel', sym: 'KZT', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'KZT', dec: 0 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'KZT', dec: 0 };
    return { key: 'ron92', sym: 'KZT', dec: 0 };
  }
  if (cid === 860) {
    if (p === 'diesel') return { key: 'diesel', sym: 'UZS', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'UZS', dec: 0 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'UZS', dec: 0 };
    return { key: 'ron92', sym: 'UZS', dec: 0 };
  }
  if (cid === 417) {
    if (p === 'diesel') return { key: 'diesel', sym: 'KGS', dec: 1 };
    if (p === 'entry') return { key: 'ron92', sym: 'KGS', dec: 1 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'KGS', dec: 1 };
    return { key: 'ron92', sym: 'KGS', dec: 1 };
  }
  if (cid === 762) {
    if (p === 'diesel') return { key: 'diesel', sym: 'TJS', dec: 1 };
    if (p === 'entry') return { key: 'ron92', sym: 'TJS', dec: 1 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'TJS', dec: 1 };
    return { key: 'ron92', sym: 'TJS', dec: 1 };
  }
  if (cid === 795) {
    if (p === 'diesel') return { key: 'diesel', sym: 'TMT', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'TMT', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'TMT', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'TMT', dec: 2 };
    return { key: 'ron95', sym: 'TMT', dec: 2 };
  }
  if (cid === 784) {
    if (p === 'diesel') return { key: 'diesel', sym: 'AED', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'AED', dec: 2 };
    if (p === 'entry') return { key: 'ron91', sym: 'AED', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'AED', dec: 2 };
    return { key: 'ron95', sym: 'AED', dec: 2 };
  }
  if (cid === 682) {
    if (p === 'diesel') return { key: 'diesel', sym: 'SAR', dec: 2 };
    if (p === 'entry') return { key: 'ron91', sym: 'SAR', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'SAR', dec: 2 };
    if (p === 'premium') return { key: '__none__', sym: 'SAR', dec: 2 };
    return { key: 'ron95', sym: 'SAR', dec: 2 };
  }
  if (cid === 634) {
    if (p === 'diesel') return { key: 'diesel', sym: 'QAR', dec: 2 };
    if (p === 'premium') return { key: 'ron95', sym: 'QAR', dec: 2 };
    if (p === 'entry') return { key: 'ron91', sym: 'QAR', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'QAR', dec: 2 };
    return { key: 'ron95', sym: 'QAR', dec: 2 };
  }
  if (cid === 414) {
    if (p === 'diesel') return { key: 'diesel', sym: 'KWD', dec: 3 };
    if (p === 'premium') return { key: 'ron98', sym: 'KWD', dec: 3 };
    if (p === 'entry') return { key: 'ron91', sym: 'KWD', dec: 3 };
    if (p === 'mid') return { key: 'ron95', sym: 'KWD', dec: 3 };
    return { key: 'ron95', sym: 'KWD', dec: 3 };
  }
  if (cid === 48) {
    if (p === 'diesel') return { key: 'diesel', sym: 'BHD', dec: 3 };
    if (p === 'premium') return { key: 'ron98', sym: 'BHD', dec: 3 };
    if (p === 'entry') return { key: 'ron91', sym: 'BHD', dec: 3 };
    if (p === 'mid') return { key: 'ron95', sym: 'BHD', dec: 3 };
    return { key: 'ron95', sym: 'BHD', dec: 3 };
  }
  if (cid === 512) {
    if (p === 'diesel') return { key: 'diesel', sym: 'OMR', dec: 3 };
    if (p === 'premium') return { key: 'ron98', sym: 'OMR', dec: 3 };
    if (p === 'entry') return { key: 'ron91', sym: 'OMR', dec: 3 };
    if (p === 'mid') return { key: 'ron95', sym: 'OMR', dec: 3 };
    return { key: 'ron95', sym: 'OMR', dec: 3 };
  }
  if (cid === 626) {
    if (p === 'diesel') return { key: 'diesel', sym: 'USD', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'USD', dec: 2 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'USD', dec: 2 };
    return { key: 'ron92', sym: 'USD', dec: 2 };
  }
  if (cid === 376) {
    if (p === 'diesel' || p === 'premium_diesel') return { key: '__none__', sym: 'ILS', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'ILS', dec: 2 };
    if (p === 'entry' || p === 'premium') return { key: '__none__', sym: 'ILS', dec: 2 };
    return { key: 'ron95', sym: 'ILS', dec: 2 };
  }
  if (cid === 400) {
    if (p === 'diesel') return { key: 'diesel', sym: 'JOD', dec: 3 };
    if (p === 'premium') return { key: 'ron98', sym: 'JOD', dec: 3 };
    if (p === 'entry') return { key: 'ron90', sym: 'JOD', dec: 3 };
    if (p === 'mid') return { key: 'ron95', sym: 'JOD', dec: 3 };
    return { key: 'ron95', sym: 'JOD', dec: 3 };
  }
  if (cid === 422) {
    if (p === 'diesel') return { key: 'diesel', sym: 'LBP', dec: 0 };
    if (p === 'mid') return { key: 'ron95', sym: 'LBP', dec: 0 };
    if (p === 'premium') return { key: 'ron98', sym: 'LBP', dec: 0 };
    if (p === 'entry') return { key: '__none__', sym: 'LBP', dec: 0 };
    return { key: 'ron95', sym: 'LBP', dec: 0 };
  }
  if (cid === 368) {
    if (p === 'diesel' || p === 'premium_diesel') return { key: '__none__', sym: 'IQD', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'IQD', dec: 0 };
    if (p === 'mid') return { key: 'ron95', sym: 'IQD', dec: 0 };
    if (p === 'premium') return { key: 'ron98', sym: 'IQD', dec: 0 };
    return { key: 'ron95', sym: 'IQD', dec: 0 };
  }
  if (cid === 364) {
    if (p === 'diesel' || p === 'premium_diesel') return { key: '__none__', sym: 'IRR', dec: 0 };
    if (p === 'premium') return { key: 'ron98', sym: 'IRR', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'IRR', dec: 0 };
    if (p === 'mid') return { key: 'ron95', sym: 'IRR', dec: 0 };
    return { key: 'ron95', sym: 'IRR', dec: 0 };
  }
  if (cid === 887) {
    if (p === 'diesel') return { key: 'diesel', sym: 'YER', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'YER', dec: 0 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'YER', dec: 0 };
    return { key: 'ron92', sym: 'YER', dec: 0 };
  }
  if (cid === 840) {
    /* USA: regular→ron92 (entry), midgrade (~93–94 RON), premium (97+). */
    if (p === 'diesel') return { key: 'diesel', sym: 'USD', dec: 3 };
    if (p === 'premium') return { key: 'premium', sym: 'USD', dec: 3 };
    if (p === 'entry') return { key: 'ron92', sym: 'USD', dec: 3 };
    if (p === 'mid') return { key: 'midgrade', sym: 'USD', dec: 3 };
    return { key: 'midgrade', sym: 'USD', dec: 3 };
  }
  if (cid === 124) {
    if (p === 'diesel') return { key: 'diesel', sym: 'CAD', dec: 2 };
    if (p === 'premium') return { key: 'premium', sym: 'CAD', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'CAD', dec: 2 };
    if (p === 'mid') return { key: '__none__', sym: 'CAD', dec: 2 };
    return { key: 'ron92', sym: 'CAD', dec: 2 };
  }
  if (cid === 484) {
    if (p === 'diesel') return { key: 'diesel', sym: 'MXN', dec: 2 };
    if (p === 'premium') return { key: 'premium', sym: 'MXN', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'MXN', dec: 2 };
    if (p === 'mid') return { key: '__none__', sym: 'MXN', dec: 2 };
    return { key: 'ron92', sym: 'MXN', dec: 2 };
  }
  if (cid === 801) {
    if (p === 'diesel') return { key: 'diesel', sym: 'AUD', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'AUD', dec: 2 };
    if (p === 'entry') return { key: '__none__', sym: 'AUD', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'AUD', dec: 2 };
    return { key: 'ron95', sym: 'AUD', dec: 2 };
  }
  if (cid === 320) {
    if (p === 'diesel') return { key: 'diesel', sym: 'GTQ', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'GTQ', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'GTQ', dec: 2 };
    /* Regular tab: entry column only (no separate mid tier). */
    if (p === 'mid') return { key: 'ron92', sym: 'GTQ', dec: 2 };
    return { key: 'ron92', sym: 'GTQ', dec: 2 };
  }
  if (cid === 188) {
    if (p === 'diesel') return { key: 'diesel', sym: 'CRC', dec: 0 };
    if (p === 'premium') return { key: 'ron98', sym: 'CRC', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'CRC', dec: 0 };
    if (p === 'mid') return { key: 'ron92', sym: 'CRC', dec: 0 };
    return { key: 'ron92', sym: 'CRC', dec: 0 };
  }
  if (cid === 591) {
    if (p === 'diesel') return { key: 'diesel', sym: 'PAB', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'PAB', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'PAB', dec: 2 };
    if (p === 'mid') return { key: 'ron92', sym: 'PAB', dec: 2 };
    return { key: 'ron92', sym: 'PAB', dec: 2 };
  }
  if (DASHBOARD_EU_REG_PREM_DIESEL.has(cid)) {
    const sym = dashboardSymForEuropePacific(cid);
    const dec = 2;
    if (p === 'diesel') return { key: 'diesel', sym, dec };
    if (p === 'mid') return { key: 'ron95', sym, dec };
    if (p === 'premium') return { key: 'ron98', sym, dec };
    if (p === 'entry') return { key: '__none__', sym, dec };
    return { key: 'ron95', sym, dec };
  }
  if (DASHBOARD_REG_DIESEL_ONLY.has(cid)) {
    const sym = dashboardSymForEuropePacific(cid);
    const dec = 2;
    if (p === 'diesel') return { key: 'diesel', sym, dec };
    if (p === 'mid') return { key: 'ron95', sym, dec };
    if (p === 'entry' || p === 'premium') return { key: '__none__', sym, dec };
    return { key: 'ron95', sym, dec };
  }
  if (cid === 554) {
    if (p === 'diesel') return { key: 'diesel', sym: 'NZD', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'NZD', dec: 2 };
    if (p === 'entry') return { key: '__none__', sym: 'NZD', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'NZD', dec: 2 };
    return { key: 'ron95', sym: 'NZD', dec: 2 };
  }
  if (cid === 344) {
    if (p === 'diesel' || p === 'premium_diesel') return { key: 'diesel', sym: 'HKD', dec: 2 };
    if (p === 'mid') return { key: 'standard_petrol', sym: 'HKD', dec: 2 };
    if (p === 'premium') return { key: 'premium_petrol', sym: 'HKD', dec: 2 };
    if (p === 'entry') return { key: '__none__', sym: 'HKD', dec: 2 };
    return { key: 'standard_petrol', sym: 'HKD', dec: 2 };
  }
  if (cid === 96) {
    if (p === 'diesel') return { key: 'diesel', sym: 'BND', dec: 2 };
    if (p === 'entry') return { key: 'gasoline', sym: 'BND', dec: 2 };
    if (p === 'mid') return { key: 'gasoline_premium', sym: 'BND', dec: 2 };
    if (p === 'premium') return { key: 'vpower_gasoline', sym: 'BND', dec: 2 };
    return { key: 'gasoline', sym: 'BND', dec: 2 };
  }
  if (cid === 764) {
    if (p === 'diesel') return { key: 'diesel', sym: 'THB', dec: 2 };
    if (p === 'mid') return { key: 'gasohol_95', sym: 'THB', dec: 2 };
    if (p === 'premium') return { key: 'e85', sym: 'THB', dec: 2 };
    if (p === 'entry') return { key: 'gasohol_91', sym: 'THB', dec: 2 };
    return { key: 'gasohol_95', sym: 'THB', dec: 2 };
  }
  if (cid === 608) {
    if (p === 'diesel') return { key: 'diesel', sym: 'PHP', dec: 2 };
    if (p === 'mid') return { key: 'ron95', sym: 'PHP', dec: 2 };
    if (p === 'entry') return { key: 'ron91', sym: 'PHP', dec: 2 };
    if (p === 'premium') return { key: '__none__', sym: 'PHP', dec: 2 };
    return { key: 'ron95', sym: 'PHP', dec: 2 };
  }
  if (cid === 360) {
    if (p === 'diesel') return { key: 'diesel', sym: 'IDR', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'IDR', dec: 0 };
    if (p === 'mid') return { key: 'ron95', sym: 'IDR', dec: 0 };
    if (p === 'premium') return { key: 'ron98', sym: 'IDR', dec: 0 };
    return { key: 'ron95', sym: 'IDR', dec: 0 };
  }
  if (cid === 116) {
    if (p === 'diesel') return { key: 'diesel', sym: 'KHR', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'KHR', dec: 0 };
    if (p === 'mid' || p === 'premium') return { key: '__none__', sym: 'KHR', dec: 0 };
    return { key: 'ron92', sym: 'KHR', dec: 0 };
  }
  if (cid === 104) {
    if (p === 'diesel') return { key: 'diesel', sym: 'MMK', dec: 0 };
    if (p === 'mid') return { key: 'ron95', sym: 'MMK', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'MMK', dec: 0 };
    if (p === 'premium') return { key: '__none__', sym: 'MMK', dec: 0 };
    return { key: 'ron95', sym: 'MMK', dec: 0 };
  }
  if (cid === 704) {
    if (p === 'diesel') return { key: 'diesel_euro5', sym: 'VND', dec: 0 };
    if (p === 'mid') return { key: 'ron95_v', sym: 'VND', dec: 0 };
    if (p === 'premium') return { key: 'ron95_iii', sym: 'VND', dec: 0 };
    if (p === 'entry') return { key: 'ron92_ii', sym: 'VND', dec: 0 };
    return { key: 'ron95_v', sym: 'VND', dec: 0 };
  }
  if (cid === 418) {
    if (p === 'diesel') return { key: 'diesel', sym: 'LAK', dec: 0 };
    if (p === 'mid') return { key: 'gasoline_95', sym: 'LAK', dec: 0 };
    if (p === 'entry') return { key: 'gasoline_91', sym: 'LAK', dec: 0 };
    if (p === 'premium') return { key: 'gasoline_98', sym: 'LAK', dec: 0 };
    return { key: 'gasoline_95', sym: 'LAK', dec: 0 };
  }
  return { key: 'ron95', sym: 'MYR', dec: 2 };
}

const DASHBOARD_FUEL_PRESET_TRY_ORDER = Object.freeze({
  mid: ['mid', 'entry', 'premium', 'diesel'],
  entry: ['entry', 'mid', 'premium', 'diesel'],
  premium: ['premium', 'mid', 'diesel', 'entry'],
  diesel: ['diesel', 'premium_diesel', 'mid', 'entry'],
  premium_diesel: ['premium_diesel', 'diesel'],
  my_budi95: ['my_budi95'],
});

function dashboardLastNumericInSeries(seriesAsc, priceKey) {
  if (!priceKey || priceKey === '__none__' || !seriesAsc || !seriesAsc.length) return null;
  for (let i = seriesAsc.length - 1; i >= 0; i--) {
    const v = typeof asNum === 'function' ? asNum(seriesAsc[i][priceKey]) : NaN;
    if (v != null && Number.isFinite(v)) return v;
  }
  return null;
}

function dashboardNumericFuelKeysInSeries(seriesAsc) {
  if (!seriesAsc || !seriesAsc.length) return [];
  const skip = new Set([
    'date',
    'provider',
    'region',
    'state',
    'province',
    'area',
    'city',
    'myregion',
    'my_region',
    'label',
    'country',
    'countryid',
  ]);
  const keys = [];
  const sample = seriesAsc[seriesAsc.length - 1];
  Object.keys(sample).forEach(function (k) {
    if (skip.has(String(k).toLowerCase())) return;
    if (dashboardLastNumericInSeries(seriesAsc, k) != null) keys.push(k);
  });
  return keys;
}

/**
 * Pick a fuel column that actually has sheet data for this row.
 * When `strict` is true (user picked a specific fuel tier), do not fall back to other tiers.
 */
function dashboardBestFuelMetaForRow(row, preset, seriesAsc, strict) {
  if (dashboardRowUsesPerProviderFuelTiers(row)) {
    const meta = dashboardFuelMetaForRow(row, preset);
    if (meta.key === '__none__' || dashboardLastNumericInSeries(seriesAsc, meta.key) == null) {
      return { key: '__none__', sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
    }
    return { key: meta.key, sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
  }
  if (strict) {
    const meta = dashboardFuelMetaForRow(row, preset);
    if (meta.key !== '__none__' && dashboardLastNumericInSeries(seriesAsc, meta.key) != null) {
      return { key: meta.key, sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
    }
    return { key: '__none__', sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
  }
  const tries = DASHBOARD_FUEL_PRESET_TRY_ORDER[preset] || DASHBOARD_FUEL_PRESET_TRY_ORDER.mid;
  for (let i = 0; i < tries.length; i++) {
    const p = tries[i];
    const meta = dashboardFuelMetaForRow(row, p);
    if (meta.key !== '__none__' && dashboardLastNumericInSeries(seriesAsc, meta.key) != null) {
      return { key: meta.key, sym: meta.sym, dec: meta.dec, resolvedPreset: p };
    }
  }
  const fallbackKeys = dashboardNumericFuelKeysInSeries(seriesAsc);
  if (fallbackKeys.length) {
    const base = dashboardFuelMetaForRow(row, 'mid');
    return {
      key: fallbackKeys[0],
      sym: base.sym,
      dec: base.dec,
      resolvedPreset: preset,
    };
  }
  const meta = dashboardFuelMetaForRow(row, preset);
  return { key: meta.key, sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
}

/** Short fuel name for the Region column: `Country - Place (this)`. Keys match {@link dashboardFuelMetaForRow}. */
var DASHBOARD_FUEL_TYPE_LABELS = {
  diesel: 'Diesel',
  diesel_eastmsia: 'Diesel',
  diesel_euro5: 'Diesel Euro 5',
  diesel_euro2: 'Diesel Euro 2',
  ron95: 'RON95',
  ron97: 'RON97',
  /** data.gov.my `ron95_budi95` — subsidised BUDI tier, not standard pump RON95 */
  ron95_budi95: 'BUDI95',
  ron92: 'RON92',
  ron91: 'RON91',
  ron98: 'RON98',
  gasoline: 'Gasoline',
  gasoline_premium: 'Premium (RON 95)',
  vpower_gasoline: 'V-Power (RON 97)',
  vpower_diesel: 'V-Power Diesel',
  premium_diesel: 'Premium Diesel',
  gasohol_95: 'Gasohol 95',
  gasohol_91: 'Gasohol 91',
  e85: 'E85',
  pertalite: 'Pertalite 90',
  pertamax: 'Pertamax 92',
  pertamax_turbo: 'Pertamax Turbo 98',
  dexlite: 'Dexlite',
  pertamina_dex: 'Pertamina Dex',
  midgrade: 'Plus',
  premium: 'Premium',
  ron95_v: 'RON95 (V)',
  ron95_iii: 'RON95 (III)',
  ron92_ii: 'RON92 (II)',
  gasoline_91: 'Gasoline 91',
  gasoline_95: 'Gasoline 95',
  standard_petrol: 'Standard petrol',
  premium_petrol: 'Premium petrol',
  ulp: 'Regular Unleaded 91',
  e10: 'Regular E10',
  p95: 'Premium Unleaded 95',
  p98: 'Premium Unleaded 98',
  diesel_premium: 'Premium Diesel',
  lpg: 'LPG (Autogas)',
  adblue: 'AdBlue',
};

function dashboardFuelTypeShortLabel(priceKey, countryId) {
  const k = String(priceKey || '');
  const cid = countryId != null ? +countryId : NaN;
  if (cid === 96) {
    const bn = {
      gasoline: 'Regular (RON 91)',
      gasoline_premium: 'Premium (RON 95)',
      vpower_gasoline: 'V-Power (RON 97)',
      diesel: 'Diesel',
      vpower_diesel: 'V-Power Diesel',
    };
    if (Object.prototype.hasOwnProperty.call(bn, k)) return bn[k];
  }
  if (cid === 840) {
    const us = {
      ron92: 'Entry',
      midgrade: 'Regular',
      premium: 'Premium',
      diesel: 'Diesel',
    };
    if (Object.prototype.hasOwnProperty.call(us, k)) return us[k];
  }
  if (cid === 124) {
    const ca = {
      ron92: 'Entry',
      premium: 'Premium',
      diesel: 'Diesel',
    };
    if (Object.prototype.hasOwnProperty.call(ca, k)) return ca[k];
  }
  if (cid === 484) {
    const mx = {
      ron92: 'Magna',
      premium: 'Premium',
      diesel: 'Diesel',
    };
    if (Object.prototype.hasOwnProperty.call(mx, k)) return mx[k];
  }
  if (cid === 801) {
    const au = {
      ron95: 'Regular',
      ron98: 'Premium',
      diesel: 'Diesel',
    };
    if (Object.prototype.hasOwnProperty.call(au, k)) return au[k];
  }
  if (cid === 320 || cid === 188 || cid === 591) {
    const ca = {
      ron92: 'Entry',
      ron98: 'Premium',
      diesel: 'Diesel',
    };
    if (Object.prototype.hasOwnProperty.call(ca, k)) return ca[k];
  }
  if (cid === 360) {
    const id = {
      ron92: 'Entry',
      ron95: 'Regular',
      ron98: 'Premium',
      diesel: 'Diesel',
      premium_diesel: 'Diesel Plus',
    };
    if (Object.prototype.hasOwnProperty.call(id, k)) return id[k];
  }
  if (cid === 344 && typeof HK_FUELS !== 'undefined') {
    for (let i = 0; i < HK_FUELS.length; i++) {
      const f = HK_FUELS[i];
      if (!f || f.key !== k) continue;
      if (k === 'standard_petrol') return 'Regular';
      if (k === 'premium_petrol') return 'Premium';
      return f.label;
    }
  }
  const lab = DASHBOARD_FUEL_TYPE_LABELS[k];
  if (lab) return lab;
  return k ? k.replace(/_/g, ' ') : '—';
}

/**
 * Region / provider / city segment between country and fuel type — from row fields (not `row.label`).
 */
function dashboardRegionOrProviderPart(row) {
  const cid = +row.countryId;
  if (cid === 458) {
    const hit = typeof MY_REGIONS !== 'undefined' && MY_REGIONS.find((r) => r.key === row.myRegion);
    return hit ? hit.label : 'National';
  }
  if (cid === 702) {
    const p = row.sgProvider != null && String(row.sgProvider).trim();
    return p || 'National';
  }
  if (cid === 344) {
    const p = row.hkProvider != null && String(row.hkProvider).trim();
    return p || 'National';
  }
  if (cid === 360) {
    const c = row.idCity != null && String(row.idCity).trim();
    return c || 'National';
  }
  if (cid === 104) {
    const r = normalizeSheetString(row.mmRegion || '');
    return r || 'National';
  }
  if (cid === 356) {
    const r = normalizeSheetString(row.inRegion || '');
    return r || 'National';
  }
  if (cid === 840) {
    const s = row.usState != null && String(row.usState).trim();
    return s || 'National';
  }
  if (cid === 124) {
    const p = row.caProvince != null && String(row.caProvince).trim();
    return p || 'National';
  }
  if (cid === 484) {
    const s = row.mxState != null && String(row.mxState).trim();
    return s || 'National';
  }
  if (cid === 801) {
    const s = row.auState != null && String(row.auState).trim();
    return s || 'National';
  }
  if (cid === 554) {
    const s = row.nzRegion != null && String(row.nzRegion).trim();
    return s || 'National';
  }
  if (cid === 704) {
    const a = row.vnArea;
    if (a == null || a === '') return 'National';
    const s = typeof a === 'string' ? a.trim() : a;
    if (s === '') return 'National';
    return labelVietnamArea(a);
  }
  if (cid === 418) {
    const p = row.laProvince != null && String(row.laProvince).trim();
    return p || 'National';
  }
  if (cid === 96 || cid === 764 || cid === 608 || cid === 116) return 'National';
  return 'National';
}

/** Country + sub-region lines for the Region column (fuel tier is in the toolbar). */
function dashboardRowDisplayParts(row) {
  const cid = +row.countryId;
  return {
    country: dashboardCountryName(cid),
    region: dashboardRegionOrProviderPart(row),
  };
}

function dashboardEnrichedRowFuelLabel(e) {
  if (!e) return '';
  if (e.preset === 'premium_diesel') {
    const lab = dashboardFuelTypeShortLabel(e.priceKey, e.row && e.row.countryId);
    if (lab && lab !== '—') return lab;
  }
  const fromPreset = dashboardDetailFuelLabel(e.preset);
  if (fromPreset) return fromPreset;
  const lab = dashboardFuelTypeShortLabel(e.priceKey, e.row && e.row.countryId);
  if (lab && lab !== '—') return lab;
  return DASHBOARD_FUEL_DISPLAY_LABELS[e.preset] || '';
}

function dashboardAppendEnrichedRowFuelSubline(textWrap, e) {
  const fuel = dashboardEnrichedRowFuelLabel(e);
  if (!fuel || !textWrap) return;
  const sec = document.createElement('div');
  sec.className = 'app-dashboard-search-suggest-sub';
  sec.textContent = fuel;
  textWrap.appendChild(sec);
}

/** Flat label for search, sort fallback, and filter matching. */
function dashboardRowDisplayLabel(row, _fuelPreset) {
  const { country, region } = dashboardRowDisplayParts(row);
  return `${country} ${region}`.trim();
}

/** SVG filenames under `/assets/checkmarks/` keyed by dashboard fuel preset. */
const DASHBOARD_FUEL_CHECKMARK_FILES = Object.freeze({
  entry: 'entry.svg',
  mid: 'regular.svg',
  premium: 'premium.svg',
  diesel: 'diesel.svg',
  premium_diesel: 'diesel.svg',
  my_budi95: 'regular.svg',
});

function dashboardFuelCheckmarkSrc(preset) {
  const file = preset != null ? DASHBOARD_FUEL_CHECKMARK_FILES[preset] : null;
  return file ? `/assets/checkmarks/${file}` : null;
}

function dashboardFuelCheckmarkAlt(preset) {
  if (preset == null) return '';
  return DASHBOARD_FUEL_DISPLAY_LABELS[preset] || DASHBOARD_FUEL_STATUS_LABELS[preset] || String(preset);
}

/** Coloured tier icon from `/assets/checkmarks/` (filter rows ~20px, region labels 24px). */
function dashboardCreateFuelCheckmarkEl(preset, sizePx) {
  const ckSrc = dashboardFuelCheckmarkSrc(preset);
  if (!ckSrc) return null;
  const size = sizePx == null || !Number.isFinite(Number(sizePx)) ? 24 : Number(sizePx);
  const ck = document.createElement('img');
  ck.className = 'app-dashboard-fuel-checkmark';
  ck.src = ckSrc;
  ck.alt = dashboardFuelCheckmarkAlt(preset);
  ck.width = size;
  ck.height = size;
  ck.decoding = 'async';
  ck.loading = 'lazy';
  return ck;
}

function dashboardDecorateFuelFilterOptions(menu) {
  const root = menu || document.getElementById('app-dashboard-fuel-menu');
  if (!root) return;
  root.querySelectorAll('.app-dashboard-fuel-option').forEach(function (btn) {
    if (btn.dataset.ppxFuelDecorated === '1') return;
    const raw = btn.getAttribute('data-fuel');
    const v = raw != null ? String(raw).trim() : '';
    const labelText =
      DASHBOARD_FUEL_DISPLAY_LABELS[v] || (btn.textContent || '').trim();
    btn.textContent = '';
    const label = document.createElement('span');
    label.className = 'app-dashboard-fuel-option-label';
    label.textContent = labelText;
    const ck = dashboardCreateFuelCheckmarkEl(v, 20);
    if (ck) {
      ck.classList.add('app-dashboard-fuel-option-checkmark');
      btn.appendChild(ck);
    }
    btn.appendChild(label);
    btn.dataset.ppxFuelDecorated = '1';
  });
}

function dashboardPositionFuelTabIndicator(scrollEl) {
  if (!scrollEl) return;
  const indicator = scrollEl.querySelector('.app-dashboard-fuel-tabs-indicator');
  if (!indicator) return;
  const active = scrollEl.querySelector('.app-dashboard-fuel-tab[aria-selected="true"]');
  if (!active) {
    indicator.hidden = true;
    return;
  }
  indicator.hidden = false;
  indicator.style.width = active.offsetWidth + 'px';
  indicator.style.transform = 'translateX(' + active.offsetLeft + 'px)';
}

/** Toolbar fuel tabs: single-preset highlight; multi-select leaves tabs inactive. */
function dashboardSyncFuelTabsUi(presets) {
  const wrap = getDashboardFuelSelectEl();
  if (!wrap) return;
  const scrollEl = wrap.querySelector('.app-dashboard-fuel-tabs-scroll');
  const tabsNav = wrap.querySelector('.app-dashboard-fuel-tabs');
  const tabs = wrap.querySelectorAll('.app-dashboard-fuel-tab');
  const arr = Array.isArray(presets) ? presets : [];
  const singleKey = arr.length === 1 ? arr[0] : null;
  const multiSelect = arr.length > 1;
  tabs.forEach(function (btn) {
    const raw = btn.getAttribute('data-fuel');
    const v = raw != null ? String(raw).trim() : '';
    const on = singleKey != null && v === singleKey;
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.classList.toggle('app-dashboard-fuel-tab--active', on);
  });
  if (tabsNav) {
    tabsNav.classList.toggle('app-dashboard-fuel-tabs--multi', multiSelect);
    tabsNav.setAttribute(
      'aria-label',
      multiSelect
        ? 'Petrol type, ' + arr.length + ' types selected. Long-press a tab for advanced filters.'
        : 'Petrol type',
    );
  }
  dashboardPositionFuelTabIndicator(scrollEl);
  if (singleKey && scrollEl) {
    const activeTab = scrollEl.querySelector('.app-dashboard-fuel-tab[aria-selected="true"]');
    if (activeTab && typeof activeTab.scrollIntoView === 'function') {
      try {
        activeTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch (_) {}
    }
  }
}

function dashboardBuildRegionLabelEl(country, region, preset) {
  const wrap = document.createElement('div');
  wrap.className = 'app-dashboard-region-label';
  const countryEl = document.createElement('span');
  countryEl.className = 'app-dashboard-region-country';
  countryEl.textContent = country || '';
  const placeRow = document.createElement('span');
  placeRow.className = 'app-dashboard-region-place-row';
  const regionEl = document.createElement('span');
  regionEl.className = 'app-dashboard-region-place';
  regionEl.textContent = region || '';
  placeRow.appendChild(regionEl);
  const ck = dashboardCreateFuelCheckmarkEl(preset, 24);
  if (ck) placeRow.appendChild(ck);
  wrap.appendChild(countryEl);
  wrap.appendChild(placeRow);
  return wrap;
}

/** Dashboard spot column: USD/L (USA rows → USD/gal). `decimals` unused but kept for callers. */
function dashboardFormatSpot(sym, value, decimals, countryId) {
  const x = parseFloat(String(value == null ? '' : value).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) return '—';
  const m = getAppUsdMultiplier(sym);
  if (m == null) return '—';
  if (typeof formatUsdSpotDisplay === 'function') {
    return formatUsdSpotDisplay(x * m, countryId, 2, 2);
  }
  return `$${formatNumberCommas(x * m, 2, 2)}/L`;
}

function syncDashboardPriceColumnHeader(_countryFilterIds, _enriched) {
  const col = document.getElementById('app-dashboard-th-price-col');
  const btn = document.getElementById('app-dashboard-th-price');
  if (col) col.title = 'Price';
  if (btn) btn.textContent = 'Price';
}

function dashboardFilterSeries(row, c) {
  const cid = +row.countryId;
  const nationalSheetKey = {
    826: 'gbRows', 372: 'ieRows', 250: 'frRows', 276: 'deRows', 528: 'nlRows', 56: 'beRows',
    756: 'chRows', 40: 'atRows', 380: 'itRows', 724: 'esRows', 620: 'ptRows',
    208: 'dkRows', 578: 'noRows', 752: 'seRows', 246: 'fiRows', 616: 'plRows', 203: 'czRows', 348: 'huRows',
    242: 'fjRows', 882: 'wsRows', 776: 'toRows',
  }[cid];
  if (nationalSheetKey) return sortRowsByDate(c[nationalSheetKey] || []);
  if (cid === 458) return sortRowsByDate(c.myRows || []);
  if (cid === 702) {
    let r = c.sgRows || [];
    if (row.sgProvider) {
      const want = normalizeSheetString(row.sgProvider);
      r = r.filter((x) => normalizeSheetString(x.provider) === want);
    }
    return sortRowsByDate(r);
  }
  if (cid === 156) return sortRowsByDate(c.cnRows || []);
  if (cid === 158) return sortRowsByDate(c.twRows || []);
  if (cid === 392) return sortRowsByDate(c.jpRows || []);
  if (cid === 410) return sortRowsByDate(c.krRows || []);
  if (cid === 356) {
    let r = c.inRows || [];
    const want = normalizeSheetString(row.inRegion || '');
    if (want) r = r.filter((x) => normalizeSheetString(x.region) === want);
    return sortRowsByDate(r);
  }
  if (cid === 496) return sortRowsByDate(c.mnRows || []);
  if (cid === 586) return sortRowsByDate(c.pkRows || []);
  if (cid === 50) return sortRowsByDate(c.bdRows || []);
  if (cid === 144) return sortRowsByDate(c.lkRows || []);
  if (cid === 524) return sortRowsByDate(c.npRows || []);
  if (cid === 64) return sortRowsByDate(c.btRows || []);
  if (cid === 462) return sortRowsByDate(c.mvRows || []);
  if (cid === 4) return sortRowsByDate(c.afRows || []);
  if (cid === 398) return sortRowsByDate(c.kzRows || []);
  if (cid === 860) return sortRowsByDate(c.uzRows || []);
  if (cid === 417) return sortRowsByDate(c.kgRows || []);
  if (cid === 762) return sortRowsByDate(c.tjRows || []);
  if (cid === 795) return sortRowsByDate(c.tmRows || []);
  if (cid === 784) return sortRowsByDate(c.aeRows || []);
  if (cid === 682) return sortRowsByDate(c.saRows || []);
  if (cid === 634) return sortRowsByDate(c.qaRows || []);
  if (cid === 414) return sortRowsByDate(c.kwRows || []);
  if (cid === 48) return sortRowsByDate(c.bhRows || []);
  if (cid === 512) return sortRowsByDate(c.omRows || []);
  if (cid === 626) return sortRowsByDate(c.tlRows || []);
  if (cid === 376) return sortRowsByDate(c.ilRows || []);
  if (cid === 400) return sortRowsByDate(c.joRows || []);
  if (cid === 422) return sortRowsByDate(c.lbRows || []);
  if (cid === 368) return sortRowsByDate(c.iqRows || []);
  if (cid === 364) return sortRowsByDate(c.irRows || []);
  if (cid === 887) return sortRowsByDate(c.yeRows || []);
  if (cid === 840) {
    let r = c.usRows || [];
    const want = normalizeSheetString(row.usState || '');
    if (want) r = r.filter((x) => normalizeSheetString(x.state) === want);
    return sortRowsByDate(r);
  }
  if (cid === 124) {
    let r = c.caRows || [];
    const want = normalizeSheetString(row.caProvince || '');
    if (want) r = r.filter((x) => normalizeSheetString(x.caProvince) === want);
    return sortRowsByDate(r);
  }
  if (cid === 484) {
    let r = c.mxRows || [];
    const want = normalizeSheetString(row.mxState || '');
    if (want) r = r.filter((x) => normalizeSheetString(x.mxState) === want);
    return sortRowsByDate(r);
  }
  if (cid === 801) {
    let r = c.auRows || [];
    const want = normalizeSheetString(row.auState || '');
    if (want) r = r.filter((x) => normalizeSheetString(x.auState) === want);
    return sortRowsByDate(r);
  }
  if (cid === 554) {
    let r = c.nzRows || [];
    const want = normalizeSheetString(row.nzRegion || '');
    if (want) r = r.filter((x) => normalizeSheetString(x.nzRegion) === want);
    return sortRowsByDate(r);
  }
  if (cid === 320) return sortRowsByDate(c.gtRows || []);
  if (cid === 188) return sortRowsByDate(c.crRows || []);
  if (cid === 591) return sortRowsByDate(c.paRows || []);
  if (cid === 344) {
    let r = c.hkRows || [];
    if (row.hkProvider) {
      const want = normalizeSheetString(row.hkProvider);
      r = r.filter((x) => normalizeSheetString(x.provider) === want);
    }
    return sortRowsByDate(r);
  }
  if (cid === 96) return sortRowsByDate(c.bnRows || []);
  if (cid === 764) return sortRowsByDate(c.thRows || []);
  if (cid === 608) return sortRowsByDate(c.phRows || []);
  if (cid === 360) {
    const city = normalizeSheetString(row.idCity || '');
    let r = c.idRows || [];
    if (city) {
      const want = city.toLowerCase();
      r = r.filter((x) => normalizeSheetString(x.city).toLowerCase() === want);
    }
    return sortRowsByDate(r);
  }
  if (cid === 116) return sortRowsByDate(c.khRows || []);
  if (cid === 104) {
    const reg = normalizeSheetString(row.mmRegion || '');
    const r = reg ? (c.mmRows || []).filter((x) => normalizeSheetString(x.region) === reg) : c.mmRows || [];
    return sortRowsByDate(r);
  }
  if (cid === 704) {
    let r = c.vnRows || [];
    if (row.vnArea) {
      const want = canonVietnamAreaKey(row.vnArea);
      r = r.filter((x) => canonVietnamAreaKey(x.area) === want);
    }
    return sortRowsByDate(r);
  }
  if (cid === 418) {
    const pn = normalizeSheetString(row.laProvince || '');
    const r = (c.laRows || []).filter((x) => normalizeSheetString(x.province) === pn);
    return sortRowsByDate(r);
  }
  return [];
}

function dashboardRowStats(seriesAsc, priceKey, sym, dec, countryId) {
  if (!seriesAsc.length) {
    return { spot: '—', w: null, m: null, mo3: null, ytd: null, y: null };
  }
  let latestVal = null;
  let latestMs = NaN;
  for (let i = seriesAsc.length - 1; i >= 0; i--) {
    const v = asNum(seriesAsc[i][priceKey]);
    if (v == null || !Number.isFinite(v)) continue;
    latestVal = v;
    latestMs = parseRowDateMs(seriesAsc[i].date);
    break;
  }
  if (!Number.isFinite(latestMs) || latestVal == null) {
    return { spot: '—', w: null, m: null, mo3: null, ytd: null, y: null };
  }
  const wPast = dashboardFindValueAtOrBefore(seriesAsc, priceKey, latestMs - 7 * MS_PER_DAY);
  const mPast = dashboardFindValueAtOrBefore(seriesAsc, priceKey, latestMs - 30 * MS_PER_DAY);
  const mo3Past = dashboardFindValueAtOrBefore(seriesAsc, priceKey, latestMs - 90 * MS_PER_DAY);
  const ytdPast = dashboardFindValueAtOrBefore(seriesAsc, priceKey, dashboardYearStartUtcMs(latestMs));
  const yPast = dashboardFindValueAtOrBefore(seriesAsc, priceKey, latestMs - 365 * MS_PER_DAY);
  return {
    spot: dashboardFormatSpot(sym, latestVal, dec, countryId),
    w: dashboardPctChange(latestVal, wPast),
    m: dashboardPctChange(latestVal, mPast),
    mo3: dashboardPctChange(latestVal, mo3Past),
    ytd: dashboardPctChange(latestVal, ytdPast),
    y: dashboardPctChange(latestVal, yPast),
  };
}

/** Rows with no sheet price or no USD conversion show em dash — omit them from the table. */
function dashboardRowHasUsdSpot(st) {
  const s = st && st.spot;
  if (s == null) return false;
  const t = String(s).trim();
  if (t === '' || t === '\u2014' || t === '-') return false;
  return true;
}

function dashboardSheetRowsCatch(url) {
  return ensureSheetRows(url).catch(function (e) {
    console.warn('Dashboard sheet fetch failed:', e);
    return [];
  });
}

/** Resolve a sheet URL when config.js may be an older cached build (missing new *_SHEET_URL globals). */
function dashboardResolvedSheetUrl(preferred, tabName) {
  if (typeof preferred === 'string' && preferred.trim()) return preferred;
  if (typeof SHEET_ID === 'string' && SHEET_ID && tabName) {
    return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
  }
  return '';
}

function dashboardEmptyCaches() {
  return {
    myRows: [],
    sgRows: [],
    cnRows: [],
    twRows: [],
    jpRows: [],
    krRows: [],
    hkRows: [],
    bnRows: [],
    thRows: [],
    phRows: [],
    idRows: [],
    khRows: [],
    laRows: [],
    mmRows: [],
    vnRows: [],
    inRows: [],
    mnRows: [],
    pkRows: [],
    bdRows: [],
    lkRows: [],
    npRows: [],
    btRows: [],
    mvRows: [],
    afRows: [],
    kzRows: [],
    uzRows: [],
    kgRows: [],
    tjRows: [],
    tmRows: [],
    aeRows: [],
    saRows: [],
    qaRows: [],
    kwRows: [],
    bhRows: [],
    omRows: [],
    tlRows: [],
    ilRows: [],
    joRows: [],
    lbRows: [],
    iqRows: [],
    irRows: [],
    yeRows: [],
    usRows: [],
    caRows: [],
    mxRows: [],
    auRows: [],
    gtRows: [],
    crRows: [],
    paRows: [],
    gbRows: [],
    ieRows: [],
    frRows: [],
    deRows: [],
    nlRows: [],
    beRows: [],
    chRows: [],
    atRows: [],
    itRows: [],
    esRows: [],
    ptRows: [],
    dkRows: [],
    noRows: [],
    seRows: [],
    fiRows: [],
    plRows: [],
    czRows: [],
    huRows: [],
    nzRows: [],
    fjRows: [],
    wsRows: [],
    toRows: [],
  };
}

var _dashboardCacheLoaders = null;

function getDashboardCacheLoaders() {
  if (_dashboardCacheLoaders) return _dashboardCacheLoaders;
  _dashboardCacheLoaders = [
    {
      key: 'myRows',
      load: function () {
        return ensureMalaysiaRows().catch(function (e) {
          console.warn('Dashboard fetch failed: Malaysia', e);
          return [];
        });
      },
    },
    { key: 'sgRows', load: function () { return dashboardSheetRowsCatch(SG_SHEET_URL); } },
    { key: 'cnRows', load: function () { return dashboardSheetRowsCatch(CN_SHEET_URL); } },
    { key: 'twRows', load: function () { return dashboardSheetRowsCatch(TW_SHEET_URL); } },
    { key: 'jpRows', load: function () { return dashboardSheetRowsCatch(JP_SHEET_URL); } },
    { key: 'krRows', load: function () { return dashboardSheetRowsCatch(KR_SHEET_URL); } },
    { key: 'hkRows', load: function () { return dashboardSheetRowsCatch(HK_SHEET_URL); } },
    { key: 'bnRows', load: function () { return dashboardSheetRowsCatch(BN_SHEET_URL); } },
    { key: 'thRows', load: function () { return dashboardSheetRowsCatch(TH_SHEET_URL); } },
    { key: 'phRows', load: function () { return dashboardSheetRowsCatch(PH_SHEET_URL); } },
    { key: 'idRows', load: function () { return dashboardSheetRowsCatch(ID_SHEET_URL); } },
    { key: 'khRows', load: function () { return dashboardSheetRowsCatch(KH_SHEET_URL); } },
    { key: 'laRows', load: function () { return dashboardSheetRowsCatch(LA_SHEET_URL); } },
    { key: 'mmRows', load: function () { return dashboardSheetRowsCatch(MM_SHEET_URL); } },
    { key: 'vnRows', load: function () { return dashboardSheetRowsCatch(VN_SHEET_URL); } },
    { key: 'inRows', load: function () { return dashboardSheetRowsCatch(IN_SHEET_URL); } },
    { key: 'mnRows', load: function () { return dashboardSheetRowsCatch(MN_SHEET_URL); } },
    { key: 'pkRows', load: function () { return dashboardSheetRowsCatch(PK_SHEET_URL); } },
    { key: 'bdRows', load: function () { return dashboardSheetRowsCatch(BD_SHEET_URL); } },
    { key: 'lkRows', load: function () { return dashboardSheetRowsCatch(LK_SHEET_URL); } },
    { key: 'npRows', load: function () { return dashboardSheetRowsCatch(NP_SHEET_URL); } },
    { key: 'btRows', load: function () { return dashboardSheetRowsCatch(BT_SHEET_URL); } },
    { key: 'mvRows', load: function () { return dashboardSheetRowsCatch(MV_SHEET_URL); } },
    { key: 'afRows', load: function () { return dashboardSheetRowsCatch(AF_SHEET_URL); } },
    { key: 'kzRows', load: function () { return dashboardSheetRowsCatch(KZ_SHEET_URL); } },
    { key: 'uzRows', load: function () { return dashboardSheetRowsCatch(UZ_SHEET_URL); } },
    { key: 'kgRows', load: function () { return dashboardSheetRowsCatch(KG_SHEET_URL); } },
    { key: 'tjRows', load: function () { return dashboardSheetRowsCatch(TJ_SHEET_URL); } },
    { key: 'tmRows', load: function () { return dashboardSheetRowsCatch(TM_SHEET_URL); } },
    { key: 'aeRows', load: function () { return dashboardSheetRowsCatch(AE_SHEET_URL); } },
    { key: 'saRows', load: function () { return dashboardSheetRowsCatch(SA_SHEET_URL); } },
    { key: 'qaRows', load: function () { return dashboardSheetRowsCatch(QA_SHEET_URL); } },
    { key: 'kwRows', load: function () { return dashboardSheetRowsCatch(KW_SHEET_URL); } },
    { key: 'bhRows', load: function () { return dashboardSheetRowsCatch(BH_SHEET_URL); } },
    { key: 'omRows', load: function () { return dashboardSheetRowsCatch(OM_SHEET_URL); } },
    { key: 'tlRows', load: function () { return dashboardSheetRowsCatch(TL_SHEET_URL); } },
    { key: 'ilRows', load: function () { return dashboardSheetRowsCatch(IL_SHEET_URL); } },
    { key: 'joRows', load: function () { return dashboardSheetRowsCatch(JO_SHEET_URL); } },
    { key: 'lbRows', load: function () { return dashboardSheetRowsCatch(LB_SHEET_URL); } },
    { key: 'iqRows', load: function () { return dashboardSheetRowsCatch(IQ_SHEET_URL); } },
    { key: 'irRows', load: function () { return dashboardSheetRowsCatch(IR_SHEET_URL); } },
    { key: 'yeRows', load: function () { return dashboardSheetRowsCatch(YE_SHEET_URL); } },
    { key: 'usRows', load: function () { return dashboardSheetRowsCatch(US_SHEET_URL); } },
    { key: 'caRows', load: function () { return dashboardSheetRowsCatch(CA_SHEET_URL); } },
    { key: 'mxRows', load: function () { return dashboardSheetRowsCatch(MX_SHEET_URL); } },
    { key: 'auRows', load: function () { return dashboardSheetRowsCatch(AU_SHEET_URL); } },
    {
      key: 'gtRows',
      load: function () {
        var url = '';
        try { url = GT_SHEET_URL; } catch (_) {}
        return dashboardSheetRowsCatch(dashboardResolvedSheetUrl(url, 'Guatemala'));
      },
    },
    {
      key: 'crRows',
      load: function () {
        var url = '';
        try { url = CR_SHEET_URL; } catch (_) {}
        return dashboardSheetRowsCatch(dashboardResolvedSheetUrl(url, 'Costa Rica'));
      },
    },
    {
      key: 'paRows',
      load: function () {
        var url = '';
        try { url = PA_SHEET_URL; } catch (_) {}
        return dashboardSheetRowsCatch(dashboardResolvedSheetUrl(url, 'Panama'));
      },
    },
    { key: 'gbRows', load: function () { return dashboardSheetRowsCatch(GB_SHEET_URL); } },
    { key: 'ieRows', load: function () { return dashboardSheetRowsCatch(IE_SHEET_URL); } },
    { key: 'frRows', load: function () { return dashboardSheetRowsCatch(FR_SHEET_URL); } },
    { key: 'deRows', load: function () { return dashboardSheetRowsCatch(DE_SHEET_URL); } },
    { key: 'nlRows', load: function () { return dashboardSheetRowsCatch(NL_SHEET_URL); } },
    { key: 'beRows', load: function () { return dashboardSheetRowsCatch(BE_SHEET_URL); } },
    { key: 'chRows', load: function () { return dashboardSheetRowsCatch(CH_SHEET_URL); } },
    { key: 'atRows', load: function () { return dashboardSheetRowsCatch(AT_SHEET_URL); } },
    { key: 'itRows', load: function () { return dashboardSheetRowsCatch(IT_SHEET_URL); } },
    { key: 'esRows', load: function () { return dashboardSheetRowsCatch(ES_SHEET_URL); } },
    { key: 'ptRows', load: function () { return dashboardSheetRowsCatch(PT_SHEET_URL); } },
    { key: 'dkRows', load: function () { return dashboardSheetRowsCatch(DK_SHEET_URL); } },
    { key: 'noRows', load: function () { return dashboardSheetRowsCatch(NO_SHEET_URL); } },
    { key: 'seRows', load: function () { return dashboardSheetRowsCatch(SE_SHEET_URL); } },
    { key: 'fiRows', load: function () { return dashboardSheetRowsCatch(FI_SHEET_URL); } },
    { key: 'plRows', load: function () { return dashboardSheetRowsCatch(PL_SHEET_URL); } },
    { key: 'czRows', load: function () { return dashboardSheetRowsCatch(CZ_SHEET_URL); } },
    { key: 'huRows', load: function () { return dashboardSheetRowsCatch(HU_SHEET_URL); } },
    { key: 'nzRows', load: function () { return dashboardSheetRowsCatch(NZ_SHEET_URL); } },
    { key: 'fjRows', load: function () { return dashboardSheetRowsCatch(FJ_SHEET_URL); } },
    { key: 'wsRows', load: function () { return dashboardSheetRowsCatch(WS_SHEET_URL); } },
    { key: 'toRows', load: function () { return dashboardSheetRowsCatch(TO_SHEET_URL); } },
  ];
  return _dashboardCacheLoaders;
}

async function preloadDashboardCaches(opts) {
  const loaders = getDashboardCacheLoaders();
  const results = await Promise.all(loaders.map(function (loader) {
    return Promise.resolve()
      .then(function () {
        return loader.load();
      })
      .catch(function (e) {
        console.warn('Dashboard cache loader failed:', loader.key, e);
        return [];
      });
  }));
  const out = dashboardEmptyCaches();
  for (let i = 0; i < loaders.length; i++) {
    out[loaders[i].key] = results[i];
  }
  return out;
}

/** When the bundle API fails, still warm CDN/KV for priority markets. */
function kickDashboardPhase1SheetPrefetches() {
  if (typeof SHEET_ID !== 'string' || !SHEET_ID) return;
  const tabs = [
    'Currency',
    'Singapore',
    'China',
    'Taiwan',
    'Japan',
    'South Korea',
    'Hong Kong',
    'Brunei',
    'Thailand',
    'Philippines',
    'Cambodia',
    'Laos',
    'Myanmar',
    'Vietnam',
    'Indonesia',
    'India',
    'UAE',
    'USA',
    'Canada',
    'Australia',
  ];
  tabs.forEach(function (tab) {
    try {
      const u = `/api/sheet?sheet=${encodeURIComponent(tab)}`;
      void fetch(u, { cache: 'default', credentials: 'same-origin' });
    } catch (_) {}
  });
  try {
    void fetch('/api/my-fuel', { cache: 'default', credentials: 'same-origin' });
  } catch (_) {}
}

window.dashboardCloseRegionSearchSheetIfOpen = hideDashboardSearchSuggestions;
window.dashboardCloseFuelSheetIfOpen = dashboardCloseFuelSheetIfOpen;
window.dashboardClosePeriodSheetIfOpen = dashboardClosePeriodSheetIfOpen;
window.dashboardCloseCountrySheetIfOpen = dashboardCloseCountrySheetIfOpen;
window.dashboardCloseDetailSheetIfOpen = dashboardCloseDetailSheetIfOpen;
window.dashboardCloseSettingsSheetIfOpen = dashboardCloseSettingsSheetIfOpen;
window.closeAllDashboardBottomSheets = closeAllDashboardBottomSheets;
window.dashboardSheetsSyncBodyScroll = dashboardSheetsSyncBodyScroll;
window.dashboardResetToDefaults = dashboardResetToDefaults;

async function loadAndRenderAppDashboard() {
  const tbody = document.getElementById('app-dashboard-tbody');
  const statusEl = document.getElementById('app-dashboard-status');
  if (!tbody) return;

  wireAppDashboardFuelSelect();
  wireAppDashboardPeriodSelect();
  wireAppDashboardSortSelect();
  wireAppDashboardColumnHeaders();
  wireAppDashboardRegionSearch();
  wireAppDashboardLogoReset();
  wireAppDashboardScrollTopBtn();
  wireAppDashboardPullToRefresh();
  wireAppDashboardNearYouCard();
  /* Country menu has ~45 buttons. The country sheet is hidden initially and
     event-delegated, so we can build it after the LCP table has painted.
     `startDashboardGeoDetection().then(...)` below also calls
     `populateAppDashboardCountryMenu()`, so this idle call is opportunistic. */
  wireAppDashboardCountryFilter();
  hideDashboardSearchSuggestions();
  syncDashboardCardsCarouselVisibility();

  void startDashboardGeoDetection();

  try {
    /* Warm fetch may have started at parse time; inline skeleton <tbody> stays until first render. */
    const warm = startDashboardWarmFetch();
    const [, caches] = await warm;

    _dashboardDataCache = {
      list: buildDashboardStaticRegionsList(),
      caches,
    };
    bumpDashboardDataVersion();
    void renderAppDashboardTbody();
    scheduleDashboardCarouselRender();
    scheduleDashboardListEnrich();
    await ppxYieldToMain();

    /* Defer country menu population until after the table paints — keeps it
       off the LCP critical path. The sheet is event-delegated and starts
       hidden, so an empty menu is harmless if the user opens it within the
       first frame. */
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(function () {
        try { populateAppDashboardCountryMenu(); } catch (_) {}
      }, { timeout: 1500 });
    } else {
      setTimeout(function () {
        try { populateAppDashboardCountryMenu(); } catch (_) {}
      }, 60);
    }

    try {
      const inp = document.getElementById('app-dashboard-region-search');
      if (inp && document.activeElement === inp && !String(inp.value || '').trim()) {
        showDashboardSearchSuggestions();
      }
    } catch (_) {}
  } catch (e) {
    console.error(e);
    _dashboardDataCache = null;
    bumpDashboardDataVersion();
    hideDashboardSearchSuggestions();
    tbody.innerHTML =
      '<tr><td colspan="4" class="app-dashboard-td app-dashboard-td--err">Could not load prices. Check connection and try again.</td></tr>';
    if (statusEl) statusEl.textContent = '';
  }
}

if (typeof document !== 'undefined') {
  try {
    startDashboardWarmFetch();
  } catch (_) {}
}
