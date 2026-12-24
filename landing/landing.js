/**
 * Landing: title pop-in, hero + underwater videos, live price ticker,
 * geo-personalized CTA, funnel analytics.
 */
(function () {
  'use strict';

  /** PostHog capture, safe if analytics is blocked or still loading. */
  function track(name, props) {
    try {
      if (window.posthog && window.posthog.capture) window.posthog.capture(name, props || {});
    } catch (_) {}
  }

  /* -------------------------------------------------------------------------
     Live ticker + geo CTA — one fetch pair, both features render from it.
  ------------------------------------------------------------------------- */

  var TICKER_MARKETS = ['MY', 'SG', 'US', 'GB', 'DE', 'JP', 'IN', 'ID', 'TH', 'AE', 'AU', 'BR'];

  /** 'MY' -> 🇲🇾 (regional indicator pair; older Windows falls back to letters). */
  function flagEmoji(cc) {
    if (!cc || cc.length !== 2) return '';
    var A = 0x1f1e6;
    return String.fromCodePoint(A + cc.charCodeAt(0) - 65, A + cc.charCodeAt(1) - 65);
  }

  /** Pick the market's headline fuel. /api/v1/prices normalizes keys to
      RON95/RON97/diesel across all markets. Name the grade in full ("RON95") —
      a bare octane number next to a price reads as noise, not as a fuel. */
  function headlineFuel(prices) {
    var keys = Object.keys(prices || {});
    if (!keys.length) return null;
    var key = keys.indexOf('RON95') !== -1
      ? 'RON95'
      : keys.find(function (k) { return k.toLowerCase().indexOf('diesel') === -1; }) || keys[0];
    var label =
      key.toLowerCase().indexOf('diesel') !== -1
        ? 'Diesel'
        : key.toUpperCase().replace(/_/g, ' ').slice(0, 8);
    return { key: key, label: label, value: prices[key] };
  }

  function formatPrice(value, currency) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: currency,
        currencyDisplay: 'narrowSymbol',
        maximumFractionDigits: 2,
      }).format(value);
    } catch (_) {
      return value + ' ' + currency;
    }
  }

  function buildTicker(rows, geoCode) {
    var shell = document.getElementById('ldg-ticker');
    var trackEl = document.getElementById('ldg-ticker-track');
    if (!shell || !trackEl || !rows.length) return;

    var byCode = {};
    rows.forEach(function (r) { if (r && r.country_code) byCode[r.country_code] = r; });

    var codes = TICKER_MARKETS.slice();
    if (geoCode && byCode[geoCode]) {
      codes = [geoCode].concat(codes.filter(function (c) { return c !== geoCode; }));
    }

    var items = [];
    codes.forEach(function (cc) {
      var r = byCode[cc];
      if (!r) return;
      var fuel = headlineFuel(r.prices);
      if (!fuel || typeof fuel.value !== 'number') return;
      var item = document.createElement('span');
      item.className = 'ldg-ticker-item' + (cc === geoCode ? ' ldg-ticker-item--you' : '');
      item.textContent = flagEmoji(cc) + ' ' + fuel.label + ' ' + formatPrice(fuel.value, r.currency) + '/L';
      items.push(item);
    });
    if (!items.length) return;

    items.forEach(function (el) { trackEl.appendChild(el); });
    /* Duplicate the row once so the translateX(-50%) marquee loops seamlessly. */
    items.forEach(function (el) {
      var c = el.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      trackEl.appendChild(c);
    });
    shell.hidden = false;
    track('landing_ticker_render', { markets: items.length, geo: geoCode || null });
  }

  function personalizeCta(rows, geoCode) {
    if (!geoCode) return;
    var row = rows.find(function (r) { return r && r.country_code === geoCode; });
    if (!row || !row.country) return;
    /* Geo personalization lives on the underwater line only — the hero button
       always reads "Open app". */
    var deepLine = document.getElementById('ldg-deep-line');
    if (!deepLine) return;
    deepLine.textContent = 'What’s the price in ' + row.country + '?';
    track('landing_geo_personalized', { country: geoCode });
  }

  function initConversion() {
    var run = function () {
      var prices = fetch('/api/v1/prices').then(function (r) { return r.ok ? r.json() : null; });
      var geo = fetch('/api/v1/geo').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      Promise.all([prices, geo])
        .then(function (res) {
          var rows = (res[0] && res[0].data) || [];
          var geoCode = (res[1] && res[1].country_code) || null;
          if (!rows.length) return;
          buildTicker(rows, geoCode);
          personalizeCta(rows, geoCode);
          window.__ldgGeo = geoCode;
        })
        .catch(function () {});
    };
    /* After first paint — the hero must win the network first. */
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 3000 });
    else setTimeout(run, 1200);
  }

  function initCtaTracking() {
    [
      ['.ldg-header-cta--desktop', 'header'],
      ['.ldg-hero-cta', 'hero'],
      ['.ldg-deep-cta', 'deep_panel'],
      ['#ldg-ticker', 'ticker'],
    ].forEach(function (pair) {
      var el = document.querySelector(pair[0]);
      if (!el) return;
      el.addEventListener('click', function () {
        track('landing_cta_click', { placement: pair[1], country: window.__ldgGeo || null });
      });
    });
  }

  function initHeroVideo() {
    var video = document.getElementById('ldg-hero-video');
    if (!video) return;

    video.controls = false;
    video.defaultMuted = true;
    video.muted = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      video.removeAttribute('autoplay');
      video.pause();
      return;
    }

    function tryPlay() {
      if (reduce) return;
      video.muted = true;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    }

    ['loadeddata', 'canplay', 'canplaythrough'].forEach(function (evt) {
      video.addEventListener(evt, tryPlay, { once: true });
    });

    document.addEventListener(
      'visibilitychange',
      function () {
        if (!document.hidden) tryPlay();
      },
      { passive: true }
    );

    window.addEventListener(
      'pageshow',
      function () {
        tryPlay();
      },
      { passive: true }
    );

    /* iOS Low Power Mode / strict autoplay — one silent retry on first touch. */
    document.addEventListener(
      'touchstart',
      function onTouch() {
        tryPlay();
        document.removeEventListener('touchstart', onTouch);
      },
      { once: true, passive: true }
    );

    tryPlay();

    /* Re-select <source media="…"> when crossing the mobile breakpoint. */
    var mqMobile = window.matchMedia && window.matchMedia('(max-width: 899px)');
    if (mqMobile) {
      var onBreakpoint = function () {
        var wasPlaying = !video.paused;
        var t = video.currentTime || 0;
        video.load();
        video.addEventListener(
          'loadeddata',
          function onLoaded() {
            video.removeEventListener('loadeddata', onLoaded);
            if (t > 0 && t < video.duration) video.currentTime = t;
            if (wasPlaying) {
              tryPlay();
            }
          },
          { once: true }
        );
      };
      if (mqMobile.addEventListener) mqMobile.addEventListener('change', onBreakpoint);
      else if (mqMobile.addListener) mqMobile.addListener(onBreakpoint);
    }

    /* The page is a normal document scroll, so pause the hero video once it has
       scrolled roughly a viewport out of view (perf) and resume when it returns. */
    var wasPlaying = true;
    function sync() {
      var covered = window.scrollY > window.innerHeight * 0.95;
      if (covered && wasPlaying) {
        wasPlaying = false;
        video.pause();
      } else if (!covered && !wasPlaying) {
        wasPlaying = true;
        tryPlay();
      }
    }

    var queued = false;
    window.addEventListener(
      'scroll',
      function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () {
          queued = false;
          sync();
        });
      },
      { passive: true }
    );
    sync();
  }

  function initDeepVideo() {
    /* Underwater panel below the hero. It ships preload="none" so the clip is
       never downloaded up front — we only fetch and play it once the panel is
       near the viewport, and pause it again when it leaves. */
    var video = document.getElementById('ldg-deep-video');
    var panel = document.getElementById('ldg-panel-deep');
    if (!video || !panel) return;

    video.muted = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var loaded = false;
    var inView = false;

    function tryPlay() {
      if (reduce) return;
      video.muted = true;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    }

    /* Chrome pauses media in hidden tabs — resume if the panel is still in view. */
    document.addEventListener(
      'visibilitychange',
      function () {
        if (!document.hidden && inView) tryPlay();
      },
      { passive: true }
    );

    function ensureLoaded() {
      if (loaded) return;
      loaded = true;
      video.preload = 'auto';
      ['loadeddata', 'canplay', 'canplaythrough'].forEach(function (evt) {
        video.addEventListener(evt, tryPlay, { once: true });
      });
      video.load();
    }

    if (!('IntersectionObserver' in window)) {
      ensureLoaded();
      tryPlay();
      return;
    }

    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          inView = e.isIntersecting;
          if (inView) {
            ensureLoaded();
            tryPlay();
          } else if (loaded && !video.paused) {
            video.pause();
          }
        });
      },
      /* Start fetching just before it scrolls into view. */
      { rootMargin: '300px 0px' }
    );
    io.observe(panel);
  }

  function initTitlePopIn() {
    var title = document.getElementById('landing-title');
    var lines = document.querySelectorAll('[data-type-line]');
    if (!lines.length) return;

    /* Preserve the full headline for assistive tech before we shred it into
       per-character spans. The hero section is labelled by this <h1>, so an
       aria-label here keeps the accessible name intact. */
    var full = [];
    lines.forEach(function (el) {
      full.push(el.textContent);
    });
    if (title) title.setAttribute('aria-label', full.join(' '));

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var mobile = window.matchMedia && window.matchMedia('(max-width: 899px)').matches;
    if (reduce || mobile) {
      lines.forEach(function (el) {
        el.classList.add('is-split');
      });
      return;
    }

    var START_DELAY = 180;
    var STAGGER = 34;
    var index = 0;
    var chars = [];

    lines.forEach(function (line) {
      var text = line.textContent;
      line.textContent = '';
      line.setAttribute('aria-hidden', 'true');

      for (var c = 0; c < text.length; c++) {
        var ch = text.charAt(c);
        var span = document.createElement('span');
        span.className = 'ldg-hero-title-char';
        /* Non-breaking space keeps word gaps while each glyph animates. */
        span.textContent = ch === ' ' ? '\u00a0' : ch;
        span.style.animationDelay = START_DELAY + index * STAGGER + 'ms';
        line.appendChild(span);
        chars.push(span);
        index++;
      }

      line.classList.add('is-split');
    });

    /* Commit the hidden base state, then start every glyph. The per-char
       animation-delay drives the left-to-right stagger and the animation's
       `both` fill holds the pre-delay state, so no rAF gate is needed (rAF is
       throttled in background tabs, which would strand the title at opacity 0). */
    void document.body.offsetWidth;
    chars.forEach(function (span) {
      span.classList.add('is-in');
    });
  }

  function initPanelScroll() {
    var root = document.getElementById('ldg-scroll');
    if (!root) return;
    var panels = root.querySelectorAll('[data-panel]');
    if (!panels.length) return;

    panels.forEach(function (p, idx) {
      p.style.setProperty('--panel-i', String(idx));
    });

    if (!('IntersectionObserver' in window)) {
      panels.forEach(function (p) {
        p.classList.add('is-active');
      });
      return;
    }

    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting && e.intersectionRatio >= 0.18) {
            e.target.classList.add('is-active');
            document.body.dataset.ldgPanel = e.target.id || '';
          }
        });
      },
      { root: root, threshold: [0.18, 0.42, 0.7] }
    );

    panels.forEach(function (p) {
      io.observe(p);
    });

    if (panels[0]) panels[0].classList.add('is-active');
  }

  function initAppLinks() {
    try {
      var h = window.location.hostname;
      var port = window.location.port ? ':' + window.location.port : '';
      var base = null;
      /* Already on an app host (prod, staging, local) — keep links same-origin. */
      if (h.indexOf('app.') === 0) base = '';
      else if (h === 'localhost' || h === '127.0.0.1') base = window.location.protocol + '//app.localhost' + port;
      /* Every petrolprice.xyz marketing host has a matching app.<host>, so
         staging sends you to app.staging instead of jumping to production.
         Unknown hosts (Vercel preview URLs) have no app counterpart and keep
         the hardcoded production href. */
      else if (/(^|\.)petrolprice\.xyz$/.test(h)) {
        base = window.location.protocol + '//app.' + h.replace(/^www\./, '') + port;
      }
      if (base === null) return;
      document.querySelectorAll('[data-app-path]').forEach(function (el) {
        el.href = base + (el.getAttribute('data-app-path') || '/');
      });
    } catch (_) {}
  }

  /** 4×4 origin-wave dot matrix — same pattern as app Nigel's 5×5 grid. */
  function initBackedMatrix() {
    var grid = document.querySelector('.ldg-backed-matrix');
    if (!grid || grid.childElementCount) return;
    var frag = document.createDocumentFragment();
    for (var r = 0; r < 4; r++) {
      for (var c = 0; c < 4; c++) {
        var dot = document.createElement('i');
        var dist = Math.max(Math.abs(r - 1.5), Math.abs(c - 1.5));
        dot.style.setProperty('--backed-d', String(Math.round(dist)));
        frag.appendChild(dot);
      }
    }
    grid.appendChild(frag);
  }

  function init() {
    initAppLinks();
    initBackedMatrix();
    initTitlePopIn();
    initDeepVideo();
    initHeroVideo();
    initPanelScroll();
    initCtaTracking();
    initConversion();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
