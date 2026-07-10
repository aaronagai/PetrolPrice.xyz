/**
 * Mistral-style landing: pixel mosaic animation, panel scroll snap, featured carousel.
 */
(function () {
  'use strict';

  function initPixelField() {
    var canvas = document.getElementById('ldg-pixel-canvas');
    if (!canvas) return;
    var wrap = canvas.parentElement;
    if (!wrap) return;

    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var ORANGE = '#ff6a00';

    function paint() {
      var w = wrap.clientWidth;
      var h = wrap.clientHeight;
      if (w < 1 || h < 1) return;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = ORANGE;
      ctx.fillRect(0, 0, w, h);
    }

    paint();
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(paint) : null;
    if (ro) ro.observe(wrap);
    else window.addEventListener('resize', paint);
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
          if (e.isIntersecting && e.intersectionRatio >= 0.42) {
            e.target.classList.add('is-active');
            document.body.dataset.ldgPanel = e.target.id || '';
          }
        });
      },
      { root: root, threshold: [0.42, 0.55, 0.7] }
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

  function hydratePrices() {
    var TICKER = ['MY', 'SG', 'TH', 'JP', 'KR', 'IN', 'AE', 'TR', 'DE', 'FR', 'GB', 'ES', 'IT', 'NO', 'US', 'CA', 'MX', 'BR', 'AU', 'ZA'];
    var BOARD = ['SG', 'MY', 'JP', 'DE', 'GB', 'US'];

    function petrolPrice(market) {
      var p = market && market.prices;
      if (!p) return null;
      if (p.RON95 != null) return p.RON95;
      for (var k in p) {
        if (p[k] != null) return p[k];
      }
      return null;
    }

    function fmt(v) {
      if (typeof v !== 'number' || !isFinite(v)) return null;
      if (v >= 1000) return Math.round(v).toLocaleString('en-US');
      if (v >= 100) return (Math.round(v * 10) / 10).toString();
      return v.toFixed(2);
    }

    fetch('/api/v1/prices', { headers: { accept: 'application/json' } })
      .then(function (r) {
        if (!r.ok) throw new Error('http');
        return r.json();
      })
      .then(function (j) {
        var byCode = {};
        (j.data || []).forEach(function (m) {
          if (m && m.country_code) byCode[m.country_code] = m;
        });

        var items = '';
        TICKER.forEach(function (cc) {
          var m = byCode[cc];
          var v = fmt(petrolPrice(m));
          if (!m || v == null) return;
          items +=
            '<li><span class="tk-cc">' +
            cc +
            '</span><span class="tk-val">' +
            v +
            '</span><span class="tk-cur">' +
            (m.currency || '') +
            '</span></li>';
        });
        if (items) {
          var a = document.getElementById('landing-ticker-a');
          var b = document.getElementById('landing-ticker-b');
          if (a) a.innerHTML = items;
          if (b) b.innerHTML = items;
        }

        BOARD.forEach(function (cc) {
          var m = byCode[cc];
          var v = fmt(petrolPrice(m));
          if (!m || v == null) return;
          var row = document.querySelector('[data-board="' + cc + '"]');
          if (!row) return;
          var price = row.querySelector('.lb-price');
          var cur = row.querySelector('.lb-cur');
          if (price) price.textContent = v;
          if (cur) cur.textContent = m.currency || '';
        });

        if (j.updated_at) {
          var upd = document.getElementById('landing-board-updated');
          if (upd) upd.textContent = 'Updated ' + j.updated_at;
        }
      })
      .catch(function () {});
  }

  function initGlobe() {
    var el = document.getElementById('landing-globe');
    if (!el) return;

    var MAPW = 72;
    var MAPH = 36;
    var RECTS = [
      [70, 57, -168, -141], [70, 50, -140, -60], [83, 60, -55, -22],
      [50, 30, -125, -75], [30, 15, -115, -88], [15, 8, -92, -77],
      [10, -5, -80, -50], [-5, -20, -78, -40], [-20, -38, -72, -53], [-38, -55, -73, -65],
      [66, 63, -24, -14], [59, 50, -8, 0], [71, 58, 5, 30], [55, 44, -9, 30], [55, 45, 20, 45],
      [37, 15, -17, 35], [15, 0, 30, 51], [15, -10, 8, 40], [-10, -35, 12, 35], [-12, -25, 43, 50],
      [40, 15, 35, 60], [75, 50, 30, 180], [50, 35, 45, 120], [35, 20, 95, 122],
      [32, 8, 68, 89], [20, 2, 95, 108], [5, -10, 95, 141], [45, 31, 130, 142],
      [-12, -38, 113, 153], [-34, -47, 166, 178], [-68, -90, -180, 180],
    ];
    var land = [];
    for (var r = 0; r < MAPH; r++) {
      var row = [];
      var lat = 90 - (r + 0.5) * (180 / MAPH);
      for (var c = 0; c < MAPW; c++) {
        var lon = -180 + (c + 0.5) * (360 / MAPW);
        var hit = false;
        for (var k = 0; k < RECTS.length && !hit; k++) {
          var b = RECTS[k];
          if (lat <= b[0] && lat >= b[1] && lon >= b[2] && lon <= b[3]) hit = true;
        }
        row.push(hit);
      }
      land.push(row);
    }

    var W = 45;
    var H = 25;
    var CX = 22;
    var CY = 12;
    var CHW = 0.6;
    var LNH = 1.05;
    var RX = CX * CHW;

    function frame(rot) {
      var out = '';
      var inLand = false;
      for (var i = 0; i < H; i++) {
        for (var j = 0; j < W; j++) {
          var x = (j - CX) * CHW / RX;
          var y = (i - CY) * LNH / RX;
          var d = x * x + y * y;
          var ch = ' ';
          var isLand = false;
          if (d <= 1) {
            var z = Math.sqrt(1 - d);
            var lat = Math.asin(-y);
            var lon = Math.atan2(x, z) + rot;
            var latDeg = (lat * 180) / Math.PI;
            var lonDeg = (lon * 180) / Math.PI;
            lonDeg = ((lonDeg + 180) % 360 + 360) % 360 - 180;
            var rr = Math.min(MAPH - 1, Math.max(0, Math.floor((90 - latDeg) / (180 / MAPH))));
            var cc = Math.min(MAPW - 1, Math.max(0, Math.floor((lonDeg + 180) / (360 / MAPW))));
            if (land[rr][cc]) {
              ch = z > 0.45 ? '#' : '+';
              isLand = true;
            } else ch = '·';
          }
          if (isLand && !inLand) {
            out += '<b>';
            inLand = true;
          } else if (!isLand && inLand) {
            out += '</b>';
            inLand = false;
          }
          out += ch;
        }
        if (inLand) {
          out += '</b>';
          inLand = false;
        }
        out += '\n';
      }
      el.innerHTML = out;
    }

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    frame(-0.7);
    if (reduce) return;

    var visible = true;
    if ('IntersectionObserver' in window) {
      visible = false;
      new IntersectionObserver(function (entries) {
        visible = entries[0] && entries[0].isIntersecting;
      }, { threshold: 0 }).observe(el);
    }

    var last = 0;
    function tick(ts) {
      if (visible && ts - last >= 80) {
        last = ts;
        frame(-0.7 + (ts / 1000) * 0.35);
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function initNavScroll() {
    var root = document.getElementById('ldg-scroll');
    if (!root) return;

    document.querySelectorAll('a[href^="#ldg-panel"]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        var id = link.getAttribute('href').slice(1);
        var target = document.getElementById(id);
        if (!target || !root.contains(target)) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  function init() {
    initAppLinks();
    initPixelField();
    initPanelScroll();
    initFeaturedCarousel();
    initNavScroll();
    hydratePrices();
    initGlobe();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
