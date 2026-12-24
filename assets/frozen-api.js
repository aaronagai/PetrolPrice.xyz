/*
 * Frozen-site shim (GitHub Pages).
 *
 * petrolprice.xyz used to run serverless functions under /api/. The site is now a
 * static snapshot, so same-origin GET requests to /api/... are answered from
 * /frozen-api/<key>.json, captured from production on 24 Dec 2026.
 * Endpoints with no snapshot (geo, billing, account) fail as a network error,
 * which the pages already handle (geo falls back to ipapi.co).
 */
(function () {
  var nativeFetch = window.fetch && window.fetch.bind(window);
  if (!nativeFetch) return;

  function frozenUrl(input, init) {
    var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return null;
    var raw = typeof input === 'string' ? input : (input && input.url) || String(input);
    var u;
    try { u = new URL(raw, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin || u.pathname.indexOf('/api/') !== 0) return null;
    var key = u.pathname.slice(5) + u.search;
    if (key === 'dashboard-bundle') key = 'home-bundle';
    return '/frozen-api/' + key.replace(/[^A-Za-z0-9._-]/g, '_') + '.json';
  }

  window.fetch = function (input, init) {
    var target = frozenUrl(input, init);
    if (!target) return nativeFetch(input, init);
    if (/^\/frozen-api\/v1_geo\b/.test(target)) {
      return Promise.reject(new TypeError('geo unavailable on static site'));
    }
    return nativeFetch(target, { cache: 'default' });
  };
})();
