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
  const langSel = document.getElementById('app-settings-lang');
  const ccySel = document.getElementById('app-settings-currency');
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

  function syncToggle() {
    try {
      if (langSel && window.ppxI18n) langSel.value = window.ppxI18n.getLocale();
      if (ccySel && typeof window.ppxCurrencyPref === 'function') {
        /* Hide any currency we have no FX rate for — offering it would silently
           fall back to local and look broken. Rates arrive from the Currency
           sheet at runtime, so re-check every time the sheet opens. */
        if (typeof window.ppxCurrenciesWithRates === 'function') {
          const usable = window.ppxCurrenciesWithRates();
          Array.prototype.forEach.call(ccySel.options, function (opt) {
            opt.hidden = usable.indexOf(opt.value) === -1;
          });
        }
        ccySel.value = window.ppxCurrencyPref();
      }
    } catch (_) {}
  }

  function open() {
    try {
      if (typeof window.closeAllHomeBottomSheets === 'function') {
        window.closeAllHomeBottomSheets('app-settings-sheet');
      }
    } catch (_) {}
    syncToggle();
    sheet.classList.remove('is-closing');
    sheet.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    syncBodyScroll();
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

  if (ccySel) {
    ccySel.addEventListener('change', function () {
      try {
        if (typeof window.ppxSetCurrencyPref === 'function') {
          window.ppxSetCurrencyPref(ccySel.value);
        }
      } catch (_) {}
      fireRepaint();
    });
  }

  if (langSel) {
    langSel.addEventListener('change', function () {
      try {
        if (window.ppxI18n) {
          /* Restamp the DOM, then repaint the price surfaces (country names and
             number formats are locale-dependent too). */
          window.ppxI18n.setLocale(langSel.value).then(fireRepaint);
          return;
        }
      } catch (_) {}
      fireRepaint();
    });
  }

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
