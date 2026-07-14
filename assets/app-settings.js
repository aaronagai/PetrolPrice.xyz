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
  const carsListEl = document.getElementById('app-settings-cars-list');
  const addCarBtn = document.getElementById('app-settings-add-car');
  const carValueEl = document.getElementById('app-settings-car-value');
  const marketCcyChk = document.getElementById('app-settings-market-currency');
  const ccyOptionsEl = document.getElementById('app-settings-currency-options');
  const langValueEl = document.getElementById('app-settings-lang-value');
  const ccyValueEl = document.getElementById('app-settings-currency-value');
  const themeValueEl = document.getElementById('app-settings-theme-value');
  const trigger = document.getElementById('app-open-settings');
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

      /* My cars: paint the garage; the root row names the active car. */
      renderCars();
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

  function open() {
    try {
      if (typeof window.closeAllHomeBottomSheets === 'function') {
        window.closeAllHomeBottomSheets('app-settings-sheet');
      }
    } catch (_) {}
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
    if (pages) {
      const t = pages.style.transition;
      pages.style.transition = 'none';
      sizeTo('root');
      void pages.offsetWidth;
      pages.style.transition = t;
    }
  }

  function close() {
    if (sheet.hidden || sheet.classList.contains('is-closing')) return;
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
    if (typeof window.homeAnimateBottomSheetClose === 'function') {
      window.homeAnimateBottomSheetClose(sheet, panel, finalize);
    } else {
      finalize();
    }
  }

  if (trigger) {
    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      if (sheet.hidden) open();
      else close();
    });
  }
  if (backdrop) backdrop.addEventListener('click', close);
  if (handle) handle.addEventListener('click', close);
  if (closeBtn) closeBtn.addEventListener('click', close);

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !sheet.hidden) close();
  });

  function fireRepaint() {
    if (!onUsdToggle) return;
    try { onUsdToggle(); } catch (_) {}
  }

  /* ---- My cars (garage) --------------------------------------------------
     The store lives in app-home-core.js (ppxCarsList / ppxCarsSave / …) so the
     card and settings share one source of truth. Rows are built with DOM APIs:
     car names are user input. */

  const T = function (k, v) {
    return typeof window.ppxT === 'function' ? window.ppxT(k, v) : k;
  };

  /* Slider ranges. Tank spans a scooter (10 L) to a large 4x4 (150 L); fuel use
     spans a hybrid (3 L/100km) to a thirsty truck (25). Defaults are the
     starting position for a brand-new car. */
  const TANK_RANGE = {
    min: 10, max: 150, step: 1, def: 45,
    fmt: function (v) { return Math.round(v) + ' L'; },
  };
  const USE_RANGE = {
    min: 3, max: 25, step: 0.1, def: 7,
    fmt: function (v) { return v.toFixed(1) + ' L/100 km'; },
  };

  function carsRead() {
    return typeof window.ppxCarsList === 'function' ? window.ppxCarsList() : [];
  }

  function carsWrite(list) {
    if (typeof window.ppxCarsSave === 'function') window.ppxCarsSave(list);
  }

  /** One editor block → a car, or null when the tank is missing/invalid. */
  function readBlock(block) {
    if (!block) return null;
    const tank = parseFloat(block.querySelector('[data-car-tank]').value);
    if (!Number.isFinite(tank) || tank <= 0) return null;
    const cons = parseFloat(block.querySelector('[data-car-consumption]').value);
    return {
      id: block.getAttribute('data-car-id'),
      name: block.querySelector('[data-car-name]').value.trim(),
      tank: tank,
      consumption: Number.isFinite(cons) && cons > 0 ? cons : null,
    };
  }

  /**
   * Save ONE car. Deliberately not a save-everything: it merges just this
   * block into the stored list, so pressing Save on one car never commits a
   * half-typed edit sitting in another block.
   */
  function saveCar(block) {
    const car = readBlock(block);
    if (!car) return;
    const list = carsRead();
    const i = list.findIndex(function (c) { return c.id === car.id; });
    if (i >= 0) list[i] = car;
    else list.push(car);
    carsWrite(list);
    markSaved(block);
    syncCarRowValue();
    fireRepaint();
  }

  /** Remove a car from the store immediately (removal is already explicit). */
  function removeCar(block) {
    const id = block.getAttribute('data-car-id');
    carsWrite(carsRead().filter(function (c) { return c.id !== id; }));
    syncCarRowValue();
    fireRepaint();
  }

  /* Save button state: enabled only when the block has unsaved edits AND a
     valid tank — the one field the maths cannot do without. */
  function refreshSaveBtn(block) {
    const btn = block.querySelector('[data-car-save]');
    if (!btn) return;
    const dirty = block.dataset.dirty === '1';
    btn.disabled = !dirty || !readBlock(block);
    if (dirty) {
      btn.classList.remove('is-saved');
      btn.textContent = T('settings.save');
    }
  }

  function markDirty(block) {
    block.dataset.dirty = '1';
    refreshSaveBtn(block);
  }

  function markSaved(block) {
    block.dataset.dirty = '0';
    const btn = block.querySelector('[data-car-save]');
    if (!btn) return;
    btn.disabled = true;
    btn.classList.add('is-saved');
    btn.textContent = T('settings.saved');
  }

  function syncCarRowValue() {
    if (!carValueEl) return;
    const active =
      typeof window.ppxActiveCar === 'function' ? window.ppxActiveCar() : null;
    if (!active) {
      carValueEl.textContent = '';
      return;
    }
    const list = carsRead();
    const idx = list.findIndex(function (c) { return c.id === active.id; });
    carValueEl.textContent =
      typeof window.ppxCarLabel === 'function' ? window.ppxCarLabel(active, idx) : '';
  }

  /**
   * A labelled slider with a live readout. Sliders always carry a value, so
   * every car has a tank and a consumption — there is no "blank" state to
   * design around (see CAR_DEFAULTS).
   */
  function slider(labelKey, fallback, opts, value, marker) {
    const wrap = document.createElement('div');
    wrap.className = 'app-settings-car-field';

    const head = document.createElement('div');
    head.className = 'app-settings-car-field-head';
    const lab = document.createElement('label');
    lab.className = 'app-settings-car-field-label';
    lab.setAttribute('data-i18n', labelKey);
    lab.textContent = T(labelKey) === labelKey ? fallback : T(labelKey);
    const out = document.createElement('span');
    out.className = 'app-settings-car-field-value';

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'app-settings-car-slider';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    input.setAttribute(marker, '');
    const v = Number.isFinite(parseFloat(value)) ? parseFloat(value) : opts.def;
    input.value = String(Math.min(opts.max, Math.max(opts.min, v)));

    const id = 'sl-' + marker.replace(/[^a-z]/g, '') + '-' + Math.random().toString(36).slice(2, 7);
    input.id = id;
    lab.setAttribute('for', id);

    const paint = function () {
      out.textContent = opts.fmt(parseFloat(input.value));
      /* Fill the track up to the thumb (no ::-moz-range-progress on WebKit). */
      const pct = ((parseFloat(input.value) - opts.min) / (opts.max - opts.min)) * 100;
      input.style.setProperty('--fill', pct + '%');
    };
    paint();
    input.addEventListener('input', function () {
      paint();
      markDirty(wrap.closest('.app-settings-car'));
    });

    head.appendChild(lab);
    head.appendChild(out);
    wrap.appendChild(head);
    wrap.appendChild(input);
    return wrap;
  }

  function carBlock(car, index) {
    const block = document.createElement('div');
    block.className = 'app-settings-car';
    block.setAttribute('data-car-id', car.id);

    const head = document.createElement('div');
    head.className = 'app-settings-car-head';

    const name = document.createElement('input');
    name.className = 'app-settings-field-input app-settings-car-name';
    name.type = 'text';
    name.maxLength = 24;
    name.placeholder = T('settings.carN', { n: String(index + 1) });
    name.setAttribute('data-car-name', '');
    if (car.name) name.value = car.name;
    name.addEventListener('input', function () { markDirty(block); });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'app-settings-car-remove';
    remove.setAttribute('aria-label', T('aria.removeCar'));
    remove.textContent = '✕';
    remove.addEventListener('click', function () {
      removeCar(block);
      renderCars();
    });

    head.appendChild(name);
    head.appendChild(remove);
    block.appendChild(head);

    const fields = document.createElement('div');
    fields.className = 'app-settings-car-fields';
    fields.appendChild(
      slider('settings.tankShort', 'Tank size', TANK_RANGE, car.tank, 'data-car-tank'),
    );
    fields.appendChild(
      slider('settings.useShort', 'Fuel use', USE_RANGE, car.consumption, 'data-car-consumption'),
    );
    block.appendChild(fields);

    const footer = document.createElement('div');
    footer.className = 'app-settings-car-foot';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'app-settings-car-save';
    save.setAttribute('data-car-save', '');
    save.textContent = T('settings.save');
    save.disabled = true;
    save.addEventListener('click', function () { saveCar(block); });
    footer.appendChild(save);
    block.appendChild(footer);

    block.dataset.dirty = '0';
    return block;
  }

  function renderCars() {
    if (!carsListEl) return;
    const list = carsRead();
    carsListEl.textContent = '';
    list.forEach(function (car, i) { carsListEl.appendChild(carBlock(car, i)); });
    /* Empty garage: show one blank block so the page is never a dead end. */
    if (!list.length) {
      carsListEl.appendChild(
        carBlock({ id: window.ppxCarNewId ? window.ppxCarNewId() : 'c0', name: '', tank: TANK_RANGE.def, consumption: USE_RANGE.def }, 0),
      );
    }
    syncCarRowValue();
    if (addCarBtn) addCarBtn.hidden = list.length >= 6;
    sizeTo(activePage);
  }

  if (addCarBtn) {
    addCarBtn.addEventListener('click', function () {
      const shown = carsListEl.querySelectorAll('[data-car-id]').length;
      if (shown >= 6) return;
      carsListEl.appendChild(
        carBlock({ id: window.ppxCarNewId ? window.ppxCarNewId() : String(Date.now()), name: '', tank: TANK_RANGE.def, consumption: USE_RANGE.def }, shown),
      );
      const fresh = carsListEl.querySelector('.app-settings-car:last-child');
      if (fresh) markDirty(fresh); /* defaults are already valid — let them Save */
      sizeTo(activePage);
      const nameEl = fresh && fresh.querySelector('[data-car-name]');
      if (nameEl) nameEl.focus({ preventScroll: true });
    });
  }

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

  /** Deep-link: `?settings=1` opens the sheet and strips the param. */
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('settings') === '1') {
      open();
      params.delete('settings');
      const q = params.toString();
      window.history.replaceState(
        {},
        '',
        window.location.pathname + (q ? '?' + q : '') + window.location.hash,
      );
    }
  } catch (_) {}

  window.__appOpenSettingsSheet = open;
  window.__appCloseSettingsSheet = close;

  return { open: open, close: close };
}
