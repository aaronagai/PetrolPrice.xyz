/**
 * Time machine — the market table as it stood on a chosen past date.
 *
 * Own route (/time-machine) and own entry in the nav menu. Reads the same parsed
 * series the dashboard table does (window.homeGetDataCache), so it costs no extra
 * fetch and inherits every per-market schema quirk already handled upstream.
 *
 * Two rules this surface exists to keep honest:
 *
 * 1. Prices are shown in each market's OWN currency, never converted. The FX we
 *    hold is today's rate only (the Currency sheet has no date column), so
 *    converting a 2016 local price would silently attribute a decade of currency
 *    movement to the fuel price. That also means rows are NOT comparable across
 *    markets, so this table never ranks by price — it sorts by name.
 *
 * 2. History is monthly-ish and uneven (median market ~13 readings/year; some have
 *    fewer than one). A chosen date usually has no reading, so we resolve to the
 *    most recent reading at or before it and always print that reading's real date
 *    and age. A carried-forward figure must never look like a live quote.
 */
(function () {
  const ROUTE = '/time-machine';
  const MIN_DATE = '2016-01-01'; /* median market starts here; earlier is empty but for Macau/Greece */
  const MS_DAY = 86400000;

  let mounted = false;
  let asOf = null; /* 'YYYY-MM-DD' */
  let preset = 'mid';
  let renderSeq = 0;

  const el = (id) => document.getElementById(id);

  function todayIso() {
    const d = new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
  }

  function isoToMs(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return NaN;
    /* End of the chosen day: a reading published that day counts as known. */
    return Date.UTC(+m[1], +m[2] - 1, +m[3], 23, 59, 59, 999);
  }

  function fmtDate(ms) {
    if (!Number.isFinite(ms)) return '—';
    try {
      return new Date(ms).toLocaleDateString(undefined, {
        year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
      });
    } catch (_) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }

  /** Plain-language gap between the reading and the date asked for. */
  function ageLabel(readingMs, askedMs) {
    if (!Number.isFinite(readingMs) || !Number.isFinite(askedMs)) return '';
    const days = Math.max(0, Math.round((askedMs - readingMs) / MS_DAY));
    if (days <= 0) return 'on the day';
    if (days === 1) return '1 day earlier';
    if (days < 31) return days + ' days earlier';
    const months = Math.round(days / 30);
    if (months < 24) return months + (months === 1 ? ' month earlier' : ' months earlier');
    return Math.round(days / 365) + ' years earlier';
  }

  /**
   * Rows for one market, trimmed to what was published by `cutMs`.
   * Returns null when this market had nothing to say by then.
   */
  function sliceSeries(series, cutMs) {
    if (!Array.isArray(series) || !series.length) return null;
    const out = [];
    for (let i = 0; i < series.length; i++) {
      const ms = parseRowDateMs(series[i].date);
      if (Number.isFinite(ms) && ms <= cutMs) out.push(series[i]);
    }
    return out.length ? out : null;
  }

  /** The market's own dimension (region/state/provider), used to dedupe like the table does. */
  function regionTag(r) {
    return (
      r.myRegion || r.sgProvider || r.hkProvider || r.idCity || r.laProvince ||
      r.mmRegion || r.vnArea || r.inRegion || r.usState || r.caProvince ||
      r.mxState || r.auState || r.nzRegion || ''
    );
  }

  function buildRows(cutMs) {
    const cache = typeof window.homeGetDataCache === 'function' ? window.homeGetDataCache() : null;
    if (!cache || !cache.list) return null;
    const { list, caches } = cache;
    const seen = new Set();
    const out = [];

    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      let series;
      try {
        series = homeFilterSeries(row, caches);
      } catch (_) {
        continue;
      }
      const sliced = sliceSeries(series, cutMs);
      if (!sliced) continue;

      let meta;
      try {
        meta = homeBestFuelMetaForRow(row, preset, sliced, true);
      } catch (_) {
        continue;
      }
      if (!meta || !meta.key || meta.key === '__none__') continue;

      /* Last actual reading for this grade at or before the date. */
      let val = null;
      let readingMs = NaN;
      for (let k = sliced.length - 1; k >= 0; k--) {
        const v = asNum(sliced[k][meta.key]);
        if (v != null && Number.isFinite(v)) {
          val = v;
          readingMs = parseRowDateMs(sliced[k].date);
          break;
        }
      }
      if (val == null || !Number.isFinite(readingMs)) continue;

      const key = row.countryId + '|' + regionTag(row) + '|' + meta.key;
      if (seen.has(key)) continue;
      seen.add(key);

      const parts = homeRowDisplayParts(row);
      /* fmtPerL, not homeFormatSpot: the latter applies the user's display
         currency at today's rate, which is exactly what must not happen here. */
      let price;
      try {
        price = fmtPerL(meta.sym, val, Number.isFinite(meta.dec) ? meta.dec : 2, row.countryId);
      } catch (_) {
        price = meta.sym + ' ' + val;
      }

      out.push({
        country: parts.country || '',
        region: parts.region || '',
        price: price,
        readingMs: readingMs,
      });
    }

    /* Name order, deliberately. Different currencies cannot be ranked by price. */
    out.sort((a, b) =>
      (a.country + ' ' + a.region).localeCompare(b.country + ' ' + b.region, undefined, { sensitivity: 'base' })
    );
    return out;
  }

  function render() {
    const body = el('app-tm-tbody');
    const status = el('app-tm-status');
    if (!body) return;
    const seq = ++renderSeq;
    const askedMs = isoToMs(asOf);

    body.innerHTML = '';
    if (status) status.textContent = 'Reading history…';

    /* Yield once so the status paints before the synchronous scan. */
    setTimeout(function () {
      if (seq !== renderSeq) return;
      const rows = buildRows(askedMs);

      if (rows == null) {
        if (status) status.textContent = 'Prices are still loading — open the dashboard first, then come back.';
        return;
      }
      if (!rows.length) {
        if (status) status.textContent = 'No market had published this grade by ' + fmtDate(askedMs) + '.';
        return;
      }

      const frag = document.createDocumentFragment();
      for (const r of rows) {
        const tr = document.createElement('tr');
        tr.className = 'app-tm-tr';

        const tdM = document.createElement('td');
        tdM.className = 'app-tm-td app-tm-td-market';
        const nm = document.createElement('span');
        nm.className = 'app-tm-market';
        nm.textContent = r.country;
        tdM.appendChild(nm);
        if (r.region) {
          const rg = document.createElement('span');
          rg.className = 'app-tm-region';
          rg.textContent = r.region;
          tdM.appendChild(rg);
        }

        const tdP = document.createElement('td');
        tdP.className = 'app-tm-td app-tm-td-price';
        const pv = document.createElement('span');
        pv.className = 'app-tm-price';
        pv.textContent = r.price;
        tdP.appendChild(pv);

        const tdD = document.createElement('td');
        tdD.className = 'app-tm-td app-tm-td-when';
        const dv = document.createElement('span');
        dv.className = 'app-tm-when';
        dv.textContent = fmtDate(r.readingMs);
        tdD.appendChild(dv);
        const av = document.createElement('span');
        av.className = 'app-tm-age';
        av.textContent = ageLabel(r.readingMs, askedMs);
        tdD.appendChild(av);

        tr.appendChild(tdM);
        tr.appendChild(tdP);
        tr.appendChild(tdD);
        frag.appendChild(tr);
      }
      if (seq !== renderSeq) return;
      body.appendChild(frag);
      if (status) {
        status.textContent =
          rows.length + ' markets · prices as known on ' + fmtDate(askedMs) + ' · each in its own currency';
      }
    }, 0);
  }

  function open(pushUrl) {
    const view = el('app-time-machine');
    if (!view) return;
    if (!asOf) asOf = todayIso();
    const dateInput = el('app-tm-date');
    if (dateInput) {
      dateInput.value = asOf;
      dateInput.min = MIN_DATE;
      dateInput.max = todayIso();
    }
    const sel = el('app-tm-fuel');
    if (sel) sel.value = preset;

    try {
      if (typeof window.__appCloseNavMenu === 'function') window.__appCloseNavMenu({ instant: true });
    } catch (_) {}

    view.hidden = false;
    view.setAttribute('aria-hidden', 'false');
    document.body.classList.add('app-tm-open');
    if (pushUrl !== false) {
      try {
        const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
        if (cur !== ROUTE) window.history.pushState({ appView: ROUTE }, '', ROUTE);
      } catch (_) {}
    }
    render();
  }

  function close(replaceUrl) {
    const view = el('app-time-machine');
    if (!view || view.hidden) return;
    view.hidden = true;
    view.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('app-tm-open');
    if (replaceUrl !== false) {
      try {
        const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
        if (cur === ROUTE) window.history.replaceState({}, '', '/');
      } catch (_) {}
    }
  }

  function mount() {
    if (mounted) return;
    mounted = true;

    /* The menu button is bound in app-nav-menu.js, which owns every menu row and
       already knows how to reach this page from another host. It calls
       __appOpenTimeMachine below. */
    const backBtn = el('app-tm-close');
    if (backBtn) backBtn.addEventListener('click', function () { close(true); });

    const dateInput = el('app-tm-date');
    if (dateInput) {
      dateInput.addEventListener('change', function () {
        const v = String(dateInput.value || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
        asOf = v;
        render();
      });
    }

    const sel = el('app-tm-fuel');
    if (sel) {
      sel.addEventListener('change', function () {
        preset = String(sel.value || 'mid');
        render();
      });
    }

    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      const view = el('app-time-machine');
      if (view && !view.hidden) { ev.preventDefault(); close(true); }
    });

    window.addEventListener('popstate', function () {
      const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
      if (cur === ROUTE) open(false);
      else close(false);
    });

    /* Direct hit / refresh on /time-machine. */
    try {
      const cur = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
      if (cur === ROUTE) open(false);
    } catch (_) {}
  }

  window.__appOpenTimeMachine = function () { open(true); };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})();
