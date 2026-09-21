/**
 * Top-right hamburger menu (Compare + Settings).
 * Overlay theatrics: scrim, icon morph, staggered items.
 * Used on /home and /compare.
 */
function initAppNavMenu() {
  const trigger = document.getElementById('app-nav-menu-trigger');
  const overlay = document.getElementById('app-nav-overlay');
  const panel = overlay ? overlay.querySelector('.app-nav-overlay-panel') : null;
  const scrim = overlay ? overlay.querySelector('[data-nav-dismiss]') : null;
  const menu = document.getElementById('app-nav-menu');
  const settingsBtn = document.getElementById('app-nav-open-settings');
  const garageBtn = document.getElementById('app-nav-open-garage');
  const fuelLogBtn = document.getElementById('app-nav-open-fuellog');
  const timeMachineBtn = document.getElementById('app-nav-open-timemachine');
  /* Account is a top-bar icon rather than a menu row; the id is kept as a
     fallback so a surface that still lists it in the menu keeps working. */
  const accountBtn =
    document.getElementById('app-topbar-account') ||
    document.getElementById('app-nav-open-account');
  const homeLink = document.getElementById('app-nav-home-link');
  const dashboardLink = document.getElementById('app-nav-dashboard-link');
  const compareLink = document.getElementById('app-nav-compare-link');
  const header = document.querySelector('.app-home-top, .ppx-compare-top');
  if (!trigger || !overlay || !panel || !menu) return null;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const CLOSE_MS = 240;

  /** @type {'closed' | 'open' | 'closing'} */
  let state = 'closed';
  let closeTimer = null;
  let closeResolve = null;

  function prefersReducedMotion() {
    return reducedMotion.matches;
  }

  function getMarketingHomeUrl() {
    try {
      var h = window.location.hostname;
      var port = window.location.port ? ':' + window.location.port : '';
      var protocol = window.location.protocol;
      if (h === 'app.localhost') return protocol + '//localhost' + port + '/';
      if (h === 'localhost' || h === '127.0.0.1') return protocol + '//' + h + port + '/';
      /* Already on a marketing host? Stay on it. Only an `app.` prefix is
         stepped down, so staging.petrolprice.xyz resolves to itself rather
         than falling through to the production fallback below. */
      if (/(^|\.)petrolprice\.xyz$/.test(h)) {
        return protocol + '//' + h.replace(/^app\./, '').replace(/^www\./, '') + port + '/';
      }
    } catch (_) {}
    return 'https://petrolprice.xyz/';
  }

  /** Dashboard (app) home — inverse of getMarketingHomeUrl. From a marketing/
      compare host it points at the `app.` subdomain; already on the app host it
      is this site's own root. Mirrors the staging split (app.staging.…). */
  function getDashboardUrl() {
    try {
      var h = window.location.hostname;
      var port = window.location.port ? ':' + window.location.port : '';
      var protocol = window.location.protocol;
      if (h.indexOf('app.') === 0) return protocol + '//' + h + port + '/';
      if (h === 'localhost' || h === '127.0.0.1') return protocol + '//' + h + port + '/';
      return protocol + '//app.' + h + port + '/';
    } catch (_) {}
    return 'https://app.petrolprice.xyz/';
  }

  function bindNavLink(link) {
    if (!link) return;
    link.addEventListener('click', function (e) {
      e.preventDefault();
      var href = link.getAttribute('href') || link.href;
      close().then(function () {
        window.location.href = href;
      });
    });
  }

  function getMenuItems() {
    return menu.querySelectorAll('[role="menuitem"]');
  }

  function positionPanel() {
    const rect = trigger.getBoundingClientRect();
    const top = rect.bottom + 8;
    const right = Math.max(12, window.innerWidth - rect.right);
    panel.style.top = top + 'px';
    panel.style.right = right + 'px';
  }

  function isOpen() {
    return state === 'open';
  }

  function setTriggerOpen(open) {
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    trigger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    const iconSwap = trigger.querySelector('.t-icon-swap');
    if (iconSwap) iconSwap.setAttribute('data-state', open ? 'b' : 'a');
  }

  function finishClose() {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    overlay.classList.remove('is-closing', 'is-open');
    overlay.hidden = true;
    overlay.setAttribute('aria-hidden', 'true');
    if (header) header.classList.remove('is-nav-open');
    setTriggerOpen(false);
    getMenuItems().forEach(function (el) {
      el.style.transitionDelay = '';
    });
    state = 'closed';
    try {
      trigger.focus({ preventScroll: true });
    } catch (_) {
      trigger.focus();
    }
    if (closeResolve) {
      closeResolve();
      closeResolve = null;
    }
  }

  /**
   * @param {{ instant?: boolean }} [opts]
   * @returns {Promise<void>}
   */
  function close(opts) {
    opts = opts || {};
    const instant = opts.instant === true || prefersReducedMotion();

    if (state === 'closed') return Promise.resolve();
    if (state === 'closing') {
      if (instant) {
        finishClose();
        return Promise.resolve();
      }
      return new Promise(function (resolve) {
        const prev = closeResolve;
        closeResolve = function () {
          if (prev) prev();
          resolve();
        };
      });
    }

    state = 'closing';
    setStagger(true);
    overlay.classList.remove('is-open');
    overlay.classList.add('is-closing');
    setTriggerOpen(false);
    if (header) header.classList.remove('is-nav-open');

    if (instant) {
      finishClose();
      return Promise.resolve();
    }

    return new Promise(function (resolve) {
      closeResolve = resolve;
      function onEnd(e) {
        if (e.target !== panel || e.propertyName !== 'opacity') return;
        panel.removeEventListener('transitionend', onEnd);
        finishClose();
      }
      panel.addEventListener('transitionend', onEnd);
      closeTimer = setTimeout(function () {
        panel.removeEventListener('transitionend', onEnd);
        finishClose();
      }, CLOSE_MS);
    });
  }

  /**
   * Stagger the items in DOM order on open, and in reverse on close. Done here
   * rather than with nth-child rules in CSS so the menu can grow an item
   * without the new one silently staying invisible.
   */
  function setStagger(closing) {
    const items = getMenuItems();
    const step = 50;
    items.forEach(function (el, i) {
      const idx = closing ? items.length - 1 - i : i;
      el.style.transitionDelay = idx * step + 'ms';
    });
  }

  function activateOpen() {
    setStagger(false);
    overlay.classList.add('is-open');
    if (header) header.classList.add('is-nav-open');
    setTriggerOpen(true);
    state = 'open';
    const items = getMenuItems();
    if (items.length) {
      try {
        items[0].focus({ preventScroll: true });
      } catch (_) {
        items[0].focus();
      }
    }
  }

  function open() {
    if (state === 'open') return;
    if (state === 'closing') return;

    /* The menu is an overlay panel, not a bottom sheet, so it sits above the
       settings-family full-page views (/settings, /garage, /fuel-log, /me)
       rather than dismissing them. Closing that sheet also rewrites the URL
       back to the dashboard, so opening the menu from one of those views used
       to navigate the user away instead of showing the menu. */
    if (typeof window.closeAllHomeBottomSheets === 'function') {
      window.closeAllHomeBottomSheets('app-settings-sheet');
    }

    positionPanel();
    overlay.hidden = false;
    overlay.setAttribute('aria-hidden', 'false');
    overlay.classList.remove('is-closing');

    if (prefersReducedMotion()) {
      activateOpen();
      return;
    }

    void overlay.offsetWidth;
    requestAnimationFrame(activateOpen);
  }

  function toggle() {
    if (state === 'open') close();
    else if (state === 'closed') open();
  }

  trigger.addEventListener('click', function (e) {
    e.stopPropagation();
    toggle();
  });

  if (scrim) {
    scrim.addEventListener('click', function () {
      close();
    });
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && (state === 'open' || state === 'closing')) {
      ev.preventDefault();
      close();
      return;
    }
    if (ev.key !== 'Tab' || state !== 'open') return;
    const items = Array.prototype.filter.call(getMenuItems(), function (el) {
      return el.getAttribute('aria-disabled') !== 'true';
    });
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement);
    if (idx === -1) return;
    ev.preventDefault();
    const next = ev.shiftKey
      ? (idx - 1 + items.length) % items.length
      : (idx + 1) % items.length;
    items[next].focus();
  });

  /* These surfaces are real routes now (/settings, /garage, /fuel-log). On the
     app page the router opens them in place (desktop = full page, mobile = the
     pull-up sheet) and updates the URL; from another page (e.g. Compare) we
     navigate across to the app host's route. */
  function goToAppRoute(path) {
    if (typeof window.__appNavigateView === 'function') {
      window.__appNavigateView(path);
    } else {
      window.location.href = getDashboardUrl().replace(/\/$/, '') + path;
    }
  }

  if (settingsBtn) {
    settingsBtn.addEventListener('click', function () {
      close().then(function () { goToAppRoute('/settings'); });
    });
  }

  if (garageBtn) {
    garageBtn.addEventListener('click', function () {
      close().then(function () { goToAppRoute('/garage'); });
    });
  }

  if (fuelLogBtn) {
    fuelLogBtn.addEventListener('click', function () {
      close().then(function () { goToAppRoute('/fuel-log'); });
    });
  }

  if (accountBtn) {
    accountBtn.addEventListener('click', function () {
      close().then(function () { goToAppRoute('/me'); });
    });
  }

  /* Not a goToAppRoute() surface: the time machine owns its own view and route,
     so on the app page we hand straight to it. Elsewhere (Compare) there is
     nothing to hand to, so cross to the app host's URL. */
  if (timeMachineBtn) {
    timeMachineBtn.addEventListener('click', function () {
      close().then(function () {
        if (typeof window.__appOpenTimeMachine === 'function') {
          window.__appOpenTimeMachine();
        } else {
          window.location.href = getDashboardUrl().replace(/\/$/, '') + '/time-machine';
        }
      });
    });
  }

  if (homeLink) {
    homeLink.href = getMarketingHomeUrl();
    bindNavLink(homeLink);
  }

  /**
   * Mark exactly one row as the page you are on. Every surface that owns a route
   * calls this when it opens or closes, so two rows can never look current at
   * once — which is what happened while Dashboard's data-current was fixed in
   * the markup and a sub-page lit up beside it.
   */
  function syncNavCurrent(path) {
    const p = String(path || '/').replace(/\/+$/, '') || '/';
    const byRoute = {
      '/': dashboardLink,
      '/compare': compareLink,
      '/garage': garageBtn,
      '/fuel-log': fuelLogBtn,
      '/settings': settingsBtn,
      '/time-machine': timeMachineBtn,
    };
    Object.keys(byRoute).forEach(function (route) {
      const item = byRoute[route];
      if (!item) return;
      if (route === p) {
        item.setAttribute('data-current', '1');
        item.setAttribute('aria-disabled', 'true');
      } else {
        item.removeAttribute('data-current');
        item.removeAttribute('aria-disabled');
      }
    });
  }
  window.__appSyncNavCurrent = syncNavCurrent;

  if (dashboardLink) {
    dashboardLink.href = getDashboardUrl();
    dashboardLink.addEventListener('click', function (e) {
      e.preventDefault();
      close().then(function () {
        if (dashboardLink.getAttribute('data-current') === '1') return;
        /* On the app host the dashboard is already underneath — close whatever
           view is stacked on it rather than reloading the document. Elsewhere
           (Compare) there is nothing to close, so cross to the app host. */
        let closedInPlace = false;
        try {
          if (typeof window.__appCloseTimeMachine === 'function') {
            window.__appCloseTimeMachine();
            closedInPlace = true;
          }
        } catch (_) {}
        try {
          if (typeof window.__appCloseSettingsSheet === 'function') {
            window.__appCloseSettingsSheet();
            closedInPlace = true;
          }
        } catch (_) {}
        if (closedInPlace) syncNavCurrent('/');
        else window.location.href = dashboardLink.getAttribute('href') || getDashboardUrl();
      });
    });
  }

  if (compareLink) {
    if (compareLink.getAttribute('data-current') === '1') {
      compareLink.setAttribute('aria-disabled', 'true');
      compareLink.addEventListener('click', function (e) {
        e.preventDefault();
        close();
      });
    } else {
      compareLink.addEventListener('click', function (e) {
        e.preventDefault();
        const href = compareLink.getAttribute('href') || '/compare';
        close().then(function () {
          window.location.href = href;
        });
      });
    }
  }

  window.__appCloseNavMenu = close;

  /* Direct hit on a sub-route: the surfaces that own routes run before this file
     does, so their sync call found nothing. Catch up once from the URL. The
     Compare page has no router and keeps its markup default. */
  try {
    if (compareLink && compareLink.getAttribute('data-current') === '1') {
      /* leave it: Compare is its own document */
    } else {
      syncNavCurrent(window.location.pathname);
    }
  } catch (_) {}

  return { open: open, close: close, toggle: toggle };
}

/**
 * Two hosts, one set of files. Vercel serves whatever file matches on whichever
 * host asked, so /about answers on the app host and /water answered on the
 * marketing one — same page, two URLs. The routing table 308s the strays, but a
 * link should not need the bounce: `data-app-path` aims a link at the dashboard
 * host and `data-site-path` at the marketing host, while the href in the markup
 * stays the production URL so both still work with JS off.
 *
 * Rewriting them here is what keeps a staging reader on staging rather than
 * dropping them into production mid-session. An unknown host (a Vercel preview
 * URL, which has no marketing/app pair) is left alone rather than guessed at.
 */
function initHostLinks() {
  try {
    var h = window.location.hostname;
    var port = window.location.port ? ':' + window.location.port : '';
    var protocol = window.location.protocol;
    var local = h === 'localhost' || h === '127.0.0.1';
    if (!local && !/(^|\.)petrolprice\.xyz$/.test(h)) return;
    /* Local dev serves both surfaces from one origin, so it counts as the app
       host and both bases collapse to it. */
    var onApp = local || h.indexOf('app.') === 0;
    var marketing = h.replace(/^app\./, '').replace(/^www\./, '');
    var bases = {
      'data-app-path': protocol + '//' + (onApp ? h : 'app.' + marketing) + port,
      'data-site-path': protocol + '//' + (local ? h : marketing) + port,
    };
    Object.keys(bases).forEach(function (attr) {
      document.querySelectorAll('[' + attr + ']').forEach(function (el) {
        el.setAttribute('href', bases[attr] + (el.getAttribute(attr) || '/'));
      });
    });
  } catch (_) {}
}

document.addEventListener('DOMContentLoaded', function () {
  try {
    initHostLinks();
  } catch (_) {}
  try {
    initAppNavMenu();
  } catch (_) {}
});
