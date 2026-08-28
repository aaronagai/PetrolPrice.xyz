/* Shared landing chrome: app-host rewrite, nav glide, burger dropdown. */
(function () {
  try {
    var h = location.hostname;
    var port = location.port ? ':' + location.port : '';
    var known = /(^|\.)petrolprice\.xyz$/.test(h) || h === 'localhost' || h === '127.0.0.1';
    if (!known) return;
    var onApp = h.indexOf('app.') === 0 || h === 'localhost' || h === '127.0.0.1';
    var appBase = location.protocol + '//' + (onApp ? h : 'app.' + h.replace(/^www\./, '')) + port;
    document.querySelectorAll('[data-app-path]').forEach(function (el) {
      el.setAttribute('href', appBase + el.getAttribute('data-app-path'));
    });
  } catch (_) {}
})();

(function () {
  var nav = document.querySelector('.lt-nav');
  if (!nav) return;
  var glide = nav.querySelector('.lt-nav-glide');
  var items = nav.querySelectorAll('.lt-nav-item');
  var triggers = nav.querySelectorAll('.lt-nav-trigger');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var closeTimer = 0;

  function moveGlide(el) {
    if (!glide || !el) return;
    var nr = nav.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    glide.style.width = r.width + 'px';
    glide.style.height = r.height + 'px';
    glide.style.transform = 'translate(' + (r.left - nr.left) + 'px,' + (r.top - nr.top) + 'px)';
    glide.style.opacity = '1';
  }
  function hideGlide() {
    if (glide) glide.style.opacity = '0';
  }
  function setOpen(item) {
    items.forEach(function (it) {
      var on = it === item;
      it.classList.toggle('is-open', on);
      var btn = it.querySelector('button.lt-nav-trigger');
      if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    if (item) moveGlide(item.querySelector('.lt-nav-trigger'));
  }
  function scheduleClose() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () {
      setOpen(null);
      hideGlide();
    }, reduce ? 0 : 140);
  }

  triggers.forEach(function (el) {
    el.addEventListener('mouseenter', function () {
      clearTimeout(closeTimer);
      moveGlide(el);
      setOpen(el.closest('.lt-nav-item'));
    });
    el.addEventListener('focus', function () {
      clearTimeout(closeTimer);
      moveGlide(el);
      setOpen(el.closest('.lt-nav-item'));
    });
  });
  items.forEach(function (item) {
    item.addEventListener('mouseenter', function () {
      clearTimeout(closeTimer);
    });
    item.addEventListener('mouseleave', scheduleClose);
  });
  nav.addEventListener('mouseleave', scheduleClose);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      setOpen(null);
      hideGlide();
    }
  });
})();

(function () {
  var burger = document.querySelector('header.lt-header details.lt-burger');
  if (!burger) return;
  var summary = burger.querySelector('summary');
  var panel = burger.querySelector('.lt-burger-panel');
  var header = burger.closest('header.lt-header');
  if (!summary || !panel) return;

  burger.classList.add('lt-burger--js');

  var reduceMq = null;
  try {
    reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  } catch (_) {}
  var desktopMq = null;
  try {
    desktopMq = window.matchMedia('(min-width: 960px)');
  } catch (_) {}

  function prefersReduce() {
    return !!(reduceMq && reduceMq.matches);
  }

  function closeMs() {
    return prefersReduce() ? 0 : 160;
  }

  var closing = false;
  var closeTimer = 0;
  var scrollY = 0;

  function setExpanded(on) {
    summary.setAttribute('aria-expanded', on ? 'true' : 'false');
    summary.setAttribute('aria-label', on ? 'Close menu' : 'Open menu');
    var swap = summary.querySelector('.t-icon-swap');
    if (swap) swap.setAttribute('data-state', on ? 'b' : 'a');
  }

  function syncHeaderHeight() {
    if (!header) return;
    var inner = header.querySelector('.lt-header-inner');
    var styles = window.getComputedStyle(header);
    var verticalPadding =
      (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    var barHeight = inner ? inner.getBoundingClientRect().height : header.offsetHeight;
    header.style.setProperty('--lt-header-height', Math.ceil(barHeight + verticalPadding) + 'px');
  }

  function lockScroll() {
    scrollY = window.scrollY || window.pageYOffset || 0;
    document.documentElement.classList.add('lt-nav-lock');
    document.body.style.position = 'fixed';
    document.body.style.top = '-' + scrollY + 'px';
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
    if (header) header.classList.add('lt-header--nav-open');
    syncHeaderHeight();
  }

  function unlockScroll() {
    document.documentElement.classList.remove('lt-nav-lock');
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.left = '';
    document.body.style.right = '';
    document.body.style.width = '';
    if (header) header.classList.remove('lt-header--nav-open');
    window.scrollTo(0, scrollY);
  }

  function openMenu() {
    if (closing) return;
    clearTimeout(closeTimer);
    panel.classList.remove('is-closing');
    burger.open = true;
    panel.classList.add('is-open');
    setExpanded(true);
    lockScroll();
  }

  function closeMenu() {
    if (closing || !burger.open) return;
    closing = true;
    panel.classList.remove('is-open');
    panel.classList.add('is-closing');
    setExpanded(false);
    unlockScroll();
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () {
      panel.classList.remove('is-closing');
      burger.open = false;
      closing = false;
    }, closeMs());
  }

  summary.addEventListener('click', function (e) {
    e.preventDefault();
    if (closing) return;
    if (burger.open && panel.classList.contains('is-open')) closeMenu();
    else openMenu();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeMenu();
  });

  if (desktopMq) {
    var onDesktop = function (ev) {
      if (ev.matches) closeMenu();
    };
    if (desktopMq.addEventListener) desktopMq.addEventListener('change', onDesktop);
    else if (desktopMq.addListener) desktopMq.addListener(onDesktop);
  }

  syncHeaderHeight();
  window.addEventListener('resize', function () {
    if (burger.open) syncHeaderHeight();
  });
})();
