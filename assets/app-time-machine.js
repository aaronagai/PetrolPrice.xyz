/**
 * Time machine — the dashboard table, as it stood on a chosen past date.
 *
 * Deliberately NOT its own table. It is the dashboard in a different mode: the
 * same rows, columns, flags, sorting and filters, with the Highlights block
 * hidden and a date bar above the toolbar. Anything the dashboard learns to do
 * (new column, new filter) this inherits for free, and the two can never drift
 * into looking like different products.
 *
 * The rewind itself lives in app-home-core: homeSetAsOfMs() trims every market's
 * series at the chosen date inside homeFilterSeries, which is the one function
 * every surface already goes through. This file only owns the route, the bar,
 * and telling the table to repaint.
 *
 * Prices fall back to each market's own currency while rewound — the only FX we
 * hold is today's rate, so converting a price from years ago would quietly blame
 * the fuel for the currency's drift. That guard is in homeFormatSpot.
 */
(function () {
  const ROUTE = '/time-machine';
  const MIN_DATE = '2016-01-01'; /* median market starts here; earlier is empty but for Macau/Greece */

  let mounted = false;
  let asOf = null; /* 'YYYY-MM-DD' */

  const el = (id) => document.getElementById(id);

  function todayIso() {
    const d = new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
  }

  /** End of the chosen day: a reading published that day counts as known. */
  function isoToMs(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], 23, 59, 59, 999);
  }

  function isOpen() {
    const bar = el('app-tm-bar');
    return !!(bar && !bar.hidden);
  }

  /**
   * Mark the menu row as the page you are already on, the same way Dashboard and
   * Compare do. Theirs is a fixed data-current in the markup because each is only
   * ever current on its own document; this one is a mode of the dashboard, so it
   * has to be toggled. The shared rule dims it to 0.55 and takes it out of both
   * pointer and Tab reach.
   */
  function syncMenuCurrent(active) {
    const item = el('app-nav-open-timemachine');
    if (!item) return;
    if (active) {
      item.setAttribute('data-current', '1');
      item.setAttribute('aria-disabled', 'true');
    } else {
      item.removeAttribute('data-current');
      item.removeAttribute('aria-disabled');
    }
  }

  /** Repaint the dashboard table (and anything else keyed off the data version). */
  function repaint() {
    try {
      if (typeof window.bumpHomeDataVersion === 'function') window.bumpHomeDataVersion();
    } catch (_) {}
    try {
      if (typeof window.renderAppHomeTbody === 'function') void window.renderAppHomeTbody();
    } catch (_) {}
  }

  function applyAsOf(iso) {
    asOf = iso;
    try {
      if (typeof window.homeSetAsOfMs === 'function') window.homeSetAsOfMs(isoToMs(iso));
    } catch (_) {}
    repaint();
  }

  function open(pushUrl) {
    const bar = el('app-tm-bar');
    const home = el('app-home');
    if (!bar || !home) return;

    if (!asOf) asOf = todayIso();
    const input = el('app-tm-date');
    if (input) {
      input.value = asOf;
      input.min = MIN_DATE;
      input.max = todayIso();
    }

    bar.hidden = false;
    home.classList.add('app-home--timemachine');
    syncMenuCurrent(true);

    try {
      if (typeof window.__appCloseNavMenu === 'function') window.__appCloseNavMenu({ instant: true });
    } catch (_) {}

    if (pushUrl !== false) {
      try {
        const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
        if (cur !== ROUTE) window.history.pushState({ appView: ROUTE }, '', ROUTE);
      } catch (_) {}
    }
    applyAsOf(asOf);
    try {
      home.scrollTop = 0;
    } catch (_) {}
  }

  function close(replaceUrl) {
    const bar = el('app-tm-bar');
    const home = el('app-home');
    if (!bar || bar.hidden) return;

    bar.hidden = true;
    if (home) home.classList.remove('app-home--timemachine');
    syncMenuCurrent(false);
    asOf = null;
    try {
      if (typeof window.homeSetAsOfMs === 'function') window.homeSetAsOfMs(null);
    } catch (_) {}
    repaint();

    if (replaceUrl !== false) {
      try {
        const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
        if (cur === ROUTE) window.history.replaceState({}, '', '/');
      } catch (_) {}
    }
  }

  function mount() {
    if (mounted) return;
    mounted = true;

    /* The menu row is bound in app-nav-menu.js, which owns every menu entry and
       already knows how to reach this page from another host. It calls
       __appOpenTimeMachine below. */
    const input = el('app-tm-date');
    if (input) {
      input.addEventListener('change', function () {
        const v = String(input.value || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
        applyAsOf(v);
      });
    }

    const todayBtn = el('app-tm-today');
    if (todayBtn) todayBtn.addEventListener('click', function () { close(true); });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && isOpen()) { ev.preventDefault(); close(true); }
    });

    window.addEventListener('popstate', function () {
      const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
      if (cur === ROUTE) open(false);
      else close(false);
    });

    /* Direct hit / refresh on /time-machine. The dashboard may still be loading;
       the table repaints itself when the data lands, and the cutoff is already
       set, so the first paint is already rewound. */
    try {
      const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
      if (cur === ROUTE) open(false);
    } catch (_) {}
  }

  window.__appOpenTimeMachine = function () { open(true); };
  window.__appCloseTimeMachine = function () { close(true); };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})();
