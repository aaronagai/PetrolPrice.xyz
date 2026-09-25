/**
 * The theme boot every page carries in <head>, before any stylesheet paints:
 * the reader's saved appearance (Settings → Appearance, `ppx:theme`), else the
 * system's. Mirrors the dashboard's inline boot in app.html and
 * ppxThemePref / ppxApplyTheme in assets/utils.js.
 *
 * Pages used to hard-code `<html data-theme="light">`, which beat every
 * `prefers-color-scheme` rule their stylesheets already had — so they stayed
 * light on a dark phone (2026-09-26). Static pages carry the same snippet
 * inline (partials/theme-boot.html).
 */
export const THEME_BOOT = `<script>
    /* Appearance before paint: saved choice (ppx:theme), else the system's. */
    (function () {
      try {
        var v = String(localStorage.getItem('ppx:theme') || '').toLowerCase();
        if (v === 'device' || v === 'auto' || v === 'os') v = 'system';
        if (v !== 'light' && v !== 'dark') {
          v = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        document.documentElement.setAttribute('data-theme', v);
        document.documentElement.style.colorScheme = v;
        /* The browser bar: pages ship a light theme-color, so match the page. */
        if (v === 'dark') {
          document.addEventListener('DOMContentLoaded', function () {
            var bg = getComputedStyle(document.body).backgroundColor;
            document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) { m.content = bg; });
          });
        }
      } catch (_) {}
    })();
  </script>`;
