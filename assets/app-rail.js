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
 * On the dashboard (`app.html`) the in-app sections (Garage, Time Machine,
 * Settings, the dashboard itself) are views, not documents: a click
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
    /* Filled when current, as Dash's Home is (app-rail.css). */
    home: SVG('<path class="ppx-ico-fill" d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z"/>'),
    search: SVG('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>'),
    timemachine: SVG('<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3.5 4v4h4"/><path d="M12 7.5V12l3 2"/>'),
    settings: SVG('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    about: SVG('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 8h.01"/>'),
  };

  /* Top to bottom, after Dash: Home and Search with icons; then headed lists
     — "Markets" (every price we publish) and "Tools" — as plain text rows,
     which carry their icons only on the narrow rail where there is no text;
     then settings at the foot. `proxy` is the dashboard menu button that owns
     an in-app view. */
  var GROUPS = [
    {
      items: [
        { route: '/', label: 'Home', key: 'nav.home', icon: 'home' },
        { action: 'search', label: 'Search', key: 'rail.search', icon: 'search' },
      ],
    },
    {
      /* The product icons (assets/icons/*.svg) the landing page uses, so a
         market looks the same in the marketing menu and the app. */
      heading: 'Markets',
      headingKey: 'rail.markets',
      items: [
        { route: '/petrol', label: 'Petrol & Diesel', key: 'nav.dashboard', icon: 'fuel', img: 'petrol-diesel', proxy: 'app-nav-dashboard-link' },
        { route: '/electricity', label: 'Electricity', key: 'nav.electricity', icon: 'electricity', img: 'electricity' },
        { route: '/water', label: 'Water', key: 'nav.water', icon: 'water', img: 'water' },
        { route: '/natural-gas', label: 'Natural gas', key: 'nav.gas', icon: 'gas', img: 'natural-gas' },
        { route: '/jet-fuel', label: 'Jet fuel', key: 'nav.jetFuel', icon: 'jet', img: 'jet-fuel' },
        { route: '/intelligence', label: 'Intelligence', key: 'nav.intelligence', icon: 'intelligence', img: 'intelligence' },
      ],
    },
    {
      heading: 'Tools',
      headingKey: 'rail.tools',
      plain: true,
      items: [
        { route: '/compare', label: 'Compare Markets', key: 'nav.compareMarkets', icon: 'compare' },
        { route: '/garage', label: 'My Garage', key: 'settings.myGarage', icon: 'garage', proxy: 'app-nav-open-garage' },
        { route: '/time-machine', label: 'Time Machine', key: 'nav.timeMachine', icon: 'timemachine', proxy: 'app-nav-open-timemachine' },
      ],
    },
    {
      end: true,
      items: [
        { route: '/settings', label: 'Settings', key: 'settings.title', icon: 'settings', proxy: 'app-nav-open-settings' },
        { href: 'https://petrolprice.xyz/', site: true, label: 'About', key: 'nav.about', icon: 'about', proxy: 'app-nav-home-link' },
      ],
    },
  ];

  /* Language (Settings → Language, assets/i18n.js). Labels carry data-i18n so
     the page's i18n boot stamps them; strings built later ask T(), which keeps
     the English when a key or the dictionary is missing. */
  function T(key, en, vars) {
    var s = null;
    try { s = window.ppxT ? window.ppxT(key, vars) : null; } catch (_) {}
    if (s == null || s === key) {
      s = en;
      if (vars) s = String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? String(vars[k]) : m; });
    }
    return s;
  }
  function countryName(iso2, en) {
    try { return window.ppxI18n ? window.ppxI18n.countryName(iso2, en) : en; } catch (_) { return en; }
  }

  var IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* Icons are served immutable for a year; bump this when one is redrawn
     under the same name (jet-fuel.svg, 2026-09-25) or returning browsers keep
     the old drawing. */
  var ICON_V = '2';
  function iconSrc(name) {
    return '/assets/icons/' + name + '.svg?v=' + ICON_V;
  }
  function iconHtml(it) {
    return it.img
      ? '<img class="ppx-rail-img" src="' + iconSrc(it.img) + '" alt="" width="22" height="22" decoding="async" />'
      : ICON[it.icon];
  }

  function itemHtml(it, plain) {
    var cls = 'ppx-rail-item' + (plain ? ' ppx-rail-item--plain' : '');
    if (it.action === 'search') {
      return (
        '<button type="button" class="' + cls + '" data-action="search" title="Search (' + (IS_MAC ? '⌘' : 'Ctrl ') + 'K)" aria-haspopup="dialog">' +
        '<span class="ppx-rail-ico">' + ICON[it.icon] + '</span>' +
        '<span class="ppx-rail-label"' + (it.key ? ' data-i18n="' + it.key + '"' : '') + '>' + esc(it.label) + '</span>' +
        '<kbd class="ppx-rail-kbd ppx-rail-label">' + (IS_MAC ? '⌘ K' : 'Ctrl K') + '</kbd>' +
        '</button>'
      );
    }
    var attrs = it.site
      ? 'href="' + it.href + '" data-site-path="/"'
      : 'href="' + APP + it.route + '" data-app-path="' + it.route + '" data-route="' + it.route + '"';
    if (it.proxy) attrs += ' data-proxy="' + it.proxy + '"';
    return (
      '<a class="' + cls + '" ' + attrs + ' title="' + esc(it.label) + '"' + (it.key ? ' data-i18n-attr="title:' + it.key + '"' : '') + '>' +
      '<span class="ppx-rail-ico">' + iconHtml(it) + '</span>' +
      '<span class="ppx-rail-label"' + (it.key ? ' data-i18n="' + it.key + '"' : '') + '>' + esc(it.label) + '</span>' +
      '</a>'
    );
  }

  var nav = document.createElement('nav');
  nav.className = 'ppx-rail';
  nav.setAttribute('aria-label', 'Sections');
  nav.setAttribute('data-i18n-attr', 'aria-label:aria.sections');
  nav.innerHTML =
    '<div class="ppx-rail-panel">' +
    '<a class="ppx-rail-brand" href="' + APP + '/" data-app-path="/" data-proxy="app-home-brand-proxy" title="petrolprice.xyz">' +
    '<img src="/assets/brand/logo.svg" alt="" width="28" height="28" decoding="async" />' +
    '<span class="ppx-rail-label ppx-rail-wordmark">petrolprice.xyz</span></a>' +
    GROUPS.map(function (g) {
      return '<div class="ppx-rail-group' + (g.end ? ' ppx-rail-group--end' : '') + '">' +
        (g.heading ? '<div class="ppx-rail-heading" aria-hidden="true"><span data-i18n="' + g.headingKey + '">' + esc(g.heading) + '</span></div>' : '') +
        g.items.map(function (it) { return itemHtml(it, g.plain); }).join('') + '</div>';
    }).join('') +
    '</div>';

  document.documentElement.classList.add('has-ppx-rail');
  (document.body || document.documentElement).insertBefore(nav, document.body ? document.body.firstChild : null);

  /* ---- phones: the same sections as a drawer, after X's -------------------
     The hamburger slides this in from the right while the page slides left,
     rounded and dimmed (app-rail.css). The big rows are Home and every
     market; the small ones under the rule are the tools and settings.
     Built from GROUPS, so it can never list something the sidebar does not. */
  var drawerItems = function (filter) {
    var out = [];
    GROUPS.forEach(function (g) {
      g.items.forEach(function (it) {
        if (filter(it, g)) out.push(itemHtml(it, false));
      });
    });
    return out.join('');
  };
  var drawer = document.createElement('aside');
  drawer.className = 'ppx-drawer';
  drawer.id = 'ppx-drawer';
  drawer.setAttribute('aria-label', 'Menu');
  drawer.setAttribute('data-i18n-attr', 'aria-label:aria.menu');
  drawer.setAttribute('aria-hidden', 'true');
  drawer.setAttribute('inert', '');
  /* No header: the page's own top bar already carries the brand. The list
     starts at the top; Settings and About sit at the foot, as in the
     sidebar. */
  drawer.innerHTML =
    '<div class="ppx-drawer-list ppx-drawer-list--main">' +
    /* Search is the top bar's own icon on phones, so the drawer skips it. */
    drawerItems(function (it, g) { return !g.end && g.heading !== 'Tools' && it.action !== 'search'; }) +
    '</div><hr class="ppx-drawer-rule" />' +
    '<div class="ppx-drawer-list ppx-drawer-list--more">' +
    drawerItems(function (it, g) { return g.heading === 'Tools' || g.end; }) +
    '</div>';
  var scrim = document.createElement('div');
  scrim.className = 'ppx-drawer-scrim';
  scrim.setAttribute('aria-hidden', 'true');
  nav.parentNode.insertBefore(drawer, nav.nextSibling);
  drawer.parentNode.insertBefore(scrim, drawer.nextSibling);

  /* ---- language -----------------------------------------------------------
     Every app page carries this rail, so it boots the i18n runtime wherever
     the page does not do it itself (the dashboard does, from app.html). Pages
     paint their own strings on `ppx:localeready`. */
  var I18N_V = 'app-wide-0927d';
  document.addEventListener('DOMContentLoaded', function () {
    if (window.ppxI18n || document.querySelector('script[src*="i18n.min.js"]')) return;
    var sc = document.createElement('script');
    sc.src = '/assets/i18n.min.js?v=' + I18N_V;
    sc.onload = function () {
      try { if (window.ppxI18n) window.ppxI18n.init(); } catch (_) {}
    };
    document.head.appendChild(sc);
  });

  /* ---- current marker ---------------------------------------------------- */
  /* Home is the app's front door at `/`; `/home` is its old address. */
  function normalise(p) {
    var n = String(p || '/').replace(/\/(index|app)\.html$/, '/').replace(/\/+$/, '') || '/';
    return n === '/home' ? '/' : n;
  }
  function markCurrent(path) {
    var p = normalise(path);
    Array.prototype.forEach.call(document.querySelectorAll('.ppx-rail [data-route], .ppx-drawer [data-route]'), function (el) {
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

  /* ---- phones: Search in the top bar, left of the hamburger -----------------
     Opens the same palette as ⌘K. Added once the top bar exists. */
  document.addEventListener('DOMContentLoaded', function () {
    var anchor = document.querySelector('.app-topbar-actions .app-nav-menu-anchor');
    if (!anchor || document.getElementById('ppx-topbar-search')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'ppx-topbar-search';
    btn.className = 'app-topbar-icon-btn ppx-topbar-search';
    btn.setAttribute('aria-label', 'Search');
    btn.setAttribute('data-i18n-attr', 'aria-label:rail.search');
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.innerHTML = ICON.search;
    anchor.parentNode.insertBefore(btn, anchor);
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      closeDrawer();
      openSearch();
    });
  });

  /* ---- phones: pages start under the top bar, exactly --------------------
     Settings / Garage sit below the top bar at
     --ppx-top-chrome-block, a fixed 80px — but the phone top bar is taller
     (safe area + 64px), so the page overlapped its bottom edge. Measure it. */
  function syncTopChrome() {
    if (!phone.matches) {
      document.documentElement.style.removeProperty('--ppx-top-chrome-block');
      return;
    }
    var top = document.querySelector('.app-home-top');
    if (!top) return;
    var h = Math.ceil(top.getBoundingClientRect().bottom);
    if (h > 0) document.documentElement.style.setProperty('--ppx-top-chrome-block', h + 'px');
  }
  document.addEventListener('DOMContentLoaded', syncTopChrome);
  window.addEventListener('resize', syncTopChrome);
  window.addEventListener('load', syncTopChrome);

  /* One click handler for the sidebar and the drawer alike. */
  function onClick(fn) {
    nav.addEventListener('click', fn);
    drawer.addEventListener('click', fn);
  }

  /* ---- the drawer: open / close ------------------------------------------ */
  var phone = window.matchMedia ? window.matchMedia('(max-width: 639.98px)') : { matches: false };
  var drawerOpener = null;
  function openDrawer(trigger) {
    drawerOpener = trigger || null;
    drawer.removeAttribute('inert');
    drawer.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('ppx-drawer-open');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    var first = drawer.querySelector('.ppx-drawer-list a, .ppx-drawer-list button');
    if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (_) {} }, 60);
  }
  function closeDrawer() {
    if (!document.documentElement.classList.contains('ppx-drawer-open')) return;
    document.documentElement.classList.remove('ppx-drawer-open');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.setAttribute('inert', '');
    if (drawerOpener) {
      drawerOpener.setAttribute('aria-expanded', 'false');
      try { drawerOpener.focus({ preventScroll: true }); } catch (_) {}
    }
  }
  /* On phones the page's hamburger opens the drawer instead of the old
     dropdown menu (app-nav-menu.js), which is caught before it hears the
     click. Wider screens keep the sidebar and never see this. */
  document.addEventListener('click', function (e) {
    if (!phone.matches) return;
    var t = e.target.closest && e.target.closest('#app-nav-menu-trigger');
    if (!t) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (document.documentElement.classList.contains('ppx-drawer-open')) closeDrawer();
    else openDrawer(t);
  }, true);
  scrim.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDrawer();
  });
  /* A swipe back toward the edge it came from (right) closes it, as on X. */
  var touchX = null;
  var touchY = null;
  [drawer, scrim].forEach(function (el) {
    el.addEventListener('touchstart', function (e) {
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (touchX == null) return;
      var dx = e.changedTouches[0].clientX - touchX;
      var dy = e.changedTouches[0].clientY - touchY;
      touchX = null;
      if (dx > 48 && Math.abs(dx) > Math.abs(dy)) closeDrawer();
    }, { passive: true });
  });
  if (phone.addEventListener) phone.addEventListener('change', function () { if (!phone.matches) closeDrawer(); });

  /* ---- Petrol & Diesel follows where you are ------------------------------
     The dashboard no longer carries a separate "your country" table; the
     sidebar's link opens the main table filtered to the reader's market
     instead (/?country=<slug>, the dashboard's own URL state). A search pick
     sets its own ?country=, so the filter follows whichever the reader chose.
     The market is looked up once per session. */
  function geoSlug() {
    try {
      var cached = sessionStorage.getItem('ppx:geo-slug');
      if (cached != null) return Promise.resolve(cached);
    } catch (_) {}
    var remember = function (slug) {
      try { sessionStorage.setItem('ppx:geo-slug', slug || ''); } catch (_) {}
      return slug || '';
    };
    return Promise.all([
      fetch('/api/v1/geo', { headers: { accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; }),
      fetch('/assets/search-index.json', { headers: { accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : []; }),
    ])
      .then(function (x) {
        var iso2 = x[0] && String(x[0].country_code || '').toUpperCase();
        var hit = (x[1] || []).filter(function (m) { return m.i === iso2; })[0];
        return remember(hit ? hit.s : '');
      })
      .catch(function () { return ''; });
  }
  onClick(function (e) {
    var a = e.target.closest && e.target.closest('[data-route="/petrol"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    setOpen(false);
    closeDrawer();
    geoSlug().then(function (slug) {
      location.href = slug ? '/petrol?country=' + encodeURIComponent(slug) : '/petrol';
    });
  });

  /* ---- clicks: hand in-app views to the menu that owns them --------------- */
  onClick(function (e) {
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
    closeDrawer();
    /* Settings and Garage share one full-page view; the time machine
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

  /* ---- search (⌘K / Ctrl K), after Dash's --------------------------------
     A palette over every section in the sidebar and every market we price.
     A market expands into one row per energy we publish for it — petrol and
     diesel, electricity, water, natural gas — each with its price and change,
     and each opening that page on that market (the dashboard's ?country=,
     a utility page's ?market= detail). The market list and the utility
     figures load on first open (/assets/search-index.json and
     /assets/overview-data.json, built at deploy); pump prices are live from
     /api/overview, fetched for the markets on screen only. */
  var cmdk = null;
  var markets = null;
  var utils = null;
  var fuel = {}; // iso2 -> { p, c, d } | 'loading' | null
  var results = [];
  var active = 0;

  function pages() {
    var out = [];
    GROUPS.forEach(function (g) {
      g.items.forEach(function (it) {
        if (it.action) return;
        var label = T(it.key, it.label);
        out.push({ kind: 'page', label: label, icon: it.icon, img: it.img, it: it, hay: (label + ' ' + it.label).toLowerCase() });
      });
    });
    return out;
  }
  /* Built when the palette first opens, so its labels are in the reader's language. */
  var PAGES = null;

  /* What a market expands into, each a row that reads as the result itself:
     flag · name · price · change. Pump grades use the dashboard's own names
     and open it on that grade (?country=…&fuel=…); utilities open their
     page's detail panel. */
  var GRADES = [
    { api: 'RON95', label: 'Regular', key: 'fuel.regular', token: 'regular' },
    { api: 'RON97', label: 'Premium', key: 'fuel.premium', token: 'premium' },
    { api: 'diesel', label: 'Diesel', key: 'fuel.diesel', token: 'diesel' },
  ];
  var ENERGY = [
    { key: 'electricity', i18n: 'nav.electricity', label: 'Electricity', img: 'electricity', unit: 'kWh', path: '/electricity' },
    { key: 'water', i18n: 'nav.water', label: 'Water', img: 'water', unit: 'm³', path: '/water' },
    { key: 'gas', i18n: 'nav.gas', label: 'Natural gas', img: 'natural-gas', unit: 'kWh', path: '/natural-gas' },
  ];

  function getJSON(url) {
    return fetch(url, { headers: { accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function loadIndex() {
    if (markets) return Promise.resolve();
    return Promise.all([getJSON('/assets/search-index.json'), getJSON('/assets/overview-data.json')]).then(function (x) {
      markets = (x[0] || []).map(function (m) {
        var local = countryName(m.i, m.n);
        var name = (local + ' ' + m.n + ' ' + m.i + ' ' + (m.a || '')).toLowerCase();
        return { kind: 'market', label: local, iso2: m.i, slug: m.s, name: name, hay: (name + ' ' + (m.r || []).join(' ')).toLowerCase() };
      });
      utils = x[1] || {};
    });
  }

  var fuelLoads = {};
  var changeListeners = [];
  function loadFuel(iso2) {
    if (fuelLoads[iso2]) return fuelLoads[iso2];
    fuel[iso2] = 'loading';
    fuelLoads[iso2] = getJSON('/api/overview?country=' + encodeURIComponent(iso2)).then(function (d) {
      var m = d && d.market;
      fuel[iso2] = m ? { c: m.currency, prices: m.prices, change: m.change30, variants: m.variants || [] } : null;
      /* The grade rows exist only once we know which grades the market quotes. */
      if (cmdk && !cmdk.hidden) refresh();
      changeListeners.forEach(function (fn) { try { fn(); } catch (_) {} });
    });
    return fuelLoads[iso2];
  }

  /* Numbers as the /home tiles write them: ISO code, then the figure. */
  function num(v) {
    var a = Math.abs(v);
    var dp = a >= 100 ? 0 : a >= 1 ? 2 : 3;
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function deltaHtml(p, span) {
    if (p == null || !isFinite(p)) return '<span class="ppx-cmdk-delta">—</span>';
    var r = Math.round(p * 10) / 10;
    /* Read from the payer's side, as everywhere on the site: up is red. */
    var cls = r > 0 ? ' ppx-cmdk-delta--up' : r < 0 ? ' ppx-cmdk-delta--down' : '';
    return '<span class="ppx-cmdk-delta' + cls + '">' + (r > 0 ? '▲ ' : r < 0 ? '▼ ' : '') + Math.abs(r).toFixed(1) + '%' +
      '<span class="ppx-cmdk-span">' + span + '</span></span>';
  }

  /* A place matches from the start of one of its words ("sab" → Sabah). */
  function placeMatches(name, q) {
    var h = ' ' + String(name || '').toLowerCase();
    return h.indexOf(' ' + q) !== -1;
  }

  /* More regions than this and a market lists its averages plus a hint;
     the US's 153 state rows would bury every other result. */
  var MAX_VARIANTS = 18;
  var MAX_UTILITY_ROWS = 6;

  function energyRows(m, focus) {
    var rows = [];
    var grade = {};
    GRADES.forEach(function (g) { grade[g.api] = g; });
    var fuelHref = function (g) { return '/petrol?country=' + encodeURIComponent(m.slug) + '&fuel=' + g.token; };
    var f = fuel[m.iso2];
    if (f === undefined || f === 'loading') {
      rows.push({ kind: 'result', market: m, label: T('fuel.regular', 'Regular'), wait: true, href: '/petrol?country=' + encodeURIComponent(m.slug) });
    } else if (f) {
      var vars = f.variants || [];
      if (!focus) {
        GRADES.forEach(function (g) {
          if (f.prices[g.api] == null) return;
          rows.push({
            kind: 'result', id: 'fuel|' + m.iso2 + '|' + g.api + '|', energy: 'fuel', market: m, label: T(g.key, g.label), where: vars.length ? T('search.average', 'average') : '', c: f.c, v: f.prices[g.api],
            unit: 'L', d: f.change[g.api], span: '1m', href: fuelHref(g),
          });
        });
      }
      var shown = focus ? vars.filter(function (x) { return placeMatches(x.where, focus); }) : vars;
      if (shown.length <= MAX_VARIANTS) {
        shown.forEach(function (x) {
          var g = grade[x.grade];
          if (!g) return;
          rows.push({
            kind: 'result', id: 'fuel|' + m.iso2 + '|' + g.api + '|' + x.where, energy: 'fuel', market: m, label: T(g.key, g.label), where: x.where, c: f.c, v: x.price,
            unit: 'L', d: x.change30, span: '1m', href: fuelHref(g),
          });
        });
      } else {
        var places = {};
        vars.forEach(function (x) { places[x.where] = 1; });
        rows.push({ kind: 'hint', market: m, text: T('search.regions', '{n} regions — type one to see its prices', { n: Object.keys(places).length }) });
      }
    }
    ENERGY.forEach(function (e) {
      var u = utils && utils[e.key] && utils[e.key].markets && utils[e.key].markets[m.iso2];
      if (!u) return;
      var all = u.providers
        ? u.providers.map(function (p) { return { where: p.p, v: p.v, c: p.c, d: p.yoy, id: p.id }; })
        : [{ where: '', v: u.v, c: u.c, d: u.yoy, id: u.id }];
      var list = all;
      if (focus) {
        list = all.filter(function (x) { return x.where && placeMatches(x.where, focus); });
      } else if (all.length > MAX_UTILITY_ROWS) {
        /* The US bills by state (51): its headline, and the hint says type one. */
        list = [{ where: '', v: u.v, c: u.c, d: u.yoy, id: u.id }];
        if (!rows.some(function (r) { return r.kind === 'hint'; })) {
          rows.push({ kind: 'hint', market: m, text: T('search.regions', '{n} regions — type one to see its prices', { n: all.length }) });
        }
      }
      list.forEach(function (x) {
        rows.push({
          kind: 'result', id: e.key + '|' + m.iso2 + '||' + (x.where || ''), energy: e.key, market: m, label: T(e.i18n, e.label), where: x.where, c: x.c, v: x.v, unit: e.unit, d: x.d, span: '1y',
          href: e.path + (x.id ? '?market=' + encodeURIComponent(x.id) : ''),
        });
      });
    });
    return rows;
  }

  function search(q) {
    if (!PAGES) PAGES = pages();
    q = q.trim().toLowerCase();
    if (!q) return PAGES.slice();
    /* An exact word (a code or alias: "uk", "usa") beats a prefix ("Ukraine"),
       which beats a word start. Markets match only from the start of a word
       — "gas" must not find Madagascar — while section names also match
       inside, since there are few of them. */
    var score = function (r) {
      var h = r.hay;
      if ((' ' + h + ' ').indexOf(' ' + q + ' ') !== -1) return 0;
      if (h.indexOf(q) === 0) return 1;
      if (h.indexOf(' ' + q) !== -1) return 2;
      if (r.kind === 'page' && h.indexOf(q) !== -1) return 3;
      return -1;
    };
    var rank = function (list) {
      return list
        .map(function (r) { return { r: r, s: score(r) }; })
        .filter(function (x) { return x.s >= 0; })
        .sort(function (a, b) { return a.s - b.s || a.r.label.localeCompare(b.r.label); })
        .map(function (x) { return x.r; });
    };
    /* Sections first, then up to three markets, each expanded into results. */
    var out = rank(PAGES).slice(0, 4);
    var hit = rank(markets || []).slice(0, 3);
    hit.forEach(function (m) {
      loadFuel(m.iso2);
      /* Typed the country (or its code) → everything in it. Typed a place in
         it — a state, a city, a fuel company, a utility → just that place. */
      var focus = (' ' + m.name).indexOf(' ' + q) !== -1 ? null : q;
      var rows = energyRows(m, focus);
      /* A place we index but price nothing under (only once the pump data
         shows it) falls back to the whole market rather than nothing. */
      if (focus && !rows.some(function (r) { return r.kind === 'result' || r.wait; })) rows = energyRows(m, null);
      rows.forEach(function (r) {
        r.many = hit.length > 1;
        out.push(r);
      });
    });
    return out;
  }

  function rowHtml(r, i, idPrefix, current) {
    var sel = current == null ? active : current;
    var open = '<li role="option" id="' + (idPrefix || 'ppx-cmdk-') + i + '" class="ppx-cmdk-item' + (r.kind === 'result' ? ' ppx-cmdk-item--result' : '') +
      '" data-i="' + i + '" aria-selected="' + (i === sel) + '"' +
      (r.kind === 'result' ? ' title="' + esc(r.market.label + ' · ' + r.label + (r.where ? ' · ' + r.where : '')) + '"' : '') + '>';
    if (r.kind === 'page') {
      return open + '<span class="ppx-cmdk-ico">' + iconHtml(r) + '</span><span class="ppx-cmdk-label">' + esc(r.label) + '</span></li>';
    }
    if (r.kind === 'hint') {
      return '<li class="ppx-cmdk-hint" role="presentation"><span class="ppx-cmdk-flag fi fi-' + esc(r.market.iso2.toLowerCase()) +
        '" aria-hidden="true"></span>' + esc(r.text) + '</li>';
    }
    var value = r.wait
      ? '<span class="ppx-cmdk-val ppx-cmdk-val--wait">…</span><span class="ppx-cmdk-delta"></span>'
      : '<span class="ppx-cmdk-val"><span class="ppx-cmdk-ccy">' + esc(r.c) + '</span>' + num(r.v) +
        '<span class="ppx-cmdk-unit">/' + r.unit + '</span></span>' + deltaHtml(r.d, r.span);
    return open +
      '<span class="ppx-cmdk-flag fi fi-' + esc(r.market.iso2.toLowerCase()) + '" aria-hidden="true"></span>' +
      '<span class="ppx-cmdk-label">' + esc(r.label) +
      (r.where ? '<span class="ppx-cmdk-where">' + esc(r.where) + '</span>' : '') +
      /* Several markets on screen: say whose row this is. */
      (r.many ? '<span class="ppx-cmdk-country">' + esc(r.market.label) + '</span>' : '') +
      '</span>' + value + '</li>';
  }

  function render() {
    var list = cmdk.querySelector('.ppx-cmdk-list');
    var q = cmdk.querySelector('input').value.trim();
    if (!results.length) {
      list.innerHTML = '<li class="ppx-cmdk-empty">' + esc(T('search.none', 'No section or market matches “{q}”.', { q: q })) + '</li>';
      return;
    }
    var head = q ? '' : '<li class="ppx-cmdk-head" role="presentation">' + esc(T('search.jumpTo', 'Jump to')) + '</li>';
    list.innerHTML = head + results.map(function (r, i) { return rowHtml(r, i); }).join('');
    cmdk.querySelector('input').setAttribute('aria-activedescendant', 'ppx-cmdk-' + active);
    var sel = list.querySelector('[aria-selected="true"]');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
  }

  function pickable(i) {
    return results[i] && results[i].kind !== 'hint';
  }
  /* The next selectable row from `from` in direction `dir`, skipping hints. */
  function step(from, dir) {
    for (var i = from; i >= 0 && i < results.length; i += dir) if (pickable(i)) return i;
    return active;
  }

  function update() {
    results = search(cmdk.querySelector('input').value);
    active = step(0, 1);
    render();
  }

  /* New data for rows already on screen: rebuild, keep the reader's place. */
  function refresh() {
    results = search(cmdk.querySelector('input').value);
    active = step(Math.min(active, Math.max(0, results.length - 1)), 1);
    render();
  }

  function go(r) {
    closeSearch();
    if (!r || r.kind === 'hint') return;
    if (r.kind === 'result') {
      location.href = r.href;
      return;
    }
    var it = r.it;
    var el = nav.querySelector(it.route != null ? '[data-route="' + it.route + '"]' : '[data-site-path]');
    if (el) el.click();
  }

  /* ---- the same search for other surfaces ----------------------------------
     /home's watchlist adds from exactly these results. Rows carry a stable
     `id` — energy|ISO|grade|place — that `resolve` turns back into today's
     row, so a saved item always shows the live price. */
  function findMarket(iso2) {
    for (var i = 0; i < (markets || []).length; i++) if (markets[i].iso2 === iso2) return markets[i];
    return null;
  }
  window.ppxSearch = {
    load: loadIndex,
    /* Markets only: sections are places to go, not things to watch. */
    query: function (q) {
      if (!String(q || '').trim() || !markets) return [];
      return search(q).filter(function (r) { return r.kind !== 'page'; });
    },
    rowHtml: function (r, i, idPrefix, current) { return rowHtml(r, i, idPrefix, current); },
    onChange: function (fn) { changeListeners.push(fn); },
    /* Every row a market lists, with no place typed. */
    marketRows: function (iso2) {
      return loadIndex().then(function () {
        var m = findMarket(iso2);
        if (!m) return [];
        return loadFuel(iso2).then(function () { return energyRows(m, null); });
      });
    },
    resolve: function (id) {
      var bits = String(id || '').split('|');
      var iso2 = bits[1];
      var place = bits.slice(3).join('|');
      return loadIndex().then(function () {
        var m = findMarket(iso2);
        if (!m) return null;
        return loadFuel(iso2).then(function () {
          var rows = energyRows(m, place ? place.toLowerCase() : null);
          if (place && !rows.some(function (r) { return r.id === id; })) rows = energyRows(m, null);
          for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
          return null;
        });
      });
    },
  };

  function openSearch() {
    if (!cmdk) {
      cmdk = document.createElement('div');
      cmdk.className = 'ppx-cmdk';
      cmdk.hidden = true;
      cmdk.setAttribute('role', 'dialog');
      cmdk.setAttribute('aria-modal', 'true');
      cmdk.setAttribute('aria-label', T('rail.search', 'Search'));
      cmdk.innerHTML =
        '<div class="ppx-cmdk-scrim" data-close></div>' +
        '<div class="ppx-cmdk-panel">' +
        '<div class="ppx-cmdk-field"><span class="ppx-cmdk-ico">' + ICON.search + '</span>' +
        '<input type="text" placeholder="' + esc(T('search.placeholder', 'Search a country or a market')) + '" autocomplete="off" spellcheck="false" ' +
        'role="combobox" aria-expanded="true" aria-controls="ppx-cmdk-list" aria-autocomplete="list" />' +
        '<kbd class="ppx-cmdk-esc">Esc</kbd></div>' +
        '<ul class="ppx-cmdk-list" id="ppx-cmdk-list" role="listbox"></ul>' +
        '</div>';
      document.body.appendChild(cmdk);
      var input = cmdk.querySelector('input');
      input.addEventListener('input', update);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); active = step(Math.min(results.length - 1, active + 1), 1); render(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); active = step(Math.max(0, active - 1), -1); render(); }
        else if (e.key === 'Enter') { e.preventDefault(); go(results[active]); }
        else if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
      });
      cmdk.addEventListener('mousemove', function (e) {
        var li = e.target.closest && e.target.closest('.ppx-cmdk-item');
        if (li && +li.getAttribute('data-i') !== active) { active = +li.getAttribute('data-i'); render(); }
      });
      cmdk.addEventListener('click', function (e) {
        if (e.target.hasAttribute('data-close')) return closeSearch();
        var li = e.target.closest && e.target.closest('.ppx-cmdk-item');
        if (li) go(results[+li.getAttribute('data-i')]);
      });
    }
    var input = cmdk.querySelector('input');
    input.value = '';
    cmdk.hidden = false;
    document.documentElement.classList.add('ppx-cmdk-open');
    update();
    input.focus();
    loadIndex().then(function () { if (!cmdk.hidden && input.value) update(); });
  }

  function closeSearch() {
    if (!cmdk || cmdk.hidden) return;
    cmdk.hidden = true;
    document.documentElement.classList.remove('ppx-cmdk-open');
    var btn = nav.querySelector('[data-action="search"]');
    if (btn && getComputedStyle(nav).display !== 'none') btn.focus({ preventScroll: true });
  }

  onClick(function (e) {
    var b = e.target.closest && e.target.closest('[data-action="search"]');
    if (!b) return;
    e.preventDefault();
    setOpen(false);
    closeDrawer();
    openSearch();
  });
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k') {
      e.preventDefault();
      if (cmdk && !cmdk.hidden) closeSearch();
      else openSearch();
    }
  });
})();
