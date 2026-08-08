/**
 * Region list for search, USD helpers for highlights, and the all-regions prices table.
 * Loaded after config.js + utils.js by home.html (`/home`).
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
  return panel.closest('.app-country-search-sheet, .app-home-region-search-sheet');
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

/* On-screen keyboard inset: the iOS keyboard shrinks visualViewport but not
   the layout viewport, so fixed bottom sheets keep their lower half behind
   it. Track the overlap as --ppx-kb-inset; sheet scroll areas add it to
   their bottom padding so every result can scroll above the keyboard. */
(function ppxWireKeyboardInset() {
  if (typeof window === 'undefined' || !window.visualViewport) return;
  var raf = 0;
  var last = -1;
  var apply = function () {
    raf = 0;
    var vv = window.visualViewport;
    if (!vv) return;
    var kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    /* Small deltas are URL-bar chrome, not a keyboard. */
    if (kb < 40) kb = 0;
    if (kb === last) return;
    last = kb;
    try {
      document.documentElement.style.setProperty('--ppx-kb-inset', kb + 'px');
    } catch (_) {}
  };
  var schedule = function () {
    if (!raf) raf = requestAnimationFrame(apply);
  };
  window.visualViewport.addEventListener('resize', schedule);
  window.visualViewport.addEventListener('scroll', schedule);
  window.addEventListener('focusin', schedule);
  window.addEventListener('focusout', function () {
    setTimeout(schedule, 80);
  });
  schedule();
})();

/* `ppxYieldToMain` is defined in utils.js (MessageChannel + scheduler.yield)
   and shared across files. Function declarations in two scripts override each
   other in load order — keeping it out of home-core preserves the faster
   utils.js implementation. */

var _homeTbodyRenderGen = 0;
/** Set once the main table has completed its first real (non-skeleton) render this page load. */
var _homeTbodyEverRendered = false;
/** First N rows painted synchronously to satisfy LCP — match `--ppx-dsh-visible-rows`
    (10 mobile / 15 desktop) so replacing skeleton rows does not collapse table height. */
function homeLcpFirstRows() {
  try {
    if (window.matchMedia('(min-width: 640px)').matches) return 15;
  } catch (_) {}
  return 10;
}
var HOME_TBODY_ROW_CHUNK = 24;
var _homeWarmPromise = null;
var _homeWarmFullPromise = null;
/** USD_RATES count baked into the first paint; lets us skip a redundant repaint when background FX adds nothing. */
var _homeUsdRatesAtPaint = 0;
var _homeWarmPhase2Promise = null;
var _homePhase2WarmStarted = false;
var _homeBundleWarmOk = false;
var _homeBundlePromise = null;
/** Last successful `/api/home-bundle` JSON (for worker handoff). */
var _homeLastBundleJson = null;
/** Web Worker that parses all bundle CSV tabs before first table paint. */
var HOME_PARSE_WORKER_URL = 'assets/home-parse-worker.min.js?v=my-5y-2';
var HOME_PARSE_WORKER_TIMEOUT_MS = 90000;

var _homeParsedLoaderKeys = null;
var _homeGeoBoostPending = false;

/** Hard-coded xxRows loaders (pre–workbook-catalog markets). */
var HOME_PHASE1_LEGACY_LOADER_KEYS = Object.freeze([
  'myRows', 'sgRows', 'cnRows', 'twRows', 'jpRows', 'krRows', 'hkRows', 'bnRows', 'thRows',
  'phRows', 'idRows', 'khRows', 'laRows', 'mmRows', 'vnRows', 'inRows', 'mnRows', 'pkRows',
  'bdRows', 'lkRows', 'npRows', 'btRows', 'mvRows', 'afRows', 'kzRows', 'uzRows', 'kgRows',
  'tjRows', 'tmRows', 'aeRows', 'saRows', 'qaRows', 'kwRows', 'bhRows', 'omRows', 'tlRows',
  'ilRows', 'joRows', 'lbRows', 'iqRows', 'irRows', 'yeRows', 'usRows', 'caRows', 'mxRows',
  'auRows', 'gtRows', 'crRows', 'paRows', 'gbRows', 'ieRows', 'frRows', 'deRows', 'nlRows',
  'beRows', 'chRows', 'atRows', 'itRows', 'esRows', 'ptRows', 'dkRows', 'noRows', 'seRows',
  'fiRows', 'plRows', 'czRows', 'huRows', 'nzRows', 'fjRows', 'wsRows', 'toRows',
]);

/**
 * Catalog workbook tabs (sheet{id}Rows) warmed on first paint — large economies and common
 * geo neighbors. Smaller / long-tail markets stay in phase 2.
 */
var HOME_PHASE1_EXTRA_COUNTRY_IDS = Object.freeze([
  32, 76, 152, 170, 604, 858, 862,
  100, 191, 196, 233, 268, 300, 428, 440, 642, 643, 688, 703, 705, 804, 792,
  288, 404, 504, 566, 710, 818,
  446,
]);

var _homePhase1LoaderKeySet = null;

function homePhase1LoaderKeySet() {
  if (_homePhase1LoaderKeySet) return _homePhase1LoaderKeySet;
  const set = new Set(HOME_PHASE1_LEGACY_LOADER_KEYS);
  HOME_PHASE1_EXTRA_COUNTRY_IDS.forEach(function (id) {
    set.add(homeDynSheetCacheKey(id));
  });
  _homePhase1LoaderKeySet = set;
  return set;
}

/**
 * localStorage hot-start key. Serves a single user's cached bundle as the
 * instant first paint on repeat visits; we still revalidate in the background.
 */
var HOME_BUNDLE_LS_KEY = 'ppx_home_bundle_v1';
/**
 * The pre-`/home` key, swept on write. It has held the *same string* as the
 * live key since the dashboard moved off `/dashboard`, so the sweep was
 * deleting the entry it had just written and the hot start never once fired —
 * silently, because both calls sit inside the same empty catch. Kept as its own
 * name (rather than deleted) so the sweep still runs if it ever diverges again.
 */
var LEGACY_BUNDLE_LS_KEY = 'ppx_dashboard_bundle_v1';
var HOME_BUNDLE_LS_TTL_MS = 30 * 60 * 1000;

/**
 * Ceiling on the hot-start copy. localStorage is ~5 MB per origin and refuses
 * the write whole once you cross it — which is what happened while the bundle
 * was the full history: a 4.2 MB payload was serialised and rejected on every
 * load, so the hot start never once fired and nobody could see it fail. Under
 * the summary tier the payload is ~0.9 MB; anything that grows past this cap is
 * a signal to fix the payload, not to keep paying for a write that cannot land.
 */
var HOME_BUNDLE_LS_MAX_CHARS = 2 * 1024 * 1024;

/** 'summary' until the depth upgrade lands. See {@link ensureHomeFullBundleDepth}. */
var _homeBundleTier = 'full';
var _homeDepthUpgradePromise = null;
var _homeDepthUpgradeScheduled = false;

function storeHomeBundleLocally(json) {
  try {
    if (typeof localStorage === 'undefined') return false;
    const payload = JSON.stringify({
      v: 1,
      t: Date.now(),
      tier: json.tier === 'summary' ? 'summary' : 'full',
      my: json.my,
      sheets: json.sheets,
    });
    /* Too big to land: leave whatever is cached alone rather than trading a
       usable hot start for none. The entry ages out on its own TTL. */
    if (payload.length > HOME_BUNDLE_LS_MAX_CHARS) return false;
    localStorage.setItem(HOME_BUNDLE_LS_KEY, payload);
    try {
      localStorage.removeItem(LEGACY_BUNDLE_LS_KEY);
    } catch (_) {}
    return true;
  } catch (_) {
    /* Quota, private mode, storage disabled: the next load just starts cold. */
    return false;
  }
}

function homeApplyBundleJson(json) {
  if (!json || typeof json !== 'object') return false;
  /* Which tier these sheets came from decides whether anything that draws a
     long series has to wait for depth. Carried through localStorage too, so a
     hot start does not mistake a summary for the whole history. */
  _homeBundleTier = json.tier === 'summary' ? 'summary' : 'full';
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
          if (typeof preloadSheetTextWithTabAliases === 'function') {
            preloadSheetTextWithTabAliases(SHEET_ID_LOCAL, tab, text);
          } else {
            const url =
              `https://docs.google.com/spreadsheets/d/${SHEET_ID_LOCAL}` +
              `/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
            preloadSheetText(url, text);
          }
          if (typeof isUsableSheetCsvText === 'function' && isUsableSheetCsvText(text)) {
            preloadedTabs += 1;
          }
        });
      }
    }
    if (typeof isHomeBundleServeable === 'function' && isHomeBundleServeable(json)) {
      return true;
    }
    /* Partial bundle (e.g. after rate limits): still skip 45 cold sheet fetches for filled tabs. */
    return preloadedTabs >= 12;
  } catch (_) {
    return false;
  }
}

/** Hydrate per-sheet preload caches from localStorage if still fresh (~30 min). */
function homeTryHotStartFromLocalStorage() {
  try {
    if (typeof localStorage === 'undefined') return false;
    var raw = localStorage.getItem(HOME_BUNDLE_LS_KEY);
    if (!raw) raw = localStorage.getItem(LEGACY_BUNDLE_LS_KEY);
    if (!raw) return false;
    const cached = JSON.parse(raw);
    if (!cached || typeof cached.t !== 'number') return false;
    if (Date.now() - cached.t > HOME_BUNDLE_LS_TTL_MS) return false;
    if (typeof isHomeBundleServeable === 'function' && !isHomeBundleServeable(cached)) {
      try {
        localStorage.removeItem(HOME_BUNDLE_LS_KEY);
        localStorage.removeItem(LEGACY_BUNDLE_LS_KEY);
      } catch (_) {}
      return false;
    }
    if (cached && cached.sheets) {
      _homeLastBundleJson = { my: cached.my, sheets: cached.sheets };
    }
    return homeApplyBundleJson(cached);
  } catch (_) {
    return false;
  }
}

/**
 * Single-request bundle fetch. Replaces ~190 separate `/api/sheet?sheet=...`
 * round-trips with one `/api/home-bundle` request that fans out at the
 * edge. Stores the result in localStorage so repeat visits paint instantly.
 */
function fetchHomeBundle() {
  if (_homeBundlePromise) return _homeBundlePromise;
  _homeBundlePromise = (async function () {
    try {
      var json = null;
      if (typeof window !== 'undefined') {
        if (window.__ppxHomeBundleJson) {
          json = window.__ppxHomeBundleJson;
          try {
            delete window.__ppxHomeBundleJson;
          } catch (_) {
            window.__ppxHomeBundleJson = undefined;
          }
        } else if (window.__ppxHomeBundleFetch) json = await window.__ppxHomeBundleFetch;
        else if (window.__ppxDashboardBundleFetch) json = await window.__ppxDashboardBundleFetch;
      }
      if (!json) {
        const res = await fetch('/api/home-bundle', { cache: 'default' });
        if (!res.ok) {
          kickHomePhase1SheetPrefetches();
          return false;
        }
        json = await res.json();
      }
      if (json && json.error) {
        kickHomePhase1SheetPrefetches();
        return false;
      }
      if (json && json.sheets) {
        _homeLastBundleJson = { my: json.my, sheets: json.sheets };
      }
      const ok = homeApplyBundleJson(json);
      if (
        ok &&
        typeof isHomeBundleServeable === 'function' &&
        isHomeBundleServeable(json)
      ) {
        storeHomeBundleLocally(json);
      }
      return ok;
    } catch (_) {
      return false;
    }
  })();
  return _homeBundlePromise;
}

/** If the head inline fetch finished before this script, preload CSV into RAM immediately. */
(function ppxEarlyApplyInlineHomeBundle() {
  try {
    if (typeof window === 'undefined' || !window.__ppxHomeBundleJson) return;
    const raw = window.__ppxHomeBundleJson;
    try {
      delete window.__ppxHomeBundleJson;
    } catch (_) {
      window.__ppxHomeBundleJson = undefined;
    }
    if (homeApplyBundleJson(raw)) {
      _homeBundleWarmOk = true;
      if (raw.sheets) _homeLastBundleJson = { my: raw.my, sheets: raw.sheets };
    }
  } catch (_) {}
})();

/** Start sheet + currency fetches as soon as home-core parses (before DOMContentLoaded boot). */
function startHomeWarmFetch() {
  try {
    startHomeGeoDetection();
  } catch (_) {}
  if (!_homeWarmPromise) {
    var hot = false;
    try {
      hot = homeTryHotStartFromLocalStorage();
    } catch (_) {}
    const bundle = fetchHomeBundle();
    if (typeof loadAppCurrencyRates === 'function') {
      loadAppCurrencyRates()
        .catch(function () {})
        .then(function () {
          // If the background load unlocked currencies the first paint lacked
          // (e.g. bundle had no overview tab), repaint so those markets appear.
          // No-op in the common path where the bundle seed already had them.
          var grew =
            typeof USD_RATES !== 'undefined' &&
            Object.keys(USD_RATES).length > _homeUsdRatesAtPaint;
          if (grew && _homeDataCache) {
            bumpHomeDataVersion();
            try {
              void renderAppHomeTbody();
            } catch (_) {}
            try {
              scheduleHomeCarouselRender();
            } catch (_) {}
            try {
              renderHomeNearYouCard();
            } catch (_) {}
          }
        });
    }
    if (hot) _homeBundleWarmOk = true;
    _homeWarmPromise = (hot ? Promise.resolve(true) : bundle.then(function (bundleOk) {
      _homeBundleWarmOk = !!bundleOk;
      return bundleOk;
    })).then(function () {
      return homeParseAllHomeCaches();
    });
    _homeWarmFullPromise = _homeWarmPromise;
  }
  return _homeWarmPromise;
}

/** Await phase-1 + background phase-2 sheet parse (detail charts, refresh). */
function startHomeWarmFetchFull() {
  startHomeWarmFetch();
  return _homeWarmFullPromise || _homeWarmPromise;
}

/** Clear in-flight warm promises so pull-to-refresh fetches fresh bundle + sheets. */
function invalidateHomeWarmFetch() {
  _homeWarmPromise = null;
  _homeWarmFullPromise = null;
  _homeWarmPhase2Promise = null;
  _homePhase2WarmStarted = false;
  _homePhase1LoaderKeySet = null;
  _homeBundleWarmOk = false;
  _homeBundlePromise = null;
  _homeLastBundleJson = null;
  _homeDepthUpgradePromise = null;
  _homeDepthUpgradeScheduled = false;
  _homeParsedLoaderKeys = null;
  _homeGeoBoostPending = false;
  if (typeof window !== 'undefined') {
    try {
      delete window.__ppxHomeBundleFetch;
      delete window.__ppxDashboardBundleFetch;
    } catch (_) {
      window.__ppxHomeBundleFetch = undefined;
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
    panel.querySelector('.app-country-search-sheet-scroll, .app-home-region-search-sheet-scroll');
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
    const sheet = panel.closest('.app-home-bottom-sheet');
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
    if (_homeDetailScrubActive) {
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
      const sheet = panel.closest('.app-home-bottom-sheet');
      if (sheet && sheet.hidden) return;
      ev.preventDefault();
      onClose();
    });
  }
}

window.__ppxWirePullDownDismissSearchSheet = wirePullDownDismissSearchSheet;

function homeAppendCountriesFromConfig(rows) {
  if (typeof COUNTRIES === 'undefined') return;
  const have = new Set(rows.map(function (r) { return +r.countryId; }));
  Object.keys(COUNTRIES).forEach(function (idStr) {
    const id = +idStr;
    if (!Number.isFinite(id) || !COUNTRIES[id] || COUNTRIES[id].searchGroupOnly) return;
    if (have.has(id)) return;
    rows.push({ countryId: id, label: COUNTRIES[id].name + ' - National' });
  });
}

function labelVietnamArea(areaKey) {
  const a = normalizeSheetString(areaKey).toLowerCase();
  const m = /^area[_-]?(\d+)$/.exec(a);
  if (m) return `Area ${m[1]}`;
  return normalizeSheetString(areaKey) || 'Area 1';
}

/** Search suggestions: MY regions, BN/TH/PH/KH national, VN areas + MM stations from sheets, SG providers, LA provinces, ID cities (list refetched when search opens). */
function buildHomeStaticRegionsList(opts) {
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
  homeAppendCountriesFromConfig(rows);
  if (opts && opts.bootOnly) {
    return rows;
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

/** Smaller row list for first paint (nationals + config; no LA/ID city expansion). */
function buildHomeBootRegionsList() {
  return buildHomeStaticRegionsList({ bootOnly: true });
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
function scheduleHomeListEnrich() {
  if (!_homeDataCache || !_homeDataCache.caches) return;
  const enrichToken = ++_homeListEnrichToken;
  const caches = _homeDataCache.caches;
  void buildSearchRegionsList(caches).then(async function (list) {
    if (enrichToken !== _homeListEnrichToken || !_homeDataCache) return;
    _homeDataCache.list = list;
    bumpHomeDataVersion();
    await ppxYieldToMain();
    if (enrichToken !== _homeListEnrichToken || !_homeDataCache) return;
    void renderAppHomeTbody();
    scheduleHomeCarouselRender();
    try {
      if (_homeRegionSearchSheetOpen) syncHomeRegionSearchSheetBody();
    } catch (_) {}
    try {
      populateAppHomeCountryMenu();
    } catch (_) {}
  });
}

async function buildSearchRegionsList(caches) {
  const staticRows = buildHomeStaticRegionsList();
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

/* ---------------------------------------------------------------------------
   Display currency
   Preference is 'local' (each market's own currency) or an ISO code. It used to
   be a USD on/off boolean — migrated on read so nobody loses their setting.
   Default when unset is USD. `ppx:currencyFixed` remembers the last ISO pick so
   the Settings list checkmark survives while "Market's own currency" is on.
--------------------------------------------------------------------------- */

const PPX_CURRENCY_KEY = 'ppx:currency';
const PPX_CURRENCY_FIXED_KEY = 'ppx:currencyFixed';
/** Curated picker — every one of these has a live FX rate in USD_RATES. */
const PPX_CURRENCIES = Object.freeze([
  'local', 'USD', 'EUR', 'GBP', 'CNY', 'JPY', 'RUB', 'AED', 'SAR', 'MXN', 'MYR', 'SGD',
]);

/** Only offer currencies we can actually convert into right now. */
function ppxCurrenciesWithRates() {
  return PPX_CURRENCIES.filter(function (c) {
    if (c === 'local' || c === 'USD') return true;
    const m = getAppUsdMultiplier(c);
    return m != null && Number.isFinite(m) && m > 0;
  });
}

/**
 * `?currency=` from the link that opened this view, read once (this runs on every
 * formatted price). Cleared the moment the user picks a currency themselves — an
 * explicit choice beats the link they arrived on.
 */
let _ppxUrlCurrency;
function ppxUrlCurrencyOverride() {
  if (_ppxUrlCurrency === undefined) {
    let v = null;
    try {
      const raw = new URLSearchParams(window.location.search || '').get('currency');
      const code = raw == null ? '' : String(raw).trim();
      if (code && PPX_CURRENCIES.indexOf(code) !== -1) v = code;
    } catch (_) {}
    _ppxUrlCurrency = v;
  }
  return _ppxUrlCurrency;
}

function ppxCurrencyPref() {
  const fromUrl = ppxUrlCurrencyOverride();
  if (fromUrl) return fromUrl;
  try {
    const v = localStorage.getItem(PPX_CURRENCY_KEY);
    if (v && PPX_CURRENCIES.indexOf(v) !== -1) return v;
    /* Migrate the old boolean. */
    if (localStorage.getItem('app_highlight_usd') === '1') return 'USD';
  } catch (_) {}
  return 'USD';
}

/** Last fixed ISO currency for the Settings list (never 'local'). */
function ppxCurrencyFixedPref() {
  try {
    const fixed = localStorage.getItem(PPX_CURRENCY_FIXED_KEY);
    if (fixed && fixed !== 'local' && PPX_CURRENCIES.indexOf(fixed) !== -1) return fixed;
    const cur = localStorage.getItem(PPX_CURRENCY_KEY);
    if (cur && cur !== 'local' && PPX_CURRENCIES.indexOf(cur) !== -1) return cur;
  } catch (_) {}
  return 'USD';
}

function ppxSetCurrencyPref(code) {
  const c = PPX_CURRENCIES.indexOf(code) !== -1 ? code : 'USD';
  /* Their own choice now — stop deferring to the ?currency= they arrived with. */
  _ppxUrlCurrency = null;
  try {
    localStorage.setItem(PPX_CURRENCY_KEY, c);
    if (c !== 'local') {
      localStorage.setItem(PPX_CURRENCY_FIXED_KEY, c);
    }
    /* Keep the legacy key in step so any un-migrated reader stays consistent. */
    if (c === 'USD') localStorage.setItem('app_highlight_usd', '1');
    else localStorage.removeItem('app_highlight_usd');
  } catch (_) {}
  try {
    if (typeof homeSyncUrlState === 'function') homeSyncUrlState();
  } catch (_) {}
}

/**
 * True when a fixed display currency is active (i.e. not each market's own).
 * Named for history: every call site branches on "should I convert?".
 */
function appHighlightUsdOn() {
  return ppxCurrencyPref() !== 'local';
}

/**
 * Multiplier converting a market's STORAGE currency into the chosen display
 * currency, cross-rated through USD. null when no conversion applies.
 */
function ppxDisplayMult(storageSym) {
  const pref = ppxCurrencyPref();
  if (pref === 'local') return null;
  const mFrom = getAppUsdMultiplier(storageSym); /* storage → USD */
  if (mFrom == null || !Number.isFinite(mFrom) || mFrom <= 0) return null;
  if (pref === 'USD') return mFrom;
  const mTo = getAppUsdMultiplier(pref); /* target → USD */
  if (mTo == null || !Number.isFinite(mTo) || mTo <= 0) return null;
  return mFrom / mTo;
}

/** Render an already-converted amount in the chosen display currency. */
function ppxDisplayAmount(x, dec) {
  const d = Number.isFinite(dec) && dec >= 0 ? Math.min(20, Math.floor(dec)) : 2;
  const pref = ppxCurrencyPref();
  const v = formatCurrencyNumber(x, pref, d, d);
  return pref === 'USD' ? `$${v}` : `${pref} ${v}`;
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

/**
 * Parse the overview registry CSV with the *currency* parser and merge USD rates.
 * The generic market parser (`ensureSheetRows`) drops every row of the
 * `group/market/fx_rate` registry schema, which silently pinned USD_RATES to the
 * 61 baked-in fallbacks and dropped ~100 global markets from the table (no USD
 * spot → filtered out). Shared by the bundle seed and the background refresh.
 */
function homeMergeUsdRatesFromOverviewText(text) {
  if (typeof text !== 'string' || !text.trim()) return 0;
  const rawLines = text.trim().split(/\r?\n/).filter((ln) => ln.length > 0);
  const lineArrays = rawLines.map((ln) =>
    typeof splitCSVLine === 'function' ? splitCSVLine(ln) : ln.split(','),
  );
  const hi =
    typeof detectCurrencyHeaderRowIndex === 'function' ? detectCurrencyHeaderRowIndex(lineArrays) : 0;
  const rows = parseCSV(text, { headerRowIndex: hi });
  /**
   * Mutate shared `USD_RATES`. Fallback `_appCurrencyMult` only if the sheet
   * uses the alternate `currency` + `to_usd` layout instead of `market` + `fx_rate`.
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
  return n;
}

/** Synchronously seed USD_RATES from the in-RAM bundle so the first paint already has every market. */
function homeSeedUsdRatesFromBundle(bundlePayload) {
  try {
    const sheets = bundlePayload && bundlePayload.sheets;
    if (!sheets) return 0;
    const text = sheets.overview || sheets.Overview || sheets.Currency || '';
    return homeMergeUsdRatesFromOverviewText(text);
  } catch (_) {
    return 0;
  }
}

async function loadAppCurrencyRates() {
  const url = typeof CURRENCY_SHEET_URL === 'string' ? CURRENCY_SHEET_URL.trim() : '';
  if (!url) return;
  try {
    // Prefer the in-RAM bundle text (instant, no network); fall back to the cached proxy.
    let text = typeof peekSheetPreloadText === 'function' ? peekSheetPreloadText(url) : '';
    if (!text) {
      const payload =
        typeof homeCurrentBundlePayload === 'function' ? homeCurrentBundlePayload() : null;
      if (payload && payload.sheets) {
        text = payload.sheets.overview || payload.sheets.Overview || payload.sheets.Currency || '';
      }
    }
    if (!text) {
      const fetchUrl =
        typeof googleSheetCsvFetchUrl === 'function' ? googleSheetCsvFetchUrl(url) : url;
      // Proxy already sets `s-maxage=300, stale-while-revalidate=600`.
      text = await (await fetch(fetchUrl, { cache: 'default' })).text();
    }
    homeMergeUsdRatesFromOverviewText(text);
  } catch (e) {
    console.warn('Currency sheet load failed', e);
    _appCurrencyMult = null;
  }
}

const MS_PER_DAY = 86400000;

var _homeDataCache = null;
/* Bumped whenever `_homeDataCache` (or its `.list`) is replaced; lets us
   memoize derived enriched-row arrays for one render cycle. The carousel +
   search-suggestions paths re-derive the same rows 3–5 times per render. */
var _homeDataVersion = 0;
function bumpHomeDataVersion() {
  _homeDataVersion = (_homeDataVersion + 1) | 0;
}
var _homePeriodBound = false;
var _homeFuelBound = false;
var _homeCountryBound = false;
var _homeSortBound = false;
var _homeTableSortBound = false;
/** Live column sort mode (synced with #app-home-sort + localStorage). */
var homeSortState = { mode: 'price_low' };
var _homeRegionSearchBound = false;
var _homeLogoResetBound = false;
var _homeRegionSearchDebounce = null;
var _homeSearchSuggestHideTimer = null;
var _homeSearchSuggestionsOpen = false;
var _homeRegionSearchSheetUiBound = false;
var _homeRegionSearchSheetOpen = false;

/** Rows per section in the dashboard region search suggestion panel (cheapest / priciest / top 1M %). */
const HOME_SEARCH_SUGGESTIONS_PER_SECTION = 6;
/** Search-sheet Near You: domestic geo market first, then neighbors; cheap→dear within each. */
const HOME_SEARCH_NEAR_YOU_MAX_ROWS = 24;
/** Highlights carousel: geo neighbors/sub-markets per fuel tier, cheapest first. */
const HOME_NEAR_YOU_ROW_COUNT = 3;
/** Carousel slides: one Near You card per fuel tier (geo-based). */
const HOME_HIGHLIGHT_NEAR_YOU_SLIDES = Object.freeze([
  { preset: 'entry', cardId: 'app-home-card-near-entry', listId: 'app-home-card-near-entry-list' },
  { preset: 'mid', cardId: 'app-home-card-near-regular', listId: 'app-home-card-near-regular-list' },
  { preset: 'premium', cardId: 'app-home-card-near-premium', listId: 'app-home-card-near-premium-list' },
  { preset: 'diesel', cardId: 'app-home-card-near-diesel', listId: 'app-home-card-near-diesel-list' },
  {
    preset: 'premium_diesel',
    cardId: 'app-home-card-near-diesel-plus',
    listId: 'app-home-card-near-diesel-plus-list',
  },
]);
/** Wider "Near You" table section between the carousel and the search bar. */
const HOME_NEAR_YOU_TABLE_ROW_COUNT = 8;
var _homePullToRefreshBound = false;
var _homePullToRefreshStartY = 0;
var _homePullToRefreshPulled = false;
var _homePullToRefreshActive = false;
var _homeGeoSuggestedIds = null;
var _homeGeoCountryId = null;
/** Malaysia Near You: 'Semenanjung' | 'SabahSarawak' | null (null = show both). */
var _homeGeoMyRegion = null;
var _homeGeoFetchPromise = null;
var _homeGeoResolved = false;
var _homeNearYouBound = false;
var _homeCarouselDefaultScrollDone = false;
var _homeListEnrichToken = 0;
const HOME_FUEL_STATUS_LABELS = {
  all: 'All types',
  entry: 'Entry (87-92)',
  mid: 'Regular (93-95)',
  premium: 'Premium (97+)',
  diesel: 'Diesel',
  premium_diesel: 'Diesel+',
};

/** Full labels for fuel trigger + bottom sheet. */
const HOME_FUEL_DISPLAY_LABELS = {
  all: 'All types',
  entry: 'Entry (87-92)',
  mid: 'Regular (93-95)',
  premium: 'Premium (97+)',
  diesel: 'Diesel',
  premium_diesel: 'Diesel+',
};

/** Short tier labels for country detail highlight rows (not table/search/toolbar). */
const HOME_DETAIL_FUEL_LABELS = Object.freeze({
  entry: 'Entry',
  mid: 'Regular',
  premium: 'Premium',
  diesel: 'Diesel',
  premium_diesel: 'Diesel+',
  my_budi95: 'BUDI95',
  my_budiesel: 'BudiDiesel',
});

function homeDetailFuelLabel(preset) {
  return HOME_DETAIL_FUEL_LABELS[preset] || '';
}

/** Petrol tiers expanded when fuel = `all` (order matches sheet option list below `all`).
 * `premium_diesel` is the Diesel+ toolbar preset for countries with a second diesel tier
 * (e.g. Brunei V-Power Diesel); rows without a matching column get filtered by the spot check. */
const HOME_FUEL_PRESETS_ALL = Object.freeze(['entry', 'mid', 'premium', 'diesel', 'premium_diesel']);

const HOME_FUEL_KEYS = new Set([
  'all',
  'entry',
  'mid',
  'regular',
  'premium',
  'diesel',
  'premium_diesel',
]);

/** Toolbar defaults when no dashboard filter preference is stored (localStorage unset). */
const HOME_DEFAULT_FUEL_PRESETS = Object.freeze(['mid']);
const HOME_DEFAULT_PERIOD_KEY = 'm';

/** True when this document load is a browser reload (F5 / refresh), not first navigation. */
function homePageLoadIsReload() {
  try {
    const nav = performance.getEntriesByType('navigation')[0];
    if (nav && nav.type === 'reload') return true;
  } catch (_) {}
  try {
    if (performance.navigation && performance.navigation.type === 1) return true;
  } catch (_) {}
  return false;
}

/** Drop persisted dashboard toolbar filters (country, fuel, period, sort). */
function clearHomeStoredFilterPrefs() {
  try {
    localStorage.removeItem('app_home_countries');
    localStorage.removeItem('app_home_country');
    localStorage.removeItem('app_home_fuels');
    localStorage.removeItem('app_home_fuel');
    localStorage.removeItem('app_home_period');
    localStorage.removeItem('app_home_sort');
  } catch (_) {}
}

/** Sheet/API keys that are RON95-class (or HK “premium petrol” / AU P95) — not Entry (87–92) on the dashboard. */
const HOME_ENTRY_EXCLUDED_PRICE_KEYS = new Set([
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

function homeEntryExcludedPriceKey(priceKey) {
  return priceKey != null && HOME_ENTRY_EXCLUDED_PRICE_KEYS.has(String(priceKey));
}

/** Malaysia has no 87–92 entry tier; BUDI95 is a separate `my_budi95` row beside regular RON95. */
function homeFuelPresetAllowedForRow(row, preset) {
  return !(+row.countryId === 458 && preset === 'entry');
}

/** True when a row has a numeric value for a fuel preset's canonical column (strict — no cross-tier fallback). */
function homeRowHasFuelTierData(row, preset, seriesAsc) {
  const meta = homeFuelMetaForRow(row, preset);
  if (!meta || meta.key === '__none__') return false;
  return homeLastNumericInSeries(seriesAsc, meta.key) != null;
}

/**
 * Entry vs Regular (mid) tabs are mutually exclusive per market when they share one petrol column.
 * Canada/Mexico/Japan/Korea = entry-only; Europe/AU/NZ = regular-only; SG/US = both tiers.
 */
function homePetrolTabAllowed(row, preset, seriesAsc) {
  if (preset !== 'entry' && preset !== 'mid') return true;
  const hasEntry = homeRowHasFuelTierData(row, 'entry', seriesAsc);
  const hasMid = homeRowHasFuelTierData(row, 'mid', seriesAsc);
  if (preset === 'entry') return hasEntry;
  if (!hasMid) return false;
  if (!hasEntry) return true;
  const entryKey = homeFuelMetaForRow(row, 'entry').key;
  const midKey = homeFuelMetaForRow(row, 'mid').key;
  return entryKey !== midKey;
}

/** Expand a toolbar fuel preset into row jobs (e.g. MY mid → mid + BUDI95). */
function homeRowJobsForFuelPreset(row, preset) {
  const out = [];
  if (!homeFuelPresetAllowedForRow(row, preset)) return out;
  if (preset === 'mid' && +row.countryId === 458) {
    out.push({ row, preset: 'mid' });
    out.push({ row, preset: 'my_budi95' });
    return out;
  }
  if (preset === 'diesel' && +row.countryId === 458) {
    out.push({ row, preset: 'diesel' });
    out.push({ row, preset: 'my_budiesel' });
    return out;
  }
  if (preset === 'diesel') {
    out.push({ row, preset: 'diesel' });
    return out;
  }
  if (preset === 'premium_diesel') {
    out.push({ row, preset: 'premium_diesel' });
    return out;
  }
  out.push({ row, preset });
  return out;
}

function homePrefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Animate a bottom sheet closed via `.is-closing` + panel transitionend.
 * @param {HTMLElement | null} sheet
 * @param {HTMLElement | null} panel
 * @param {() => void} finalize
 */
function homeAnimateBottomSheetClose(sheet, panel, finalize) {
  if (!sheet || sheet.hidden) return;
  if (sheet.classList.contains('is-closing')) return;

  if (homePrefersReducedMotion() || !panel) {
    finalize();
    return;
  }

  sheet.classList.add('is-closing');
  sheet.setAttribute('aria-hidden', 'true');
  homeSheetsSyncBodyScroll();

  let done = false;
  const cleanup = function () {
    if (done) return;
    done = true;
    panel.removeEventListener('transitionend', onEnd);
    finalize();
  };
  const onEnd = function (ev) {
    if (!ev || ev.target !== panel) return;
    if (ev.propertyName && ev.propertyName !== 'transform' && ev.propertyName !== 'opacity') return;
    cleanup();
  };
  panel.addEventListener('transitionend', onEnd);
  setTimeout(cleanup, 420);
}

function homeSheetsSyncBodyScroll() {
  try {
    const fuelS = document.getElementById('app-home-fuel-sheet');
    const countryS = document.getElementById('app-home-country-sheet');
    const periodS = document.getElementById('app-home-period-sheet');
    const detailS = document.getElementById('app-home-detail-sheet');
    const searchS = document.getElementById('app-home-region-search-sheet');
    const settingsS = document.getElementById('app-settings-sheet');
    const detailBlocksScroll =
      detailS &&
      !detailS.hidden &&
      !detailS.classList.contains('app-home-detail-sheet--peek');
    const vehicleS = document.getElementById('app-vehicle-sheet');
    const sheets = [fuelS, countryS, periodS, searchS, settingsS, vehicleS];
    const shown = (el) => !!(el && !el.hidden);
    const leaving = (el) => !!(el && el.classList.contains('is-closing'));

    const anyOpen = sheets.some(shown) || detailBlocksScroll;
    /* Scroll stays locked until the sheet is genuinely gone — releasing it
       mid-animation risks the page jumping under the card. */
    document.body.style.overflow = anyOpen ? 'hidden' : '';

    /* The page starts coming back the moment a sheet starts leaving, not once
       it has left. Every close path sets `is-closing` and calls this straight
       away, but keying off `hidden` alone meant the recede only reversed after
       the card had finished sliding down — so opening was one movement and
       closing was two in sequence, which is why closing felt worse. */
    const anyPresent =
      sheets.some((el) => shown(el) && !leaving(el)) ||
      (detailBlocksScroll && !leaving(detailS));
    const home = document.getElementById('app-home');
    if (home) home.classList.toggle('app-home--sheet-open', !!anyPresent);
  } catch (_) {}
}

function homeCloseFuelSheetIfOpen() {
  const fuelS = document.getElementById('app-home-fuel-sheet');
  const fuelWrap = getHomeFuelSelectEl();
  if (!fuelS || fuelS.hidden) return;
  const panel = fuelS.querySelector('.app-home-bottom-sheet-panel');
  homeAnimateBottomSheetClose(fuelS, panel, function () {
    fuelS.classList.remove('is-closing');
    fuelS.hidden = true;
    fuelS.setAttribute('aria-hidden', 'true');
    if (fuelWrap) fuelWrap.setAttribute('aria-expanded', 'false');
    if (panel) {
      panel.classList.remove('is-sheet-dragging');
      panel.style.transition = '';
      panel.style.transform = '';
      panel.style.animation = '';
    }
    homeSheetsSyncBodyScroll();
  });
}

function homeClosePeriodSheetIfOpen() {
  const periodS = document.getElementById('app-home-period-sheet');
  const periodT = document.getElementById('app-home-period-trigger');
  if (!periodS || periodS.hidden) return;
  const panel = periodS.querySelector('.app-home-bottom-sheet-panel');
  homeAnimateBottomSheetClose(periodS, panel, function () {
    periodS.classList.remove('is-closing');
    periodS.hidden = true;
    periodS.setAttribute('aria-hidden', 'true');
    if (periodT) periodT.setAttribute('aria-expanded', 'false');
    if (panel) {
      panel.classList.remove('is-sheet-dragging');
      panel.style.transition = '';
      panel.style.transform = '';
      panel.style.animation = '';
    }
    homeSheetsSyncBodyScroll();
  });
}

function homeCloseCountrySheetIfOpen() {
  const countryS = document.getElementById('app-home-country-sheet');
  const countryT = document.getElementById('app-home-country-trigger');
  if (!countryS || countryS.hidden) return;
  if (countryS.classList.contains('is-closing')) return;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const panel = countryS.querySelector('.app-home-country-sheet-panel');

  const finalize = function () {
    try {
      countryS.classList.remove('is-closing');
      countryS.hidden = true;
      countryS.setAttribute('aria-hidden', 'true');
      if (countryT) countryT.setAttribute('aria-expanded', 'false');
      if (panel) {
        panel.classList.remove('is-sheet-dragging');
        panel.style.transition = '';
        panel.style.transform = '';
        panel.style.animation = '';
      }
      resetHomeCountrySheetSearch();
      homeSheetsSyncBodyScroll();
    } catch (_) {}
  };

  if (prefersReducedMotion || !panel) {
    finalize();
  } else {
    countryS.classList.add('is-closing');
    countryS.setAttribute('aria-hidden', 'true');
    if (countryT) countryT.setAttribute('aria-expanded', 'false');
    homeSheetsSyncBodyScroll();

    let done = false;
    const cleanup = function () {
      if (done) return;
      done = true;
      panel.removeEventListener('transitionend', onEnd);
      finalize();
    };
    const onEnd = function (ev) {
      if (!ev || ev.target !== panel) return;
      if (ev.propertyName && ev.propertyName !== 'transform' && ev.propertyName !== 'opacity') return;
      cleanup();
    };
    panel.addEventListener('transitionend', onEnd);
    setTimeout(cleanup, 420);
  }
}

function homeOpenCountrySheet() {
  const sheet = document.getElementById('app-home-country-sheet');
  const trigger = document.getElementById('app-home-country-trigger');
  if (!sheet) return;
  closeAllHomeBottomSheets('app-home-country-sheet');
  sheet.classList.remove('is-closing');
  sheet.hidden = false;
  sheet.setAttribute('aria-hidden', 'false');
  if (trigger) trigger.setAttribute('aria-expanded', 'true');
  homeSheetsSyncBodyScroll();
}

function homeCloseDetailSheetIfOpen() {
  const sheet = document.getElementById('app-home-detail-sheet');
  if (sheet && !sheet.hidden) {
    // If already closing, don't re-enter.
    if (sheet.classList.contains('is-closing')) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const panel = sheet.querySelector('.app-home-detail-sheet-panel');

    const finalize = function () {
      try {
        sheet.classList.remove('is-closing');
        sheet.hidden = true;
        sheet.setAttribute('aria-hidden', 'true');
        sheet.classList.remove('app-home-detail-sheet--peek');
        sheet.style.removeProperty('--home-detail-sheet-h');
        if (panel) {
          panel.classList.remove('is-sheet-dragging');
          panel.style.transition = '';
          panel.style.transform = '';
          panel.style.animation = '';
        }
        _homeDetailSnapIndex = 0;
        _homeDetailRenderEpoch += 1;
        homeDetailDestroyChart();
        homeDetailResetDeltaAnimState();
        _homeDetailSelectedPriceKey = null;
        _homeDetailActiveRow = null;
        _homeDetailActiveSeriesAsc = null;
        const body = document.getElementById('app-home-detail-body');
        if (body) body.classList.remove('sheet-scrollable');
        const forecastToggleBtn = document.getElementById('app-home-detail-forecast-toggle');
        if (forecastToggleBtn) forecastToggleBtn.hidden = true;
        const forecastNoteElClose = document.getElementById('app-home-detail-forecast-note');
        if (forecastNoteElClose) forecastNoteElClose.hidden = true;
        homeSheetsSyncBodyScroll();
        /* A user-driven close unwinds the history entry we pushed (Back and the
           × button then mean the same thing). A close that CAME from Back has
           already been unwound by the browser — just tidy the URL. */
        if (_homeDetailClosingFromPopstate || !homeDetailPopOwnHistoryEntry()) {
          homeDetailSyncUrl(null);
        }
      } catch (_) {}
    };

    // Reduced motion: close immediately (no animation).
    if (prefersReducedMotion || !panel) {
      finalize();
    } else {
      // Start closing animation (CSS handles transform+opacity).
      sheet.classList.add('is-closing');
      sheet.setAttribute('aria-hidden', 'true');
      homeSheetsSyncBodyScroll();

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
    homeSyncActiveRowHighlight();
  } catch (_) {}
}

function homeSyncActiveRowHighlight() {
  const activeKey = window.__ppxDashboardActiveRowKey;
  document.querySelectorAll('tr.app-home-row.app-home-row--active').forEach(function (tr) {
    tr.classList.remove('app-home-row--active');
  });
  if (!activeKey) return;
  const tr = document.querySelector(`tr.app-home-row[data-home-row-key="${CSS.escape(String(activeKey))}"]`);
  if (tr) tr.classList.add('app-home-row--active');
}

let _homeDetailBound = false;
/** History entries the detail sheet has pushed (0 or 1) — see homeDetailSyncUrl. */
let _homeDetailHistoryDepth = 0;
/** True while a popstate is driving the sheet, so we don't fight the browser. */
let _homeDetailClosingFromPopstate = false;
let _homeDetailSnapIndex = 0;

/** Detail sheet height stops: ~¼, ~½, expanded. */
function homeDetailViewportH() {
  return window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight;
}

/** Visible map strip above detail/country pull-ups — keep in sync with app.css `--home-sheet-top-chrome`. */
const HOME_SHEET_TOP_CHROME_PX = 48;

function homeDetailHeights() {
  const vh = homeDetailViewportH();
  const top = HOME_SHEET_TOP_CHROME_PX;
  const quarter = Math.round(vh * 0.25);
  const half = Math.round(vh * 0.5);
  const expanded = Math.round(Math.min(vh - top, vh * 0.97));
  return { quarter, half, expanded };
}

/** Country filter sheet uses the same expanded height as the row-detail “country card”. */
function homeCountrySheetSyncHeight() {
  const sheet = document.getElementById('app-home-country-sheet');
  if (!sheet || sheet.hidden) return;
  const { expanded } = homeDetailHeights();
  sheet.style.setProperty('--home-country-sheet-h', `${expanded}px`);
}

let _homeDetailChart = null;
let _homeDetailChartJsPromise = null;
let _homeDetailRenderEpoch = 0;
let _homeDetailChartResizeT = 0;
let _homeDetailSelectedPriceKey = null;
const HOME_DETAIL_DEFAULT_TIMELINE_RANGE = '1m';
/** Forecast horizon ≈ this fraction of the selected lookback, quantized to cadence. */
const HOME_DETAIL_FORECAST_WINDOW_FRACTION = 0.25;
const HOME_DETAIL_FORECAST_MAX_STEPS = 5;
let _homeDetailTimelineRange = HOME_DETAIL_DEFAULT_TIMELINE_RANGE;
let _homeDetailActiveRow = null;
let _homeDetailActiveSeriesAsc = null;

/* Detail-chart line, coloured by the trend of the window. Same reading as every
   other delta on the site (--pct-up / --pct-down): a price that ROSE is bad news
   for the driver (red), one that FELL is good (green). "Pos"/"Neg" here are the
   sign of the change, not a verdict — a positive change is the red one. */
/* Below this directional hit rate, don't headline accuracy on the forecast
   toggle — it isn't a selling point. The honest figure still appears in the
   post-reveal note. ~58% is the median across markets; 60% keeps the badge
   meaningful without hiding it on the ~45% of markets that clear it. */
const HOME_FORECAST_ACC_ADVERTISE_MIN = 0.6;
const HOME_DETAIL_DELTA_POS_COLOR = '#dc2626';
const HOME_DETAIL_DELTA_NEG_COLOR = '#16a34a';
const HOME_DETAIL_DELTA_NEUTRAL_COLOR = '#9ca3af';
let _homeDetailDeltaAnimRaf = 0;
let _homeDetailDeltaAnimKey = '';
let _homeDetailLastDeltaNums = null;
let _homeDetailNumAnimEpoch = -1;

/** Days the active detail series spans (last − first), or null if unknown. */
function homeDetailActiveSpanDays() {
  const s = _homeDetailActiveSeriesAsc;
  if (!Array.isArray(s) || s.length < 2) return null;
  let first = NaN;
  for (let i = 0; i < s.length; i++) { const t = parseRowDateMs(s[i].date); if (Number.isFinite(t)) { first = t; break; } }
  let last = NaN;
  for (let i = s.length - 1; i >= 0; i--) { const t = parseRowDateMs(s[i].date); if (Number.isFinite(t)) { last = t; break; } }
  if (!Number.isFinite(first) || !Number.isFinite(last) || last <= first) return null;
  return (last - first) / 86400000;
}

/**
 * Detail chart ranges. 5Y shows once a market actually has more than a year of
 * history to show — the sheet feeds now go back years, so this is no longer
 * Malaysia-only. Malaysia stays always-on: its bundle seed is ~1y and the deep
 * data.gov.my history is fetched on demand (homeDetailUpgradeMalaysiaDepth), so
 * the span isn't there yet when the tabs first sync.
 */
function homeDetailAllowedTimelineRanges(countryId, spanDays) {
  const ranges = ['1w', '1m', '1y'];
  const span = spanDays == null ? homeDetailActiveSpanDays() : spanDays;
  if (+countryId === 458 || (Number.isFinite(span) && span > 400)) ranges.push('5y');
  return ranges;
}

function homeDetailSetTimelineRange(range, countryId) {
  const r = String(range || '').toLowerCase();
  const cid =
    countryId != null
      ? countryId
      : _homeDetailActiveRow && _homeDetailActiveRow.countryId != null
        ? _homeDetailActiveRow.countryId
        : null;
  const ok = new Set(homeDetailAllowedTimelineRanges(cid));
  _homeDetailTimelineRange = ok.has(r) ? r : HOME_DETAIL_DEFAULT_TIMELINE_RANGE;
}

/** Lookback (days) for an explicit timeline range token. */
function homeDetailRangeLookbackDays(range) {
  switch (range) {
    case '1w': return 7;
    case '1m': return 30;
    case '1y': return 365;
    case '5y': return 1825; // 5 * 365
    default: return 365;
  }
}

function homeDetailLookbackDays() {
  return homeDetailRangeLookbackDays(_homeDetailTimelineRange);
}

/**
 * Finite plottable points for `priceKey` inside a range's window — mirrors the
 * exact slice the chart draws (rowsForPriceChart), so a count of 0 here means
 * the chart would show its "No price history for this period" empty state for
 * that range.
 */
function homeDetailRangeFiniteCount(seriesAsc, priceKey, rangeDays) {
  if (!priceKey || !Array.isArray(seriesAsc) || !seriesAsc.length) return 0;
  let rows;
  try {
    rows = rangeDays == null
      ? (typeof rowsWithinSheetPublishWindow === 'function' ? rowsWithinSheetPublishWindow(seriesAsc) : seriesAsc)
      : (typeof rowsForPriceChart === 'function' ? rowsForPriceChart(seriesAsc, rangeDays) : seriesAsc);
  } catch (_) {
    rows = seriesAsc;
  }
  let n = 0;
  for (let i = 0; i < rows.length; i++) {
    if (homeDetailHasFinitePrice(rows[i], priceKey)) n++;
  }
  return n;
}

/**
 * Median days between this market's recent price observations for `priceKey` —
 * its publish rhythm — or null when there are too few points to judge. Dedupes
 * to one observation per day and uses only the recent tail, so old yearly
 * seed/backfill rows don't inflate the gap for a market that now prints weekly.
 */
function homeDetailSeriesCadenceDays(seriesAsc, priceKey) {
  const key = String(priceKey || '').trim();
  if (!key || !Array.isArray(seriesAsc) || !seriesAsc.length) return null;
  let rows;
  try {
    rows = typeof rowsWithinSheetPublishWindow === 'function'
      ? rowsWithinSheetPublishWindow(seriesAsc)
      : seriesAsc;
  } catch (_) {
    rows = seriesAsc;
  }
  const days = [];
  const seen = Object.create(null);
  for (let i = 0; i < rows.length; i++) {
    const t = parseRowDateMs(rows[i] && rows[i].date);
    if (!Number.isFinite(t) || !homeDetailHasFinitePrice(rows[i], key)) continue;
    const d = Math.floor(t / 86400000);
    if (seen[d]) continue;
    seen[d] = 1;
    days.push(d);
  }
  days.sort(function (a, b) { return a - b; });
  if (days.length < 3) return null;
  const gaps = [];
  for (let i = 1; i < days.length; i++) {
    const g = days[i] - days[i - 1];
    if (g > 0) gaps.push(g);
  }
  if (gaps.length < 2) return null;
  const recent = gaps.slice(-6).sort(function (a, b) { return a - b; });
  const mid = recent.length >> 1;
  const median = recent.length % 2 ? recent[mid] : (recent[mid - 1] + recent[mid]) / 2;
  return median > 0 ? median : null;
}

/**
 * Timeline ranges to actually show: the structurally-allowed set (1W/1M/1Y +
 * span-gated 5Y) minus (a) any short range with nothing to plot and (b) any
 * range whose lookback is shorter than the market's own publish cadence — a 1W
 * tab on a market that only prints monthly is a lone dot, not a chart, so a
 * quarterly market opens straight on 1Y and Samoa (twice a year) on 1Y/5Y.
 * The range windows are nested, so trimmed ranges are always the shortest.
 * Fallbacks keep a card from ever ending up with zero tabs: if the cadence gate
 * empties the set, the data-only set is kept; if that is empty too (nothing to
 * plot at all), the full structural set is kept.
 */
function homeDetailVisibleTimelineRanges(countryId, seriesAsc, priceKey) {
  const structural = homeDetailAllowedTimelineRanges(countryId);
  const series = seriesAsc || _homeDetailActiveSeriesAsc;
  const key = priceKey != null
    ? priceKey
    : (_homeDetailActiveRow ? homeDetailResolveSelectedKey(_homeDetailActiveRow) : null);
  if (!key || !Array.isArray(series) || !series.length) return structural;
  const withData = structural.filter(function (r) {
    return homeDetailRangeFiniteCount(series, key, homeDetailRangeLookbackDays(r)) > 0;
  });
  if (!withData.length) return structural;
  const cadence = homeDetailSeriesCadenceDays(series, key);
  if (cadence == null) return withData;
  const cadenceFit = withData.filter(function (r) {
    return homeDetailRangeLookbackDays(r) >= cadence;
  });
  return cadenceFit.length ? cadenceFit : withData;
}

/* ---------------------------------------------------------------------------
   Forecast model (crude-led pass-through)
   assets/forecast-model.json is generated by scripts/backtest-forecast.mjs: a
   walk-forward backtest per country × canonical fuel, emitted only where a
   model beat naive persistence on direction. Entries are keyed "ISO2|CANON".
--------------------------------------------------------------------------- */

/** Map a sheet fuel key to the backtester's canonical key, conservatively. */
function homeForecastCanonKey(selectedKey) {
  const k = String(selectedKey || '').toLowerCase();
  if (!k) return null;
  if (/9[78]/.test(k)) return 'RON97';
  if (/95/.test(k)) return 'RON95';
  if (k === 'diesel') return 'diesel';
  return null;
}

/* ---------------------------------------------------------------------------
   My Garage — the price as money
   A garage of up to 6 vehicles (name, optional model/plate, tank litres)
   lives in Settings → My Garage. The market card costs the vehicle picked
   FOR THAT MARKET (chips when 2+ cars). No global "active" vehicle.
   No cars → nothing. (Legacy `consumption` on saved cars is ignored.)
--------------------------------------------------------------------------- */

const PPX_CARS_KEY = 'ppx:cars';
const PPX_CAR_BY_COUNTRY_KEY = 'ppx:carByCountry';
/** Legacy global pick — read as fallback only; new writes go per-country. */
const PPX_CAR_ACTIVE_KEY = 'ppx:carActive';
const PPX_CARS_MAX = 6;
const PPX_CAR_NAME_MAX = 24;
const PPX_CAR_MODEL_MAX = 40;
const PPX_CAR_PLATE_MAX = 20;
/** Practical body styles for My Garage (no existing taxonomy in repo). */
const PPX_CAR_TYPES = ['car', 'suv', 'hatchback', 'pickup', 'van', 'motorcycle', 'other'];
const PPX_CAR_TYPE_DEFAULT = 'car';
const PPX_CAR_TYPE_I18N = {
  car: 'garage.typeCar',
  suv: 'garage.typeSuv',
  hatchback: 'garage.typeHatchback',
  pickup: 'garage.typePickup',
  van: 'garage.typeVan',
  motorcycle: 'garage.typeMotorcycle',
  other: 'garage.typeOther',
};
/** Petrol families a vehicle runs on — gates which grade card it appears on.
    The price feed only carries these two families (RON/gasoline grades vs
    diesel), so LPG/EV aren't offered: a car set to one would never match. */
const PPX_CAR_FUELS = ['petrol', 'diesel'];
const PPX_CAR_FUEL_I18N = {
  petrol: 'garage.fuelPetrol',
  diesel: 'garage.fuelDiesel',
};
const PPX_CAR_FUEL_FALLBACK = { petrol: 'Petrol', diesel: 'Diesel' };

function ppxCarNewId() {
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function ppxCarNormalizeType(raw) {
  const t = String(raw || '').trim().toLowerCase();
  return PPX_CAR_TYPES.indexOf(t) >= 0 ? t : PPX_CAR_TYPE_DEFAULT;
}

/** Localized label for a stored vehicle type id. */
function ppxCarTypeLabel(type) {
  const t = typeof window.ppxT === 'function' ? window.ppxT : function (k) { return k; };
  const id = ppxCarNormalizeType(type);
  const key = PPX_CAR_TYPE_I18N[id] || PPX_CAR_TYPE_I18N[PPX_CAR_TYPE_DEFAULT];
  const s = t(key);
  return s === key ? id : s;
}

/** Clean a stored petrol-family list to known ids, deduped, in canonical order.
    Empty (nothing chosen) is legal and means "no filter": the vehicle shows on
    every grade card, which is also how pre-feature saved cars behave. */
function ppxCarNormalizeFuels(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = Object.create(null);
  for (let i = 0; i < raw.length; i++) {
    const f = String(raw[i] || '').trim().toLowerCase();
    if (PPX_CAR_FUELS.indexOf(f) >= 0) seen[f] = 1;
  }
  return PPX_CAR_FUELS.filter(function (f) { return seen[f]; });
}

/** Localized label for a petrol-family id. */
function ppxCarFuelLabel(fuel) {
  const t = typeof window.ppxT === 'function' ? window.ppxT : function (k) { return k; };
  const id = String(fuel || '').trim().toLowerCase();
  const key = PPX_CAR_FUEL_I18N[id];
  if (!key) return id;
  const s = t(key);
  return s === key ? (PPX_CAR_FUEL_FALLBACK[id] || id) : s;
}

/**
 * Vehicle-type glyphs (reicon.dev, recoloured to currentColor). Keyed by the
 * stored garage type; hatchback / other reuse the plain car. Filled 24px art.
 */
const PPX_CAR_TYPE_ICON_INNER = {
  car:
    '<path d="M10 12.75C9.58579 12.75 9.25 13.0858 9.25 13.5C9.25 13.9142 9.58579 14.25 10 14.25H14C14.4142 14.25 14.75 13.9142 14.75 13.5C14.75 13.0858 14.4142 12.75 14 12.75H10Z" fill="currentColor"/><path d="M5 13.5C5 12.9477 5.44772 12.5 6 12.5C6.55229 12.5 7.0001 12.9477 7.0001 13.5C7.0001 14.0523 6.55239 14.5 6.0001 14.5C5.44782 14.5 5 14.0523 5 13.5Z" fill="currentColor"/><path d="M18 12.5C17.4477 12.5 17 12.9477 17 13.5C17 14.0523 17.4477 14.5 18 14.5C18.5523 14.5 19.0001 14.0523 19.0001 13.5C19.0001 12.9477 18.5523 12.5 18 12.5Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M2.84256 9.10064L3.29277 7.75H2C1.58579 7.75 1.25 7.41421 1.25 7C1.25 6.58579 1.58579 6.25 2 6.25H3.79277L3.92091 5.86542C4.205 5.01133 4.41169 4.38994 4.80879 3.91509C5.15782 3.49771 5.60606 3.17464 6.11239 2.9755C6.68845 2.74894 7.34332 2.74936 8.24341 2.74993H15.7566C16.6567 2.74936 17.3116 2.74894 17.8876 2.9755C18.394 3.17464 18.8422 3.49771 19.1912 3.91509C19.5883 4.38994 19.795 5.01134 20.0791 5.86542L20.2073 6.25H22C22.4142 6.25 22.75 6.58579 22.75 7C22.75 7.41421 22.4142 7.75 22 7.75H20.7073L21.1575 9.10066C21.7011 9.38946 22.1432 9.83879 22.423 10.388C22.6085 10.752 22.6824 11.1396 22.7169 11.5611C22.75 11.967 22.75 12.4653 22.75 13.069V13.931C22.75 14.5347 22.75 15.033 22.7169 15.4389C22.6824 15.8604 22.6085 16.248 22.423 16.612C22.2536 16.9444 22.0248 17.2403 21.75 17.4861V19.75C21.75 20.5784 21.0784 21.25 20.25 21.25H18.75C17.9216 21.25 17.25 20.5784 17.25 19.75V18.25H6.75V19.75C6.75 20.5784 6.07843 21.25 5.25 21.25H3.75C2.92157 21.25 2.25 20.5784 2.25 19.75V17.4861C1.97519 17.2403 1.74638 16.9444 1.57698 16.612C1.39151 16.248 1.31759 15.8604 1.28315 15.4389C1.24998 15.033 1.24999 14.5347 1.25 13.931V13.069C1.24999 12.4653 1.24998 11.967 1.28315 11.5611C1.31759 11.1396 1.39151 10.752 1.57698 10.388C1.85684 9.83878 2.2989 9.38945 2.84256 9.10064ZM6.6614 4.37142C6.9381 4.2626 7.28233 4.24999 8.38305 4.24999H15.617C16.7177 4.24999 17.0619 4.2626 17.3386 4.37142C17.6113 4.47865 17.8526 4.65261 18.0406 4.87735C18.2313 5.10544 18.3521 5.42802 18.7002 6.47225L19.4623 8.7586C19.4244 8.75753 19.3857 8.75659 19.3464 8.75576C19.1106 8.75081 18.8505 8.75011 18.5648 8.75001L5.31858 8.75009C5.10525 8.75035 4.90685 8.75126 4.72276 8.75444C4.65939 8.75554 4.59771 8.7569 4.53771 8.75861L5.29983 6.47225C5.64791 5.42802 5.76872 5.10544 5.95946 4.87735C6.1474 4.65261 6.38876 4.47865 6.6614 4.37142ZM19.8167 16.7218C19.4792 16.7494 19.0424 16.75 18.4 16.75H5.6C4.95757 16.75 4.52085 16.7494 4.18328 16.7218C3.85447 16.695 3.68631 16.6463 3.56902 16.5865C3.28677 16.4427 3.0573 16.2132 2.91349 15.931C2.85372 15.8137 2.80503 15.6455 2.77816 15.3167C2.75058 14.9792 2.75 14.5424 2.75 13.9V13.1C2.75 12.4576 2.75058 12.0208 2.77816 11.6833C2.80503 11.3545 2.85372 11.1863 2.91349 11.069C3.0573 10.7868 3.28677 10.5573 3.56902 10.4135C3.60191 10.3967 3.63881 10.3808 3.68213 10.3661L3.68735 10.3643C3.7094 10.3569 3.73293 10.3499 3.75826 10.3431C3.83097 10.3238 3.91943 10.3071 4.03067 10.2935C4.11676 10.283 4.21648 10.2745 4.33336 10.268C4.43528 10.2624 4.5452 10.2585 4.66529 10.2558C4.92105 10.2502 5.22559 10.25 5.6 10.25H18.4C18.7429 10.25 19.0272 10.2502 19.2691 10.2545C19.3299 10.2556 19.3882 10.257 19.4442 10.2587C19.5226 10.2611 19.5966 10.2641 19.6667 10.268C19.763 10.2733 19.8476 10.2801 19.9225 10.2881C20.183 10.3162 20.327 10.3605 20.431 10.4135C20.7132 10.5573 20.9427 10.7868 21.0865 11.069C21.1463 11.1863 21.195 11.3545 21.2218 11.6833C21.2494 12.0208 21.25 12.4576 21.25 13.1V13.9C21.25 14.5424 21.2494 14.9792 21.2218 15.3167C21.195 15.6455 21.1463 15.8137 21.0865 15.931C20.9427 16.2132 20.7132 16.4427 20.431 16.5865C20.3137 16.6463 20.1455 16.695 19.8167 16.7218ZM3.75 18.246V19.75H5.25V18.25L4.55821 18.25C4.26511 18.25 3.99624 18.25 3.75 18.246ZM19.4427 18.25L18.75 18.25V19.75H20.25V18.246C20.004 18.25 19.7354 18.25 19.4427 18.25Z" fill="currentColor"/>',
  suv:
    '<path d="M15.51 2.82996H8.49C6 2.82996 5.45 4.06996 5.13 5.58996L4 11H20L18.87 5.58996C18.55 4.06996 18 2.82996 15.51 2.82996Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M21.99 19.82C22.1 20.99 21.16 22 19.96 22H18.08C17 22 16.85 21.54 16.66 20.97L16.46 20.37C16.18 19.55 16 19 14.56 19H9.43998C7.99998 19 7.78998 19.62 7.53998 20.37L7.33998 20.97C7.14998 21.54 6.99998 22 5.91998 22H4.03998C2.83998 22 1.89998 20.99 2.00998 19.82L2.56998 13.73C2.70998 12.23 2.99998 11 5.61998 11H18.38C21 11 21.29 12.23 21.43 13.73L21.99 19.82Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 8H3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 8H20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3V5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.5 5H13.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 15H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 15H18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  van:
    '<path fill-rule="evenodd" clip-rule="evenodd" d="M1.25 5.5C1.25 3.70508 2.70507 2.25 4.5 2.25H12.5C14.2949 2.25 15.75 3.70507 15.75 5.5V5.75H18.5341C19.4165 5.75 20.2173 6.26571 20.5825 7.06894L22.6828 11.6896C22.7271 11.7871 22.75 11.8929 22.75 12V16.5C22.75 17.7426 21.7426 18.75 20.5 18.75H19.7388C19.7462 18.8323 19.75 18.9157 19.75 19C19.75 20.5188 18.5188 21.75 17 21.75C15.4812 21.75 14.25 20.5188 14.25 19C14.25 18.9157 14.2538 18.8323 14.2612 18.75H9.73879C9.74621 18.8323 9.75 18.9157 9.75 19C9.75 20.5188 8.51878 21.75 7 21.75C5.48122 21.75 4.25 20.5188 4.25 19C4.25 18.9157 4.25379 18.8323 4.26121 18.75H3.5C2.25736 18.75 1.25 17.7426 1.25 16.5V5.5ZM4.87858 17.25C5.38298 16.6392 6.14603 16.25 7 16.25C7.85397 16.25 8.61702 16.6392 9.12142 17.25H14.25V5.5C14.25 4.5335 13.4665 3.75 12.5 3.75H4.5C3.5335 3.75 2.75 4.5335 2.75 5.5V16.5C2.75 16.9142 3.08579 17.25 3.5 17.25H4.87858ZM15.75 7.25V11.25H20.8352L19.2169 7.68965C19.0952 7.4219 18.8282 7.25 18.5341 7.25H15.75ZM21.25 12.75H15.75V16.5499C16.125 16.3581 16.5499 16.25 17 16.25C17.854 16.25 18.617 16.6392 19.1214 17.25H20.5C20.9142 17.25 21.25 16.9142 21.25 16.5V12.75ZM7 17.75C6.30964 17.75 5.75 18.3096 5.75 19C5.75 19.6904 6.30964 20.25 7 20.25C7.69036 20.25 8.25 19.6904 8.25 19C8.25 18.3096 7.69036 17.75 7 17.75ZM17 17.75C16.3096 17.75 15.75 18.3096 15.75 19C15.75 19.6904 16.3096 20.25 17 20.25C17.6904 20.25 18.25 19.6904 18.25 19C18.25 18.3096 17.6904 17.75 17 17.75Z" fill="currentColor"/>',
  pickup:
    '<path d="M15 2V12C15 13.1 14.1 14 13 14H2V6C2 3.79 3.79 2 6 2H15Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 14V17C22 18.66 20.66 20 19 20H18C18 18.9 17.1 18 16 18C14.9 18 14 18.9 14 20H10C10 18.9 9.1 18 8 18C6.9 18 6 18.9 6 20H5C3.34 20 2 18.66 2 17V14H13C14.1 14 15 13.1 15 12V5H16.84C17.56 5 18.22 5.39001 18.58 6.01001L20.29 9H19C18.45 9 18 9.45 18 10V13C18 13.55 18.45 14 19 14H22Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 22C9.10457 22 10 21.1046 10 20C10 18.8954 9.10457 18 8 18C6.89543 18 6 18.8954 6 20C6 21.1046 6.89543 22 8 22Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 22C17.1046 22 18 21.1046 18 20C18 18.8954 17.1046 18 16 18C14.8954 18 14 18.8954 14 20C14 21.1046 14.8954 22 16 22Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 12V14H19C18.45 14 18 13.55 18 13V10C18 9.45 18.45 9 19 9H20.29L22 12Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  motorcycle:
    '<path fill-rule="evenodd" clip-rule="evenodd" d="M13.8643 5.78336C13.5506 5.75093 13.1447 5.75 12.5279 5.75H12C11.5858 5.75 11.25 5.41422 11.25 5C11.25 4.58579 11.5858 4.25 12 4.25L12.5648 4.25C13.1347 4.24998 13.6187 4.24997 14.0186 4.29132C14.4444 4.33534 14.8379 4.43094 15.2097 4.66071C15.5815 4.89048 15.843 5.19971 16.0728 5.56088C16.2754 5.87933 16.4785 6.2803 16.7135 6.75L17.8682 6.75C18.1521 6.74998 18.4127 6.74996 18.6298 6.76947C18.8645 6.79055 19.1203 6.83898 19.3679 6.98039C19.6395 7.13549 19.8645 7.36052 20.0196 7.63209C20.161 7.87968 20.2095 8.13549 20.2306 8.37017C20.2501 8.58733 20.25 8.84795 20.25 9.13178V9.16072L20.2501 9.22526C20.2507 9.48503 20.2514 9.76315 20.167 10.0271C20.1106 10.2039 20.0263 10.3706 19.9175 10.521C19.755 10.7454 19.5307 10.9098 19.3212 11.0634L19.2691 11.1016L18.9916 11.3061L19.4787 12.2803C21.3237 12.5153 22.75 14.0911 22.75 16C22.75 18.0711 21.0711 19.75 19 19.75C17.1858 19.75 15.6725 18.4617 15.325 16.75H10.175C9.82755 18.4617 8.31423 19.75 6.50002 19.75C4.68264 19.75 3.16722 18.4572 2.82323 16.7411C1.98372 16.6561 1.32191 15.9823 1.25541 15.1373C1.24992 15.0675 1.24996 14.992 1.25001 14.9193L1.25002 14.9L1.25001 14.8619C1.24999 14.5269 1.24998 14.3138 1.26466 14.1273C1.44798 11.798 3.29805 9.94796 5.62733 9.76464C5.81382 9.74997 6.02687 9.74998 6.36191 9.75L6.40002 9.75L7.05201 9.75C7.95049 9.74997 8.69971 9.74995 9.29449 9.82991C9.92229 9.91432 10.4891 10.1 10.9446 10.5555C11.4 11.0109 11.5857 11.5777 11.6701 12.2055C11.7501 12.8003 11.75 13.5495 11.75 14.448L11.75 15.25H15.325C15.5973 13.9089 16.5851 12.8277 17.8727 12.4224L15.4348 7.54656C15.1589 6.99487 14.9766 6.6322 14.8073 6.36612C14.6473 6.1147 14.5326 6.00562 14.4211 5.93669C14.3096 5.86776 14.1608 5.81401 13.8643 5.78336ZM10.25 15.25V14.5C10.25 13.536 10.2484 12.8884 10.1835 12.4054C10.1214 11.9439 10.0142 11.7464 9.8839 11.6161C9.75358 11.4858 9.55609 11.3786 9.09462 11.3165C8.61159 11.2516 7.96403 11.25 7.00002 11.25H6.40002C6.01431 11.25 5.86492 11.2506 5.74502 11.26C4.1513 11.3854 2.88546 12.6513 2.76003 14.245C2.7506 14.3649 2.75002 14.5143 2.75002 14.9C2.75002 14.9485 2.75003 14.9773 2.75033 14.9991C2.76033 15.121 2.879 15.2397 3.00093 15.2497L10.25 15.25ZM4.37804 16.75C4.68692 17.6239 5.52035 18.25 6.50002 18.25C7.47968 18.25 8.31311 17.6239 8.62199 16.75H4.37804ZM16.75 16C16.75 14.7574 17.7574 13.75 19 13.75C20.2427 13.75 21.25 14.7574 21.25 16C21.25 17.2426 20.2427 18.25 19 18.25C17.7574 18.25 16.75 17.2426 16.75 16ZM18.3108 9.94453L18.3795 9.89396C18.5178 9.79207 18.5955 9.73441 18.6517 9.68765C18.6864 9.65883 18.6993 9.645 18.7026 9.64114C18.7181 9.61969 18.7301 9.59591 18.7382 9.5707C18.7362 9.57695 18.7416 9.56642 18.7454 9.50229C18.7497 9.42932 18.75 9.3325 18.75 9.16072C18.75 8.83832 18.7493 8.64622 18.7366 8.50439C18.7289 8.41867 18.7188 8.38291 18.7154 8.3731C18.6939 8.33658 18.6634 8.30612 18.6269 8.2846C18.6171 8.28121 18.5813 8.27115 18.4956 8.26345C18.3538 8.25071 18.1617 8.25 17.8393 8.25H17.4635L18.3108 9.94453Z" fill="currentColor"/>',
};

/** Full inline SVG for a vehicle type — falls back to the plain car glyph. */
function ppxCarTypeIconSvg(type) {
  const id = ppxCarNormalizeType(type);
  const inner = PPX_CAR_TYPE_ICON_INNER[id] || PPX_CAR_TYPE_ICON_INNER.car;
  return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + inner + '</svg>';
}

/** Capitalise the first letter of each word; leave existing caps (e.g. BMW, GT-R) intact. */
function ppxTitleCaseWords(s) {
  return String(s || '').replace(/(^|\s)([a-z])/g, function (m, sp, ch) {
    return sp + ch.toUpperCase();
  });
}

function ppxCarNormalize(c) {
  if (!c || typeof c !== 'object') return null;
  const tank = parseFloat(c.tank);
  if (!Number.isFinite(tank) || tank <= 0 || tank > 400) return null;
  const cons = parseFloat(c.consumption);
  return {
    id: String(c.id || ppxCarNewId()),
    name: String(c.name || '').slice(0, PPX_CAR_NAME_MAX),
    model: ppxTitleCaseWords(String(c.model || '').slice(0, PPX_CAR_MODEL_MAX)),
    plate: String(c.plate || '').slice(0, PPX_CAR_PLATE_MAX).toUpperCase(),
    type: ppxCarNormalizeType(c.type),
    fuels: ppxCarNormalizeFuels(c.fuels),
    tank: tank,
    consumption: Number.isFinite(cons) && cons > 0 && cons <= 60 ? cons : null,
  };
}

/**
 * The garage. Migrates the original single-car keys (ppx:tank / ppx:consumption)
 * into a one-car list on first read, then removes them so there is exactly one
 * source of truth.
 */
function ppxCarsList() {
  try {
    const raw = localStorage.getItem(PPX_CARS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(ppxCarNormalize).filter(Boolean).slice(0, PPX_CARS_MAX);
      }
    }
    const legacy = ppxCarNormalize({
      name: '',
      tank: localStorage.getItem('ppx:tank'),
      consumption: localStorage.getItem('ppx:consumption'),
    });
    if (legacy) {
      ppxCarsSave([legacy]);
      localStorage.removeItem('ppx:tank');
      localStorage.removeItem('ppx:consumption');
      return [legacy];
    }
  } catch (_) {}
  return [];
}

function ppxCarsSave(list) {
  try {
    const clean = (list || []).map(ppxCarNormalize).filter(Boolean).slice(0, PPX_CARS_MAX);
    if (clean.length) localStorage.setItem(PPX_CARS_KEY, JSON.stringify(clean));
    else localStorage.removeItem(PPX_CARS_KEY);
    const ids = {};
    clean.forEach(function (c) { ids[c.id] = true; });
    /* Drop dangling legacy active id. */
    const active = localStorage.getItem(PPX_CAR_ACTIVE_KEY);
    if (active && !ids[active]) localStorage.removeItem(PPX_CAR_ACTIVE_KEY);
    /* Prune per-country picks that point at deleted cars. */
    const map = ppxCarByCountryMap();
    let dirty = false;
    Object.keys(map).forEach(function (k) {
      if (!ids[map[k]]) {
        delete map[k];
        dirty = true;
      }
    });
    if (dirty) {
      if (Object.keys(map).length) localStorage.setItem(PPX_CAR_BY_COUNTRY_KEY, JSON.stringify(map));
      else localStorage.removeItem(PPX_CAR_BY_COUNTRY_KEY);
    }
    /* Fill-up logs belong to a vehicle — drop any that outlive their car. */
    try { ppxFillsPrune(ids); } catch (_) {}
  } catch (_) {}
}

/* ---------------------------------------------------------------------------
   Fill-up log (feature B4).

   Per-vehicle fuel entries — date, odometer, litres, unit price, station — kept
   in localStorage (`ppx:fills`, keyed by car id), no account. The seed of the
   fleet product: this is the data a Fleet dashboard turns into per-vehicle cost
   and consumption. Declared top-level so it's window-global, like the car
   helpers, for app-settings.js to call.
--------------------------------------------------------------------------- */
const PPX_FILLS_KEY = 'ppx:fills';
const PPX_FILLS_MAX_PER_CAR = 300;
const PPX_FILL_STATION_MAX = 40;

function ppxFillNewId() {
  return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function ppxFillNormalize(f) {
  if (!f || typeof f !== 'object') return null;
  const litres = parseFloat(f.litres);
  if (!Number.isFinite(litres) || litres <= 0 || litres > 5000) return null;
  const price = parseFloat(f.price);
  const odo = parseFloat(f.odometer);
  const date = /^\d{4}-\d{2}-\d{2}/.test(String(f.date || ''))
    ? String(f.date).slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  return {
    id: String(f.id || ppxFillNewId()),
    date: date,
    odometer: Number.isFinite(odo) && odo >= 0 && odo < 1e8 ? odo : null,
    litres: litres,
    price: Number.isFinite(price) && price >= 0 ? price : null,
    station: String(f.station || '').slice(0, PPX_FILL_STATION_MAX),
  };
}

function ppxFillsReadAll() {
  try {
    const raw = localStorage.getItem(PPX_FILLS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return {};
}

function ppxFillsWriteAll(map) {
  try {
    const keys = Object.keys(map || {});
    if (keys.length) localStorage.setItem(PPX_FILLS_KEY, JSON.stringify(map));
    else localStorage.removeItem(PPX_FILLS_KEY);
  } catch (_) {}
}

/** A car's fills, newest first. */
function ppxFillsList(carId) {
  if (!carId) return [];
  const all = ppxFillsReadAll();
  const arr = Array.isArray(all[carId]) ? all[carId] : [];
  return arr
    .map(ppxFillNormalize)
    .filter(Boolean)
    .sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      /* Same day: higher odometer is the later fill. */
      return (b.odometer || 0) - (a.odometer || 0);
    });
}

function ppxFillAdd(carId, fill) {
  if (!carId) return null;
  const f = ppxFillNormalize(fill);
  if (!f) return null;
  const all = ppxFillsReadAll();
  const arr = Array.isArray(all[carId]) ? all[carId].map(ppxFillNormalize).filter(Boolean) : [];
  arr.push(f);
  all[carId] = arr.slice(-PPX_FILLS_MAX_PER_CAR);
  ppxFillsWriteAll(all);
  return f;
}

function ppxFillDelete(carId, fillId) {
  if (!carId || !fillId) return;
  const all = ppxFillsReadAll();
  if (!Array.isArray(all[carId])) return;
  all[carId] = all[carId].map(ppxFillNormalize).filter(Boolean).filter(function (f) { return f.id !== fillId; });
  if (!all[carId].length) delete all[carId];
  ppxFillsWriteAll(all);
}

/** Drop fills for cars no longer in the garage. `validIds` is a {id: true} set. */
function ppxFillsPrune(validIds) {
  const all = ppxFillsReadAll();
  let dirty = false;
  Object.keys(all).forEach(function (carId) {
    if (!validIds || !validIds[carId]) { delete all[carId]; dirty = true; }
  });
  if (dirty) ppxFillsWriteAll(all);
}

/**
 * Display stats for a car's log: each fill with its computed tank-to-tank
 * consumption (L/100km, from the odometer distance since the previous fill) and
 * total cost, plus this-month spend and an average consumption. Pure.
 */
function ppxFillStats(carId) {
  const fills = ppxFillsList(carId); // newest first
  const asc = fills.slice().reverse(); // oldest first, for distance deltas
  const byId = {};
  for (let i = 0; i < asc.length; i++) {
    const cur = asc[i];
    const prev = i > 0 ? asc[i - 1] : null;
    let l100 = null;
    if (
      prev &&
      Number.isFinite(cur.odometer) &&
      Number.isFinite(prev.odometer) &&
      cur.odometer > prev.odometer
    ) {
      const dist = cur.odometer - prev.odometer;
      if (dist > 0) l100 = (cur.litres / dist) * 100;
    }
    byId[cur.id] = {
      l100: l100,
      total: cur.price != null ? cur.litres * cur.price : null,
      distance: prev && Number.isFinite(cur.odometer) && Number.isFinite(prev.odometer) ? cur.odometer - prev.odometer : null,
    };
  }
  const now = new Date();
  const ym = now.toISOString().slice(0, 7);
  let monthSpend = 0;
  let monthHas = false;
  let l100Sum = 0;
  let l100N = 0;
  fills.forEach(function (f) {
    const s = byId[f.id];
    if (f.date.slice(0, 7) === ym && s.total != null) { monthSpend += s.total; monthHas = true; }
    if (Number.isFinite(s.l100)) { l100Sum += s.l100; l100N += 1; }
  });
  return {
    fills: fills.map(function (f) { return Object.assign({}, f, byId[f.id]); }),
    monthSpend: monthHas ? monthSpend : null,
    avgL100: l100N ? l100Sum / l100N : null,
    count: fills.length,
  };
}

function ppxCarByCountryMap() {
  try {
    const raw = localStorage.getItem(PPX_CAR_BY_COUNTRY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return {};
}

/**
 * The car a market card costs — per-country pick, else legacy global
 * ppx:carActive (migration), else the first garage vehicle.
 */
function ppxCarForCountry(countryId) {
  const list = ppxCarsList();
  if (!list.length) return null;
  try {
    const key = countryId != null ? String(countryId) : '';
    if (key) {
      const map = ppxCarByCountryMap();
      const id = map[key];
      if (id) {
        const hit = list.find((c) => c.id === id);
        if (hit) return hit;
      }
    }
    const legacy = localStorage.getItem(PPX_CAR_ACTIVE_KEY);
    if (legacy) {
      const hit = list.find((c) => c.id === legacy);
      if (hit) return hit;
    }
  } catch (_) {}
  return list[0];
}

function ppxSetCarForCountry(countryId, carId) {
  if (countryId == null) return;
  try {
    const map = ppxCarByCountryMap();
    const key = String(countryId);
    if (carId) map[key] = String(carId);
    else delete map[key];
    if (Object.keys(map).length) localStorage.setItem(PPX_CAR_BY_COUNTRY_KEY, JSON.stringify(map));
    else localStorage.removeItem(PPX_CAR_BY_COUNTRY_KEY);
  } catch (_) {}
}

/** @deprecated Prefer ppxCarForCountry — no global "active" vehicle any more. */
function ppxActiveCar() {
  return ppxCarForCountry(null);
}

/** Display name, falling back to "Car 1" / "Car 2" by position. */
function ppxCarLabel(car, index) {
  const t = typeof window.ppxT === 'function' ? window.ppxT : function (k, v) { return k; };
  const name = car && car.name ? String(car.name).trim() : '';
  if (name) return name;
  return t('settings.carN', { n: String((index != null ? index : 0) + 1) });
}

/**
 * Subtitle for garage / My Car. Default: model · plate.
 * Pass `{ includeType: true }` for type · model · plate (garage list cards).
 */
function ppxCarSubtitle(car, opts) {
  if (!car) return '';
  const parts = [];
  if (opts && opts.includeType) {
    const typeLbl = ppxCarTypeLabel(car.type);
    if (typeLbl) parts.push(typeLbl);
  }
  const model = String(car.model || '').trim();
  const plate = String(car.plate || '').trim();
  if (model) parts.push(model);
  if (plate) parts.push(plate);
  return parts.join(' · ');
}

/**
 * Chip label: nickname, plus plate (or model) when two cars share the same
 * display name so the market-card pick stays unambiguous.
 */
function ppxCarChipLabel(car, index, cars) {
  const base = ppxCarLabel(car, index);
  if (!Array.isArray(cars) || cars.length < 2) return base;
  let dupes = 0;
  for (let i = 0; i < cars.length; i++) {
    if (ppxCarLabel(cars[i], i) === base) dupes++;
    if (dupes > 1) break;
  }
  if (dupes < 2) return base;
  const plate = car && car.plate ? String(car.plate).trim() : '';
  if (plate) return base + ' · ' + plate;
  const model = car && car.model ? String(car.model).trim() : '';
  if (model) return base + ' · ' + model;
  return base;
}

/**
 * Per-LITRE price of the active fuel in the active display currency.
 *
 * Deliberately NOT usdInfo.usdMult: for the US (cid 840) that multiplier
 * carries the per-gallon display convention (× 3.785), and tank maths must be
 * per litre everywhere. App storage for the US is USD/L; only the display
 * layer shows gallons.
 */
function homeCarPerLitrePrice(rawVal, countryId, displaySpec, usdInfo) {
  const x = parseFloat(String(rawVal == null ? '' : rawVal).replace(/,/g, '').trim());
  if (!Number.isFinite(x) || x <= 0) return null;
  if (usdInfo && usdInfo.usdMode) {
    const storage = countryId != null ? homeSheetStorageCurrency(countryId) : null;
    const m = ppxDisplayMult(storage);
    return m != null ? x * m : null;
  }
  const sym = displaySpec && displaySpec.sym ? displaySpec.sym : null;
  return countryId != null ? homeConvertStoragePrice(x, countryId, sym) : x;
}

function homeCarFmtMoney(x, usdInfo, displaySpec) {
  if (usdInfo && usdInfo.usdMode) return ppxDisplayAmount(x, 2);
  const sym = displaySpec && displaySpec.sym ? displaySpec.sym : '';
  return (sym ? sym + ' ' : '') + formatCurrencyNumber(x, sym, 2, 2);
}

/**
 * Tank capacity for the Full Tank label. Storage is always litres; display
 * follows the same L/gal preference as prices for this market.
 * Returns { n, unit } e.g. { n: '50', unit: 'L' } or { n: '13.2', unit: 'gal' }.
 */
function homeCarFmtTankVolume(litres, countryId) {
  const L = parseFloat(litres);
  if (!Number.isFinite(L) || L <= 0) return { n: '', unit: 'L' };
  const useGal =
    typeof ppxCountryUsesUsdPerGallon === 'function' &&
    ppxCountryUsesUsdPerGallon(countryId);
  let n = L;
  let unit = 'L';
  if (useGal) {
    const gal =
      typeof ppxUsGallonLiters === 'function' ? ppxUsGallonLiters() : 3.785411784;
    n = L / (gal > 0 ? gal : 3.785411784);
    unit = 'gal';
  }
  const rounded = Math.round(n * 10) / 10;
  const text =
    Math.abs(rounded - Math.round(rounded)) < 1e-9
      ? String(Math.round(rounded))
      : rounded.toFixed(1);
  return { n: text, unit: unit };
}

/**
 * Cost metrics for one garage vehicle on the country-sheet My Car list.
 * Pass `car` to cost a specific vehicle; otherwise uses the per-country pick.
 * Returns { car, fullTank } or null when the row cannot be costed.
 */
/**
 * Petrol family ('petrol' | 'diesel') for a sheet price key in this row, or
 * null when it can't be told. Diesel-family presets are matched first (so
 * premium diesel and Malaysia's BUDI diesel count as diesel), then a key-name
 * fallback; everything else — RON grades, regular/premium, E85 — is petrol.
 */
function ppxFuelFamilyForKey(row, key) {
  const k = String(key || '').trim().toLowerCase();
  if (!k) return null;
  try {
    if (typeof homeFuelMetaForRow === 'function') {
      const diesel = ['diesel', 'premium_diesel', 'my_budiesel'];
      for (let i = 0; i < diesel.length; i++) {
        const m = homeFuelMetaForRow(row, diesel[i]);
        if (m && m.key && m.key !== '__none__' && String(m.key).toLowerCase() === k) return 'diesel';
      }
      const petrol = ['entry', 'mid', 'premium', 'my_budi95'];
      for (let i = 0; i < petrol.length; i++) {
        const m = homeFuelMetaForRow(row, petrol[i]);
        if (m && m.key && m.key !== '__none__' && String(m.key).toLowerCase() === k) return 'petrol';
      }
    }
  } catch (_) {}
  if (k.indexOf('diesel') >= 0 || k.indexOf('gasoil') >= 0) return 'diesel';
  return 'petrol';
}

/** Does this vehicle run on the given petrol family? An unknown family or an
    empty fuels list (no choice made) always matches — no filtering. */
function ppxCarMatchesFuelFamily(car, family) {
  if (!family) return true;
  const fuels = car && Array.isArray(car.fuels) ? car.fuels : [];
  if (!fuels.length) return true;
  return fuels.indexOf(family) >= 0;
}

function buildMyCarCosts(rSel, displaySpec, usdInfo, row, carOpt) {
  try {
    const car = carOpt || (row ? ppxCarForCountry(row.countryId) : null);
    if (!car || !rSel || !row) return null;
    const key = homeDetailResolveSelectedKey(row);
    if (!key) return null;
    const perL = homeCarPerLitrePrice(rSel[key], row.countryId, displaySpec, usdInfo);
    if (perL == null || !Number.isFinite(perL) || perL <= 0) return null;
    const t = typeof window.ppxT === 'function' ? window.ppxT : function (k, v) { return k; };
    const tankVol = homeCarFmtTankVolume(car.tank, row.countryId);
    return {
      car: car,
      fullTank: {
        label: t('detail.fullTank', { n: tankVol.n, unit: tankVol.unit }),
        value: homeCarFmtMoney(perL * car.tank, usdInfo, displaySpec),
      },
    };
  } catch (_) {
    return null;
  }
}

/**
 * Named sources come from `MARKET_SOURCES` (assets/market-sources.js, generated
 * from data/source-registry.json by scripts/build-market-sources.mjs). The static
 * market pages read the same registry, so the app and the published page cannot
 * claim different provenance for the same number.
 *
 * Malaysia stays pinned here: the app links the government open-data portal,
 * which is a better citation than the registry's prose label.
 */
const HOME_MARKET_SOURCES = Object.freeze({
  458: { label: 'data.gov.my', href: 'https://data.gov.my/data-catalogue/fuelprice' },
});

/** Registry lookup by country name — mirrors registryKey() in market-page.mjs. */
function homeMarketSourceFor(cid) {
  if (HOME_MARKET_SOURCES[cid]) return HOME_MARKET_SOURCES[cid];
  if (typeof MARKET_SOURCES === 'undefined' || typeof COUNTRIES === 'undefined') return null;
  const c = COUNTRIES[cid];
  if (!c || !c.name) return null;
  return MARKET_SOURCES[String(c.name).toLowerCase().replace(/\s+/g, '_')] || null;
}

/**
 * Provenance under the Overview list: what date this price is, where it came
 * from, and a way through to the full history. A data site that won't say where
 * its numbers come from is asking to be taken on faith.
 */
function homeDetailRenderSource(row, latestMs) {
  const el = document.getElementById('app-home-detail-source');
  if (!el) return;
  el.textContent = '';
  const cid = row && row.countryId != null ? +row.countryId : null;
  if (cid == null) {
    el.hidden = true;
    return;
  }

  const parts = [];

  const src = homeMarketSourceFor(cid);
  const srcWrap = document.createElement('span');
  if (src) {
    srcWrap.appendChild(document.createTextNode('Source: '));
    if (src.href) {
      const a = document.createElement('a');
      a.href = src.href;
      a.target = '_blank';
      a.rel = 'noopener nofollow';
      a.textContent = src.label;
      srcWrap.appendChild(a);
    } else {
      srcWrap.appendChild(document.createTextNode(src.label));
    }
    /* Say what kind of body it is — a statutory regulator and a motoring club
       are not interchangeable, and the reader should be able to tell. */
    if (src.kind) {
      const kind = document.createElement('span');
      kind.className = 'app-home-detail-source-kind';
      kind.textContent = ' ' + src.kind;
      srcWrap.appendChild(kind);
    }
  } else {
    /* No invented citation: the old copy claimed "official and open-data
       publications" for every market, including ones with no identified
       publisher. Say what is true and let /methodology carry the detail. */
    srcWrap.appendChild(document.createTextNode('Source not yet documented'));
  }
  parts.push(srcWrap);

  /* Through to the static market page: it carries the full history, the source
     line, and the API link — and it gives the app a route into the pages search
     engines can actually read. */
  const name = typeof COUNTRIES !== 'undefined' && COUNTRIES[cid] ? COUNTRIES[cid].name : null;
  const slug = name ? homeCountrySlug(name) : null;
  if (slug) {
    const link = document.createElement('a');
    link.href = 'https://petrolprice.xyz/fuel-prices/' + slug;
    link.textContent = 'Full history';
    parts.push(link);
  }

  parts.forEach(function (node, i) {
    if (i) el.appendChild(document.createTextNode(' · '));
    el.appendChild(node);
  });
  el.hidden = !parts.length;
}

/** Build one garage list row: name → model · plate | Full Tank. */
function homeDetailBuildCarRow(car, index, costs, opts) {
  const row = document.createElement('div');
  row.className = 'app-home-detail-car-row';
  row.setAttribute('role', 'listitem');
  row.setAttribute('data-car-id', car.id);
  row.setAttribute('aria-label', ppxCarLabel(car, index));

  const lead = document.createElement('div');
  lead.className = 'app-home-detail-car-lead';

  const icon = document.createElement('span');
  icon.className = 'app-home-detail-car-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = ppxCarTypeIconSvg(car && car.type);
  lead.appendChild(icon);

  const meta = document.createElement('div');
  meta.className = 'app-home-detail-car-row-meta';

  const nameEl = document.createElement('div');
  nameEl.className = 'app-home-detail-car-name';
  const nameText = ppxCarLabel(car, index);
  nameEl.textContent = nameText;
  nameEl.hidden = !nameText;
  meta.appendChild(nameEl);

  const subEl = document.createElement('div');
  subEl.className = 'app-home-detail-car-sub';
  const subText = ppxCarSubtitle(car);
  subEl.textContent = subText;
  subEl.hidden = !subText;
  meta.appendChild(subEl);
  lead.appendChild(meta);
  row.appendChild(lead);

  const costsEl = document.createElement('div');
  costsEl.className = 'app-home-detail-car-costs';
  if (costs && costs.fullTank) {
    homeDetailAppendCarCostCol(costsEl, costs.fullTank, {
      animate: !!(opts && opts.animate),
      prevText: (opts && opts.prevFull) || '',
      metric: 'fullTank',
    });
  }
  row.appendChild(costsEl);
  return row;
}

/**
 * Paint a Full Tank value. On car switches, reuse the chart digit pop-in
 * (blur + scale stagger) so currency-prefixed strings animate like
 * transitions.dev; unchanged sheet opens stay static.
 */
function homeDetailApplyMyCarCostValue(el, newText, opts) {
  if (!el) return;
  var text = String(newText == null ? '' : newText);
  var animate = !!(opts && opts.animate);
  var prevText = String((opts && opts.prevText) || '');
  var reduced = homeDetailPrefersReducedMotion();
  if (!animate || reduced || !prevText || prevText === text) {
    homeCancelDigitFinalize(el);
    el.classList.remove('is-animating');
    el.textContent = text;
    try { el.dataset.ppxCostText = text; } catch (_) {}
    return;
  }
  var prevN = parseFloat(String(prevText).replace(/[^0-9.\-]/g, ''));
  var nextN = parseFloat(String(text).replace(/[^0-9.\-]/g, ''));
  var dirY = 1;
  if (Number.isFinite(prevN) && Number.isFinite(nextN) && nextN < prevN) dirY = -1;
  var popDur = 480;
  el.classList.add('t-digit-group', 'is-animating');
  el.style.setProperty('--digit-dur', popDur + 'ms');
  homeRenderDigitSpans(el, prevText, text, {
    durationMs: popDur,
    dirY: dirY,
    blurPx: 8,
    staggerAll: true,
    staggerMs: 28,
  });
  try { el.dataset.ppxCostText = text; } catch (_) {}
}

/** Append the Full Tank column to the costs grid. */
function homeDetailAppendCarCostCol(parent, metric, opts) {
  if (!parent || !metric) return;
  const col = document.createElement('div');
  col.className = 'app-home-detail-car-cost';
  const lab = document.createElement('div');
  lab.className = 'app-home-detail-car-cost-label';
  lab.textContent = metric.label;
  const val = document.createElement('div');
  val.className = 'app-home-detail-car-cost-value';
  if (opts && opts.metric) val.setAttribute('data-mycar-metric', opts.metric);
  homeDetailApplyMyCarCostValue(val, metric.value, opts);
  col.appendChild(lab);
  col.appendChild(val);
  parent.appendChild(col);
}

/**
 * Render the My Car block as a vertical list: each garage vehicle is a row
 * with name, model · plate, and its own Full Tank estimate. No card chrome,
 * no carousel / tabs. `ppx:carByCountry` stays for compatibility but is not
 * required to read costs — every car is costed in-list.
 * Pass `{ animate: true }` when figures should pop in (e.g. fuel key change).
 */
function homeDetailRenderMyCar(rSel, displaySpec, usdInfo, row, opts) {
  const wrap = document.getElementById('app-home-detail-mycar');
  const listEl = document.getElementById('app-home-detail-car-list');
  const ctaEl = document.getElementById('app-home-detail-car-cta');
  const headingEl = document.getElementById('app-home-detail-mycar-heading');
  if (!wrap || !listEl) return;

  const cars = typeof ppxCarsList === 'function' ? ppxCarsList() : [];
  if (!cars.length) {
    wrap.hidden = true;
    if (headingEl) headingEl.hidden = true;
    listEl.textContent = '';
    /* Empty garage is worth advertising when a real price is on screen. */
    if (ctaEl) ctaEl.hidden = false;
    return;
  }

  /* Only vehicles that run on the grade currently on screen. Empty selection or
     an unknown grade family means "no filter" (car shows everywhere). */
  const family = ppxFuelFamilyForKey(row, homeDetailResolveSelectedKey(row));
  const firstMatch = cars.find(function (c) { return ppxCarMatchesFuelFamily(c, family); });
  if (!firstMatch) {
    /* Garage has cars, but none run on this grade — nothing to show here, and
       the "add a car" CTA would be wrong (they already have vehicles). */
    wrap.hidden = true;
    if (headingEl) headingEl.hidden = true;
    listEl.textContent = '';
    if (ctaEl) ctaEl.hidden = true;
    return;
  }

  /* Probe price availability with the first matching car (tank/price gates are shared). */
  const probe = buildMyCarCosts(rSel, displaySpec, usdInfo, row, firstMatch);
  if (!probe) {
    wrap.hidden = true;
    if (headingEl) headingEl.hidden = true;
    listEl.textContent = '';
    if (ctaEl) ctaEl.hidden = true;
    return;
  }

  if (ctaEl) ctaEl.hidden = true;
  wrap.hidden = false;
  if (headingEl) headingEl.hidden = false;

  const animate = !!(opts && opts.animate);
  const prevById = Object.create(null);
  try {
    const prevRows = listEl.querySelectorAll('.app-home-detail-car-row[data-car-id]');
    for (let i = 0; i < prevRows.length; i++) {
      const id = prevRows[i].getAttribute('data-car-id');
      const el = prevRows[i].querySelector('[data-mycar-metric="fullTank"]');
      if (id && el) {
        prevById[id] = String(el.dataset.ppxCostText || el.textContent || '');
      }
    }
  } catch (_) {}

  listEl.textContent = '';
  cars.forEach(function (car, i) {
    if (!ppxCarMatchesFuelFamily(car, family)) return;
    const costs = buildMyCarCosts(rSel, displaySpec, usdInfo, row, car);
    if (!costs) return;
    listEl.appendChild(
      homeDetailBuildCarRow(car, i, costs, {
        animate: animate,
        prevFull: prevById[car.id] || '',
      })
    );
  });
  if (!listEl.children.length) {
    wrap.hidden = true;
    if (headingEl) headingEl.hidden = true;
  }
}

/**
 * Malaysia bulk / fleet diesel reference — the sen/litre wedge between the
 * unsubsidised pump price and a tanker delivered into a site tank.
 *
 * Why anchor on the pump price at all: Sarawak's RM2.15 diesel is a *retail*
 * entitlement, not a wholesale rate. A construction fleet filling a site tank
 * cannot buy at it, so the only honest published anchor is unsubsidised market
 * diesel (`diesel`), which the APM sets nationwide — the same number in the
 * Peninsula and in Sabah & Sarawak. That is why this block reads `diesel` for
 * both regions and never `diesel_eastmsia`.
 *
 * Bulk drops the costs that exist only because a forecourt is involved, then
 * adds haulage:
 *
 *   dealer margin    RM0.07/l   the station's commission; bulk skips the station
 *   forecourt share  RM0.03/l   retail-attributable slice of the APM operating
 *                               cost. Deliberately small: most of the ~RM0.097
 *                               opcost is depot and trucking, which bulk still pays
 *                               and which is already inside the delivery term below
 *   delivery         RM0.05–0.20/l  tanker to site. The wide end is a remote
 *                               Sarawak site taking a small drop
 *
 * On the APM constants, since this has now been re-litigated twice: they are not
 * stale. An early version of this block "proved" they were by comparing implied
 * product cost against Brent and reading the resulting +USD75/bbl gasoil crack
 * as error — but that benchmarks a refined product against crude, and the crack
 * really is that wide (USGC ULSD $3.868/gal = RM4.18/l on 2026-08-03). Against a
 * distillate benchmark over the 114 weeks since the float, `pump − RM0.267`
 * tracks EIA USGC ULSD to a median +RM0.20/l. Do not re-derive this against
 * crude.
 *
 * That validated the *sum* of the APM components, not the split — and the floor
 * below depends on the split (dealer + forecourt), so it rests on the published
 * component values, not on that test. Sensitivity says it hardly matters: a
 * dealer margin anywhere in 5–15 sen moves the floor by at most 8 sen.
 *
 * A product-cost row built on the above shipped briefly and was removed: it sat
 * above the pump price and never entered a buyer's calculation, and adding the
 * regulated margins only to subtract two of their slices back out read as
 * double-counting.
 *
 * Every term is a fixed sen/litre offset from an *observed* price, so the whole
 * chain tracks the market exactly even where the absolute assumptions are soft.
 * Treat it as a negotiating reference, not a quote.
 */
var MY_BULK_DIESEL = {
  /* The APM slices bulk avoids, in RM/litre — the station's commission, and a
     deliberately small share of the ~RM0.097 operating cost (most of that is
     depot and trucking, which bulk still pays, and which `delivery` covers). */
  dealerMargin: 0.07,
  forecourtShare: 0.03,
  deliveryMin: 0.05,
  deliveryMax: 0.20,
};

/**
 * Malaysia diesel grades that are actually market-priced, and so have a bulk
 * market behind them. The subsidised tiers — BUDI (RM2.10), SKDS and East
 * Malaysia (both RM2.15) — are consumer entitlements that cannot be bought at
 * scale, so a RM4.5x business band beside them reads as a contradiction.
 *
 * An allow-list rather than a deny-list on purpose: `FUEL_SUBSIDY_RULES[458]`
 * lists only `diesel_budi`, so a deny-list built on it would miss SKDS and East
 * Malaysia, and any tier added later would default to *shown*. This defaults to
 * hidden, which is the safe direction for a number someone takes to a supplier.
 */
var MY_BULK_MARKET_DIESEL_KEYS = ['diesel', 'diesel_b7'];

/** Format a MYR figure the way the rest of the sheet does (tabular, 2dp). */
function myBulkMoney(v) {
  return 'RM' + Number(v).toFixed(2);
}

/**
 * Authored English for this block, duplicated from `assets/i18n/en.json`.
 *
 * `/assets/i18n/en.json` is fetched without a cache-buster, so for up to a day
 * after a deploy a browser can hold a dictionary that predates new keys — and
 * `ppxT` then returns the key itself. `applyDom` already protects `data-i18n`
 * elements by leaving their authored HTML alone; strings painted from JS have
 * no such fallback, and this block is almost entirely prose, so a stale
 * dictionary would render it as `bulk.rowPump` / `bulk.ledeEast`.
 *
 * en.json stays the source for translators; this is only the floor.
 */
var MY_BULK_EN = {
  'bulk.ledeEast':
    'Sarawak and Sabah buy bulk at the same unsubsidised market price as the Peninsula. The RM2.15 pump rate is a retail entitlement — a site tank cannot be filled at it.',
  'bulk.bandValue': '{floor} + delivery',
  /* No delivery guidance here — the delivery row already carries the range, and
     saying it twice on one card reads as padding. */
  'bulk.bandNote': 'per litre into a site tank',
  'bulk.rowPump': 'Unsubsidised pump',
  'bulk.rowDealer': 'Less dealer margin',
  'bulk.rowForecourt': 'Less forecourt handling',
  'bulk.rowFloor': 'Supplier floor',
  'bulk.rowDelivery': 'Delivery to site (estimate)',
  'bulk.moveDown':
    'The market fell {sen} sen this week. A supplier holding your price is keeping the difference.',
  'bulk.moveUp':
    'The market rose {sen} sen this week. An increase larger than that is margin, not cost.',
  'bulk.moveFlat':
    'The market did not move this week. Any increase you are quoted is margin, not cost.',
  /* Names the benchmark the APM itself prices from, which is public policy, and
     stops short of publishing a MOPS figure — that is Platts-licensed data we do
     not hold. Describing the formula is not the same as republishing the feed. */
  'bulk.foot':
    'Malaysia’s Automatic Pricing Mechanism builds the pump price from MOPS gasoil (10ppm, FOB Singapore) plus alpha, operating cost and the oil company and dealer margins. This runs that formula backwards from the published pump price, stripping only what a bulk buyer never pays. Delivery is the one estimated figure and varies with distance from depot and drop size — a negotiating reference, not a quote.',
};

/** Translate, falling back to authored English rather than to the raw key. */
function myBulkT(key, vars) {
  const p = typeof window.ppxT === 'function' ? window.ppxT : null;
  let s = p ? p(key, vars) : key;
  if (s === key) {
    s = MY_BULK_EN[key] || key;
    if (vars) {
      s = String(s).replace(/\{(\w+)\}/g, function (m, name) {
        return vars[name] != null ? String(vars[name]) : m;
      });
    }
  }
  return s;
}

/**
 * Paint the bulk-diesel reference. Malaysia only, and only when the sheet has a
 * finite unsubsidised market diesel price to anchor on.
 */
function homeDetailRenderBulkDiesel(rSel, row, seriesAsc) {
  const headingEl = document.getElementById('app-home-detail-bulk-heading');
  const wrap = document.getElementById('app-home-detail-bulk');
  if (!wrap || !headingEl) return;

  const hide = function () {
    wrap.hidden = true;
    headingEl.hidden = true;
  };

  const cid = row && row.countryId != null ? +row.countryId : null;
  if (cid !== 458) return hide();

  /* Market-priced diesel only — see MY_BULK_MARKET_DIESEL_KEYS. This also keeps
     the block off the petrol grades, where it previously sat unchanging beside a
     RON95 price and read as a stuck component rather than a reference. */
  const selectedKey = String(homeDetailResolveSelectedKey(row) || '').toLowerCase();
  if (MY_BULK_MARKET_DIESEL_KEYS.indexOf(selectedKey) === -1) return hide();

  /* Anchor on whichever market grade is open, not always on standard diesel:
     B7 is a different product at its own price (RM4.77 vs RM4.57), so pricing
     a B7 buyer off standard diesel would understate their floor. */
  const pump = rSel && Number.isFinite(+rSel[selectedKey]) ? +rSel[selectedKey] : null;
  if (pump == null) return hide();

  const t = myBulkT;

  const K = MY_BULK_DIESEL;
  const floor = pump - K.dealerMargin - K.forecourtShare;

  /* Only Sabah & Sarawak get a lede, because only there does the block have
     something to explain: the RM2.15 pump price on screen is a retail
     entitlement, not a rate a site tank can be filled at. On the Peninsula the
     rows say everything the copy would have. */
  const isEast = row.myRegion === 'SabahSarawak';
  const ledeEl = document.getElementById('app-home-detail-bulk-lede');
  if (ledeEl) {
    ledeEl.textContent = isEast ? t('bulk.ledeEast') : '';
    ledeEl.hidden = !isEast;
  }

  /* Headline the floor, not a band.
     The floor moves with the observed pump price and only the margin split,
     which sensitivity-tests to within ~8 sen across every plausible value. The
     delivery term is a judgment call worth 15 sen of width on its own, and the
     full envelope across all assumptions is ~67 sen — so printing "RM4.52–4.67"
     advertised four times the precision the inputs support. "RM4.47 + delivery"
     is also the more useful sentence: it is the one a buyer can put to a
     supplier and get a real number back for. */
  const bandEl = document.getElementById('app-home-detail-bulk-band-value');
  if (bandEl) bandEl.textContent = t('bulk.bandValue', { floor: myBulkMoney(floor) });
  const bandNoteEl = document.getElementById('app-home-detail-bulk-band-note');
  if (bandNoteEl) bandNoteEl.textContent = t('bulk.bandNote');

  /* The working, shown rather than asserted: this is a negotiating document, and
     a number someone cannot check is a number they cannot use at a table.
     One subtraction, pump → floor → delivery. A product-cost row above the pump
     was tried and removed: it never entered the buyer's calculation, and adding
     RM0.27 of regulated margins only to subtract the dealer and forecourt slices
     back out of it read as double-counting to anyone following the arithmetic. */
  const rows = [
    { label: t('bulk.rowPump'), value: myBulkMoney(pump), strong: true },
    { label: t('bulk.rowDealer'), value: '−' + K.dealerMargin.toFixed(2) },
    { label: t('bulk.rowForecourt'), value: '−' + K.forecourtShare.toFixed(2) },
    { label: t('bulk.rowFloor'), value: myBulkMoney(floor), strong: true },
    {
      label: t('bulk.rowDelivery'),
      value: '+' + K.deliveryMin.toFixed(2) + '…' + K.deliveryMax.toFixed(2),
    },
  ];
  const rowsEl = document.getElementById('app-home-detail-bulk-rows');
  if (rowsEl) {
    rowsEl.textContent = '';
    rows.forEach(function (r) {
      const el = document.createElement('div');
      el.className = 'app-home-detail-bulk-row' + (r.strong ? ' is-strong' : '');
      el.setAttribute('role', 'listitem');
      const lab = document.createElement('span');
      lab.className = 'app-home-detail-bulk-row-label';
      lab.textContent = r.label;
      const val = document.createElement('span');
      val.className = 'app-home-detail-bulk-row-value';
      val.textContent = r.value;
      el.appendChild(lab);
      el.appendChild(val);
      rowsEl.appendChild(el);
    });
  }

  /* Week-on-week move. The constants above cancel in a first difference, so this
     line is exact in a way the band itself is not: whatever the true product cost
     is, the pump moved by this much, and a supplier who moved further moved on
     margin. That is the part of this block worth acting on. */
  const moveEl = document.getElementById('app-home-detail-bulk-move');
  if (moveEl) {
    let prev = null;
    if (Array.isArray(seriesAsc)) {
      for (let i = seriesAsc.length - 2; i >= 0; i--) {
        const v = seriesAsc[i] && +seriesAsc[i][selectedKey];
        if (Number.isFinite(v) && seriesAsc[i] !== rSel) { prev = v; break; }
      }
    }
    if (prev == null || Math.abs(pump - prev) < 0.0001) {
      moveEl.hidden = false;
      moveEl.className = 'app-home-detail-bulk-move';
      moveEl.textContent = t('bulk.moveFlat');
    } else {
      const diff = pump - prev;
      const sen = Math.round(Math.abs(diff) * 100);
      moveEl.hidden = false;
      /* Driver-side semantics, per DESIGN.md: a fall is good news. */
      moveEl.className =
        'app-home-detail-bulk-move ' + (diff < 0 ? 'is-down' : 'is-up');
      moveEl.textContent = t(diff < 0 ? 'bulk.moveDown' : 'bulk.moveUp', {
        sen: String(sen),
      });
    }
  }

  const footEl = document.getElementById('app-home-detail-bulk-foot');
  if (footEl) footEl.textContent = t('bulk.foot');

  headingEl.hidden = false;
  wrap.hidden = false;
}

/** Brent re-priced into `ccy` from the endpoint's fx series (forward-fill).
    No fx for the ccy → USD Brent as-is, matching the backtester's fallback. */
var _homeLocalCrudeCache = Object.create(null);
function homeLocalCrudeSeries(ccy) {
  const brent = window.__ppxBrentSeries;
  if (!Array.isArray(brent) || !brent.length) return null;
  const key = ccy || 'USD';
  if (_homeLocalCrudeCache[key] && _homeLocalCrudeCache[key].src === brent) {
    return _homeLocalCrudeCache[key].series;
  }
  const fx = key !== 'USD' && window.__ppxFxSeries ? window.__ppxFxSeries[key] : null;
  let series = brent;
  if (Array.isArray(fx) && fx.length) {
    const out = [];
    let j = 0;
    let rate = null;
    for (let i = 0; i < brent.length; i++) {
      const t = brent[i][0];
      while (j < fx.length && fx[j][0] <= t) rate = fx[j++][1];
      if (rate != null) out.push([t, brent[i][1] * rate]);
    }
    if (out.length) series = out;
  }
  _homeLocalCrudeCache[key] = { src: brent, series: series };
  return series;
}

/** The qualifying backtest entry for this market/fuel, or null. */
function homeForecastModelEntry(countryId, selectedKey) {
  try {
    const model = window.__ppxForecastModel;
    if (!model || !model.entries) return null;
    const iso2 = String(homeFlagIso2ForCountryId(countryId) || '').toUpperCase();
    const canon = homeForecastCanonKey(selectedKey);
    if (!iso2 || !canon) return null;
    return model.entries[iso2 + '|' + canon] || null;
  } catch (_) {
    return null;
  }
}

/** Forecast note + accuracy badge. The badge only appears when a backtested
    model exists for this market — its absence is the honest default. */
function homeForecastNoteHtml(fcEntry, forecastPt) {
  const t = typeof window.ppxT === 'function' ? window.ppxT : function (k, v) { return k; };
  const usedCrude = !!(
    fcEntry && fcEntry.model !== 'trend' && forecastPt &&
    (forecastPt.method === 'crude' || forecastPt.method === 'step')
  );
  let html = usedCrude
    ? t('forecast.noteCrude')
    : 'Dashed line: forecasted next prices — estimates from a ' +
      '<a href="https://docs.google.com/document/d/1Bd9MJ-5XYrq6r93oyfLqz2acEW0fBwh9oHd5xF8Q2UI/edit?tab=t.0" target="_blank" rel="noopener noreferrer">formula</a>' +
      ' based on existing price data only, without considering external factors.';
  if (fcEntry && Number.isFinite(fcEntry.dirHit) && Number.isFinite(fcEntry.n)) {
    const pct = Math.round(fcEntry.dirHit * 100);
    html += ' <span class="app-home-detail-forecast-acc">' +
      t('forecast.accuracy', { pct: String(pct), n: String(fcEntry.n) }) + '</span>';
  }
  return html;
}

/** How many forecast points to show for the active tab, given market cadence (days). */
function homeDetailForecastStepsForWindow(intervalDays) {
  const lookback = homeDetailLookbackDays();
  const cadence = Math.max(1, Math.round(Number(intervalDays) || 1));
  if (cadence > lookback) return 0;
  const raw = Math.ceil(HOME_DETAIL_FORECAST_WINDOW_FRACTION * lookback / cadence);
  const steps = Math.min(HOME_DETAIL_FORECAST_MAX_STEPS, raw);
  return steps > 0 ? steps : 0;
}

function homeDetailWindowSlice(seriesAsc) {
  const lb = homeDetailLookbackDays();
  try {
    return lb == null
      ? rowsWithinSheetPublishWindow(seriesAsc || [])
      : rowsForPriceChart(seriesAsc || [], lb);
  } catch (_) {
    return seriesAsc || [];
  }
}

function homeDetailHasFinitePrice(row, priceKey) {
  if (!priceKey || !row) return false;
  const v = typeof asNum === 'function' ? asNum(row[priceKey]) : NaN;
  return v != null && Number.isFinite(v);
}

/**
 * Detail chart rows for the active 1W / 1M / 1Y (/ 5Y MY) tab (rolling lookback from latest row).
 * Same window as delta — do not pad with older history or the chart mislabels the period.
 */
function homeDetailSeriesSlice(seriesAsc, priceKey) {
  void priceKey;
  return homeDetailWindowSlice(seriesAsc || []);
}

function homeDetailFinitePointCount(data) {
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
function homeDetailChartNum(v) {
  if (v == null || v === '') return null;
  const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(x) ? x : null;
}

/**
 * One finite point cannot draw line/fill on a category axis; pad so the crosshair plugin
 * can paint gradient fill + flat segment (Lebanon and other sparse sheet markets).
 */
function homeDetailPadSinglePointChart(labels, data) {
  const lbs = Array.isArray(labels) ? labels.slice() : [];
  const vals = Array.isArray(data) ? data.slice() : [];
  const finiteIdx = [];
  for (let i = 0; i < vals.length; i++) {
    if (homeDetailChartNum(vals[i]) != null) finiteIdx.push(i);
  }
  const n = finiteIdx.length;
  if (n !== 1) return { labels: lbs, data: vals, finite: n };
  const idx = finiteIdx[0];
  const v = homeDetailChartNum(vals[idx]);
  if (lbs.length >= 2) {
    const out = vals.slice();
    const j = idx > 0 ? idx - 1 : idx + 1 < out.length ? idx + 1 : -1;
    if (j >= 0 && homeDetailChartNum(out[j]) == null) out[j] = v;
    return { labels: lbs, data: out, finite: homeDetailFinitePointCount(out) };
  }
  const lab = lbs[idx] != null ? lbs[idx] : '—';
  return { labels: [lab, lab], data: [v, v], finite: 2 };
}

function homeDetailChartPointStyle(data) {
  const n = homeDetailFinitePointCount(data);
  if (n === 0) return { pointRadius: 0, showLine: false, fill: false };
  if (n === 1) return { pointRadius: 5, showLine: true, fill: true };
  if (n === 2) return { pointRadius: 3, showLine: true, fill: true };
  return { pointRadius: 0, showLine: true, fill: true };
}

/** Reject 1Y baselines that look like unit mismatch or stale near-zero sheet cells. */
function homeDetailDeltaBaselineOk(cur, prev) {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev <= 0 || cur <= 0) return false;
  const ratio = cur / prev;
  if (ratio > 6 || ratio < 1 / 6) return false;
  if (prev < cur * 0.5 && ratio > 2.5) return false;
  return true;
}

/**
 * Window delta for the detail header/chart tab: latest vs price at lookback start
 * (same anchor as {@link homeRowStats} 1W/1M/1Y, plus 5Y for Malaysia), not the first sparse row in slice.
 */
function homeDetailWindowDeltaSpec(seriesAsc, key) {
  const k = String(key || '').trim();
  if (!k) return { curRow: null, prevRow: null, dir: 'flat', pct: null };
  const rows = homeDetailWindowSlice(seriesAsc || []);
  if (!rows || !rows.length) return { curRow: null, prevRow: null, dir: 'flat', pct: null };

  const readNum = function (v) {
    if (v == null || v === '') return NaN;
    return typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, '').trim());
  };

  let iEnd = -1;
  for (let i = rows.length - 1; i >= 0; i--) {
    const n = readNum(rows[i] && rows[i][k]);
    if (Number.isFinite(n)) { iEnd = i; break; }
  }
  if (iEnd < 0) return { curRow: null, prevRow: null, dir: 'flat', pct: null };

  const curRow = rows[iEnd] || null;
  const cur = readNum(curRow && curRow[k]);
  if (!Number.isFinite(cur)) return { curRow: null, prevRow: null, dir: 'flat', pct: null };

  const endMs = parseRowDateMs(curRow.date);
  const lbDays = homeDetailLookbackDays();
  const anchorMs =
    Number.isFinite(endMs) && lbDays != null && lbDays > 0
      ? endMs - lbDays * 86400000
      : NaN;

  let prevRow = null;
  if (Number.isFinite(anchorMs)) {
    const full = seriesAsc || [];
    for (let i = full.length - 1; i >= 0; i--) {
      const t = parseRowDateMs(full[i].date);
      if (!Number.isFinite(t) || t > anchorMs) continue;
      const n = readNum(full[i] && full[i][k]);
      if (Number.isFinite(n)) {
        prevRow = full[i];
        break;
      }
    }
  }

  if (!prevRow) {
    let iStart = -1;
    for (let i = 0; i < rows.length; i++) {
      const n = readNum(rows[i] && rows[i][k]);
      if (Number.isFinite(n)) { iStart = i; break; }
    }
    prevRow = iStart >= 0 && iStart !== iEnd ? (rows[iStart] || null) : null;
  }
  if (!prevRow) return { curRow: curRow, prevRow: null, dir: 'flat', pct: null };

  const prev = readNum(prevRow && prevRow[k]);
  if (!Number.isFinite(prev) || !homeDetailDeltaBaselineOk(cur, prev)) {
    return { curRow: curRow, prevRow: null, dir: 'flat', pct: null };
  }
  const d = cur - prev;
  if (Math.abs(d) < 1e-12) return { curRow: curRow, prevRow: prevRow, dir: 'flat', pct: 0 };
  const pct = (d / prev) * 100;
  return { curRow: curRow, prevRow: prevRow, dir: d > 0 ? 'up' : 'down', pct: pct };
}

function homeDetailSyncTimelineTabsUi() {
  const root = document.getElementById('app-home-detail-chart-card');
  if (!root) return;
  const tabs = root.querySelectorAll('.app-home-detail-chart-tab');
  if (!tabs || !tabs.length) return;
  const cid =
    _homeDetailActiveRow && _homeDetailActiveRow.countryId != null
      ? +_homeDetailActiveRow.countryId
      : null;
  const visList = homeDetailVisibleTimelineRanges(cid);
  const allowed = new Set(visList);
  // Keep the active range valid: a hidden 5Y (non-MY card) or an empty short
  // range (weekly market / stale grade) falls back to the shortest range that
  // still has data to plot.
  if (!allowed.has(_homeDetailTimelineRange)) {
    _homeDetailTimelineRange = visList.length ? visList[0] : HOME_DETAIL_DEFAULT_TIMELINE_RANGE;
  }
  tabs.forEach(function (btn) {
    const range = String(btn.getAttribute('data-range') || '').toLowerCase();
    const show = allowed.has(range);
    btn.hidden = !show;
    if (!show) {
      btn.classList.remove('is-active');
      btn.setAttribute('aria-selected', 'false');
      return;
    }
    const on = range === _homeDetailTimelineRange;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  homeDetailPositionRangeTabsPill(root);
}

/* transitions.dev tabs-sliding for the 1W/1M/1Y(/5Y MY) switcher: first visible
   placement snaps, later range changes tween. */
function homeDetailPositionRangeTabsPill(root) {
  const wrap = root.querySelector('.app-home-detail-chart-tabs');
  const pill = wrap ? wrap.querySelector('.app-home-detail-chart-tabs-pill') : null;
  if (!wrap || !pill) return;
  const active = wrap.querySelector('.app-home-detail-chart-tab[aria-selected="true"]');
  if (!active || !active.offsetWidth) {
    // Sheet hidden (zero layout): snap on the next visible sync instead.
    delete pill.dataset.ppxPlaced;
    return;
  }
  const instant = !pill.dataset.ppxPlaced;
  if (instant) pill.style.transition = 'none';
  pill.style.width = active.offsetWidth + 'px';
  pill.style.height = active.offsetHeight + 'px';
  pill.style.top = active.offsetTop + 'px';
  pill.style.transform = 'translateX(' + active.offsetLeft + 'px)';
  if (instant) {
    void pill.offsetWidth;
    pill.style.transition = '';
  }
  pill.dataset.ppxPlaced = '1';
}

function homeDetailResolveSelectedKey(row) {
  if (_homeDetailSelectedPriceKey) return _homeDetailSelectedPriceKey;
  const presetRaw = getHomeFuelPreset ? getHomeFuelPreset() : 'mid';
  let preset = presetRaw === 'all' ? 'mid' : presetRaw;
  if (!homeFuelPresetAllowedForRow(row, preset)) preset = 'mid';
  const meta = homeFuelMetaForRow ? homeFuelMetaForRow(row, preset) : null;
  return meta && meta.key && meta.key !== '__none__' ? meta.key : null;
}

/** Resolve sym/dec/label for a sheet price key (detail header + delta). */
function homeDetailResolveFuelSpec(row, spec, key) {
  const k = key != null ? String(key).trim() : '';
  if (!k) return null;
  const fuels = spec && spec.fuels ? spec.fuels : [];
  const hit = fuels.find(function (f) { return f && f.key === k; });
  if (hit) return hit;
  const presets = ['entry', 'mid', 'premium', 'diesel', 'premium_diesel', 'my_budi95', 'my_budiesel'];
  for (let i = 0; i < presets.length; i++) {
    const meta = homeFuelMetaForRow(row, presets[i]);
    if (!meta || meta.key !== k || meta.key === '__none__') continue;
    return {
      key: meta.key,
      sym: meta.sym,
      dec: meta.dec,
      label:
        presets[i] === 'premium_diesel'
          ? homeFuelTypeShortLabel(meta.key, row.countryId)
          : homeDetailFuelLabel(presets[i]),
    };
  }
  const chartKeys = spec && spec.chartKeys ? spec.chartKeys : [];
  const ck = chartKeys.find(function (c) { return c && c.key === k; });
  if (ck) {
    const fuel0 = fuels[0];
    const cid = row && row.countryId != null ? +row.countryId : null;
    const sym =
      (fuel0 && fuel0.sym) ||
      (cid != null && homeCurrencyForCountryId(cid)) ||
      '';
    const dec = fuel0 && Number.isFinite(fuel0.dec) ? fuel0.dec : 2;
    return { key: k, sym: sym, dec: dec, label: ck.label || k };
  }
  return null;
}

/** Clear crosshair plugin cached stroke when chart dataset color changes (1W/1M/1Y tabs). */
function homeDetailResetCrosshairPluginState(chart) {
  if (!chart) return;
  try {
    if (_ppxDetailCrosshairPlugin && _ppxDetailCrosshairPlugin._wm) {
      const st = _ppxDetailCrosshairPlugin._wm.get(chart);
      if (st) {
        st.orig = null;
        st.lastIndex = null;
        st.lastIndexAt = 0;
      }
    }
    if (chart.__ppxDetailCrosshairState) {
      chart.__ppxDetailCrosshairState.orig = null;
    }
  } catch (_) {}
}

/** First vs last finite point in a chart window (for stroke color when delta spec is flat). */
function homeDetailTrendDirFromValues(data) {
  let first = null;
  let last = null;
  for (let i = 0; i < (data || []).length; i++) {
    const n = homeDetailChartNum(data[i]);
    if (n == null) continue;
    if (first == null) first = n;
    last = n;
  }
  if (first == null || last == null) return 'flat';
  const d = last - first;
  if (Math.abs(d) < 1e-12) return 'flat';
  return d > 0 ? 'up' : 'down';
}

/**
 * Display-currency info for the detail sheet. `usdMode` now means "a fixed
 * display currency is active" (not necessarily USD); `ccy` is the code to show.
 */
function homeDetailUsdInfo(countryId, isoCurrency) {
  const localCcy = isoCurrency || (countryId != null ? homeCurrencyForCountryId(countryId) : null);
  const storageCcy = countryId != null ? homeSheetStorageCurrency(countryId) : null;
  let ccy = localCcy;
  let usdMult = 1;
  let usdMode = false;
  if (localCcy) {
    const m = ppxDisplayMult(storageCcy || localCcy);
    if (m != null) {
      usdMult = m;
      usdMode = true;
      ccy = ppxCurrencyPref();
      /* Volume unit follows the user's Units setting (default: the market's own
         convention, i.e. per gallon in the US). Applies in any currency — a
         EUR + gallons user gets EUR/gal. */
      if (ppxCountryUsesUsdPerGallon(countryId)) usdMult *= ppxUsGallonLiters();
    }
  }
  return { ccy: ccy, usdMult: usdMult, usdMode: usdMode };
}

function homeDetailFmtBigPrice(sym, n, decimals, usdInfo, countryId) {
  let x = parseFloat(String(n == null ? '' : n).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) return '—';
  if (usdInfo && usdInfo.usdMode) return ppxDisplayAmount(x * usdInfo.usdMult, 2);
  if (countryId != null) x = homeConvertStoragePrice(x, countryId, sym);
  x *= ppxUnitMult(countryId);
  const dec = Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2;
  const tag = sym ? `${sym} ` : '';
  return `${tag}${formatCurrencyNumber(x, sym, dec, dec)}`;
}

// Big price count-up animation (detail sheet header price).
var _homeDetailPriceAnimRaf = 0;
var _homeDetailPriceAnimEl = null;
var _homeDetailPriceAnimCur = NaN;
var _homeDetailPriceAnimTo = NaN;
var _homeDetailPriceAnimStartMs = 0;
var _homeDetailPriceAnimDurMs = 320;
var _homeDetailPriceAnimSym = '';
var _homeDetailPriceAnimDec = 2;
var _homeDetailPriceAnimUsdInfo = null;
var _homeDetailPriceAnimCountryId = null;

function homeDetailPrefersReducedMotion() {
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

/** Reset price/delta init flags when a new detail open epoch starts (no count-up on first paint). */
function homeDetailSyncNumAnimEpoch(epoch, chartPriceEl, chartDeltaEl) {
  if (epoch == null || !Number.isFinite(epoch)) return;
  if (epoch === _homeDetailNumAnimEpoch) return;
  _homeDetailNumAnimEpoch = epoch;
  if (chartPriceEl) homeDetailResetPriceAnimState(chartPriceEl);
  homeDetailResetDeltaAnimState();
}

function homeDetailDeltaScrubAnimKey(idleAnimKey) {
  const base = idleAnimKey != null ? String(idleAnimKey) : '';
  return base ? `scrub|${base}` : 'scrub';
}

function homeDetailCancelElNumAnim(el) {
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
function homeDetailAnimateNumber(el, num, formatFn, opts) {
  if (!el || typeof formatFn !== 'function') return;
  const x = parseFloat(String(num == null ? '' : num).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) {
    homeDetailCancelElNumAnim(el);
    el.textContent = (opts && opts.fallback) || '—';
    try { delete el.dataset.ppxNumInit; } catch (_) {}
    try { delete el.dataset.ppxNumLast; } catch (_) {}
    return;
  }
  const reduced = homeDetailPrefersReducedMotion();
  const initOn = el.dataset && el.dataset.ppxNumInit === '1';
  const last = parseFloat(String(el.dataset && el.dataset.ppxNumLast ? el.dataset.ppxNumLast : '').trim());
  const hasLast = Number.isFinite(last);
  const targetText = formatFn(x);
  if (!initOn || reduced || (opts && opts.animate === false) || !hasLast) {
    homeDetailCancelElNumAnim(el);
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
  homeDetailCancelElNumAnim(el);
  el._ppxNumAnimCur = from;
  el._ppxNumAnimTo = x;
  const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  try { el.dataset.ppxNumInit = '1'; } catch (_) {}
  try { el.dataset.ppxNumLast = String(x); } catch (_) {}
  const step = function (now) {
    if (!Number.isFinite(el._ppxNumAnimTo)) return;
    const t = Math.min(1, (now - t0) / dur);
    const p = t >= 1 ? 1 : t <= 0 ? 0 : homeDetailEaseOutCubic(t);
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

function homeDetailCancelPriceAnim() {
  if (_homeDetailPriceAnimRaf) {
    cancelAnimationFrame(_homeDetailPriceAnimRaf);
    _homeDetailPriceAnimRaf = 0;
  }
}

function homeDetailResetPriceAnimState(el) {
  homeDetailCancelPriceAnim();
  _homeDetailPriceAnimEl = null;
  _homeDetailPriceAnimCur = NaN;
  _homeDetailPriceAnimTo = NaN;
  _homeDetailPriceAnimStartMs = 0;
  _homeDetailPriceAnimDurMs = 320;
  _homeDetailPriceAnimSym = '';
  _homeDetailPriceAnimDec = 2;
  _homeDetailPriceAnimUsdInfo = null;
  if (el) {
    homeCancelDigitFinalize(el);
    try { delete el.dataset.ppxPriceInit; } catch (_) {}
    try { delete el.dataset.ppxPriceLast; } catch (_) {}
    try { delete el.dataset.ppxPriceText; } catch (_) {}
  }
}

function homeDetailEaseOutCubic(t) {
  // t in [0,1]
  var x = 1 - t;
  return 1 - x * x * x;
}

var HOME_DIGIT_RE = /[0-9]/;

/** Cancel a pending digit-roll finalize (see homeRenderDigitSpans). Must be
    called by any code path that writes the element's text directly, or a
    stale timer from an earlier roll could overwrite the newer text. */
function homeCancelDigitFinalize(el) {
  if (!el) return;
  if (el._ppxDigitFinalizeTimer) {
    clearTimeout(el._ppxDigitFinalizeTimer);
    el._ppxDigitFinalizeTimer = null;
  }
  el._ppxDigitTargetText = null;
}

/**
 * Renders `newText` into `el` as per-character spans, diffed against
 * `prevText`. A changed position gets the "ticker" odometer roll — the old
 * glyph rolls fully out while the new one rolls in from the same relative
 * direction, both blurring mid-transit — but only when it's a straight
 * digit-for-digit swap at the same string length; the two-layer roll needs a
 * fixed 1-character box, which only a plain 0-9 digit is guaranteed to fit.
 * Anything else that changed (currency symbol, decimal point, or the string
 * changing length entirely) falls back to the simpler single-span blur
 * pop-in instead. Unchanged positions render as plain static spans.
 *
 * Direction (`opts.dirY`, 1 or -1) and blur (`opts.blurPx`) are baked onto
 * each span as its own `--digit-*` custom properties rather than read live
 * off the shared `.t-digit-group` ancestor: during fast chart scrubbing this
 * function reruns every tick and rewrites the ancestor's vars, and a still
 * mid-flight animation from the *previous* tick would otherwise have its
 * target value yanked out from under it, freezing the digit at whatever
 * partial position it happened to be at. Per-span vars make each animation
 * self-contained regardless of what later ticks do to the ancestor.
 * Caller is responsible for `--digit-dur` and the `t-digit-group
 * is-animating` classes on `el`.
 */
function homeRenderDigitSpans(el, prevText, newText, opts) {
  var chars = newText.split('');
  var aligned = prevText.length === chars.length;
  var scrubbing = !!(opts && opts.scrubbing);
  var dirY = opts && opts.dirY === -1 ? -1 : 1;
  var blurPx = opts && Number.isFinite(opts.blurPx) ? opts.blurPx : 2;
  var frag = document.createDocumentFragment();
  for (var ci = 0; ci < chars.length; ci++) {
    var ch = chars[ci];
    var prevCh = aligned ? prevText[ci] : null;
    var changed = !aligned || prevCh !== ch;
    if (changed && aligned && HOME_DIGIT_RE.test(ch) && prevCh != null && HOME_DIGIT_RE.test(prevCh)) {
      var wrap = document.createElement('span');
      wrap.className = 't-digit-roll';
      // Invisible in-flow copy of the incoming glyph: gives the roll box the
      // exact width and baseline of a plain static digit at this font size.
      var sizeSpan = document.createElement('span');
      sizeSpan.className = 't-digit-roll-size';
      sizeSpan.setAttribute('aria-hidden', 'true');
      sizeSpan.textContent = ch;
      var oldSpan = document.createElement('span');
      oldSpan.className = 't-digit-roll-old';
      oldSpan.textContent = prevCh;
      oldSpan.style.setProperty('--digit-roll-exit-y', (dirY >= 0 ? -100 : 100) + '%');
      oldSpan.style.setProperty('--digit-roll-blur', (blurPx * 1.5).toFixed(1) + 'px');
      var newSpan = document.createElement('span');
      newSpan.className = 't-digit-roll-new';
      newSpan.textContent = ch;
      newSpan.style.setProperty('--digit-roll-enter-y', (dirY >= 0 ? 100 : -100) + '%');
      newSpan.style.setProperty('--digit-roll-blur', (blurPx * 1.5).toFixed(1) + 'px');
      wrap.appendChild(sizeSpan);
      wrap.appendChild(oldSpan);
      wrap.appendChild(newSpan);
      frag.appendChild(wrap);
    } else {
      var spanEl = document.createElement('span');
      spanEl.className = changed ? 't-digit' : 't-digit-static';
      spanEl.textContent = ch;
      if (changed) {
        spanEl.style.setProperty('--digit-pop-y', (8 * dirY) + 'px');
        spanEl.style.setProperty('--digit-pop-blur', blurPx.toFixed(1) + 'px');
      }
      // Stagger reads nicely on one-off updates but adds a laggy tail when
      // every scrub tick re-triggers it — skip while scrubbing.
      // staggerAll (My Car chip switch): left-to-right delay like the landing
      // hero title, so every glyph — currency prefix included — pops in.
      if (changed && !scrubbing) {
        if (opts && opts.staggerAll) {
          var step = Number.isFinite(opts.staggerMs) ? opts.staggerMs : 28;
          spanEl.style.animationDelay = (ci * step) + 'ms';
        } else if (ci === chars.length - 2) spanEl.dataset.stagger = '1';
        else if (ci === chars.length - 1) spanEl.dataset.stagger = '2';
      }
      frag.appendChild(spanEl);
    }
  }
  el.replaceChildren(frag);
  // Self-heal: once the animation window has passed, collapse everything to
  // plain text. The resting state must never depend on persistent
  // animation-fill state — iOS Safari can silently drop a composited
  // animation under layer/memory pressure, leaving a digit frozen at a
  // partial frame ("MYR 3.1 0" with a raised digit and an empty box). With
  // this, even a fully dropped animation ends as correct static text within
  // ~400ms. A newer render clears the pending timer and takes over.
  el._ppxDigitTargetText = newText;
  if (el._ppxDigitFinalizeTimer) clearTimeout(el._ppxDigitFinalizeTimer);
  var finalizeDur = opts && Number.isFinite(opts.durationMs) ? opts.durationMs : 500;
  var staggerTail = 260; /* default: last-2 stagger (140ms) + buffer */
  if (opts && opts.staggerAll) {
    var stepMs = Number.isFinite(opts.staggerMs) ? opts.staggerMs : 28;
    staggerTail = chars.length * stepMs + 80;
  }
  el._ppxDigitFinalizeTimer = setTimeout(function () {
    el._ppxDigitFinalizeTimer = null;
    if (el._ppxDigitTargetText !== newText) return;
    el.classList.remove('is-animating');
    el.textContent = newText;
  }, finalizeDur + staggerTail);
}

/* Whether the vendored NumberFlow custom element (assets/vendor/number-flow)
   has been imported and registered. Loaded as a module, so on a very fast
   first detail-open it may not be ready yet — the in-house digit roll
   (homeDetailApplyBigPriceRoll) is the fallback until it is. */
function homeDetailBigPriceNfReady() {
  try {
    return !!(window.customElements && customElements.get('number-flow'));
  } catch (_) {
    return false;
  }
}

/* The big price hosts two render layers as children of the container element:
   a <number-flow> for settled values (sheet open, fuel/currency change) and a
   plain <span> for the in-house odometer used during chart scrub (NumberFlow's
   WAAP-based roll was deliberately opted out of the fast scrub path). Shared
   ppxPrice* dataset lives on the container so value continuity survives the
   engine handoff. Rebuild if a direct textContent write (the '—' branches)
   detached them. */
function homeDetailBigPriceLayers(el) {
  var layers = el._ppxBigLayers;
  if (layers && layers.nf.parentNode === el && layers.roll.parentNode === el) {
    return layers;
  }
  el.textContent = '';
  var nf = document.createElement('number-flow');
  nf.className = 'app-home-bigprice-nf';
  var roll = document.createElement('span');
  roll.className = 'app-home-bigprice-roll';
  roll.hidden = true;
  el.appendChild(nf);
  el.appendChild(roll);
  layers = { nf: nf, roll: roll };
  el._ppxBigLayers = layers;
  return layers;
}

/* Map homeDetailFmtBigPrice's output onto a numeric value + Intl format +
   currency prefix so NumberFlow reproduces the exact same string. */
function homeDetailBigPriceNfSpec(sym, x, dec, usdInfo, countryId) {
  if (usdInfo && usdInfo.usdMode) {
    /* `usdMode` means "converted to the chosen display currency" — it is not
       always USD. Hardcoding '$' here printed "$0.90" above a card that said EUR
       everywhere else. Prefix the way every other price on the site does. */
    var code = (usdInfo.ccy || 'USD').toString();
    return {
      value: x * usdInfo.usdMult,
      prefix: code === 'USD' ? '$' : code + ' ',
      dec: 2,
    };
  }
  var value = countryId != null ? homeConvertStoragePrice(x, countryId, sym) : x;
  return { value: value, prefix: sym ? sym + ' ' : '', dec: dec };
}

function homeDetailApplyBigPrice(el, sym, raw, decimals, usdInfo, opts) {
  if (!el) return;
  if (!homeDetailBigPriceNfReady()) {
    homeDetailApplyBigPriceRoll(el, sym, raw, decimals, usdInfo, opts);
    return;
  }

  var layers = homeDetailBigPriceLayers(el);
  var nf = layers.nf;
  var roll = layers.roll;

  var x = parseFloat(String(raw == null ? '' : raw).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) {
    homeDetailResetPriceAnimState(el);
    homeCancelDigitFinalize(roll);
    nf.hidden = true;
    roll.className = 'app-home-bigprice-roll';
    roll.hidden = false;
    roll.textContent = '—';
    return;
  }

  var reduced = homeDetailPrefersReducedMotion();
  var dec = Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2;
  var initOn = el.dataset && el.dataset.ppxPriceInit === '1';
  var last = parseFloat(String(el.dataset && el.dataset.ppxPriceLast ? el.dataset.ppxPriceLast : '').trim());
  var hasLast = Number.isFinite(last);
  var countryId = opts && opts.countryId != null ? opts.countryId : null;
  var targetText = homeDetailFmtBigPrice(sym, x, dec, usdInfo, countryId);
  var changed = hasLast && Math.abs(x - last) >= 1e-9;

  try { el.dataset.ppxPriceInit = '1'; } catch (_) {}
  try { el.dataset.ppxPriceLast = String(x); } catch (_) {}
  try { el.dataset.ppxPriceText = targetText; } catch (_) {}

  // --- Scrub path: in-house odometer on the roll layer (per user's choice). ---
  if (opts && opts.scrub) {
    nf.hidden = true;
    roll.hidden = false;
    var popDurS =
      opts && Number.isFinite(opts.durationMs)
        ? Math.max(120, Math.min(500, Math.floor(opts.durationMs)))
        : 340;
    if (!initOn || reduced || !hasLast || !changed) {
      homeCancelDigitFinalize(roll);
      roll.className = 'app-home-bigprice-roll';
      roll.textContent = targetText;
      return;
    }
    var prevTextS = String(roll.dataset.ppxRollText || roll.textContent || '');
    roll.className = 'app-home-bigprice-roll t-digit-group is-animating';
    roll.style.setProperty('--digit-dur', popDurS + 'ms');
    var extraBlurS = opts && Number.isFinite(opts.extraBlurPx) ? opts.extraBlurPx : 0;
    homeRenderDigitSpans(roll, prevTextS, targetText, {
      scrubbing: true,
      durationMs: popDurS,
      dirY: x >= last ? 1 : -1,
      blurPx: extraBlurS > 0.05 ? 2 + extraBlurS : 2,
    });
    try { roll.dataset.ppxRollText = targetText; } catch (_) {}
    return;
  }

  // --- Settled path: NumberFlow. ---
  homeCancelDigitFinalize(roll);
  try { roll.dataset.ppxRollText = targetText; } catch (_) {}
  roll.hidden = true;
  nf.hidden = false;
  var spec = homeDetailBigPriceNfSpec(sym, x, dec, usdInfo, countryId);
  nf.numberPrefix = spec.prefix;
  nf.numberSuffix = '';
  nf.locales = 'en-US';
  nf.format = {
    minimumFractionDigits: spec.dec,
    maximumFractionDigits: spec.dec,
    useGrouping: true,
  };
  // No animation on first paint, when the numeric value is unchanged (a bare
  // currency/fuel toggle just re-formats), under reduced motion, or when the
  // caller opts out.
  nf.animated = !!(
    initOn &&
    changed &&
    !reduced &&
    !(opts && opts.animate === false)
  );
  nf.update(spec.value);
}

/* Original in-house digit-roll renderer — fallback when NumberFlow hasn't
   loaded. Writes odometer spans straight into the container element. */
function homeDetailApplyBigPriceRoll(el, sym, raw, decimals, usdInfo, opts) {
  if (!el) return;

  var x = parseFloat(String(raw == null ? '' : raw).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) {
    homeDetailResetPriceAnimState(el);
    el.textContent = '—';
    return;
  }

  var reduced = homeDetailPrefersReducedMotion();
  var dec = Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2;
  var initOn = el.dataset && el.dataset.ppxPriceInit === '1';
  var last = parseFloat(String(el.dataset && el.dataset.ppxPriceLast ? el.dataset.ppxPriceLast : '').trim());
  var hasLast = Number.isFinite(last);

  var countryId = opts && opts.countryId != null ? opts.countryId : null;

  // Always format via existing helper to preserve currency/decimals/usd-mode.
  var targetText = homeDetailFmtBigPrice(sym, x, dec, usdInfo, countryId);

  // Initial paint should never animate.
  if (!initOn || reduced || (opts && opts.animate === false) || !hasLast) {
    homeDetailCancelPriceAnim();
    homeCancelDigitFinalize(el);
    el.classList.remove('is-animating');
    el.textContent = targetText;
    try { el.dataset.ppxPriceInit = '1'; } catch (_) {}
    try { el.dataset.ppxPriceLast = String(x); } catch (_) {}
    try { el.dataset.ppxPriceText = targetText; } catch (_) {}
    _homeDetailPriceAnimEl = null;
    _homeDetailPriceAnimCur = x;
    _homeDetailPriceAnimTo = x;
    return;
  }

  // Only animate when numeric value changes (with a tiny epsilon).
  if (Math.abs(x - last) < 1e-9) {
    // Keep text stable and ensure metadata updated (no animation).
    if (String(el.dataset.ppxPriceText || '') !== targetText) {
      homeCancelDigitFinalize(el);
      el.classList.remove('is-animating');
      el.textContent = targetText;
      try { el.dataset.ppxPriceText = targetText; } catch (_) {}
    }
    try { el.dataset.ppxPriceLast = String(x); } catch (_) {}
    _homeDetailPriceAnimCur = x;
    _homeDetailPriceAnimTo = x;
    return;
  }

  // transitions.dev number pop-in: re-render the price as digit spans,
  // animating only the characters that changed — replaying every digit on
  // each scrub tick would strobe. Direction follows the price move.
  homeDetailCancelPriceAnim();
  var prevText = String(el.dataset.ppxPriceText || el.textContent || '');
  _homeDetailPriceAnimEl = null;
  _homeDetailPriceAnimCur = x;
  _homeDetailPriceAnimTo = x;
  try { el.dataset.ppxPriceInit = '1'; } catch (_) {}
  try { el.dataset.ppxPriceLast = String(x); } catch (_) {}
  try { el.dataset.ppxPriceText = targetText; } catch (_) {}
  var scrubbing = !!(opts && opts.scrub);
  var popDur =
    opts && Number.isFinite(opts.durationMs)
      ? Math.max(120, Math.min(500, Math.floor(opts.durationMs)))
      : 340;
  el.classList.add('t-digit-group', 'is-animating');
  el.style.setProperty('--digit-dur', popDur + 'ms');
  // Motion blur on fast slide: additive px on top of the baseline 2px,
  // only while the pointer is actually moving quickly. Direction/blur are
  // passed straight to homeRenderDigitSpans (baked per-span) rather than
  // also set here as ancestor vars — a rapid-fire scrub calls this every
  // tick, and a still-animating span from the previous tick must not read
  // a live var that this tick just changed out from under it.
  var extraBlur = opts && Number.isFinite(opts.extraBlurPx) ? opts.extraBlurPx : 0;
  homeRenderDigitSpans(el, prevText, targetText, {
    scrubbing: scrubbing,
    durationMs: popDur,
    dirY: x >= last ? 1 : -1,
    blurPx: extraBlur > 0.05 ? 2 + extraBlur : 2,
  });
}

function homeDetailFmtDeltaLine(sym, curVal, prevVal, decimals, usdInfo, countryId) {
  let cur = parseFloat(String(curVal == null ? '' : curVal).replace(/,/g, '').trim());
  let prev = parseFloat(String(prevVal == null ? '' : prevVal).replace(/,/g, '').trim());
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || Math.abs(prev) < 1e-12) return { text: '—', dir: 'flat' };
  if (!(usdInfo && usdInfo.usdMode) && countryId != null) {
    cur = homeConvertStoragePrice(cur, countryId, sym);
    prev = homeConvertStoragePrice(prev, countryId, sym);
  }
  const dRaw = cur - prev;
  if (Math.abs(dRaw) < 1e-12) return { text: '—', dir: 'flat' };
  const storageCcy = countryId != null ? homeSheetStorageCurrency(countryId) : sym;
  /* usdMult already converts storage -> the CHOSEN display currency. The old
     getAppUsdMultiplier(storage) only ever reached USD, so with EUR selected the
     delta magnitude was computed in dollars. */
  const d = usdInfo && usdInfo.usdMode ? dRaw * usdInfo.usdMult : dRaw;
  const pct = (dRaw / prev) * 100;
  const up = dRaw > 0;
  const dec = usdInfo && usdInfo.usdMode ? 2 : (Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2);
  const displayCcy = usdInfo && usdInfo.usdMode ? usdInfo.ccy : sym;
  /* Was hardcoded to '$' whenever a display currency was active — it lied for
     every currency except USD. */
  const unit = usdInfo && usdInfo.usdMode
    ? (usdInfo.ccy === 'USD' ? '$' : `${usdInfo.ccy} `)
    : (sym ? `${sym} ` : '');
  const spec = {
    dir: up ? 'up' : 'down',
    absMag: Math.abs(d),
    pctMag: Math.abs(pct),
    dec: dec,
    unit: unit,
    ccy: displayCcy,
  };
  spec.text = homeDetailFormatDeltaText(spec);
  return spec;
}

function homeDetailFormatDeltaText(spec) {
  if (!spec || spec.dir === 'flat' || !Number.isFinite(spec.absMag) || !Number.isFinite(spec.pctMag)) return '—';
  const up = spec.dir === 'up';
  const arrow = up ? '↑' : '↓';
  const mag = formatCurrencyNumber(Math.abs(spec.absMag), spec.ccy, spec.dec, spec.dec);
  const pctStr = formatNumberCommas(Math.abs(spec.pctMag), 2, 2); /* percent: always a dot */
  const unit = spec.unit || '';
  return `${arrow} ${unit}${mag} (${up ? '+' : '-'}${pctStr}%)`;
}

function homeDetailDeltaAnimContextKey(row, priceKey) {
  const cid = row && row.countryId != null ? String(row.countryId) : '';
  const pk = priceKey != null ? String(priceKey) : '';
  return `${cid}|${pk}`;
}

function homeDetailCancelDeltaAnim() {
  if (_homeDetailDeltaAnimRaf) {
    cancelAnimationFrame(_homeDetailDeltaAnimRaf);
    _homeDetailDeltaAnimRaf = 0;
  }
}

function homeDetailResetDeltaAnimState() {
  homeDetailCancelDeltaAnim();
  _homeDetailDeltaAnimKey = '';
  _homeDetailLastDeltaNums = null;
}

function homeDetailApplyChartDelta(el, delta, opts) {
  if (!el) return;
  const dir = delta && delta.dir ? delta.dir : 'flat';
  el.classList.toggle('is-up', dir === 'up');
  el.classList.toggle('is-down', dir === 'down');

  if (!delta || dir === 'flat' || !Number.isFinite(delta.absMag) || !Number.isFinite(delta.pctMag)) {
    homeDetailCancelDeltaAnim();
    el.textContent = (delta && delta.text) || '—';
    _homeDetailDeltaAnimKey = '';
    _homeDetailLastDeltaNums = null;
    return;
  }

  const animate = !(opts && opts.animate === false);
  const prefersReducedMotion = homeDetailPrefersReducedMotion();
  const animKey = (opts && opts.animKey) || '';
  const from = opts && opts.from;
  const sameContext = animKey && animKey === _homeDetailDeltaAnimKey && from;
  const canTween =
    animate &&
    !prefersReducedMotion &&
    sameContext &&
    from.dir === dir &&
    Number.isFinite(from.absMag) &&
    Number.isFinite(from.pctMag);

  if (!canTween) {
    homeDetailCancelDeltaAnim();
    el.textContent = homeDetailFormatDeltaText(delta);
    _homeDetailDeltaAnimKey = animKey;
    _homeDetailLastDeltaNums = {
      dir: dir,
      absMag: delta.absMag,
      pctMag: delta.pctMag,
      dec: delta.dec,
      unit: delta.unit,
      ccy: delta.ccy,
    };
    return;
  }

  homeDetailCancelDeltaAnim();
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
    el.textContent = homeDetailFormatDeltaText(frame);
    if (t < 1) {
      _homeDetailDeltaAnimRaf = requestAnimationFrame(tick);
      return;
    }
    _homeDetailDeltaAnimRaf = 0;
    el.textContent = homeDetailFormatDeltaText(delta);
    _homeDetailDeltaAnimKey = animKey;
    _homeDetailLastDeltaNums = {
      dir: dir,
      absMag: endAbs,
      pctMag: endPct,
      dec: delta.dec,
      unit: delta.unit,
    };
  };
  _homeDetailDeltaAnimRaf = requestAnimationFrame(tick);
}

function homeDetailScheduleChartResize() {
  clearTimeout(_homeDetailChartResizeT);
  _homeDetailChartResizeT = window.setTimeout(function () {
    _homeDetailChartResizeT = 0;
    try {
      if (_homeDetailChart) _homeDetailChart.resize();
      if (_homeDetailChart && typeof homeDetailPositionForecastToggle === 'function') {
        homeDetailPositionForecastToggle(_homeDetailChart);
      }
    } catch (_) {}
  }, 72);
}

/** @deprecated Prefer homeCurrencyForCountryId — kept for chart paths loaded before config map. */
const HOME_DETAIL_CHART_CCY = {
  458: 'MYR', 702: 'SGD', 96: 'BND', 360: 'IDR', 764: 'THB', 608: 'PHP', 116: 'KHR',
  104: 'MMK', 704: 'VND', 418: 'LAK', 344: 'HKD', 156: 'CNY', 158: 'TWD', 392: 'JPY',
  410: 'KRW', 356: 'INR', 496: 'MNT', 586: 'PKR', 50: 'BDT', 144: 'LKR', 524: 'NPR',
  64: 'BTN', 462: 'MVR', 4: 'AFN', 398: 'KZT', 860: 'UZS', 762: 'TJS', 795: 'TMT',
  784: 'AED', 682: 'SAR', 634: 'QAR', 414: 'KWD', 48: 'BHD', 512: 'OMR', 801: 'AUD',
  626: 'USD', 376: 'ILS', 400: 'JOD', 422: 'LBP', 368: 'IQD', 364: 'IRR', 887: 'YER',
  840: 'USD', 124: 'CAD', 484: 'MXN', 320: 'GTQ', 188: 'CRC', 591: 'PAB',
  826: 'GBP', 372: 'EUR', 250: 'EUR', 276: 'EUR', 528: 'EUR', 56: 'EUR', 756: 'CHF',
  40: 'EUR', 380: 'EUR', 724: 'EUR', 620: 'EUR',
  208: 'DKK', 578: 'NOK', 752: 'SEK', 246: 'EUR', 616: 'PLN', 203: 'CZK', 348: 'HUF',
  554: 'NZD', 242: 'FJD', 882: 'WST', 776: 'TOP',
};

/** ISO 4217 local unit for a market (from config COUNTRY_CURRENCY_BY_ID). */
function homeCurrencyForCountryId(cid) {
  const id = +cid;
  if (!Number.isFinite(id)) return null;
  if (typeof COUNTRY_CURRENCY_BY_ID !== 'undefined' && COUNTRY_CURRENCY_BY_ID[id]) {
    return COUNTRY_CURRENCY_BY_ID[id];
  }
  return HOME_DETAIL_CHART_CCY[id] || null;
}

/** Currency stored in the sheet row (EUR/L tabs vs local/L). */
function homeSheetStorageCurrency(cid) {
  const id = +cid;
  if (!Number.isFinite(id)) return null;
  if (typeof COUNTRY_SHEET_PRICE_CCY !== 'undefined' && COUNTRY_SHEET_PRICE_CCY[id]) {
    return COUNTRY_SHEET_PRICE_CCY[id];
  }
  return homeCurrencyForCountryId(id);
}

/** Convert a sheet price into display currency (no-op when storage matches display). */
function homeConvertStoragePrice(value, countryId, targetSym) {
  const x = parseFloat(String(value == null ? '' : value).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) return x;
  const id = +countryId;
  if (!Number.isFinite(id)) return x;
  const storage = homeSheetStorageCurrency(id);
  const target = targetSym || homeCurrencyForCountryId(id) || storage;
  if (!storage || !target || storage === target) return x;
  const mFrom = getAppUsdMultiplier(storage);
  const mTo = getAppUsdMultiplier(target);
  if (mFrom == null || mTo == null || !Number.isFinite(mFrom) || !Number.isFinite(mTo) || mTo <= 0) {
    return x;
  }
  return (x * mFrom) / mTo;
}

function homeRowUsesPerProviderFuelTiers(row) {
  const cid = +row.countryId;
  if (cid === 702 && row.sgProvider != null && String(row.sgProvider).trim() !== '') return true;
  if (cid === 344 && row.hkProvider != null && String(row.hkProvider).trim() !== '') return true;
  return false;
}

/** Detail / chart fuel lines that actually exist in `seriesAsc` (per-provider SG/HK must not show empty grades). */
function homeDetailFuelsFromSeries(row, seriesAsc, presetList) {
  const fuels = [];
  const chartKeys = [];
  (presetList || ['entry', 'mid', 'premium', 'diesel', 'premium_diesel']).forEach(function (p) {
    const meta = homeFuelMetaForRow(row, p);
    if (!meta || meta.key === '__none__') return;
    if (seriesAsc && seriesAsc.length && homeLastNumericInSeries(seriesAsc, meta.key) == null) return;
    const label =
      p === 'premium_diesel'
        ? homeFuelTypeShortLabel(meta.key, row.countryId)
        : homeDetailFuelLabel(p);
    fuels.push({ label: label, key: meta.key, sym: meta.sym, dec: meta.dec });
    chartKeys.push({ key: meta.key, label: label });
  });
  return { fuels: fuels, chartKeys: chartKeys };
}

function homeDetailHighlightSpec(row, seriesAsc) {
  const cid = +row.countryId;
  const parts = homeRowDisplayParts(row);
  const cname = parts.country || homeCountryName(cid) || '—';

  if (cid === 458) {
    const isEast = row.myRegion === 'SabahSarawak';
    // Non-subsidised market diesel + Euro 5 B7 are nationwide (RM3.97 / RM4.17) —
    // identical in Peninsular and Sabah & Sarawak, so both regions use the same keys.
    const marketDieselKey = 'diesel';
    const b7Key = 'diesel_b7';
    return {
      title: isEast ? 'East Malaysia' : 'West Malaysia',
      countryName: cname,
      fuels: [
        { label: homeDetailFuelLabel('my_budi95'), key: 'ron95_budi95', sym: 'MYR', dec: 2 },
        { label: homeDetailFuelLabel('mid'), key: 'ron95', sym: 'MYR', dec: 2 },
        { label: homeDetailFuelLabel('premium'), key: 'ron97', sym: 'MYR', dec: 2 },
        { label: homeDetailFuelLabel('my_budiesel'), key: 'diesel_budi', sym: 'MYR', dec: 2 },
        { label: homeDetailFuelLabel('diesel'), key: marketDieselKey, sym: 'MYR', dec: 2 },
        { label: homeDetailFuelLabel('premium_diesel'), key: b7Key, sym: 'MYR', dec: 2 },
      ],
      chartKeys: [
        { key: 'ron95_budi95', label: homeDetailFuelLabel('my_budi95'), color: '#9333ea' },
        { key: 'ron95', label: homeDetailFuelLabel('mid'), color: '#fbbf24' },
        { key: 'ron97', label: homeDetailFuelLabel('premium'), color: '#16a34a' },
        { key: 'diesel_budi', label: homeDetailFuelLabel('my_budiesel'), color: '#7c3aed' },
        { key: marketDieselKey, label: homeDetailFuelLabel('diesel'), color: '#111827' },
        { key: b7Key, label: homeDetailFuelLabel('premium_diesel'), color: '#4b5563' },
      ],
    };
  }

  if (cid === 702) {
    const prov = row.sgProvider ? String(row.sgProvider).trim() : 'National';
    const tiered = homeDetailFuelsFromSeries(row, seriesAsc, ['entry', 'mid', 'premium', 'diesel']);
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
      if (seriesAsc && seriesAsc.length && homeLastNumericInSeries(seriesAsc, f.key) == null) return;
      const preset = hkDetailPreset[f.key] || 'mid';
      fuels.push({ label: homeDetailFuelLabel(preset), key: f.key, sym: 'HKD', dec: 2 });
      chartKeys.push({ key: f.key, label: homeDetailFuelLabel(preset) });
    });
    return {
      title: prov,
      countryName: cname,
      fuels: fuels,
      chartKeys: chartKeys,
    };
  }

  const tiered = homeDetailFuelsFromSeries(row, seriesAsc, [
    'entry', 'mid', 'premium', 'diesel', 'premium_diesel',
  ]);
  const fuels = tiered.fuels;
  const chartKeys = tiered.chartKeys;
  const title = parts.region && parts.region !== 'National' ? parts.region : cname;
  return { title: title, countryName: cname, fuels: fuels, chartKeys: chartKeys };
}

function homeEnsureChartJs() {
  if (typeof window.Chart !== 'undefined') return Promise.resolve();
  if (!_homeDetailChartJsPromise) {
    _homeDetailChartJsPromise = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js';
      s.defer = true;
      s.onload = function () { resolve(); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  return _homeDetailChartJsPromise;
}

function homeDetailDestroyChart() {
  if (_homeDetailChart) {
    try { _homeDetailChart.destroy(); } catch (_) {}
    _homeDetailChart = null;
  }
}

function homeDetailScrubEventCanvasX(ev, chart) {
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
          s = { orig: null, animUntil: 0, raf: 0, lastIndex: null, lastIndexAt: 0, inactiveCtxSave: false, revealRaf: 0, forecastRevealRaf: 0 };
          this._wm.set(chart, s);
        }
        return s;
      }
    } catch (_) {}
    // Fallback: stash on chart instance (rare path; WeakMap should exist).
    chart.__ppxDetailCrosshairState = chart.__ppxDetailCrosshairState || { orig: null, animUntil: 0, raf: 0, lastIndex: null, lastIndexAt: 0, inactiveCtxSave: false, revealRaf: 0, forecastRevealRaf: 0 };
    return chart.__ppxDetailCrosshairState;
  },
  /**
   * Shared left-to-right wipe driver: drives its own rAF loop (rather than
   * Chart.js's animation system) so the clip mask doesn't fight the
   * point-position tween — points snap to final x/y instantly, and the mask
   * alone creates the "generating" effect. Used both for the main line
   * (every card open / 1W/1M/1Y switch) and the forecast dashes (on demand,
   * once the user opts in via the find-forecast toggle).
   */
  _runReveal: function (chart, st, progressKey, rafKey, opts) {
    if (st[rafKey]) {
      try { cancelAnimationFrame(st[rafKey]); } catch (_) {}
      st[rafKey] = 0;
    }
    if (opts && opts.reducedMotion) {
      chart[progressKey] = 1;
      return;
    }
    var duration = (opts && opts.duration) || 650;
    var start = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    chart[progressKey] = 0;
    var step = function () {
      var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      var t = Math.max(0, Math.min(1, (now - start) / duration));
      chart[progressKey] = 1 - Math.pow(1 - t, 4); // easeOutQuart
      try { chart.draw(); } catch (_) {}
      if (t < 1) {
        st[rafKey] = requestAnimationFrame(step);
      } else {
        st[rafKey] = 0;
        chart[progressKey] = 1;
      }
    };
    st[rafKey] = requestAnimationFrame(step);
  },
  startReveal: function (chart, opts) {
    try {
      if (!chart) return;
      this._runReveal(chart, this._getState(chart), '$ppxRevealProgress', 'revealRaf', opts);
    } catch (_) {}
  },
  startForecastReveal: function (chart, opts) {
    try {
      if (!chart) return;
      this._runReveal(chart, this._getState(chart), '$ppxForecastRevealProgress', 'forecastRevealRaf', opts);
    } catch (_) {}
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
      if (typeof window !== 'undefined' && typeof window.ppxResolvedTheme === 'function') {
        return window.ppxResolvedTheme() === 'dark';
      }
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
        var reveal = chart.$ppxRevealProgress;
        if (Number.isFinite(reveal) && reveal < 1) {
          var revealX = area.left + (area.right - area.left) * Math.max(0, reveal);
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
      // Static "today" boundary between real data and the forecast gutter —
      // always visible (independent of reveal/collapsed state) whenever this
      // window has a forecast at all, so it never pops in/out on its own.
      this._drawForecastDivider(chart);
      // Hold the forecast annotation back until the line finishes drawing in,
      // so the predicted dots don't appear ahead of the real line during reveal.
      // (The reveal's own rAF loop already redraws every frame through progress
      // 1, so this naturally fires once the wipe reaches the right edge.)
      if (!Number.isFinite(chart.$ppxRevealProgress) || chart.$ppxRevealProgress >= 1) this._drawForecast(chart);
      if (!this._hasActive(chart)) return;
      var ds = chart.data && chart.data.datasets && chart.data.datasets[0] ? chart.data.datasets[0] : null;
      if (!ds) return;
      this._restore(ds, st.orig);
      st.orig = null;
    } catch (_) {}
  },
  /**
   * Vertical dashed rule marking where real data ends and the forecast
   * gutter begins — drawn at the chart-area edge (the last real point lands
   * here since layout.padding.right reserves the gutter beyond it).
   */
  _drawForecastDivider: function (chart) {
    try {
      var fc = chart && chart.$ppxForecast;
      if (!fc || !fc.values || !fc.values.length) return;
      if (chart.$ppxEmptyMessage) return;
      // Only a "there's more over here" hint while collapsed — once the user
      // has opened the forecast, the dashed forecast line itself is the marker.
      if (chart.$ppxForecastVisible) return;
      var ctx = chart.ctx;
      var area = chart.chartArea;
      if (!ctx || !area) return;
      var x = area.right;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = cssVar('--chart-forecast-divider', cssVar('--chart-grid-muted', 'rgba(128,128,128,0.35)'));
      ctx.globalAlpha = 1;
      ctx.moveTo(x, area.top);
      ctx.lineTo(x, area.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } catch (_) {}
  },
  /**
   * Predicted-next-update annotation: dashed segment drawn in the fixed right
   * gutter reserved via layout.padding.right, so its footprint is identical on
   * 1W/1M/1Y regardless of how many labels the window holds.
   */
  _drawForecast: function (chart) {
    try {
      var fc = chart && chart.$ppxForecast;
      var vals = fc && fc.values;
      var ctx = chart && chart.ctx;
      var area = chart && chart.chartArea;
      if (!vals || !vals.length || !ctx || !area) return;
      if (chart.$ppxEmptyMessage) return;
      // Hidden by default — only drawn once the user opts in via the
      // find-forecast toggle (see homeDetailSyncForecastToggleUi).
      if (!chart.$ppxForecastVisible) return;
      var meta = typeof chart.getDatasetMeta === 'function' ? chart.getDatasetMeta(0) : null;
      var pts = meta && meta.data ? meta.data : [];
      var last = null;
      var prev = null;
      for (var i = pts.length - 1; i >= 0; i--) {
        var el = pts[i];
        if (el && !el.skip && Number.isFinite(el.x) && Number.isFinite(el.y)) {
          if (!last) { last = el; }
          else { prev = el; break; }
        }
      }
      if (!last) return;
      var yScale = chart.scales && chart.scales.y;
      var gutter = Number.isFinite(chart.$ppxForecastGutter) ? chart.$ppxForecastGutter : 64;
      var dotR = 3.5;
      var xStart = last.x + 2;
      var xFinal = area.right + gutter - dotR - 3;
      if (xFinal <= xStart + 8 * vals.length) return;
      // Predicted points spread evenly across the gutter, at their price heights.
      var out = [];
      for (var k = 0; k < vals.length; k++) {
        var px = xStart + ((xFinal - xStart) * (k + 1)) / vals.length;
        var py = yScale && typeof yScale.getPixelForValue === 'function'
          ? yScale.getPixelForValue(vals[k])
          : last.y;
        if (!Number.isFinite(py)) py = last.y;
        py = Math.max(area.top + 4, Math.min(area.bottom - 4, py));
        out.push({ x: px, y: py });
      }
      var stroke = cssVar('--chart-forecast-line', cssVar('--chart-line-muted', '#9ca3af'));
      // Match the main line's smoothed look: leave the last point along the line's
      // exit slope, then ease from dot to dot (cubic beziers, monotone-style).
      var exitSlope = prev && last.x - prev.x > 0 ? (last.y - prev.y) / (last.x - prev.x) : 0;
      ctx.save();
      // Same left-to-right wipe as the main line (see startForecastReveal),
      // clipped to the forecast's own xStart..xFinal span rather than the
      // full chart width so the dashes visibly "grow" out of the last point.
      var fcReveal = chart.$ppxForecastRevealProgress;
      var fcClipT = Number.isFinite(fcReveal) ? Math.max(0, Math.min(1, fcReveal)) : 1;
      if (fcClipT < 1) {
        var fcClipRight = xStart + (xFinal + dotR + 3 - xStart) * fcClipT;
        ctx.beginPath();
        ctx.rect(area.left, area.top, Math.max(0, fcClipRight - area.left), area.bottom - area.top);
        ctx.clip();
      }
      /* Uncertainty band: walk-forward p10–p90 error quantiles around the
         predicted path, tapering out of the last known point so the fan
         visually communicates "the further out, the less certain". */
      var band = fc.band;
      if (band && band.lo && band.hi && yScale && typeof yScale.getPixelForValue === 'function') {
        var clampY = function (v) {
          var py = yScale.getPixelForValue(v);
          if (!Number.isFinite(py)) py = last.y;
          return Math.max(area.top + 2, Math.min(area.bottom - 2, py));
        };
        ctx.beginPath();
        ctx.moveTo(xStart, last.y);
        for (var bi = 0; bi < out.length && bi < band.hi.length; bi++) {
          ctx.lineTo(out[bi].x, clampY(band.hi[bi]));
        }
        for (var bj = Math.min(out.length, band.lo.length) - 1; bj >= 0; bj--) {
          ctx.lineTo(out[bj].x, clampY(band.lo[bj]));
        }
        ctx.closePath();
        ctx.fillStyle = stroke;
        ctx.globalAlpha = 0.1;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.lineCap = 'butt';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = stroke;
      ctx.globalAlpha = 1;
      ctx.moveTo(xStart, last.y);
      var cx = xStart;
      var cy = last.y;
      for (var s = 0; s < out.length; s++) {
        var seg = out[s];
        var dx = seg.x - cx;
        var cp1y = cy;
        if (s === 0) {
          var maxBow = Math.max(8, Math.abs(seg.y - cy));
          cp1y = cy + Math.max(-maxBow, Math.min(maxBow, exitSlope * dx * 0.35));
          cp1y = Math.max(area.top + 2, Math.min(area.bottom - 2, cp1y));
        }
        ctx.bezierCurveTo(cx + dx * 0.35, cp1y, seg.x - dx * 0.35, seg.y, seg.x, seg.y);
        cx = seg.x;
        cy = seg.y;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      // Crosshair in the forecast zone: the main hover line lives in the plugin's
      // active-element path, which the gutter (no data elements) never enters.
      var hoverX = chart.$ppxScrubCursorX;
      if (Number.isFinite(hoverX) && hoverX > last.x + 4) {
        var lx = Math.min(hoverX, xFinal + dotR + 2);
        var lw = parseFloat(cssVar('--chart-hover-line-width', '0.75'));
        if (!Number.isFinite(lw)) lw = 0.75;
        var la = parseFloat(cssVar('--chart-hover-line-alpha', '0.08'));
        if (!Number.isFinite(la)) la = 0.08;
        ctx.beginPath();
        ctx.strokeStyle = cssVar('--chart-hover-line', cssVar('--chart-crosshair', 'rgba(0,0,0,0.14)'));
        ctx.lineWidth = Math.max(0.5, Math.min(1.25, lw));
        ctx.globalAlpha = Math.min(1, Math.max(0.04, la));
        ctx.moveTo(lx, area.top);
        ctx.lineTo(lx, area.bottom);
        ctx.stroke();
        ctx.globalAlpha = 1;
        // Grey dot on the nearest predicted point — mirrors the data-zone
        // hover dot, which never renders here (the gutter has no elements).
        var nearIdx = 0;
        var nearDist = Infinity;
        for (var di = 0; di < out.length; di++) {
          var dd = Math.abs(hoverX - out[di].x);
          if (dd < nearDist) { nearDist = dd; nearIdx = di; }
        }
        var nearDot = out[nearIdx];
        if (nearDot) {
          ctx.beginPath();
          ctx.fillStyle = stroke;
          ctx.arc(nearDot.x, nearDot.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.strokeStyle = cssVar('--chart-hover-dot-stroke', cssVar('--chart-crosshair-dot-stroke', 'rgba(255,255,255,0.9)'));
          ctx.lineWidth = 1;
          ctx.globalAlpha = 0.28;
          ctx.arc(nearDot.x, nearDot.y, 3.8, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
      var lastOut = out[out.length - 1];
      chart.$ppxForecastGeom = { x1: last.x, y1: last.y, x2: lastOut.x, y2: lastOut.y, pts: out };
    } catch (_) {}
  },
};

var _homeDetailScrubActive = false;
var _homeDetailScrubPointerId = null;
var _homeDetailScrubPointerType = null;
var _homeDetailScrubRaf = 0;
var _homeDetailScrubPendingEv = null;
var _homeDetailScrubCtx = null;
var _homeDetailScrubLastIndex = null;
var _homeDetailScrubLastHapticAt = 0;
/* Where the mouse was when the sheet opened. Chrome fires a synthetic
   pointermove when the sheet slides under a stationary cursor, which used to
   engage the hover scrub on its own — the card opened with a crosshair parked
   on whatever date happened to be under the mouse. Hover only takes over once
   the pointer has actually moved. */
var _homeDetailLastMousePt = null;
var _homeDetailHoverOrigin = null;

function homeDetailScrubMaybeHapticTick() {
  if (!_homeDetailScrubActive) return;
  if (_homeDetailScrubPointerType === 'mouse') return;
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
  if (now - (_homeDetailScrubLastHapticAt || 0) < 90) return;
  _homeDetailScrubLastHapticAt = now;
  try {
    navigator.vibrate(8);
  } catch (_) {}
}

function homeDetailSetXFollowLabel(xPx, text) {
  var ctx = _homeDetailScrubCtx;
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
    // Let the label ride into the forecast gutter (right of the chart area).
    var geom = ctx.chart.$ppxForecastGeom;
    if (geom && Number.isFinite(geom.x2)) maxX = Math.max(maxX, geom.x2);
    var xc = Math.max(minX, Math.min(maxX, x));
    el.style.left = xc + 'px';
    el.style.transform = 'translateX(-50%)';
  } catch (_) {}
}

function homeDetailHasFiniteRowValue(row, key) {
  if (!row || !key) return false;
  try {
    var v = typeof asNum === 'function' ? asNum(row[key]) : parseFloat(String(row[key]).replace(/,/g, ''));
    return Number.isFinite(v);
  } catch (_) {
    return false;
  }
}

function homeDetailFirstFiniteRow(rows, key) {
  var src = rows || [];
  for (var i = 0; i < src.length; i++) {
    if (homeDetailHasFiniteRowValue(src[i], key)) return src[i];
  }
  return null;
}

function homeDetailApplyChartHeaderFromRow(pointRow, opts) {
  var ctx = _homeDetailScrubCtx;
  if (!ctx || !ctx.selectedSpec || !ctx.selectedKey) return;
  var selectedSpec = ctx.selectedSpec;
  var key = ctx.selectedKey;
  if (!pointRow || !homeDetailHasFiniteRowValue(pointRow, key)) return;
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
    homeSwapTextEl(chartSubEl, chunks.join(' · '));
  }
  if (chartPriceEl) {
    var dur = _homeDetailScrubActive ? 150 : 340;
    homeDetailApplyBigPrice(chartPriceEl, selectedSpec.sym, pointRow[key], selectedSpec.dec, usdInfo, {
      durationMs: dur,
      scrub: _homeDetailScrubActive,
      extraBlurPx: _homeDetailScrubActive ? ctx.scrubBlurPx : 0,
      countryId: baseRow && baseRow.countryId,
    });
  }
  if (chartDeltaEl) {
    var delta = homeDetailFmtDeltaLine(
      selectedSpec.sym,
      pointRow[key],
      baseRow ? baseRow[key] : null,
      selectedSpec.dec,
      usdInfo,
      baseRow && baseRow.countryId
    );
    var scrubKey = homeDetailDeltaScrubAnimKey(ctx.idleAnimKey);
    var scrubFrom =
      _homeDetailLastDeltaNums && _homeDetailDeltaAnimKey === scrubKey
        ? _homeDetailLastDeltaNums
        : null;
    var scrubDur = _homeDetailScrubActive ? 220 : 300;
    homeDetailApplyChartDelta(chartDeltaEl, delta, {
      animate: true,
      animKey: scrubKey,
      from: scrubFrom,
      durationMs: scrubDur,
    });
  }
}

function homeDetailScrubSetActiveIndex(idx, opts) {
  var ctx = _homeDetailScrubCtx;
  if (!ctx || !ctx.chart || !ctx.sliceRows || !ctx.sliceRows.length) return;
  var chart = ctx.chart;
  var rows = ctx.sliceRows;
  var i = Math.max(0, Math.min(rows.length - 1, idx));

  // Walk outward to nearest finite value for selected key.
  var key = ctx.selectedKey;
  if (key) {
    if (!homeDetailHasFiniteRowValue(rows[i], key)) {
      var left = i - 1;
      var right = i + 1;
      var found = null;
      while (left >= 0 || right < rows.length) {
        if (left >= 0 && homeDetailHasFiniteRowValue(rows[left], key)) { found = left; break; }
        if (right < rows.length && homeDetailHasFiniteRowValue(rows[right], key)) { found = right; break; }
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
  var indexChanged = _homeDetailScrubLastIndex !== i;
  var cursorChanged = cursorX != null && ctx._lastSplitCursorX !== cursorX;
  if (!indexChanged && !cursorChanged) return;
  ctx._lastSplitCursorX = cursorX;
  _homeDetailScrubLastIndex = i;
  if (indexChanged) homeDetailScrubMaybeHapticTick();
  try {
    if (typeof chart.setActiveElements === 'function') {
      chart.setActiveElements([{ datasetIndex: 0, index: i }]);
    }
    chart.update('none');
  } catch (_) {}
  // Keep scrubbed date on the x-axis label only (not in the subtitle line).
  homeDetailApplyChartHeaderFromRow(rows[i], { includeDate: false });
  try {
    var actives = typeof chart.getActiveElements === 'function' ? chart.getActiveElements() : [];
    var el = actives && actives[0] && actives[0].element ? actives[0].element : null;
    var labelX = cursorX != null ? cursorX : el && Number.isFinite(el.x) ? el.x : null;
    if (labelX != null && Number.isFinite(labelX)) {
      var d = typeof fmtDateFromRow === 'function' ? fmtDateFromRow(rows[i]) : String(rows[i].date || '');
      homeDetailSetXFollowLabel(labelX, d);
    }
  } catch (_) {}
}

/**
 * Motion-blur amount for the big price digits, scaled to how fast the
 * pointer is sliding across the chart (px of canvas X per ms). Read once
 * per rAF-throttled scrub tick, so this is effectively "screen px moved
 * this frame" — a fast flick blurs the digits more, a slow drag barely
 * blurs at all, and letting go decays it back to 0 immediately (no lag).
 */
function homeDetailScrubBlurPxFromCursor(ctx, cursorX) {
  if (!ctx || !Number.isFinite(cursorX)) return 0;
  var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  var blur = 0;
  if (Number.isFinite(ctx._scrubVelX) && Number.isFinite(ctx._scrubVelAt)) {
    var dt = Math.max(1, now - ctx._scrubVelAt);
    var dx = Math.abs(cursorX - ctx._scrubVelX);
    var pxPerMs = dx / dt;
    // Additive on top of the digit pop-in's own baseline blur — a slow drag
    // adds ~0 (keeps today's look), a fast flick adds up to +6px.
    blur = Math.max(0, Math.min(6, (pxPerMs - 0.15) * 3));
  }
  ctx._scrubVelX = cursorX;
  ctx._scrubVelAt = now;
  return blur;
}

function homeDetailScrubUpdateFromEvent(ev) {
  var ctx = _homeDetailScrubCtx;
  if (!ctx || !ctx.chart || !ev) return;
  var chart = ctx.chart;
  var cursorX = homeDetailScrubEventCanvasX(ev, chart);
  ctx.scrubBlurPx = homeDetailScrubBlurPxFromCursor(ctx, cursorX);
  // Cursor right of the last real point → the forecast zone. This must catch the
  // whole gutter: it sits in layout padding, outside chartArea, where Chart.js
  // index-mode hit testing returns nothing.
  var geom = chart.$ppxForecastGeom;
  if (
    ctx.forecastRows &&
    ctx.forecastRows.length &&
    geom &&
    Number.isFinite(cursorX) &&
    Number.isFinite(geom.x1) &&
    cursorX > geom.x1 + 4
  ) {
    homeDetailScrubSetForecastActive(cursorX);
    return;
  }
  var idx = null;
  try {
    var els =
      typeof chart.getElementsAtEventForMode === 'function'
        ? chart.getElementsAtEventForMode(ev, 'index', { intersect: false }, false)
        : [];
    if (els && els.length && els[0] && Number.isFinite(els[0].index)) idx = els[0].index;
  } catch (_) {}
  if (idx == null) return;
  homeDetailScrubSetActiveIndex(idx, { cursorX: cursorX });
}

/** Scrub state for the gutter: keep the full line active, snap the dot/label to the nearest predicted point. */
function homeDetailScrubSetForecastActive(cursorX) {
  var ctx = _homeDetailScrubCtx;
  if (!ctx || !ctx.chart || !ctx.forecastRows || !ctx.forecastRows.length) return;
  var chart = ctx.chart;
  var geom = chart.$ppxForecastGeom;
  var dots = geom && geom.pts && geom.pts.length
    ? geom.pts
    : geom
      ? [{ x: geom.x2, y: geom.y2 }]
      : [];
  var k = 0;
  if (dots.length > 1 && Number.isFinite(cursorX)) {
    var best = Infinity;
    for (var i = 0; i < dots.length; i++) {
      var dist = Math.abs(cursorX - dots[i].x);
      if (dist < best) { best = dist; k = i; }
    }
  }
  k = Math.min(k, ctx.forecastRows.length - 1);
  var stateKey = 'forecast:' + k;
  var indexChanged = _homeDetailScrubLastIndex !== stateKey;
  var cursorChanged = cursorX != null && ctx._lastSplitCursorX !== cursorX;
  if (!indexChanged && !cursorChanged) return;
  _homeDetailScrubLastIndex = stateKey;
  ctx._lastSplitCursorX = cursorX != null ? cursorX : null;
  if (cursorX != null) {
    ctx.cursorCanvasX = cursorX;
    chart.$ppxScrubCursorX = cursorX;
  }
  if (indexChanged) homeDetailScrubMaybeHapticTick();
  try {
    if (typeof chart.setActiveElements === 'function') chart.setActiveElements([]);
    chart.update('none');
  } catch (_) {}
  homeDetailApplyChartHeaderFromRow(ctx.forecastRows[k], { includeDate: false });
  var dot = dots[k];
  // Label follows the cursor across the forecast zone (like dates do over
  // real data); the nearest dot only picks which step is quoted.
  var labelX = Number.isFinite(cursorX) ? cursorX : dot && dot.x;
  if (Number.isFinite(labelX)) {
    homeDetailSetXFollowLabel(labelX, 'Forecasted' + (k > 0 ? ' +' + (k + 1) : ''));
  }
}

function homeDetailScrubEnd() {
  _homeDetailScrubActive = false;
  _homeDetailScrubPointerId = null;
  _homeDetailScrubPointerType = null;
  _homeDetailScrubLastIndex = null;
  if (_homeDetailScrubRaf) {
    cancelAnimationFrame(_homeDetailScrubRaf);
    _homeDetailScrubRaf = 0;
  }
  if (_homeDetailScrubCtx) {
    _homeDetailScrubCtx._scrubVelX = null;
    _homeDetailScrubCtx._scrubVelAt = null;
    _homeDetailScrubCtx.scrubBlurPx = 0;
  }
  try {
    var cv = document.getElementById('app-home-detail-chart');
    var wrap = cv && cv.closest ? cv.closest('.chart-wrap') : null;
    if (wrap) wrap.classList.remove('is-chart-scrubbing');
  } catch (_) {}
  var ctx = _homeDetailScrubCtx;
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
    homeDetailApplyChartHeaderFromRow(ctx.idleRow, { includeDate: false });
    if (ctx.chartSubEl) homeSwapTextEl(ctx.chartSubEl, ctx.idleSubText || ctx.chartSubEl.textContent);
    if (ctx.xFollowEl) {
      ctx.xFollowEl.textContent = '';
      ctx.xFollowEl.classList.remove('is-on');
    }
    if (ctx.chartDeltaEl && ctx.idleDelta) {
      homeDetailApplyChartDelta(ctx.chartDeltaEl, ctx.idleDelta, { animate: true, animKey: ctx.idleAnimKey || '' });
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

function homeDetailEmptyChart(message) {
  homeDetailDestroyChart();
  const cv = document.getElementById('app-home-detail-chart');
  if (!cv || typeof window.Chart === 'undefined') return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const msg =
    String(message || '').trim() || 'No price history for this period';
  _homeDetailChart = new Chart(ctx, {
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
    _homeDetailChart.$ppxEmptyMessage = msg;
  } catch (_) {}
  try {
    const toggleBtn = document.getElementById('app-home-detail-forecast-toggle');
    if (toggleBtn) toggleBtn.hidden = true;
    const noteEl = document.getElementById('app-home-detail-forecast-note');
    if (noteEl) noteEl.hidden = true;
  } catch (_) {}
  homeDetailScheduleChartResize();
}

function homeDetailUpdateChart(payload) {
  const cv = document.getElementById('app-home-detail-chart');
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
      return new Date(t).toLocaleDateString(ppxIntlLocale(), { month: 'short', day: 'numeric' });
    } catch (_) {
      return String(raw == null ? '' : raw);
    }
  };
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)') &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Chart.js's own point-position tween is disabled: the ppxDetailLineReveal
  // clip mask (see startReveal) is the sole "line generating" animation, so
  // points must land at their final x/y immediately instead of sliding in
  // underneath the mask.
  const anim = false;
  const countryId = payload.countryId;
  const usdInfo = homeDetailUsdInfo(countryId, countryId != null ? homeCurrencyForCountryId(countryId) : null);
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
    const padded = homeDetailPadSinglePointChart(chartLabels, data);
    chartLabels = padded.labels;
    data = padded.data;
    chartFinite = padded.finite;
    const pt = homeDetailChartPointStyle(data);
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
    homeDetailEmptyChart();
    return;
  }
  // Forecast rendered as a right-gutter annotation (see the plugin's afterDraw).
  const fc = payload.forecast || null;
  const fcChartVals =
    fc && fc.points
      ? fc.points
          .map(function (p) { return usdInfo.usdMode ? p.value * usdInfo.usdMult : p.value; })
          .filter(function (v) { return Number.isFinite(v); })
      : [];
  const fcBand =
    fc && Number.isFinite(fc.q10) && Number.isFinite(fc.q90) && fcChartVals.length
      ? {
          /* q10 is the (negative) low error, q90 the high: value*(1+q) brackets
             where the actual landed 80% of the time in the backtest. */
          lo: fcChartVals.map(function (v) { return v * (1 + Math.min(fc.q10, 0)); }),
          hi: fcChartVals.map(function (v) { return v * (1 + Math.max(fc.q90, 0)); }),
        }
      : null;
  const fcActive = fcChartVals.length > 0;
  // Time-proportional gutter: the forecast steps get the same per-step pixel
  // spacing as the visible data, so 1W shows a wide horizon and 1Y a narrow
  // one. gutter = W·s/(n−1+s) solves spacing circularity (plot = W − gutter).
  // Clamped: min keeps three dots past the plugin's legibility bail-out
  // (8px/step), max stops a sparse 1W slice from eating half the card.
  let fcGutter;
  if (fcActive) {
    const fcSteps = fcChartVals.length;
    const fcPtCount = Math.max(2, chartFinite);
    const fcW = cv.clientWidth || 400;
    fcGutter = Math.round((fcW * fcSteps) / (fcPtCount - 1 + fcSteps));
    // Min raised from the dash-legibility floor (36) to fit the find-forecast
    // toggle (icon + wrapped label) that now lives in this gutter when collapsed.
    fcGutter = Math.max(96, Math.min(Math.round(fcW * 0.42), fcGutter));
  } else {
    // No forecast (by design or missing): full chart width — do not reserve a
    // runway that reads as empty deadspace past the last real point.
    fcGutter = 0;
  }
  const chartPad = { top: 14, bottom: 6, left: 0, right: fcGutter };
  let fcMin = fcActive ? Math.min.apply(null, fcChartVals) : null;
  let fcMax = fcActive ? Math.max.apply(null, fcChartVals) : null;

  /* A price that never moved over the window (common: regulated markets, short
     ranges) has zero spread, and Chart.js then fits the axis from 0 to the value
     — the line pins itself to the very top of the card and the fill below it
     reads as an empty grey box. Give a flat series its own band so the line sits
     in the middle and looks like the deliberately-flat price it is. */
  const plotted = [];
  nextDs.forEach(function (ds) {
    (ds.data || []).forEach(function (v) {
      if (typeof v === 'number' && Number.isFinite(v)) plotted.push(v);
    });
  });
  if (plotted.length) {
    const dataMin = Math.min.apply(null, plotted);
    const dataMax = Math.max.apply(null, plotted);
    const spread = dataMax - dataMin;
    const mid = (dataMax + dataMin) / 2;
    /* "Flat enough" is relative: a 0.001 wiggle on a $1 price is still a flat
       line to the eye, and would otherwise be stretched to fill the card. */
    if (spread <= Math.abs(mid) * 0.002) {
      const halfBand = Math.max(Math.abs(mid) * 0.08, 0.01);
      fcMin = fcMin != null ? Math.min(fcMin, mid - halfBand) : mid - halfBand;
      fcMax = fcMax != null ? Math.max(fcMax, mid + halfBand) : mid + halfBand;
    }
  }
  const stashForecastRefs = function (chart) {
    chart.$ppxForecast = fcActive ? { values: fcChartVals, band: fcBand } : null;
    chart.$ppxForecastGutter = fcGutter;
    if (!fcActive) chart.$ppxForecastGeom = null;
    // Hidden by default on every (re)paint — card open, tab switch, fuel
    // switch — the user opts back in per paint via the find-forecast toggle.
    chart.$ppxForecastVisible = false;
    chart.$ppxForecastRevealProgress = 0;
    homeDetailSyncForecastToggleUi(chart);
  };
  const tickColor = cssVar('--chart-tick', 'rgba(0,0,0,0.45)');
  const gridColor = cssVar('--chart-grid', 'rgba(0,0,0,0.06)');
  const yTickColor = cssVar('--chart-tick-muted', 'rgba(0,0,0,0.32)');
  const yGridColor = cssVar('--chart-grid-muted', 'rgba(0,0,0,0.035)');
  if (_homeDetailChart) {
    try {
      homeDetailResetCrosshairPluginState(_homeDetailChart);
      _homeDetailChart.options.animation = anim;
      _homeDetailChart.options.transitions = prefersReducedMotion
        ? undefined
        : { active: { animation: anim }, resize: { animation: false } };
      _homeDetailChart.options.layout = { padding: chartPad };
      _homeDetailChart.options.interaction = { mode: 'index', intersect: false, axis: 'x' };
      _homeDetailChart.options.plugins = _homeDetailChart.options.plugins || {};
      _homeDetailChart.options.plugins.tooltip = { enabled: false };
      _homeDetailChart.options.scales = _homeDetailChart.options.scales || {};
      _homeDetailChart.options.scales.x = Object.assign({}, _homeDetailChart.options.scales.x, {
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
      _homeDetailChart.options.scales.y = Object.assign({}, _homeDetailChart.options.scales.y, {
        display: false,
        border: { display: false },
        // Keep the predicted values inside the y-range so the gutter dots never clip.
        suggestedMin: fcMin != null ? fcMin : undefined,
        suggestedMax: fcMax != null ? fcMax : undefined,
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
                isoCurrency: usdInfo && usdInfo.ccy ? usdInfo.ccy : null,
              });
            }
            return v;
          },
        },
      });
      _homeDetailChart.data.labels = chartLabels;
      _homeDetailChart.data.datasets = nextDs;
      try {
        delete _homeDetailChart.$ppxEmptyMessage;
      } catch (_) {}
      _homeDetailChart.config.plugins = [_ppxDetailCrosshairPlugin];
      stashForecastRefs(_homeDetailChart);
      _homeDetailChart.update();
      _ppxDetailCrosshairPlugin.startReveal(_homeDetailChart, { reducedMotion: prefersReducedMotion });
      homeDetailScheduleChartResize();
      return;
    } catch (_) {
      homeDetailDestroyChart();
    }
  }
  _homeDetailChart = new Chart(ctx, {
    type: 'line',
    data: { labels: chartLabels, datasets: nextDs },
    plugins: [_ppxDetailCrosshairPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: anim,
      layout: { padding: chartPad },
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
          suggestedMin: fcMin != null ? fcMin : undefined,
          suggestedMax: fcMax != null ? fcMax : undefined,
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
                  isoCurrency: usdInfo && usdInfo.ccy ? usdInfo.ccy : null,
                });
              }
              return v;
            },
          },
        },
      },
    },
  });
  stashForecastRefs(_homeDetailChart);
  _ppxDetailCrosshairPlugin.startReveal(_homeDetailChart, { reducedMotion: prefersReducedMotion });
  homeDetailScheduleChartResize();
}

/** Center the find-forecast toggle over the reserved gutter (see fcGutter above). */
function homeDetailPositionForecastToggle(chart) {
  const btn = document.getElementById('app-home-detail-forecast-toggle');
  if (!btn || !chart || !chart.chartArea) return;
  const area = chart.chartArea;
  const gutter = Number.isFinite(chart.$ppxForecastGutter) ? chart.$ppxForecastGutter : 64;
  btn.style.left = (area.right + gutter / 2) + 'px';
}

/** Show/hide the find-forecast toggle: visible only while forecast data exists and hasn't been revealed yet. */
function homeDetailSyncForecastToggleUi(chart) {
  const btn = document.getElementById('app-home-detail-forecast-toggle');
  if (!btn) return;
  const fcActive = !!(chart && chart.$ppxForecast && chart.$ppxForecast.values && chart.$ppxForecast.values.length);
  const shouldShow = fcActive && !(chart && chart.$ppxForecastVisible);
  btn.hidden = !shouldShow;
  /* Advertise the track record on the toggle itself, so the accuracy is the
     reason to reveal the forecast — not something you only find after. */
  const accEl = document.getElementById('app-home-detail-forecast-toggle-acc');
  if (accEl) {
    const acc = shouldShow && chart ? chart.$ppxForecastAcc : null;
    if (acc && Number.isFinite(acc.pct) && Number.isFinite(acc.n)) {
      const t = typeof window.ppxT === 'function' ? window.ppxT : function (k, v) { return k; };
      const s = t('forecast.accuracyShort', { pct: String(acc.pct) });
      accEl.textContent = s && s !== 'forecast.accuracyShort' ? s : acc.pct + '% accurate';
      accEl.hidden = false;
    } else {
      accEl.hidden = true;
      accEl.textContent = '';
    }
  }
  if (shouldShow) homeDetailPositionForecastToggle(chart);
}

function homeDetailShowShell(row) {
  const parts = homeRowDisplayParts(row);
  const spec = homeDetailHighlightSpec(row);
  const titleEl = document.getElementById('app-home-detail-hi-title');
  const subEl = document.getElementById('app-home-detail-hi-sub');
  const chartTitleEl = document.getElementById('app-home-detail-chart-title');
  const chartSubEl = document.getElementById('app-home-detail-chart-sub');
  const chartPriceEl = document.getElementById('app-home-detail-chart-price');
  const chartDeltaEl = document.getElementById('app-home-detail-chart-delta');
  homeDetailSyncChartFlag(row && row.countryId);
  if (titleEl) titleEl.textContent = spec.title || parts.region || parts.country || '—';
  if (subEl) subEl.textContent = '—';
  if (chartTitleEl) chartTitleEl.textContent = parts.country || spec.countryName || '—';
  if (chartSubEl) chartSubEl.textContent = '—';
  if (chartPriceEl) {
    homeDetailResetPriceAnimState(chartPriceEl);
    chartPriceEl.textContent = '—';
  }
  if (chartDeltaEl) {
    homeDetailResetDeltaAnimState();
    homeDetailApplyChartDelta(chartDeltaEl, { text: '—', dir: 'flat' }, { animate: false });
  }
  const forecastToggleBtn = document.getElementById('app-home-detail-forecast-toggle');
  if (forecastToggleBtn) forecastToggleBtn.hidden = true;
  const forecastNoteElShell = document.getElementById('app-home-detail-forecast-note');
  if (forecastNoteElShell) forecastNoteElShell.hidden = true;
}

function homeDetailSyncChartFlag(countryId) {
  const flagEl = document.getElementById('app-home-detail-chart-flag');
  if (!flagEl) return;
  const iso2 = homeFlagIso2ForCountryId(countryId);
  if (iso2) {
    flagEl.className = `app-home-flag fi fi-${iso2}`;
    try { delete flagEl.dataset.countryId; } catch (_) {}
  } else {
    flagEl.className = 'app-home-flag app-home-flag--placeholder';
    const cid = countryId != null ? String(countryId) : '';
    if (cid) flagEl.dataset.countryId = cid;
    else {
      try { delete flagEl.dataset.countryId; } catch (_) {}
    }
  }
}

function homeDetailTitleCaseSubtitleRegion(text) {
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

function homeDetailTitleCaseSubtitleFuel(text) {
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

function homeDetailPaintFromSeries(row, seriesAsc, epoch) {
  if (epoch != null && epoch !== _homeDetailRenderEpoch) return;
  _homeDetailActiveRow = row || null;
  _homeDetailActiveSeriesAsc = seriesAsc || null;
  homeDetailScrubEnd();
  const forecastNoteEl = document.getElementById('app-home-detail-forecast-note');
  if (forecastNoteEl) forecastNoteEl.hidden = true;
  const chartPriceElEarly = document.getElementById('app-home-detail-chart-price');
  const chartDeltaElEarly = document.getElementById('app-home-detail-chart-delta');
  homeDetailSyncNumAnimEpoch(epoch, chartPriceElEarly, chartDeltaElEarly);
  if (!seriesAsc || !seriesAsc.length) {
    homeDetailEmptyChart();
    return;
  }
  const spec = homeDetailHighlightSpec(row, seriesAsc);
  const { row: rSel } = selectLatestHighlightRow(seriesAsc);
  const titleEl = document.getElementById('app-home-detail-hi-title');
  const subEl = document.getElementById('app-home-detail-hi-sub');
  const chartTitleEl = document.getElementById('app-home-detail-chart-title');
  const chartSubEl = document.getElementById('app-home-detail-chart-sub');
  const chartPriceEl = document.getElementById('app-home-detail-chart-price');
  const chartDeltaEl = document.getElementById('app-home-detail-chart-delta');
  homeDetailSyncChartFlag(row && row.countryId);
  if (titleEl) titleEl.textContent = spec.title;
  /* Overview subtitle (last/next update) is painted after forecastPt below. */
  if (subEl) subEl.textContent = '—';
  const selectedKey = homeDetailResolveSelectedKey(row);
  // If the current range has nothing to plot for this fuel (e.g. a weekly SG
  // grade whose latest point predates the 1W/1M window), open on the shortest
  // range that does — the chart never mounts on an empty window, and the tab
  // for that empty range is dropped by homeDetailSyncTimelineTabsUi.
  {
    const _visRanges = homeDetailVisibleTimelineRanges(row && row.countryId, seriesAsc, selectedKey);
    if (_visRanges.length && _visRanges.indexOf(_homeDetailTimelineRange) === -1) {
      _homeDetailTimelineRange = _visRanges[0];
    }
  }
  const displaySpec = homeDetailResolveFuelSpec(row, spec, selectedKey);
  const selectedChartKey = selectedKey ? (spec.chartKeys || []).find(function (k) { return k.key === selectedKey; }) : null;
  const parts = homeRowDisplayParts(row);
  const fuelLabelRaw =
    (selectedChartKey && selectedChartKey.label) ||
    (displaySpec && displaySpec.label) ||
    '';
  const fuelLabel = homeDetailTitleCaseSubtitleFuel(fuelLabelRaw);
  const usdInfo = homeDetailUsdInfo(+row.countryId, displaySpec ? displaySpec.sym : null);
  const deltaKey = (displaySpec && displaySpec.key) || selectedKey;
  const wDelta = deltaKey
    ? homeDetailWindowDeltaSpec(seriesAsc, deltaKey)
    : { curRow: null, prevRow: null, dir: 'flat', pct: null };
  const wCur = wDelta && wDelta.curRow ? wDelta.curRow : rSel;
  const wPrev = wDelta && wDelta.prevRow ? wDelta.prevRow : null;
  const regionLabel = homeDetailTitleCaseSubtitleRegion(String(spec.title || parts.region || 'National').trim());
  const ccyLabel = usdInfo && usdInfo.usdMode
    ? usdInfo.ccy
    : (displaySpec && displaySpec.sym ? displaySpec.sym : (usdInfo && usdInfo.ccy ? usdInfo.ccy : ''));
  if (chartTitleEl) chartTitleEl.textContent = parts.country || spec.countryName || '—';
  if (chartSubEl) {
    const chunks = [regionLabel, fuelLabel ? fuelLabel : null, ccyLabel ? ccyLabel : null].filter(Boolean);
    chartSubEl.textContent = chunks.join(' · ');
  }
  let sliceBaseEarly = selectedKey
    ? homeDetailSeriesSlice(seriesAsc, selectedKey)
    : homeDetailWindowSlice(seriesAsc);
  if (selectedKey && sliceBaseEarly && sliceBaseEarly.length) {
    // Trim leading/trailing rows with no value for the selected fuel (e.g. BUDI95
    // only exists from its rollout): otherwise the line starts or ends mid-chart
    // with dead space at the edges. Interior gaps still render via spanGaps.
    let a = 0;
    let b = sliceBaseEarly.length - 1;
    while (a <= b && !homeDetailHasFinitePrice(sliceBaseEarly[a], selectedKey)) a++;
    while (b >= a && !homeDetailHasFinitePrice(sliceBaseEarly[b], selectedKey)) b--;
    if (b >= a && (a > 0 || b < sliceBaseEarly.length - 1)) {
      sliceBaseEarly = sliceBaseEarly.slice(a, b + 1);
    }
  }
  const chartCid = row && row.countryId != null ? +row.countryId : null;
  const chartDisplaySym = displaySpec && displaySpec.sym ? displaySpec.sym : null;
  // Predicted next-update point: drawn as a fixed-width gutter annotation to the
  // right of the plot (never a data point — a category axis would give it a full
  // label slot, which dominates sparse windows and vanishes on dense ones).
  // Requires ≥2 real points in the window AND the last slice row finite for the fuel
  // (guarantees the dashed segment attaches to the end of the drawn line).
  const sliceLastRowEarly = sliceBaseEarly && sliceBaseEarly.length
    ? sliceBaseEarly[sliceBaseEarly.length - 1]
    : null;
  const realFiniteInSlice = selectedKey
    ? (sliceBaseEarly || []).filter(function (r) { return homeDetailHasFinitePrice(r, selectedKey); }).length
    : 0;
  const fcIsFlat =
    isSubsidizedCountry(chartCid, selectedKey) ||
    isSubsidizedCountry(chartCid, displaySpec && displaySpec.preset);
  const fcEntry = fcIsFlat ? null : homeForecastModelEntry(chartCid, selectedKey);
  const forecastPt =
    selectedKey &&
    realFiniteInSlice >= 2 &&
    homeDetailHasFinitePrice(sliceLastRowEarly, selectedKey) &&
    typeof forecastNextPricePoint === 'function'
      ? forecastNextPricePoint(seriesAsc, selectedKey, {
          // Subsidy rules are keyed by fuel key (e.g. ron95_budi95); the display
          // preset only matches for some fuels, so check both.
          flat: fcIsFlat,
          steps: HOME_DETAIL_FORECAST_MAX_STEPS,
          crude:
            fcEntry && fcEntry.model !== 'trend' && homeLocalCrudeSeries(fcEntry.ccy)
              ? {
                  model: fcEntry.model,
                  beta: fcEntry.beta,
                  betaUp: fcEntry.betaUp,
                  betaDn: fcEntry.betaDn,
                  theta: fcEntry.theta,
                  size: fcEntry.size,
                  lagDays: fcEntry.lagDays,
                  brent: homeLocalCrudeSeries(fcEntry.ccy),
                }
              : undefined,
        })
      : null;
  const fcKeep = forecastPt ? homeDetailForecastStepsForWindow(forecastPt.intervalDays) : 0;
  const forecastDisplayPts =
    forecastPt && forecastPt.points && fcKeep > 0
      ? forecastPt.points
          .slice(0, fcKeep)
          .map(function (p) {
            const v =
              selectedKey && chartCid != null && chartDisplaySym
                ? homeConvertStoragePrice(p.value, chartCid, chartDisplaySym)
                : p.value;
            return { dateIso: p.dateIso, value: v };
          })
          .filter(function (p) { return p.value != null && Number.isFinite(p.value); })
      : null;
  const sliceRowsEarly = (sliceBaseEarly || []).map(function (r) {
    const out = Object.assign({}, r, { __label: r.date });
    if (selectedKey && chartCid != null && chartDisplaySym) {
      const raw = asNum(r[selectedKey]);
      if (raw != null && Number.isFinite(raw)) {
        out[selectedKey] = homeConvertStoragePrice(raw, chartCid, chartDisplaySym);
      }
    }
    return out;
  });
  const labelsEarly = sliceRowsEarly.map(function (r) { return r.__label; });
  const oneKeyEarly = selectedKey
    ? [{ key: selectedKey, label: fuelLabelRaw || '', color: null }]
    : [];
  const builtDsEarly = labelsEarly.length ? buildChartSeries(sliceRowsEarly, oneKeyEarly, labelsEarly) : [];
  const firstDataEarly = builtDsEarly[0] && builtDsEarly[0].data ? builtDsEarly[0].data : [];
  const chartTrendEarly = homeDetailTrendDirFromValues(firstDataEarly);
  let trendDirEarly =
    chartTrendEarly !== 'flat'
      ? chartTrendEarly
      : wDelta && wDelta.dir
        ? wDelta.dir
        : 'flat';

  if (chartPriceEl) {
    if (!displaySpec) {
      homeDetailResetPriceAnimState(chartPriceEl);
      chartPriceEl.textContent = '—';
    } else {
      homeDetailApplyBigPrice(
        chartPriceEl,
        displaySpec.sym,
        wCur ? wCur[displaySpec.key] : null,
        displaySpec.dec,
        usdInfo,
        { countryId: row.countryId }
      );
    }
  }
  const idleAnimKey = homeDetailDeltaAnimContextKey(row, selectedKey);
  let idleDelta = displaySpec
    ? homeDetailFmtDeltaLine(
        displaySpec.sym,
        wCur ? wCur[displaySpec.key] : null,
        wPrev ? wPrev[displaySpec.key] : null,
        displaySpec.dec,
        usdInfo,
        row.countryId
      )
    : { text: '—', dir: 'flat' };
  if (idleDelta.dir === 'flat' && trendDirEarly !== 'flat' && displaySpec && wDelta && wDelta.prevRow) {
    const retry = homeDetailFmtDeltaLine(
      displaySpec.sym,
      wDelta.curRow ? wDelta.curRow[displaySpec.key] : null,
      wDelta.prevRow[displaySpec.key],
      displaySpec.dec,
      usdInfo,
      row.countryId
    );
    if (retry.dir !== 'flat') idleDelta = retry;
    else idleDelta = Object.assign({}, idleDelta, { dir: trendDirEarly });
  }
  if (chartDeltaEl) {
    const delta = idleDelta;
    const animKey = idleAnimKey;
    const from =
      _homeDetailLastDeltaNums && animKey === _homeDetailDeltaAnimKey
        ? _homeDetailLastDeltaNums
        : null;
    homeDetailApplyChartDelta(chartDeltaEl, delta, { animate: true, animKey: animKey, from: from });
  }
  homeDetailSyncTimelineTabsUi();

  /* Overview subtitle: single muted line — "Updated 5d ago · Next update ~Jul 16".
     Rides on the same forecastPt honesty guards as the old meta rows — irregular
     cadence / stale feed / too little history → no next-update clause. */
  const t = typeof window.ppxT === 'function' ? window.ppxT : function (k) { return k; };
  const overviewSubParts = [];
  const latestMsForDetail = parseRowDateMs(rSel.date);
  if (Number.isFinite(latestMsForDetail)) {
    const days = Math.max(0, Math.floor((Date.now() - latestMsForDetail) / 86400000));
    const ageLabel = days === 0 ? 'today' : days + 'd ago';
    overviewSubParts.push(t('detail.lastUpdated', { rel: ageLabel }));
  }
  if (forecastPt && Number.isFinite(forecastPt.dateMs)) {
    let dateStr = forecastPt.dateIso;
    try {
      dateStr = new Date(forecastPt.dateMs).toLocaleDateString(ppxIntlLocale(), {
        day: 'numeric',
        month: 'short',
      });
    } catch (_) {}
    overviewSubParts.push(t('detail.nextUpdateExpected', { date: dateStr }));
  }
  if (subEl) {
    subEl.textContent = overviewSubParts.length ? overviewSubParts.join(' · ') : '—';
  }

  /* Overview card: subtitle + source + My Car (fuel grade list removed). */
  homeDetailRenderSource(row, latestMsForDetail);
  /* My Car: the price as money, in its own sub-section so it never reads as
     more fuel prices. Hidden entirely without a saved profile. */
  homeDetailRenderMyCar(rSel, displaySpec, usdInfo, row);
  /* Bulk diesel reference (Malaysia only) — a business-facing benchmark, so it
     sits below the consumer blocks and does not follow the selected grade. */
  homeDetailRenderBulkDiesel(rSel, row, seriesAsc);
  void homeEnsureChartJs().then(function () {
    if (epoch != null && epoch !== _homeDetailRenderEpoch) return;
    const sliceRows = sliceRowsEarly;
    const labels = labelsEarly;
    const builtDs = builtDsEarly;
    const firstData = firstDataEarly;
    const trendDir = trendDirEarly;
    const signedColor =
      trendDir === 'down'
        ? HOME_DETAIL_DELTA_NEG_COLOR
        : trendDir === 'up'
          ? HOME_DETAIL_DELTA_POS_COLOR
          : HOME_DETAIL_DELTA_NEUTRAL_COLOR;
    if (builtDs[0]) builtDs[0].color = signedColor;
    const finiteInWindow = homeDetailFinitePointCount(firstData);
    const forecastMeta =
      forecastPt && forecastDisplayPts && forecastDisplayPts.length
        ? {
            points: forecastDisplayPts,
            /* Walk-forward error quantiles → honest uncertainty band. Only
               when a backtested entry exists for this market. */
            q10: fcEntry && Number.isFinite(fcEntry.q10) ? fcEntry.q10 : null,
            q90: fcEntry && Number.isFinite(fcEntry.q90) ? fcEntry.q90 : null,
          }
        : null;
    if (forecastNoteEl) {
      // Content is prepared eagerly, but the note itself (and the dashed line
      // it describes) stays hidden until the user opts in via the
      // find-forecast toggle — see wireAppHomeDetailSheet's click handler.
      if (forecastMeta && labels.length && finiteInWindow > 0) {
        forecastNoteEl.innerHTML = homeForecastNoteHtml(fcEntry, forecastPt);
      }
      forecastNoteEl.hidden = true;
    }
    if (labels.length && finiteInWindow > 0) {
      homeDetailUpdateChart({
        labels: labels,
        datasets: builtDs,
        countryId: +row.countryId,
        forecast: forecastMeta,
      });
      /* Backtested directional accuracy on the toggle, so its track record is the
         reason to reveal the forecast. Only advertised when it's genuinely a
         positive signal (≥60% — well clear of a coin flip); a weak or sub-chance
         number would undersell here. The honest figure, whatever it is, still
         shows in the note once the forecast is revealed (homeForecastNoteHtml),
         so accuracy is never hidden — just not used as a headline when it isn't
         one. Set after the chart update (its own toggle sync ran with no accuracy
         yet), then re-sync so the sub-line paints. */
      if (_homeDetailChart) {
        const advertise =
          fcEntry &&
          Number.isFinite(fcEntry.dirHit) &&
          Number.isFinite(fcEntry.n) &&
          fcEntry.dirHit >= HOME_FORECAST_ACC_ADVERTISE_MIN &&
          fcEntry.n >= 20;
        _homeDetailChart.$ppxForecastAcc = advertise
          ? { pct: Math.round(fcEntry.dirHit * 100), n: fcEntry.n }
          : null;
        homeDetailSyncForecastToggleUi(_homeDetailChart);
      }
      _homeDetailScrubCtx = {
        chart: _homeDetailChart,
        sliceRows: sliceRows,
        selectedKey: selectedKey,
        selectedSpec: displaySpec,
        usdInfo: usdInfo,
        baseRow: displaySpec ? homeDetailFirstFiniteRow(sliceRows, displaySpec.key) : null,
        idleRow: wCur || rSel || null,
        idleDelta: idleDelta,
        idleAnimKey: idleAnimKey,
        idleSubText: (function () {
          const chunks = [regionLabel, fuelLabel ? fuelLabel : null, ccyLabel ? ccyLabel : null].filter(Boolean);
          return chunks.join(' · ');
        })(),
        xFollowEl: document.getElementById('app-home-detail-chart-xfollow'),
        chartSubEl: chartSubEl,
        chartPriceEl: chartPriceEl,
        chartDeltaEl: chartDeltaEl,
        regionLabel: regionLabel,
        fuelLabel: fuelLabel,
        ccyLabel: ccyLabel,
        forecastRows: forecastMeta
          ? forecastMeta.points.map(function (p) {
              const fr = { date: p.dateIso, __forecast: true };
              fr[selectedKey] = p.value;
              return fr;
            })
          : null,
      };
    } else {
      homeDetailEmptyChart(
        labels.length && !finiteInWindow
          ? 'No price history for this period'
          : undefined
      );
    }
  }).catch(function () {});
}

async function homeDetailFetchSeriesFallback(row) {
  const cid = +row.countryId;
  try {
    if (cid === 458) {
      const rows = await ensureMalaysiaRows();
      /* Persist deep history so tab re-slices (incl. 5Y) and re-opens don't refetch. */
      if (_homeDataCache && _homeDataCache.caches && Array.isArray(rows) && rows.length) {
        _homeDataCache.caches.myRows = rows;
      }
      const caches = Object.assign({}, _homeDataCache && _homeDataCache.caches, { myRows: rows });
      return homeFilterSeries(row, caches);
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
        const caches = Object.assign({}, _homeDataCache && _homeDataCache.caches);
        caches[key] = rows;
        return homeFilterSeries(row, caches);
      }
    }
  } catch (_) {}
  return [];
}

/**
 * Malaysia's home-bundle seed is ~120 rows (~1y). When the detail sheet paints
 * from that shallow cache, fetch the deep data.gov.my history in the background
 * and repaint so the 5Y tab has real data (see homeDetailFetchSeriesFallback,
 * which also persists the deep rows into _homeDataCache.caches.myRows).
 */
function homeDetailNeedsMalaysiaDepthUpgrade(row, seriesAsc) {
  return (
    row &&
    +row.countryId === 458 &&
    typeof malaysiaHistoryDeepEnough === 'function' &&
    !malaysiaHistoryDeepEnough(seriesAsc)
  );
}

async function homeDetailUpgradeMalaysiaDepth(row, epoch) {
  try {
    const deep = await homeDetailFetchSeriesFallback(row);
    if (epoch !== _homeDetailRenderEpoch) return;
    const cur = _homeDetailActiveSeriesAsc;
    if (deep && deep.length && (!cur || deep.length > cur.length)) {
      homeDetailPaintFromSeries(row, deep, epoch);
    }
  } catch (_) {}
}

/** Chart drawn from the summary tier: pull the full history, repaint if deeper. */
async function homeDetailUpgradeBundleDepth(row, epoch, paintedLen) {
  try {
    const ok = await ensureHomeFullBundleDepth();
    if (!ok || epoch !== _homeDetailRenderEpoch) return;
    const caches = _homeDataCache && _homeDataCache.caches;
    const deeper = caches ? homeFilterSeries(row, caches) : [];
    if (deeper.length > paintedLen) homeDetailPaintFromSeries(row, deeper, epoch);
  } catch (_) {}
}

async function homeDetailPaintWhenReady(item, epoch) {
  try {
    let caches = _homeDataCache && _homeDataCache.caches;
    if (!caches) {
      caches = await startHomeWarmFetchFull();
    }
    if (epoch !== _homeDetailRenderEpoch) return;
    let seriesAsc = caches ? homeFilterSeries(item.row, caches) : [];
    if (!seriesAsc.length) {
      seriesAsc = await homeDetailFetchSeriesFallback(item.row);
    } else if (homeDetailNeedsMalaysiaDepthUpgrade(item.row, seriesAsc)) {
      /* Malaysia 5Y needs deep data.gov.my history; the home bundle seed is only ~1y. */
      const deep = await homeDetailFetchSeriesFallback(item.row);
      if (epoch !== _homeDetailRenderEpoch) return;
      if (deep && deep.length > seriesAsc.length) seriesAsc = deep;
    }
    homeDetailPaintFromSeries(item.row, seriesAsc, epoch);
    /* Opened before the idle depth fetch landed (a deep link straight into a
       market, say): paint the summary series now, repaint when depth arrives. */
    if (_homeBundleTier === 'summary') {
      void homeDetailUpgradeBundleDepth(item.row, epoch, seriesAsc.length);
    }
  } catch (_) {
    /* Detail paint failed — chart/header stay on shell placeholders. */
  }
}

/** Native detail scroll: inner content scrolls at any sheet height (handle-only resize on dashboard). */
function homeDetailSyncNativeScroll(intendedHeightPx) {
  const body = document.getElementById('app-home-detail-body');
  const sheet = document.getElementById('app-home-detail-sheet');
  if (!body || !sheet || sheet.hidden) return;
  body.classList.add('sheet-scrollable');
  homeDetailScheduleChartResize();
}
function homeDetailApplyHeight(panel, sheet, px) {
  const rounded = Math.round(px);
  if (sheet) {
    sheet.style.setProperty('--home-detail-sheet-h', `${rounded}px`);
  }
  homeDetailSyncNativeScroll(rounded);
}

function homeDetailNearestSnapIndex(h) {
  const { quarter, half, expanded } = homeDetailHeights();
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

function homeDetailSetSnap(i, panel, sheet, opts) {
  /* Detail sheet uses a single fixed height: expanded. */
  _homeDetailSnapIndex = 2;
  const { expanded } = homeDetailHeights();
  const target = expanded;
  const animate = !(opts && opts.instant);
  if (animate) {
    panel.style.transition = 'height 220ms cubic-bezier(0.32, 0.72, 0, 1)';
    const done = function (e) {
      if (e && e.propertyName && e.propertyName !== 'height') return;
      panel.removeEventListener('transitionend', done);
      panel.style.transition = '';
      homeDetailSyncNativeScroll();
      homeDetailScheduleChartResize();
    };
    panel.addEventListener('transitionend', done);
    setTimeout(done, 280);
    homeDetailApplyHeight(panel, sheet, target);
  } else {
    panel.style.transition = 'none';
    homeDetailApplyHeight(panel, sheet, target);
    requestAnimationFrame(function () {
      panel.style.transition = '';
    });
  }
}

function homeDetailOnViewportResize() {
  homeCountrySheetSyncHeight();
  const sheet = document.getElementById('app-home-detail-sheet');
  if (!sheet || sheet.hidden) return;
  const panel = sheet.querySelector('.app-home-detail-sheet-panel');
  if (!panel) return;
  homeDetailSetSnap(2, panel, sheet, { instant: true });
}

/**
 * Bind interactions on the row-detail pull-up sheet:
 * - Backdrop click closes the sheet.
 * - Top-right × closes the sheet (same path as backdrop).
 * - Sheet opens at a single expanded height.
 * - Pull down on the handle, chart header, or (when scrolled to top) the list to close.
 * - Escape key closes the sheet.
 */
function wireAppHomeDetailSheet() {
  if (_homeDetailBound) return;
  const sheet = document.getElementById('app-home-detail-sheet');
  if (!sheet) return;
  _homeDetailBound = true;
  wireHomeDetailHistory();
  const backdrop = document.getElementById('app-home-detail-backdrop');
  const handle = document.getElementById('app-home-detail-sheet-handle');
  const closeBtn = document.getElementById('app-home-detail-sheet-close');
  const scrollEl = document.getElementById('app-home-detail-scroll');
  const chartCanvas = document.getElementById('app-home-detail-chart');
  const forecastToggleBtn = document.getElementById('app-home-detail-forecast-toggle');
  const forecastNoteEl = document.getElementById('app-home-detail-forecast-note');
  const panel = sheet.querySelector('.app-home-detail-sheet-panel');
  if (scrollEl) {
    // Drives the top fade mask (--sheet-top-fade in app.css) so scrolled
    // content dissolves before it slides under the pinned pin/share/close
    // cluster instead of colliding with it.
    let lastFade = -1;
    scrollEl.addEventListener(
      'scroll',
      function () {
        const fade = Math.min(Math.round(scrollEl.scrollTop || 0), 56);
        if (fade === lastFade) return;
        lastFade = fade;
        scrollEl.style.setProperty('--sheet-top-fade', fade + 'px');
      },
      { passive: true }
    );
  }
  if (forecastToggleBtn) {
    forecastToggleBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const chart = _homeDetailChart;
      if (!chart) return;
      chart.$ppxForecastVisible = true;
      forecastToggleBtn.hidden = true;
      if (forecastNoteEl) forecastNoteEl.hidden = false;
      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      _ppxDetailCrosshairPlugin.startForecastReveal(chart, { reducedMotion: prefersReducedMotion });
    });
  }
  const carCta = document.getElementById('app-home-detail-car-cta');
  if (carCta) {
    carCta.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof window.__appOpenGarage === 'function') window.__appOpenGarage();
    });
  }
  if (backdrop) {
    backdrop.addEventListener('click', function (ev) {
      ev.stopPropagation();
      homeCloseDetailSheetIfOpen();
    });
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      homeCloseDetailSheetIfOpen();
    });
  }
  const tabRoot = sheet.querySelector('.app-home-detail-chart-tabs');
  if (tabRoot) {
    tabRoot.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest && ev.target.closest('.app-home-detail-chart-tab');
      if (!btn || btn.hidden) return;
      ev.preventDefault();
      ev.stopPropagation();
      const next = btn.getAttribute('data-range');
      const cid =
        _homeDetailActiveRow && _homeDetailActiveRow.countryId != null
          ? _homeDetailActiveRow.countryId
          : null;
      homeDetailSetTimelineRange(next, cid);
      homeDetailSyncTimelineTabsUi();
      if (_homeDetailActiveRow && _homeDetailActiveSeriesAsc) {
        homeDetailPaintFromSeries(_homeDetailActiveRow, _homeDetailActiveSeriesAsc, _homeDetailRenderEpoch);
        if (homeDetailNeedsMalaysiaDepthUpgrade(_homeDetailActiveRow, _homeDetailActiveSeriesAsc)) {
          void homeDetailUpgradeMalaysiaDepth(_homeDetailActiveRow, _homeDetailRenderEpoch);
        }
      }
    });
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !sheet.hidden) homeCloseDetailSheetIfOpen();
  });

  if (panel) {
    wirePullDownDismissSearchSheet(panel, {
      onClose: homeCloseDetailSheetIfOpen,
      scrollEl: scrollEl,
      handleSelector: '.app-home-detail-sheet-handle',
      chromeSelector: '.app-home-detail-chart-head',
      blockDragSelector: '.chart-wrap, #app-home-detail-chart',
    });
    window.addEventListener('resize', homeDetailOnViewportResize);
    window.visualViewport?.addEventListener('resize', homeDetailOnViewportResize);
  }

  if (chartCanvas && chartCanvas.dataset.ppxScrubWired !== '1') {
    chartCanvas.dataset.ppxScrubWired = '1';

    /* Remember where the mouse is, so an opening sheet can tell a real hover
       from the cursor merely being where the chart landed. */
    window.addEventListener(
      'pointermove',
      function (ev) {
        if (ev && ev.pointerType === 'mouse') {
          _homeDetailLastMousePt = { x: ev.clientX, y: ev.clientY };
        }
      },
      { passive: true, capture: true }
    );

    chartCanvas.addEventListener('pointerdown', function (ev) {
      if (!ev || ev.button != null && ev.button !== 0) return;
      if (!_homeDetailScrubCtx || !_homeDetailScrubCtx.chart) return;
      ev.stopPropagation();
      if (ev.cancelable) ev.preventDefault();
      _homeDetailScrubActive = true;
      _homeDetailScrubPointerId = ev.pointerId;
      _homeDetailScrubPointerType = ev.pointerType || null;
      var chartWrap = chartCanvas.closest('.chart-wrap');
      if (chartWrap) chartWrap.classList.add('is-chart-scrubbing');
      try { chartCanvas.setPointerCapture(ev.pointerId); } catch (_) {}
      homeDetailScrubUpdateFromEvent(ev);
    });

    chartCanvas.addEventListener('pointermove', function (ev) {
      if (!_homeDetailScrubCtx || !_homeDetailScrubCtx.chart) return;
      // Desktop: hover previews values without click/drag.
      if (!_homeDetailScrubActive) {
        if (ev && ev.pointerType === 'mouse') {
          // The sheet opening under a stationary cursor is not a hover: wait for
          // the pointer to actually move before taking over the chart header.
          if (_homeDetailHoverOrigin) {
            if (
              Math.abs(ev.clientX - _homeDetailHoverOrigin.x) < 3 &&
              Math.abs(ev.clientY - _homeDetailHoverOrigin.y) < 3
            ) {
              return;
            }
            _homeDetailHoverOrigin = null;
          }
          // Coalesce: always keep the newest event for the pending frame,
          // otherwise the final position of a fast move gets dropped.
          _homeDetailScrubPendingEv = ev;
          if (_homeDetailScrubRaf) return;
          _homeDetailScrubRaf = requestAnimationFrame(function () {
            _homeDetailScrubRaf = 0;
            homeDetailScrubUpdateFromEvent(_homeDetailScrubPendingEv);
          });
        }
        return;
      }
      if (_homeDetailScrubPointerId != null && ev.pointerId !== _homeDetailScrubPointerId) return;
      _homeDetailScrubPendingEv = ev;
      if (_homeDetailScrubRaf) return;
      _homeDetailScrubRaf = requestAnimationFrame(function () {
        _homeDetailScrubRaf = 0;
        homeDetailScrubUpdateFromEvent(_homeDetailScrubPendingEv);
      });
    });

    function end(ev) {
      if (!_homeDetailScrubActive) return;
      if (_homeDetailScrubPointerId != null && ev && ev.pointerId !== _homeDetailScrubPointerId) return;
      try { if (ev) chartCanvas.releasePointerCapture(ev.pointerId); } catch (_) {}
      homeDetailScrubEnd();
    }

    chartCanvas.addEventListener('pointerup', end);
    chartCanvas.addEventListener('pointercancel', end);
    chartCanvas.addEventListener('pointerleave', function (ev) {
      // If the user is dragging, end scrub; otherwise (mouse hover), snap back to idle.
      if (_homeDetailScrubActive) homeDetailScrubEnd();
      else if (ev && ev.pointerType === 'mouse') homeDetailScrubEnd();
    });
  }
}

/**
 * Reflect the open/closed market card in the address bar via `?market=<rowKey>`
 * so a card can be shared as a direct link (see homeOpenDetailSheetFromUrl).
 * Uses replaceState (not pushState) so the back button keeps its normal
 * page-navigation meaning instead of toggling the sheet.
 */
/**
 * Reflect the open market in the address bar.
 *
 * Opening a market PUSHES a history entry, so the browser Back button closes the
 * sheet — the reflex every web user has for an overlay. It used to replaceState,
 * which meant Back left the site entirely. Closing the sheet ourselves pops that
 * entry back off (see homeDetailPopOwnHistoryEntry) so Back/Forward and the ×
 * button never disagree about where you are.
 *
 * `_homeDetailHistoryDepth` counts entries WE pushed, so we only ever go back
 * over our own.
 */
function homeDetailSyncUrl(rowKey, opts) {
  try {
    if (typeof window === 'undefined' || typeof history === 'undefined' || !history.replaceState) return;
    const params = new URLSearchParams(window.location.search || '');
    if (rowKey) params.set('market', rowKey);
    else params.delete('market');
    const qs = params.toString();
    const next = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
    const current = window.location.pathname + window.location.search + window.location.hash;
    if (current === next) return;
    /* Push only when a market opens from a state that had none — switching
       straight from one market to another replaces, so Back doesn't have to walk
       through every card you glanced at. */
    const canPush = !!(rowKey && opts && opts.push && history.pushState && !_homeDetailHistoryDepth);
    if (canPush) {
      history.pushState({ ppxMarket: rowKey }, '', next);
      _homeDetailHistoryDepth += 1;
    } else {
      history.replaceState(rowKey ? { ppxMarket: rowKey } : null, '', next);
    }
  } catch (_) {}
}

/** Close came from us (× / backdrop / Esc): unwind the entry we pushed. */
function homeDetailPopOwnHistoryEntry() {
  if (!_homeDetailHistoryDepth) return false;
  _homeDetailHistoryDepth = 0;
  try {
    history.back();
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Show the row-detail bottom sheet for a clicked dashboard row. Renders highlight +
 * history cards from in-memory dashboard cache (no iframe reload).
 */
function homeOpenDetailSheet(item) {
  if (!item || !item.row) return;
  const sheet = document.getElementById('app-home-detail-sheet');
  if (!sheet) return;
  wireAppHomeDetailSheet();
  closeAllHomeBottomSheets('app-home-detail-sheet');

  try {
    const rowKey = item.row ? homeEnrichedRowKey({ row: item.row, priceKey: item.priceKey }) : null;
    window.__ppxDashboardActiveRowKey = rowKey;
    homeSyncActiveRowHighlight();
    /* Not a push when the sheet is being restored FROM the URL (deep link or
       Back/Forward) — the history entry already exists. */
    homeDetailSyncUrl(rowKey, { push: !(item && item.fromHistory) });
    wireHomeDetailActions();
    wireHomeDetailSwipe();
    homeSyncDetailPinButton();
  } catch (_) {}

  const row = item.row;
  _homeDetailActiveRow = row || null;
  _homeDetailActiveSeriesAsc = null;
  _homeDetailSelectedPriceKey = item.priceKey != null && String(item.priceKey).trim() !== '' ? String(item.priceKey).trim() : null;
  try { homePersistRowSelectionForApp(row); } catch (_) {}
  homeDetailSetTimelineRange(HOME_DETAIL_DEFAULT_TIMELINE_RANGE, row && row.countryId);

  const epoch = ++_homeDetailRenderEpoch;
  const caches = _homeDataCache && _homeDataCache.caches;
  const seriesAsc = caches ? homeFilterSeries(row, caches) : [];
  if (seriesAsc.length) {
    homeDetailPaintFromSeries(row, seriesAsc, epoch);
    if (homeDetailNeedsMalaysiaDepthUpgrade(row, seriesAsc)) {
      /* Paint instantly from the ~1y bundle seed, then repaint with deep history for 5Y. */
      void homeDetailUpgradeMalaysiaDepth(row, epoch);
    }
  } else {
    homeDetailShowShell(row);
    void homeDetailPaintWhenReady(item, epoch);
  }

  const panel = sheet.querySelector('.app-home-detail-sheet-panel');
  if (panel) homeDetailSetSnap(2, panel, sheet, { instant: true });
  sheet.hidden = false;
  sheet.setAttribute('aria-hidden', 'false');
  // Every market opens at the top — don't inherit the previous sheet's scroll.
  const detailScrollEl = document.getElementById('app-home-detail-scroll');
  if (detailScrollEl) {
    detailScrollEl.scrollTop = 0;
    detailScrollEl.style.setProperty('--sheet-top-fade', '0px');
  }
  /* Arm the hover guard: the chart is about to appear under wherever the mouse
     already is, and that must not read as a scrub. */
  _homeDetailHoverOrigin = _homeDetailLastMousePt
    ? { x: _homeDetailLastMousePt.x, y: _homeDetailLastMousePt.y }
    : null;
  // Sheet just became visible: place the range-tabs pill without a tween.
  try {
    const pillEl = sheet.querySelector('.app-home-detail-chart-tabs-pill');
    if (pillEl) delete pillEl.dataset.ppxPlaced;
    homeDetailSyncTimelineTabsUi();
  } catch (_) {}
  homeSheetsSyncBodyScroll();
  requestAnimationFrame(function () {
    homeDetailSyncNativeScroll();
    homeDetailScheduleChartResize();
  });
}

const HOME_SORT_STATUS_LABELS = {
  default: 'default order',
  region_az: 'A–Z',
  region_za: 'Z–A',
  price_low: 'price ↑',
  price_high: 'price ↓',
  change_high: 'change % ↓',
  change_low: 'change % ↑',
  recency: 'recent first',
  recency_desc: 'oldest first',
};

const HOME_SORT_MODES = new Set([
  'default',
  'region_az',
  'region_za',
  'price_low',
  'price_high',
  'change_high',
  'change_low',
  'recency',      // most recent data first (smallest days)
  'recency_desc', // oldest data first (largest days)
]);

/** ISO 3166-1 alpha-2 for flag-icons (`fi fi-xx`), keyed by `COUNTRIES` id. */
const HOME_COUNTRY_FLAG_ISO2 = {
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

function homeFlagIso2FromConfig(countryId) {
  if (typeof COUNTRY_ISO2_BY_ID !== 'undefined' && COUNTRY_ISO2_BY_ID[countryId]) {
    return COUNTRY_ISO2_BY_ID[countryId];
  }
  return null;
}

function homeFlagIso2ForCountryId(countryId) {
  const id = +countryId;
  return homeFlagIso2FromConfig(id) || HOME_COUNTRY_FLAG_ISO2[id] || null;
}

function readStoredHomePeriod() {
  try {
    const s = localStorage.getItem('app_home_period');
    if (s === 'w' || s === 'm' || s === '3m' || s === 'ytd' || s === 'y') return s;
  } catch (_) {}
  return HOME_DEFAULT_PERIOD_KEY;
}

function persistHomePeriod(key) {
  try {
    if (key === 'w' || key === 'm' || key === '3m' || key === 'ytd' || key === 'y') {
      localStorage.setItem('app_home_period', key);
    }
  } catch (_) {}
}

function getHomePeriodRootEl() {
  return document.getElementById('app-home-period');
}

function homePeriodLabel(key) {
  if (key === 'm') return '1M %';
  if (key === '3m') return '3M %';
  if (key === 'ytd') return 'YTD %';
  if (key === 'y') return '1Y %';
  return '1W %';
}

function homePeriodAriaLabel(key) {
  if (key === 'm') return 'Change percent timeframe, currently 1 month';
  if (key === '3m') return 'Change percent timeframe, currently 3 months';
  if (key === 'ytd') return 'Change percent timeframe, currently year to date';
  if (key === 'y') return 'Change percent timeframe, currently 1 year';
  return 'Change percent timeframe, currently 1 week';
}

/** Toolbar pill stays "%" + chevron; aria-label + table header carry the active period. */
function syncHomePeriodLabels(key) {
  const trigger = document.getElementById('app-home-period-trigger');
  if (trigger) trigger.setAttribute('aria-label', homePeriodAriaLabel(key));
  homeSyncChangeColLabel(key);
}

/** The change column names what it shows ("1M %"), not the fact that it sorts —
    except under a recency sort, where it carries the recency direction. */
function homeSyncChangeColLabel(periodKey) {
  const mode = getHomeSortMode();
  const key = periodKey != null ? periodKey : getHomePeriodKey();
  document.querySelectorAll('.app-home-th-change-label').forEach(function (el) {
    if (mode === 'recency' || mode === 'recency_desc') {
      el.textContent = mode === 'recency' ? 'Recent ↑' : 'Oldest ↓';
    } else {
      el.textContent = homePeriodLabel(key);
    }
  });
}

/** Read period key from the dropdown root (avoid `data-value` + `dataset.value` — unreliable in some browsers). */
function getHomePeriodFromDom(wrap) {
  if (!wrap) return null;
  let v = wrap.getAttribute('data-period');
  if (v == null || v === '') v = wrap.getAttribute('data-value');
  if (v == null || v === '') return null;
  v = String(v).trim();
  if (v === 'w' || v === 'm' || v === '3m' || v === 'ytd' || v === 'y') return v;
  return null;
}

/** Active dashboard change window: 1W / 1M / 3M / 1Y / YTD */
function getHomePeriodKey() {
  const wrap = getHomePeriodRootEl();
  const fromDom = getHomePeriodFromDom(wrap);
  if (fromDom) return fromDom;
  return readStoredHomePeriod();
}

function homePctForPeriod(st, key) {
  if (key === 'm') return st.m;
  if (key === '3m') return st.mo3;
  if (key === 'ytd') return st.ytd;
  if (key === 'y') return st.y;
  return st.w;
}

function syncHomePeriodSheetSelection(k) {
  const menu = document.getElementById('app-home-period-menu');
  if (!menu) return;
  menu.querySelectorAll('.app-home-period-option').forEach(function (btn) {
    const v = btn.getAttribute('data-period');
    btn.setAttribute('aria-selected', v === k ? 'true' : 'false');
  });
}

function wireAppHomePeriodSelect() {
  const wrap = getHomePeriodRootEl();
  const trigger = document.getElementById('app-home-period-trigger');
  const menu = document.getElementById('app-home-period-menu');
  const sheet = document.getElementById('app-home-period-sheet');
  const backdrop = document.getElementById('app-home-period-backdrop');
  const handle = document.getElementById('app-home-period-sheet-handle');
  if (!wrap || !trigger || !menu || !sheet || !backdrop || _homePeriodBound) return;
  _homePeriodBound = true;

  /** @param {string} k period key */
  function applyPeriod(k) {
    wrap.setAttribute('data-period', k);
    try {
      wrap.removeAttribute('data-value');
    } catch (_) {}
    // if we were in recency sort, switch back to change sort when choosing a timeframe
    const current = getHomeSortMode();
    if (current === 'recency' || current === 'recency_desc') {
      applyHomeSort('change_low');
    }
    syncHomePeriodLabels(k);
    persistHomePeriod(k);
    syncHomePeriodSheetSelection(k);
    if (_homeDataCache) renderAppHomeTbody();
  }

  function syncFromStorage() {
    applyPeriod(readStoredHomePeriod());
  }

  function openMenu() {
    closeAllHomeBottomSheets('app-home-period-sheet');
    sheet.classList.remove('is-closing');
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    trigger.setAttribute('aria-expanded', 'true');
    homeSheetsSyncBodyScroll();
  }

  function closeMenu() {
    homeClosePeriodSheetIfOpen();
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

  menu.querySelectorAll('.app-home-period-option').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const raw = btn.getAttribute('data-period') || btn.getAttribute('data-value');
      const v = raw != null ? String(raw).trim() : '';
      if (v === 'recency' || v === 'recency_desc') {
        applyHomeSort(v);
        closeMenu();
        try {
          trigger.focus();
        } catch (_) {}
        return;
      }
      if (v !== 'w' && v !== 'm' && v !== '3m' && v !== 'ytd' && v !== 'y') return;
      applyPeriod(v);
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

/** Toggle sort mode when a column header is clicked (main + Near You tables). */
function homeSortModeAfterColumnClick(cur, col) {
  if (col === 'region') return cur === 'region_az' ? 'region_za' : 'region_az';
  if (col === 'price') {
    if (cur === 'price_high') return 'price_low';
    return 'price_high';
  }
  if (col === 'change') {
    if (cur === 'change_high') return 'change_low';
    if (cur === 'change_low') return 'recency';
    if (cur === 'recency') return 'recency_desc';
    if (cur === 'recency_desc') return 'change_high';
    return 'change_high';
  }
  return null;
}

/** Delegate sort clicks on any dashboard table thead (survives tbody re-renders). */
function wireHomeTableSort() {
  if (_homeTableSortBound) return;
  const root = document.getElementById('app-home');
  if (!root) return;
  _homeTableSortBound = true;

  root.addEventListener('click', function (e) {
    const btn =
      e.target && typeof e.target.closest === 'function'
        ? e.target.closest('.app-home-col-head-btn')
        : null;
    if (!btn || !root.contains(btn)) return;
    const th = btn.closest('.app-home-th--sortable[data-home-sort-col]');
    if (!th) return;
    const col = th.getAttribute('data-home-sort-col');
    if (!col) return;
    e.preventDefault();
    e.stopPropagation();
    closeAllHomeBottomSheets();
    const next = homeSortModeAfterColumnClick(getHomeSortMode(), col);
    if (next) applyHomeSort(next);
  });
}

/**
 * Country ids that act as UI groups in the dashboard filter (not real data rows).
 * Selecting a group id should match any row whose `countryId` is in the associated list.
 * 36 (Australia) groups national AU sheet rows (801).
 */
const HOME_COUNTRY_GROUPS = Object.freeze({ 36: Object.freeze([801]) });

/**
 * Country ids that exist in data/config but should NOT appear as standalone options in
 * the dashboard country filter (they're surfaced through a group entry instead).
 * 801 rolls up under 36 (Australia).
 */
const HOME_COUNTRY_HIDDEN_FROM_FILTER = Object.freeze(new Set([801]));

function isHomeSelectableCountryId(id) {
  if (!Number.isFinite(id)) return false;
  if (typeof COUNTRIES === 'undefined' || !COUNTRIES[id]) return false;
  if (HOME_COUNTRY_GROUPS[id]) return true;
  if (HOME_COUNTRY_HIDDEN_FROM_FILTER.has(id)) return false;
  return !COUNTRIES[id].searchGroupOnly;
}

/** Every market in `COUNTRIES` that can appear in the country filter sheet (A–Z). */
function homeSelectableCountryIds() {
  if (typeof COUNTRIES === 'undefined' || !COUNTRIES) return [];
  return Object.keys(COUNTRIES)
    .map(function (k) {
      return +k;
    })
    .filter(function (id) {
      return isHomeSelectableCountryId(id);
    })
    .sort(function (a, b) {
      return String(COUNTRIES[a].name).localeCompare(String(COUNTRIES[b].name));
    });
}

function homeCountryMenuListedCount() {
  const menu = document.getElementById('app-home-country-menu');
  if (!menu) return 0;
  return menu.querySelectorAll(
    '.app-home-country-option[data-country]:not([data-country=""])',
  ).length;
}

/** Rebuild the sheet if it was never filled or only has a partial list (e.g. opened before idle populate). */
function ensureAppHomeCountryMenuPopulated() {
  const expected = homeSelectableCountryIds().length;
  if (!expected) return;
  const listed = homeCountryMenuListedCount();
  if (listed >= expected - 2) return;
  populateAppHomeCountryMenu();
}

/** Map a data row's countryId to the dashboard country-filter option id (handles group roll-ups). */
function homeCountryFilterIdForRowCountryId(countryId) {
  const id = +countryId;
  if (!Number.isFinite(id)) return null;
  if (isHomeSelectableCountryId(id)) return id;
  for (const groupIdStr of Object.keys(HOME_COUNTRY_GROUPS)) {
    const groupId = +groupIdStr;
    const members = HOME_COUNTRY_GROUPS[groupId];
    if (Array.isArray(members) && members.some((m) => +m === id)) {
      if (isHomeSelectableCountryId(groupId)) return groupId;
    }
  }
  return null;
}

function homeCountryFilterIdForRow(row) {
  if (!row || row.countryId == null) return null;
  return homeCountryFilterIdForRowCountryId(row.countryId);
}

/** Set country filter from a carousel/search suggestion row; returns applied filter id or null. */
function homeSyncCountryFilterForEnrichedRow(e) {
  const filterId = homeCountryFilterIdForRow(e && e.row);
  if (filterId != null) applyHomeCountryFilterIds([filterId]);
  return filterId;
}

function readStoredHomeCountryId() {
  try {
    const s = localStorage.getItem('app_home_country');
    if (s == null || s === '') return null;
    const id = +s;
    if (isHomeSelectableCountryId(id)) return id;
  } catch (_) {}
  return null;
}

function persistHomeCountryId(id) {
  try {
    if (id == null) localStorage.removeItem('app_home_country');
    else localStorage.setItem('app_home_country', String(id));
  } catch (_) {}
}

function readStoredHomeCountryIds() {
  const fromUrl = homeUrlCountryIds();
  if (fromUrl) return fromUrl;
  try {
    const raw = localStorage.getItem('app_home_countries');
    if (raw == null || raw === '') return null;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    const ids = arr
      .map((x) => +x)
      .filter((id) => Number.isFinite(id) && isHomeSelectableCountryId(id));
    return Array.from(new Set(ids));
  } catch (_) {}
  return null;
}

function persistHomeCountryIds(ids) {
  try {
    if (ids == null) localStorage.removeItem('app_home_countries');
    else localStorage.setItem('app_home_countries', JSON.stringify(ids));
  } catch (_) {}
}

/** Dashboard country filter: [] = all countries, else unique selectable ids (order preserved). */
function normalizeHomeCountryFilterIds(ids) {
  const arr = Array.isArray(ids) ? ids : [];
  const cleaned = arr
    .map((x) => +x)
    .filter((id) => Number.isFinite(id) && isHomeSelectableCountryId(id));
  return Array.from(new Set(cleaned));
}

function hasUserSetHomeCountryFilter() {
  try {
    if (localStorage.getItem('app_home_countries') != null) return true;
    if (localStorage.getItem('app_home_country') != null) return true;
  } catch (_) {}
  return false;
}

function applyHomeCountryFilterIds(ids, opts) {
  const persist = !opts || opts.persist !== false;
  const wrap = document.getElementById('app-home-country');
  const trigger = document.getElementById('app-home-country-trigger');
  const labelEl = wrap && wrap.querySelector('.app-home-country-trigger-label');
  const iconEl = wrap && wrap.querySelector('.app-home-country-trigger-icon');
  if (!wrap || !labelEl) return;
  const GLOBE_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M2 12h20"></path><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>';
  const uniq = normalizeHomeCountryFilterIds(ids);
  if (!uniq.length) {
    wrap.setAttribute('data-countries', '');
    labelEl.textContent = 'All countries';
    if (trigger) {
      trigger.classList.remove('app-home-country-tabs-trigger--filtered');
      trigger.setAttribute('aria-label', 'Filter by country, all countries');
    }
    if (iconEl) {
      iconEl.className = 'app-home-country-trigger-icon';
      iconEl.innerHTML = GLOBE_SVG;
    }
    if (persist) persistHomeCountryIds([]);
    syncHomeCountrySheetSelection([]);
  } else if (uniq.length === 1) {
    wrap.setAttribute('data-countries', String(uniq[0]));
    const labelText =
      typeof COUNTRIES !== 'undefined' && COUNTRIES[uniq[0]]
        ? COUNTRIES[uniq[0]].name
        : 'Country';
    labelEl.textContent = labelText;
    if (trigger) {
      trigger.classList.add('app-home-country-tabs-trigger--filtered');
      trigger.setAttribute('aria-label', 'Filter by country, ' + labelText);
    }
    if (iconEl) {
      const iso2 = homeFlagIso2ForCountryId(uniq[0]);
      if (iso2) {
        iconEl.innerHTML = '';
        iconEl.className = 'app-home-country-trigger-icon fi fi-' + iso2;
      } else {
        iconEl.className = 'app-home-country-trigger-icon';
        iconEl.innerHTML = GLOBE_SVG;
      }
    }
    if (persist) persistHomeCountryIds(uniq);
    syncHomeCountrySheetSelection(uniq);
  } else {
    wrap.setAttribute('data-countries', uniq.join(','));
    const labelText = uniq.length + ' countries';
    labelEl.textContent = labelText;
    if (trigger) {
      trigger.classList.add('app-home-country-tabs-trigger--filtered');
      trigger.setAttribute('aria-label', 'Filter by country, ' + labelText);
    }
    if (iconEl) {
      iconEl.className = 'app-home-country-trigger-icon';
      iconEl.innerHTML = GLOBE_SVG;
    }
    if (persist) persistHomeCountryIds(uniq);
    syncHomeCountrySheetSelection(uniq);
  }
  try {
    localStorage.removeItem('app_home_country');
  } catch (_) {}
  /* `persist: false` means we're only reflecting stored/URL state into the UI —
     don't rewrite the address for that. */
  if (persist) homeSyncUrlState();
  if (_homeDataCache) renderAppHomeTbody();
}

function getHomeCountryFilterIds() {
  const wrap = document.getElementById('app-home-country');
  if (wrap) {
    const v = wrap.getAttribute('data-countries');
    if (v != null && String(v).trim() !== '') {
      const ids = String(v)
        .split(',')
        .map((s) => +String(s).trim())
        .filter((id) => Number.isFinite(id) && isHomeSelectableCountryId(id));
      return normalizeHomeCountryFilterIds(ids);
    }
  }
  const stored = readStoredHomeCountryIds();
  if (stored != null) return normalizeHomeCountryFilterIds(stored);
  /* Back-compat: migrate legacy single-country selection if present. */
  const legacy = readStoredHomeCountryId();
  if (legacy == null) return null;
  persistHomeCountryIds([legacy]);
  return [legacy];
}

/** Back-compat: single-country readers use first selected id (or null). */
function getHomeCountryFilterId() {
  const ids = getHomeCountryFilterIds();
  if (ids == null || !ids.length) return null;
  return +ids[0];
}

function getHomeSuggestedCountryIds(countryId) {
  const id = +countryId;
  const out = [];
  if (Number.isFinite(id) && isHomeSelectableCountryId(id)) out.push(id);
  const neighborMap =
    typeof DASHBOARD_COUNTRY_NEIGHBORS !== 'undefined' && DASHBOARD_COUNTRY_NEIGHBORS
      ? DASHBOARD_COUNTRY_NEIGHBORS
      : typeof HOME_COUNTRY_NEIGHBORS !== 'undefined' && HOME_COUNTRY_NEIGHBORS
        ? HOME_COUNTRY_NEIGHBORS
        : null;
  const neighbors = neighborMap ? neighborMap[id] : null;
  if (Array.isArray(neighbors)) {
    neighbors.forEach(function (nid) {
      const n = +nid;
      if (Number.isFinite(n) && isHomeSelectableCountryId(n) && !out.includes(n)) out.push(n);
    });
  }
  return out.slice(0, 8);
}

/**
 * Normalize `/api/v1/geo` or ipapi.co JSON into { iso2, myRegion, lat, lon }.
 * myRegion is only Semenanjung/SabahSarawak when clearly West or East Malaysia.
 */
function homeNormalizeGeoPayload(data) {
  if (!data || typeof data !== 'object') return null;
  const iso2 = String(data.country_code || data.country || '')
    .trim()
    .toUpperCase();
  if (iso2.length !== 2) return null;
  const lat = parseFloat(data.latitude != null ? data.latitude : data.lat);
  const lon = parseFloat(data.longitude != null ? data.longitude : data.lon);
  let myRegion = null;
  const rawMy = String(data.my_region || data.myRegion || '').trim();
  if (rawMy === 'Semenanjung' || rawMy === 'SabahSarawak') myRegion = rawMy;
  if (!myRegion && iso2 === 'MY' && typeof malaysiaRegionFromLngLatStrict === 'function') {
    myRegion = malaysiaRegionFromLngLatStrict(lon, lat);
  }
  return {
    iso2: iso2,
    myRegion: myRegion || null,
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
  };
}

function homeApplyDashboardGeo(geo) {
  if (!geo || !geo.iso2) return null;
  window.__ppxDashboardGeoIso2 = geo.iso2;
  if (geo.iso2 === 'MY' && geo.myRegion) {
    _homeGeoMyRegion = geo.myRegion;
    window.__ppxDashboardGeoMyRegion = geo.myRegion;
  }
  return geo.iso2;
}

async function fetchHomeGeoFromApi() {
  try {
    var pre = (typeof window !== 'undefined' && window.__ppxGeoApiFetch) ? window.__ppxGeoApiFetch : null;
    if (pre) {
      try { window.__ppxGeoApiFetch = null; } catch (_) {}
      return homeNormalizeGeoPayload(await pre);
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 2500) : null;
    const res = await fetch('/api/v1/geo', {
      signal: ctrl ? ctrl.signal : undefined,
      cache: 'no-store',
    });
    if (t) clearTimeout(t);
    if (!res.ok) return null;
    return homeNormalizeGeoPayload(await res.json());
  } catch (_) {}
  return null;
}

async function fetchHomeGeoFromIpapi() {
  try {
    var pre = (typeof window !== 'undefined' && window.__ppxGeoIpapiFetch) ? window.__ppxGeoIpapiFetch : null;
    if (pre) {
      try { window.__ppxGeoIpapiFetch = null; } catch (_) {}
      return homeNormalizeGeoPayload(await pre);
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 3500) : null;
    const res = await fetch('https://ipapi.co/json/', {
      signal: ctrl ? ctrl.signal : undefined,
      cache: 'no-store',
    });
    if (t) clearTimeout(t);
    if (!res.ok) return null;
    return homeNormalizeGeoPayload(await res.json());
  } catch (_) {}
  return null;
}

/** @deprecated Prefer detectHomeUserGeo — kept for callers that only need ISO2. */
async function fetchHomeGeoIso2FromApi() {
  const g = await fetchHomeGeoFromApi();
  return g ? g.iso2 : null;
}

async function fetchHomeGeoIso2FromIpapi() {
  const g = await fetchHomeGeoFromIpapi();
  return g ? g.iso2 : null;
}

async function detectHomeUserGeo() {
  try {
    if (window.__ppxDashboardGeoIso2) {
      const cached = {
        iso2: window.__ppxDashboardGeoIso2,
        myRegion: window.__ppxDashboardGeoMyRegion || _homeGeoMyRegion || null,
        lat: null,
        lon: null,
      };
      if (cached.iso2 === 'MY' && !cached.myRegion) {
        /* Cached ISO2 only — try a fresh API read for my_region without blocking on ipapi. */
        const fromApi = await fetchHomeGeoFromApi();
        if (fromApi && fromApi.iso2 === 'MY' && fromApi.myRegion) {
          homeApplyDashboardGeo(fromApi);
          return fromApi;
        }
      }
      return cached;
    }
    const fromApi = await fetchHomeGeoFromApi();
    if (fromApi) {
      /* Vercel often labels Malaysian IPs as SG; second opinion before locking filter. */
      if (fromApi.iso2 === 'SG') {
        const fromIpapi = await fetchHomeGeoFromIpapi();
        if (fromIpapi && fromIpapi.iso2 === 'MY') {
          homeApplyDashboardGeo(fromIpapi);
          return fromIpapi;
        }
      }
      homeApplyDashboardGeo(fromApi);
      /* API said MY but no clear region — try ipapi lat/lon for West/East. */
      if (fromApi.iso2 === 'MY' && !fromApi.myRegion) {
        const fromIpapi = await fetchHomeGeoFromIpapi();
        if (fromIpapi && fromIpapi.iso2 === 'MY' && fromIpapi.myRegion) {
          homeApplyDashboardGeo(fromIpapi);
          return fromIpapi;
        }
      }
      return fromApi;
    }
    const fromIpapi = await fetchHomeGeoFromIpapi();
    if (fromIpapi) {
      homeApplyDashboardGeo(fromIpapi);
      return fromIpapi;
    }
  } catch (_) {}
  return null;
}

async function detectHomeUserCountryIso2() {
  const geo = await detectHomeUserGeo();
  return geo && geo.iso2 ? geo.iso2 : null;
}

function homeCountryIdFromIso2(iso2) {
  const u = String(iso2 || '')
    .trim()
    .toLowerCase();
  if (!u) return null;
  if (u === 'au') return 36;
  for (const idStr of Object.keys(HOME_COUNTRY_FLAG_ISO2)) {
    const id = +idStr;
    if (HOME_COUNTRY_FLAG_ISO2[id] === u && isHomeSelectableCountryId(id)) return id;
  }
  return null;
}

function restartHomeGeoCountryFilter() {
  _homeGeoFetchPromise = null;
  return startHomeGeoDetection();
}

function startHomeGeoDetection() {
  if (!_homeGeoFetchPromise) {
    _homeGeoFetchPromise = (async function () {
      const geo = await detectHomeUserGeo();
      const iso2 = geo && geo.iso2 ? geo.iso2 : null;
      const id = homeCountryIdFromIso2(iso2);
      if (id != null) {
        _homeGeoCountryId = id;
        _homeGeoSuggestedIds = getHomeSuggestedCountryIds(id);
        if (id === 458 && geo && geo.myRegion) {
          _homeGeoMyRegion = geo.myRegion;
        } else if (id !== 458) {
          _homeGeoMyRegion = null;
        }
        /* Auto-select from IP only before the user has saved any country filter
           (including an explicit "All countries"). */
        if (!hasUserSetHomeCountryFilter()) {
          try {
            applyHomeCountryFilterIds([id]);
          } catch (_) {}
        }
      }
      return id;
    })().catch(function () {
      return null;
    }).finally(function () {
      _homeGeoResolved = true;
      try {
        renderHomeNearYouCard();
        populateAppHomeCountryMenu();
        void homeBoostGeoPriorityCachesIfNeeded();
        if (_homeRegionSearchSheetOpen) syncHomeRegionSearchSheetBody();
        try {
          if (typeof window.ppxCompareOnGeoReady === 'function') window.ppxCompareOnGeoReady();
        } catch (_) {}
      } catch (_) {}
    });
  }
  return _homeGeoFetchPromise;
}

/**
 * Fills the country bottom sheet: “All countries”, optional “Suggested”, then every selectable country A–Z.
 */
function populateAppHomeCountryMenu() {
  const menu = document.getElementById('app-home-country-menu');
  if (!menu) return;

  const frag = document.createDocumentFragment();
  function appendCountryOptionGlobe(parent) {
    const icon = document.createElement('span');
    icon.className = 'app-home-country-option-flag app-home-country-option-flag--globe';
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
    btn.className = 'app-home-country-option';
    if (options.suggested) btn.classList.add('app-home-country-option--suggested');
    if (id == null || id === '') {
      btn.classList.add('app-home-country-option--all');
      btn.setAttribute('data-country', '');
      const allLabel = document.createElement('span');
      allLabel.className = 'app-home-country-option-label';
      allLabel.textContent = 'All countries';
      appendCountryOptionGlobe(btn);
      btn.appendChild(allLabel);
    } else {
      btn.setAttribute('data-country', String(id));
      const label = document.createElement('span');
      label.className = 'app-home-country-option-label';
      label.textContent = COUNTRIES[id].name;
      const iso2 = homeFlagIso2ForCountryId(id);
      if (iso2) {
        const flagEl = document.createElement('span');
        flagEl.className = 'app-home-country-option-flag fi fi-' + iso2;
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
  const suggestedIds = Array.isArray(_homeGeoSuggestedIds) ? _homeGeoSuggestedIds : [];
  const usableSuggested = suggestedIds.filter(function (id) {
    return Number.isFinite(+id) && isHomeSelectableCountryId(+id);
  });
  if (usableSuggested.length) {
    const head = document.createElement('div');
    head.className = 'app-home-country-sheet-section-label';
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
      syncHomeCountrySheetSelection(getHomeCountryFilterIds() || []);
      syncHomeCountrySheetSearchFilter();
    } catch (_) {}
    return;
  }

  const ids = homeSelectableCountryIds().filter(function (id) {
    return !suggestedSet.has(id);
  });

  if (ids.length) {
    const head = document.createElement('div');
    head.className = 'app-home-country-sheet-section-label';
    head.textContent = usableSuggested.length ? 'All countries' : 'Countries';
    frag.appendChild(head);
  }

  ids.forEach(function (id) {
    appendCountryOption(id);
  });

  menu.innerHTML = '';
  menu.appendChild(frag);
  try {
    syncHomeCountrySheetSelection(getHomeCountryFilterIds() || []);
    syncHomeCountrySheetSearchFilter();
  } catch (_) {}
}

function readHomeCountrySheetSearchNorm() {
  const input = document.getElementById('app-home-country-search');
  if (!input) return '';
  return String(input.value || '')
    .trim()
    .toLowerCase();
}

/** Case-insensitive substring filter for the country sheet list (does not change selection). */
function syncHomeCountrySheetSearchFilter() {
  const menu = document.getElementById('app-home-country-menu');
  if (!menu) return;
  const norm = readHomeCountrySheetSearchNorm();
  menu.querySelectorAll('.app-home-country-option').forEach(function (btn) {
    const raw = btn.getAttribute('data-country');
    const v = raw != null ? String(raw).trim() : '';
    let match = true;
    if (norm) {
      if (v === '') {
        match = true;
      } else {
        const labelEl = btn.querySelector('.app-home-country-option-label');
        const name = labelEl ? String(labelEl.textContent || '').trim() : '';
        match = name.toLowerCase().includes(norm);
      }
    }
    btn.classList.toggle('is-filtered-out', !match);
    btn.setAttribute('aria-hidden', match ? 'false' : 'true');
  });
  menu.querySelectorAll('.app-home-country-sheet-section-label').forEach(function (label) {
    let el = label.nextElementSibling;
    let anyVisible = false;
    while (el) {
      if (el.classList.contains('app-home-country-sheet-section-label')) break;
      if (
        el.classList.contains('app-home-country-option') &&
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

function resetHomeCountrySheetSearch() {
  const input = document.getElementById('app-home-country-search');
  if (input) input.value = '';
  syncHomeCountrySheetSearchFilter();
}

function syncHomeCountrySheetSelection(selectedIds) {
  const menu = document.getElementById('app-home-country-menu');
  if (!menu) return;
  const set = new Set((selectedIds || []).map((x) => String(x)));
  menu.querySelectorAll('.app-home-country-option').forEach(function (btn) {
    const raw = btn.getAttribute('data-country');
    const v = raw != null ? String(raw).trim() : '';
    const selected = v === '' ? set.size === 0 : set.has(v);
    btn.setAttribute('aria-selected', selected ? 'true' : 'false');
  });
}

function wireAppHomeCountryFilter() {
  const wrap = document.getElementById('app-home-country');
  const trigger = document.getElementById('app-home-country-trigger');
  const menu = document.getElementById('app-home-country-menu');
  const sheet = document.getElementById('app-home-country-sheet');
  const backdrop = document.getElementById('app-home-country-backdrop');
  const handle = document.getElementById('app-home-country-sheet-handle');
  const closeBtn = document.getElementById('app-home-country-sheet-close');
  const searchInput = document.getElementById('app-home-country-search');
  const labelEl = wrap && wrap.querySelector('.app-home-country-trigger-label');
  if (!wrap || !trigger || !menu || !sheet || !backdrop || !labelEl || _homeCountryBound) return;
  _homeCountryBound = true;

  function applyCountries(ids) {
    applyHomeCountryFilterIds(ids);
  }

  function syncFromStorage() {
    const storedIds = readStoredHomeCountryIds();
    const legacyId = storedIds == null ? readStoredHomeCountryId() : null;
    if (storedIds == null && legacyId == null) {
      applyHomeCountryFilterIds([], { persist: false });
      return;
    }
    applyCountries(
      normalizeHomeCountryFilterIds(
        storedIds == null ? (legacyId != null ? [legacyId] : []) : storedIds,
      ),
    );
  }

  function openMenu() {
    ensureAppHomeCountryMenuPopulated();
    closeAllHomeBottomSheets('app-home-country-sheet');
    sheet.classList.remove('is-closing');
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    trigger.setAttribute('aria-expanded', 'true');
    homeCountrySheetSyncHeight();
    syncHomeCountrySheetSearchFilter();
    homeSheetsSyncBodyScroll();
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
    homeCloseCountrySheetIfOpen();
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

  window.addEventListener('resize', homeCountrySheetSyncHeight);
  window.visualViewport?.addEventListener('resize', homeCountrySheetSyncHeight);

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      syncHomeCountrySheetSearchFilter();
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
    const btn = e.target && e.target.closest && e.target.closest('.app-home-country-option');
    if (!btn) return;
    e.stopPropagation();
    const raw = btn.getAttribute('data-country');
    const v = raw != null ? String(raw).trim() : '';
    if (v === '') {
      /* "All countries" clears the filter — a terminal choice, unlike the
         country rows, which toggle and invite further picks. Dismiss so the
         result is visible instead of leaving the sheet parked over it. */
      applyCountries([]);
      closeMenu();
      return;
    }
    const id = +v;
    if (!Number.isFinite(id) || !isHomeSelectableCountryId(id)) return;
    const cur = normalizeHomeCountryFilterIds(getHomeCountryFilterIds() || []);
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : cur.concat([id]);
    applyCountries(next);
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

function readStoredHomeFuel() {
  try {
    const s = localStorage.getItem('app_home_fuel');
    if (s == null || s === '') return null;
    if (s === 'default') return 'mid';
    if (s === 'all' || s === 'mid' || s === 'premium' || s === 'entry' || s === 'diesel' || s === 'premium_diesel') return s;
  } catch (_) {}
  return null;
}

function persistHomeFuel(key) {
  try {
    if (
      key === 'all' ||
      key === 'mid' ||
      key === 'premium' ||
      key === 'entry' ||
      key === 'diesel' ||
      key === 'premium_diesel'
    ) {
      localStorage.setItem('app_home_fuel', key);
    }
  } catch (_) {}
}

function getHomeFuelSelectEl() {
  return document.getElementById('app-home-fuel');
}

/* ---------------------------------------------------------------------------
   URL state — the view IS the address.

   Fuel tab, country filter, sort, currency and units used to live only in
   localStorage, so a link always opened in the recipient's last-used view and
   nobody could share "diesel in Germany", bookmark it, or have it crawled.

   Precedence on read: URL → localStorage → default. Changing anything rewrites
   the query string (replaceState — filter changes shouldn't pile up in history;
   only opening a market pushes, see homeDetailSyncUrl). Params that match the
   default are left out, so a plain view keeps a clean URL.
--------------------------------------------------------------------------- */

/** Fuel preset ↔ URL token. 'mid' is an internal name; the URL says 'regular'. */
const HOME_FUEL_URL_TOKENS = Object.freeze({
  all: 'all',
  entry: 'entry',
  mid: 'regular',
  premium: 'premium',
  diesel: 'diesel',
  premium_diesel: 'diesel-plus',
});

function homeFuelPresetFromUrlToken(token) {
  const t = String(token || '').trim().toLowerCase();
  const keys = Object.keys(HOME_FUEL_URL_TOKENS);
  for (let i = 0; i < keys.length; i++) {
    if (HOME_FUEL_URL_TOKENS[keys[i]] === t) return keys[i];
  }
  return null;
}

/** Same slug rule the market pages publish under (scripts/lib/market-data.mjs). */
const HOME_COUNTRY_SLUG_OVERRIDES = Object.freeze({ "Côte d'Ivoire": 'ivory-coast' });

function homeCountrySlug(name) {
  const n = String(name || '');
  if (HOME_COUNTRY_SLUG_OVERRIDES[n]) return HOME_COUNTRY_SLUG_OVERRIDES[n];
  return n
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

let _homeCountrySlugToId = null;
function homeCountryIdFromSlug(slug) {
  const s = String(slug || '').trim().toLowerCase();
  if (!s) return null;
  if (!_homeCountrySlugToId) {
    _homeCountrySlugToId = {};
    if (typeof COUNTRIES !== 'undefined') {
      Object.keys(COUNTRIES).forEach(function (idStr) {
        const id = +idStr;
        const meta = COUNTRIES[id];
        if (!Number.isFinite(id) || !meta || !meta.name) return;
        _homeCountrySlugToId[homeCountrySlug(meta.name)] = id;
      });
    }
  }
  const id = _homeCountrySlugToId[s];
  return Number.isFinite(id) ? id : null;
}

function homeCountrySlugFromId(id) {
  if (typeof COUNTRIES === 'undefined') return null;
  const meta = COUNTRIES[+id];
  return meta && meta.name ? homeCountrySlug(meta.name) : null;
}

function homeUrlParam(name) {
  try {
    const v = new URLSearchParams(window.location.search || '').get(name);
    return v == null || String(v).trim() === '' ? null : String(v).trim();
  } catch (_) {
    return null;
  }
}

/** Fuel presets named in the URL, or null. */
function homeUrlFuelPresets() {
  const raw = homeUrlParam('fuel');
  if (!raw) return null;
  const presets = raw
    .split(',')
    .map(function (t) { return homeFuelPresetFromUrlToken(t); })
    .filter(function (p) { return p && HOME_FUEL_KEYS.has(p); });
  if (!presets.length) return null;
  const uniq = Array.from(new Set(presets));
  return uniq.includes('all') ? ['all'] : uniq;
}

/** Country ids named in the URL, or null. `country=all` means the whole world. */
function homeUrlCountryIds() {
  const raw = homeUrlParam('country');
  if (!raw) return null;
  if (raw.toLowerCase() === 'all') return [];
  const ids = raw
    .split(',')
    .map(function (s) { return homeCountryIdFromSlug(s); })
    .filter(function (id) { return id != null && isHomeSelectableCountryId(id); });
  return ids.length ? normalizeHomeCountryFilterIds(ids) : null;
}

function homeUrlSortMode() {
  const raw = homeUrlParam('sort');
  if (!raw) return null;
  const mode = raw.replace(/-/g, '_').toLowerCase();
  return HOME_SORT_MODES.has(mode) ? mode : null;
}

/**
 * Boot writes are suppressed until every control has read the URL. Wiring runs in
 * an arbitrary order, and the first control to apply its state would otherwise
 * rewrite the query string from a half-initialised view — deleting the very
 * params the controls after it were about to read.
 */
let _homeUrlStateReady = false;
function homeMarkUrlStateReady() {
  _homeUrlStateReady = true;
}

/** Write the current view back into the query string. */
function homeSyncUrlState() {
  if (!_homeUrlStateReady) return;
  try {
    if (typeof window === 'undefined' || typeof history === 'undefined' || !history.replaceState) return;
    const params = new URLSearchParams(window.location.search || '');

    const fuels = getHomeFuelPresets() || [];
    const defaultFuels = HOME_DEFAULT_FUEL_PRESETS || [];
    const fuelSame =
      fuels.length === defaultFuels.length && fuels.every(function (f, i) { return f === defaultFuels[i]; });
    if (fuels.length && !fuelSame) {
      params.set('fuel', fuels.map(function (f) { return HOME_FUEL_URL_TOKENS[f] || f; }).join(','));
    } else {
      params.delete('fuel');
    }

    /* Read the APPLIED selection straight off the wrapper — an empty
       data-countries means "all countries", chosen. getHomeCountryFilterIds()
       must not be used here: when the attribute is empty it falls through to the
       URL, so picking "All countries" would re-read the country we're trying to
       clear and write it straight back. */
    const countryAttr = (function () {
      const wrap = document.getElementById('app-home-country');
      const v = wrap ? wrap.getAttribute('data-countries') : null;
      if (v == null) return null; /* not initialised — leave the URL alone */
      const s = String(v).trim();
      if (s === '') return [];
      return s
        .split(',')
        .map(function (x) { return +String(x).trim(); })
        .filter(function (id) { return Number.isFinite(id) && isHomeSelectableCountryId(id); });
    })();
    if (countryAttr != null) {
      const slugs = countryAttr.map(homeCountrySlugFromId).filter(Boolean);
      if (slugs.length) params.set('country', slugs.join(','));
      else params.delete('country');
    }

    const sort = getHomeSortMode();
    if (sort && sort !== 'price_low') params.set('sort', sort.replace(/_/g, '-'));
    else params.delete('sort');

    const ccy = typeof ppxCurrencyPref === 'function' ? ppxCurrencyPref() : null;
    if (ccy && ccy !== 'USD') params.set('currency', ccy);
    else params.delete('currency');

    const unit = typeof ppxUnitPref === 'function' ? ppxUnitPref() : 'auto';
    if (unit === 'L' || unit === 'gal') params.set('unit', unit === 'L' ? 'l' : 'gal');
    else params.delete('unit');

    const qs = params.toString();
    const next = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
    if (window.location.pathname + window.location.search + window.location.hash !== next) {
      history.replaceState(history.state || null, '', next);
    }
  } catch (_) {}
}

/* Settings (currency / units) live in another file — let it nudge the URL. */
if (typeof window !== 'undefined') window.ppxSyncUrlState = homeSyncUrlState;

function readStoredHomeFuelPresets() {
  const fromUrl = homeUrlFuelPresets();
  if (fromUrl) return fromUrl;
  try {
    const raw = localStorage.getItem('app_home_fuels');
    if (raw == null || raw === '') return null;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    const ids = arr.map((x) => String(x).trim()).filter((k) => HOME_FUEL_KEYS.has(k));
    return Array.from(new Set(ids));
  } catch (_) {}
  return null;
}

function persistHomeFuelPresets(presets) {
  try {
    if (presets == null) localStorage.removeItem('app_home_fuels');
    else localStorage.setItem('app_home_fuels', JSON.stringify(presets));
  } catch (_) {}
}

function getHomeFuelPresets() {
  const wrap = getHomeFuelSelectEl();
  if (wrap) {
    const v = wrap.getAttribute('data-fuels');
    if (v != null && String(v).trim() !== '') {
      const presets = String(v)
        .split(',')
        .map((s) => String(s).trim())
        .filter((k) => HOME_FUEL_KEYS.has(k));
      return Array.from(new Set(presets));
    }
  }
  const storedMulti = readStoredHomeFuelPresets();
  if (storedMulti != null) return storedMulti;
  /* Back-compat: migrate legacy single preset selection when that key exists. */
  const legacy = readStoredHomeFuel();
  if (legacy != null) {
    persistHomeFuelPresets([legacy]);
    return [legacy];
  }
  return [...HOME_DEFAULT_FUEL_PRESETS];
}

/** Back-compat: single-preset readers use first selected preset. */
function getHomeFuelPreset() {
  const presets = getHomeFuelPresets();
  if (!presets || !presets.length) return HOME_DEFAULT_FUEL_PRESETS[0];
  return presets.includes('all') ? 'all' : presets[0];
}

function wireAppHomeFuelSelect() {
  const wrap = getHomeFuelSelectEl();
  const sheet = document.getElementById('app-home-fuel-sheet');
  const backdrop = document.getElementById('app-home-fuel-backdrop');
  const handle = document.getElementById('app-home-fuel-sheet-handle');
  const menu = document.getElementById('app-home-fuel-menu');
  const tabScroll = wrap && wrap.querySelector('.app-home-fuel-tabs-scroll');
  const tabs = wrap ? wrap.querySelectorAll('.app-home-fuel-tab') : [];
  if (!wrap || !sheet || !backdrop || !menu || !tabScroll || !tabs.length || _homeFuelBound) return;
  _homeFuelBound = true;
  homeSyncFuelTabsOverflow(tabScroll);
  tabScroll.addEventListener('scroll', function () { homeSyncFuelTabsOverflow(tabScroll); }, {
    passive: true,
  });
  if (typeof ResizeObserver === 'function') {
    try {
      new ResizeObserver(function () { homeSyncFuelTabsOverflow(tabScroll); }).observe(tabScroll);
    } catch (_) {}
  } else {
    window.addEventListener('resize', function () { homeSyncFuelTabsOverflow(tabScroll); });
  }
  homeDecorateFuelFilterOptions(menu);
  wrap.setAttribute('aria-haspopup', 'dialog');
  wrap.setAttribute('aria-controls', 'app-home-fuel-sheet');
  wrap.setAttribute('aria-expanded', 'false');

  let fuelTabLongPressTimer = null;
  let fuelTabLongPressOpened = false;

  function clearFuelTabLongPress() {
    if (fuelTabLongPressTimer) clearTimeout(fuelTabLongPressTimer);
    fuelTabLongPressTimer = null;
  }

  function applyFuels(modes) {
    const arr = Array.isArray(modes) ? modes : [];
    let uniq = arr.map((m) => String(m).trim()).filter((m) => HOME_FUEL_KEYS.has(m));
    uniq = Array.from(new Set(uniq));
    if (uniq.includes('all')) uniq = ['all'];
    if (!uniq.length) uniq = [...HOME_DEFAULT_FUEL_PRESETS];
    wrap.setAttribute('data-fuels', uniq.join(','));
    homeSyncFuelTabsUi(uniq);
    persistHomeFuelPresets(uniq);
    homeSyncUrlState();
    try {
      localStorage.removeItem('app_home_fuel');
    } catch (_) {}
    if (_homeDataCache) {
      renderAppHomeTbody();
      scheduleHomeCarouselRender();
    }
  }

  function syncFromStorage() {
    /* Resolve explicitly — getHomeFuelPresets() reads the wrapper's data-fuels
       first, and that attribute ships with a default in the HTML, so it would
       shadow both the URL and the saved preference on a cold load. */
    const fromUrl = homeUrlFuelPresets();
    const stored = readStoredHomeFuelPresets();
    applyFuels(fromUrl || stored || [...HOME_DEFAULT_FUEL_PRESETS]);
  }

  function openMenu() {
    closeAllHomeBottomSheets('app-home-fuel-sheet');
    sheet.classList.remove('is-closing');
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    wrap.setAttribute('aria-expanded', 'true');
    homeSheetsSyncBodyScroll();
  }

  function closeMenu() {
    homeCloseFuelSheetIfOpen();
  }

  syncFromStorage();

  tabScroll.addEventListener('pointerdown', function (e) {
    const btn = e.target && e.target.closest && e.target.closest('.app-home-fuel-tab');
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
    const btn = e.target && e.target.closest && e.target.closest('.app-home-fuel-tab');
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
    if (!HOME_FUEL_KEYS.has(v)) return;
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
    const selected = getHomeFuelPresets() || [];
    const set = new Set(selected.map((x) => String(x)));
    menu.querySelectorAll('.app-home-fuel-option').forEach(function (btn) {
      const raw = btn.getAttribute('data-fuel');
      const v = raw != null ? String(raw).trim() : '';
      const sel = v === 'all' ? set.has('all') : set.has(v);
      btn.setAttribute('aria-selected', sel ? 'true' : 'false');
    });
    homeSyncFuelTabsUi(selected);
  }

  syncSelectionUi();

  menu.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest && e.target.closest('.app-home-fuel-option');
    if (!btn) return;
    e.stopPropagation();
    const raw = btn.getAttribute('data-fuel');
    const v = raw != null ? String(raw).trim() : '';
    if (!HOME_FUEL_KEYS.has(v)) return;
    if (v === 'all') {
      applyFuels(['all']);
      syncSelectionUi();
      return;
    }
    const cur = getHomeFuelPresets() || [];
    const set = new Set(cur.map((x) => String(x)));
    set.delete('all');
    if (set.has(v)) set.delete(v);
    else set.add(v);
    applyFuels(Array.from(set));
    syncSelectionUi();
  });

  tabScroll.addEventListener('scroll', function () {
    homePositionFuelTabIndicator(tabScroll);
  });
  window.addEventListener('resize', function () {
    homePositionFuelTabIndicator(tabScroll);
  });

  /* The first placement above may run before the async app.min.css applies, when the
     strip isn't laid out yet and homePositionFuelTabIndicator declines to place. Keep
     snapping each frame until it succeeds (offsetParent is finally the strip), then
     stop. window.load + fonts.ready cover the belt-and-suspenders slow-network case. */
  (function snapInkBarWhenReady(tries) {
    homePositionFuelTabIndicator(tabScroll);
    const ind = tabScroll.querySelector('.app-home-fuel-tabs-indicator');
    if ((!ind || !ind.dataset.ppxPlaced) && tries > 0) {
      requestAnimationFrame(function () { snapInkBarWhenReady(tries - 1); });
    }
  })(180);
  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
    document.fonts.ready.then(function () { homePositionFuelTabIndicator(tabScroll); });
  }
  window.addEventListener('load', function () { homePositionFuelTabIndicator(tabScroll); });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !sheet.hidden) {
      closeMenu();
      try {
        const active = tabScroll.querySelector('.app-home-fuel-tab[aria-selected="true"]');
        (active || tabScroll.querySelector('.app-home-fuel-tab')).focus();
      } catch (_) {}
    }
  });
}

function readStoredHomeSort() {
  const fromUrl = homeUrlSortMode();
  if (fromUrl) return fromUrl;
  try {
    const s = localStorage.getItem('app_home_sort');
    if (s && HOME_SORT_MODES.has(s)) return s;
  } catch (_) {}
  return 'price_low';
}

function persistHomeSort(key) {
  try {
    if (key && HOME_SORT_MODES.has(key)) localStorage.setItem('app_home_sort', key);
  } catch (_) {}
}

function getHomeSortSelectEl() {
  return document.getElementById('app-home-sort');
}

function getHomeSortMode() {
  const wrap = getHomeSortSelectEl();
  if (wrap) {
    const v = wrap.getAttribute('data-sort');
    if (v && HOME_SORT_MODES.has(v)) return v;
  }
  return readStoredHomeSort();
}

function syncHomeColumnHeaderSortState(mode) {
  document.querySelectorAll('.app-home-th--sortable').forEach(function (th) {
    th.removeAttribute('aria-sort');
  });
  document.querySelectorAll('.app-home-col-head-btn').forEach(function (btn) {
    btn.classList.remove('app-home-col-head-btn--active');
  });
  let col = null;
  let ariaSort = null;
  if (mode === 'region_az') {
    col = 'region';
    ariaSort = 'ascending';
  } else if (mode === 'region_za') {
    col = 'region';
    ariaSort = 'descending';
  } else if (mode === 'price_low') {
    col = 'price';
    ariaSort = 'ascending';
  } else if (mode === 'price_high') {
    col = 'price';
    ariaSort = 'descending';
  } else if (mode === 'change_low') {
    col = 'change';
    ariaSort = 'ascending';
  } else if (mode === 'change_high') {
    col = 'change';
    ariaSort = 'descending';
  } else if (mode === 'recency' || mode === 'recency_desc') {
    col = 'price';  // when recency sort is active, highlight the price column (recency is about the price data's recency)
    ariaSort = mode === 'recency' ? 'ascending' : 'descending';
  }
  if (!col || !ariaSort) return;
  document.querySelectorAll('.app-home-th--sortable[data-home-sort-col="' + col + '"]').forEach(function (th) {
    th.setAttribute('aria-sort', ariaSort);
    const btn = th.querySelector('.app-home-col-head-btn');
    if (btn) {
      btn.classList.add('app-home-col-head-btn--active');
      if (mode === 'recency' || mode === 'recency_desc') {
        btn.setAttribute('aria-label', mode === 'recency' ? 'Sort by data recency, most recent first' : 'Sort by data recency, oldest first');
      } else if (col === 'price') {
        btn.setAttribute('aria-label', 'Sort by price, high to low or low to high');
      } else if (col === 'change') {
        btn.setAttribute('aria-label', 'Sort by percent change, high to low or low to high');
      }
    }
  });

  // Make the change/% column act as generic sort for recency too
  homeSyncChangeColLabel();

  // Update the change button aria-label for current sort type
  const changeBtn = document.getElementById('app-home-th-change');
  if (changeBtn) {
    if (mode === 'recency') {
      changeBtn.setAttribute('aria-label', 'Sort by data recency, most recent first');
    } else if (mode === 'recency_desc') {
      changeBtn.setAttribute('aria-label', 'Sort by data recency, oldest first');
    } else {
      changeBtn.setAttribute('aria-label', 'Sort by percent change, high to low or low to high');
    }
  }
}

function applyHomeSort(mode) {
  if (!HOME_SORT_MODES.has(mode)) return;
  const wrap = getHomeSortSelectEl();
  if (!wrap) return;
  homeSortState.mode = mode;
  wrap.setAttribute('data-sort', mode);
  persistHomeSort(mode);
  homeSyncUrlState();
  syncHomeColumnHeaderSortState(mode);
  if (mode === 'recency' || mode === 'recency_desc') {
    syncHomePeriodSheetSelection(mode);
  }
  if (_homeDataCache) {
    renderAppHomeTbody();
    try {
      renderHomeNearYouTable();
    } catch (_) {}
  }
}

function wireAppHomeSortSelect() {
  const wrap = getHomeSortSelectEl();
  if (!wrap || _homeSortBound) return;
  _homeSortBound = true;
  // Benji high impact: default to recency for credible data first
  applyHomeSort(readStoredHomeSort() || 'recency');
}

/**
 * Country name in the active language. Intl.DisplayNames gives us all 197 names
 * in every locale for free, so we never hand-translate them — the English name
 * in COUNTRIES stays the fallback (and covers ids with no ISO-3166 code).
 */
function homeCountryName(cid) {
  const c = typeof COUNTRIES !== 'undefined' && COUNTRIES[+cid];
  const english = (c && c.name) || `Country ${cid}`;
  try {
    if (window.ppxI18n && window.ppxI18n.getLocale() !== 'en') {
      const iso2 = homeFlagIso2ForCountryId(cid);
      if (iso2) return window.ppxI18n.countryName(iso2, english);
    }
  } catch (_) {}
  return english;
}

/**
 * Persist a dashboard row's sub-market keys for deep links and cross-session restore.
 */
function homePersistRowSelectionForApp(row) {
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
function homeLatestUsdForSort(seriesAsc, priceKey, sym, countryId) {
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
  const storage =
    countryId != null ? homeSheetStorageCurrency(countryId) : sym;
  const m = getAppUsdMultiplier(storage || sym);
  if (m == null || !Number.isFinite(m)) return null;
  return latestVal * m;
}

function compareHomeSortRows(a, b, mode) {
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
  if (mode === 'recency') {
    const av = a.freshness && Number.isFinite(a.freshness.days) ? a.freshness.days : Infinity;
    const bv = b.freshness && Number.isFinite(b.freshness.days) ? b.freshness.days : Infinity;
    return av - bv || tie;
  }
  if (mode === 'recency_desc') {
    const av = a.freshness && Number.isFinite(a.freshness.days) ? a.freshness.days : Infinity;
    const bv = b.freshness && Number.isFinite(b.freshness.days) ? b.freshness.days : Infinity;
    return bv - av || tie;
  }
  return tie;
}

/** Live trimmed query from the dashboard search field (empty if absent). */
function readHomeRegionSearchFromDom() {
  const input = document.getElementById('app-home-region-search');
  if (!input) return { norm: '', text: '' };
  const t = String(input.value || '').trim();
  return { norm: t ? t.toLowerCase() : '', text: t };
}

/** Sub-region / provider / state tag on a dashboard list row (empty = nationwide). */
function homeRowRegionTag(row) {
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
function homeEnrichedRowKey(e) {
  const r = e.row;
  return `${r.countryId}|${homeRowRegionTag(r)}|${e.priceKey}`;
}

/** Selected compare (locationId, fuel) pairs while ADD picker is open (set by app-compare). */
function homeCompareSelectedMarketPairSet() {
  if (window.ppxComparePickerSide !== 'ADD') return null;
  const raw = window.ppxCompareSelectedMarkets;
  const set = new Set();
  if (Array.isArray(raw)) {
    raw.forEach(function (m) {
      if (!m || m.locationId == null || m.locationId === '') return;
      const locId = String(m.locationId);
      const fuel =
        m.fuel != null && m.fuel !== ''
          ? homeCompareFuelPresetFromEnrichedPreset(String(m.fuel).trim())
          : '';
      set.add(locId + '\0' + fuel);
    });
  }
  if (set.size) return set;
  // Legacy fallback: locationIds only + global fuel preset.
  const legacy = window.ppxCompareSelectedLocationIds;
  const activeFuel = homeCompareActiveFuelToken();
  if (!legacy) return null;
  const legacySet = new Set();
  const fuelNorm = activeFuel ? homeCompareFuelPresetFromEnrichedPreset(activeFuel) : '';
  if (typeof legacy.forEach === 'function') {
    legacy.forEach(function (id) {
      if (id != null && id !== '') legacySet.add(String(id) + '\0' + fuelNorm);
    });
  } else if (Array.isArray(legacy)) {
    for (let i = 0; i < legacy.length; i++) {
      if (legacy[i] != null && legacy[i] !== '') legacySet.add(String(legacy[i]) + '\0' + fuelNorm);
    }
  }
  return legacySet.size ? legacySet : new Set();
}

/** @deprecated use homeCompareSelectedMarketPairSet — kept for any stale callers. */
function homeCompareSelectedLocationIdSet() {
  const pairs = homeCompareSelectedMarketPairSet();
  if (!pairs) return null;
  const set = new Set();
  pairs.forEach(function (key) {
    const locId = key.split('\0')[0];
    if (locId) set.add(locId);
  });
  return set.size ? set : new Set();
}

function homeCompareRowSelectionKey(locId, preset) {
  if (!locId) return '';
  const rowFuel =
    preset != null && preset !== '' ? homeCompareFuelPresetFromEnrichedPreset(String(preset).trim()) : '';
  return String(locId) + '\0' + rowFuel;
}

function homeCompareRowIsSelected(locId, preset, selectedSet) {
  if (!selectedSet || !locId) return false;
  return selectedSet.has(homeCompareRowSelectionKey(locId, preset));
}

/**
 * Default fuel for the next compare pick (`_state.fuel`). Does not change fuel on
 * markets already in the selection — each selected market keeps its own fuel.
 */
function homeCompareActiveFuelToken() {
  const raw = window.ppxCompareFuelPreset;
  return raw != null && raw !== '' ? String(raw).trim() : '';
}

function homeCompareRowMatchesActiveFuel(preset) {
  const activeFuel = homeCompareActiveFuelToken();
  if (!activeFuel) return true;
  const rowFuel = preset != null && preset !== '' ? homeCompareFuelPresetFromEnrichedPreset(preset) : '';
  if (!rowFuel) return true;
  return rowFuel === homeCompareFuelPresetFromEnrichedPreset(activeFuel);
}

function homeCompareMarkSuggestItemSelected(btn, enrichedRow, selectedSet) {
  if (!btn || !selectedSet) return false;
  const locId =
    enrichedRow && enrichedRow.row ? homePriceLocationIdFromRow(enrichedRow.row) : null;
  const on = homeCompareRowIsSelected(locId, enrichedRow && enrichedRow.preset, selectedSet);
  btn.classList.toggle('is-selected', on);
  btn.setAttribute('aria-selected', on ? 'true' : 'false');
  if (on) {
    let mark = btn.querySelector('.app-home-search-suggest-selected-mark');
    if (!mark) {
      mark = document.createElement('span');
      mark.className = 'app-home-search-suggest-selected-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = '✓';
      btn.appendChild(mark);
    }
    const base = btn.getAttribute('aria-label') || '';
    if (base && !/selected/i.test(base)) {
      btn.setAttribute('aria-label', base + ' (selected)');
    }
  } else {
    const mark = btn.querySelector('.app-home-search-suggest-selected-mark');
    if (mark) mark.remove();
  }
  return on;
}

/**
 * Re-apply compare selection ticks to already-rendered search suggestions in
 * place, so picking a market in ADD mode does not require clearing/re-running
 * the search (keeps the query text and scroll position intact).
 */
function homeCompareRefreshSuggestSelected() {
  if (window.ppxComparePickerSide !== 'ADD') return;
  const sheet = document.getElementById('app-home-region-search-sheet');
  if (!sheet) return;
  const selectedSet = homeCompareSelectedMarketPairSet() || new Set();
  const items = sheet.querySelectorAll('.app-home-search-suggest-item[data-home-row-key]');
  items.forEach(function (btn) {
    const rowKey = btn.getAttribute('data-home-row-key');
    const locId = rowKey ? homeLocationIdFromRowKey(rowKey) : null;
    const rowFuel = rowKey ? homeCompareFuelPresetFromRowKey(rowKey) : null;
    const on = homeCompareRowIsSelected(locId, rowFuel, selectedSet);
    btn.classList.toggle('is-selected', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    let mark = btn.querySelector('.app-home-search-suggest-selected-mark');
    if (on) {
      if (!mark) {
        mark = document.createElement('span');
        mark.className = 'app-home-search-suggest-selected-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = '✓';
        btn.appendChild(mark);
      }
    } else if (mark) {
      mark.remove();
    }
  });
}

if (typeof window !== 'undefined') {
  window.ppxCompareRefreshSuggestTicks = homeCompareRefreshSuggestSelected;
}

/**
 * Build enriched dashboard rows with the same filters as the table, before sort.
 * @param {string} searchNorm lowercase substring filter on display label; use '' when the search field is empty.
 * For the region search **pull-up** (cheapest / priciest / typeahead), use {@link buildAppMapSearchSuggestionEnrichedRows} instead — it ignores toolbar filters.
 */
function buildHomeEnrichedVisibleRows(searchNorm) {
  if (!_homeDataCache) return [];
  const { list: fullList, caches } = _homeDataCache;
  let list = fullList;
  const countryFilterIds = getHomeCountryFilterIds();
  if (countryFilterIds != null && countryFilterIds.length) {
    const allow = new Set();
    countryFilterIds.forEach((cid) => {
      const id = +cid;
      if (!Number.isFinite(id)) return;
      const groupIds = HOME_COUNTRY_GROUPS[id];
      if (groupIds && groupIds.length) groupIds.forEach((g) => allow.add(+g));
      else allow.add(id);
    });
    list = list.filter((r) => allow.has(+r.countryId));
  }

  const fuelPresetsRaw = getHomeFuelPresets() || [...HOME_DEFAULT_FUEL_PRESETS];
  const fuelPresets = fuelPresetsRaw.includes('all') ? ['all'] : fuelPresetsRaw;
  /**
   * `mid` is the default landing view ("Regular"). Use strict column matching so
   * entry-only markets (Canada, Mexico, Japan, …) stay on Entry, not Regular.
   * `all` stays soft so the combined fuel view still surfaces every priced grade.
   */
  const softFuelPresets = new Set(['all']);
  const strictFuelMatch = !(fuelPresets.length === 1 && softFuelPresets.has(fuelPresets[0]));
  const rowJobs =
    fuelPresets.length === 1 && fuelPresets[0] === 'all'
      ? list.flatMap((row) => {
          const jobs = HOME_FUEL_PRESETS_ALL.filter((p) => homeFuelPresetAllowedForRow(row, p)).map(
            (p) => ({ row, preset: p })
          );
          if (+row.countryId === 458) {
            jobs.push({ row, preset: 'my_budi95' });
            jobs.push({ row, preset: 'my_budiesel' });
          }
          return jobs;
        })
      : list.flatMap((row) => {
          const out = [];
          fuelPresets.forEach((p) => {
            homeRowJobsForFuelPreset(row, p).forEach((job) => out.push(job));
          });
          return out;
        });

  let enriched = rowJobs.map((job, originalIndex) => {
    const { row, preset } = job;
    const series = homeFilterSeries(row, caches);
    const meta = homeBestFuelMetaForRow(row, preset, series, strictFuelMatch);
    const resolvedPreset = meta.resolvedPreset || preset;
    const parts = homeRowDisplayParts(row);
    const displayLabel = `${parts.country} ${parts.region}`.trim();
    const st = homeRowStats(series, meta.key, meta.sym, meta.dec, row.countryId);
    const usdSort = homeLatestUsdForSort(series, meta.key, meta.sym, row.countryId);
    const pctSort = homePctForPeriod(st, getHomePeriodKey());
    const freshness = homeFreshness(st);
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
      freshness,
      isSubsidized: isSubsidizedCountry(row.countryId, resolvedPreset),
    };
  });
  enriched = enriched.filter((e) => homeRowHasUsdSpot(e.st));
  enriched = enriched.filter((e) => e.priceKey && e.priceKey !== '__none__');
  enriched = enriched.filter((e) => homeFuelPresetAllowedForRow(e.row, e.preset));
  enriched = enriched.filter((e) => homePetrolTabAllowed(e.row, e.preset, homeFilterSeries(e.row, caches)));
  enriched = enriched.filter((e) => e.preset !== 'entry' || !homeEntryExcludedPriceKey(e.priceKey));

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
function homeNearTableRowSortCompare(a, b) {
  return compareHomeSortRows(a, b, 'price_low');
}

var _countryAllFuelRowsMemos = Object.create(null);
var _countryAllFuelRowsMemoVersion = -1;

/**
 * Every fuel grade for one country (Near You table). Ignores toolbar country/fuel filters.
 * @param {number} countryId
 */
function buildHomeCountryAllFuelEnrichedRows(countryId) {
  if (!_homeDataCache) return [];
  const cid = +countryId;
  if (!Number.isFinite(cid)) return [];
  if (_countryAllFuelRowsMemoVersion !== _homeDataVersion) {
    _countryAllFuelRowsMemos = Object.create(null);
    _countryAllFuelRowsMemoVersion = _homeDataVersion;
  }
  const memoKey = String(cid);
  if (_countryAllFuelRowsMemos[memoKey]) return _countryAllFuelRowsMemos[memoKey];
  const { list: fullList, caches } = _homeDataCache;
  const list = fullList.filter((r) => +r.countryId === cid);
  const rowJobs = list.flatMap((row) => {
    const jobs = HOME_FUEL_PRESETS_ALL.filter((p) => homeFuelPresetAllowedForRow(row, p)).map(
      (p) => ({ row, preset: p })
    );
    if (cid === 458) {
      jobs.push({ row, preset: 'my_budi95' });
      jobs.push({ row, preset: 'my_budiesel' });
    }
    return jobs;
  });
  let enriched = rowJobs.map((job, originalIndex) => {
    const { row, preset } = job;
    const series = homeFilterSeries(row, caches);
    const meta = homeBestFuelMetaForRow(row, preset, series, true);
    const resolvedPreset = meta.resolvedPreset || preset;
    const parts = homeRowDisplayParts(row);
    const displayLabel = `${parts.country} ${parts.region}`.trim();
    const st = homeRowStats(series, meta.key, meta.sym, meta.dec, row.countryId);
    const usdSort = homeLatestUsdForSort(series, meta.key, meta.sym, row.countryId);
    const pctSort = homePctForPeriod(st, getHomePeriodKey());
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
      isSubsidized: isSubsidizedCountry(row.countryId, resolvedPreset),
    };
  });
  enriched = enriched.filter((e) => homeRowHasUsdSpot(e.st));
  enriched = enriched.filter((e) => e.priceKey && e.priceKey !== '__none__');
  enriched = enriched.filter((e) => homeFuelPresetAllowedForRow(e.row, e.preset));
  enriched = enriched.filter((e) => homePetrolTabAllowed(e.row, e.preset, homeFilterSeries(e.row, caches)));
  enriched = enriched.filter((e) => e.preset !== 'entry' || !homeEntryExcludedPriceKey(e.priceKey));
  const seen = new Set();
  enriched = enriched.filter((e) => {
    const key = homeEnrichedRowKey(e);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  enriched.sort(homeNearTableRowSortCompare);
  _countryAllFuelRowsMemos[memoKey] = enriched;
  return enriched;
}

/**
 * Enriched rows for map search suggestions and the **dashboard region search pull-up**.
 * Uses the full region list (not dashboard country filter): petrol-type follows the
 * toolbar when `fuelPreset` is omitted, or an explicit `fuelPreset` when provided.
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
  if (!_homeDataCache) return [];
  const norm = String(searchNorm || '').trim().toLowerCase();
  const comparePickOpen = !!window.ppxComparePickerSide;
  const compareFuel =
    comparePickOpen && window.ppxCompareFuelPreset
      ? String(window.ppxCompareFuelPreset).trim()
      : '';
  let toolbarPreset = null;
  if (fuelPreset == null || fuelPreset === '') {
    const cur = getHomeFuelPresets() || [];
    if (cur.length === 1 && !cur.includes('all') && HOME_FUEL_KEYS.has(cur[0])) {
      toolbarPreset = cur[0];
    }
  }
  const explicitPreset =
    fuelPreset != null && fuelPreset !== '' ? String(fuelPreset).trim() : null;
  const presetKey = comparePickOpen
    ? 'all'
    : compareFuel && HOME_FUEL_KEYS.has(compareFuel)
      ? compareFuel
      : explicitPreset && HOME_FUEL_KEYS.has(explicitPreset)
        ? explicitPreset
        : toolbarPreset || 'mid';
  if (_suggestionRowsMemoVersion !== _homeDataVersion) {
    _suggestionRowsMemos = Object.create(null);
    _suggestionRowsMemoVersion = _homeDataVersion;
  }
  let base = _suggestionRowsMemos[presetKey];
  if (!base) {
    const { list: fullList, caches } = _homeDataCache;
    const APP_SEARCH_EXCLUDED_IDS = new Set();
    const list = fullList.filter((r) => {
      const id = +r.countryId;
      if (!Number.isFinite(id) || APP_SEARCH_EXCLUDED_IDS.has(id)) return false;
      if (typeof COUNTRIES !== 'undefined' && COUNTRIES[id] && COUNTRIES[id].searchGroupOnly) return false;
      return true;
    });
    const rowJobs =
      presetKey === 'all'
        ? list.flatMap((row) => {
            const jobs = HOME_FUEL_PRESETS_ALL.filter((p) => homeFuelPresetAllowedForRow(row, p)).map(
              (p) => ({ row, preset: p })
            );
            if (+row.countryId === 458) {
            jobs.push({ row, preset: 'my_budi95' });
            jobs.push({ row, preset: 'my_budiesel' });
          }
            return jobs;
          })
        : list.flatMap((row) => {
            const out = [];
            homeRowJobsForFuelPreset(row, presetKey).forEach((job) => out.push(job));
            return out;
          });
    let enriched = rowJobs.map((job, originalIndex) => {
      const { row, preset } = job;
      const series = homeFilterSeries(row, caches);
      const meta = homeBestFuelMetaForRow(row, preset, series, true);
      const resolvedPreset = meta.resolvedPreset || preset;
      const parts = homeRowDisplayParts(row);
      const displayLabel = `${parts.country} ${parts.region}`.trim();
      const st = homeRowStats(series, meta.key, meta.sym, meta.dec, row.countryId);
      const usdSort = homeLatestUsdForSort(series, meta.key, meta.sym, row.countryId);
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
    enriched = enriched.filter((e) => homeRowHasUsdSpot(e.st));
    enriched = enriched.filter((e) => e.priceKey && e.priceKey !== '__none__');
    enriched = enriched.filter((e) => e.preset !== 'entry' || !homeEntryExcludedPriceKey(e.priceKey));
    enriched = enriched.filter((e) =>
      homePetrolTabAllowed(e.row, e.preset, homeFilterSeries(e.row, caches)),
    );
    base = enriched;
    _suggestionRowsMemos[presetKey] = base;
  }
  if (!norm) return base;
  return base.filter(function (e) {
    const fuel = homeEnrichedRowFuelLabel(e);
    const lab = `${e.displayCountry || ''} ${e.displayRegion || ''} ${fuel} ${e.displayLabel || e.row.label || ''}`
      .toLowerCase();
    return lab.includes(norm);
  });
}

function syncHomeRegionSearchSheetBody() {
  if (!_homeRegionSearchSheetOpen || !_homeDataCache) return;
  const input = document.getElementById('app-home-region-search');
  const buckets = document.getElementById('app-home-region-search-sheet-buckets');
  const filtWrap = document.getElementById('app-home-search-filtered-wrap');
  if (!input || !buckets || !filtWrap) return;
  const q = String(input.value || '').trim();
  if (!q) {
    buckets.hidden = false;
    filtWrap.hidden = true;
    const listEl = document.getElementById('app-home-search-filtered-list');
    if (listEl) listEl.innerHTML = '';
    renderHomeSearchSuggestions();
  } else {
    buckets.hidden = true;
    filtWrap.hidden = false;
    renderHomeSearchFilteredList();
  }
  const sh = document.getElementById('app-home-region-search-sheet');
  const pnl = sh && sh.querySelector('.app-home-region-search-sheet-panel');
  if (pnl && sh && !sh.hidden) ppxSyncSearchPullSheetSideInset(pnl);
}

let _homeSearchListWasEmpty = false;

function renderHomeSearchFilteredList() {
  const listEl = document.getElementById('app-home-search-filtered-list');
  if (!listEl || !_homeDataCache) return;
  const { norm } = readHomeRegionSearchFromDom();
  if (!norm) {
    listEl.innerHTML = '';
    return;
  }
  let enriched = buildAppMapSearchSuggestionEnrichedRows(norm);
  enriched.sort((a, b) => compareHomeSortRows(a, b, 'price_low'));
  const cap = 120;
  const slice = enriched.slice(0, cap);
  listEl.innerHTML = '';
  if (!slice.length) {
    const empty = document.createElement('div');
    empty.className = 'app-home-search-suggest-empty';
    empty.textContent = 'No markets match your search';
    listEl.appendChild(empty);
    // Shake the search pill once when a query dead-ends (not on every keystroke).
    if (!_homeSearchListWasEmpty) {
      const inputEl = document.getElementById('app-home-region-search');
      homePlayShakeOnce(inputEl && inputEl.closest ? inputEl.closest('.search') : null);
    }
    _homeSearchListWasEmpty = true;
    return;
  }
  _homeSearchListWasEmpty = false;
  const compareSelected = homeCompareSelectedMarketPairSet();
  slice.forEach(function (e) {
    const country = String(e.displayCountry != null ? e.displayCountry : '');
    const region = String(e.displayRegion != null ? e.displayRegion : '');
    const sub = homeEnrichedRowFuelLabel(e);
    const rowKey = homeEnrichedRowKey(e);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'app-home-search-suggest-item';
    btn.setAttribute('data-home-row-key', rowKey);
    btn.setAttribute('aria-label', 'Open details for ' + [country, region, sub].filter(Boolean).join(', '));

    const left = document.createElement('div');
    left.className = 'app-home-search-suggest-item-main';
    const flagEl = document.createElement('span');
    flagEl.setAttribute('aria-hidden', 'true');
    const iso2 = homeFlagIso2ForCountryId(e.row.countryId);
    if (iso2) flagEl.className = 'app-home-flag fi fi-' + iso2;
    else {
      flagEl.className = 'app-home-flag app-home-flag--placeholder';
      flagEl.dataset.countryId = String(e.row.countryId != null ? e.row.countryId : '');
    }
    const textWrap = document.createElement('div');
    textWrap.className = 'app-home-search-suggest-text';
    const comparePickOpen = !!window.ppxComparePickerSide;
    const fuelLabel = comparePickOpen ? homeEnrichedRowFuelLabel(e) : '';
    textWrap.appendChild(
      homeBuildRegionLabelEl(country, region, e.preset, {
        hideCheckmark: comparePickOpen,
        fuelLabel: fuelLabel || undefined,
        subsidized: e.isSubsidized || isSubsidizedCountry(e.row && e.row.countryId, e.preset),
        subsidizedCompact: true,
      }),
    );
    left.appendChild(flagEl);
    left.appendChild(textWrap);

    const right = document.createElement('div');
    right.className = 'app-home-search-suggest-value';
    const priceText = e.st && e.st.spot != null ? String(e.st.spot) : '—';
    right.appendChild(document.createTextNode(priceText));
    const f = e.freshness || homeFreshness(e.st);
    appendFreshnessTo(right, f);

    btn.appendChild(left);
    btn.appendChild(right);
    homeCompareMarkSuggestItemSelected(btn, e, compareSelected);
    listEl.appendChild(btn);
  });
  if (enriched.length > cap) {
    const note = document.createElement('div');
    note.className = 'app-home-search-suggest-empty';
    note.textContent = 'Showing first ' + String(cap) + ' matches — keep typing to narrow';
    listEl.appendChild(note);
  }
}

function wireHomeRegionSearchSheetUiOnce() {
  if (_homeRegionSearchSheetUiBound) return;
  const sheet = document.getElementById('app-home-region-search-sheet');
  const backdrop = document.getElementById('app-home-region-search-sheet-backdrop');
  const panel = sheet && sheet.querySelector('.app-home-region-search-sheet-panel');
  if (!sheet || !backdrop) return;
  _homeRegionSearchSheetUiBound = true;
  if (panel) {
    wirePullDownDismissSearchSheet(panel, { onClose: hideHomeSearchSuggestions });
  }
  backdrop.addEventListener('click', function () {
    hideHomeSearchSuggestions();
    const returnFocus =
      window.ppxRegionSearchReturnFocus ||
      document.getElementById('app-home-region-search-trigger');
    if (returnFocus) {
      try {
        returnFocus.focus();
      } catch (_) {}
    }
    window.ppxRegionSearchReturnFocus = null;
  });
  document.addEventListener(
    'keydown',
    function (ev) {
      if (ev.key !== 'Escape' || sheet.hidden) return;
      hideHomeSearchSuggestions();
      const returnFocus =
        window.ppxRegionSearchReturnFocus ||
        document.getElementById('app-home-region-search-trigger');
      if (returnFocus) {
        try {
          returnFocus.focus();
        } catch (_) {}
      }
      window.ppxRegionSearchReturnFocus = null;
      try {
        ev.preventDefault();
      } catch (_) {}
    },
    true,
  );
}

function hideHomeSearchSuggestions() {
  const sheet = document.getElementById('app-home-region-search-sheet');
  const panel = sheet && sheet.querySelector('.app-home-region-search-sheet-panel');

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
    const searchOpenBtn = document.getElementById('app-home-region-search-trigger');
    if (searchOpenBtn) searchOpenBtn.setAttribute('aria-expanded', 'false');
    const inp = document.getElementById('app-home-region-search');
    if (inp) {
      try {
        inp.blur();
      } catch (_) {}
    }
    _homeRegionSearchSheetOpen = false;
    _homeSearchSuggestionsOpen = false;
    // End compare multi-add / replace picker session when the sheet is dismissed.
    if (window.ppxComparePickerSide) {
      window.ppxComparePickerSide = null;
      window.ppxCompareOnRegionPick = null;
    }
    homeSheetsSyncBodyScroll();
  };

  if (sheet && !sheet.hidden && !sheet.classList.contains('is-closing')) {
    if (!homePrefersReducedMotion() && panel) {
      sheet.classList.add('is-closing');
      sheet.setAttribute('aria-hidden', 'true');
      homeSheetsSyncBodyScroll();

      let done = false;
      const cleanup = function () {
        if (done) return;
        done = true;
        panel.removeEventListener('transitionend', onEnd);
        finalize();
      };
      const onEnd = function (ev) {
        if (!ev || ev.target !== panel) return;
        if (ev.propertyName && ev.propertyName !== 'transform' && ev.propertyName !== 'opacity') return;
        cleanup();
      };
      panel.addEventListener('transitionend', onEnd);
      setTimeout(cleanup, 420);
      return;
    }
  }
  finalize();
}

function homeCloseSettingsSheetIfOpen() {
  try {
    if (typeof window.__appCloseSettingsSheet === 'function') window.__appCloseSettingsSheet();
  } catch (_) {}
}

/**
 * Close every dashboard pull-up sheet except an optional id (the sheet about to open).
 * Ensures at most one bottom sheet is visible; resets in-flight drag/close animations.
 * @param {string} [exceptId] element id to leave alone (must already be closed)
 */
function closeAllHomeBottomSheets(exceptId) {
  const ex = exceptId != null ? String(exceptId) : '';
  try {
    if (typeof window.__appCloseNavMenu === 'function') window.__appCloseNavMenu({ instant: true });
  } catch (_) {}
  if (ex !== 'app-home-region-search-sheet') hideHomeSearchSuggestions();
  if (ex !== 'app-home-fuel-sheet') homeCloseFuelSheetIfOpen();
  if (ex !== 'app-home-period-sheet') homeClosePeriodSheetIfOpen();
  if (ex !== 'app-home-country-sheet') homeCloseCountrySheetIfOpen();
  if (ex !== 'app-home-detail-sheet') homeCloseDetailSheetIfOpen();
  if (ex !== 'app-settings-sheet') homeCloseSettingsSheetIfOpen();
  homeSheetsSyncBodyScroll();
}

function showHomeSearchSuggestions() {
  wireHomeRegionSearchSheetUiOnce();
  closeAllHomeBottomSheets('app-home-region-search-sheet');
  const sheet = document.getElementById('app-home-region-search-sheet');
  if (!sheet || !_homeDataCache) return;
  const panel = sheet.querySelector('.app-home-region-search-sheet-panel');
  if (panel) {
    try {
      delete panel.dataset.ppxPullInsetSessionMaxH;
    } catch (_) {}
  }
  _homeRegionSearchSheetOpen = true;
  _homeSearchSuggestionsOpen = true;
  if (typeof window.__ppxSyncSafariViewport === 'function') {
    window.__ppxSyncSafariViewport();
  }
  sheet.hidden = false;
  sheet.classList.remove('is-closing');
  sheet.setAttribute('aria-hidden', 'false');
  if (panel) {
    ppxWireSearchPullSheetInsetLayout(panel, sheet);
    requestAnimationFrame(function () {
      ppxSyncSearchPullSheetSideInset(panel);
    });
  }
  const searchOpenBtn = document.getElementById('app-home-region-search-trigger');
  if (searchOpenBtn) searchOpenBtn.setAttribute('aria-expanded', 'true');
  homeSheetsSyncBodyScroll();
  syncHomeRegionSearchSheetBody();
}

function maybeToggleHomeSearchSuggestionsFromInput() {
  if (_homeRegionSearchSheetOpen) syncHomeRegionSearchSheetBody();
}

function getHomeNearYouCountryIds() {
  if (_homeGeoCountryId != null && Number.isFinite(+_homeGeoCountryId)) {
    return getHomeSuggestedCountryIds(_homeGeoCountryId);
  }
  if (Array.isArray(_homeGeoSuggestedIds) && _homeGeoSuggestedIds.length) {
    return _homeGeoSuggestedIds.slice();
  }
  return [];
}

/** Search-sheet Near You: compare picker shows geo country only; home keeps neighbors. */
function getHomeSearchNearYouCountryIds() {
  if (window.ppxComparePickerSide) {
    if (_homeGeoCountryId != null && Number.isFinite(+_homeGeoCountryId)) {
      return [+_homeGeoCountryId];
    }
    return [];
  }
  return getHomeNearYouCountryIds();
}

function homeNearYouSubMarketKey(e) {
  if (e.preset === 'my_budi95') return '__my_budi95__';
  if (e.preset === 'my_budiesel') return '__my_budiesel__';
  const tag = String(homeRowRegionTag(e.row) || '').trim();
  return tag || '__national__';
}

/**
 * When IP geo clearly places the user in Peninsular or East Malaysia, Near You
 * keeps only that sub-market. Null / unknown → both (legacy behavior).
 * @returns {'Semenanjung'|'SabahSarawak'|null}
 */
function homeGeoPreferredMyRegion() {
  if (_homeGeoCountryId != null && +_homeGeoCountryId !== 458) return null;
  const r = _homeGeoMyRegion || (typeof window !== 'undefined' && window.__ppxDashboardGeoMyRegion) || null;
  if (r === 'Semenanjung' || r === 'SabahSarawak') return r;
  return null;
}

/** Drop the non-matching Malaysia sub-market from Near You enriched rows. */
function homeFilterNearYouByMyRegion(rows) {
  const prefer = homeGeoPreferredMyRegion();
  if (!prefer || !rows || !rows.length) return rows || [];
  return rows.filter(function (e) {
    if (!e || !e.row || +e.row.countryId !== 458) return true;
    const tag = String(e.row.myRegion || '').trim();
    /* National / untagged MY rows still pass; only drop the opposite region. */
    if (!tag) return true;
    return tag === prefer;
  });
}

function homeCountSubMarketsForCountry(countryId, listRows) {
  const tags = new Set();
  const prefer = +countryId === 458 ? homeGeoPreferredMyRegion() : null;
  (listRows || []).forEach(function (r) {
    if (+r.countryId !== +countryId) return;
    const tag = String(homeRowRegionTag(r) || '').trim();
    if (prefer && tag && tag !== prefer) return;
    tags.add(tag);
  });
  return tags.size;
}

/**
 * Intra-country sub-markets when geo country splits regions/providers; else neighbors.
 * `limit` controls the result cap for the 3-row carousel slides
 * (HOME_NEAR_YOU_ROW_COUNT).
 */
function buildHomeNearYouRowsFromBase(getBaseRows, limit) {
  const cap = Number.isFinite(+limit) && +limit > 0 ? +limit : HOME_NEAR_YOU_ROW_COUNT;
  const countryIds = getHomeNearYouCountryIds();
  if (!countryIds.length || !_homeDataCache) return [];
  const base = homeFilterNearYouByMyRegion(getBaseRows(''));
  const userCid =
    _homeGeoCountryId != null && Number.isFinite(+_homeGeoCountryId)
      ? +_homeGeoCountryId
      : +countryIds[0];
  const listRows = _homeDataCache.list || [];
  const subMarketCount = homeCountSubMarketsForCountry(userCid, listRows);
  const preferMy = userCid === 458 ? homeGeoPreferredMyRegion() : null;

  if (subMarketCount > 1 || preferMy) {
    const byKey = new Map();
    base.forEach(function (e) {
      if (+e.row.countryId !== userCid) return;
      if (e.usdSort == null || !Number.isFinite(e.usdSort)) return;
      const key = homeNearYouSubMarketKey(e);
      const prev = byKey.get(key);
      if (!prev || e.usdSort < prev.usdSort) byKey.set(key, e);
    });
    const out = [...byKey.values()].sort(function (a, b) {
      return a.usdSort - b.usdSort || a.originalIndex - b.originalIndex;
    });

    /* Pad from neighbors when local sub-markets don't fill the cap (e.g.
       Malaysia diesel with one region ⇒ add Singapore). */
    if (out.length < cap) {
      const present = new Set(out.map(homeEnrichedRowKey));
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
        const k = homeEnrichedRowKey(hit);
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
  const present = new Set();
  countryIds.forEach(function (cid) {
    if (out.length >= cap) return;
    const hit = byCountry.get(+cid);
    if (!hit) return;
    const k = homeEnrichedRowKey(hit);
    if (present.has(k)) return;
    out.push(hit);
    present.add(k);
  });
  return out.slice(0, cap);
}

/**
 * Search-sheet Near You: every fuel grade for geo markets — domestic country first,
 * then neighbors on /home; on /compare picker, geo country only (no neighbors).
 * Within each country, cheapest fuel grade first.
 * Carousel Near You cards use {@link buildHomeNearYouRowsForPreset} (one grade per market).
 */
function buildHomeSearchNearYouRows(limit) {
  const cap =
    Number.isFinite(+limit) && +limit > 0 ? +limit : HOME_SEARCH_NEAR_YOU_MAX_ROWS;
  const countryIds = getHomeSearchNearYouCountryIds();
  if (!countryIds.length || !_homeDataCache) return [];
  const userCid =
    _homeGeoCountryId != null && Number.isFinite(+_homeGeoCountryId)
      ? +_homeGeoCountryId
      : +countryIds[0];
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  const orderedIds = [];
  if (Number.isFinite(userCid)) orderedIds.push(userCid);
  countryIds.forEach(function (cid) {
    const n = +cid;
    if (Number.isFinite(n) && n !== userCid) orderedIds.push(n);
  });
  const rows = [];
  const seen = new Set();
  orderedIds.forEach(function (cid) {
    const countryRows = [];
    homeFilterNearYouByMyRegion(buildHomeCountryAllFuelEnrichedRows(+cid)).forEach(function (e) {
      if (e.usdSort == null || !Number.isFinite(e.usdSort)) return;
      const k = homeEnrichedRowKey(e);
      if (seen.has(k)) return;
      seen.add(k);
      countryRows.push(e);
    });
    countryRows.sort(function (a, b) {
      return a.usdSort - b.usdSort || tie(a, b);
    });
    rows.push.apply(rows, countryRows);
  });
  return rows.slice(0, cap);
}

/** Resolve an enriched row by dashboard row key (search picks, compare bridge). */
function findHomeEnrichedRowByKey(rowKey) {
  if (!rowKey || !_homeDataCache) return null;
  const userCid =
    _homeGeoCountryId != null && Number.isFinite(+_homeGeoCountryId)
      ? +_homeGeoCountryId
      : null;
  if (userCid != null) {
    const hit = buildHomeCountryAllFuelEnrichedRows(userCid).find(
      (x) => homeEnrichedRowKey(x) === rowKey,
    );
    if (hit) return hit;
  }
  const geoIds = getHomeNearYouCountryIds();
  for (let i = 0; i < geoIds.length; i++) {
    const cid = +geoIds[i];
    if (userCid != null && cid === userCid) continue;
    const hit = buildHomeCountryAllFuelEnrichedRows(cid).find(
      (x) => homeEnrichedRowKey(x) === rowKey,
    );
    if (hit) return hit;
  }
  let hit = buildAppMapSearchSuggestionEnrichedRows('').find(
    (x) => homeEnrichedRowKey(x) === rowKey,
  );
  if (hit) return hit;
  hit = buildAppMapSearchSuggestionEnrichedRows('', 'diesel').find(
    (x) => homeEnrichedRowKey(x) === rowKey,
  );
  if (hit) return hit;
  hit = buildAppMapSearchSuggestionEnrichedRows('', 'premium_diesel').find(
    (x) => homeEnrichedRowKey(x) === rowKey,
  );
  return hit || null;
}

/**
 * Resolve an enriched row from a shared `?market=` link. Unlike
 * {@link findHomeEnrichedRowByKey} (which only searches the visiting user's
 * near-you/geo-scoped rows), this reads the countryId straight out of the key
 * so a card shared by anyone, for any of the 45 markets, resolves for anyone else.
 */
function homeFindEnrichedRowByFullKey(rowKey) {
  if (!rowKey || !_homeDataCache) return null;
  const cid = +String(rowKey).split('|')[0];
  if (!Number.isFinite(cid)) return null;
  return buildHomeCountryAllFuelEnrichedRows(cid).find((x) => homeEnrichedRowKey(x) === rowKey) || null;
}

/** Auto-open the shared market card from `?market=<rowKey>` on first load only (never on pull-to-refresh). */
let _homeMarketUrlOpenAttempted = false;
function homeOpenDetailSheetFromUrlIfPresent() {
  if (_homeMarketUrlOpenAttempted) return;
  _homeMarketUrlOpenAttempted = true;
  homeOpenDetailSheetForUrl();
}

/** Open (or leave open) whichever market `?market=` names. Safe to call repeatedly. */
function homeOpenDetailSheetForUrl(opts) {
  try {
    const params = new URLSearchParams(window.location.search || '');
    const rowKey = params.get('market');
    if (!rowKey) return false;
    const hit = homeFindEnrichedRowByFullKey(rowKey);
    if (!hit) return false;
    homeOpenDetailSheet({
      row: hit.row,
      st: hit.st,
      displayLabel: hit.displayLabel,
      priceKey: hit.priceKey,
      fromHistory: !!(opts && opts.fromHistory),
    });
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Back / Forward drive the sheet. The URL is the truth: a `?market=` means the
 * sheet is open on that market, its absence means closed. Without this, Back on
 * an open card walked the user off the site.
 */
function wireHomeDetailHistory() {
  if (_homeDetailHistoryBound) return;
  _homeDetailHistoryBound = true;
  window.addEventListener('popstate', function () {
    const params = new URLSearchParams(window.location.search || '');
    const rowKey = params.get('market');
    const sheet = document.getElementById('app-home-detail-sheet');
    const isOpen = !!(sheet && !sheet.hidden);
    /* The browser has already unwound whatever we pushed. */
    _homeDetailHistoryDepth = 0;
    if (!rowKey) {
      if (isOpen) {
        _homeDetailClosingFromPopstate = true;
        try {
          homeCloseDetailSheetIfOpen();
        } finally {
          _homeDetailClosingFromPopstate = false;
        }
      }
      return;
    }
    if (!isOpen || window.__ppxDashboardActiveRowKey !== rowKey) {
      homeOpenDetailSheetForUrl({ fromHistory: true });
    }
  });
}
let _homeDetailHistoryBound = false;

function buildHomeNearYouRowsForPreset(preset) {
  return buildHomeNearYouRowsFromBase(function (norm) {
    return buildAppMapSearchSuggestionEnrichedRows(norm, preset);
  });
}

/**
 * Near You card title. These are stamped by JS *after* i18n walks the DOM, so
 * they must translate here or they stay English in every locale.
 */
function homeHighlightNearYouTitle(preset) {
  const keys = {
    entry: 'card.entryNearYou',
    mid: 'card.regularNearYou',
    premium: 'card.premiumNearYou',
    diesel: 'card.dieselNearYou',
    premium_diesel: 'card.dieselPlusNearYou',
  };
  const key = keys[preset];
  if (key && typeof window.ppxT === 'function') {
    const s = window.ppxT(key);
    if (s && s !== key) return s;
  }
  const label = homeDetailFuelLabel(preset) || preset;
  return `${label} Near You`;
}

/* Park the strip on its first slide.
   scrollLeft = 0 is the LEFT edge, which in RTL is the *end* of the strip — it
   would open the carousel on the last card. Overshoot instead: the browser
   clamps to the inline-start in both RTL scroll models. */
function homeCarouselScrollToStart() {
  const carousel = document.getElementById('app-home-cards-carousel');
  if (!carousel) return;
  try {
    const rtl = getComputedStyle(carousel).direction === 'rtl';
    carousel.scrollLeft = rtl ? carousel.scrollWidth : 0;
  } catch (_) {
    try { carousel.scrollLeft = 0; } catch (__) {}
  }
}

function ensureHomeCarouselDefaultScroll() {
  if (_homeCarouselDefaultScrollDone) return;
  const carousel = document.getElementById('app-home-cards-carousel');
  const first = HOME_HIGHLIGHT_NEAR_YOU_SLIDES[0];
  const firstSlide = first ? document.getElementById(first.cardId) : null;
  if (!carousel || !firstSlide || firstSlide.hidden) return;
  homeCarouselScrollToStart();
  _homeCarouselDefaultScrollDone = true;
}
function buildHomeNearYouTableRows() {
  const userCid =
    _homeGeoCountryId != null && Number.isFinite(+_homeGeoCountryId)
      ? +_homeGeoCountryId
      : null;
  if (userCid == null) return [];
  const sortMode = getHomeSortMode();
  /* Always show every fuel tier for the detected country — the toolbar fuel
     filter only applies to the main table below. Malaysia West/East is
     geo-filtered when IP clearly lands in one region. */
  const rows = homeFilterNearYouByMyRegion(buildHomeCountryAllFuelEnrichedRows(userCid));
  return rows.slice().sort(function (a, b) {
    return compareHomeSortRows(a, b, sortMode);
  });
}

function homeNearYouPickRow(rowKey) {
  if (!rowKey) return;
  const hit = findHomeEnrichedRowByKey(rowKey);
  if (!hit) return;
  const country = String(hit.displayCountry != null ? hit.displayCountry : '');
  const region = String(hit.displayRegion != null ? hit.displayRegion : '');
  const labelText = String(hit.displayLabel || '').trim();
  const ariaLabel = country && region ? `${country}, ${region}` : labelText || '';
  try {
    homeMaybeHaptic();
    homeOpenDetailSheet({
      row: hit.row,
      st: hit.st,
      displayLabel: ariaLabel,
      priceKey: hit.priceKey,
    });
  } catch (_) {}
}

function homeReplaceNearYouList(listEl, nodes) {
  if (!listEl) return;
  const frag = document.createDocumentFragment();
  (nodes || []).forEach(function (node) {
    if (node) frag.appendChild(node);
  });
  listEl.replaceChildren(frag);
}

function homeFillNearYouCardSkeleton(listEl, count) {
  if (!listEl) return;
  const nodes = [];
  for (let i = 0; i < count; i++) {
    const sk = document.createElement('div');
    sk.className = 'app-home-near-you-skeleton';
    sk.setAttribute('aria-hidden', 'true');
    nodes.push(sk);
  }
  homeReplaceNearYouList(listEl, nodes);
}

function homeBuildNearYouCardRow(e) {
  if (!e) return null;
  const country = String(e.displayCountry != null ? e.displayCountry : '');
  const region = String(e.displayRegion != null ? e.displayRegion : '');
  const fuel = homeEnrichedRowFuelLabel(e);
  const rowKey = homeEnrichedRowKey(e);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'app-home-search-suggest-item';
  btn.setAttribute('data-home-row-key', rowKey);
  homeWirePressFeedback(btn);
  const ariaParts = [country, region, fuel].filter(Boolean);
  btn.setAttribute('aria-label', `Open details for ${ariaParts.join(', ')}`);

  const left = document.createElement('div');
  left.className = 'app-home-search-suggest-item-main';
  const flagEl = document.createElement('span');
  flagEl.setAttribute('aria-hidden', 'true');
  const iso2 = homeFlagIso2ForCountryId(e.row.countryId);
  if (iso2) flagEl.className = `app-home-flag fi fi-${iso2}`;
  else {
    flagEl.className = 'app-home-flag app-home-flag--placeholder';
    flagEl.dataset.countryId = String(e.row.countryId != null ? e.row.countryId : '');
  }
  const textWrap = document.createElement('div');
  textWrap.className = 'app-home-search-suggest-text';
  textWrap.appendChild(
    homeBuildRegionLabelEl(country, region, e.preset, {
      subsidized: e.isSubsidized || isSubsidizedCountry(e.row && e.row.countryId, e.preset),
      subsidizedCompact: true,
    }),
  );
  left.appendChild(flagEl);
  left.appendChild(textWrap);

  const right = document.createElement('div');
  right.className = 'app-home-search-suggest-value';
  const priceSpan = document.createElement('span');
  priceSpan.className = 'app-home-near-you-price';
  const priceText = e.st && e.st.spot != null ? String(e.st.spot) : '—';
  const priceVal = document.createElement('span');
  priceVal.className = 'ppx-price-val';
  priceVal.textContent = priceText;
  priceSpan.appendChild(priceVal);
  const pctWrap = document.createElement('span');
  pctWrap.className = 'app-home-near-you-pct';
  pctWrap.innerHTML = homePctCellHtml(homePctForPeriod(e.st, 'm'));
  right.appendChild(priceSpan);
  right.appendChild(pctWrap);

  btn.appendChild(left);
  btn.appendChild(right);
  return btn;
}

function homeWirePressFeedback(el) {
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

function homeMaybeHaptic() {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  } catch (_) {}
  try {
    if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(10);
  } catch (_) {}
}

function homeAppendNearYouCardRow(listEl, e) {
  const btn = homeBuildNearYouCardRow(e);
  if (listEl && btn) listEl.appendChild(btn);
}

function buildHomeCheapestCarouselRows() {
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return [...base]
    .filter((e) => e.usdSort != null && Number.isFinite(e.usdSort))
    .sort((a, b) => a.usdSort - b.usdSort || tie(a, b))
    .slice(0, HOME_NEAR_YOU_ROW_COUNT);
}

function buildHomeMostExpensiveCarouselRows() {
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return [...base]
    .filter((e) => e.usdSort != null && Number.isFinite(e.usdSort))
    .sort((a, b) => b.usdSort - a.usdSort || tie(a, b))
    .slice(0, HOME_NEAR_YOU_ROW_COUNT);
}

function buildHomeBiggestGainersCarouselRows() {
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return [...base]
    .filter((e) => e.st && e.st.m != null && Number.isFinite(e.st.m) && e.st.m > 0.0001)
    .sort((a, b) => b.st.m - a.st.m || tie(a, b))
    .slice(0, HOME_NEAR_YOU_ROW_COUNT);
}

function buildHomeBiggestDroppersCarouselRows() {
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return [...base]
    .filter((e) => e.st && e.st.m != null && Number.isFinite(e.st.m) && e.st.m < -0.0001)
    .sort((a, b) => a.st.m - b.st.m || tie(a, b))
    .slice(0, HOME_NEAR_YOU_ROW_COUNT);
}

function renderHomeFuelNearYouSlide(spec) {
  const card = document.getElementById(spec.cardId);
  const listEl = document.getElementById(spec.listId);
  if (!card || !listEl) return;

  const title = homeHighlightNearYouTitle(spec.preset);
  const titleEl = card.querySelector('.app-home-near-you-title');
  if (titleEl) titleEl.textContent = title;
  card.setAttribute('aria-label', title);

  const countryIds = getHomeNearYouCountryIds();
  if (!countryIds.length) {
    if (!_homeGeoResolved && _homeGeoFetchPromise) {
      card.hidden = false;
      card.classList.add('app-home-near-you-card--loading');
      homeFillNearYouCardSkeleton(listEl, HOME_NEAR_YOU_ROW_COUNT);
      ensureHomeCarouselDefaultScroll();
      return;
    }
    card.hidden = true;
    card.classList.remove('app-home-near-you-card--loading');
    homeReplaceNearYouList(listEl, []);
    return;
  }

  if (!_homeDataCache) {
    card.hidden = false;
    card.classList.add('app-home-near-you-card--loading');
    homeFillNearYouCardSkeleton(listEl, HOME_NEAR_YOU_ROW_COUNT);
    ensureHomeCarouselDefaultScroll();
    return;
  }

  const rows = buildHomeNearYouRowsForPreset(spec.preset);
  card.classList.remove('app-home-near-you-card--loading');
  if (!rows.length) {
    card.hidden = true;
    homeReplaceNearYouList(listEl, []);
    return;
  }

  card.hidden = false;
  listEl.removeAttribute('aria-busy');
  homeReplaceNearYouList(
    listEl,
    rows.map(function (e) {
      return homeBuildNearYouCardRow(e);
    }),
  );
  ensureHomeCarouselDefaultScroll();
}

/* ---------------------------------------------------------------------------
   Pinned markets (watchlist)
   Stored as dashboard row keys (`countryId|regionTag|priceKey`, see
   homeEnrichedRowKey) so a pin survives data refreshes and resolves back via
   findHomeEnrichedRowByKey.
--------------------------------------------------------------------------- */

const HOME_PINNED_KEY = 'ppx:pinned';
const HOME_PINNED_MAX = 12;

function homePinnedGet() {
  try {
    const raw = localStorage.getItem(HOME_PINNED_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (k) {
      return typeof k === 'string' && k.trim() !== '';
    });
  } catch (_) {
    return [];
  }
}

function homePinnedSet(keys) {
  try {
    const list = (keys || []).slice(0, HOME_PINNED_MAX);
    if (!list.length) localStorage.removeItem(HOME_PINNED_KEY);
    else localStorage.setItem(HOME_PINNED_KEY, JSON.stringify(list));
  } catch (_) {}
}

function homePinnedHas(rowKey) {
  if (!rowKey) return false;
  return homePinnedGet().indexOf(String(rowKey)) !== -1;
}

/** Toggle a pin. Newest pin goes first. Returns the new pinned state. */
function homePinnedToggle(rowKey) {
  const key = String(rowKey || '').trim();
  if (!key) return false;
  const cur = homePinnedGet();
  const at = cur.indexOf(key);
  let pinned;
  if (at !== -1) {
    cur.splice(at, 1);
    pinned = false;
  } else {
    cur.unshift(key);
    pinned = true;
  }
  homePinnedSet(cur);
  try {
    if (window.posthog && window.posthog.capture) {
      window.posthog.capture(pinned ? 'app_market_pinned' : 'app_market_unpinned', { market: key });
    }
  } catch (_) {}
  return pinned;
}

/** Pinned card: resolve stored keys to live rows, dropping any that no longer exist. */
function renderHomePinnedSlide() {
  const card = document.getElementById('app-home-card-pinned');
  const listEl = document.getElementById('app-home-card-pinned-list');
  if (!card || !listEl) return;

  const wasHidden = card.hidden;
  const keys = homePinnedGet();
  if (!keys.length || !_homeDataCache) {
    card.hidden = true;
    homeReplaceNearYouList(listEl, []);
    return;
  }

  const rows = [];
  const alive = [];
  keys.forEach(function (k) {
    const e = findHomeEnrichedRowByKey(k);
    if (!e) return; /* market/fuel no longer in the data — drop it silently */
    rows.push(e);
    alive.push(k);
  });
  /* Prune keys that no longer resolve so the store self-heals. */
  if (alive.length !== keys.length) homePinnedSet(alive);

  if (!rows.length) {
    card.hidden = true;
    homeReplaceNearYouList(listEl, []);
    return;
  }

  card.hidden = false;
  listEl.removeAttribute('aria-busy');
  homeReplaceNearYouList(
    listEl,
    rows.map(function (e) {
      return homeBuildNearYouCardRow(e);
    }),
  );
  ensureHomeCarouselDefaultScroll();
  /* Pinned is the first slide. Revealing it grows the strip at the inline start,
     and scroll-snap re-snaps to whatever was snapped before (Entry Near You) —
     leaving Pinned chopped off at the left edge. Send the strip back to the
     start once layout has settled. */
  if (wasHidden) requestAnimationFrame(homeCarouselScrollToStart);
}

/* ---------------------------------------------------------------------------
   Shareable price card
   Draws the open market as a PNG and hands it to the Web Share sheet. The URL
   carries ?market=<rowKey>, which homeOpenDetailSheetFromUrlIfPresent() already
   auto-opens — so a shared card lands the recipient on this exact market.
--------------------------------------------------------------------------- */

const HOME_SHARE_APP_ORIGIN = 'https://app.petrolprice.xyz';

/* The character art. A flat illustration with its own confetti baked in, so the
   card just places it — nothing about the mascot is drawn in code. */
const HOME_SHARE_MASCOT_SRC = '/assets/pphello.png';
let _homeShareMascotPromise = null;

/**
 * Load the mascot once and reuse it for every share.
 *
 * Probed on a throwaway canvas before it is handed back: a tainted image would
 * turn the card's toBlob() into a SecurityError and lose the whole share, and
 * checking here means the card canvas never touches one. A failed or slow load
 * clears the cache so the next share retries rather than being permanently
 * mascot-less.
 */
function homeShareMascotImage() {
  if (_homeShareMascotPromise) return _homeShareMascotPromise;
  _homeShareMascotPromise = new Promise(function (resolve) {
    let settled = false;
    const done = function (v) {
      if (settled) return;
      settled = true;
      if (!v) _homeShareMascotPromise = null;
      resolve(v);
    };
    const img = new Image();
    img.onload = function () {
      try {
        const probe = document.createElement('canvas');
        probe.width = probe.height = 1;
        const pc = probe.getContext('2d');
        pc.drawImage(img, 0, 0, 1, 1);
        pc.getImageData(0, 0, 1, 1);
      } catch (_) {
        return done(null);
      }
      done(img);
    };
    img.onerror = function () { done(null); };
    /* Generous: this is the card's main visual, and it is worth a beat of delay
       on a cold cache rather than shipping a card with a hole in it. */
    setTimeout(function () { done(null); }, 6000);
    try {
      img.src = HOME_SHARE_MASCOT_SRC;
    } catch (_) {
      done(null);
    }
  });
  return _homeShareMascotPromise;
}

/** Largest size in [min,start] at which every line fits maxW. A long market name
    shrinks the whole block rather than wrapping — three lines is the shape of the
    layout, and "Bosnia and Herzegovina" spilling onto a fourth would break it. */
function homeShareFitLines(c, lines, maxW, fontFor, start, min) {
  let px = start;
  while (px > min) {
    c.font = fontFor(px);
    let ok = true;
    for (let i = 0; i < lines.length && ok; i++) {
      let sum = 0;
      for (let j = 0; j < lines[i].length; j++) sum += c.measureText(lines[i][j].text).width;
      if (sum > maxW) ok = false;
    }
    if (ok) return px;
    px -= 2;
  }
  return min;
}

/* --- snapshot ------------------------------------------------------------- */

/** Where the price is, in words. "National" is a column value, not somewhere you
    can drive to — those markets say the country instead. */
function homeSharePlaceLabel(row, spec) {
  try {
    const parts = homeRowDisplayParts(row);
    const region = homeDetailTitleCaseSubtitleRegion(
      String((spec && spec.title) || parts.region || '').trim(),
    );
    const country = parts.country || (spec && spec.countryName) || '';
    return region && !/^national$/i.test(region) ? region : country;
  } catch (_) {
    return '';
  }
}

/** The line that travels with the card. The card already carries the fuel, the
    market and the price, so the caption doesn't repeat any of it — it says what
    the link is for and points at it. Web Share appends the URL after this text,
    which is what the finger is aimed at.

    The country, not the region: you track prices for Malaysia, not for East
    Malaysia. */
function homeShareCaption(snap) {
  if (!snap) return '';
  const country = snap.title || snap.place || '';
  return 'Track live petrol prices' + (country ? ' in ' + country : '') + ' with PetrolPrice! 👉';
}

/** Snapshot of the open detail sheet. The price is read back off the rendered
    header so the card and the sheet can never disagree about formatting; the
    place and fuel come from the row, because the rendered subtitle drops empty
    chunks and would put the currency where the fuel should be. */
function homeShareSnapshot() {
  const row = _homeDetailActiveRow;
  if (!row) return null;
  const rowKey = window.__ppxDashboardActiveRowKey || null;
  if (!rowKey) return null;
  /* The big price renders through <number-flow>, so its digits live in the
     custom element and textContent comes back empty — the plain string is
     mirrored onto data-ppx-price-text. Prefer that, fall back to text. */
  const txt = function (id) {
    const el = document.getElementById(id);
    if (!el) return '';
    const attr = el.getAttribute('data-ppx-price-text');
    const s = String((attr != null && attr !== '' ? attr : el.textContent) || '').trim();
    return s === '—' ? '' : s;
  };
  const key = homeDetailResolveSelectedKey(row);
  let placeSpec = null;
  let fuelSpec = null;
  try {
    placeSpec = homeDetailHighlightSpec(row, _homeDetailActiveSeriesAsc || []);
    fuelSpec = homeDetailResolveFuelSpec(row, placeSpec, key);
  } catch (_) {}
  return {
    rowKey: rowKey,
    key: key,
    title: txt('app-home-detail-chart-title'),
    price: txt('app-home-detail-chart-price'),
    place: homeSharePlaceLabel(row, placeSpec),
    fuel: homeDetailTitleCaseSubtitleFuel((fuelSpec && fuelSpec.label) || ''),
    unit: (function () {
      try {
        return ppxUnitSuffix(row.countryId);
      } catch (_) {
        return '';
      }
    })(),
    url: HOME_SHARE_APP_ORIGIN + '/?market=' + encodeURIComponent(rowKey),
  };
}

/* --- the card ------------------------------------------------------------- */

/** Draw the share card. Returns a PNG Blob (or null).
    1200×630: the standard link-preview ratio, matching the site's own OG cards.
    Web Share hands over one file and can't know which app it lands in, so this
    is the single shape that reads well across X, WhatsApp and iMessage. */
async function homeShareRenderCard(snap) {
  /* Fonts and artwork first: canvas paints whatever is loaded at draw time, so a
     cold cache would otherwise bake a fallback face into the PNG. */
  let mascot = null;
  try {
    const loaded = await Promise.all([
      document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve(),
      homeShareMascotImage(),
    ]);
    mascot = loaded[1];
  } catch (_) {}

  return new Promise(function (resolve) {
    try {
      const W = 1200;
      const H = 630;
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const c = cv.getContext('2d');
      if (!c) return resolve(null);

      const INK = '#202124';
      const GREY = '#9aa0a6';
      const brand = "'DM Sans',system-ui,-apple-system,sans-serif";
      const f = function (weight, px) { return weight + ' ' + px + 'px ' + brand; };

      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, W, H);

      /* Square artwork, vertically centred against the right edge. */
      const S = 540;
      const mx = W - 40 - S;
      if (mascot) c.drawImage(mascot, mx, (H - S) / 2, S, S);

      const L = 96;
      /* The illustration carries its own margin, but the confetti reaches close
         to its edge — leave a gutter so type never crowds it. */
      const maxW = mx - L - 20;
      const price = (snap.price || '') + (snap.unit || '');
      /* Ink carries the two things worth reading at a glance — which fuel, and
         what it costs. The connective words and the place sit back in grey. */
      const lines = [
        [{ text: snap.fuel || 'Fuel', color: INK }, { text: ' in', color: GREY }],
        [{ text: snap.place || snap.title || '', color: GREY }],
        [{ text: 'is now ' + price, color: INK }],
      ];
      const px = homeShareFitLines(c, lines, maxW, function (n) { return f(500, n); }, 68, 30);
      c.font = f(500, px);
      c.textBaseline = 'alphabetic';
      c.textAlign = 'left';

      const lh = px * 1.22;
      /* Optically centred: the wordmark hangs below the block, so the type sits
         a little above true centre. */
      let ty = H / 2 - (lh * lines.length) / 2 + px * 0.86 - 18;
      for (let i = 0; i < lines.length; i++) {
        let cx = L;
        for (let j = 0; j < lines[i].length; j++) {
          c.fillStyle = lines[i][j].color;
          c.fillText(lines[i][j].text, cx, ty);
          cx += c.measureText(lines[i][j].text).width;
        }
        ty += lh;
      }

      c.fillStyle = GREY;
      c.font = f(500, Math.max(20, px * 0.42));
      c.fillText('PetrolPrice.xyz', L, ty + px * 0.3);

      cv.toBlob(function (b) { resolve(b || null); }, 'image/png');
    } catch (_) {
      resolve(null);
    }
  });
}


/** Share the open market: image + deep link, degrading to link, clipboard, download. */
async function homeShareActiveMarket() {
  const snap = homeShareSnapshot();
  if (!snap) return;

  const text = homeShareCaption(snap);
  let blob = null;
  try { blob = await homeShareRenderCard(snap); } catch (_) {}

  const file = blob
    ? new File([blob], 'petrolprice.png', { type: 'image/png' })
    : null;

  try {
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      /* The link goes inside the text here, not alongside it: several targets
         drop `url` once a file is attached, and the caption ends by pointing at
         a link — a finger aimed at nothing reads as broken. Nothing is lost by
         inlining, since the attached card is already the preview. */
      await navigator.share({ files: [file], text: text + ' ' + snap.url });
      homeShareTrack(snap, 'files');
      return;
    }
    if (navigator.share) {
      /* No file: `url` stays its own field so the target can render a real link
         and fetch its own preview. */
      await navigator.share({ title: 'PetrolPrice', text: text, url: snap.url });
      homeShareTrack(snap, 'link');
      return;
    }
  } catch (err) {
    /* User dismissed the share sheet — not an error, and not worth a fallback. */
    if (err && err.name === 'AbortError') return;
  }

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(snap.url);
      homeShareTrack(snap, 'clipboard');
      return;
    }
  } catch (_) {}

  if (blob) {
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'petrolprice.png';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      homeShareTrack(snap, 'download');
    } catch (_) {}
  }
}

function homeShareTrack(snap, method) {
  try {
    if (window.posthog && window.posthog.capture) {
      window.posthog.capture('app_market_shared', {
        market: snap.rowKey,
        fuel: snap.key || null,
        method: method,
      });
    }
  } catch (_) {}
}

/* ---------------------------------------------------------------------------
   Swipe between markets in the open detail sheet
   Navigation order = the rows currently rendered in the table, so a swipe moves
   to the next market in the list you came from.
--------------------------------------------------------------------------- */

/** Row keys in the order they're currently shown in the markets table. */
function homeVisibleRowKeys() {
  try {
    return Array.prototype.map.call(
      document.querySelectorAll('tr.app-home-row[data-home-row-key]'),
      function (tr) { return tr.getAttribute('data-home-row-key'); },
    ).filter(Boolean);
  } catch (_) {
    return [];
  }
}

/** Open the market `step` places from the open one (+1 next, -1 previous). */
function homeDetailStepMarket(step) {
  const keys = homeVisibleRowKeys();
  const cur = window.__ppxDashboardActiveRowKey;
  if (!keys.length || !cur) return false;
  const at = keys.indexOf(cur);
  if (at === -1) return false;
  const next = keys[at + step];
  if (!next) return false; /* at either end — do nothing rather than wrap */
  const hit = homeFindEnrichedRowByFullKey(next);
  if (!hit) return false;
  homeOpenDetailSheet({ row: hit.row, st: hit.st, displayLabel: hit.displayLabel, priceKey: hit.priceKey });
  return true;
}

var _homeDetailSwipeBound = false;

function wireHomeDetailSwipe() {
  if (_homeDetailSwipeBound) return;
  const panel = document.querySelector('.app-home-detail-sheet-panel');
  if (!panel) return;
  _homeDetailSwipeBound = true;

  const MIN_X = 60;   /* px before it counts as a swipe */
  const MAX_Y = 45;   /* stay horizontal, or it's a scroll/dismiss */
  let x0 = 0;
  let y0 = 0;
  let tracking = false;

  panel.addEventListener(
    'pointerdown',
    function (ev) {
      if (!ev.isPrimary || (ev.button != null && ev.button !== 0)) return;
      /* The chart owns horizontal drags (price scrubbing) — never steal them.
         Same exclusion the sheet's pull-to-dismiss uses. */
      if (ev.target && ev.target.closest && ev.target.closest('.chart-wrap, #app-home-detail-chart')) return;
      tracking = true;
      x0 = ev.clientX;
      y0 = ev.clientY;
    },
    { passive: true },
  );

  panel.addEventListener(
    'pointerup',
    function (ev) {
      if (!tracking) return;
      tracking = false;
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (Math.abs(dx) < MIN_X || Math.abs(dy) > MAX_Y) return;
      /* Swipe left → next market down the list; right → previous. */
      homeDetailStepMarket(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );

  panel.addEventListener('pointercancel', function () { tracking = false; }, { passive: true });
}

/** Reflect pin state on the detail sheet's star. */
function homeSyncDetailPinButton() {
  const btn = document.getElementById('app-home-detail-pin');
  if (!btn) return;
  const rowKey = window.__ppxDashboardActiveRowKey;
  const on = !!rowKey && homePinnedHas(rowKey);
  btn.classList.toggle('is-pinned', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.setAttribute('aria-label', on ? 'Unpin this market' : 'Pin this market');
}

var _homeDetailActionsBound = false;

function wireHomeDetailActions() {
  if (_homeDetailActionsBound) return;
  const pin = document.getElementById('app-home-detail-pin');
  const share = document.getElementById('app-home-detail-share');
  if (!pin && !share) return;
  _homeDetailActionsBound = true;

  if (pin) {
    pin.addEventListener('click', function () {
      const rowKey = window.__ppxDashboardActiveRowKey;
      if (!rowKey) return;
      homePinnedToggle(rowKey);
      homeSyncDetailPinButton();
      try { renderHomePinnedSlide(); } catch (_) {}
    });
  }
  if (share) {
    share.addEventListener('click', function () {
      homeShareActiveMarket();
    });
  }
}

/* Each slide synchronously walks the full enriched-rows list and stamps DOM.
   With memoization in place the per-slide cost dropped, but on Moto G the
   five slides + visibility sync still combine into one ~30–60 ms task. Yield
   between them so each slide is its own short task and we don't spike TBT
   when the carousel renders inside the load-tracking window. */
async function renderHomeNearYouCard() {
  try { renderHomePinnedSlide(); } catch (_) {}
  await ppxYieldToMain();
  for (let i = 0; i < HOME_HIGHLIGHT_NEAR_YOU_SLIDES.length; i++) {
    try {
      renderHomeFuelNearYouSlide(HOME_HIGHLIGHT_NEAR_YOU_SLIDES[i]);
    } catch (_) {}
    await ppxYieldToMain();
  }
  try { renderHomeNearYouTable(); } catch (_) {}
  await ppxYieldToMain();
  try { syncHomeCardsCarouselVisibility(); } catch (_) {}
}

function syncHomeCardsCarouselVisibility() {
  const carousel = document.getElementById('app-home-cards-carousel');
  if (!carousel) return;
  const slides = carousel.querySelectorAll('.app-home-cards-carousel-slide');
  let anyVisible = false;
  slides.forEach(function (slide) {
    if (!slide.hidden) anyVisible = true;
  });
  /* Keep carousel in layout (reserved min-height) — never `hidden`, which collapses and causes CLS. */
  carousel.hidden = false;
  carousel.classList.toggle('app-home-cards-carousel--empty', !anyVisible);
  ensureHomeCarouselDefaultScroll();
}

var _homeCarouselRenderQueued = false;

/** Defer highlight carousel updates until after the prices table has painted (LCP priority).
    Idle timeout 4000 ms keeps carousel work out of the TBT window on mobile. */
function scheduleHomeCarouselRender() {
  if (_homeCarouselRenderQueued) return;
  _homeCarouselRenderQueued = true;
  const run = function () {
    _homeCarouselRenderQueued = false;
    try {
      renderHomeNearYouCard();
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

/**
 * Home-style fuel table row (#, market, price, 1M %). Near-you table and
 * /compare fuel list share this builder.
 */
function homeBuildFuelTableRow(e, displayIdx, opts) {
  opts = opts || {};
  if (!e) return null;
  const interactive = opts.interactive !== false;
  const country = String(e.displayCountry != null ? e.displayCountry : '');
  const region = String(e.displayRegion != null ? e.displayRegion : '');
  const fuel = homeEnrichedRowFuelLabel(e);
  const rowKey = homeEnrichedRowKey(e);

  const tr = document.createElement('tr');
  const extraClass = opts.rowClass ? String(opts.rowClass).trim() : '';
  tr.className = extraClass ? `app-home-row ${extraClass}` : 'app-home-row';
  if (interactive) {
    const ariaParts = [country, region, fuel].filter(Boolean);
    const ariaLabel = ariaParts.join(', ');
    tr.setAttribute('role', 'button');
    tr.tabIndex = 0;
    tr.setAttribute('data-home-row-key', rowKey);
    if (ariaLabel) tr.setAttribute('aria-label', `Open details for ${ariaLabel}`);
  }

  const tdRank = document.createElement('td');
  tdRank.className = 'app-home-td app-home-td--rank';
  tdRank.textContent = String((displayIdx | 0) + 1);

  const tdName = document.createElement('td');
  tdName.className = 'app-home-td app-home-td--name';
  const wrap = document.createElement('div');
  wrap.className = 'app-home-region-cell';
  const flagEl = document.createElement('span');
  flagEl.setAttribute('aria-hidden', 'true');
  const iso2 = homeFlagIso2ForCountryId(e.row.countryId);
  if (iso2) flagEl.className = `app-home-flag fi fi-${iso2}`;
  else {
    flagEl.className = 'app-home-flag app-home-flag--placeholder';
    flagEl.dataset.countryId = String(e.row.countryId != null ? e.row.countryId : '');
  }
  wrap.appendChild(flagEl);
  const textWrap = document.createElement('div');
  textWrap.className = 'app-home-search-suggest-text app-home-near-table-text';
  /* This table lists every fuel tier for one country, so the rows differ ONLY by
     grade — "Malaysia · West Malaysia" twelve times over. Name the grade; a
     coloured badge alone told a new visitor nothing. */
  textWrap.appendChild(
    homeBuildRegionLabelEl(country, region, e.preset, {
      fuelLabel: homeEnrichedRowFuelLabel(e) || undefined,
      subsidized: e.isSubsidized || isSubsidizedCountry(e.row && e.row.countryId, e.preset),
      subsidizedCompact: true,
    }),
  );
  wrap.appendChild(textWrap);
  tdName.appendChild(wrap);

  const tdPrice = document.createElement('td');
  tdPrice.className = 'app-home-td app-home-td--price';
  const priceText = e.st && e.st.spot != null ? String(e.st.spot) : '—';
  const priceVal = document.createElement('span');
  priceVal.className = 'ppx-price-val';
  priceVal.textContent = priceText;
  tdPrice.appendChild(priceVal);
  const f = e.freshness || (e.st ? homeFreshness(e.st) : null);
  appendFreshnessTo(tdPrice, f);

  const tdChg = document.createElement('td');
  tdChg.className = 'app-home-td app-home-td--chg';
  tdChg.innerHTML = homePctCellHtml(homePctForPeriod(e.st, getHomePeriodKey()));

  tr.appendChild(tdRank);
  tr.appendChild(tdName);
  tr.appendChild(tdPrice);
  tr.appendChild(tdChg);
  return tr;
}

/* Quick helper used by compare rows too if needed */
function homeFreshnessForRow(e) {
  return e && (e.freshness || (e.st ? homeFreshness(e.st) : null));
}

/**
 * Wider compact "Near You" table between the highlight carousel and the
 * search markets bar. Tap a row → opens the existing detail sheet (same
 * `homeNearYouPickRow` path as the carousel cards).
 */
function homeBuildNearYouTableRow(e, displayIdx) {
  return homeBuildFuelTableRow(e, displayIdx, {
    interactive: true,
    rowClass: 'app-home-near-table-row',
  });
}

function homeBuildCompareFuelTableRow(e, displayIdx) {
  return homeBuildFuelTableRow(e, displayIdx, {
    interactive: false,
    rowClass: 'ppx-compare-fuel-row',
  });
}

/** transitions.dev text-states-swap: exit up + blurred, swap text, enter from below.
    Rapid calls coalesce — the exit runs once and the latest target text lands. */
function homeSwapTextEl(el, next) {
  if (!el) return;
  var txt = String(next == null ? '' : next);
  var cur = el._ppxSwapTarget != null ? el._ppxSwapTarget : el.textContent;
  if (String(cur) === txt) return;
  el._ppxSwapTarget = txt;
  el.classList.add('t-text-swap');
  var skip =
    homeDetailPrefersReducedMotion() ||
    !String(el.textContent || '').trim() ||
    !txt.trim();
  if (skip) {
    el.textContent = txt;
    return;
  }
  if (el._ppxSwapTimer) return;
  el.classList.add('is-exit');
  el._ppxSwapTimer = setTimeout(function () {
    el._ppxSwapTimer = null;
    el.textContent = el._ppxSwapTarget;
    el.classList.remove('is-exit');
    el.classList.add('is-enter-start');
    void el.offsetHeight;
    el.classList.remove('is-enter-start');
  }, 150); /* keep in sync with --text-swap-dur */
}

/** transitions.dev shimmer-text: loading copy with a sweeping highlight band. */
function homeSetShimmerText(el, text) {
  if (!el) return;
  var txt = String(text == null ? '' : text);
  el.textContent = txt;
  el.setAttribute('data-text', txt);
  el.classList.add('t-shimmer');
}

function homeClearShimmerText(el) {
  if (!el) return;
  el.classList.remove('t-shimmer');
  el.removeAttribute('data-text');
}

/** transitions.dev error-state-shake: replay the percussive shake on an element. */
function homePlayShakeOnce(el) {
  if (!el || homeDetailPrefersReducedMotion()) return;
  el.classList.remove('t-shake');
  void el.offsetWidth;
  el.classList.add('t-shake');
  setTimeout(function () {
    try {
      el.classList.remove('t-shake');
    } catch (_) {}
  }, 320);
}

/** Nigel's 5×5 dot matrix (footer one-liner): "Origin Wave" — each dot's
    pulse delay is its Chebyshev distance from the center cell (2,2), so a
    ring visibly expands outward from the middle and fades, like a ripple —
    the deterministic pattern-driven look of zzzzshawn/matrix / matrix-swift,
    reimplemented in plain DOM (those are React/SwiftUI components, not
    portable to a static site). */
function homeWireNigelMatrix() {
  const grid = document.querySelector('.app-home-nigel-matrix');
  if (!grid || grid.childElementCount) return;
  const frag = document.createDocumentFragment();
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const dot = document.createElement('i');
      const dist = Math.max(Math.abs(r - 2), Math.abs(c - 2));
      dot.style.setProperty('--nigel-d', String(dist));
      frag.appendChild(dot);
    }
  }
  grid.appendChild(frag);
}

/** transitions.dev skeleton-reveal: fade+blur a tbody in when skeleton rows swap to content. */
function homePlayTbodyReveal(tbody) {
  if (!tbody) return;
  tbody.classList.remove('app-home-tbody--reveal');
  void tbody.offsetWidth;
  tbody.classList.add('app-home-tbody--reveal');
  setTimeout(function () {
    try {
      tbody.classList.remove('app-home-tbody--reveal');
    } catch (_) {}
  }, 600);
}

function homeFillMainTableSkeleton(tbody, count) {
  if (!tbody) return;
  const n = typeof count === 'number' && count > 0 ? count : homeLcpFirstRows();
  homeFillNearYouTableSkeleton(tbody, n);
  tbody.setAttribute('aria-busy', 'true');
}

function homeFillNearYouTableSkeleton(tbody, count) {
  if (!tbody) return;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const tr = document.createElement('tr');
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

function renderHomeNearYouTable() {
  const section = document.getElementById('app-home-near-table-section');
  const tbody = document.getElementById('app-home-near-table-body');
  const titleEl = section && section.querySelector('.app-home-near-table-title');
  const tableEl = section && section.querySelector('.app-home-near-table');
  if (!section || !tbody) return;

  const userCid =
    _homeGeoCountryId != null && Number.isFinite(+_homeGeoCountryId)
      ? +_homeGeoCountryId
      : null;
  if (!userCid) {
    if (!_homeGeoResolved && _homeGeoFetchPromise) {
      section.hidden = false;
      section.setAttribute('aria-hidden', 'false');
      if (titleEl) homeSetShimmerText(titleEl, 'Finding your nearest petrol options…');
      homeFillNearYouTableSkeleton(tbody, HOME_NEAR_YOU_TABLE_ROW_COUNT);
      return;
    }
    section.hidden = true;
    section.setAttribute('aria-hidden', 'true');
    return;
  }

  let titleName = homeCountryName(userCid);
  if (userCid === 458) {
    const prefer = homeGeoPreferredMyRegion();
    if (prefer === 'SabahSarawak') titleName = 'East Malaysia';
    else if (prefer === 'Semenanjung') titleName = 'West Malaysia';
  }
  if (titleEl) {
    homeClearShimmerText(titleEl);
    titleEl.textContent = titleName;
  }
  section.setAttribute('aria-label', titleName);
  if (tableEl) tableEl.setAttribute('aria-label', titleName);

  if (!_homeDataCache) {
    section.hidden = false;
    section.setAttribute('aria-hidden', 'false');
    homeFillNearYouTableSkeleton(tbody, HOME_NEAR_YOU_TABLE_ROW_COUNT);
    return;
  }

  const rows = buildHomeNearYouTableRows();
  if (!rows.length) {
    section.hidden = true;
    section.setAttribute('aria-hidden', 'true');
    return;
  }

  section.hidden = false;
  section.setAttribute('aria-hidden', 'false');
  const frag = document.createDocumentFragment();
  rows.forEach(function (e, i) {
    const tr = homeBuildNearYouTableRow(e, i);
    if (tr) frag.appendChild(tr);
  });
  const hadSkeleton = !!tbody.querySelector('.app-home-row--skeleton');
  tbody.replaceChildren(frag);
  if (hadSkeleton) homePlayTbodyReveal(tbody);
}

function homeCarouselDragTargetBlocked(target) {
  return !!(
    target &&
    target.closest &&
    target.closest(
      'a[href], button, input, select, textarea, label, .app-home-search-suggest-item, .app-home-compare-card-cta'
    )
  );
}

function wireHomeCardsCarouselDragScroll(carousel) {
  if (!carousel || carousel.dataset.ppDragScroll === '1') return;
  carousel.dataset.ppDragScroll = '1';

  let dragging = false;
  let moved = false;
  let startX = 0;
  let scrollStart = 0;
  let activePointer = null;

  carousel.addEventListener('pointerdown', function (ev) {
    if (ev.button !== 0) return;
    if (homeCarouselDragTargetBlocked(ev.target)) return;
    dragging = true;
    moved = false;
    activePointer = ev.pointerId;
    startX = ev.clientX;
    scrollStart = carousel.scrollLeft;
    carousel.classList.add('app-home-cards-carousel--dragging');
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
    carousel.classList.remove('app-home-cards-carousel--dragging');
    try { carousel.releasePointerCapture(ev.pointerId); } catch (_) {}
    if (moved) carousel.dataset.ppDragMoved = '1';
  }

  carousel.addEventListener('pointerup', finishDrag);
  carousel.addEventListener('pointercancel', finishDrag);

  carousel.addEventListener('click', function (ev) {
    if (carousel.dataset.ppDragMoved !== '1') return;
    carousel.removeAttribute('data-pp-drag-moved');
    /* Allow link navigation even if the swipe nudged slightly while tapping. */
    if (homeCarouselDragTargetBlocked(ev.target)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }, true);
}

function wireAppHomeNearYouCard() {
  if (_homeNearYouBound) return;
  const carousel = document.getElementById('app-home-cards-carousel');
  if (!carousel) return;
  _homeNearYouBound = true;

  try {
    carousel.scrollLeft = 0;
  } catch (_) {}

  wireHomeCardsCarouselDragScroll(carousel);

  carousel.addEventListener('click', function (ev) {
    const btn = ev.target && ev.target.closest && ev.target.closest('.app-home-search-suggest-item');
    if (!btn) return;
    const key = btn.getAttribute('data-home-row-key');
    if (key) homeNearYouPickRow(key);
  });

  /* Tap a Near You table row → open detail sheet (same path as carousel). */
  const nearTable = document.getElementById('app-home-near-table-section');
  if (nearTable) {
    nearTable.addEventListener('click', function (ev) {
      const tr = ev.target && ev.target.closest && ev.target.closest('.app-home-near-table-row');
      if (!tr) return;
      const key = tr.getAttribute('data-home-row-key');
      if (key) homeNearYouPickRow(key);
    });
    nearTable.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const tr = ev.target && ev.target.closest && ev.target.closest('.app-home-near-table-row');
      if (!tr) return;
      ev.preventDefault();
      const key = tr.getAttribute('data-home-row-key');
      if (key) homeNearYouPickRow(key);
    });
  }
}

function renderHomeSearchSuggestions() {
  const panel = document.getElementById('app-home-search-suggestions');
  if (!panel || !_homeDataCache) return;
  const base = buildAppMapSearchSuggestionEnrichedRows('');
  const n = HOME_SEARCH_SUGGESTIONS_PER_SECTION;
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

  function fillSection(sectionEl, rows, valueKind, opts) {
    if (!sectionEl) return;
    const listEl = sectionEl.querySelector('.app-home-search-suggest-list');
    if (!listEl) return;
    const showFuelSubline =
      !!(opts && opts.showFuelSubline) || !!window.ppxComparePickerSide;
    const compareSelected = homeCompareSelectedMarketPairSet();
    listEl.innerHTML = '';
    if (!rows.length) {
      const empty = document.createElement('div');
      empty.className = 'app-home-search-suggest-empty';
      empty.textContent = 'No comparable price data';
      listEl.appendChild(empty);
      return;
    }
    rows.forEach(function (e) {
      const country = String(e.displayCountry != null ? e.displayCountry : '');
      const region = String(e.displayRegion != null ? e.displayRegion : '');
      const sub = homeEnrichedRowFuelLabel(e);
      const rowKey = homeEnrichedRowKey(e);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'app-home-search-suggest-item';
      btn.setAttribute('data-home-row-key', rowKey);
      btn.setAttribute('aria-label', `Open details for ${[country, region, sub].filter(Boolean).join(', ')}`);

      const left = document.createElement('div');
      left.className = 'app-home-search-suggest-item-main';
      const flagEl = document.createElement('span');
      flagEl.setAttribute('aria-hidden', 'true');
      const iso2 = homeFlagIso2ForCountryId(e.row.countryId);
      if (iso2) flagEl.className = `app-home-flag fi fi-${iso2}`;
      else {
        flagEl.className = 'app-home-flag app-home-flag--placeholder';
        flagEl.dataset.countryId = String(e.row.countryId != null ? e.row.countryId : '');
      }
      const textWrap = document.createElement('div');
      textWrap.className = 'app-home-search-suggest-text';
      const fuelLabel = showFuelSubline ? homeEnrichedRowFuelLabel(e) : '';
      textWrap.appendChild(
        homeBuildRegionLabelEl(country, region, e.preset, {
          hideCheckmark: showFuelSubline,
          fuelLabel: fuelLabel || undefined,
          subsidized: e.isSubsidized || isSubsidizedCountry(e.row && e.row.countryId, e.preset),
          subsidizedCompact: true,
        }),
      );
      left.appendChild(flagEl);
      left.appendChild(textWrap);

      const right = document.createElement('div');
      right.className = 'app-home-search-suggest-value';
      if (valueKind === 'pct') {
        right.innerHTML = homePctCellHtml(homePctForPeriod(e.st, 'm'));
      } else {
        const priceText = e.st && e.st.spot != null ? String(e.st.spot) : '—';
        const priceVal = document.createElement('span');
        priceVal.className = 'ppx-price-val';
        priceVal.textContent = priceText;
        right.appendChild(priceVal);
        const f = e.freshness || homeFreshness(e.st);
        appendFreshnessTo(right, f);
      }

      btn.appendChild(left);
      btn.appendChild(right);
      homeCompareMarkSuggestItemSelected(btn, e, compareSelected);
      listEl.appendChild(btn);
    });
  }

  const nearYouSection = panel.querySelector('[data-suggest-section="near_you"]');
  const hasGeoNearYou = getHomeSearchNearYouCountryIds().length > 0;
  const nearYou = hasGeoNearYou ? buildHomeSearchNearYouRows() : [];
  if (nearYouSection) nearYouSection.hidden = !hasGeoNearYou;
  fillSection(nearYouSection, nearYou, 'spot', { showFuelSubline: true });
  fillSection(panel.querySelector('[data-suggest-section="cheapest"]'), cheapest, 'spot');
  fillSection(panel.querySelector('[data-suggest-section="priciest"]'), priciest, 'spot');
  fillSection(panel.querySelector('[data-suggest-section="month_up"]'), topMonthUp, 'pct');
  fillSection(panel.querySelector('[data-suggest-section="month_down"]'), topMonthDown, 'pct');
}

function homeScrollToRowKey(rowKey) {
  if (!rowKey) return;
  const tbody = document.getElementById('app-home-tbody');
  if (!tbody) return;
  let tr = null;
  tbody.querySelectorAll('tr[data-home-row-key]').forEach(function (r) {
    if (!tr && r.getAttribute('data-home-row-key') === rowKey) tr = r;
  });
  if (!tr) return;
  try {
    tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (_) {
    try {
      tr.scrollIntoView(true);
    } catch (_) {}
  }
  tr.classList.add('app-home-row--flash');
  setTimeout(function () {
    try {
      tr.classList.remove('app-home-row--flash');
    } catch (_) {}
  }, 1600);
}

/* transitions.dev input-clear-dissolve: custom × on the market search — the
   typed text flies down + blurs while a soft per-word streak ignites and the
   placeholder falls in from above. Per-frame JS per the reference snippet. */
function homeWireSearchClearDissolve(input) {
  const wrap = input && input.closest ? input.closest('.search') : null;
  if (!wrap || wrap.dataset.ppxClearWired === '1') return;
  wrap.dataset.ppxClearWired = '1';
  wrap.classList.add('t-clear');

  const mirror = document.createElement('div');
  mirror.className = 't-clear-mirror';
  mirror.setAttribute('aria-hidden', 'true');
  const phold = document.createElement('div');
  phold.className = 't-clear-placeholder';
  phold.setAttribute('aria-hidden', 'true');
  phold.textContent = input.getAttribute('placeholder') || '';
  const glow = document.createElement('div');
  glow.className = 't-clear-glow';
  glow.setAttribute('aria-hidden', 'true');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 't-clear-btn';
  btn.setAttribute('aria-label', 'Clear search');
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  wrap.appendChild(mirror);
  wrap.appendChild(phold);
  wrap.appendChild(glow);
  wrap.appendChild(btn);

  const measure = document.createElement('canvas').getContext('2d');
  let clearing = false;

  const cssNum = function (name, fb) {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
    return Number.isFinite(v) ? v : fb;
  };

  // Minimal cubic-bezier sampler so the JS easing matches the CSS tokens.
  const bezierFn = function (str) {
    const m = String(str).match(/cubic-bezier\(([-\d.]+),\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)\)/);
    if (!m) return function (t) { return t; };
    const x1 = parseFloat(m[1]);
    const y1 = parseFloat(m[2]);
    const x2 = parseFloat(m[3]);
    const y2 = parseFloat(m[4]);
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;
    return function (t) {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      let s = t;
      for (let i = 0; i < 8; i++) {
        const dx = ((ax * s + bx) * s + cx) * s - t;
        const d = (3 * ax * s + 2 * bx) * s + cx;
        if (Math.abs(dx) < 1e-6 || d === 0) break;
        s -= dx / d;
      }
      return ((ay * s + by) * s + cy) * s;
    };
  };

  const sync = function () {
    const has = String(input.value || '').length > 0;
    wrap.classList.toggle('has-value', has);
    // The mirror stays empty while typing — clearWithAnimation snapshots the
    // text itself. Keeping it inert here means the input's own glyphs are
    // always the (only) visible text outside the clear animation.
  };

  const buildGlow = function (text) {
    const ics = getComputedStyle(input);
    measure.font = ics.font && ics.font.trim() ? ics.font : ics.fontSize + ' ' + ics.fontFamily;
    const dark = (typeof window.ppxResolvedTheme === 'function')
      ? window.ppxResolvedTheme() === 'dark'
      : !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const rgb = dark ? '255,255,255' : '0,0,0';
    const w = wrap.clientWidth || 280;
    const padLeft = input.offsetLeft || 0;
    const spread = cssNum('--glow-spread', 1.5);
    const layers = [];
    let x = 0;
    String(text || '').split(/(\s+)/).forEach(function (seg) {
      const segW = measure.measureText(seg.replace(/ /g, ' ')).width;
      if (seg.trim()) {
        const cx = padLeft + x + segW / 2;
        const hw = Math.max(segW * 0.45, 8) * spread;
        [[0, 0.8, 7, 0.22], [hw * 0.45, 0.55, 8, 0.18], [-hw * 0.4, 0.65, 6, 0.16], [hw * 0.15, 0.9, 5, 0.14]].forEach(function (g) {
          const lx = (((cx + g[0]) / w) * 100).toFixed(2);
          layers.push(
            'radial-gradient(ellipse ' + Math.max(hw * g[1], 2).toFixed(1) + 'px ' + g[2] +
            'px at ' + lx + '% 100%, rgba(' + rgb + ',' + g[3] + '), transparent)'
          );
        });
      }
      x += segW;
    });
    return layers.join(', ');
  };

  const clearWithAnimation = function () {
    if (clearing || !input.value) return;
    if (homeDetailPrefersReducedMotion()) {
      input.value = '';
      sync();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    clearing = true;
    const keepFocus = document.activeElement === input;
    mirror.textContent = String(input.value).replace(/ /g, ' ');
    const left = input.offsetLeft;
    mirror.style.left = left + 'px';
    phold.style.left = left + 'px';

    const total = cssNum('--clear-dur', 1000);
    const outDur = cssNum('--clear-out-dur', 400);
    const inDur = cssNum('--clear-in-dur', 400);
    const outFly = cssNum('--clear-out-fly', 12);
    const inFly = cssNum('--clear-in-fly', 12);
    const blur = cssNum('--clear-blur', 2);
    const delay = cssNum('--glow-delay', 50);
    const peakAt = cssNum('--glow-peak-at', 0.15);
    const gOp = cssNum('--glow-opacity', 0.42);
    const rootCs = getComputedStyle(document.documentElement);
    const easeOut = bezierFn(rootCs.getPropertyValue('--clear-out-ease'));
    const easeIn = bezierFn(rootCs.getPropertyValue('--clear-in-ease'));

    input.value = '';
    sync();
    wrap.classList.add('is-clearing');
    glow.style.background = buildGlow(mirror.textContent);
    glow.style.opacity = '0';
    phold.style.transform = 'translateY(-' + inFly + 'px)';
    phold.style.opacity = '0.9';
    phold.style.filter = 'blur(' + blur + 'px)';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    // Completion must not depend on the rAF loop reaching its end: rAF stops
    // in hidden/backgrounded tabs, which would strand is-clearing (mirror
    // stuck visible over the field). A timeout fallback force-finishes.
    let finished = false;
    const finish = function () {
      if (finished) return;
      finished = true;
      wrap.classList.remove('is-clearing');
      mirror.style.cssText = '';
      phold.style.cssText = '';
      mirror.textContent = '';
      glow.style.opacity = '0';
      glow.style.background = '';
      clearing = false;
      if (keepFocus) {
        requestAnimationFrame(function () {
          try {
            input.focus({ preventScroll: true });
          } catch (_) {
            input.focus();
          }
        });
      }
    };
    setTimeout(finish, total + 250);

    const t0 = performance.now();
    (function tick(now) {
      if (finished) return;
      const el = now - t0;
      const eo = easeOut(Math.min(1, el / outDur));
      mirror.style.transform = 'translateY(' + (eo * outFly).toFixed(1) + 'px)';
      mirror.style.opacity = (1 - eo).toFixed(3);
      mirror.style.filter = 'blur(' + (eo * blur).toFixed(1) + 'px)';

      const ei = easeIn(Math.min(1, el / inDur));
      phold.style.transform = 'translateY(' + (-inFly + ei * inFly).toFixed(1) + 'px)';
      phold.style.opacity = (0.9 + ei * 0.1).toFixed(3);
      phold.style.filter = 'blur(' + (blur - ei * blur).toFixed(1) + 'px)';

      let g = 0;
      if (el > delay) {
        const gp = Math.min(1, (el - delay) / Math.max(1, total - delay));
        g = gp < peakAt ? gp / peakAt : 1 - (gp - peakAt) / (1 - peakAt);
      }
      glow.style.opacity = (g * gOp).toFixed(3);

      if (el < total) {
        requestAnimationFrame(tick);
      } else {
        finish();
      }
    })(performance.now());
  };

  const keepFocusOnPress = function (e) {
    if (document.activeElement === input) e.preventDefault();
  };
  btn.addEventListener('pointerdown', keepFocusOnPress);
  btn.addEventListener('mousedown', keepFocusOnPress);
  btn.addEventListener('click', clearWithAnimation);
  input.addEventListener('input', sync);
  sync();
}

function wireAppHomeRegionSearch() {
  const input = document.getElementById('app-home-region-search');
  if (!input || _homeRegionSearchBound) return;
  _homeRegionSearchBound = true;
  wireHomeRegionSearchSheetUiOnce();
  homeWireSearchClearDissolve(input);
  const field = input.closest('.search-field');

  function scheduleRender() {
    if (_homeRegionSearchDebounce) clearTimeout(_homeRegionSearchDebounce);
    _homeRegionSearchDebounce = setTimeout(function () {
      _homeRegionSearchDebounce = null;
      if (_homeDataCache) renderAppHomeTbody();
    }, 200);
  }

  function onSuggestPick(btn) {
    const key = btn.getAttribute('data-home-row-key');
    if (!key) return;
    if (typeof window.ppxCompareOnRegionPick === 'function' && window.ppxComparePickerSide) {
      homeMaybeHaptic();
      window.ppxCompareOnRegionPick(key);
      return;
    }
    hideHomeSearchSuggestions();
    homeMaybeHaptic();
    homeNearYouPickRow(key);
    try {
      if (input) input.blur();
    } catch (_) {}
  }

  input.addEventListener('input', function () {
    maybeToggleHomeSearchSuggestionsFromInput();
    scheduleRender();
  });
  input.addEventListener('change', function () {
    if (_homeDataCache) renderAppHomeTbody();
  });
  input.addEventListener('blur', function () {
    if (_homeRegionSearchDebounce) {
      clearTimeout(_homeRegionSearchDebounce);
      _homeRegionSearchDebounce = null;
      if (_homeDataCache) renderAppHomeTbody();
    }
  });

  if (field) {
    field.addEventListener('focusin', function (ev) {
      if (ev.target !== input) return;
      if (_homeDataCache) showHomeSearchSuggestions();
    });
    field.addEventListener('focusout', function () {
      clearTimeout(_homeSearchSuggestHideTimer);
      _homeSearchSuggestHideTimer = setTimeout(function () {
        _homeSearchSuggestHideTimer = null;
        const sheet = document.getElementById('app-home-region-search-sheet');
        const ae = document.activeElement;
        if (sheet && !sheet.hidden && ae && sheet.contains(ae)) return;
        if (field && ae && field.contains(ae)) return;
        hideHomeSearchSuggestions();
      }, 120);
    });
    const panel = document.getElementById('app-home-search-suggestions');
    if (panel && !panel.dataset.ppxSuggestUi) {
      panel.dataset.ppxSuggestUi = '1';
      panel.addEventListener('mousedown', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.app-home-search-suggest-item')) {
          ev.preventDefault();
        }
      });
      panel.addEventListener('click', function (ev) {
        const btn = ev.target && ev.target.closest && ev.target.closest('.app-home-search-suggest-item');
        if (!btn) return;
        onSuggestPick(btn);
      });
    }
    const filt = document.getElementById('app-home-search-filtered-list');
    if (filt && !filt.dataset.ppxSuggestUi) {
      filt.dataset.ppxSuggestUi = '1';
      filt.addEventListener('mousedown', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.app-home-search-suggest-item')) {
          ev.preventDefault();
        }
      });
      filt.addEventListener('click', function (ev) {
        const btn = ev.target && ev.target.closest && ev.target.closest('.app-home-search-suggest-item');
        if (!btn) return;
        onSuggestPick(btn);
      });
    }
  }

  function openHomeRegionSearchSheet(ev) {
    if (ev) {
      ev.preventDefault();
    }
    if (!_homeDataCache) return;
    showHomeSearchSuggestions();
    window.setTimeout(function () {
      try {
        input.focus();
      } catch (_) {}
    }, 0);
  }

  const searchOpenBtn = document.getElementById('app-home-region-search-trigger');
  if (searchOpenBtn && !searchOpenBtn.dataset.ppxDashSearchOpenBound) {
    searchOpenBtn.dataset.ppxDashSearchOpenBound = '1';
    searchOpenBtn.addEventListener('click', openHomeRegionSearchSheet);
  }
}

/** Reset home toolbar, search, and table to first-load defaults (in-app, no navigation). */
function homeResetToDefaults() {
  closeAllHomeBottomSheets();
  if (_homeRegionSearchDebounce) {
    clearTimeout(_homeRegionSearchDebounce);
    _homeRegionSearchDebounce = null;
  }
  const input = document.getElementById('app-home-region-search');
  if (input) {
    input.value = '';
    try {
      input.blur();
    } catch (_) {}
  }

  clearHomeStoredFilterPrefs();

  applyHomeCountryFilterIds([], { persist: false });
  void restartHomeGeoCountryFilter();

  const periodWrap = getHomePeriodRootEl();
  if (periodWrap) {
    periodWrap.setAttribute('data-period', HOME_DEFAULT_PERIOD_KEY);
    try {
      periodWrap.removeAttribute('data-value');
    } catch (_) {}
    syncHomePeriodLabels(HOME_DEFAULT_PERIOD_KEY);
    persistHomePeriod(HOME_DEFAULT_PERIOD_KEY);
    syncHomePeriodSheetSelection(HOME_DEFAULT_PERIOD_KEY);
  }

  const fuelWrap = getHomeFuelSelectEl();
  const fuelMenu = document.getElementById('app-home-fuel-menu');
  const fuelPresets = [...HOME_DEFAULT_FUEL_PRESETS];
  if (fuelMenu) homeDecorateFuelFilterOptions(fuelMenu);
  if (fuelWrap) {
    fuelWrap.setAttribute('data-fuels', fuelPresets.join(','));
    homeSyncFuelTabsUi(fuelPresets);
    persistHomeFuelPresets(fuelPresets);
  }
  if (fuelMenu) {
    const set = new Set(fuelPresets);
    fuelMenu.querySelectorAll('.app-home-fuel-option').forEach(function (btn) {
      const raw = btn.getAttribute('data-fuel');
      const v = raw != null ? String(raw).trim() : '';
      btn.setAttribute('aria-selected', v && set.has(v) ? 'true' : 'false');
    });
  }

  applyHomeSort('price_low');

  const scroll = document.querySelector('.app-home-scroll');
  if (scroll) {
    try {
      scroll.scrollTop = 0;
    } catch (_) {}
  }
}

function wireAppHomeLogoReset() {
  const dash = document.getElementById('app-home');
  const brand = dash && dash.querySelector('.app-home-top .app-home-brand');
  if (!brand || _homeLogoResetBound) return;
  _homeLogoResetBound = true;
  brand.addEventListener('click', function (e) {
    e.preventDefault();
    homeResetToDefaults();
  });
}

let _homeScrollTopBound = false;
function wireAppHomeScrollTopBtn() {
  if (_homeScrollTopBound) return;
  const btn = document.getElementById('app-home-scroll-top');
  const dash = document.getElementById('app-home');
  const doc = document.scrollingElement || document.documentElement;
  if (!btn || (!dash && !doc)) return;
  _homeScrollTopBound = true;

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

  /* Once past the fold the button stays put for the rest of the scroll. It
     used to appear only while scrolling *up*, and to duck out for the last
     160px so it would not cover the footer links — between them it kept
     disappearing at the moment someone deep in the table reached for it.

     Instead of hiding, the button now docks: as the footer rises into view it
     is lifted so it comes to rest just above the footer's top edge, still
     reachable, never over the links. FOOTER_GAP is the breathing room left
     between the two. */
  const FOOTER_GAP = 12;
  let shown = false;
  let lift = 0;

  function setLift(px) {
    const next = Math.max(0, Math.round(px));
    if (next === lift) return;
    lift = next;
    btn.style.setProperty('--ppx-scroll-top-lift', next + 'px');
  }

  function syncLift() {
    const footer = document.querySelector('.app-home .site-footer--home');
    if (!footer) return;
    const foot = footer.getBoundingClientRect();
    /* No footer laid out on this view (hidden, or not rendered yet): nothing
       to dodge, and a zero rect would read as a footer at the top. */
    if (!foot.height) {
      setLift(0);
      return;
    }
    const footTop = foot.top;

    /* Read the resting position off `bottom` rather than the client rect: the
       rect carries the reveal transform, which would skew the first frames.
       The used value already includes the lift, so take it back out. */
    const height = btn.offsetHeight || 42;
    const gap = parseFloat(getComputedStyle(btn).bottom);
    if (!isFinite(gap)) return;
    const restY = window.innerHeight - (gap - lift);

    const overlap = restY + FOOTER_GAP - footTop;
    /* A footer taller than the viewport would otherwise push the button off
       the top of the screen; hide rather than lift it out of reach. */
    const maxLift = Math.max(0, window.innerHeight - height - 72);
    if (overlap > maxLift) {
      shown = false;
      setLift(0);
      return;
    }
    setLift(overlap);
  }

  function sync() {
    const scroller = resolveScroller();
    const y = (scroller && scroller.scrollTop) || 0;

    shown = y > 120;

    /* Unhide before measuring — a hidden button has no box. syncLift() can
       still veto `shown`, hence the second assignment below. */
    btn.hidden = !shown;
    if (shown) syncLift();
    else setLift(0);

    btn.classList.toggle('is-visible', shown);
    btn.hidden = !shown;
  }

  /* sync() reads layout, so coalesce the scroll stream into one frame. */
  let frame = 0;
  function requestSync() {
    if (frame) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      sync();
    });
  }

  if (dash) dash.addEventListener('scroll', requestSync, { passive: true });
  window.addEventListener('scroll', requestSync, { passive: true });
  window.addEventListener('resize', requestSync, { passive: true });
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
function wireAppHomePullToRefresh() {
  const scroller = document.getElementById('app-home') || document.querySelector('.app-home.app-home--page');
  if (!scroller || _homePullToRefreshBound) return;
  _homePullToRefreshBound = true;

  const THRESHOLD_PX = 100;
  const MIN_GESTURE_MS = 320;
  let gestureStartMs = 0;
  let maxPullDy = 0;

  function isInteractiveTarget(t) {
    try {
      if (!t || typeof t.closest !== 'function') return false;
      return !!t.closest(
        '.app-home-row, .app-home-toolbar, .app-home-fuel-tabs-actions, .app-home-cards-carousel, .app-home-near-you-card, .app-home-table, button, a, input, textarea, select, label, [role="button"], .app-home-region-search-sheet-field',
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
      _homePullToRefreshPulled = false;
      _homePullToRefreshActive = false;
      maxPullDy = 0;
      gestureStartMs = 0;
      if (!canTrigger(ev)) return;
      if (scroller.scrollTop > 2) return;
      const y = ev.touches && ev.touches[0] ? ev.touches[0].clientY : 0;
      _homePullToRefreshStartY = y;
      _homePullToRefreshActive = true;
      gestureStartMs = Date.now();
    },
    { passive: true },
  );

  scroller.addEventListener(
    'touchmove',
    function (ev) {
      if (!_homePullToRefreshActive || !canTrigger(ev)) return;
      if (scroller.scrollTop > 2) {
        _homePullToRefreshActive = false;
        _homePullToRefreshPulled = false;
        return;
      }
      const y = ev.touches && ev.touches[0] ? ev.touches[0].clientY : 0;
      const dy = y - _homePullToRefreshStartY;
      if (dy > 0) maxPullDy = Math.max(maxPullDy, dy);
      if (dy > THRESHOLD_PX) _homePullToRefreshPulled = true;
    },
    { passive: true },
  );

  scroller.addEventListener(
    'touchend',
    function () {
      if (!_homePullToRefreshActive) return;
      _homePullToRefreshActive = false;
      const elapsed = Date.now() - gestureStartMs;
      if (
        _homePullToRefreshPulled &&
        maxPullDy >= THRESHOLD_PX &&
        elapsed >= MIN_GESTURE_MS &&
        scroller.scrollTop <= 2
      ) {
        _homePullToRefreshPulled = false;
        try {
          invalidateHomeWarmFetch();
          void loadAndRenderAppHome();
        } catch (_) {}
      }
      _homePullToRefreshPulled = false;
      maxPullDy = 0;
      gestureStartMs = 0;
    },
    { passive: true },
  );

  scroller.addEventListener(
    'touchcancel',
    function () {
      _homePullToRefreshActive = false;
      _homePullToRefreshPulled = false;
      maxPullDy = 0;
      gestureStartMs = 0;
    },
    { passive: true },
  );
}

/* Last rendered price text per row key — a changed value replays the
   transitions.dev number pop-in on that cell. Keys include the fuel preset,
   so tab/filter switches never trigger it; only genuine price updates do. */
const _homePrevPriceTextByRowKey = new Map();

async function renderAppHomeTbody() {
  const tbody = document.getElementById('app-home-tbody');
  const statusEl = document.getElementById('app-home-status');
  if (!tbody || !_homeDataCache) return;
  const renderGen = ++_homeTbodyRenderGen;
  const { norm: regionSearchNorm, text: regionSearchText } = readHomeRegionSearchFromDom();
  const countryFilterIds = getHomeCountryFilterIds();
  const fuelPresetsRaw = getHomeFuelPresets() || [...HOME_DEFAULT_FUEL_PRESETS];
  const fuelPresets = fuelPresetsRaw.includes('all') ? ['all'] : fuelPresetsRaw;
  const fuelLabel =
    fuelPresets.length === 1
      ? (HOME_FUEL_STATUS_LABELS[fuelPresets[0]] || HOME_FUEL_DISPLAY_LABELS[fuelPresets[0]] || '')
      : `${fuelPresets.length} types`;
  const sortMode = getHomeSortMode();
  const countryStatus =
    countryFilterIds == null || !countryFilterIds.length
      ? 'all countries'
      : countryFilterIds.length === 1
        ? `${homeCountryName(countryFilterIds[0])} only`
        : `${countryFilterIds.length} countries`;
  const sortLabel = HOME_SORT_STATUS_LABELS[sortMode] || '';

  const period = getHomePeriodKey();
  let enriched = buildHomeEnrichedVisibleRows(regionSearchNorm);
  enriched.sort((a, b) => compareHomeSortRows(a, b, sortMode));

  // Reserve the table's *final* height up front (not just the first-paint
  // batch) so the tail chunks appended below don't grow the container out
  // from under content further down the page. On the very first render,
  // also never reserve *less* than the skeleton already occupied — shrinking
  // the moment real data lands is just as much a layout shift (measured,
  // user-visible jump) as growing. Later re-renders (filter/sort changes) are
  // user-initiated and hug real content freely — CLS explicitly excludes
  // shifts within the recent-input window.
  const isFirstTbodyRender = !_homeTbodyEverRendered;
  _homeTbodyEverRendered = true;
  const reserveRows = isFirstTbodyRender ? Math.max(enriched.length, homeLcpFirstRows()) : enriched.length;
  const tableOuter = tbody.closest('.app-home-table-outer');
  if (tableOuter) tableOuter.style.setProperty('--ppx-dsh-visible-rows', String(reserveRows));
  tbody.setAttribute('aria-busy', 'true');

  /* A sorted price column that interleaves "$0.90/L" with "$3.44/gal" reads as a
     broken ranking, even though the sort (always USD per litre) is correct. When
     the visible rows actually mix the two conventions, show every price in the
     comparable unit and demote each market's native quote to a subline. A
     single-convention table (one country, or a forced unit preference) is left
     exactly as it was. */
  const mixedUnits =
    enriched.some(function (e) { return e && e.st && e.st.spotPerLitre; }) &&
    enriched.some(function (e) { return e && e.st && !e.st.spotPerLitre && e.st.spot !== '—'; });

  /* Fuel grade in the row text, because a badge colour alone told a new visitor
     nothing. Two cases need it:
       - a multi-grade view (All, or a multi-select), where every row is a
         different grade and only the badge distinguished them;
       - a single-grade tab where a market's grade is NOT what the tab says —
         Malaysia's "Regular" is BUDI95, which is a different (subsidised) fuel
         at a different price, and used to look like a duplicate Malaysia row.
     A row that simply *is* the grade you asked for stays clean. */
  const selectedFuels = getHomeFuelPresets() || [];
  const multiGradeView = selectedFuels.includes('all') || selectedFuels.length > 1;
  const tabFuelLabel =
    !multiGradeView && selectedFuels.length === 1
      ? homeDetailFuelLabel(selectedFuels[0]) || ''
      : '';
  const rowFuelLabel = function (item) {
    const lab = homeEnrichedRowFuelLabel(item) || '';
    if (!lab) return undefined;
    if (multiGradeView) return lab;
    return tabFuelLabel && lab !== tabFuelLabel ? lab : undefined;
  };

  function appendHomeTbodyRow(frag, item, displayIdx) {
    const { row, st, displayCountry, displayRegion, displayLabel } = item;
    const tr = document.createElement('tr');
    tr.className = 'app-home-row';
    tr.dataset.homeRowKey = homeEnrichedRowKey(item);
    tr.tabIndex = 0;
    tr.setAttribute('role', 'button');
    const country = String(displayCountry != null ? displayCountry : '');
    const region = String(displayRegion != null ? displayRegion : '');
    const fuelAria = homeFuelCheckmarkAlt(item.preset);
    const ariaLabel = [country, region, fuelAria].filter(Boolean).join(', ') ||
      String(displayLabel != null ? displayLabel : row.label || '');
    if (ariaLabel) tr.setAttribute('aria-label', `Open details for ${ariaLabel}`);
    const detailItem = { row, st, displayLabel: ariaLabel, priceKey: item.priceKey };
    const activate = function () {
      try {
        homeMaybeHaptic();
        homeOpenDetailSheet(detailItem);
      } catch (_) {}
    };
    tr.addEventListener('click', activate);
    tr.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        activate();
      }
    });
    homeWirePressFeedback(tr);
    const tdRank = document.createElement('td');
    tdRank.className = 'app-home-td app-home-td--rank';
    tdRank.textContent = String(displayIdx + 1);
    const tdName = document.createElement('td');
    tdName.className = 'app-home-td app-home-td--name';
    const regionWrap = document.createElement('div');
    regionWrap.className = 'app-home-region-cell';
    const flagEl = document.createElement('span');
    flagEl.setAttribute('aria-hidden', 'true');
    const iso2 = homeFlagIso2ForCountryId(row.countryId);
    if (iso2) {
      flagEl.className = `app-home-flag fi fi-${iso2}`;
    } else {
      flagEl.className = 'app-home-flag app-home-flag--placeholder';
      flagEl.dataset.countryId = String(row.countryId != null ? row.countryId : '');
    }
    regionWrap.appendChild(flagEl);
    regionWrap.appendChild(
      homeBuildRegionLabelEl(country, region, item.preset, {
        fuelLabel: rowFuelLabel(item),
        subsidized: item.isSubsidized || isSubsidizedCountry(row.countryId, item.preset),
      }),
    );
    tdName.appendChild(regionWrap);
    const tdPrice = document.createElement('td');
    tdPrice.className = 'app-home-td app-home-td--price';
    const normalized = mixedUnits && st.spotPerLitre ? String(st.spotPerLitre) : null;
    const priceText = normalized || (st.spot != null ? String(st.spot) : '—');
    const priceVal = document.createElement('span');
    priceVal.className = 'ppx-price-val';
    const prevPriceText = _homePrevPriceTextByRowKey.get(tr.dataset.homeRowKey);
    _homePrevPriceTextByRowKey.set(tr.dataset.homeRowKey, priceText);
    if (prevPriceText != null && prevPriceText !== priceText && st.spot != null) {
      priceVal.classList.add('t-digit-group', 'is-animating');
      const prevNum = parseFloat(String(prevPriceText).replace(/[^0-9.-]/g, ''));
      const curNum = parseFloat(String(priceText).replace(/[^0-9.-]/g, ''));
      const dirY = Number.isFinite(prevNum) && Number.isFinite(curNum) && curNum < prevNum ? -1 : 1;
      homeRenderDigitSpans(priceVal, prevPriceText, priceText, { dirY: dirY, blurPx: 2 });
    } else {
      priceVal.textContent = priceText;
    }
    tdPrice.appendChild(priceVal);
    const f = item.freshness || homeFreshness(st);
    appendFreshnessTo(tdPrice, f);
    if (normalized) {
      /* The market's own quote, under the comparable one — a US driver still
         thinks in gallons. */
      const native = document.createElement('span');
      native.className = 'app-home-price-native';
      native.textContent = String(st.spot);
      tdPrice.appendChild(native);
    }
    const tdChg = document.createElement('td');
    tdChg.className = 'app-home-td app-home-td--chg';
    tdChg.innerHTML = homePctCellHtml(homePctForPeriod(st, period));
    tr.appendChild(tdRank);
    tr.appendChild(tdName);
    tr.appendChild(tdPrice);
    tr.appendChild(tdChg);
    frag.appendChild(tr);
    return tr;
  }

  const lcpEnd = Math.min(enriched.length, homeLcpFirstRows());
  const fragLcp = document.createDocumentFragment();
  for (let displayIdx = 0; displayIdx < lcpEnd; displayIdx++) {
    if (renderGen !== _homeTbodyRenderGen) return;
    appendHomeTbodyRow(fragLcp, enriched[displayIdx], displayIdx);
  }
  if (renderGen !== _homeTbodyRenderGen) return;
  tbody.replaceChildren(fragLcp);

  // Update the status label immediately after the first visible rows are swapped.
  // Tail rendering can get aborted when a newer render starts; without this,
  // the rows may update but the status text can remain stale.
  if (statusEl) {
    const shown = enriched.length;
    const searchFrag = regionSearchText ? ` · matching "${regionSearchText}"` : '';
    homeSwapTextEl(statusEl, `${shown} markets · ${countryStatus} · ${fuelLabel}${searchFrag} · ${sortLabel} · USD`);
  }

  if (enriched.length > lcpEnd) {
    /* Yield BEFORE starting the tail so the LCP paint commits and the browser
       can flush input/render. Without this, the first 24-row tail chunk
       executes in the same task as the LCP paint and inflates TBT. */
    await ppxYieldToMain();
    if (renderGen !== _homeTbodyRenderGen) return;

    const fragTail = document.createDocumentFragment();
    let tailSinceYield = 0;
    for (let displayIdx = lcpEnd; displayIdx < enriched.length; displayIdx++) {
      if (renderGen !== _homeTbodyRenderGen) return;
      appendHomeTbodyRow(fragTail, enriched[displayIdx], displayIdx);
      tailSinceYield += 1;
      if (
        tailSinceYield >= HOME_TBODY_ROW_CHUNK &&
        displayIdx < enriched.length - 1
      ) {
        while (fragTail.firstChild) tbody.appendChild(fragTail.firstChild);
        tailSinceYield = 0;
        await ppxYieldToMain();
      }
    }
    if (renderGen !== _homeTbodyRenderGen) return;
    while (fragTail.firstChild) tbody.appendChild(fragTail.firstChild);
  }
  // Full render (LCP batch + tail) landed — drop the reservation and let the
  // table hug its real content (short lists shouldn't keep a tall void).
  tbody.removeAttribute('aria-busy');
  if (tableOuter) tableOuter.style.removeProperty('--ppx-dsh-visible-rows');
  syncHomePriceColumnHeader(countryFilterIds, enriched);
  if (_homeSearchSuggestionsOpen) {
    try {
      syncHomeRegionSearchSheetBody();
    } catch (_) {}
  }
}

function homeFindValueAtOrBefore(sortedAsc, priceKey, targetMs) {
  for (let i = sortedAsc.length - 1; i >= 0; i--) {
    const t = parseRowDateMs(sortedAsc[i].date);
    if (!Number.isFinite(t) || t > targetMs) continue;
    const v = asNum(sortedAsc[i][priceKey]);
    if (v != null && Number.isFinite(v)) return v;
  }
  return null;
}

/** UTC midnight 1 Jan of the calendar year containing `ms` (matches {@link parseRowDateMs}). */
function homeYearStartUtcMs(ms) {
  if (!Number.isFinite(ms)) return NaN;
  const y = new Date(ms).getUTCFullYear();
  return Date.UTC(y, 0, 1);
}

function homePctChange(latest, past) {
  if (!Number.isFinite(latest) || !Number.isFinite(past) || past === 0) return null;
  return ((latest - past) / past) * 100;
}

function homePctCellHtml(p) {
  if (p == null || !Number.isFinite(p)) return '<span class="app-dsh-pct app-dsh-pct--na">—</span>';
  const up = p > 0.0001;
  const down = p < -0.0001;
  const arrow = up ? '▲' : down ? '▼' : '';
  const cls = up ? 'app-dsh-pct app-dsh-pct--up' : down ? 'app-dsh-pct app-dsh-pct--down' : 'app-dsh-pct app-dsh-pct--flat';
  /* toFixed() always emits a dot — route through the formatter so percentages
     honour the comma-decimals setting like every other number. */
  const s = `${formatNumberCommas(Math.abs(p), 1, 1)}%`;
  return `<span class="${cls}">${arrow} ${s}</span>`;
}

/** Europe + Pacific sheet markets sharing regular/premium/diesel column shapes. */
const HOME_EU_REG_PREM_DIESEL = new Set([
  /* AUTO: EU_REG_PREM_DIESEL expanded */
  8, 12, 20, 24, 28, 32, 51, 31, 44, 52, 112, 84, 204, 68, 70, 72, 76, 100, 854, 108, 120, 140, 148, 152, 170, 174, 191, 192, 196, 262, 212, 214, 218, 818, 222, 226, 232, 233, 748, 231, 266, 270, 268, 288, 300, 308, 324, 624, 328, 332, 340, 352, 388, 404, 296, 428, 426, 430, 434, 438, 440, 442, 446, 450, 454, 466, 470, 584, 478, 480, 583, 498, 492, 499, 504, 508, 516, 520, 558, 562, 566, 807, 585, 598, 600, 604, 642, 643, 646, 659, 662, 670, 674, 678, 686, 688, 690, 694, 703, 705, 90, 706, 728, 729, 740, 760, 834, 768, 780, 788, 792, 798, 800, 804, 858, 548, 336, 862, 894, 716,
  826, 250, 276, 528, 56, 756, 40, 380, 724, 620,
  208, 578, 752, 246, 616, 203, 348,
]);
const HOME_REG_DIESEL_ONLY = new Set([372, 242, 882, 776]);

function homeSymForEuropePacific(cid) {
  return homeCurrencyForCountryId(cid) || 'EUR';
}

/** Markets with a config currency but no explicit homePriceMetaForRow branch. */
function homeGenericPriceMeta(cid) {
  const sym = homeCurrencyForCountryId(cid);
  if (!sym) return null;
  return { key: 'ron95', sym, dec: 2 };
}

/** Same for fuel presets (regular/premium/diesel sheet shape). */
function homeGenericFuelMeta(cid, preset) {
  const sym = homeCurrencyForCountryId(cid);
  if (!sym) return null;
  const dec = 2;
  let p = preset;
  if (p === 'regular') p = 'mid';
  if (!['mid', 'premium', 'entry', 'diesel', 'premium_diesel'].includes(p)) p = 'mid';
  if (p === 'premium_diesel') return { key: 'premium_diesel', sym, dec };
  if (p === 'diesel') return { key: 'diesel', sym, dec };
  if (p === 'mid') return { key: 'ron95', sym, dec };
  if (p === 'premium') return { key: 'ron98', sym, dec };
  if (p === 'entry') return { key: '__none__', sym, dec };
  return { key: 'ron95', sym, dec };
}

function homePriceMetaForRow(row) {
  const cid = +row.countryId;
  if (cid === 458) {
    return { key: 'ron95', sym: 'MYR', dec: 2 };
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
  if (HOME_EU_REG_PREM_DIESEL.has(cid)) {
    return { key: 'ron95', sym: homeSymForEuropePacific(cid), dec: 2 };
  }
  if (HOME_REG_DIESEL_ONLY.has(cid)) {
    return { key: 'ron95', sym: homeSymForEuropePacific(cid), dec: 2 };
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
  const genericPrice = homeGenericPriceMeta(cid);
  if (genericPrice) return genericPrice;
  return { key: 'ron95', sym: 'MYR', dec: 2 };
}

/**
 * Maps a dashboard fuel preset to sheet/API column keys (see app highlights + config fuel lists).
 * Unknown presets fall back to regular (mid).
 */
function homeFuelMetaForRow(row, preset) {
  const cidEarly = +row.countryId;
  /** Malaysia BUDI Madani tier (`ron95_budi95`) — extra dashboard row paired with regular RON95. */
  if (preset === 'my_budi95' && cidEarly === 458) {
    return { key: 'ron95_budi95', sym: 'MYR', dec: 2 };
  }
  /** Malaysia BUDI Madani Diesel (`diesel_budi`) — nationwide subsidised tier beside market diesel. */
  if (preset === 'my_budiesel' && cidEarly === 458) {
    return { key: 'diesel_budi', sym: 'MYR', dec: 2 };
  }

  let p = preset;
  if (p === 'regular') p = 'mid';
  if (!['mid', 'premium', 'entry', 'diesel', 'premium_diesel'].includes(p)) p = 'mid';
  const cid = +row.countryId;

  if (p === 'premium_diesel') {
    if (cid === 96) return { key: 'vpower_diesel', sym: 'BND', dec: 2 };
    if (cid === 360) return { key: 'premium_diesel', sym: 'IDR', dec: 0 };
    if (cid === 104) return { key: 'premium_diesel', sym: 'MMK', dec: 0 };
    if (cid === 704) return { key: 'diesel_euro2', sym: 'VND', dec: 0 };
    if (cid === 458) {
      // Diesel+ (Euro 5 B7) is the nationwide non-subsidised price (RM4.17),
      // identical in Peninsular and Sabah & Sarawak.
      return { key: 'diesel_b7', sym: 'MYR', dec: 2 };
    }
    if (cid === 344) return { key: '__none__', sym: 'HKD', dec: 2 };
    return { key: '__none__', sym: 'USD', dec: 2 };
  }

  if (cid === 458) {
    // Non-subsidised market diesel is nationwide (RM3.97), same in both regions.
    if (p === 'diesel') return { key: 'diesel', sym: 'MYR', dec: 2 };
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
    if (p === 'mid') return { key: '__none__', sym: 'GTQ', dec: 2 };
    return { key: 'ron92', sym: 'GTQ', dec: 2 };
  }
  if (cid === 188) {
    if (p === 'diesel') return { key: 'diesel', sym: 'CRC', dec: 0 };
    if (p === 'premium') return { key: 'ron98', sym: 'CRC', dec: 0 };
    if (p === 'entry') return { key: 'ron92', sym: 'CRC', dec: 0 };
    if (p === 'mid') return { key: '__none__', sym: 'CRC', dec: 0 };
    return { key: 'ron92', sym: 'CRC', dec: 0 };
  }
  if (cid === 591) {
    if (p === 'diesel') return { key: 'diesel', sym: 'PAB', dec: 2 };
    if (p === 'premium') return { key: 'ron98', sym: 'PAB', dec: 2 };
    if (p === 'entry') return { key: 'ron92', sym: 'PAB', dec: 2 };
    if (p === 'mid') return { key: '__none__', sym: 'PAB', dec: 2 };
    return { key: 'ron92', sym: 'PAB', dec: 2 };
  }
  if (HOME_EU_REG_PREM_DIESEL.has(cid)) {
    const sym = homeSymForEuropePacific(cid);
    const dec = 2;
    if (p === 'diesel') return { key: 'diesel', sym, dec };
    if (p === 'mid') return { key: 'ron95', sym, dec };
    if (p === 'premium') return { key: 'ron98', sym, dec };
    if (p === 'entry') return { key: '__none__', sym, dec };
    return { key: 'ron95', sym, dec };
  }
  if (HOME_REG_DIESEL_ONLY.has(cid)) {
    const sym = homeSymForEuropePacific(cid);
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
    if (p === 'diesel') return { key: 'diesel', sym: 'HKD', dec: 2 };
    if (p === 'premium_diesel') return { key: '__none__', sym: 'HKD', dec: 2 };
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
  const genericFuel = homeGenericFuelMeta(cid, p);
  if (genericFuel) return genericFuel;
  return { key: 'ron95', sym: 'MYR', dec: 2 };
}

const HOME_FUEL_PRESET_TRY_ORDER = Object.freeze({
  mid: ['mid', 'entry', 'premium', 'diesel'],
  regular: ['mid', 'entry', 'premium', 'diesel'],
  entry: ['entry', 'mid', 'premium', 'diesel'],
  premium: ['premium', 'mid', 'diesel', 'entry'],
  diesel: ['diesel', 'mid', 'entry'],
  premium_diesel: ['premium_diesel'],
  my_budi95: ['my_budi95'],
  my_budiesel: ['my_budiesel'],
});

function homeLastNumericInSeries(seriesAsc, priceKey) {
  if (!priceKey || priceKey === '__none__' || !seriesAsc || !seriesAsc.length) return null;
  for (let i = seriesAsc.length - 1; i >= 0; i--) {
    const v = typeof asNum === 'function' ? asNum(seriesAsc[i][priceKey]) : NaN;
    if (v != null && Number.isFinite(v)) return v;
  }
  return null;
}

function homeNumericFuelKeysInSeries(seriesAsc) {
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
    if (homeLastNumericInSeries(seriesAsc, k) != null) keys.push(k);
  });
  return keys;
}

/**
 * Pick a fuel column that actually has sheet data for this row.
 * When `strict` is true (user picked a specific fuel tier), do not fall back to other tiers.
 */
function homeBestFuelMetaForRow(row, preset, seriesAsc, strict) {
  if (homeRowUsesPerProviderFuelTiers(row)) {
    const meta = homeFuelMetaForRow(row, preset);
    if (meta.key === '__none__' || homeLastNumericInSeries(seriesAsc, meta.key) == null) {
      return { key: '__none__', sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
    }
    return { key: meta.key, sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
  }
  if (strict) {
    const meta = homeFuelMetaForRow(row, preset);
    if (meta.key !== '__none__' && homeLastNumericInSeries(seriesAsc, meta.key) != null) {
      return { key: meta.key, sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
    }
    return { key: '__none__', sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
  }
  const tries = HOME_FUEL_PRESET_TRY_ORDER[preset] || HOME_FUEL_PRESET_TRY_ORDER.mid;
  for (let i = 0; i < tries.length; i++) {
    const p = tries[i];
    const meta = homeFuelMetaForRow(row, p);
    if (meta.key !== '__none__' && homeLastNumericInSeries(seriesAsc, meta.key) != null) {
      return { key: meta.key, sym: meta.sym, dec: meta.dec, resolvedPreset: p };
    }
  }
  const fallbackKeys = homeNumericFuelKeysInSeries(seriesAsc);
  if (fallbackKeys.length) {
    const base = homeFuelMetaForRow(row, 'mid');
    return {
      key: fallbackKeys[0],
      sym: base.sym,
      dec: base.dec,
      resolvedPreset: preset,
    };
  }
  const meta = homeFuelMetaForRow(row, preset);
  return { key: meta.key, sym: meta.sym, dec: meta.dec, resolvedPreset: preset };
}

/** Short fuel name for the Region column: `Country - Place (this)`. Keys match {@link homeFuelMetaForRow}. */
var HOME_FUEL_TYPE_LABELS = {
  diesel: 'Diesel',
  diesel_eastmsia: 'Diesel',
  diesel_budi: 'BudiDiesel',
  diesel_b7: 'Diesel+',
  diesel_eastmsia_b7: 'Diesel+',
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

function homeFuelTypeShortLabel(priceKey, countryId) {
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
  if (cid === 458) {
    const my = {
      ron95: 'Regular',
      ron97: 'Premium',
      ron95_budi95: 'BUDI95',
      diesel_budi: 'BudiDiesel',
      diesel: 'Diesel',
      diesel_eastmsia: 'Diesel',
      diesel_b7: 'Diesel+',
      diesel_eastmsia_b7: 'Diesel+',
    };
    if (Object.prototype.hasOwnProperty.call(my, k)) return my[k];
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
  if (cid === 104) {
    const mm = {
      ron92: 'Entry',
      ron95: 'Regular',
      diesel: 'Diesel',
      premium_diesel: 'Diesel+',
    };
    if (Object.prototype.hasOwnProperty.call(mm, k)) return mm[k];
  }
  if (cid === 704) {
    const vn = {
      ron92_ii: 'Entry',
      ron95_v: 'Regular',
      ron95_iii: 'Premium',
      diesel_euro5: 'Diesel',
      diesel_euro2: 'Diesel+',
    };
    if (Object.prototype.hasOwnProperty.call(vn, k)) return vn[k];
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
  const lab = HOME_FUEL_TYPE_LABELS[k];
  if (lab) return lab;
  return k ? k.replace(/_/g, ' ') : '—';
}

/**
 * Region / provider / city segment between country and fuel type — from row fields (not `row.label`).
 */
function homeRegionOrProviderPart(row) {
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
function homeRowDisplayParts(row) {
  const cid = +row.countryId;
  return {
    country: homeCountryName(cid),
    region: homeRegionOrProviderPart(row),
  };
}

function homeEnrichedRowFuelLabel(e) {
  if (!e) return '';
  if (e.preset === 'premium_diesel') {
    const lab = homeFuelTypeShortLabel(e.priceKey, e.row && e.row.countryId);
    if (lab && lab !== '—') return lab;
  }
  const fromPreset = homeDetailFuelLabel(e.preset);
  if (fromPreset) return fromPreset;
  const lab = homeFuelTypeShortLabel(e.priceKey, e.row && e.row.countryId);
  if (lab && lab !== '—') return lab;
  return HOME_FUEL_DISPLAY_LABELS[e.preset] || '';
}

/** Flat label for search, sort fallback, and filter matching. */
function homeRowDisplayLabel(row, _fuelPreset) {
  const { country, region } = homeRowDisplayParts(row);
  return `${country} ${region}`.trim();
}

/** Bump when `/assets/checkmarks/*.svg` artwork changes (same filenames, long CDN cache). */
const HOME_FUEL_CHECKMARK_CACHE_V = 3;

/** SVG filenames under `/assets/checkmarks/` keyed by dashboard fuel preset. */
const HOME_FUEL_CHECKMARK_FILES = Object.freeze({
  entry: 'entry.svg',
  mid: 'regular.svg',
  premium: 'premium.svg',
  diesel: 'diesel.svg',
  premium_diesel: 'diesel.svg',
  my_budi95: 'regular.svg',
  my_budiesel: 'diesel.svg',
});

function homeFuelCheckmarkSrc(preset) {
  const file = preset != null ? HOME_FUEL_CHECKMARK_FILES[preset] : null;
  return file
    ? `/assets/checkmarks/${file}?v=${HOME_FUEL_CHECKMARK_CACHE_V}`
    : null;
}

function homeFuelCheckmarkAlt(preset) {
  if (preset == null) return '';
  return HOME_FUEL_DISPLAY_LABELS[preset] || HOME_FUEL_STATUS_LABELS[preset] || String(preset);
}

/** Compact circle “S” — government-subsidised market (expands to pill on hover/focus). */
function homeCreateSubsidizedBadgeEl() {
  const el = document.createElement('span');
  el.className = 'ppx-subsidized-badge';
  el.tabIndex = 0;
  el.title = 'Government subsidised — price not market-driven';
  el.setAttribute('aria-label', 'Subsidised');

  const surface = document.createElement('span');
  surface.className = 'ppx-subsidized-badge__surface';
  surface.setAttribute('aria-hidden', 'true');

  const letter = document.createElement('span');
  letter.className = 'ppx-subsidized-badge__letter';
  letter.textContent = 'S';

  const label = document.createElement('span');
  label.className = 'ppx-subsidized-badge__label';
  label.textContent = 'Subsidised';

  surface.appendChild(letter);
  surface.appendChild(label);
  el.appendChild(surface);
  return el;
}

function homeSubsidizedBadgeHtml(compact) {
  const cls = compact
    ? 'ppx-subsidized-badge ppx-subsidized-badge--compact'
    : 'ppx-subsidized-badge';
  return (
    '<span class="' +
    cls +
    '" tabindex="0" title="Government subsidised — price not market-driven" aria-label="Subsidised">' +
    '<span class="ppx-subsidized-badge__surface" aria-hidden="true">' +
    '<span class="ppx-subsidized-badge__letter">S</span>' +
    '<span class="ppx-subsidized-badge__label">Subsidised</span>' +
    '</span></span>'
  );
}

/** Coloured tier icon from `/assets/checkmarks/` (filter rows ~13px, region labels 15px). */
function homeCreateFuelCheckmarkEl(preset, sizePx) {
  const ckSrc = homeFuelCheckmarkSrc(preset);
  if (!ckSrc) return null;
  const size = sizePx == null || !Number.isFinite(Number(sizePx)) ? 15 : Number(sizePx);
  const ck = document.createElement('img');
  ck.className = 'app-home-fuel-checkmark';
  ck.src = ckSrc;
  const alt = homeFuelCheckmarkAlt(preset);
  ck.alt = alt;
  /* The badge encodes the grade in colour alone. Screen readers had the alt text;
     sighted users had nothing to hover. Diesel and Diesel+ also share one icon,
     so the tooltip is the only thing telling them apart until Diesel+ gets its
     own artwork. */
  if (alt) ck.title = alt;
  ck.width = size;
  ck.height = size;
  ck.decoding = 'async';
  ck.loading = 'lazy';
  return ck;
}

function homeDecorateFuelFilterOptions(menu) {
  const root = menu || document.getElementById('app-home-fuel-menu');
  if (!root) return;
  root.querySelectorAll('.app-home-fuel-option').forEach(function (btn) {
    if (btn.dataset.ppxFuelDecorated === '1') return;
    const raw = btn.getAttribute('data-fuel');
    const v = raw != null ? String(raw).trim() : '';
    const labelText =
      HOME_FUEL_DISPLAY_LABELS[v] || (btn.textContent || '').trim();
    btn.textContent = '';
    const label = document.createElement('span');
    label.className = 'app-home-fuel-option-label';
    label.textContent = labelText;
    const ck = homeCreateFuelCheckmarkEl(v, 13);
    if (ck) {
      ck.classList.add('app-home-fuel-option-checkmark');
      btn.appendChild(ck);
    }
    btn.appendChild(label);
    btn.dataset.ppxFuelDecorated = '1';
  });
}

/** Fade the tab strip's edges while there are tabs scrolled out of view. */
function homeSyncFuelTabsOverflow(scrollEl) {
  if (!scrollEl) return;
  const max = scrollEl.scrollWidth - scrollEl.clientWidth;
  /* scroll-snap-align:start rests the first/last tab against the strip's 2px inline
     padding, so a strip parked at its start still reports scrollLeft ~2px. Tolerate a
     bit more than that padding before flagging an edge — otherwise is-overflow-start
     paints a left fade while "All" is fully in view (a blur that looked stuck at rest,
     only meant to appear once you actually scroll). */
  const EDGE_TOL = 6;
  /* RTL scrollLeft is negative in the standards model; the distance from each
     edge is what matters, not the sign. */
  const left = Math.abs(scrollEl.scrollLeft);
  scrollEl.classList.toggle('is-overflow-start', max > EDGE_TOL && left > EDGE_TOL);
  scrollEl.classList.toggle('is-overflow-end', max > EDGE_TOL && left < max - EDGE_TOL);
}

function homePositionFuelTabIndicator(scrollEl, animate) {
  if (!scrollEl) return;
  const indicator = scrollEl.querySelector('.app-home-fuel-tabs-indicator');
  if (!indicator) return;
  const active = scrollEl.querySelector('.app-home-fuel-tab[aria-selected="true"]');
  if (!active) {
    indicator.hidden = true;
    delete indicator.dataset.ppxPlaced;
    return;
  }
  /* app.min.css loads async (ships media="print", swapped to "all" onload), so the
     deferred boot script can measure a tab before those styles apply. Until then the
     strip isn't position:relative, so the tab's offsetParent is the shell and its
     offsetLeft/offsetWidth are ~40px off — which would freeze the ink bar between two
     tabs. Refuse to place (and don't mark it placed) until the layout is valid; the
     caller re-snaps once the stylesheet lands. */
  if (active.offsetParent !== scrollEl || !active.offsetWidth) {
    indicator.hidden = true;
    delete indicator.dataset.ppxPlaced;
    return;
  }
  indicator.hidden = false;
  /* First placement and resize re-syncs snap into position; only tab
     switches tween (transitions.dev tabs-sliding). */
  const instant = !animate || !indicator.dataset.ppxPlaced;
  if (instant) indicator.style.transition = 'none';
  indicator.style.width = active.offsetWidth + 'px';
  indicator.style.transform = 'translateX(' + active.offsetLeft + 'px)';
  if (instant) {
    void indicator.offsetWidth;
    indicator.style.transition = '';
  }
  indicator.dataset.ppxPlaced = '1';
}

/** Toolbar fuel tabs: single-preset highlight; multi-select leaves tabs inactive. */
function homeSyncFuelTabsUi(presets) {
  const wrap = getHomeFuelSelectEl();
  if (!wrap) return;
  const scrollEl = wrap.querySelector('.app-home-fuel-tabs-scroll');
  const tabsNav = wrap.querySelector('.app-home-fuel-tabs');
  const tabs = wrap.querySelectorAll('.app-home-fuel-tab');
  const arr = Array.isArray(presets) ? presets : [];
  const singleKey = arr.length === 1 ? arr[0] : null;
  const multiSelect = arr.length > 1;
  tabs.forEach(function (btn) {
    const raw = btn.getAttribute('data-fuel');
    const v = raw != null ? String(raw).trim() : '';
    const on = singleKey != null && v === singleKey;
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.classList.toggle('app-home-fuel-tab--active', on);
  });
  if (tabsNav) {
    tabsNav.classList.toggle('app-home-fuel-tabs--multi', multiSelect);
    tabsNav.setAttribute(
      'aria-label',
      multiSelect
        ? 'Petrol type, ' + arr.length + ' types selected. Long-press a tab for advanced filters.'
        : 'Petrol type',
    );
  }
  homePositionFuelTabIndicator(scrollEl, true);
  homeSyncFuelTabsOverflow(scrollEl);
  if (singleKey && scrollEl) {
    const activeTab = scrollEl.querySelector('.app-home-fuel-tab[aria-selected="true"]');
    if (activeTab && typeof activeTab.scrollIntoView === 'function') {
      try {
        activeTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch (_) {}
    }
  }
}

function homeBuildRegionLabelEl(country, region, preset, opts) {
  const wrap = document.createElement('div');
  wrap.className = 'app-home-region-label';
  const countryEl = document.createElement('span');
  countryEl.className = 'app-home-region-country';
  countryEl.textContent = country || '';
  const placeRow = document.createElement('span');
  placeRow.className = 'app-home-region-place-row';
  const regionEl = document.createElement('span');
  regionEl.className = 'app-home-region-place';
  const fuelLabel = opts && opts.fuelLabel ? String(opts.fuelLabel).trim() : '';
  const placeParts = [region || '', fuelLabel].filter(Boolean);
  regionEl.textContent = placeParts.length > 1 ? placeParts.join(' · ') : placeParts[0] || '';
  placeRow.appendChild(regionEl);
  /* Only hide the badge when the caller says so. The grade text and the badge
     are complementary — the text carries the meaning, the badge is the glance. */
  const hideCheckmark = !!(opts && opts.hideCheckmark);
  if (!hideCheckmark) {
    const ck = homeCreateFuelCheckmarkEl(preset, 15);
    if (ck) placeRow.appendChild(ck);
  }
  if (opts && opts.subsidized) {
    const subEl = homeCreateSubsidizedBadgeEl();
    if (opts.subsidizedCompact) subEl.classList.add('ppx-subsidized-badge--compact');
    placeRow.appendChild(subEl);
  }
  wrap.appendChild(countryEl);
  wrap.appendChild(placeRow);
  return wrap;
}

/** Home spot column: always USD/L (sheet storage ccy → USD; USA rows → USD/gal). */
/**
 * Price for the markets table + Near You cards. Honours the "Show prices in USD"
 * setting: off (default) shows the market's own currency, matching what the
 * detail sheet already does — otherwise the same market reads "$0.50/L" in the
 * list but "MYR 1.99/L" when you open it.
 */
function homeFormatSpot(sym, value, decimals, countryId, unitOverride) {
  const x = parseFloat(String(value == null ? '' : value).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) return '—';

  const storage = countryId != null ? homeSheetStorageCurrency(countryId) : sym;
  /* Time machine: the only FX we hold is today's rate, so converting a price
     from years ago would silently attribute the currency's drift to the fuel.
     Fall through to the market's own currency instead — exact, if not
     comparable across markets. */
  const m = _homeAsOfMs != null ? null : ppxDisplayMult(storage || sym);

  /* No multiplier → show the market's own currency. This covers both 'local'
     AND a chosen currency with no FX rate: degrade to a real price rather than
     blanking the whole column. */
  if (m == null) {
    const dec = Number.isFinite(decimals) ? decimals : 2;
    return typeof fmtPerL === 'function'
      ? fmtPerL(sym, x, dec, countryId, unitOverride)
      : `${sym} ${x}/L`;
  }

  /* USD keeps the US per-gallon convention via the existing helper. */
  if (ppxCurrencyPref() === 'USD' && typeof formatUsdSpotDisplay === 'function') {
    return formatUsdSpotDisplay(x * m, countryId, 2, 2, unitOverride);
  }
  return `${ppxDisplayAmount(x * m * ppxUnitMult(countryId, unitOverride), 2)}${ppxUnitSuffix(countryId, unitOverride)}`;
}

/**
 * Price column header. Named for the ACTIVE display currency — it used to be
 * hardcoded to USD, which lied once any other currency could be chosen.
 */
function syncHomePriceColumnHeader(_countryFilterIds, _enriched) {
  const col = document.getElementById('app-home-th-price-col');
  const btn = document.getElementById('app-home-th-price');
  /* Rewound views fall back to each market's own currency (see homeFormatSpot),
     so the header has to stop advertising the chosen one — otherwise it reads
     "Price (USD)" over a column of IRR and VES, the same lie this function was
     written to remove. */
  const pref = _homeAsOfMs != null ? 'local' : ppxCurrencyPref();
  const label =
    typeof window.ppxT === 'function' ? window.ppxT('table.price') : 'Price';
  if (col) {
    /* Markets that quote per gallon show that figure as a subline; the column
       itself is always per litre so the ranking compares like with like. */
    col.title =
      pref === 'local'
        ? "Price in each market's own currency, per litre"
        : `Price in ${pref} per litre`;
  }
  if (btn) btn.textContent = pref === 'local' ? label : `${label} (${pref})`;
}

function homeDynSheetCacheKey(countryId) {
  return 'sheet' + countryId + 'Rows';
}

/** Legacy xxRows cache keys for countries not in `COUNTRY_SHEET_TAB_BY_ID`. */
var HOME_LEGACY_LOADER_KEY_BY_COUNTRY_ID = Object.freeze({
  4: 'afRows', 50: 'bdRows', 56: 'beRows', 64: 'btRows', 96: 'bnRows', 104: 'mmRows', 116: 'khRows',
  144: 'lkRows', 156: 'cnRows', 158: 'twRows', 188: 'crRows', 203: 'czRows', 208: 'dkRows', 242: 'fjRows',
  246: 'fiRows', 250: 'frRows', 320: 'gtRows', 348: 'huRows', 356: 'inRows', 360: 'idRows', 372: 'ieRows',
  376: 'ilRows', 392: 'jpRows', 398: 'kzRows', 400: 'joRows', 410: 'krRows', 417: 'kgRows', 418: 'laRows',
  422: 'lbRows', 458: 'myRows', 462: 'mvRows', 484: 'mxRows', 496: 'mnRows', 512: 'omRows', 524: 'npRows',
  578: 'noRows', 586: 'pkRows', 591: 'paRows', 608: 'phRows', 616: 'plRows', 620: 'ptRows', 626: 'tlRows',
  634: 'qaRows', 682: 'saRows', 702: 'sgRows', 704: 'vnRows', 724: 'esRows', 752: 'seRows', 756: 'chRows',
  762: 'tjRows', 764: 'thRows', 776: 'toRows', 784: 'aeRows', 795: 'tmRows', 801: 'auRows', 826: 'gbRows',
  840: 'usRows', 860: 'uzRows', 882: 'wsRows', 887: 'yeRows', 124: 'caRows', 344: 'hkRows', 364: 'irRows',
  368: 'iqRows', 380: 'itRows', 414: 'kwRows', 48: 'bhRows', 528: 'nlRows', 276: 'deRows', 40: 'atRows',
  554: 'nzRows',
});

function homeCacheLoaderKeyForCountryId(countryId) {
  const cid = +countryId;
  if (!Number.isFinite(cid)) return null;
  if (typeof HOME_COUNTRY_GROUPS !== 'undefined' && HOME_COUNTRY_GROUPS[cid]) {
    const children = HOME_COUNTRY_GROUPS[cid];
    if (children && children.length) return homeCacheLoaderKeyForCountryId(children[0]);
  }
  if (typeof COUNTRY_SHEET_TAB_BY_ID !== 'undefined' && COUNTRY_SHEET_TAB_BY_ID[cid]) {
    return homeDynSheetCacheKey(cid);
  }
  return HOME_LEGACY_LOADER_KEY_BY_COUNTRY_ID[cid] || null;
}

/** Cap on seed + neighbour countries whose caches get geo-boosted on first paint. */
var HOME_GEO_PRIORITY_COUNTRY_CAP = 12;

function homeGeoPriorityCountryIds(seedId) {
  const id = +seedId;
  if (!Number.isFinite(id)) return [];
  const out = [];
  const seen = new Set();
  function add(x) {
    const n = +x;
    if (!Number.isFinite(n) || seen.has(n)) return;
    if (typeof isHomeSelectableCountryId === 'function' && !isHomeSelectableCountryId(n)) return;
    seen.add(n);
    out.push(n);
  }
  add(id);
  const neighborMap =
    typeof DASHBOARD_COUNTRY_NEIGHBORS !== 'undefined' && DASHBOARD_COUNTRY_NEIGHBORS
      ? DASHBOARD_COUNTRY_NEIGHBORS
      : typeof HOME_COUNTRY_NEIGHBORS !== 'undefined' && HOME_COUNTRY_NEIGHBORS
        ? HOME_COUNTRY_NEIGHBORS
        : null;
  const neighbors = neighborMap ? neighborMap[id] : null;
  if (Array.isArray(neighbors)) neighbors.forEach(add);
  return out.slice(0, HOME_GEO_PRIORITY_COUNTRY_CAP);
}

function homeReorderLoadersForGeo(loaders, countryIds) {
  if (!loaders || !loaders.length || !countryIds || !countryIds.length) return loaders;
  const byKey = new Map(loaders.map(function (l) { return [l.key, l]; }));
  const priority = [];
  const seen = new Set();
  countryIds.forEach(function (cid) {
    const key = homeCacheLoaderKeyForCountryId(cid);
    if (!key || seen.has(key)) return;
    const loader = byKey.get(key);
    if (!loader) return;
    seen.add(key);
    priority.push(loader);
  });
  if (!priority.length) return loaders;
  const rest = loaders.filter(function (l) { return !seen.has(l.key); });
  return priority.concat(rest);
}

function homeMarkLoaderParsed(key) {
  if (!key) return;
  if (!_homeParsedLoaderKeys) _homeParsedLoaderKeys = new Set();
  _homeParsedLoaderKeys.add(key);
}

function homeLoaderAlreadyParsed(key, caches) {
  if (!key) return true;
  if (_homeParsedLoaderKeys && _homeParsedLoaderKeys.has(key)) return true;
  if (caches && Array.isArray(caches[key]) && caches[key].length > 0) return true;
  return false;
}

/** Wait briefly for `/api/v1/geo` so the first paint parse queue can be reordered. */
async function homeTryAwaitGeoForBoot() {
  try {
    startHomeGeoDetection();
  } catch (_) {}
  if (_homeGeoCountryId != null) return _homeGeoCountryId;
  if (_homeGeoResolved) return null;
  const maxMs =
    typeof HOME_GEO_BOOT_WAIT_MS === 'number' && HOME_GEO_BOOT_WAIT_MS > 0
      ? HOME_GEO_BOOT_WAIT_MS
      : 0;
  if (!maxMs || !_homeGeoFetchPromise) return null;
  return new Promise(function (resolve) {
    let done = false;
    function finish(id) {
      if (done) return;
      done = true;
      resolve(id != null ? id : _homeGeoCountryId);
    }
    const t = setTimeout(function () { finish(_homeGeoCountryId); }, maxMs);
    _homeGeoFetchPromise
      .then(function (id) {
        clearTimeout(t);
        finish(id);
      })
      .catch(function () {
        clearTimeout(t);
        finish(null);
      });
  });
}

/** Parse geo country + neighbors if they were not in the first boot batch. */
async function homeBoostGeoPriorityCaches(caches, opts) {
  if (_homeGeoCountryId == null || !caches) return caches;
  const countryIds = homeGeoPriorityCountryIds(_homeGeoCountryId);
  if (!countryIds.length) return caches;
  const byKey = new Map(getHomeCacheLoaders().map(function (l) { return [l.key, l]; }));
  const todo = [];
  countryIds.forEach(function (cid) {
    const key = homeCacheLoaderKeyForCountryId(cid);
    if (!key || homeLoaderAlreadyParsed(key, caches)) return;
    const loader = byKey.get(key);
    if (loader) todo.push(loader);
  });
  if (!todo.length) return caches;
  await runHomeCacheLoaders(todo, caches, opts || {});
  if (_homeDataCache) {
    bumpHomeDataVersion();
    await ppxYieldToMain();
    void renderAppHomeTbody();
    scheduleHomeCarouselRender();
    try {
      renderHomeNearYouCard();
    } catch (_) {}
  }
  return caches;
}

function homeBoostGeoPriorityCachesIfNeeded() {
  if (_homeGeoCountryId == null) return Promise.resolve();
  const caches = _homeDataCache && _homeDataCache.caches;
  if (!caches) {
    _homeGeoBoostPending = true;
    return Promise.resolve();
  }
  _homeGeoBoostPending = false;
  return homeBoostGeoPriorityCaches(caches, { bundlePreloaded: !!_homeBundleWarmOk });
}

/**
 * Time machine cutoff, in ms. When set, every consumer of a market's series sees
 * only what had been published by then.
 *
 * Applied in one place — the single function every surface already goes through
 * to get a series — so the table, the highlights and the detail sheet physically
 * cannot disagree about what "now" means.
 */
let _homeAsOfMs = null;
function homeSetAsOfMs(ms) {
  _homeAsOfMs = Number.isFinite(ms) ? ms : null;
  /* Rewinding to 2016 against the summary tier would show empty rows, so pull
     the full history in. Normally already resolved by the idle upgrade; this
     covers a deep link straight to /time-machine. */
  if (_homeAsOfMs != null && _homeBundleTier === 'summary') {
    void ensureHomeFullBundleDepth().then(function (ok) {
      if (ok && _homeAsOfMs != null) void renderAppHomeTbody();
    });
  }
}
function homeGetAsOfMs() {
  return _homeAsOfMs;
}

function homeFilterSeries(row, c) {
  const series = homeFilterSeriesRaw(row, c);
  if (_homeAsOfMs == null || !Array.isArray(series) || !series.length) return series;
  const out = [];
  for (let i = 0; i < series.length; i++) {
    const ms = parseRowDateMs(series[i].date);
    if (Number.isFinite(ms) && ms <= _homeAsOfMs) out.push(series[i]);
  }
  return out;
}

function homeFilterSeriesRaw(row, c) {
  const cid = +row.countryId;
  if (typeof COUNTRY_SHEET_TAB_BY_ID !== 'undefined' && COUNTRY_SHEET_TAB_BY_ID[cid]) {
    const dk = homeDynSheetCacheKey(cid);
    if (c[dk]) return sortRowsByDate(c[dk] || []);
  }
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

function homeRowStats(seriesAsc, priceKey, sym, dec, countryId) {
  if (!seriesAsc.length) {
    return { spot: '—', w: null, m: null, mo3: null, ytd: null, y: null, latestMs: NaN };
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
    return { spot: '—', w: null, m: null, mo3: null, ytd: null, y: null, latestMs: NaN };
  }
  const wPast = homeFindValueAtOrBefore(seriesAsc, priceKey, latestMs - 7 * MS_PER_DAY);
  const mPast = homeFindValueAtOrBefore(seriesAsc, priceKey, latestMs - 30 * MS_PER_DAY);
  const mo3Past = homeFindValueAtOrBefore(seriesAsc, priceKey, latestMs - 90 * MS_PER_DAY);
  const ytdPast = homeFindValueAtOrBefore(seriesAsc, priceKey, homeYearStartUtcMs(latestMs));
  const yPast = homeFindValueAtOrBefore(seriesAsc, priceKey, latestMs - 365 * MS_PER_DAY);
  /* Markets that quote per gallon (the US, under the default 'auto' unit) also
     carry a per-litre rendering, so a table mixing them with per-litre markets
     can show one comparable unit and keep the native figure as a subline. */
  const quotesPerGallon =
    typeof ppxUnitPref === 'function' &&
    ppxUnitPref() === 'auto' &&
    typeof ppxCountryUsesUsdPerGallon === 'function' &&
    ppxCountryUsesUsdPerGallon(countryId);
  return {
    spot: homeFormatSpot(sym, latestVal, dec, countryId),
    spotPerLitre: quotesPerGallon ? homeFormatSpot(sym, latestVal, dec, countryId, 'L') : null,
    w: homePctChange(latestVal, wPast),
    m: homePctChange(latestVal, mPast),
    mo3: homePctChange(latestVal, mo3Past),
    ytd: homePctChange(latestVal, ytdPast),
    y: homePctChange(latestVal, yPast),
    latestMs,
  };
}

/** Simple freshness for home table rows. Mirrors logic in compare-engine. */
function homeFreshness(stOrMs, nowMs) {
  const ms = (stOrMs && typeof stOrMs === 'object') ? stOrMs.latestMs : stOrMs;
  if (!Number.isFinite(ms)) return { band: 'dead', days: null };
  /* Rewound: age is the gap between the reading and the date being asked about,
     not the gap to today. Otherwise a 2019 view labels every row "2700d", which
     says nothing about whether that market was current at the time. */
  const now = Number.isFinite(nowMs) ? nowMs : (_homeAsOfMs != null ? _homeAsOfMs : Date.now());
  const days = Math.max(0, Math.floor((now - ms) / 86400000));
  if (days <= 7) return { band: 'fresh', days };
  if (days <= 14) return { band: 'warn', days };
  return { band: 'stale', days };
}

/** Append a polished freshness indicator span to a price container element. */
function appendFreshnessTo(el, f) {
  if (!el || !f || !f.band || f.band === 'dead' || !Number.isFinite(f.days)) return;
  const span = document.createElement('span');
  span.className = 'ppx-freshness ppx-freshness--' + f.band;
  const label = f.days === 0 ? 'today' : f.days + 'd';
  span.textContent = ' ' + label;
  el.appendChild(span);
}

/** Per-country fuel presets with consumer subsidy (assets/fuel-subsidies.json; sync via scripts/sync-fuel-subsidies.mjs). */
const FUEL_SUBSIDY_RULES = Object.freeze({
  12: ['diesel', 'premium', 'regular'],
  24: ['diesel', 'premium', 'regular'],
  31: ['diesel', 'premium', 'regular'],
  48: ['diesel', 'entry', 'premium', 'regular'],
  64: ['diesel', 'entry'],
  68: ['diesel', 'regular'],
  96: ['diesel', 'premium', 'regular'],
  120: ['diesel', 'premium', 'regular'],
  170: ['diesel'],
  192: ['diesel', 'premium', 'regular'],
  218: ['diesel', 'regular'],
  320: ['diesel', 'entry', 'premium'],
  328: ['diesel', 'premium', 'regular'],
  336: ['diesel', 'premium', 'regular'],
  360: ['entry'],
  364: ['entry', 'regular'],
  368: ['diesel'],
  414: ['diesel', 'entry', 'regular'],
  434: ['diesel', 'premium', 'regular'],
  458: ['diesel_budi', 'ron95_budi95'],
  462: ['diesel', 'entry'],
  470: ['diesel', 'premium', 'regular'],
  558: ['diesel', 'premium', 'regular'],
  682: ['entry', 'regular'],
  740: ['diesel', 'premium', 'regular'],
  780: ['diesel', 'regular'],
  788: ['diesel', 'premium', 'regular'],
  795: ['diesel', 'entry', 'regular'],
  818: ['diesel', 'premium', 'regular'],
  862: ['diesel', 'premium', 'regular'],
});

/** Map dashboard/compare preset tokens to fuel_subsidies.csv `sheet_column` keys. */
function normalizeSubsidyPreset(preset) {
  const p = String(preset || '').trim();
  if (p === 'mid') return 'regular';
  if (p === 'my_budiesel') return 'diesel_budi';
  if (p === 'my_budi95') return 'ron95_budi95';
  if (p === 'premium_diesel') return 'diesel_plus';
  if (p === 'premium_plus') return 'premium_2';
  return p;
}

/** True when CSV marks this country + fuel preset as subsidised (consumer-facing cap/subsidy). */
function isSubsidizedCountry(countryId, preset) {
  const id = +countryId;
  if (!Number.isFinite(id) || id <= 0) return false;
  const rules = FUEL_SUBSIDY_RULES[id];
  if (!rules || !rules.length) return false;
  const key = normalizeSubsidyPreset(preset);
  if (!key) return false;
  return rules.includes(key);
}

/** Rows with no sheet price or no USD conversion show em dash — omit them from the table. */
function homeRowHasUsdSpot(st) {
  const s = st && st.spot;
  if (s == null) return false;
  const t = String(s).trim();
  if (t === '' || t === '\u2014' || t === '-') return false;
  return true;
}

function homeSheetRowsCatch(url) {
  return ensureSheetRows(url).catch(function (e) {
    console.warn('Home sheet fetch failed:', e);
    return [];
  });
}

function homeParseWorkerSupported() {
  return typeof Worker !== 'undefined';
}

function homeCurrentBundlePayload() {
  if (_homeLastBundleJson && _homeLastBundleJson.sheets) return _homeLastBundleJson;
  try {
    if (typeof localStorage === 'undefined') return null;
    var raw = localStorage.getItem(HOME_BUNDLE_LS_KEY);
    if (!raw) raw = localStorage.getItem(LEGACY_BUNDLE_LS_KEY);
    if (!raw) return null;
    var cached = JSON.parse(raw);
    if (!cached || !cached.sheets) return null;
    return { my: cached.my, sheets: cached.sheets };
  } catch (_) {
    return null;
  }
}

function homeLegacySheetUrlForLoaderKey(key) {
  switch (key) {
    case 'sgRows': return SG_SHEET_URL;
    case 'cnRows': return CN_SHEET_URL;
    case 'twRows': return TW_SHEET_URL;
    case 'jpRows': return JP_SHEET_URL;
    case 'krRows': return KR_SHEET_URL;
    case 'hkRows': return HK_SHEET_URL;
    case 'bnRows': return BN_SHEET_URL;
    case 'thRows': return TH_SHEET_URL;
    case 'phRows': return PH_SHEET_URL;
    case 'idRows': return ID_SHEET_URL;
    case 'khRows': return KH_SHEET_URL;
    case 'laRows': return LA_SHEET_URL;
    case 'mmRows': return MM_SHEET_URL;
    case 'vnRows': return VN_SHEET_URL;
    case 'inRows': return IN_SHEET_URL;
    case 'mnRows': return MN_SHEET_URL;
    case 'pkRows': return PK_SHEET_URL;
    case 'bdRows': return BD_SHEET_URL;
    case 'lkRows': return LK_SHEET_URL;
    case 'npRows': return NP_SHEET_URL;
    case 'btRows': return BT_SHEET_URL;
    case 'mvRows': return MV_SHEET_URL;
    case 'afRows': return AF_SHEET_URL;
    case 'kzRows': return KZ_SHEET_URL;
    case 'uzRows': return UZ_SHEET_URL;
    case 'kgRows': return KG_SHEET_URL;
    case 'tjRows': return TJ_SHEET_URL;
    case 'tmRows': return TM_SHEET_URL;
    case 'aeRows': return AE_SHEET_URL;
    case 'saRows': return SA_SHEET_URL;
    case 'qaRows': return QA_SHEET_URL;
    case 'kwRows': return KW_SHEET_URL;
    case 'bhRows': return BH_SHEET_URL;
    case 'omRows': return OM_SHEET_URL;
    case 'tlRows': return TL_SHEET_URL;
    case 'ilRows': return IL_SHEET_URL;
    case 'joRows': return JO_SHEET_URL;
    case 'lbRows': return LB_SHEET_URL;
    case 'iqRows': return IQ_SHEET_URL;
    case 'irRows': return IR_SHEET_URL;
    case 'yeRows': return YE_SHEET_URL;
    case 'usRows': return US_SHEET_URL;
    case 'caRows': return CA_SHEET_URL;
    case 'mxRows': return MX_SHEET_URL;
    case 'auRows': return AU_SHEET_URL;
    case 'gtRows':
      try { return GT_SHEET_URL; } catch (_) { return homeResolvedSheetUrl(null, 'Guatemala'); }
    case 'crRows':
      try { return CR_SHEET_URL; } catch (_) { return homeResolvedSheetUrl(null, 'Costa Rica'); }
    case 'paRows':
      try { return PA_SHEET_URL; } catch (_) { return homeResolvedSheetUrl(null, 'Panama'); }
    case 'gbRows': return GB_SHEET_URL;
    case 'ieRows': return IE_SHEET_URL;
    case 'frRows': return FR_SHEET_URL;
    case 'deRows': return DE_SHEET_URL;
    case 'nlRows': return NL_SHEET_URL;
    case 'beRows': return BE_SHEET_URL;
    case 'chRows': return CH_SHEET_URL;
    case 'atRows': return AT_SHEET_URL;
    case 'itRows': return IT_SHEET_URL;
    case 'esRows': return ES_SHEET_URL;
    case 'ptRows': return PT_SHEET_URL;
    case 'dkRows': return DK_SHEET_URL;
    case 'noRows': return NO_SHEET_URL;
    case 'seRows': return SE_SHEET_URL;
    case 'fiRows': return FI_SHEET_URL;
    case 'plRows': return PL_SHEET_URL;
    case 'czRows': return CZ_SHEET_URL;
    case 'huRows': return HU_SHEET_URL;
    case 'nzRows': return NZ_SHEET_URL;
    case 'fjRows': return FJ_SHEET_URL;
    case 'wsRows': return WS_SHEET_URL;
    case 'toRows': return TO_SHEET_URL;
    default:
      return null;
  }
}

function homeAnnotateLoaderSheetUrl(loader) {
  if (!loader || loader.sheetUrl) return;
  if (loader.key === 'myRows') return;
  const dyn = /^sheet(\d+)Rows$/.exec(loader.key);
  if (dyn && typeof COUNTRY_SHEET_TAB_BY_ID !== 'undefined') {
    const tab = COUNTRY_SHEET_TAB_BY_ID[+dyn[1]];
    if (tab) loader.sheetUrl = homeResolvedSheetUrl(null, tab);
    return;
  }
  loader.sheetUrl = homeLegacySheetUrlForLoaderKey(loader.key) || '';
}

/** Mirror `api/_lib/sheet-tab-resolve.js` — bundle keys vs workbook slug tabs. */
var HOME_LEGACY_DISPLAY_TAB = {
  "côte d'ivoire": 'ivory_coast',
  'democratic republic of the congo': 'drc',
  'republic of the congo': 'republic_of_congo',
};

function homeUnderscoreSheetTabName(tab) {
  return String(tab || '')
    .trim()
    .toLowerCase()
    .replace(/-/g, '_')
    .replace(/\s+/g, '_');
}

function homeSheetTabFetchCandidates(tab) {
  const primary = String(tab || '').trim();
  const slug = homeUnderscoreSheetTabName(primary);
  const legacyKey = primary.toLowerCase();
  const legacyTab = HOME_LEGACY_DISPLAY_TAB[legacyKey];
  const out = [];
  const seen = new Set();
  for (const c of [legacyTab, primary, slug]) {
    if (c && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}

/** Resolve bundle CSV text when loader gviz tab differs from bundle object key. */
function homeBundleKeysForGvizTab(gvizTab, sheets) {
  const out = [];
  const seen = new Set();
  function add(k) {
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  homeSheetTabFetchCandidates(gvizTab).forEach(add);
  if (sheets && typeof sheets === 'object') {
    Object.keys(sheets).forEach(function (bk) {
      if (homeSheetTabFetchCandidates(bk).indexOf(gvizTab) >= 0) add(bk);
    });
  }
  return out;
}

function homeBundleCsvTextForLoader(loader, bundlePayload) {
  const sheets = bundlePayload && bundlePayload.sheets ? bundlePayload.sheets : null;
  if (loader.key === 'myRows') {
    return bundlePayload && typeof bundlePayload.my === 'string' ? bundlePayload.my : '';
  }
  const url = loader.sheetUrl || '';
  if (!url) return '';
  let text = typeof peekSheetPreloadText === 'function' ? peekSheetPreloadText(url) : '';
  if (text) return text;
  let gvizTab = '';
  try {
    gvizTab = new URL(url).searchParams.get('sheet') || '';
  } catch (_) {}
  if (!gvizTab || !sheets) return '';
  const keys = homeBundleKeysForGvizTab(gvizTab, sheets);
  for (let i = 0; i < keys.length; i++) {
    const candidate = sheets[keys[i]];
    if (typeof candidate === 'string' && candidate) return candidate;
  }
  return '';
}

function homeBuildWorkerParseJobs(loaders, bundlePayload) {
  const jobs = [];
  (loaders || []).forEach(function (loader) {
    if (!loader || !loader.key) return;
    homeAnnotateLoaderSheetUrl(loader);
    if (loader.key === 'myRows') {
      jobs.push({
        key: 'myRows',
        myText: bundlePayload && typeof bundlePayload.my === 'string' ? bundlePayload.my : '',
      });
      return;
    }
    const url = loader.sheetUrl || '';
    if (!url) return;
    const text = homeBundleCsvTextForLoader(loader, bundlePayload);
    jobs.push({ key: loader.key, url: url, text: text });
  });
  return jobs;
}

function homeMergeParsedIntoEmptyCaches(parsed, loaders) {
  const out = homeEmptyCaches();
  (loaders || []).forEach(function (loader) {
    if (!loader || !loader.key) return;
    if (Array.isArray(parsed[loader.key])) out[loader.key] = parsed[loader.key];
  });
  return out;
}

function homeSeedCachesAfterWorkerParse(caches, loaders) {
  (loaders || []).forEach(function (loader) {
    if (!loader || !loader.key) return;
    homeAnnotateLoaderSheetUrl(loader);
    if (loader.key === 'myRows') {
      if (typeof seedMalaysiaRowsCache === 'function' && Array.isArray(caches.myRows)) {
        seedMalaysiaRowsCache(caches.myRows);
      }
      return;
    }
    const url = loader.sheetUrl;
    const rows = caches[loader.key];
    if (url && typeof seedSheetCacheEntry === 'function' && Array.isArray(rows)) {
      seedSheetCacheEntry(url, rows);
    }
  });
}

function homeParseCachesInWorker(loaders, bundlePayload) {
  return new Promise(function (resolve, reject) {
    var worker;
    try {
      worker = new Worker(HOME_PARSE_WORKER_URL);
    } catch (err) {
      reject(err);
      return;
    }
    var reqId = String(Date.now()) + '-' + String(Math.random()).slice(2);
    var jobs = homeBuildWorkerParseJobs(loaders, bundlePayload);
    var timeout = setTimeout(function () {
      try { worker.terminate(); } catch (_) {}
      reject(new Error('home parse worker timeout'));
    }, HOME_PARSE_WORKER_TIMEOUT_MS);
    worker.onmessage = function (e) {
      var data = e.data || {};
      if (data.type !== 'done' || data.id !== reqId) return;
      clearTimeout(timeout);
      try { worker.terminate(); } catch (_) {}
      resolve(data.caches || {});
    };
    worker.onerror = function (err) {
      clearTimeout(timeout);
      try { worker.terminate(); } catch (_) {}
      reject(err);
    };
    worker.postMessage({ type: 'parse', id: reqId, jobs: jobs });
  });
}

/** Parse every market tab before first table paint (worker when bundle RAM is warm). */
async function homeParseAllHomeCaches() {
  const loaders = homeAllCacheLoadersOrdered();
  loaders.forEach(homeAnnotateLoaderSheetUrl);
  const bundlePayload = homeCurrentBundlePayload();
  // Seed FX from the bundle's overview tab before first paint so every market
  // (not just the 61 baked-in currencies) has a USD spot on the first render.
  homeSeedUsdRatesFromBundle(bundlePayload);
  if (typeof USD_RATES !== 'undefined') _homeUsdRatesAtPaint = Object.keys(USD_RATES).length;
  if (_homeBundleWarmOk && bundlePayload && homeParseWorkerSupported()) {
    try {
      const parsed = await homeParseCachesInWorker(loaders, bundlePayload);
      const out = homeMergeParsedIntoEmptyCaches(parsed, loaders);
      homeSeedCachesAfterWorkerParse(out, loaders);
      loaders.forEach(function (l) { homeMarkLoaderParsed(l.key); });
      return out;
    } catch (e) {
      console.warn('Home worker parse failed, falling back to main thread', e);
    }
  }
  if (_homeBundleWarmOk) {
    return preloadHomeCaches({ bundlePreloaded: true });
  }
  const phase1 = await preloadHomeCachesPhase1({ bundlePreloaded: false });
  return preloadHomeCachesPhase2(phase1, { bundlePreloaded: false });
}

/** Resolve a sheet URL when config.js may be an older cached build (missing new *_SHEET_URL globals). */
function homeResolvedSheetUrl(preferred, tabName) {
  if (typeof preferred === 'string' && preferred.trim()) return preferred;
  if (typeof SHEET_ID === 'string' && SHEET_ID && tabName) {
    return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
  }
  return '';
}

function homeEmptyCaches() {
  const out = {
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
  if (typeof COUNTRY_SHEET_TAB_BY_ID !== 'undefined') {
    Object.keys(COUNTRY_SHEET_TAB_BY_ID).forEach(function (idStr) {
      out[homeDynSheetCacheKey(+idStr)] = [];
    });
  }
  return out;
}

var _homeCacheLoaders = null;

function getHomeCacheLoaders() {
  if (_homeCacheLoaders) return _homeCacheLoaders;
  _homeCacheLoaders = [
    {
      key: 'myRows',
      load: function () {
        return ensureMalaysiaRows().catch(function (e) {
          console.warn('Home fetch failed: Malaysia', e);
          return [];
        });
      },
    },
    { key: 'sgRows', load: function () { return homeSheetRowsCatch(SG_SHEET_URL); } },
    { key: 'cnRows', load: function () { return homeSheetRowsCatch(CN_SHEET_URL); } },
    { key: 'twRows', load: function () { return homeSheetRowsCatch(TW_SHEET_URL); } },
    { key: 'jpRows', load: function () { return homeSheetRowsCatch(JP_SHEET_URL); } },
    { key: 'krRows', load: function () { return homeSheetRowsCatch(KR_SHEET_URL); } },
    { key: 'hkRows', load: function () { return homeSheetRowsCatch(HK_SHEET_URL); } },
    { key: 'bnRows', load: function () { return homeSheetRowsCatch(BN_SHEET_URL); } },
    { key: 'thRows', load: function () { return homeSheetRowsCatch(TH_SHEET_URL); } },
    { key: 'phRows', load: function () { return homeSheetRowsCatch(PH_SHEET_URL); } },
    { key: 'idRows', load: function () { return homeSheetRowsCatch(ID_SHEET_URL); } },
    { key: 'khRows', load: function () { return homeSheetRowsCatch(KH_SHEET_URL); } },
    { key: 'laRows', load: function () { return homeSheetRowsCatch(LA_SHEET_URL); } },
    { key: 'mmRows', load: function () { return homeSheetRowsCatch(MM_SHEET_URL); } },
    { key: 'vnRows', load: function () { return homeSheetRowsCatch(VN_SHEET_URL); } },
    { key: 'inRows', load: function () { return homeSheetRowsCatch(IN_SHEET_URL); } },
    { key: 'mnRows', load: function () { return homeSheetRowsCatch(MN_SHEET_URL); } },
    { key: 'pkRows', load: function () { return homeSheetRowsCatch(PK_SHEET_URL); } },
    { key: 'bdRows', load: function () { return homeSheetRowsCatch(BD_SHEET_URL); } },
    { key: 'lkRows', load: function () { return homeSheetRowsCatch(LK_SHEET_URL); } },
    { key: 'npRows', load: function () { return homeSheetRowsCatch(NP_SHEET_URL); } },
    { key: 'btRows', load: function () { return homeSheetRowsCatch(BT_SHEET_URL); } },
    { key: 'mvRows', load: function () { return homeSheetRowsCatch(MV_SHEET_URL); } },
    { key: 'afRows', load: function () { return homeSheetRowsCatch(AF_SHEET_URL); } },
    { key: 'kzRows', load: function () { return homeSheetRowsCatch(KZ_SHEET_URL); } },
    { key: 'uzRows', load: function () { return homeSheetRowsCatch(UZ_SHEET_URL); } },
    { key: 'kgRows', load: function () { return homeSheetRowsCatch(KG_SHEET_URL); } },
    { key: 'tjRows', load: function () { return homeSheetRowsCatch(TJ_SHEET_URL); } },
    { key: 'tmRows', load: function () { return homeSheetRowsCatch(TM_SHEET_URL); } },
    { key: 'aeRows', load: function () { return homeSheetRowsCatch(AE_SHEET_URL); } },
    { key: 'saRows', load: function () { return homeSheetRowsCatch(SA_SHEET_URL); } },
    { key: 'qaRows', load: function () { return homeSheetRowsCatch(QA_SHEET_URL); } },
    { key: 'kwRows', load: function () { return homeSheetRowsCatch(KW_SHEET_URL); } },
    { key: 'bhRows', load: function () { return homeSheetRowsCatch(BH_SHEET_URL); } },
    { key: 'omRows', load: function () { return homeSheetRowsCatch(OM_SHEET_URL); } },
    { key: 'tlRows', load: function () { return homeSheetRowsCatch(TL_SHEET_URL); } },
    { key: 'ilRows', load: function () { return homeSheetRowsCatch(IL_SHEET_URL); } },
    { key: 'joRows', load: function () { return homeSheetRowsCatch(JO_SHEET_URL); } },
    { key: 'lbRows', load: function () { return homeSheetRowsCatch(LB_SHEET_URL); } },
    { key: 'iqRows', load: function () { return homeSheetRowsCatch(IQ_SHEET_URL); } },
    { key: 'irRows', load: function () { return homeSheetRowsCatch(IR_SHEET_URL); } },
    { key: 'yeRows', load: function () { return homeSheetRowsCatch(YE_SHEET_URL); } },
    { key: 'usRows', load: function () { return homeSheetRowsCatch(US_SHEET_URL); } },
    { key: 'caRows', load: function () { return homeSheetRowsCatch(CA_SHEET_URL); } },
    { key: 'mxRows', load: function () { return homeSheetRowsCatch(MX_SHEET_URL); } },
    { key: 'auRows', load: function () { return homeSheetRowsCatch(AU_SHEET_URL); } },
    {
      key: 'gtRows',
      load: function () {
        var url = '';
        try { url = GT_SHEET_URL; } catch (_) {}
        return homeSheetRowsCatch(homeResolvedSheetUrl(url, 'Guatemala'));
      },
    },
    {
      key: 'crRows',
      load: function () {
        var url = '';
        try { url = CR_SHEET_URL; } catch (_) {}
        return homeSheetRowsCatch(homeResolvedSheetUrl(url, 'Costa Rica'));
      },
    },
    {
      key: 'paRows',
      load: function () {
        var url = '';
        try { url = PA_SHEET_URL; } catch (_) {}
        return homeSheetRowsCatch(homeResolvedSheetUrl(url, 'Panama'));
      },
    },
    { key: 'gbRows', load: function () { return homeSheetRowsCatch(GB_SHEET_URL); } },
    { key: 'ieRows', load: function () { return homeSheetRowsCatch(IE_SHEET_URL); } },
    { key: 'frRows', load: function () { return homeSheetRowsCatch(FR_SHEET_URL); } },
    { key: 'deRows', load: function () { return homeSheetRowsCatch(DE_SHEET_URL); } },
    { key: 'nlRows', load: function () { return homeSheetRowsCatch(NL_SHEET_URL); } },
    { key: 'beRows', load: function () { return homeSheetRowsCatch(BE_SHEET_URL); } },
    { key: 'chRows', load: function () { return homeSheetRowsCatch(CH_SHEET_URL); } },
    { key: 'atRows', load: function () { return homeSheetRowsCatch(AT_SHEET_URL); } },
    { key: 'itRows', load: function () { return homeSheetRowsCatch(IT_SHEET_URL); } },
    { key: 'esRows', load: function () { return homeSheetRowsCatch(ES_SHEET_URL); } },
    { key: 'ptRows', load: function () { return homeSheetRowsCatch(PT_SHEET_URL); } },
    { key: 'dkRows', load: function () { return homeSheetRowsCatch(DK_SHEET_URL); } },
    { key: 'noRows', load: function () { return homeSheetRowsCatch(NO_SHEET_URL); } },
    { key: 'seRows', load: function () { return homeSheetRowsCatch(SE_SHEET_URL); } },
    { key: 'fiRows', load: function () { return homeSheetRowsCatch(FI_SHEET_URL); } },
    { key: 'plRows', load: function () { return homeSheetRowsCatch(PL_SHEET_URL); } },
    { key: 'czRows', load: function () { return homeSheetRowsCatch(CZ_SHEET_URL); } },
    { key: 'huRows', load: function () { return homeSheetRowsCatch(HU_SHEET_URL); } },
    { key: 'nzRows', load: function () { return homeSheetRowsCatch(NZ_SHEET_URL); } },
    { key: 'fjRows', load: function () { return homeSheetRowsCatch(FJ_SHEET_URL); } },
    { key: 'wsRows', load: function () { return homeSheetRowsCatch(WS_SHEET_URL); } },
    { key: 'toRows', load: function () { return homeSheetRowsCatch(TO_SHEET_URL); } },
  ];
  appendDynamicSheetCacheLoaders(_homeCacheLoaders);
  _homeCacheLoaders.forEach(homeAnnotateLoaderSheetUrl);
  return _homeCacheLoaders;
}

function appendDynamicSheetCacheLoaders(loaders) {
  if (typeof COUNTRY_SHEET_TAB_BY_ID === 'undefined') return;
  const seen = new Set(loaders.map(function (l) { return l.key; }));
  Object.keys(COUNTRY_SHEET_TAB_BY_ID).forEach(function (idStr) {
    const id = +idStr;
    const tab = COUNTRY_SHEET_TAB_BY_ID[id];
    if (!tab) return;
    const key = homeDynSheetCacheKey(id);
    if (seen.has(key)) return;
    seen.add(key);
    loaders.push({
      key: key,
      load: function () {
        return homeSheetRowsCatch(homeResolvedSheetUrl(null, tab));
      },
    });
  });
}

function homeCacheLoadersPhase1() {
  const phase1 = homePhase1LoaderKeySet();
  return getHomeCacheLoaders().filter(function (loader) {
    return phase1.has(loader.key);
  });
}

function homeCacheLoadersPhase2() {
  const phase1 = homePhase1LoaderKeySet();
  return getHomeCacheLoaders().filter(function (loader) {
    return !phase1.has(loader.key);
  });
}

function homeAllCacheLoadersOrdered() {
  return homeCacheLoadersPhase1().concat(homeCacheLoadersPhase2());
}

async function runHomeCacheLoaders(loaders, out, opts) {
  const bundlePreloaded = !!(opts && opts.bundlePreloaded);
  const chunkSize = bundlePreloaded
    ? loaders.length
    : typeof HOME_CACHE_LOADER_CHUNK === 'number' && HOME_CACHE_LOADER_CHUNK > 0
      ? HOME_CACHE_LOADER_CHUNK
      : 24;
  for (let i = 0; i < loaders.length; i += chunkSize) {
    const chunk = loaders.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map(function (loader) {
        return Promise.resolve()
          .then(function () {
            return loader.load();
          })
          .catch(function (e) {
            console.warn('Home cache loader failed:', loader.key, e);
            return [];
          });
      }),
    );
    for (let j = 0; j < chunk.length; j++) {
      out[chunk[j].key] = results[j];
      homeMarkLoaderParsed(chunk[j].key);
    }
    if (!bundlePreloaded && i + chunkSize < loaders.length) {
      await ppxYieldToMain();
    }
  }
  return out;
}

async function preloadHomeCachesPhase1(opts) {
  const out = homeEmptyCaches();
  await runHomeCacheLoaders(homeCacheLoadersPhase1(), out, opts);
  return out;
}

async function preloadHomeCachesPhase2(phase1, opts) {
  const out = phase1 || homeEmptyCaches();
  await runHomeCacheLoaders(homeCacheLoadersPhase2(), out, opts);
  return out;
}

async function preloadHomeCaches(opts) {
  const out = homeEmptyCaches();
  await runHomeCacheLoaders(homeAllCacheLoadersOrdered(), out, opts);
  return out;
}

/** Bundle fallback only: parse long-tail tabs after phase-1 first paint. */
function scheduleHomePhase2CacheWarm(phase1Caches, bundlePreloaded) {
  if (_homePhase2WarmStarted) return _homeWarmPhase2Promise;
  _homePhase2WarmStarted = true;
  const base = phase1Caches || homeEmptyCaches();
  _homeWarmPhase2Promise = preloadHomeCachesPhase2(base, { bundlePreloaded: !!bundlePreloaded })
    .then(async function (full) {
      if (!_homeDataCache) return full;
      _homeDataCache.caches = full;
      bumpHomeDataVersion();
      await ppxYieldToMain();
      void renderAppHomeTbody();
      scheduleHomeCarouselRender();
      scheduleHomeListEnrichIdle();
      return full;
    })
    .catch(function (e) {
      console.warn('Home phase-2 cache warm failed', e);
      return base;
    });
  return _homeWarmPhase2Promise;
}

/**
 * Second act of the two-tier load: fetch the full history once the table is up.
 *
 * Boot paints from `?tier=summary` — the latest reading per market plus the
 * rows the change columns compare against, about a tenth of the bytes. Every
 * number in the table is identical under both tiers (the summary keeps exactly
 * the rows `homeFindValueAtOrBefore` would land on), so this repaint moves
 * nothing on screen. What it restores is depth: detail charts, the 5Y tab and
 * the time machine all read the parsed caches, and those need whole series.
 */
function ensureHomeFullBundleDepth() {
  if (_homeDepthUpgradePromise) return _homeDepthUpgradePromise;
  if (_homeBundleTier !== 'summary') return Promise.resolve(false);
  _homeDepthUpgradePromise = (async function () {
    try {
      const res = await fetch('/api/home-bundle', { cache: 'default' });
      if (!res.ok) return false;
      const json = await res.json();
      if (!json || json.error || !json.sheets) return false;
      _homeLastBundleJson = { my: json.my, sheets: json.sheets };
      if (!homeApplyBundleJson(json)) return false;
      /* Deliberately not persisted: the hot start exists to get the *first*
         paint up, and that is the summary tier's job. Depth is re-fetched. */
      const caches = await homeParseAllHomeCaches();
      if (_homeDataCache && caches) {
        _homeDataCache.caches = caches;
        bumpHomeDataVersion();
        await ppxYieldToMain();
        void renderAppHomeTbody();
        scheduleHomeCarouselRender();
        /* Compare draws its own chart off the same caches (it is a different
           page, not a view), so it needs telling that the series just deepened. */
        try {
          if (typeof window.ppxCompareOnHomeDataReady === 'function') {
            window.ppxCompareOnHomeDataReady();
          }
        } catch (_) {}
      }
      return true;
    } catch (e) {
      console.warn('Home depth upgrade failed', e);
      return false;
    }
  })();
  return _homeDepthUpgradePromise;
}

/** Depth is never on the critical path — it waits for a quiet main thread. */
function scheduleHomeDepthUpgrade() {
  if (_homeDepthUpgradeScheduled || _homeBundleTier !== 'summary') return;
  _homeDepthUpgradeScheduled = true;
  const run = function () {
    void ensureHomeFullBundleDepth();
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 2500 });
  } else {
    setTimeout(run, 1200);
  }
}

/** Defer sub-region list expansion until the main thread is idle (keeps boot snappy). */
function scheduleHomeListEnrichIdle() {
  const run = function () {
    try {
      scheduleHomeListEnrich();
    } catch (_) {}
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 6000 });
  } else {
    setTimeout(run, 1500);
  }
}

/** When the bundle API fails, still warm CDN/KV for priority markets. */
function kickHomePhase1SheetPrefetches() {
  if (typeof SHEET_ID !== 'string' || !SHEET_ID) return;
  const tabs = [
    typeof OVERVIEW_SHEET_TAB === 'string' ? OVERVIEW_SHEET_TAB : 'overview',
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

/** Compare — location id `${countryId}|${regionTag||'national'}`; fuel via compare sheet state. */
function homePriceLocationIdFromRow(row) {
  if (!row) return null;
  const cid = +row.countryId;
  if (!Number.isFinite(cid)) return null;
  const tag = homeRowRegionTag(row);
  if (typeof PpxCompareEngine !== 'undefined' && PpxCompareEngine.encodePriceLocationId) {
    return PpxCompareEngine.encodePriceLocationId(cid, tag);
  }
  return cid + '|' + (tag || 'national');
}

function homeFindRowByLocationId(locationId) {
  const eng = typeof PpxCompareEngine !== 'undefined' ? PpxCompareEngine : null;
  const parsed = eng ? eng.parsePriceLocationId(locationId) : null;
  if (!parsed || !_homeDataCache || !_homeDataCache.list) return null;
  return (
    _homeDataCache.list.find(function (row) {
      if (+row.countryId !== +parsed.countryId) return false;
      return homeRowRegionTag(row) === parsed.regionTag;
    }) || null
  );
}

function homeCompareLocationKind(row) {
  if (!row) return 'country';
  if (row.sgProvider || row.hkProvider) return 'provider';
  if (homeRowRegionTag(row)) return 'region';
  return 'country';
}

function homeCompareGranularityCopy(row, parts) {
  const kind = homeCompareLocationKind(row);
  if (kind === 'provider') {
    const brand = row.sgProvider || row.hkProvider || parts.region;
    return (brand ? String(brand) + ' listed price' : 'Provider price') + ' — ' + (parts.country || '');
  }
  if (kind === 'region') return 'Regional average — ' + (parts.region || parts.country || '');
  return 'National average — pump prices may vary';
}

/** Rolling 1Y USD/L series for compare history chart (same window as dashboard detail default). */
function homeCompareUsdHistoryForSide(locationId, fuelPreset) {
  const empty = { comparable: false, labels: [], values: [], label: '' };
  if (!locationId || !_homeDataCache) return empty;
  const row = homeFindRowByLocationId(locationId);
  if (!row) return empty;
  const preset = fuelPreset || getHomeFuelPreset();
  const series = homeFilterSeries(row, _homeDataCache.caches);
  const meta = homeBestFuelMetaForRow(row, preset, series, true);
  if (meta.key === '__none__' || !series.length) return empty;
  const lookback =
    typeof DASHBOARD_DETAIL_CHART_LOOKBACK_DAYS === 'number' && DASHBOARD_DETAIL_CHART_LOOKBACK_DAYS > 0
      ? DASHBOARD_DETAIL_CHART_LOOKBACK_DAYS
      : 365;
  const slice =
    typeof rowsForPriceChart === 'function' ? rowsForPriceChart(series, lookback) : series;
  const countryId = +row.countryId;
  const storage = countryId != null ? homeSheetStorageCurrency(countryId) : meta.sym;
  const m = getAppUsdMultiplier(storage || meta.sym);
  if (m == null || !Number.isFinite(m)) return empty;
  const labels = [];
  const values = [];
  slice.forEach(function (r) {
    const v = asNum(r[meta.key]);
    if (v == null || !Number.isFinite(v)) return;
    labels.push(r.date);
    values.push(v * m);
  });
  const parts = homeRowDisplayParts(row);
  const fuelLabel =
    homeDetailFuelLabel(meta.resolvedPreset || preset) ||
    homeFuelTypeShortLabel(meta.key, row.countryId) ||
    '';
  const label = parts.region ? parts.country + ' — ' + parts.region : parts.country;
  return {
    comparable: values.length > 0,
    labels: labels,
    values: values,
    label: label,
    fuelLabel: fuelLabel,
  };
}

function homeResolveCompareSide(locationId, fuelPreset) {
  const base = {
    comparable: false,
    locationId: locationId,
    label: 'Choose market',
    reason: 'Location not found',
  };
  if (!locationId) return Object.assign({}, base, { reason: 'Pick a market' });
  const row = homeFindRowByLocationId(locationId);
  if (!row) return base;
  if (!_homeDataCache) {
    return Object.assign({}, base, { reason: 'Prices still loading', row: row });
  }
  const preset = fuelPreset || getHomeFuelPreset();
  const series = homeFilterSeries(row, _homeDataCache.caches);
  const meta = homeBestFuelMetaForRow(row, preset, series, true);
  const parts = homeRowDisplayParts(row);
  const label = parts.region ? parts.country + ' — ' + parts.region : parts.country;
  const resolvedPreset = meta.resolvedPreset || preset;
  const fuelLabel =
    homeDetailFuelLabel(resolvedPreset) ||
    homeFuelTypeShortLabel(meta.key, row.countryId) ||
    homeDetailFuelLabel(preset) ||
    preset;
  if (meta.key === '__none__' || homeLastNumericInSeries(series, meta.key) == null) {
    return {
      comparable: false,
      locationId: locationId,
      row: row,
      label: label,
      countryName: parts.country,
      regionLabel: parts.region,
      fuelLabel: fuelLabel,
      preset: resolvedPreset,
      reason: fuelLabel + ' not available for ' + label + '. Try Regular or Premium.',
      kind: homeCompareLocationKind(row),
      granularityCopy: homeCompareGranularityCopy(row, parts),
    };
  }
  let latestVal = null;
  let latestMs = NaN;
  for (let i = series.length - 1; i >= 0; i--) {
    const v = asNum(series[i][meta.key]);
    if (v == null || !Number.isFinite(v)) continue;
    latestVal = v;
    latestMs = parseRowDateMs(series[i].date);
    break;
  }
  const st = homeRowStats(series, meta.key, meta.sym, meta.dec, row.countryId);
  const usdPerL = homeLatestUsdForSort(series, meta.key, meta.sym, row.countryId);
  return {
    comparable: true,
    locationId: locationId,
    row: row,
    label: label,
    countryName: parts.country,
    regionLabel: parts.region,
    pricePerLNative: latestVal,
    pricePerLUsd: usdPerL,
    spotFormatted: st.spot,
    monthPct: st.m,
    currencySym: meta.sym,
    decimals: meta.dec,
    updatedMs: latestMs,
    isSubsidized: isSubsidizedCountry(row.countryId, resolvedPreset),
    preset: resolvedPreset,
    fuelLabel: fuelLabel,
    kind: homeCompareLocationKind(row),
    granularityCopy: homeCompareGranularityCopy(row, parts),
    formatNative: function (total) {
      return homeFormatSpot(meta.sym, total, meta.dec, row.countryId);
    },
  };
}

function homeCollectGeoCompareCandidates(fuelPreset) {
  const countryIds = getHomeNearYouCountryIds();
  if (!countryIds.length || !_homeDataCache) return [];
  let req = String(fuelPreset || '');
  if (req === 'regular') req = 'mid';
  const preset =
    HOME_FUEL_KEYS.has(req) ? req : 'mid';
  const cidSet = new Set(countryIds.map((cid) => +cid));
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  return buildAppMapSearchSuggestionEnrichedRows('', preset)
    .filter(function (e) {
      return (
        cidSet.has(+e.row.countryId) &&
        e.usdSort != null &&
        Number.isFinite(e.usdSort) &&
        homeRowHasUsdSpot(e.st)
      );
    })
    .sort(function (a, b) {
      return a.usdSort - b.usdSort || tie(a, b);
    });
}

/**
 * Deep-link helper: given one anchor market, pick the best contrast (same country
 * first, then cross-border near-you). Never returns the anchor itself.
 */
function homeGetContrastForLocation(anchorLocationId, fuelPreset) {
  if (!anchorLocationId || !_homeDataCache) return null;
  const anchorRow = homeFindRowByLocationId(anchorLocationId);
  if (!anchorRow) return null;

  let reqPreset = String(fuelPreset || '');
  if (reqPreset === 'regular') reqPreset = 'mid';
  const usePreset = HOME_FUEL_KEYS.has(reqPreset) ? reqPreset : 'mid';
  const cid = +anchorRow.countryId;
  if (!Number.isFinite(cid)) return null;

  const priced = buildAppMapSearchSuggestionEnrichedRows('', usePreset).filter(function (e) {
    return e.usdSort != null && Number.isFinite(e.usdSort) && homeRowHasUsdSpot(e.st);
  });
  const anchorHit = priced.find(function (e) {
    return homePriceLocationIdFromRow(e.row) === anchorLocationId;
  });
  if (!anchorHit) return null;
  const anchorKey = homeEnrichedRowKey(anchorHit);

  const intraCands = priced.filter(function (e) {
    return +e.row.countryId === cid;
  });
  let contrast = null;
  let contrastGap = -1;
  for (let i = 0; i < intraCands.length; i++) {
    const cand = intraCands[i];
    if (homeEnrichedRowKey(cand) === anchorKey) continue;
    const gap = Math.abs(cand.usdSort - anchorHit.usdSort);
    if (gap >= contrastGap) {
      contrastGap = gap;
      contrast = cand;
    }
  }
  if (contrast) return homePriceLocationIdFromRow(contrast.row);

  const neighborCands = homeCollectGeoCompareCandidates(fuelPreset).filter(function (e) {
    return +e.row.countryId !== cid && homeEnrichedRowKey(e) !== anchorKey;
  });
  if (!neighborCands.length) return null;
  const cheapest = neighborCands[0];
  const priciest = neighborCands[neighborCands.length - 1];
  const gapCheap = Math.abs(cheapest.usdSort - anchorHit.usdSort);
  const gapPricey = Math.abs(priciest.usdSort - anchorHit.usdSort);
  const other = gapPricey >= gapCheap ? priciest : cheapest;
  return homePriceLocationIdFromRow(other.row);
}

/** Single geolocated market for the /compare fresh-load default (Regular fuel).
 * Returns null until geo detection resolves to a usable country + row, so
 * callers should wait for `isGeoResolved()`/`whenGeoReady()` before treating
 * a null result as "no geo match" rather than "not resolved yet". */
function homeGetGeoDefaultLocation() {
  if (_homeGeoCountryId == null || !Number.isFinite(+_homeGeoCountryId)) return null;
  return homeResolvableLocationIdForCountry(_homeGeoCountryId);
}

function homeIsGeoResolved() {
  return !!_homeGeoResolved;
}

function homeGetDefaultComparePair(fuelPreset) {
  const eng = typeof PpxCompareEngine !== 'undefined' ? PpxCompareEngine : null;
  if (!eng) return { sideA: null, sideB: null };

  let reqPreset = String(fuelPreset || '');
  if (reqPreset === 'regular') reqPreset = 'mid';
  const usePresetForIntra = HOME_FUEL_KEYS.has(reqPreset) ? reqPreset : 'mid';

  // Prefer two markets *within the primary geo country* (e.g. when in Malaysia,
  // default to Malaysian options for the same petrol grade like Regular).
  const geoIds = getHomeNearYouCountryIds();
  const primaryCid = _homeGeoCountryId != null && Number.isFinite(+_homeGeoCountryId)
    ? +_homeGeoCountryId
    : (geoIds.length ? +geoIds[0] : null);

  if (primaryCid != null && _homeDataCache) {
    const intraCands = buildAppMapSearchSuggestionEnrichedRows('', usePresetForIntra)
      .filter(function (e) {
        return +e.row.countryId === primaryCid &&
          e.usdSort != null && Number.isFinite(e.usdSort) &&
          homeRowHasUsdSpot(e.st);
      })
      .sort(function (a, b) {
        return a.usdSort - b.usdSort || a.originalIndex - b.originalIndex;
      });
    if (intraCands.length >= 2) {
      // sideA must be the HOME country: prefer its national row (no region tag),
      // else fall back to the cheapest usable sub-market.
      const homeNational = intraCands.find(function (e) {
        return !homeRowRegionTag(e.row);
      });
      const homeAnchor = homeNational || intraCands[0];
      const anchorKey = homeEnrichedRowKey(homeAnchor);
      // sideB = the most contrasting OTHER market within the SAME country
      // (largest USD gap from the anchor; tie-break toward the priciest).
      let contrast = null;
      let contrastGap = -1;
      for (let ci = 0; ci < intraCands.length; ci++) {
        const cand = intraCands[ci];
        if (homeEnrichedRowKey(cand) === anchorKey) continue;
        const gap = Math.abs(cand.usdSort - homeAnchor.usdSort);
        if (gap >= contrastGap) {
          contrastGap = gap;
          contrast = cand;
        }
      }
      if (contrast) {
        return {
          sideA: homePriceLocationIdFromRow(homeAnchor.row),
          sideB: homePriceLocationIdFromRow(contrast.row)
        };
      }
    }
    // Only one usable market in the home country: still anchor on it (sideA),
    // contrasting with the furthest near-you market from a *different* country.
    if (intraCands.length === 1) {
      const home = intraCands[0];
      const homeKey = homeEnrichedRowKey(home);
      const neighborCands = homeCollectGeoCompareCandidates(fuelPreset).filter(function (e) {
        return +e.row.countryId !== primaryCid && homeEnrichedRowKey(e) !== homeKey;
      });
      if (neighborCands.length) {
        // neighborCands are cheapest-first; pick the extreme furthest from home.
        const cheapest = neighborCands[0];
        const priciest = neighborCands[neighborCands.length - 1];
        const gapCheap = Math.abs(cheapest.usdSort - home.usdSort);
        const gapPricey = Math.abs(priciest.usdSort - home.usdSort);
        const other = gapPricey >= gapCheap ? priciest : cheapest;
        // Home country is always sideA, regardless of price order.
        return {
          sideA: homePriceLocationIdFromRow(home.row),
          sideB: homePriceLocationIdFromRow(other.row)
        };
      }
    }
  }

  const candidates = homeCollectGeoCompareCandidates(fuelPreset);
  if (candidates.length >= 2) {
    const cheapest = candidates[0];
    const priciest = candidates[candidates.length - 1];
    const cheapKey = homeEnrichedRowKey(cheapest);
    const priceyKey = homeEnrichedRowKey(priciest);
    if (cheapKey !== priceyKey) {
      return {
        sideA: homePriceLocationIdFromRow(cheapest.row),
        sideB: homePriceLocationIdFromRow(priciest.row),
      };
    }
    const runnerUp = candidates[1];
    if (runnerUp) {
      return {
        sideA: homePriceLocationIdFromRow(cheapest.row),
        sideB: homePriceLocationIdFromRow(runnerUp.row),
      };
    }
  }

  /* Fallback: pick the first two geo countries that resolve to a real row.
     Encoding a bare `countryId|national` id breaks for markets with no national
     row (e.g. provider-only), leaving a picker stuck on the "···" placeholder. */
  const ids = getHomeNearYouCountryIds();
  const resolvedLocs = [];
  for (let i = 0; i < ids.length && resolvedLocs.length < 2; i++) {
    const loc = homeResolvableLocationIdForCountry(ids[i]);
    if (loc && resolvedLocs.indexOf(loc) === -1) resolvedLocs.push(loc);
  }
  if (resolvedLocs.length >= 2) {
    return { sideA: resolvedLocs[0], sideB: resolvedLocs[1] };
  }
  return { sideA: null, sideB: null };
}

/** Pick a sensible third (or Nth) compare location distinct by country from the excludes.
 *  Uses geo candidates first (cheapest-first order), then near-you resolvables.
 *  Returns a locationId string or null. */
function homePickAdditionalCompareLocation(excludeA, excludeB, fuelPreset) {
  const eng = typeof PpxCompareEngine !== 'undefined' ? PpxCompareEngine : null;
  if (!eng) return null;
  const cands = homeCollectGeoCompareCandidates(fuelPreset);
  const used = new Set();
  [excludeA, excludeB].forEach(function (loc) {
    if (!loc) return;
    const p = eng.parsePriceLocationId(loc);
    if (p && Number.isFinite(+p.countryId)) used.add(+p.countryId);
  });
  for (var i = 0; i < cands.length; i++) {
    var e = cands[i];
    var cid = +e.row.countryId;
    if (!used.has(cid)) {
      var locId = homePriceLocationIdFromRow(e.row);
      if (locId) return locId;
    }
  }
  // Fallback: first resolvable near-you not used by country
  const ids = getHomeNearYouCountryIds();
  for (var j = 0; j < ids.length; j++) {
    var loc = homeResolvableLocationIdForCountry(ids[j]);
    if (loc) {
      var pp = eng.parsePriceLocationId(loc);
      if (pp && !used.has(+pp.countryId)) return loc;
    }
  }
  return null;
}

/** A resolvable compare location id for a country: prefer the national row,
    else the first available sub-market row. Returns null if none in cache. */
function homeResolvableLocationIdForCountry(countryId) {
  if (!_homeDataCache || !_homeDataCache.list) return null;
  const cid = +countryId;
  if (!Number.isFinite(cid)) return null;
  const rows = _homeDataCache.list.filter(function (r) {
    return +r.countryId === cid;
  });
  if (!rows.length) return null;
  const national = rows.find(function (r) {
    return !homeRowRegionTag(r);
  });
  return homePriceLocationIdFromRow(national || rows[0]);
}

/** All priced fuel grades for compare pickers' countries, cheapest → dearest.
 * Accepts up to 3 location ids (A/B/C). Extra falsy args ignored for backward compat. */
function homeCompareFuelListRowsForLocations(locationIdA, locationIdB, locationIdC) {
  const eng = typeof PpxCompareEngine !== 'undefined' ? PpxCompareEngine : null;
  const countryIds = [];
  function pushLoc(locId) {
    if (!locId || !eng) return;
    const parsed = eng.parsePriceLocationId(locId);
    if (!parsed) return;
    const cid = +parsed.countryId;
    if (!Number.isFinite(cid) || countryIds.includes(cid)) return;
    countryIds.push(cid);
  }
  pushLoc(locationIdA);
  pushLoc(locationIdB);
  pushLoc(locationIdC);
  if (!countryIds.length) return { countryIds, rows: [], ready: true };
  if (!_homeDataCache) return { countryIds, rows: [], ready: false };
  const out = [];
  const seen = new Set();
  const tie = (a, b) => a.originalIndex - b.originalIndex;
  countryIds.forEach(function (cid) {
    buildHomeCountryAllFuelEnrichedRows(cid).forEach(function (e) {
      if (e.usdSort == null || !Number.isFinite(e.usdSort)) return;
      if (!homeRowHasUsdSpot(e.st)) return;
      const k = homeEnrichedRowKey(e);
      if (seen.has(k)) return;
      seen.add(k);
      out.push(e);
    });
  });
  out.sort(function (a, b) {
    return a.usdSort - b.usdSort || tie(a, b);
  });
  return { countryIds, rows: out, ready: true };
}

function homeCompareFuelListForLocations(locationIdA, locationIdB, locationIdC) {
  const { countryIds, rows, ready } = homeCompareFuelListRowsForLocations(locationIdA, locationIdB, locationIdC);
  return {
    countryIds,
    ready: ready !== false,
    items: ready
      ? rows
          .map(function (e, i) {
            return homeBuildCompareFuelTableRow(e, i);
          })
          .filter(Boolean)
      : [],
  };
}

function homeLocationIdFromRowKey(rowKey) {
  const hit = findHomeEnrichedRowByKey(rowKey);
  if (!hit) return null;
  return homePriceLocationIdFromRow(hit.row);
}

/** Map dashboard/search row preset → /compare `_state.fuel` token. */
function homeCompareFuelPresetFromEnrichedPreset(preset) {
  const p = String(preset || '').trim();
  if (p === 'mid') return 'regular';
  if (['entry', 'regular', 'premium', 'diesel', 'my_budi95', 'my_budiesel', 'premium_diesel'].includes(p)) return p;
  return 'regular';
}

function homeCompareFuelPresetFromRowKey(rowKey) {
  const hit = findHomeEnrichedRowByKey(rowKey);
  if (!hit || !hit.preset) return null;
  return homeCompareFuelPresetFromEnrichedPreset(hit.preset);
}

function homeComparePickFromRowKey(rowKey) {
  return {
    locationId: homeLocationIdFromRowKey(rowKey),
    fuelPreset: homeCompareFuelPresetFromRowKey(rowKey),
  };
}

window.ppxCompareBridge = {
  resolveSide: homeResolveCompareSide,
  getDefaultPair: homeGetDefaultComparePair,
  getGeoDefaultLocation: homeGetGeoDefaultLocation,
  isGeoResolved: homeIsGeoResolved,
  getContrastForLocation: homeGetContrastForLocation,
  pickAdditionalLocation: homePickAdditionalCompareLocation,
  whenGeoReady: startHomeGeoDetection,
  locationIdFromRowKey: homeLocationIdFromRowKey,
  pickFromRowKey: homeComparePickFromRowKey,
  fuelPresetFromRowKey: homeCompareFuelPresetFromRowKey,
  priceLocationIdFromRow: homePriceLocationIdFromRow,
  flagIso2ForCountryId: homeFlagIso2ForCountryId,
  countryNameForCountryId: homeCountryName,
  historyUsdForSide: homeCompareUsdHistoryForSide,
  ensureChartJs: homeEnsureChartJs,
  fuelListForLocations: homeCompareFuelListForLocations,
};

window.homeCloseRegionSearchSheetIfOpen = hideHomeSearchSuggestions;
window.showHomeSearchSuggestions = showHomeSearchSuggestions;
window.homeCloseFuelSheetIfOpen = homeCloseFuelSheetIfOpen;
window.homeClosePeriodSheetIfOpen = homeClosePeriodSheetIfOpen;
window.homeCloseCountrySheetIfOpen = homeCloseCountrySheetIfOpen;
window.homeCloseDetailSheetIfOpen = homeCloseDetailSheetIfOpen;
window.homeCloseSettingsSheetIfOpen = homeCloseSettingsSheetIfOpen;
window.closeAllHomeBottomSheets = closeAllHomeBottomSheets;
window.homeSheetsSyncBodyScroll = homeSheetsSyncBodyScroll;
window.homeAnimateBottomSheetClose = homeAnimateBottomSheetClose;
window.homeResetToDefaults = homeResetToDefaults;
/* The parsed bundle (markets + per-sheet rows). Exposed so the time machine can
   read the same series the table does instead of re-fetching and re-parsing 4 MB. */
window.homeGetDataCache = function () { return _homeDataCache; };

async function loadComparePage() {
  const root = document.getElementById('ppx-compare-page');
  const statusEl = document.getElementById('ppx-compare-status');
  if (!root) return;

  wireAppHomeRegionSearch();
  hideHomeSearchSuggestions();
  void startHomeGeoDetection();

  if (statusEl) homeSetShimmerText(statusEl, 'Loading prices…');

  try {
    const list = buildHomeBootRegionsList();
    const caches = await startHomeWarmFetch();
    _homeDataCache = { list: list, caches: caches };
    bumpHomeDataVersion();
    scheduleHomeListEnrichIdle();
    scheduleHomeDepthUpgrade();
    if (statusEl) {
      homeClearShimmerText(statusEl);
      statusEl.textContent = '';
    }
    try {
      if (typeof window.ppxCompareOnHomeDataReady === 'function') window.ppxCompareOnHomeDataReady();
    } catch (_) {}
  } catch (e) {
    console.error(e);
    _homeDataCache = null;
    bumpHomeDataVersion();
    if (statusEl) {
      homeClearShimmerText(statusEl);
      statusEl.textContent = 'Could not load prices. Check connection and try again.';
      homePlayShakeOnce(statusEl);
    }
  }
}

async function loadAndRenderAppHome() {
  const tbody = document.getElementById('app-home-tbody');
  const statusEl = document.getElementById('app-home-status');
  if (!tbody) return;

  /* Full page reload should match logo reset: default fuel/period/sort/country, not last session. */
  if (homePageLoadIsReload()) {
    clearHomeStoredFilterPrefs();
  }

  wireAppHomeFuelSelect();
  wireAppHomePeriodSelect();
  wireAppHomeSortSelect();
  wireHomeTableSort();
  wireAppHomeRegionSearch();
  homeWireNigelMatrix();
  wireAppHomeLogoReset();
  wireAppHomeScrollTopBtn();
  wireAppHomePullToRefresh();
  wireAppHomeNearYouCard();
  wireAppHomeCountryFilter();
  try {
    populateAppHomeCountryMenu();
  } catch (_) {}
  /* Every control has now read the URL — from here on, changes write back to it. */
  homeMarkUrlStateReady();
  hideHomeSearchSuggestions();
  syncHomeCardsCarouselVisibility();

  void startHomeGeoDetection();

  homeFillMainTableSkeleton(tbody);
  if (statusEl) homeSetShimmerText(statusEl, 'Loading prices…');

  try {
    const list = buildHomeBootRegionsList();
    const caches = await startHomeWarmFetch();

    _homeDataCache = { list: list, caches: caches };
    bumpHomeDataVersion();
    tbody.removeAttribute('aria-busy');
    if (statusEl) {
      homeClearShimmerText(statusEl);
      statusEl.textContent = '';
    }
    homePlayTbodyReveal(tbody);
    void renderAppHomeTbody();
    scheduleHomeCarouselRender();
    scheduleHomeListEnrichIdle();
    scheduleHomeDepthUpgrade();
    await ppxYieldToMain();

    try {
      homeOpenDetailSheetFromUrlIfPresent();
    } catch (_) {}

    try {
      populateAppHomeCountryMenu();
    } catch (_) {}

    try {
      const inp = document.getElementById('app-home-region-search');
      if (inp && document.activeElement === inp && !String(inp.value || '').trim()) {
        showHomeSearchSuggestions();
      }
    } catch (_) {}
  } catch (e) {
    console.error(e);
    _homeDataCache = null;
    bumpHomeDataVersion();
    hideHomeSearchSuggestions();
    tbody.removeAttribute('aria-busy');
    tbody.innerHTML =
      '<tr><td colspan="4" class="app-home-td app-home-td--err">Could not load prices. Check connection and try again.</td></tr>';
    homePlayShakeOnce(tbody.querySelector('.app-home-td--err'));
    if (statusEl) {
      homeClearShimmerText(statusEl);
      statusEl.textContent = '';
    }
  }
}

if (typeof document !== 'undefined') {
  try {
    startHomeWarmFetch();
    /* Defer scripts run after the DOM is parsed (before DOMContentLoaded).
       Boot immediately so we do not wait an extra task for the inline loader. */
    void loadAndRenderAppHome();
    void loadComparePage();
  } catch (_) {}
}
