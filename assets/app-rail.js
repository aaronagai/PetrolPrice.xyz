/**
 * The app's sidebar — one source of truth for the app's sections. Styling and
 * the three widths live in `app-rail.css`: always open from 1024px, icons that
 * slide their labels out over the sheet on hover or keyboard focus from 640px,
 * and nothing on phones (they keep the top-right menu). Touch screens never
 * slide it open: a tap is a navigation, and each item carries its label as a
 * tooltip.
 *
 * Loaded synchronously straight after <body> so the rail is in the DOM before
 * first paint — the page's left offset is reserved by `app-rail.css` from the
 * `has-ppx-rail` class set here, and a rail that arrived later would shift it.
 *
 * On the dashboard (`app.html`) the in-app sections (Garage, Fuel Log, Time
 * Machine, Settings, the dashboard itself) are views, not documents: a click
 * hands to the existing menu button for that view (`app-nav-menu.js` owns the
 * routing), and the rail's current marker follows the URL the router pushes.
 * Everywhere else every item is a plain link.
 */
(function () {
  'use strict';

  var APP = 'https://app.petrolprice.xyz';
  var SVG = function (body) {
    return (
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      body +
      '</svg>'
    );
  };
  var ICON = {
    fuel: SVG('<path d="M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15"/><path d="M3 20h12"/><path d="M6.5 8h5"/><path d="M14 10h2a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V8.5L18 6"/>'),
    electricity: SVG('<path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z"/>'),
    water: SVG('<path d="M12 3.5s-6 6.6-6 10.8a6 6 0 0 0 12 0C18 10.1 12 3.5 12 3.5Z"/>'),
    gas: SVG('<path d="M12 21a6 6 0 0 0 6-6c0-4-3.2-6.4-4.2-10.5C11.4 6.8 9 9 9 12.2c-1-.6-1.6-1.6-1.8-2.7C6.4 10.8 6 12.7 6 15a6 6 0 0 0 6 6Z"/><path d="M12 21a2.5 2.5 0 0 1-2.5-2.5c0-1.7 1.4-2.6 2.5-4.3 1.1 1.7 2.5 2.6 2.5 4.3A2.5 2.5 0 0 1 12 21Z"/>'),
    jet: SVG('<path d="M21 12.5 13.5 9V4.5a1.5 1.5 0 0 0-3 0V9L3 12.5v2l7.5-2V17L8 19v1.5l4-1 4 1V19l-2.5-2v-4.5l7.5 2v-2Z"/>'),
    intelligence: SVG('<path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5Z"/><path d="M18.5 16c.3 1.6 1 2.3 2.5 2.5-1.5.2-2.2.9-2.5 2.5-.3-1.6-1-2.3-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5Z"/>'),
    compare: SVG('<path d="M4 8h14"/><path d="m15 5 3 3-3 3"/><path d="M20 16H6"/><path d="m9 13-3 3 3 3"/>'),
    garage: SVG('<path d="M5 16.5V13l1.6-4.2A2 2 0 0 1 8.5 7.5h7a2 2 0 0 1 1.9 1.3L19 13v3.5"/><path d="M4 13h16v3.5H4z"/><path d="M6.5 16.5V19M17.5 16.5V19"/><circle cx="8" cy="14.8" r=".6"/><circle cx="16" cy="14.8" r=".6"/>'),
    fuellog: SVG('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    home: SVG('<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z"/>'),
    timemachine: SVG('<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3.5 4v4h4"/><path d="M12 7.5V12l3 2"/>'),
    settings: SVG('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    account: SVG('<circle cx="12" cy="12" r="8.75"/><circle cx="12" cy="10" r="3"/><path d="M6.7 18.4c1.2-1.9 3-2.9 5.3-2.9s4.1 1 5.3 2.9"/>'),
    about: SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 8h.01"/>'),
  };

  /* Groups top to bottom: what we price, the tools, then settings at the
     foot. `proxy` is the dashboard menu button that owns an in-app view. */
  var GROUPS = [
    {
      /* No heading: like Dash's Home/Search, the main sections sit straight
         under the brand; headings start with the second group. */
      items: [
        { route: '/home', label: 'Home', icon: 'home' },
        { route: '/', label: 'Petrol & Diesel', icon: 'fuel', proxy: 'app-nav-dashboard-link' },
        { route: '/electricity', label: 'Electricity', icon: 'electricity' },
        { route: '/water', label: 'Water', icon: 'water' },
        { route: '/natural-gas', label: 'Natural gas', icon: 'gas' },
        { route: '/jet-fuel', label: 'Jet fuel', icon: 'jet' },
        { route: '/intelligence', label: 'Intelligence', icon: 'intelligence' },
      ],
    },
    {
      heading: 'Tools',
      items: [
        { route: '/compare', label: 'Compare Markets', icon: 'compare' },
        { route: '/garage', label: 'My Garage', icon: 'garage', proxy: 'app-nav-open-garage' },
        { route: '/fuel-log', label: 'Fuel Log', icon: 'fuellog', proxy: 'app-nav-open-fuellog' },
        { route: '/time-machine', label: 'Time Machine', icon: 'timemachine', proxy: 'app-nav-open-timemachine' },
      ],
    },
    {
      end: true,
      items: [
        { route: '/settings', label: 'Settings', icon: 'settings', proxy: 'app-nav-open-settings' },
        { href: 'https://petrolprice.xyz/', site: true, label: 'About', icon: 'about', proxy: 'app-nav-home-link' },
        /* Bottom-left, as in Dash; replaces the top-right account button on
           this width. The dashboard's own button owns the route (/me). */
        { route: '/me', label: 'Account', icon: 'account', proxy: 'app-topbar-account' },
      ],
    },
  ];

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function itemHtml(it) {
    var attrs = it.site
      ? 'href="' + it.href + '" data-site-path="/"'
      : 'href="' + APP + it.route + '" data-app-path="' + it.route + '" data-route="' + it.route + '"';
    if (it.proxy) attrs += ' data-proxy="' + it.proxy + '"';
    return (
      '<a class="ppx-rail-item" ' + attrs + ' title="' + esc(it.label) + '">' +
      '<span class="ppx-rail-ico">' + ICON[it.icon] + '</span>' +
      '<span class="ppx-rail-label">' + esc(it.label) + '</span>' +
      '</a>'
    );
  }

  var nav = document.createElement('nav');
  nav.className = 'ppx-rail';
  nav.setAttribute('aria-label', 'Sections');
  nav.innerHTML =
    '<div class="ppx-rail-panel">' +
    '<a class="ppx-rail-brand" href="' + APP + '/" data-app-path="/" data-proxy="app-home-brand-proxy" title="petrolprice.xyz">' +
    '<img src="/assets/brand/logo.svg" alt="" width="28" height="28" decoding="async" />' +
    '<span class="ppx-rail-label ppx-rail-wordmark">petrolprice.xyz</span></a>' +
    GROUPS.map(function (g) {
      return '<div class="ppx-rail-group' + (g.end ? ' ppx-rail-group--end' : '') + '">' +
        (g.heading ? '<div class="ppx-rail-heading" aria-hidden="true"><span>' + esc(g.heading) + '</span></div>' : '') +
        g.items.map(itemHtml).join('') + '</div>';
    }).join('') +
    '</div>';

  document.documentElement.classList.add('has-ppx-rail');
  (document.body || document.documentElement).insertBefore(nav, document.body ? document.body.firstChild : null);

  /* ---- current marker ---------------------------------------------------- */
  function normalise(p) {
    return String(p || '/').replace(/\/(index|app)\.html$/, '/').replace(/\/+$/, '') || '/';
  }
  function markCurrent(path) {
    var p = normalise(path);
    Array.prototype.forEach.call(nav.querySelectorAll('[data-route]'), function (el) {
      if (el.getAttribute('data-route') === p) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
  }
  markCurrent(location.pathname);

  /* ---- open / close ------------------------------------------------------
     Hover opens after a short dwell so a pointer crossing the strip on its way
     somewhere else does not flash it open; leaving closes at once (the CSS
     carries the timings). Focus opens it too, so the labels are there for
     keyboard users. Touch never opens it: a tap is a navigation. */
  var canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  /* From 1024px the sidebar is always open; only the narrow rail slides. */
  var narrow = window.matchMedia ? window.matchMedia('(max-width: 1023.98px)') : { matches: true };
  var openTimer = null;
  function setOpen(open) {
    clearTimeout(openTimer);
    if (open && !narrow.matches) return;
    if (open) {
      openTimer = setTimeout(function () { nav.classList.add('is-open'); }, 120);
    } else {
      nav.classList.remove('is-open');
    }
  }
  if (canHover) {
    nav.addEventListener('pointerenter', function () { setOpen(true); });
    nav.addEventListener('pointerleave', function () { setOpen(false); });
  }
  nav.addEventListener('focusin', function (e) {
    /* Only a keyboard focus opens it; a mouse click also focuses the link. */
    try { if (!e.target.matches(':focus-visible')) return; } catch (_) {}
    clearTimeout(openTimer);
    if (narrow.matches) nav.classList.add('is-open');
  });
  nav.addEventListener('focusout', function (e) {
    if (!nav.contains(e.relatedTarget)) setOpen(false);
  });
  nav.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      setOpen(false);
      if (document.activeElement && nav.contains(document.activeElement)) document.activeElement.blur();
    }
  });

  /* ---- clicks: hand in-app views to the menu that owns them --------------- */
  nav.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    var proxyId = a.getAttribute('data-proxy');
    var target = null;
    if (proxyId === 'app-home-brand-proxy') {
      target = document.querySelector('.app-home-top .app-home-brand');
    } else if (proxyId) {
      target = document.getElementById(proxyId);
    }
    if (!target) return; // a plain link on this page
    e.preventDefault();
    setOpen(false);
    /* Settings, Garage and Fuel Log share one full-page view; the time machine
       lives underneath it, so leave that view before handing over or the time
       machine opens hidden behind it. */
    if (a.getAttribute('data-route') === '/time-machine' && typeof window.__appCloseSettingsSheet === 'function') {
      try { window.__appCloseSettingsSheet(); } catch (_) {}
    }
    target.click();
  });

  /* Follow the address bar: every in-app view is a real route that the router
     pushes (/garage, /settings, /time-machine…), so the URL is the one signal
     that is always right — and it needs no hook into the menu's own sync,
     which is defined after this file runs. */
  ['pushState', 'replaceState'].forEach(function (m) {
    var orig = history[m];
    if (typeof orig !== 'function') return;
    history[m] = function () {
      var r = orig.apply(this, arguments);
      try { markCurrent(location.pathname); } catch (_) {}
      return r;
    };
  });
  window.addEventListener('popstate', function () { markCurrent(location.pathname); });
})();
