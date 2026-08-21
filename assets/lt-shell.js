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
  var panel = burger.querySelector('.t-dropdown');
  if (!summary || !panel) return;

  burger.classList.add('lt-burger--js');

  var reduce = false;
  try {
    reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (_) {}

  var closeMs = 150;
  try {
    closeMs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dropdown-close-dur')) || 150;
  } catch (_) {}
  if (reduce) closeMs = 0;

  var closing = false;
  var closeTimer = 0;

  function openMenu() {
    if (closing) return;
    clearTimeout(closeTimer);
    panel.classList.remove('is-closing');
    burger.open = true;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        panel.classList.add('is-open');
      });
    });
  }

  function closeMenu() {
    if (closing || !burger.open) return;
    closing = true;
    panel.classList.remove('is-open');
    panel.classList.add('is-closing');
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () {
      panel.classList.remove('is-closing');
      burger.open = false;
      closing = false;
    }, closeMs);
  }

  summary.addEventListener('click', function (e) {
    e.preventDefault();
    if (closing) return;
    if (burger.open && panel.classList.contains('is-open')) closeMenu();
    else openMenu();
  });

  document.addEventListener('click', function (e) {
    if (!burger.open) return;
    if (burger.contains(e.target)) return;
    closeMenu();
  });
})();
