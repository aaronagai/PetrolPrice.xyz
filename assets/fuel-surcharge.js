/**
 * Fuel surcharge calculator (/tools/fuel-surcharge).
 *
 * A public, no-login tool: pick a market, set your contract baseline, and get the
 * diesel surcharge from our live price for that market. Two models — the indexed
 * "peg table" freight standard and a straight per-litre pass-through.
 *
 * State lives in the URL (?m=DE&base=1.60&model=peg&step=0.05&pct=0.5) so a
 * computed surcharge is shareable and bookmarkable. Prices come from the same
 * /api/v1/prices feed behind the market pages.
 */
(function () {
  'use strict';

  /* Built at deploy from the fully-resolved bundle (see build-market-pages.mjs):
     complete and stable, where /api/v1/prices aggregates live and drops markets
     under load. The API is only a fallback if the static file is missing. */
  var DATA_URL = '/assets/fuel-surcharge-data.json';
  var PRICES_URL = '/api/v1/prices';
  var GEO_URL = '/api/v1/geo';
  var DEFAULT_STEP = 0.05;
  var DEFAULT_PCT = 0.5;
  /* Diesel markets we prefer as the default when geo can't place the visitor —
     the big freight economies. */
  var FALLBACK_CODES = ['US', 'DE', 'GB', 'FR', 'MY'];

  var els = {};
  var markets = [];        // [{ code, name, currency, diesel, asOf }]
  var byCode = {};
  var state = { code: null, baseline: null, model: 'peg', step: DEFAULT_STEP, pct: DEFAULT_PCT };
  var suppressUrl = false;

  function $(id) { return document.getElementById(id); }

  function num(v) {
    var x = parseFloat(String(v == null ? '' : v).replace(/,/g, '').trim());
    return Number.isFinite(x) ? x : null;
  }

  /** Trim trailing zeros but keep 2–3 sig decimals for small prices. */
  function fmtPrice(v) {
    if (!Number.isFinite(v)) return '—';
    var dec = v < 1 ? 3 : 2;
    return v.toFixed(dec);
  }

  function readUrl() {
    var p;
    try { p = new URLSearchParams(window.location.search || ''); } catch (_) { return; }
    var m = p.get('m');
    if (m) state.code = String(m).toUpperCase();
    var base = num(p.get('base'));
    if (base != null) state.baseline = base;
    var model = p.get('model');
    if (model === 'peg' || model === 'pass') state.model = model;
    var step = num(p.get('step'));
    if (step != null && step > 0) state.step = step;
    var pct = num(p.get('pct'));
    if (pct != null && pct > 0) state.pct = pct;
  }

  function writeUrl() {
    if (suppressUrl) return;
    try {
      if (!window.history || !window.history.replaceState) return;
      var p = new URLSearchParams();
      if (state.code) p.set('m', state.code);
      if (state.baseline != null) p.set('base', String(state.baseline));
      p.set('model', state.model);
      if (state.model === 'peg') {
        if (state.step !== DEFAULT_STEP) p.set('step', String(state.step));
        if (state.pct !== DEFAULT_PCT) p.set('pct', String(state.pct));
      }
      var qs = p.toString();
      var next = window.location.pathname + (qs ? '?' + qs : '');
      if (window.location.pathname + window.location.search !== next) {
        window.history.replaceState(null, '', next);
      }
    } catch (_) {}
  }

  function currentMarket() { return state.code ? byCode[state.code] : null; }

  function populateCountries() {
    var frag = document.createDocumentFragment();
    markets.forEach(function (mk) {
      var o = document.createElement('option');
      o.value = mk.code;
      o.textContent = mk.name;
      frag.appendChild(o);
    });
    els.country.textContent = '';
    els.country.appendChild(frag);
    if (state.code && byCode[state.code]) els.country.value = state.code;
  }

  /** When the market changes and there's no baseline from the URL yet, seed an
      illustrative one (~15% below current) so the tool shows a worked example
      immediately. The user overwrites it with their real contract baseline. */
  function ensureBaseline() {
    var mk = currentMarket();
    if (!mk) return;
    if (state.baseline == null) {
      state.baseline = Math.round(mk.diesel * 0.85 * 1000) / 1000;
    }
  }

  function computeSurcharge(mk) {
    var current = mk.diesel;
    var baseline = state.baseline;
    var delta = baseline != null ? current - baseline : null;
    if (state.model === 'pass') {
      var perL = delta != null ? Math.max(0, delta) : 0;
      return { kind: 'pass', perLitre: perL, delta: delta };
    }
    var pct = 0;
    if (delta != null && delta > 0 && state.step > 0) {
      pct = Math.floor(delta / state.step) * state.pct;
    }
    return { kind: 'peg', pct: pct, delta: delta };
  }

  function render() {
    var mk = currentMarket();
    if (!mk) return;

    // Current price + delta from baseline.
    els.currentPrice.textContent = mk.currency + ' ' + fmtPrice(mk.diesel) + '/L';
    els.currentAsof.textContent = mk.asOf ? 'as of ' + mk.asOf : '';
    var delta = state.baseline != null ? mk.diesel - state.baseline : null;
    if (delta != null && Math.abs(delta) >= 0.005) {
      var up = delta > 0;
      els.currentDelta.textContent = (up ? '▲ ' : '▼ ') + mk.currency + ' ' + fmtPrice(Math.abs(delta)) + ' vs baseline';
      els.currentDelta.className = 'fsc-current-delta ' + (up ? 'fsc-up' : 'fsc-down');
    } else {
      els.currentDelta.textContent = '';
      els.currentDelta.className = 'fsc-current-delta';
    }

    // Peg params visibility.
    els.pegParams.hidden = state.model !== 'peg';
    els.pegLabel.textContent = state.model === 'peg' ? 'Peg' : 'Pass-through';

    // Result.
    var r = computeSurcharge(mk);
    if (r.kind === 'peg') {
      els.resultValue.innerHTML = '+ ' + r.pct.toFixed(1) + '<span class="fsc-unit">% on linehaul</span>';
      if (r.delta != null && r.delta > 0) {
        var steps = Math.floor(r.delta / state.step);
        els.resultNote.textContent =
          mk.currency + ' ' + fmtPrice(r.delta) + ' over baseline · ' + steps + ' × ' +
          fmtPrice(state.step) + ' steps × ' + state.pct + '%';
      } else {
        els.resultNote.textContent = 'Diesel is at or below your baseline — no surcharge.';
      }
    } else {
      els.resultValue.innerHTML =
        '+ ' + mk.currency + ' ' + fmtPrice(r.perLitre) + '<span class="fsc-unit">per litre</span>';
      els.resultNote.textContent =
        r.perLitre > 0
          ? 'Pass this on per litre of fuel a job burns (current diesel − baseline).'
          : 'Diesel is at or below your baseline — nothing to pass through.';
    }
  }

  function syncInputsFromState() {
    suppressUrl = true;
    if (els.country && state.code) els.country.value = state.code;
    if (els.baseline) els.baseline.value = state.baseline != null ? fmtPrice(state.baseline) : '';
    if (els.step) els.step.value = fmtPrice(state.step);
    if (els.pct) els.pct.value = String(state.pct);
    els.modelPeg.setAttribute('aria-pressed', state.model === 'peg' ? 'true' : 'false');
    els.modelPass.setAttribute('aria-pressed', state.model === 'pass' ? 'true' : 'false');
    suppressUrl = false;
  }

  function update() {
    render();
    writeUrl();
  }

  function wire() {
    els.country.addEventListener('change', function () {
      state.code = els.country.value;
      // New market: drop the old illustrative baseline unless the user typed one.
      if (!els.baseline.dataset.userSet) state.baseline = null;
      ensureBaseline();
      syncInputsFromState();
      update();
    });
    els.baseline.addEventListener('input', function () {
      els.baseline.dataset.userSet = '1';
      state.baseline = num(els.baseline.value);
      update();
    });
    els.step.addEventListener('input', function () {
      var s = num(els.step.value);
      state.step = s != null && s > 0 ? s : DEFAULT_STEP;
      update();
    });
    els.pct.addEventListener('input', function () {
      var p = num(els.pct.value);
      state.pct = p != null && p > 0 ? p : DEFAULT_PCT;
      update();
    });
    function setModel(m) {
      state.model = m;
      syncInputsFromState();
      update();
    }
    els.modelPeg.addEventListener('click', function () { setModel('peg'); });
    els.modelPass.addEventListener('click', function () { setModel('pass'); });

    els.share.addEventListener('click', function () {
      writeUrl();
      var url = window.location.href;
      var done = function () {
        els.copied.hidden = false;
        setTimeout(function () { els.copied.hidden = true; }, 2000);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(done);
      } else {
        done();
      }
    });
  }

  /** The build-time index: already { code, name, currency, diesel, asOf }. */
  function normalizeStatic(data) {
    if (!data || !Array.isArray(data.markets)) return null;
    return data.markets
      .map(function (m) {
        var d = m && m.diesel;
        if (d == null || !Number.isFinite(+d)) return null;
        return {
          code: String(m.code || '').toUpperCase(),
          name: m.name || m.code,
          currency: m.currency || '',
          diesel: +d,
          asOf: m.asOf || data.updated_at || '',
        };
      })
      .filter(Boolean);
  }

  /** Fallback only: the live API. May be partial, but better than nothing. */
  async function loadFromApi() {
    try {
      var r = await fetch(PRICES_URL, { headers: { accept: 'application/json' } });
      var priced = r.ok ? await r.json() : null;
      if (!priced || !Array.isArray(priced.data)) return null;
      return priced.data
        .map(function (m) {
          var d = m && m.prices ? m.prices.diesel : null;
          if (d == null || !Number.isFinite(+d)) return null;
          return {
            code: String(m.country_code || '').toUpperCase(),
            name: m.country || m.country_code,
            currency: m.currency || '',
            diesel: +d,
            asOf: m.updated_at || priced.updated_at || '',
          };
        })
        .filter(Boolean);
    } catch (_) {
      return null;
    }
  }

  function pickDefaultCode(geoCode) {
    if (geoCode && byCode[geoCode]) return geoCode;
    for (var i = 0; i < FALLBACK_CODES.length; i++) {
      if (byCode[FALLBACK_CODES[i]]) return FALLBACK_CODES[i];
    }
    return markets.length ? markets[0].code : null;
  }

  function fail(msg) {
    els.resultValue.textContent = '—';
    els.resultNote.textContent = msg || 'Could not load live prices. Please try again shortly.';
  }

  async function init() {
    els = {
      country: $('fsc-country'),
      baseline: $('fsc-baseline'),
      currentPrice: $('fsc-current-price'),
      currentDelta: $('fsc-current-delta'),
      currentAsof: $('fsc-current-asof'),
      modelPeg: $('fsc-model-peg'),
      modelPass: $('fsc-model-pass'),
      pegParams: $('fsc-peg-params'),
      pegLabel: $('fsc-peg-label'),
      step: $('fsc-step'),
      pct: $('fsc-pct'),
      resultValue: $('fsc-result-value'),
      resultNote: $('fsc-result-note'),
      share: $('fsc-share'),
      copied: $('fsc-copied'),
    };
    if (!els.country || !els.resultValue) return;

    readUrl();

    var geoCode = null;
    var data = null;
    try {
      var results = await Promise.all([
        fetch(DATA_URL, { headers: { accept: 'application/json' } })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; }),
        fetch(GEO_URL, { headers: { accept: 'application/json' } })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; }),
      ]);
      data = results[0];
      if (results[1] && results[1].country_code) geoCode = String(results[1].country_code).toUpperCase();
    } catch (_) {}

    markets = data ? normalizeStatic(data) : null;
    if (!markets || !markets.length) markets = await loadFromApi();
    if (!markets || !markets.length) { fail('No diesel prices available right now.'); return; }
    markets.sort(function (a, b) { return a.name.localeCompare(b.name); });

    if (!markets.length) { fail('No diesel prices available right now.'); return; }
    markets.forEach(function (mk) { byCode[mk.code] = mk; });

    if (!state.code || !byCode[state.code]) state.code = pickDefaultCode(geoCode);
    ensureBaseline();

    populateCountries();
    syncInputsFromState();
    wire();
    render();
    writeUrl();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
