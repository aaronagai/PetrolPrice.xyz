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
  const tankInput = document.getElementById('app-settings-tank');
  const consumptionInput = document.getElementById('app-settings-consumption');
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

      /* My car: reflect the saved profile; the row shows the tank size. */
      try {
        const tank = localStorage.getItem('ppx:tank');
        const cons = localStorage.getItem('ppx:consumption');
        if (tankInput) tankInput.value = tank || '';
        if (consumptionInput) consumptionInput.value = cons || '';
        if (carValueEl) carValueEl.textContent = tank ? tank + ' L' : '';
      } catch (_) {}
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

  function saveCarField(input, key, min, max) {
    if (!input) return;
    input.addEventListener('change', function () {
      try {
        const v = parseFloat(input.value);
        if (Number.isFinite(v) && v >= min && v <= max) {
          localStorage.setItem(key, String(v));
        } else {
          localStorage.removeItem(key);
          input.value = '';
        }
        const tank = localStorage.getItem('ppx:tank');
        if (carValueEl) carValueEl.textContent = tank ? tank + ' L' : '';
      } catch (_) {}
      fireRepaint();
    });
  }
  saveCarField(tankInput, 'ppx:tank', 1, 400);
  saveCarField(consumptionInput, 'ppx:consumption', 1, 60);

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
