/**
 * PetrolPrice i18n runtime (app + landing).
 *
 * Dictionaries are UI strings only. Two things are deliberately NOT translated
 * by hand:
 *   - country names  → Intl.DisplayNames(locale, {type:'region'})
 *   - prices/dates   → Intl.NumberFormat / toLocaleDateString with the active locale
 *
 * Digits are pinned to Latin (`-u-nu-latn`) in every locale: a price app should
 * read "3.37", not "٣٫٣٧".
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'ppx:lang';
  var DEFAULT = 'en';
  var SUPPORTED = ['en', 'es', 'fr', 'ru', 'zh', 'ar'];

  /**
   * Product decision: Arabic ships TRANSLATED but NOT MIRRORED — the layout
   * stays left-to-right. Arabic glyphs still shape and run right-to-left within
   * each line (that is intrinsic to the script), but blocks, columns and
   * controls keep their LTR positions.
   *
   * To turn true RTL back on, set `{ ar: true }` here — nothing else is needed:
   * the [dir='rtl'] overrides in app.css and the logical properties are already
   * in place and simply lie dormant.
   */
  var RTL = {};

  /* DM Sans (wordmark) / ui-rounded app UI / Inter (marketing) are Latin-only. Pull a
     script-specific face on demand — never ship all of them to everyone. */
  var SCRIPT_FONTS = {
    ar: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;500;600;700&display=swap',
    zh: 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&display=swap',
  };

  function ensureScriptFont(loc) {
    var href = SCRIPT_FONTS[loc];
    if (!href) return;
    var id = 'ppx-font-' + loc;
    if (document.getElementById(id)) return;
    try {
      var link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = href;
      document.head.appendChild(link);
    } catch (_) {}
  }

  var _locale = null;
  var _dicts = Object.create(null); /* locale -> {key: string} */
  var _regionNames = Object.create(null);

  function normalize(raw) {
    var s = String(raw || '').toLowerCase();
    if (!s) return null;
    var base = s.split('-')[0];
    if (SUPPORTED.indexOf(s) !== -1) return s;
    if (SUPPORTED.indexOf(base) !== -1) return base;
    return null;
  }

  function detect() {
    try {
      var saved = normalize(localStorage.getItem(STORAGE_KEY));
      if (saved) return saved;
    } catch (_) {}
    try {
      var langs = navigator.languages && navigator.languages.length
        ? navigator.languages
        : [navigator.language];
      for (var i = 0; i < langs.length; i++) {
        var hit = normalize(langs[i]);
        if (hit) return hit;
      }
    } catch (_) {}
    return DEFAULT;
  }

  function getLocale() {
    if (!_locale) _locale = detect();
    return _locale;
  }

  function isRtl(loc) {
    return !!RTL[loc || getLocale()];
  }

  /** BCP-47 tag for Intl, with Latin digits forced. */
  function intlLocale(loc) {
    return (loc || getLocale()) + '-u-nu-latn';
  }

  function dict(loc) {
    return _dicts[loc || getLocale()] || _dicts[DEFAULT] || null;
  }

  /** Translate. Falls back to English, then to the key itself (never blank UI). */
  function t(key, vars) {
    var k = String(key == null ? '' : key);
    if (!k) return '';
    var d = dict();
    var s = d && d[k] != null ? d[k] : null;
    if (s == null) {
      var en = _dicts[DEFAULT];
      s = en && en[k] != null ? en[k] : k;
    }
    if (vars) {
      s = String(s).replace(/\{(\w+)\}/g, function (m, name) {
        return vars[name] != null ? String(vars[name]) : m;
      });
    }
    return s;
  }

  /** Localised country name from an ISO-3166 alpha-2 code. Free, via the browser. */
  function countryName(iso2, fallback) {
    var cc = String(iso2 || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) return fallback || '';
    var loc = getLocale();
    try {
      if (!_regionNames[loc]) {
        _regionNames[loc] = new Intl.DisplayNames([loc], { type: 'region' });
      }
      return _regionNames[loc].of(cc) || fallback || cc;
    } catch (_) {
      return fallback || cc;
    }
  }

  /**
   * Stamp translations onto the DOM.
   *   data-i18n="key"                           → textContent
 *   data-i18n-html="key"                      → innerHTML (trusted dictionary markup)
 *   data-i18n-vars='{"n":3}'                  → values for {n} in either of the above
   *   data-i18n-attr="aria-label:key,title:key" → attributes
   *
   * If a key is missing from the loaded dictionaries (common while a day-long
   * browser/CDN cache still holds a pre-key JSON), leave the authored HTML
   * fallback alone instead of painting the raw key into the UI.
   */
  function applyDom(root) {
    var scope = root || document;
    try {
      /* data-i18n-vars='{"n":36}' fills {n} in the string. */
      var varsOf = function (el) {
        var raw = el.getAttribute('data-i18n-vars');
        if (!raw) return undefined;
        try { return JSON.parse(raw); } catch (_) { return undefined; }
      };
      scope.querySelectorAll('[data-i18n]').forEach(function (el) {
        var key = el.getAttribute('data-i18n');
        if (!key) return;
        var s = t(key, varsOf(el));
        if (s !== key || !(el.textContent || '').trim()) el.textContent = s;
      });
      /* Strings with markup (a <strong>, a link): our own dictionaries only,
         never user input, so innerHTML is safe here. */
      scope.querySelectorAll('[data-i18n-html]').forEach(function (el) {
        var key = el.getAttribute('data-i18n-html');
        if (!key) return;
        var s = t(key, varsOf(el));
        if (s !== key) el.innerHTML = s;
      });
      scope.querySelectorAll('[data-i18n-attr]').forEach(function (el) {
        var spec = el.getAttribute('data-i18n-attr') || '';
        spec.split(',').forEach(function (pair) {
          var bits = pair.split(':');
          if (bits.length !== 2) return;
          var attr = bits[0].trim();
          var key = bits[1].trim();
          if (!attr || !key) return;
          var s = t(key);
          var cur = el.getAttribute(attr);
          if (s !== key || !cur || !String(cur).trim()) el.setAttribute(attr, s);
        });
      });
    } catch (_) {}
  }

  function applyDocumentLocale() {
    try {
      var loc = getLocale();
      var root = document.documentElement;
      root.setAttribute('lang', loc);
      root.setAttribute('dir', isRtl(loc) ? 'rtl' : 'ltr');
      /* Lets CSS target a script without re-reading lang (e.g. font stacks). */
      root.setAttribute('data-ppx-lang', loc);
      ensureScriptFont(loc);
    } catch (_) {}
  }

  /* Bump whenever dictionary keys change: the JSONs are browser-cached for a
     day (vercel.json), so an unversioned URL leaks raw keys for up to 24h
     after a deploy that adds strings. */
  var DICT_V = 'app-wide-0927c';

  function dictUrl(loc) {
    return '/assets/i18n/' + loc + '.json?v=' + DICT_V;
  }

  /** Load a locale's dictionary (English is always kept as the fallback). */
  function load(loc) {
    var target = normalize(loc) || DEFAULT;
    var needed = target === DEFAULT ? [DEFAULT] : [DEFAULT, target];
    var jobs = needed.map(function (l) {
      if (_dicts[l]) return Promise.resolve();
      return fetch(dictUrl(l))
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j) _dicts[l] = j; })
        .catch(function () {});
    });
    return Promise.all(jobs);
  }

  /** Switch language: persist, load, restamp, and let the app repaint. */
  function setLocale(loc) {
    var target = normalize(loc) || DEFAULT;
    _locale = target;
    try { localStorage.setItem(STORAGE_KEY, target); } catch (_) {}
    return load(target).then(function () {
      applyDocumentLocale();
      applyDom(document);
      try {
        document.dispatchEvent(new CustomEvent('ppx:localechange', { detail: { locale: target } }));
      } catch (_) {}
    });
  }

  /** Boot: resolve the locale, load it, stamp the DOM. */
  function init() {
    var loc = getLocale();
    return load(loc).then(function () {
      applyDocumentLocale();
      applyDom(document);
      try {
        document.dispatchEvent(new CustomEvent('ppx:localeready', { detail: { locale: loc } }));
      } catch (_) {}
    });
  }

  window.ppxI18n = {
    SUPPORTED: SUPPORTED,
    t: t,
    getLocale: getLocale,
    setLocale: setLocale,
    intlLocale: intlLocale,
    isRtl: isRtl,
    countryName: countryName,
    applyDom: applyDom,
    init: init,
  };
  /* Short alias — hot path in the render loops. */
  window.ppxT = t;
})();
