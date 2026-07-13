/**
 * Walk-forward backtest of next-price forecast models → assets/forecast-model.json
 *
 * v3. For every country × canonical fuel (RON95 / RON97 / diesel) with enough
 * history, candidates predict each of the newest ≤100 publishes using only
 * data available before that publish:
 *
 *   naive     — last price carries forward (the bar every model must beat)
 *   trend     — the damped weighted linear trend the app shipped originally
 *   crude     — pass-through in the market's OWN currency: pump %Δ = β ×
 *               lagged %Δ of (Brent × USD→local FX). FX comes from the ECB
 *               (Frankfurter, 30 currencies); uncovered currencies fall back
 *               to fx≡1, i.e. plain USD Brent. Lag ∈ {0,7,14} picked on the
 *               training slice; β by OLS through the origin, expanding-window
 *               refits during scoring (no lookahead).
 *   crudeAsym — "rockets & feathers": separate β↑/β↓ for rising vs falling
 *               crude (retail prices famously rise faster than they fall).
 *               Needs ≥10 training samples per side.
 *   step      — for administered prices that hold flat then jump: predict a
 *               change only when |crude drift since the last pump change|
 *               exceeds a threshold θ (fit on the training slice); size is
 *               the median historical step, direction follows the drift.
 *
 * A model entry is emitted ONLY where the champion beats naive on direction
 * hit-rate by ≥ GATE_PTS (plus economic sanity on β). Entries carry p10/p90
 * signed relative-error quantiles from the walk-forward so the client can draw
 * an honest uncertainty band. No entry → the app behaves as before; the
 * badge's absence is the honest signal.
 *
 * Series come through api/_lib/v1-common.js (`normalizedSheetRows` +
 * `historyCountrySeries`) — exactly the parsing/aggregation the public API
 * uses. On every successful build this script also rewrites the edge
 * functions' fallback snapshots (api/_lib/brent-snapshot.js, fx-snapshot.js).
 *
 * Conventions match build-market-pages.mjs: live fetches with committed
 * fallbacks, --dry-run, and NEVER fails the build.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COUNTRIES,
  normalizedSheetRows,
  normalizedMyRows,
  historyCountrySeries,
} from '../api/_lib/v1-common.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'forecast-model.json');
const BUNDLE_SNAPSHOT = path.join(ROOT, 'data', 'prices-snapshot.json');
const ORIGIN = process.env.PPX_ORIGIN || 'https://petrolprice.xyz';
const BUNDLE_URL = process.env.PPX_BUNDLE_URL || `${ORIGIN}/api/home-bundle`;
const FRED_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILBRENTEU';
const FX_BASE = 'https://api.frankfurter.dev/v1';

const DRY = process.argv.includes('--dry-run');
const VERBOSE = process.argv.includes('--verbose');

const DAY = 86400000;
const CANON_KEYS = ['RON95', 'RON97', 'diesel'];
const MIN_OBS = 24;
const EVAL_MAX = 100;
const LAGS = [0, 7, 14];
const GATE_PTS = 0.05;
const CAP_FRAC = 0.08;
const ASYM_MIN_SIDE = 10;   // training samples needed per sign for β↑/β↓
const FX_CLIENT_DAYS = 120; // recent window shipped to the client via the API

/* ---------------------------------------------------------------- data --- */

async function loadBundle() {
  try {
    const res = await fetch(BUNDLE_URL, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bundle = await res.json();
    if (!bundle || !bundle.sheets) throw new Error('bundle has no sheets');
    console.log(`  bundle: fetched from ${BUNDLE_URL}`);
    return bundle;
  } catch (err) {
    console.warn(`  bundle: live fetch failed (${err.message}); using snapshot`);
    return JSON.parse(fs.readFileSync(BUNDLE_SNAPSHOT, 'utf8'));
  }
}

async function loadBrent() {
  try {
    const res = await fetch(FRED_URL, { headers: { accept: 'text/csv' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const lines = (await res.text()).trim().split('\n').slice(1);
    const series = [];
    for (const ln of lines) {
      const comma = ln.indexOf(',');
      const date = ln.slice(0, comma);
      const v = parseFloat(ln.slice(comma + 1));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(v) || v <= 0) continue;
      series.push([Date.parse(date), v]);
    }
    if (series.length < 500) throw new Error('suspiciously short');
    console.log(`  brent: ${series.length} points from FRED`);
    refreshBrentSnapshot(series);
    return series;
  } catch (err) {
    console.warn(`  brent: FRED failed (${err.message}); using snapshot`);
    const snap = (await import('../api/_lib/brent-snapshot.js')).default;
    return snap.series.map(([d, v]) => [Date.parse(d), v]);
  }
}

/** Daily USD→local rates for every supported currency we evaluate. */
async function loadFx(currencies) {
  const wanted = [...new Set(currencies)].filter((c) => c && c !== 'USD');
  try {
    const supRes = await fetch(`${FX_BASE}/currencies`);
    if (!supRes.ok) throw new Error(`currencies HTTP ${supRes.status}`);
    const supported = Object.keys(await supRes.json());
    const symbols = wanted.filter((c) => supported.includes(c));
    if (!symbols.length) return {};
    const from = '2017-01-01';
    const res = await fetch(`${FX_BASE}/${from}..?base=USD&symbols=${symbols.join(',')}`);
    if (!res.ok) throw new Error(`range HTTP ${res.status}`);
    const body = await res.json();
    const out = {};
    for (const sym of symbols) out[sym] = [];
    const dates = Object.keys(body.rates || {}).sort();
    for (const d of dates) {
      const t = Date.parse(d);
      for (const sym of symbols) {
        const v = body.rates[d][sym];
        if (Number.isFinite(v) && v > 0) out[sym].push([t, v]);
      }
    }
    console.log(`  fx: ${symbols.length} currencies × ~${dates.length} days from ECB/Frankfurter`);
    return out;
  } catch (err) {
    console.warn(`  fx: Frankfurter failed (${err.message}); trying snapshot`);
    try {
      const snap = (await import('../api/_lib/fx-snapshot.js')).default;
      const out = {};
      for (const [ccy, series] of Object.entries(snap.fx || {})) {
        out[ccy] = series.map(([d, v]) => [Date.parse(d), v]);
      }
      return out;
    } catch (_) {
      return {};
    }
  }
}

/**
 * Brent re-priced into a local currency: for each Brent day, multiply by the
 * latest FX rate at-or-before it (forward-fill). ccy without FX → Brent as-is
 * (fx≡1), which is exactly the v2 USD behaviour.
 */
function buildLocalCrude(brent, fxSeries) {
  if (!fxSeries || !fxSeries.length) return brent;
  const out = [];
  let j = 0;
  let rate = null;
  for (const [t, usd] of brent) {
    while (j < fxSeries.length && fxSeries[j][0] <= t) rate = fxSeries[j++][1];
    if (rate != null) out.push([t, usd * rate]);
  }
  return out.length >= 100 ? out : brent;
}

/* ------------------------------------------------------------ snapshots --- */

function writeSnapshotModule(file, header, payload) {
  const js =
    '/**\n * ' + header + '\n * REGENERATED by scripts/backtest-forecast.mjs on every successful build;\n' +
    ' * do not edit. Plain JS module (not a JSON import): import attributes are\n' +
    ' * not supported by every edge bundler, and a failed function build fails\n' +
    ' * the whole deployment.\n */\nexport default ' + JSON.stringify(payload) + ';\n';
  fs.writeFileSync(file, js);
}

function refreshBrentSnapshot(seriesMs) {
  if (DRY) return;
  try {
    const cutoff = Date.now() - 3 * 365.25 * DAY;
    const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
    const slice = seriesMs.filter(([ms]) => ms >= cutoff).map(([ms, v]) => [iso(ms), v]);
    if (slice.length < 100) return;
    writeSnapshotModule(
      path.join(ROOT, 'api', '_lib', 'brent-snapshot.js'),
      'Break-glass Brent snapshot for /api/v1/brent.',
      { updated_at: slice[slice.length - 1][0], source: 'FRED DCOILBRENTEU', series: slice },
    );
    console.log(`  brent: snapshot refreshed (${slice[slice.length - 1][0]})`);
  } catch (err) {
    console.warn(`  brent: snapshot refresh skipped (${err.message})`);
  }
}

function refreshFxSnapshot(fxAll, usedCcys) {
  if (DRY) return;
  try {
    const cutoff = Date.now() - FX_CLIENT_DAYS * DAY;
    const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
    const fx = {};
    let latest = null;
    for (const ccy of usedCcys) {
      const s = fxAll[ccy];
      if (!s || !s.length) continue;
      fx[ccy] = s.filter(([ms]) => ms >= cutoff).map(([ms, v]) => [iso(ms), v]);
      const last = fx[ccy][fx[ccy].length - 1];
      if (last && (!latest || last[0] > latest)) latest = last[0];
    }
    writeSnapshotModule(
      path.join(ROOT, 'api', '_lib', 'fx-snapshot.js'),
      'Break-glass USD→local FX snapshot for /api/v1/brent (ECB via Frankfurter).',
      { updated_at: latest, source: 'ECB/Frankfurter', fx },
    );
    console.log(`  fx: snapshot refreshed (${Object.keys(fx).length} currencies)`);
  } catch (err) {
    console.warn(`  fx: snapshot refresh skipped (${err.message})`);
  }
}

/* -------------------------------------------------------------- helpers --- */

function median(nums) {
  if (!nums.length) return NaN;
  const s = nums.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function cadenceDays(obs, i) {
  const gaps = [];
  for (let j = Math.max(1, i - 4); j <= i - 1; j++) {
    const d = (obs[j][0] - obs[j - 1][0]) / DAY;
    if (d > 0) gaps.push(d);
  }
  if (gaps.length < 2) return null;
  return Math.max(1, median(gaps));
}

/** Latest [ms, value] at-or-before t (≤16d back — mirrors the client). */
function seriesAt(series, t) {
  let lo = 0, hi = series.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (ans === -1) return null;
  if (t - series[ans][0] > 16 * DAY) return null;
  return series[ans];
}

/** Log crude move over one cadence window, end-anchored at available data. */
function crudeSignal(local, publishMs, lagDays, cadDays) {
  const end = seriesAt(local, publishMs - lagDays * DAY);
  const start = end ? seriesAt(local, end[0] - cadDays * DAY) : null;
  if (!end || !start || start[1] <= 0) return null;
  return Math.log(end[1] / start[1]);
}

/** Log crude drift between two publish timestamps (for the step model). */
function crudeDrift(local, fromMs, toMs, lagDays) {
  const end = seriesAt(local, toMs - lagDays * DAY);
  const start = end ? seriesAt(local, fromMs - lagDays * DAY) : null;
  if (!end || !start || start[1] <= 0) return null;
  return Math.log(end[1] / start[1]);
}

/* --------------------------------------------------------------- models --- */

function predictTrend(obs, i) {
  const lastMs = obs[i - 1][0];
  const lastVal = obs[i - 1][1];
  const cad = cadenceDays(obs, i);
  if (cad == null || cad > 45) return lastVal;
  const windowMs = 8 * cad * DAY;
  const pts = obs.slice(Math.max(0, i - 6), i).filter((o) => lastMs - o[0] <= windowMs);
  let sw = 0, sx = 0, sy = 0;
  pts.forEach(([t, v], j) => {
    const w = j + 1;
    sw += w; sx += w * ((t - lastMs) / DAY); sy += w * v;
  });
  const mx = sx / sw, my = sy / sw;
  let num = 0, den = 0;
  pts.forEach(([t, v], j) => {
    const w = j + 1;
    const dx = (t - lastMs) / DAY - mx;
    num += w * dx * (v - my);
    den += w * dx * dx;
  });
  const slope = den > 1e-9 ? num / den : 0;
  const raw = lastVal + 0.6 * slope * ((obs[i][0] - lastMs) / DAY);
  const cap = CAP_FRAC * Math.abs(lastVal);
  const v = Math.max(lastVal - cap, Math.min(lastVal + cap, raw));
  return Number.isFinite(v) && v > 0 ? v : lastVal;
}

/** OLS through origin; asym=true fits x>0 / x<0 separately. */
function fitBeta(obs, local, lagDays, from, to, asym) {
  const acc = { up: { sxy: 0, sxx: 0, n: 0 }, dn: { sxy: 0, sxx: 0, n: 0 } };
  for (let i = Math.max(1, from); i < to; i++) {
    const cad = cadenceDays(obs, i);
    if (cad == null) continue;
    const x = crudeSignal(local, obs[i][0], lagDays, cad);
    if (x == null) continue;
    const y = Math.log(obs[i][1] / obs[i - 1][1]);
    if (!Number.isFinite(y)) continue;
    const side = x >= 0 ? acc.up : acc.dn;
    side.sxy += x * y; side.sxx += x * x; side.n++;
  }
  if (!asym) {
    const sxy = acc.up.sxy + acc.dn.sxy;
    const sxx = acc.up.sxx + acc.dn.sxx;
    const n = acc.up.n + acc.dn.n;
    if (n < 12 || sxx < 1e-9) return null;
    return { beta: sxy / sxx, n };
  }
  if (acc.up.n < ASYM_MIN_SIDE || acc.dn.n < ASYM_MIN_SIDE) return null;
  if (acc.up.sxx < 1e-9 || acc.dn.sxx < 1e-9) return null;
  return {
    betaUp: acc.up.sxy / acc.up.sxx,
    betaDn: acc.dn.sxy / acc.dn.sxx,
    n: acc.up.n + acc.dn.n,
  };
}

function applyCap(lastVal, raw) {
  const cap = CAP_FRAC * Math.abs(lastVal);
  const v = Math.max(lastVal - cap, Math.min(lastVal + cap, raw));
  return Number.isFinite(v) && v > 0 ? v : lastVal;
}

function predictCrude(obs, i, local, beta, lagDays) {
  const lastVal = obs[i - 1][1];
  const cad = cadenceDays(obs, i);
  if (cad == null) return lastVal;
  const x = crudeSignal(local, obs[i][0], lagDays, cad);
  if (x == null) return lastVal;
  return applyCap(lastVal, lastVal * Math.exp(beta * x));
}

function predictCrudeAsym(obs, i, local, fitA, lagDays) {
  const lastVal = obs[i - 1][1];
  const cad = cadenceDays(obs, i);
  if (cad == null) return lastVal;
  const x = crudeSignal(local, obs[i][0], lagDays, cad);
  if (x == null) return lastVal;
  const beta = x >= 0 ? fitA.betaUp : fitA.betaDn;
  return applyCap(lastVal, lastVal * Math.exp(beta * x));
}

/** up/down/flat with a tolerance of max(half display tick, 0.1%). */
function dirClass(prev, next) {
  const tol = Math.max(0.005, 0.001 * Math.abs(prev));
  const d = next - prev;
  if (Math.abs(d) <= tol) return 0;
  return d > 0 ? 1 : -1;
}

/** Index of the last real change strictly before i (or 0). */
function lastChangeIdx(obs, i) {
  for (let j = i - 1; j >= 1; j--) {
    if (dirClass(obs[j - 1][1], obs[j][1]) !== 0) return j;
  }
  return 0;
}

/** Fit the step model's θ + step size on the training slice. */
function fitStep(obs, local, lagDays, from, to) {
  const sizes = [];
  for (let i = Math.max(1, from); i < to; i++) {
    const rel = Math.abs(obs[i][1] / obs[i - 1][1] - 1);
    if (dirClass(obs[i - 1][1], obs[i][1]) !== 0) sizes.push(rel);
  }
  if (sizes.length < 4) return null;
  const size = Math.min(CAP_FRAC, median(sizes));

  let best = null;
  for (const theta of [0.02, 0.04, 0.06, 0.09, 0.13]) {
    let hit = 0, m = 0;
    for (let i = Math.max(2, from); i < to; i++) {
      const li = lastChangeIdx(obs, i);
      const drift = crudeDrift(local, obs[li][0], obs[i][0], lagDays);
      if (drift == null) continue;
      const fire = Math.abs(drift) > theta;
      const pred = fire ? obs[i - 1][1] * (1 + Math.sign(drift) * size) : obs[i - 1][1];
      if (dirClass(obs[i - 1][1], pred) === dirClass(obs[i - 1][1], obs[i][1])) hit++;
      m++;
    }
    if (m >= 10 && (!best || hit / m > best.hit)) best = { theta, size, hit: hit / m };
  }
  return best ? { theta: best.theta, size } : null;
}

function predictStep(obs, i, local, params, lagDays) {
  const prev = obs[i - 1][1];
  const li = lastChangeIdx(obs, i);
  const drift = crudeDrift(local, obs[li][0], obs[i][0], lagDays);
  if (drift == null || Math.abs(drift) <= params.theta) return prev;
  return applyCap(prev, prev * (1 + Math.sign(drift) * params.size));
}

/* -------------------------------------------------------------- scoring --- */

function evaluate(obs, local) {
  const n = obs.length;
  if (n < MIN_OBS) return null;

  const trainEnd = Math.floor(n * 0.6);

  // Lag chosen once, on the training slice, from the symmetric crude fit.
  let bestLag = null, bestSse = Infinity;
  for (const lag of LAGS) {
    const fit = fitBeta(obs, local, lag, 1, trainEnd, false);
    if (!fit) continue;
    let sse = 0, m = 0;
    for (let i = Math.max(1, trainEnd - 40); i < trainEnd; i++) {
      const cad = cadenceDays(obs, i);
      if (cad == null) continue;
      const x = crudeSignal(local, obs[i][0], lag, cad);
      if (x == null) continue;
      const e = Math.log(obs[i][1] / obs[i - 1][1]) - fit.beta * x;
      sse += e * e; m++;
    }
    if (m >= 8 && sse / m < bestSse) { bestSse = sse / m; bestLag = lag; }
  }

  const stepParams = bestLag != null ? fitStep(obs, local, bestLag, 1, trainEnd) : null;

  const start = Math.max(trainEnd, n - EVAL_MAX, 8);
  const models = ['trend', 'crude', 'crudeAsym', 'step'];
  const score = { naive: { hit: 0 } };
  const errs = {};
  for (const m of models) { score[m] = { hit: 0 }; errs[m] = []; }
  let scored = 0;

  for (let i = start; i < n; i++) {
    const prev = obs[i - 1][1];
    const actual = obs[i][1];
    const actualDir = dirClass(prev, actual);
    if (actualDir === 0) score.naive.hit++;

    const preds = { trend: predictTrend(obs, i) };
    if (bestLag != null) {
      const fitS = fitBeta(obs, local, bestLag, 1, i, false);
      preds.crude = fitS ? predictCrude(obs, i, local, fitS.beta, bestLag) : prev;
      const fitA = fitBeta(obs, local, bestLag, 1, i, true);
      preds.crudeAsym = fitA ? predictCrudeAsym(obs, i, local, fitA, bestLag) : prev;
      preds.step = stepParams ? predictStep(obs, i, local, stepParams, bestLag) : prev;
    } else {
      preds.crude = prev; preds.crudeAsym = prev; preds.step = prev;
    }

    for (const m of models) {
      if (dirClass(prev, preds[m]) === actualDir) score[m].hit++;
      errs[m].push((preds[m] - actual) / Math.max(1e-9, actual));
    }
    scored++;
  }
  if (scored < 12) return null;

  const finalSym = bestLag != null ? fitBeta(obs, local, bestLag, 1, n, false) : null;
  const finalAsym = bestLag != null ? fitBeta(obs, local, bestLag, 1, n, true) : null;

  const hits = {};
  for (const m of models) hits[m] = score[m].hit / scored;
  return {
    scored,
    naiveHit: score.naive.hit / scored,
    hits,
    errs,
    lagDays: bestLag,
    beta: finalSym ? finalSym.beta : null,
    betaUp: finalAsym ? finalAsym.betaUp : null,
    betaDn: finalAsym ? finalAsym.betaDn : null,
    stepParams,
  };
}

const saneBeta = (b) => b != null && b > 0 && b <= 1.5;

/** Champion under the gate + sanity rules; ties go to the simpler model. */
function chooseChampion(res) {
  const gate = res.naiveHit + GATE_PTS;
  const candidates = [];
  if (saneBeta(res.beta)) candidates.push(['crude', res.hits.crude]);
  if (saneBeta(res.betaUp) && saneBeta(res.betaDn)) candidates.push(['crudeAsym', res.hits.crudeAsym]);
  if (res.stepParams) candidates.push(['step', res.hits.step]);
  candidates.push(['trend', res.hits.trend]);
  let best = null;
  for (const [m, hit] of candidates) {
    if (hit < gate) continue;
    if (!best || hit > best[1] + 1e-9) best = [m, hit];
  }
  return best;
}

function errsSorted(arr) {
  return (arr || []).slice().sort((a, b) => a - b);
}

/* ---------------------------------------------------------------- main --- */

async function main() {
  console.log('backtest-forecast v3:');
  const bundle = await loadBundle();
  const brent = await loadBrent();
  const fxAll = await loadFx(COUNTRIES.map((c) => c.currency));

  const localByCcy = new Map();
  const localFor = (ccy) => {
    if (!localByCcy.has(ccy)) localByCcy.set(ccy, buildLocalCrude(brent, fxAll[ccy]));
    return localByCcy.get(ccy);
  };

  const entries = {};
  const report = [];
  const usedCcys = new Set();

  for (const country of COUNTRIES) {
    let rows;
    try {
      if (country.source === 'my-fuel') {
        const raw = bundle.my;
        rows = normalizedMyRows(country, typeof raw === 'string' ? JSON.parse(raw) : raw);
      } else {
        const csv = bundle.sheets ? bundle.sheets[country.sheet] : null;
        if (typeof csv !== 'string' || !csv) continue;
        rows = normalizedSheetRows(country, csv);
      }
    } catch (_) { continue; }

    const fxCcy = fxAll[country.currency] ? country.currency : null;
    const local = localFor(fxCcy || 'USD');

    for (const canon of CANON_KEYS) {
      let res = null;
      try {
        res = evaluate(historyCountrySeries(country, rows, canon), local);
      } catch (_) { continue; }
      if (!res) continue;

      const champ = chooseChampion(res);
      report.push({
        key: `${country.iso2}|${canon}`,
        n: res.scored,
        naive: +(res.naiveHit * 100).toFixed(1),
        trend: +(res.hits.trend * 100).toFixed(1),
        crude: +(res.hits.crude * 100).toFixed(1),
        asym: +(res.hits.crudeAsym * 100).toFixed(1),
        step: +(res.hits.step * 100).toFixed(1),
        champion: champ ? champ[0] : '—',
      });
      if (!champ) continue;

      const [model, hit] = champ;
      const sortedErrs = errsSorted(res.errs[model]);
      const entry = {
        model,
        dirHit: +hit.toFixed(3),
        n: res.scored,
        lagDays: res.lagDays,
        q10: +quantile(sortedErrs, 0.1).toFixed(4),
        q90: +quantile(sortedErrs, 0.9).toFixed(4),
      };
      if (fxCcy) entry.ccy = fxCcy;
      if (model === 'crude') entry.beta = +res.beta.toFixed(4);
      if (model === 'crudeAsym') {
        entry.betaUp = +res.betaUp.toFixed(4);
        entry.betaDn = +res.betaDn.toFixed(4);
      }
      if (model === 'step') {
        entry.theta = res.stepParams.theta;
        entry.size = +res.stepParams.size.toFixed(4);
      }
      entries[`${country.iso2}|${canon}`] = entry;
      if (fxCcy && model !== 'trend') usedCcys.add(fxCcy);
    }
  }

  refreshFxSnapshot(fxAll, usedCcys);

  report.sort((a, b) => Math.max(b.crude, b.asym, b.step) - Math.max(a.crude, a.asym, a.step));
  const shown = VERBOSE ? report : report.slice(0, 25);
  console.log('  key            n  naive  trend  crude   asym   step  champion');
  for (const r of shown) {
    console.log(
      `  ${r.key.padEnd(13)}${String(r.n).padStart(3)}  ${String(r.naive).padStart(5)}  ${String(r.trend).padStart(5)}  ${String(r.crude).padStart(5)}  ${String(r.asym).padStart(5)}  ${String(r.step).padStart(5)}  ${r.champion}`,
    );
  }
  const byModel = {};
  for (const e of Object.values(entries)) byModel[e.model] = (byModel[e.model] || 0) + 1;
  console.log(`  evaluated ${report.length} series → ${Object.keys(entries).length} entries`, byModel);

  if (DRY) { console.log('  --dry-run: not writing'); return; }
  fs.writeFileSync(OUT, JSON.stringify({
    generated_at: new Date().toISOString().slice(0, 10),
    gate_pts: GATE_PTS,
    entries,
  }));
  console.log(`  wrote ${OUT}`);
}

main().catch((err) => {
  console.warn(`backtest-forecast: FAILED (${err.message}); keeping previous forecast-model.json`);
  if (!fs.existsSync(OUT)) {
    try { fs.writeFileSync(OUT, JSON.stringify({ generated_at: null, entries: {} })); } catch (_) {}
  }
  process.exitCode = 0;
});
