/**
 * iOS Safari "Add to Home Screen" coach mark — first mobile visit only.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'ppx:a2hs-ios-dismissed';
  var OPEN_DELAY_MS = 900;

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

  function openSheet(root) {
    root.hidden = false;
    requestAnimationFrame(function () {
      root.classList.add('is-open');
    });
  }

  function closeSheet(root) {
    root.classList.remove('is-open');
    rememberDismissed();
    window.setTimeout(function () {
      root.hidden = true;
    }, 320);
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
      if (e.key === 'Escape' && !root.hidden) {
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
