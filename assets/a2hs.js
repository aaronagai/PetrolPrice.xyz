/**
 * iOS Safari "Add to Home Screen" coach mark — first mobile visit only.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'ppx:a2hs-ios-dismissed';
  var OPEN_DELAY_MS = 900;
  var CLOSE_FALLBACK_MS = 420;

  function isIOS() {
    var ua = navigator.userAgent || '';
    return (
      /iPhone|iPad|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }

  function isIOSSafari() {
    if (!isIOS()) return false;
    var ua = navigator.userAgent || '';
    return !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  }

  function isStandalone() {
    try {
      if (window.navigator.standalone) return true;
    } catch (_) {}
    try {
      return window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: fullscreen)').matches;
    } catch (_) {}
    return false;
  }

  function isMobile() {
    try {
      return window.matchMedia('(max-width: 899px)').matches;
    } catch (_) {}
    return window.innerWidth <= 899;
  }

  function prefersReducedMotion() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (_) {}
    return false;
  }

  function wasDismissed() {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function rememberDismissed() {
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch (_) {}
  }

  function shouldShow() {
    return isIOSSafari() && isMobile() && !isStandalone() && !wasDismissed();
  }

  function finishClose(root) {
    root.hidden = true;
    root.classList.remove('is-closing');
  }

  function openSheet(root) {
    root.classList.remove('is-closing');
    root.hidden = false;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        root.classList.add('is-open');
      });
    });
  }

  function closeSheet(root) {
    if (root.classList.contains('is-closing') || !root.classList.contains('is-open')) return;

    root.classList.remove('is-open');
    root.classList.add('is-closing');
    rememberDismissed();

    if (prefersReducedMotion()) {
      finishClose(root);
      return;
    }

    var card = root.querySelector('.a2hs-card');
    if (!card) {
      finishClose(root);
      return;
    }

    var done = false;
    function onEnd(e) {
      if (done || e.target !== card || e.propertyName !== 'transform') return;
      done = true;
      card.removeEventListener('transitionend', onEnd);
      finishClose(root);
    }

    card.addEventListener('transitionend', onEnd);
    window.setTimeout(function () {
      if (done) return;
      done = true;
      card.removeEventListener('transitionend', onEnd);
      finishClose(root);
    }, CLOSE_FALLBACK_MS);
  }

  function init() {
    var root = document.getElementById('a2hs');
    if (!root || !shouldShow()) return;

    var closeBtn = root.querySelector('.a2hs-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        closeSheet(root);
      });
    }

    document.addEventListener('keydown', function onKey(e) {
      if (e.key === 'Escape' && root.classList.contains('is-open')) {
        closeSheet(root);
      }
    });

    window.setTimeout(function () {
      if (shouldShow()) openSheet(root);
    }, OPEN_DELAY_MS);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
