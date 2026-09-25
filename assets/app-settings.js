/**
 * Shared Settings bottom-sheet controller.
 * Used by home app (`home.html`, `/home`).
 *
 * Expects markup with these ids:
 *   #app-settings-sheet             — the pull-up sheet wrapper (uses [hidden])
 *   #app-settings-backdrop          — backdrop <button> that closes on click
 *   #app-settings-sheet-handle      — top drag-handle strip that closes on click
 *   #app-settings-close             — explicit × close button
 *   #app-settings-lang              — <select> for UI language
 *   #app-settings-currency          — <select> for display currency
 *   #app-open-settings              — optional legacy opener; menu uses #app-nav-open-settings
 *
 * @param {{ onUsdToggle?: () => void }} [opts] - called after language/currency changes
 * @returns {{ open: () => void, close: () => void } | null}
 */
function initAppSettingsSheet(opts) {
  const sheet = document.getElementById('app-settings-sheet');
  const backdrop = document.getElementById('app-settings-backdrop');
  const handle = document.getElementById('app-settings-sheet-handle');
  const closeBtn = document.getElementById('app-settings-close');
  const pages = document.getElementById('app-settings-pages');
  const decimalsChk = document.getElementById('app-settings-decimals');
  const unitValueEl = document.getElementById('app-settings-unit-value');
  const carValueEl = document.getElementById('app-settings-car-value');
  const marketCcyChk = document.getElementById('app-settings-market-currency');
  const ccyOptionsEl = document.getElementById('app-settings-currency-options');
  const langValueEl = document.getElementById('app-settings-lang-value');
  const ccyValueEl = document.getElementById('app-settings-currency-value');
  const themeValueEl = document.getElementById('app-settings-theme-value');
  const trigger = document.getElementById('app-open-settings');

  /* Full-page routes. Each surface has its own URL; the URL is the same on every
     screen, only the presentation differs (desktop = full page via CSS, mobile =
     the pull-up sheet). Path -> which view of the settings sheet to open. */
  const APP_ROOT_PATH = '/';
  /* `/me`, not `/account`: `account/index.html` is a real file, and Vercel
     checks the filesystem before rewrites — so app.petrolprice.xyz/account
     serves the API-keys page. An in-app route there would work until the first
     refresh, then drop a dashboard user somewhere they did not ask to be. */
  const ROUTE_VIEWS = {
    '/settings': { standalone: false, page: null },
    '/garage': { standalone: true, page: 'car' },
    '/fuel-log': { standalone: true, page: 'fuellog' },
    '/me': { standalone: true, page: 'account' },
  };
  function routeForPath(pathname) {
    const p = String(pathname || '/').replace(/\/+$/, '') || '/';
    return Object.prototype.hasOwnProperty.call(ROUTE_VIEWS, p) ? ROUTE_VIEWS[p] : null;
  }
  /* Settings and its sub-pages are full pages at every width (app.css) — phones
     no longer get the pull-up sheet — so there is no slide-down to animate. */
  function isDesktopView() {
    return true;
  }
  const onUsdToggle = opts && typeof opts.onUsdToggle === 'function' ? opts.onUsdToggle : null;
  if (!sheet) return null;

  function syncBodyScroll() {
    try {
      if (typeof window.homeSheetsSyncBodyScroll === 'function') {
        window.homeSheetsSyncBodyScroll();
        return;
      }
      document.body.style.overflow = sheet.hidden ? '' : 'hidden';
    } catch (_) {}
  }

  const LANG_NAMES = {
    en: 'English', es: 'Español', fr: 'Français', ru: 'Русский', zh: '中文', ar: 'العربية',
  };

  function currentLang() {
    try { return window.ppxI18n ? window.ppxI18n.getLocale() : 'en'; } catch (_) { return 'en'; }
  }
  function currentCcy() {
    try {
      return typeof window.ppxCurrencyPref === 'function' ? window.ppxCurrencyPref() : 'USD';
    } catch (_) { return 'USD'; }
  }
  function currentFixedCcy() {
    try {
      return typeof window.ppxCurrencyFixedPref === 'function' ? window.ppxCurrencyFixedPref() : 'USD';
    } catch (_) { return 'USD'; }
  }
  function currentTheme() {
    try {
      return typeof window.ppxThemePref === 'function' ? window.ppxThemePref() : 'system';
    } catch (_) { return 'system'; }
  }
  function t(key, fallback) {
    try {
      if (typeof window.ppxT === 'function') {
        const s = window.ppxT(key);
        if (s && s !== key) return s;
      }
    } catch (_) {}
    return fallback;
  }

  function optionLabel(btn) {
    const el = btn.querySelector('.app-settings-option-label');
    return el ? el.textContent.trim() : '';
  }

  /** Reflect the stored prefs onto the rows + option checkmarks. */
  function syncToggle() {
    if (!pages) return;
    try {
      const lang = currentLang();
      const ccy = currentCcy();
      const marketLocal = ccy === 'local';
      /* List checkmark tracks the fixed ISO pick even while market-local is on. */
      const listCcy = marketLocal ? currentFixedCcy() : ccy;

      /* Only offer currencies we can actually convert into — otherwise the pick
         silently falls back to local and looks broken. Rates load from the
         Currency sheet at runtime, so re-check on every open. */
      let usable = null;
      if (typeof window.ppxCurrenciesWithRates === 'function') {
        usable = window.ppxCurrenciesWithRates();
      }

      pages.querySelectorAll('[data-settings-lang]').forEach(function (btn) {
        const on = btn.getAttribute('data-settings-lang') === lang;
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
        if (on && langValueEl) langValueEl.textContent = optionLabel(btn);
      });

      if (ccyOptionsEl) {
        ccyOptionsEl.classList.toggle('is-dimmed', marketLocal);
        ccyOptionsEl.setAttribute('aria-disabled', marketLocal ? 'true' : 'false');
      }

      let listLabel = '';
      pages.querySelectorAll('[data-settings-currency]').forEach(function (btn) {
        const code = btn.getAttribute('data-settings-currency');
        if (usable) btn.hidden = usable.indexOf(code) === -1;
        const on = code === listCcy;
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
        if (on) listLabel = optionLabel(btn);
      });

      if (ccyValueEl) {
        ccyValueEl.textContent = marketLocal
          ? t('settings.currencyLocal', "Market's own currency")
          : (listLabel || listCcy);
      }

      if (langValueEl && !langValueEl.textContent) langValueEl.textContent = LANG_NAMES[lang] || lang;

      const unit =
        typeof window.ppxUnitPref === 'function' ? window.ppxUnitPref() : 'auto';
      let unitLabel = '';
      pages.querySelectorAll('[data-settings-unit]').forEach(function (btn) {
        const on = btn.getAttribute('data-settings-unit') === unit;
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
        if (on) unitLabel = optionLabel(btn);
      });
      if (unitValueEl) unitValueEl.textContent = unitLabel;

      const theme = currentTheme();
      let themeLabel = '';
      pages.querySelectorAll('[data-settings-theme]').forEach(function (btn) {
        const on = btn.getAttribute('data-settings-theme') === theme;
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
        if (on) themeLabel = optionLabel(btn);
      });
      if (themeValueEl) {
        themeValueEl.textContent = themeLabel || (
          theme === 'light' ? t('settings.themeLight', 'Light')
            : theme === 'dark' ? t('settings.themeDark', 'Dark')
              : t('settings.themeDevice', 'Device')
        );
      }

      if (decimalsChk && typeof window.ppxCommaDecimals === 'function') {
        decimalsChk.checked = window.ppxCommaDecimals();
      }

      /* My Garage: paint vehicle cards; root row shows count (or the only name). */
      renderGarage();
      if (marketCcyChk) marketCcyChk.checked = marketLocal;
    } catch (_) {}
  }

  /* --- Drill-down: sub-page slides in from the right, root slides out left --- */
  let activePage = 'root';

  function pageEl(name) {
    return pages ? pages.querySelector('[data-settings-page="' + name + '"]') : null;
  }

  /** Height the sheet to whichever page is showing, so it grows/shrinks smoothly. */
  function sizeTo(name) {
    if (!pages) return;
    const el = pageEl(name);
    if (!el) return;
    const prev = el.hidden;
    el.hidden = false;
    const h = el.scrollHeight;
    el.hidden = prev;
    pages.style.height = h + 'px';
  }

  function showPage(name) {
    if (!pages || name === activePage) return;
    const target = pageEl(name);
    if (!target) return;

    if (name === 'root') {
      const sub = pageEl(activePage);
      pages.classList.remove('is-sub');
      if (sub) {
        sub.classList.remove('is-active');
        /* Keep it in the DOM through the slide-out, then hide it. */
        setTimeout(function () {
          if (activePage === 'root') sub.hidden = true;
        }, 300);
      }
      activePage = 'root';
      sizeTo('root');
      return;
    }

    target.hidden = false;
    /* Force layout so the transform transition actually runs from translateX(100%). */
    void target.offsetWidth;
    pages.classList.add('is-sub');
    target.classList.add('is-active');
    activePage = name;
    sizeTo(name);
    /* Deliberately do NOT focus the first option: on touch devices that paints a
       :focus-visible ring around it, which reads as a selection box. Keyboard
       users still get the ring by tabbing. */
  }

  if (pages) {
    pages.addEventListener('click', function (ev) {
      const openBtn = ev.target.closest('[data-settings-open]');
      if (openBtn) { showPage(openBtn.getAttribute('data-settings-open')); return; }

      if (ev.target.closest('[data-settings-back]')) { showPage('root'); return; }

      const langBtn = ev.target.closest('[data-settings-lang]');
      if (langBtn) {
        const code = langBtn.getAttribute('data-settings-lang');
        try {
          if (window.ppxI18n) {
            window.ppxI18n.setLocale(code).then(function () {
              syncToggle();
              sizeTo(activePage);
              fireRepaint();
            });
          }
        } catch (_) { fireRepaint(); }
        syncToggle();
        sizeTo(activePage);
        return;
      }

      const ccyBtn = ev.target.closest('[data-settings-currency]');
      if (ccyBtn) {
        try {
          if (typeof window.ppxSetCurrencyPref === 'function') {
            /* Picking a fixed currency always exits market-local mode. */
            window.ppxSetCurrencyPref(ccyBtn.getAttribute('data-settings-currency'));
          }
        } catch (_) {}
        syncToggle();
        sizeTo(activePage);
        fireRepaint();
        return;
      }

      const unitBtn = ev.target.closest('[data-settings-unit]');
      if (unitBtn) {
        try {
          if (typeof window.ppxSetUnitPref === 'function') {
            window.ppxSetUnitPref(unitBtn.getAttribute('data-settings-unit'));
          }
        } catch (_) {}
        syncToggle();
        sizeTo(activePage);
        fireRepaint();
        return;
      }

      const themeBtn = ev.target.closest('[data-settings-theme]');
      if (themeBtn) {
        try {
          if (typeof window.ppxSetThemePref === 'function') {
            window.ppxSetThemePref(themeBtn.getAttribute('data-settings-theme'));
          }
        } catch (_) {}
        syncToggle();
        sizeTo(activePage);
      }
    });
  }

  /**
   * @param {string} [page] Drill straight into a sub-page (e.g. 'car' for My Garage).
   * @param {{standalone?: boolean}} [opts] Standalone presents the page as a card in
   *   its own right — sheet titled for the page, no Settings chrome or back arrow.
   *   My Garage is a feature, not a preference; reached from the menu it should not
   *   look like somewhere you wandered into inside Settings.
   */
  function open(page, opts) {
    const standalone = !!(opts && opts.standalone) && !!page && page !== 'root';
    try {
      if (typeof window.closeAllHomeBottomSheets === 'function') {
        window.closeAllHomeBottomSheets('app-settings-sheet');
      }
    } catch (_) {}
    sheet.classList.toggle('app-settings-sheet--standalone', standalone);
    setSheetTitle(standalone ? page : null);
    if (pages) {
      /* Always open on the root page, never mid-drill-down. */
      pages.classList.remove('is-sub');
      pages.querySelectorAll('.app-settings-page--sub').forEach(function (el) {
        el.classList.remove('is-active');
        el.hidden = true;
      });
      activePage = 'root';
      pages.style.height = '';
    }
    syncToggle();
    sheet.classList.remove('is-closing');
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    syncBodyScroll();
    /* scrollHeight is 0 while [hidden] — measure only now that it is laid out,
       and skip the transition for this first sizing. */
    /* Fill dynamic standalone pages before they're measured/shown. */
    if (standalone && page === 'fuellog') renderFuelLogPage();
    if (pages) {
      const t = pages.style.transition;
      pages.style.transition = 'none';
      /* Standalone opens ON the page: sizing to root first would flash the
         Settings list behind it. */
      if (standalone) showPageInstant(page);
      else sizeTo('root');
      void pages.offsetWidth;
      pages.style.transition = t;
    }
    /* Deep link into Settings (not standalone): the sheet is laid out now, so the
       drill-down animates from root exactly as a tap would. */
    if (!standalone && page && page !== 'root' && pageEl(page)) showPage(page);
  }

  /**
   * Re-measure the page currently on screen.
   *
   * `sizeTo` pins `#app-settings-pages` to a fixed pixel height, and the
   * container clips. A page whose content arrives *after* that measurement —
   * the account view fetches its config and lazily imports an auth bundle — is
   * then silently cut off at the old height, which is how the sign-in button
   * ended up rendered but invisible. Such pages call this once they have drawn.
   */
  window.__appResizeSettingsPage = function () {
    try {
      if (activePage) sizeTo(activePage);
    } catch (_) {}
  };

  /** Present a sub-page with no slide-in from root — used by standalone opens. */
  function showPageInstant(name) {
    const target = pageEl(name);
    if (!pages || !target) return;
    target.hidden = false;
    pages.classList.add('is-sub');
    target.classList.add('is-active');
    activePage = name;
    sizeTo(name);
  }

  /** Sheet title: the page's own name when standalone, otherwise "Settings". */
  function setSheetTitle(page) {
    const titleEl = document.getElementById('app-settings-sheet-title');
    if (!titleEl) return;
    let key = 'settings.title';
    let fallback = 'Settings';
    if (page === 'car') { key = 'settings.myGarage'; fallback = 'My Garage'; }
    else if (page === 'fuellog') { key = 'garage.fuelLog'; fallback = 'Fuel log'; }
    else if (page === 'account') { key = 'nav.account'; fallback = 'Account'; }
    const s = T(key);
    titleEl.setAttribute('data-i18n', key);
    titleEl.textContent = s === key ? fallback : s;
  }

  function close() {
    if (sheet.hidden || sheet.classList.contains('is-closing')) return;
    /* Closing a view returns the URL to the dashboard. replaceState (not a new
       entry) so the browser Back button doesn't reopen what we just closed. */
    try {
      if (routeForPath(window.location.pathname)) {
        window.history.replaceState({}, '', APP_ROOT_PATH);
      }
    } catch (_) {}
    syncNavCurrent();
    const panel = sheet.querySelector('.app-home-bottom-sheet-panel');
    const finalize = function () {
      sheet.classList.remove('is-closing');
      sheet.hidden = true;
      sheet.setAttribute('aria-hidden', 'true');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      if (panel) {
        panel.classList.remove('is-sheet-dragging');
        panel.style.transition = '';
        panel.style.transform = '';
        panel.style.animation = '';
      }
      syncBodyScroll();
      try {
        trigger?.focus();
      } catch (_) {}
    };
    /* Desktop shows this as a full page, not a bottom card — the slide-down
       close animation doesn't apply there, so just hide it. */
    if (!isDesktopView() && typeof window.homeAnimateBottomSheetClose === 'function') {
      window.homeAnimateBottomSheetClose(sheet, panel, finalize);
    } else {
      finalize();
    }
  }

  if (trigger) {
    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      if (sheet.hidden) navigateToView('/settings');
      else close();
    });
  }
  if (backdrop) backdrop.addEventListener('click', close);
  if (handle) handle.addEventListener('click', close);
  if (closeBtn) closeBtn.addEventListener('click', close);
  /* Desktop keeps the app top bar visible above the full-page view; clicking the
     logo should leave the view and go to the dashboard (its own reset-home still
     runs). Harmless on mobile — no view is a route-covered full page there. */
  const brandBtn = document.querySelector('.app-home-brand');
  if (brandBtn) {
    brandBtn.addEventListener('click', function () {
      if (routeForPath(window.location.pathname)) close();
    });
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !sheet.hidden) close();
  });

  function fireRepaint() {
    if (!onUsdToggle) return;
    try { onUsdToggle(); } catch (_) {}
  }

  /* ---- My Garage ---------------------------------------------------------
     Vehicles render as read-only cards; tapping one opens the vehicle bottom
     sheet (name + type + model + plate + tank slider + Delete + Save). No
     inline forms. Save is explicit: the header Save commits; backdrop / Esc
     dismiss without saving.

     Store lives in app-home-core.js (ppxCarsList / ppxCarsSave / …) so the
     market card and settings share one source of truth. Everything is built
     with DOM APIs — vehicle names are user input. There is no global “active”
     vehicle; the market card owns the pick. */

  const T = function (k, v) {
    return typeof window.ppxT === 'function' ? window.ppxT(k, v) : k;
  };

  const TANK_RANGE = {
    min: 10, max: 150, step: 1, def: 45,
    fmt: function (v) { return Math.round(v) + ' L'; },
  };
  const NAME_MAX = 24;
  const MODEL_MAX = 40;
  const PLATE_MAX = 20;
  const CAR_TYPES =
    Array.isArray(window.PPX_CAR_TYPES) && window.PPX_CAR_TYPES.length
      ? window.PPX_CAR_TYPES
      : ['car', 'suv', 'hatchback', 'pickup', 'van', 'motorcycle', 'other'];
  const CAR_TYPE_DEFAULT =
    typeof window.PPX_CAR_TYPE_DEFAULT === 'string' ? window.PPX_CAR_TYPE_DEFAULT : 'car';
  const CAR_TYPE_KEYS = {
    car: 'garage.typeCar',
    suv: 'garage.typeSuv',
    hatchback: 'garage.typeHatchback',
    pickup: 'garage.typePickup',
    van: 'garage.typeVan',
    motorcycle: 'garage.typeMotorcycle',
    other: 'garage.typeOther',
  };
  const CAR_TYPE_FALLBACK = {
    car: 'Car / Sedan',
    suv: 'SUV / Crossover',
    hatchback: 'Hatchback',
    pickup: 'Pickup / Truck',
    van: 'Van / MPV',
    motorcycle: 'Motorcycle',
    other: 'Other',
  };

  function normalizeCarType(raw) {
    if (typeof window.ppxCarNormalizeType === 'function') return window.ppxCarNormalizeType(raw);
    const t = String(raw || '').trim().toLowerCase();
    return CAR_TYPES.indexOf(t) >= 0 ? t : CAR_TYPE_DEFAULT;
  }

  function carTypeLabel(type) {
    if (typeof window.ppxCarTypeLabel === 'function') return window.ppxCarTypeLabel(type);
    const id = normalizeCarType(type);
    const key = CAR_TYPE_KEYS[id] || CAR_TYPE_KEYS[CAR_TYPE_DEFAULT];
    const s = T(key);
    return s === key ? (CAR_TYPE_FALLBACK[id] || id) : s;
  }

  const CAR_FUELS =
    Array.isArray(window.PPX_CAR_FUELS) && window.PPX_CAR_FUELS.length
      ? window.PPX_CAR_FUELS
      : ['petrol', 'diesel'];
  const CAR_FUEL_KEYS = { petrol: 'garage.fuelPetrol', diesel: 'garage.fuelDiesel' };
  const CAR_FUEL_FALLBACK = { petrol: 'Petrol', diesel: 'Diesel' };

  function normalizeCarFuels(raw) {
    if (typeof window.ppxCarNormalizeFuels === 'function') return window.ppxCarNormalizeFuels(raw);
    if (!Array.isArray(raw)) return [];
    const seen = {};
    raw.forEach(function (f) {
      const k = String(f || '').trim().toLowerCase();
      if (CAR_FUELS.indexOf(k) >= 0) seen[k] = 1;
    });
    return CAR_FUELS.filter(function (f) { return seen[f]; });
  }

  /** Stable string for a fuels list, order-independent — for dirty checks. */
  function fuelsKey(list) {
    return normalizeCarFuels(list).join(',');
  }

  const garageEl = document.getElementById('app-garage-list');
  const garageAddBtn = document.getElementById('app-garage-add');
  const vSheet = document.getElementById('app-vehicle-sheet');
  const vBody = document.getElementById('app-vsheet-body');
  const vDone = document.getElementById('app-vsheet-done');
  const vBackdrop = document.getElementById('app-vsheet-backdrop');

  function carsRead() {
    return typeof window.ppxCarsList === 'function' ? window.ppxCarsList() : [];
  }
  function carsWrite(list) {
    if (typeof window.ppxCarsSave === 'function') window.ppxCarsSave(list);
  }
  function carLabel(car, i) {
    return typeof window.ppxCarLabel === 'function' ? window.ppxCarLabel(car, i) : '';
  }

  function svg(paths, size) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('viewBox', '0 0 24 24');
    el.setAttribute('width', String(size || 17));
    el.setAttribute('height', String(size || 17));
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', 'currentColor');
    el.setAttribute('stroke-width', '1.7');
    el.setAttribute('stroke-linecap', 'round');
    el.setAttribute('stroke-linejoin', 'round');
    el.setAttribute('aria-hidden', 'true');
    paths.forEach(function (d) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      el.appendChild(p);
    });
    return el;
  }

  /* SF-Symbols-alike: fuelpump, gauge, chevron.right */
  const ICON_PUMP = ['M5 21V6a2 2 0 012-2h5a2 2 0 012 2v15', 'M4 21h11', 'M8 9h5', 'M16 8l2.5 2.2a2 2 0 01.7 1.5V17a1.8 1.8 0 003.6 0v-6'];
  const ICON_CHEV = ['M9 18l6-6-6-6'];

  function statEl(icon, text) {
    const wrap = document.createElement('span');
    wrap.className = 'app-vcard-stat';
    wrap.appendChild(svg(icon, 16));
    const t = document.createElement('span');
    t.textContent = text;
    wrap.appendChild(t);
    return wrap;
  }

  function vehicleCard(car, i) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'app-vcard';
    card.setAttribute('data-vehicle-id', car.id);

    const top = document.createElement('div');
    top.className = 'app-vcard-top';
    const title = document.createElement('div');
    title.className = 'app-vcard-title';
    const name = document.createElement('span');
    name.className = 'app-vcard-name';
    name.textContent = carLabel(car, i);
    title.appendChild(name);
    const subText =
      typeof window.ppxCarSubtitle === 'function'
        ? window.ppxCarSubtitle(car, { includeType: true })
        : [carTypeLabel(car.type), String(car.model || '').trim(), String(car.plate || '').trim()]
            .filter(Boolean)
            .join(' · ');
    if (subText) {
      const sub = document.createElement('span');
      sub.className = 'app-vcard-sub';
      sub.textContent = subText;
      title.appendChild(sub);
    }
    top.appendChild(title);
    const chev = svg(ICON_CHEV, 16);
    chev.classList.add('app-vcard-chev');
    top.appendChild(chev);
    card.appendChild(top);

    const stats = document.createElement('div');
    stats.className = 'app-vcard-stats';
    stats.appendChild(statEl(ICON_PUMP, TANK_RANGE.fmt(car.tank)));
    card.appendChild(stats);

    card.addEventListener('click', function () { openVehicleSheet(car.id); });
    return card;
  }

  function renderGarage() {
    if (!garageEl) return;
    const list = carsRead();

    garageEl.textContent = '';
    if (!list.length) {
      const empty = document.createElement('p');
      empty.className = 'app-garage-empty';
      empty.textContent = T('garage.empty');
      garageEl.appendChild(empty);
    } else {
      list.forEach(function (car, i) {
        garageEl.appendChild(vehicleCard(car, i));
      });
    }
    if (garageAddBtn) garageAddBtn.hidden = list.length >= 6;
    syncCarRowValue();
    sizeTo(activePage);
  }

  function syncCarRowValue() {
    if (!carValueEl) return;
    const list = carsRead();
    if (!list.length) {
      carValueEl.textContent = '';
      return;
    }
    if (list.length === 1) {
      carValueEl.textContent = carLabel(list[0], 0);
      return;
    }
    carValueEl.textContent = T('garage.nVehicles', { n: String(list.length) });
  }

  /* ---- Vehicle bottom sheet ---- */

  let vEditingId = null;   /* null = a brand-new vehicle */
  let vDraft = null;
  let vBaseline = null;

  function sheetSlider(labelKey, fallback, opts, value, key) {
    const field = document.createElement('div');
    field.className = 'app-vfield';

    const head = document.createElement('div');
    head.className = 'app-vfield-head';
    const lab = document.createElement('label');
    lab.className = 'app-vfield-label';
    lab.setAttribute('data-i18n', labelKey);
    lab.textContent = T(labelKey) === labelKey ? fallback : T(labelKey);
    const out = document.createElement('output');
    out.className = 'app-vfield-value';

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'app-vslider';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    const v = Number.isFinite(parseFloat(value)) ? parseFloat(value) : opts.def;
    input.value = String(Math.min(opts.max, Math.max(opts.min, v)));
    const id = 'v-' + key;
    input.id = id;
    lab.setAttribute('for', id);

    const paint = function () {
      const n = parseFloat(input.value);
      out.textContent = opts.fmt(n);
      input.style.setProperty('--fill', ((n - opts.min) / (opts.max - opts.min)) * 100 + '%');
      vDraft[key] = n;
    };
    paint();
    input.addEventListener('input', paint);

    head.appendChild(lab);
    head.appendChild(out);
    field.appendChild(head);
    field.appendChild(input);
    return field;
  }

  function sheetText(labelKey, fallback, id, maxLen, value, draftKey, placeholder) {
    const field = document.createElement('div');
    field.className = 'app-vfield';
    const lab = document.createElement('label');
    lab.className = 'app-vfield-label';
    lab.setAttribute('for', id);
    lab.setAttribute('data-i18n', labelKey);
    lab.textContent = T(labelKey) === labelKey ? fallback : T(labelKey);
    const input = document.createElement('input');
    input.id = id;
    input.type = 'text';
    input.className = 'app-vinput';
    input.maxLength = maxLen;
    input.autocomplete = 'off';
    if (placeholder) input.placeholder = placeholder;
    if (value) input.value = value;
    input.addEventListener('input', function () {
      vDraft[draftKey] = input.value.slice(0, maxLen);
    });
    field.appendChild(lab);
    field.appendChild(input);
    return field;
  }

  function sheetTypeSelect(value) {
    const field = document.createElement('div');
    field.className = 'app-vfield';
    const lab = document.createElement('label');
    lab.className = 'app-vfield-label';
    lab.setAttribute('for', 'v-type');
    lab.setAttribute('data-i18n', 'garage.type');
    lab.textContent = T('garage.type') === 'garage.type' ? 'Vehicle type' : T('garage.type');
    const sel = document.createElement('select');
    sel.id = 'v-type';
    sel.className = 'app-vinput app-vselect';
    sel.setAttribute('autocomplete', 'off');
    const current = normalizeCarType(value);
    CAR_TYPES.forEach(function (id) {
      const opt = document.createElement('option');
      opt.value = id;
      const key = CAR_TYPE_KEYS[id];
      opt.setAttribute('data-i18n', key);
      const fb = CAR_TYPE_FALLBACK[id] || id;
      const label = T(key);
      opt.textContent = label === key ? fb : label;
      if (id === current) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () {
      vDraft.type = normalizeCarType(sel.value);
      resetSaveBtn();
    });
    field.appendChild(lab);
    field.appendChild(sel);
    return field;
  }

  /* Fuel restriction as two mutually-exclusive toggle switches (reusing the
     settings switch component): "Show petrol only" / "Show diesel only". Both
     off = no restriction (car shows on every grade card). Stored as the fuels
     array the My Car filter reads: ['petrol'], ['diesel'], or []. */
  function buildFuelToggleRow(labelKey, fallback, checked) {
    const row = document.createElement('div');
    row.className = 'app-settings-toggle-row';
    const lab = document.createElement('span');
    lab.className = 'app-settings-toggle-label';
    lab.setAttribute('data-i18n', labelKey);
    lab.textContent = T(labelKey) === labelKey ? fallback : T(labelKey);
    const sw = document.createElement('label');
    sw.className = 'app-settings-switch';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    const ui = document.createElement('span');
    ui.className = 'app-settings-switch-ui';
    ui.setAttribute('aria-hidden', 'true');
    sw.appendChild(input);
    sw.appendChild(ui);
    row.appendChild(lab);
    row.appendChild(sw);
    return { row: row, input: input };
  }

  function sheetFuelSelect(value) {
    const current = normalizeCarFuels(value);
    const petrolOnly = current.length === 1 && current[0] === 'petrol';
    const dieselOnly = current.length === 1 && current[0] === 'diesel';

    const field = document.createElement('div');
    field.className = 'app-vfield app-vfuel-field';
    const lab = document.createElement('span');
    lab.className = 'app-vfield-label';
    lab.setAttribute('data-i18n', 'garage.fuelType');
    lab.textContent = T('garage.fuelType') === 'garage.fuelType' ? 'Fuel type' : T('garage.fuelType');
    field.appendChild(lab);

    const toggles = document.createElement('div');
    toggles.className = 'app-vfuel-toggles';
    const petrol = buildFuelToggleRow('garage.fuelPetrolOnly', 'Show petrol only', petrolOnly);
    const diesel = buildFuelToggleRow('garage.fuelDieselOnly', 'Show diesel only', dieselOnly);
    toggles.appendChild(petrol.row);
    toggles.appendChild(diesel.row);
    field.appendChild(toggles);

    function apply() {
      const picked = [];
      if (petrol.input.checked) picked.push('petrol');
      if (diesel.input.checked) picked.push('diesel');
      vDraft.fuels = normalizeCarFuels(picked);
      resetSaveBtn();
    }
    /* "Only" is exclusive: turning one on turns the other off. */
    petrol.input.addEventListener('change', function () {
      if (petrol.input.checked) diesel.input.checked = false;
      apply();
    });
    diesel.input.addEventListener('change', function () {
      if (diesel.input.checked) petrol.input.checked = false;
      apply();
    });

    const hint = document.createElement('div');
    hint.className = 'app-vfield-hint';
    hint.setAttribute('data-i18n', 'garage.fuelHint');
    hint.textContent =
      T('garage.fuelHint') === 'garage.fuelHint'
        ? 'Restricts this vehicle to one fuel’s price cards. Both off shows it on all.'
        : T('garage.fuelHint');
    field.appendChild(hint);
    return field;
  }

  function buildVehicleSheet(car, index, isNew) {
    vBody.textContent = '';

    vBody.appendChild(
      sheetText(
        'garage.name',
        'Name',
        'v-name',
        NAME_MAX,
        car.name,
        'name',
        T('settings.carN', { n: String(index + 1) })
      )
    );
    vBody.appendChild(sheetTypeSelect(car.type));
    vBody.appendChild(sheetFuelSelect(car.fuels));
    vBody.appendChild(
      sheetText('garage.model', 'Car model', 'v-model', MODEL_MAX, car.model, 'model', '')
    );
    vBody.appendChild(
      sheetText('garage.plate', 'Plate number', 'v-plate', PLATE_MAX, car.plate, 'plate', '')
    );

    vBody.appendChild(sheetSlider('garage.tank', 'Tank capacity', TANK_RANGE, car.tank, 'tank'));

    /* Nothing to delete until the vehicle has been saved once. The fill log lives
       in its own top-level "Fuel log" sheet (opened from the menu), not here. */
    if (isNew) return;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'app-vdelete';
    del.textContent = T('garage.delete');
    del.addEventListener('click', function () { deleteVehicle(); });
    vBody.appendChild(del);
  }

  /* ---- Fill-up log (B4) -------------------------------------------------- */

  function fillsStats(carId) {
    return typeof window.ppxFillStats === 'function' ? window.ppxFillStats(carId) : { fills: [], monthSpend: null, avgL100: null, count: 0 };
  }
  function fmtNum(v, dec) {
    if (!Number.isFinite(v)) return '—';
    return v.toFixed(dec == null ? 0 : dec);
  }
  function fmtDateShort(iso) {
    try {
      return new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    } catch (_) { return iso; }
  }

  /** The whole log block for one vehicle. Fills save immediately (not via the
      sheet's Save, which is for the vehicle's own fields). */
  function buildFuelLog(carId) {
    /* Lives in the settings-page height-animated container — re-measure whenever
       content grows or shrinks. */
    function resize() { try { sizeTo(activePage); } catch (_) {} }
    const wrap = document.createElement('div');
    wrap.className = 'app-vlog';

    const head = document.createElement('div');
    head.className = 'app-vlog-head';
    const title = document.createElement('span');
    title.className = 'app-vlog-title';
    title.textContent = T('garage.fuelLog') === 'garage.fuelLog' ? 'Fuel log' : T('garage.fuelLog');
    const summary = document.createElement('span');
    summary.className = 'app-vlog-summary';
    head.appendChild(title);
    head.appendChild(summary);
    wrap.appendChild(head);

    const list = document.createElement('div');
    list.className = 'app-vlog-list';
    wrap.appendChild(list);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'app-vlog-add';
    addBtn.textContent = T('garage.logFill') === 'garage.logFill' ? '+ Log a fill-up' : T('garage.logFill');
    wrap.appendChild(addBtn);

    const form = document.createElement('div');
    form.className = 'app-vlog-form';
    form.hidden = true;
    wrap.appendChild(form);

    function field(labelTxt, id, type, extra) {
      const f = document.createElement('label');
      f.className = 'app-vlog-field';
      const l = document.createElement('span');
      l.className = 'app-vlog-flabel';
      l.textContent = labelTxt;
      const i = document.createElement('input');
      i.id = id;
      i.className = 'app-vlog-input';
      i.type = type === 'date' ? 'date' : 'text';
      if (type !== 'date') { i.inputMode = 'decimal'; i.autocomplete = 'off'; }
      if (extra) i.placeholder = extra;
      f.appendChild(l);
      f.appendChild(i);
      return f;
    }

    const fDate = field(T('garage.fillDate') === 'garage.fillDate' ? 'Date' : T('garage.fillDate'), 'vlog-date', 'date');
    const fOdo = field(T('garage.fillOdometer') === 'garage.fillOdometer' ? 'Odometer' : T('garage.fillOdometer'), 'vlog-odo', 'text');
    const fLitres = field(T('garage.fillLitres') === 'garage.fillLitres' ? 'Litres' : T('garage.fillLitres'), 'vlog-litres', 'text');
    const fPrice = field(T('garage.fillPrice') === 'garage.fillPrice' ? 'Price / litre' : T('garage.fillPrice'), 'vlog-price', 'text');
    const fStation = field(T('garage.fillStation') === 'garage.fillStation' ? 'Station (optional)' : T('garage.fillStation'), 'vlog-station', 'text');
    fStation.querySelector('input').inputMode = 'text';
    const grid = document.createElement('div');
    grid.className = 'app-vlog-form-grid';
    [fDate, fOdo, fLitres, fPrice].forEach(function (el) { grid.appendChild(el); });
    form.appendChild(grid);
    form.appendChild(fStation);

    const formActions = document.createElement('div');
    formActions.className = 'app-vlog-form-actions';
    const saveFill = document.createElement('button');
    saveFill.type = 'button';
    saveFill.className = 'app-vlog-save';
    saveFill.textContent = T('garage.fillSave') === 'garage.fillSave' ? 'Save fill' : T('garage.fillSave');
    const cancelFill = document.createElement('button');
    cancelFill.type = 'button';
    cancelFill.className = 'app-vlog-cancel';
    cancelFill.textContent = T('settings.cancel') === 'settings.cancel' ? 'Cancel' : T('settings.cancel');
    formActions.appendChild(saveFill);
    formActions.appendChild(cancelFill);
    form.appendChild(formActions);

    function render() {
      const stats = fillsStats(carId);
      // Summary.
      const parts = [];
      if (stats.monthSpend != null) parts.push(T('garage.thisMonth') === 'garage.thisMonth' ? 'This month ' + fmtNum(stats.monthSpend, 0) : fmtNum(stats.monthSpend, 0));
      summary.textContent = parts.join(' · ');
      summary.hidden = !parts.length;

      // List.
      list.textContent = '';
      if (!stats.fills.length) {
        const empty = document.createElement('p');
        empty.className = 'app-vlog-empty';
        empty.textContent = T('garage.fillEmpty') === 'garage.fillEmpty'
          ? 'No fills yet. Log one to track spend.'
          : T('garage.fillEmpty');
        list.appendChild(empty);
      } else {
        stats.fills.slice(0, 8).forEach(function (f) {
          const row = document.createElement('div');
          row.className = 'app-vlog-row';
          const left = document.createElement('div');
          left.className = 'app-vlog-row-main';
          const d = document.createElement('span');
          d.className = 'app-vlog-row-date';
          d.textContent = fmtDateShort(f.date);
          const meta = document.createElement('span');
          meta.className = 'app-vlog-row-meta';
          const bits = [fmtNum(f.litres, 1) + ' L'];
          if (f.total != null) bits.push(fmtNum(f.total, 2));
          meta.textContent = bits.join(' · ');
          left.appendChild(d);
          left.appendChild(meta);
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'app-vlog-row-del';
          rm.setAttribute('aria-label', 'Delete fill');
          rm.textContent = '×';
          rm.addEventListener('click', function () {
            if (typeof window.ppxFillDelete === 'function') window.ppxFillDelete(carId, f.id);
            render();
            resize();
          });
          row.appendChild(left);
          row.appendChild(rm);
          list.appendChild(row);
        });
      }
    }

    function openForm() {
      form.hidden = false;
      addBtn.hidden = true;
      var di = fDate.querySelector('input');
      if (!di.value) di.value = new Date().toISOString().slice(0, 10);
      // Pre-fill odometer hint from the last fill so distance is easy.
      var last = fillsStats(carId).fills[0];
      if (last && Number.isFinite(last.odometer)) fOdo.querySelector('input').placeholder = '> ' + fmtNum(last.odometer, 0);
      fLitres.querySelector('input').focus();
      resize();
    }
    function closeForm() {
      form.hidden = true;
      addBtn.hidden = false;
      [fOdo, fLitres, fPrice, fStation].forEach(function (el) { el.querySelector('input').value = ''; });
      resize();
    }

    addBtn.addEventListener('click', openForm);
    cancelFill.addEventListener('click', closeForm);
    saveFill.addEventListener('click', function () {
      var litres = parseFloat(fLitres.querySelector('input').value.replace(/,/g, ''));
      if (!Number.isFinite(litres) || litres <= 0) {
        fLitres.querySelector('input').focus();
        return;
      }
      var fill = {
        date: fDate.querySelector('input').value,
        odometer: fOdo.querySelector('input').value,
        litres: litres,
        price: fPrice.querySelector('input').value,
        station: fStation.querySelector('input').value,
      };
      if (typeof window.ppxFillAdd === 'function') window.ppxFillAdd(carId, fill);
      closeForm();
      render();
      resize();
    });

    render();
    return wrap;
  }

  /* Standalone Fuel log page (opened from the menu): pick a vehicle, see and add
     its fills. One vehicle needs no picker; none prompts you to the garage. */
  let fuelLogCarId = null;
  function renderFuelLogPage() {
    const body = document.getElementById('app-fuellog-body');
    if (!body) return;
    body.textContent = '';
    const cars = carsRead();

    if (!cars.length) {
      const empty = document.createElement('p');
      empty.className = 'app-vlog-empty';
      empty.style.marginBottom = '14px';
      empty.textContent = T('garage.fuelLogNoCars') === 'garage.fuelLogNoCars'
        ? 'Add a vehicle first, then log its fill-ups here.'
        : T('garage.fuelLogNoCars');
      body.appendChild(empty);
      const toGarage = document.createElement('button');
      toGarage.type = 'button';
      toGarage.className = 'app-garage-add';
      toGarage.textContent = T('garage.addVehicle') === 'garage.addVehicle' ? 'Add Vehicle' : T('garage.addVehicle');
      toGarage.addEventListener('click', function () { open('car', { standalone: true }); });
      body.appendChild(toGarage);
      return;
    }

    if (!fuelLogCarId || !cars.some(function (c) { return c.id === fuelLogCarId; })) {
      fuelLogCarId = cars[0].id;
    }

    if (cars.length > 1) {
      const picker = document.createElement('div');
      picker.className = 'app-fuellog-veh';
      picker.setAttribute('role', 'group');
      cars.forEach(function (c, i) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'app-fuellog-veh-chip' + (c.id === fuelLogCarId ? ' is-selected' : '');
        chip.setAttribute('aria-pressed', c.id === fuelLogCarId ? 'true' : 'false');
        chip.textContent = carLabel(c, i);
        chip.addEventListener('click', function () {
          if (fuelLogCarId === c.id) return;
          fuelLogCarId = c.id;
          renderFuelLogPage();
          sizeTo(activePage);
        });
        picker.appendChild(chip);
      });
      body.appendChild(picker);
    }

    body.appendChild(buildFuelLog(fuelLogCarId));
  }

  function openVehicleSheet(id) {
    if (!vSheet || !vBody) return;
    const list = carsRead();
    const idx = id ? list.findIndex(function (c) { return c.id === id; }) : -1;
    const car =
      idx >= 0
        ? list[idx]
        : {
            id: window.ppxCarNewId ? window.ppxCarNewId() : String(Date.now()),
            name: '',
            model: '',
            plate: '',
            type: CAR_TYPE_DEFAULT,
            fuels: [],
            tank: TANK_RANGE.def,
          };
    vEditingId = idx >= 0 ? car.id : null;
    vDraft = {
      id: car.id,
      name: car.name || '',
      model: car.model || '',
      plate: car.plate || '',
      type: normalizeCarType(car.type),
      fuels: normalizeCarFuels(car.fuels),
      tank: car.tank,
    };

    const isNew = idx < 0;
    buildVehicleSheet(car, isNew ? list.length : idx, isNew);
    /* Title tracks the mode: a brand-new vehicle is being added, not edited. */
    const vTitle = document.getElementById('app-vsheet-title');
    if (vTitle) {
      const titleKey = isNew ? 'garage.addVehicle' : 'garage.editVehicle';
      const titleText = T(titleKey);
      vTitle.setAttribute('data-i18n', titleKey);
      vTitle.textContent = titleText === titleKey ? (isNew ? 'Add Vehicle' : 'Edit Vehicle') : titleText;
    }
    vBaseline = {
      id: vDraft.id,
      name: String(vDraft.name || ''),
      model: String(vDraft.model || ''),
      plate: String(vDraft.plate || ''),
      type: normalizeCarType(vDraft.type),
      fuels: normalizeCarFuels(vDraft.fuels),
      tank: vDraft.tank,
    };
    if (window.ppxI18n && typeof window.ppxI18n.applyDom === 'function') {
      window.ppxI18n.applyDom(vSheet);
    }
    resetSaveBtn();
    vSheet.classList.remove('is-closing');
    vSheet.hidden = false;
    vSheet.setAttribute('aria-hidden', 'false');
    document.body.classList.add('ppx-sheet-open');
  }

  function draftDirty() {
    if (!vDraft || !vBaseline) return false;
    return (
      String(vDraft.name || '') !== String(vBaseline.name || '') ||
      String(vDraft.model || '') !== String(vBaseline.model || '') ||
      String(vDraft.plate || '') !== String(vBaseline.plate || '') ||
      normalizeCarType(vDraft.type) !== normalizeCarType(vBaseline.type) ||
      fuelsKey(vDraft.fuels) !== fuelsKey(vBaseline.fuels) ||
      Number(vDraft.tank) !== Number(vBaseline.tank) ||
      vEditingId == null
    );
  }

  function resetSaveBtn() {
    if (!vDone) return;
    vDone.disabled = !draftDirty() || !(vDraft && Number.isFinite(vDraft.tank) && vDraft.tank > 0);
    vDone.classList.remove('is-saved');
    vDone.textContent = T('settings.save');
    vDone.setAttribute('data-i18n', 'settings.save');
  }

  function markSavedBtn() {
    if (!vDone) return;
    vDone.disabled = true;
    vDone.classList.add('is-saved');
    vDone.textContent = T('settings.saved');
    vDone.removeAttribute('data-i18n');
  }

  function commitDraft() {
    if (!vDraft || !Number.isFinite(vDraft.tank) || vDraft.tank <= 0) return false;
    const list = carsRead();
    const i = list.findIndex(function (c) { return c.id === vDraft.id; });
    const car = {
      id: vDraft.id,
      name: String(vDraft.name || '').trim(),
      model: String(vDraft.model || '').trim(),
      plate: String(vDraft.plate || '').trim(),
      type: normalizeCarType(vDraft.type),
      fuels: normalizeCarFuels(vDraft.fuels),
      tank: vDraft.tank,
    };
    if (i >= 0) list[i] = car;
    else list.push(car);
    carsWrite(list);
    vEditingId = car.id;
    vBaseline = {
      id: car.id,
      name: String(vDraft.name || ''),
      model: String(vDraft.model || ''),
      plate: String(vDraft.plate || ''),
      type: car.type,
      fuels: normalizeCarFuels(car.fuels),
      tank: car.tank,
    };
    fireRepaint();
    return true;
  }

  /** Save commits the draft. Backdrop / Esc dismiss without saving. */
  function closeVehicleSheet(save) {
    if (!vSheet || vSheet.hidden) return;
    if (save) {
      if (!commitDraft()) return;
    }
    vSheet.classList.add('is-closing');
    const finalize = function () {
      vSheet.classList.remove('is-closing');
      vSheet.hidden = true;
      vSheet.setAttribute('aria-hidden', 'true');
      vEditingId = null;
      vDraft = null;
      vBaseline = null;
      renderGarage();
    };
    const panel = vSheet.querySelector('.app-home-bottom-sheet-panel');
    if (!panel || typeof panel.addEventListener !== 'function') return finalize();
    let done = false;
    const onEnd = function () {
      if (done) return;
      done = true;
      panel.removeEventListener('transitionend', onEnd);
      finalize();
    };
    panel.addEventListener('transitionend', onEnd);
    setTimeout(onEnd, 320);
  }

  function deleteVehicle() {
    const id = vDraft ? vDraft.id : null;
    if (id) {
      carsWrite(carsRead().filter(function (c) { return c.id !== id; }));
      fireRepaint();
    }
    vDraft = null;
    vBaseline = null;
    closeVehicleSheet(false);
  }

  /* Enable Save as the user edits (name + range inputs bubble `input`). */
  if (vBody) {
    vBody.addEventListener('input', function () {
      if (vDraft) resetSaveBtn();
    });
  }

  if (vDone) {
    vDone.addEventListener('click', function () {
      if (!commitDraft()) return;
      markSavedBtn();
      /* Brief Saved ✓ then close — matches the old per-car Save confirmation. */
      setTimeout(function () { closeVehicleSheet(false); }, 450);
    });
  }
  if (vBackdrop) vBackdrop.addEventListener('click', function () { closeVehicleSheet(false); });
  const vBack = document.getElementById('app-vsheet-back');
  if (vBack) vBack.addEventListener('click', function () { closeVehicleSheet(false); });
  if (garageAddBtn) garageAddBtn.addEventListener('click', function () { openVehicleSheet(null); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && vSheet && !vSheet.hidden) closeVehicleSheet(false);
  });

  if (decimalsChk) {
    decimalsChk.addEventListener('change', function () {
      try {
        if (typeof window.ppxSetCommaDecimals === 'function') {
          window.ppxSetCommaDecimals(decimalsChk.checked);
        }
      } catch (_) {}
      fireRepaint();
    });
  }

  if (marketCcyChk) {
    marketCcyChk.addEventListener('change', function () {
      try {
        if (typeof window.ppxSetCurrencyPref === 'function') {
          if (marketCcyChk.checked) {
            window.ppxSetCurrencyPref('local');
          } else {
            window.ppxSetCurrencyPref(currentFixedCcy());
          }
        }
      } catch (_) {}
      syncToggle();
      fireRepaint();
    });
  }

  /* Keep Device mode in sync when OS theme flips while the sheet is open. */
  try {
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onScheme = function () {
        try {
          if (currentTheme() === 'system' && typeof window.ppxApplyTheme === 'function') {
            window.ppxApplyTheme('system');
          }
        } catch (_) {}
      };
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onScheme);
      else if (typeof mq.addListener === 'function') mq.addListener(onScheme);
    }
  } catch (_) {}

  try {
    if (typeof window.ppxApplyTheme === 'function') window.ppxApplyTheme();
  } catch (_) {}

  syncToggle();

  /** Open the settings-sheet view that matches a route descriptor. */
  function openViewInternal(view) {
    if (!view) return;
    /* Account brings up Supabase on demand — a signed-out visitor checking
       petrol prices never downloads the auth bundle. */
    if (view.page === 'account') {
      try {
        if (typeof window.__ppxAccountInit === 'function') window.__ppxAccountInit();
      } catch (_) {}
    }
    if (view.standalone) open(view.page, { standalone: true });
    else open();
  }
  /** Bring the UI in line with the current URL — used on load and Back/Forward. */
  function applyRoute() {
    const v = routeForPath(window.location.pathname);
    if (v) openViewInternal(v);
    else if (!sheet.hidden) close();
    syncNavCurrent();
  }
  /** Tell the nav menu which row is the page we are on now. */
  function syncNavCurrent() {
    try {
      if (typeof window.__appSyncNavCurrent === 'function') {
        window.__appSyncNavCurrent(window.location.pathname);
      }
    } catch (_) {}
  }
  /** Go to a view's URL (adds a history entry) and open it. */
  function navigateToView(routePath) {
    try {
      const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
      if (cur !== routePath) window.history.pushState({ appView: routePath }, '', routePath);
    } catch (_) {}
    applyRoute();
  }
  window.__appNavigateView = navigateToView;
  window.addEventListener('popstate', function () {
    try { applyRoute(); } catch (_) {}
  });

  /* Initial route: a direct hit / refresh on /garage, /fuel-log or /settings
     opens that view; the legacy ?settings=1 deep link maps to /settings. */
  try {
    if (routeForPath(window.location.pathname)) {
      applyRoute();
    } else {
      const params = new URLSearchParams(window.location.search);
      if (params.get('settings') === '1') {
        params.delete('settings');
        const q = params.toString();
        window.history.replaceState({}, '', '/settings' + (q ? '?' + q : '') + window.location.hash);
        applyRoute();
      }
    }
  } catch (_) {}

  window.__appOpenSettingsSheet = function () { navigateToView('/settings'); };
  window.__appCloseSettingsSheet = close;
  /* My Garage and Fuel log are their own top-level surfaces (own URL + entry in
     the menu), not display preferences buried inside Settings. */
  window.__appOpenGarage = function () { navigateToView('/garage'); };
  window.__appOpenFuelLog = function () { navigateToView('/fuel-log'); };
  window.__appOpenAccount = function () { navigateToView('/me'); };

  return { open: open, close: close, navigateToView: navigateToView };
}
