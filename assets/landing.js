/**
 * Hero-only landing: title pop-in, hero video, featured carousel.
 */
(function () {
  'use strict';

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

  function initTitleVideo() {
    /* Desktop-only background video behind the headline. Kick playback actively
       (parity with the hero video) since the autoplay attribute alone is
       unreliable for a large preload="metadata" clip. */
    var video = document.getElementById('ldg-title-video');
    if (!video) return;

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
      video.muted = true;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    }

    ['loadeddata', 'canplay', 'canplaythrough'].forEach(function (evt) {
      video.addEventListener(evt, tryPlay, { once: true });
    });
    tryPlay();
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

  function initFeaturedCarousel() {
    var track = document.getElementById('ldg-featured-track');
    if (!track) return;
    var slides = track.querySelectorAll('.ldg-featured-slide');
    if (slides.length < 2) return;

    var idx = 0;
    var prev = document.getElementById('ldg-featured-prev');
    var next = document.getElementById('ldg-featured-next');

    function show(i) {
      idx = (i + slides.length) % slides.length;
      slides.forEach(function (s, j) {
        s.hidden = j !== idx;
      });
    }

    show(0);
    if (prev) prev.addEventListener('click', function () { show(idx - 1); });
    if (next) next.addEventListener('click', function () { show(idx + 1); });

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) {
      setInterval(function () {
        show(idx + 1);
      }, 7000);
    }
  }

  function initAppLinks() {
    try {
      var h = window.location.hostname;
      var port = window.location.port ? ':' + window.location.port : '';
      var base = null;
      if (h === 'app.petrolprice.xyz' || h === 'app.localhost') base = '';
      else if (h === 'localhost' || h === '127.0.0.1') base = window.location.protocol + '//app.localhost' + port;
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
    initTitleVideo();
    initHeroVideo();
    initPanelScroll();
    initFeaturedCarousel();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
