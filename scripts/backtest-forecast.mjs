/**
 * Walk-forward backtest of next-price forecast models → assets/forecast-model.json
 *
 * For every country × canonical fuel (RON95 / RON97 / diesel) with enough
 * history, three candidates predict each of the newest ≤100 publishes using
 * only data available before that publish:
 *
 *   naive  — last price carries forward (the bar to beat)
 *   trend  — the damped weighted linear trend the app ships today
 *            (port of forecastNextPricePoint's maths in assets/utils.js)
 *   crude  — pass-through: pump %Δ = β × lagged Brent %Δ, with β fitted by
 *            OLS through the origin on the training slice only and the lag
 *            (0/7/14 days) picked on the first 60% of the sample
 *
 * A model entry is emitted ONLY where the champion beats naive on direction
 * hit-rate by ≥ GATE_PTS — the client changes behaviour solely for `crude`
 * entries and shows the accuracy badge for any entry. No entry → the app
 * behaves exactly as before. Absence of a badge is the honest signal.
 *
 * Series come through api/_lib/v1-common.js (`normalizedSheetRows` +
 * `historyCountrySeries`), i.e. exactly the parsing/aggregation the public
 * API uses. Brent comes from FRED with data/brent-snapshot.json as fallback.
 *
 * Conventions match build-market-pages.mjs: fetches the live bundle with the
 * committed snapshot as break-glass fallback, supports --dry-run, and NEVER
 * fails the build — on any error the previous forecast-model.json is kept.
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

const DRY = process.argv.includes('--dry-run');
const VERBOSE = process.argv.includes('--verbose');

const DAY = 86400000;
const CANON_KEYS = ['RON95', 'RON97', 'diesel'];
const MIN_OBS = 24;      // usable publishes before we evaluate at all
const EVAL_MAX = 100;    // newest publishes scored in the walk-forward
const LAGS = [0, 7, 14]; // days between the Brent window's end and the publish
const GATE_PTS = 0.05;   // champion must beat naive direction hit-rate by this
const CAP_FRAC = 0.08;   // same ±8% step cap the client applies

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
    console.log(`  brent: ${series.length} points from FRED (full history)`);
    refreshBrentSnapshot(series);
    return series;
  } catch (err) {
    console.warn(`  brent: FRED failed (${err.message}); using snapshot`);
    const snap = (await import('../api/_lib/brent-snapshot.js')).default;
    return snap.series.map(([d, v]) => [Date.parse(d), v]);
  }
}

/**
 * Keep the edge function's fallback fresh: every successful build rewrites
 * api/_lib/brent-snapshot.js with the newest 3y slice, so even if FRED blocks
 * Vercel's edge egress at runtime (it does, as of 2026-07: the endpoint serves
 * stale:true), the "snapshot" is at most one deploy old instead of frozen.
 */
function refreshBrentSnapshot(seriesMs) {
  if (DRY) return;
  try {
    const cutoff = Date.now() - 3 * 365.25 * DAY;
    const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
    const slice = seriesMs.filter(([ms]) => ms >= cutoff).map(([ms, v]) => [iso(ms), v]);
    if (slice.length < 100) return;
    const payload = {
      updated_at: slice[slice.length - 1][0],
      source: 'FRED DCOILBRENTEU',
      series: slice,
    };
    const js =
      '/**\n * Break-glass Brent snapshot for /api/v1/brent — REGENERATED by\n' +
      ' * scripts/backtest-forecast.mjs on every successful build; do not edit.\n' +
      ' * Plain JS module (not a JSON import): import attributes are not\n' +
      ' * supported by every edge bundler, and a failed function build fails\n' +
      ' * the whole deployment.\n */\nexport default ' + JSON.stringify(payload) + ';\n';
    fs.writeFileSync(path.join(ROOT, 'api', '_lib', 'brent-snapshot.js'), js);
    console.log(`  brent: snapshot refreshed → api/_lib/brent-snapshot.js (${payload.updated_at})`);
  } catch (err) {
    console.warn(`  brent: snapshot refresh skipped (${err.message})`);
  }
}

/** Latest Brent point ([ms, usd]) at-or-before t (looks back ≤16 days —
    mirrors the client so training and serving see the same windows). */
function brentAt(brent, t) {
  let lo = 0, hi = brent.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (brent[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (ans === -1) return null;
  if (t - brent[ans][0] > 16 * DAY) return null;
  return brent[ans];
}

/* -------------------------------------------------------------- models --- */

function median(nums) {
  if (!nums.length) return NaN;
  const s = nums.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Median publish interval (days) of the last few gaps before index i. */
function cadenceDays(obs, i) {
  const gaps = [];
  for (let j = Math.max(1, i - 4); j <= i - 1; j++) {
    const d = (obs[j][0] - obs[j - 1][0]) / DAY;
    if (d > 0) gaps.push(d);
  }
  if (gaps.length < 2) return null;
  return Math.max(1, median(gaps));
}

/** Port of the shipped damped-trend model, predicting obs[i] from obs[<i]. */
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
  const stepDays = (obs[i][0] - lastMs) / DAY;
  const raw = lastVal + 0.6 * slope * stepDays;
  const cap = CAP_FRAC * Math.abs(lastVal);
  const v = Math.max(lastVal - cap, Math.min(lastVal + cap, raw));
  return Number.isFinite(v) && v > 0 ? v : lastVal;
}

/** Log Brent move over one cadence window ending `lag` days before publish t. */
function brentSignal(brent, publishMs, lagDays, cadDays) {
  const end = brentAt(brent, publishMs - lagDays * DAY);
  const start = end ? brentAt(brent, end[0] - cadDays * DAY) : null;
  if (!end || !start || start[1] <= 0) return null;
  return Math.log(end[1] / start[1]);
}

/** OLS-through-origin β on samples (x = brent log move, y = pump log change). */
function fitBeta(obs, brent, lagDays, from, to) {
  let sxy = 0, sxx = 0, n = 0;
  for (let i = Math.max(1, from); i < to; i++) {
    const cad = cadenceDays(obs, i);
    if (cad == null) continue;
    const x = brentSignal(brent, obs[i][0], lagDays, cad);
    if (x == null) continue;
    const y = Math.log(obs[i][1] / obs[i - 1][1]);
    if (!Number.isFinite(y)) continue;
    sxy += x * y; sxx += x * x; n++;
  }
  if (n < 12 || sxx < 1e-9) return null;
  return { beta: sxy / sxx, n };
}

function predictCrude(obs, i, brent, beta, lagDays) {
  const lastVal = obs[i - 1][1];
  const cad = cadenceDays(obs, i);
  if (cad == null) return lastVal;
  const x = brentSignal(brent, obs[i][0], lagDays, cad);
  if (x == null) return lastVal;
  const raw = lastVal * Math.exp(beta * x);
  const cap = CAP_FRAC * Math.abs(lastVal);
  const v = Math.max(lastVal - cap, Math.min(lastVal + cap, raw));
  return Number.isFinite(v) && v > 0 ? v : lastVal;
}

/* ------------------------------------------------------------- scoring --- */

/** up / down / flat with a tolerance of max(one display tick, 0.1%). */
function dirClass(prev, next) {
  const tol = Math.max(0.005, 0.001 * Math.abs(prev));
  const d = next - prev;
  if (Math.abs(d) <= tol) return 0;
  return d > 0 ? 1 : -1;
}

function evaluate(obs, brent) {
  const n = obs.length;
  if (n < MIN_OBS) return null;

  // Choose the crude lag on the first 60% only (never on scored data).
  const trainEnd = Math.floor(n * 0.6);
  let bestLag = null, bestFit = null, bestSse = Infinity;
  for (const lag of LAGS) {
    const fit = fitBeta(obs, brent, lag, 1, trainEnd);
    if (!fit) continue;
    let sse = 0, m = 0;
    for (let i = Math.max(1, trainEnd - 40); i < trainEnd; i++) {
      const cad = cadenceDays(obs, i);
      if (cad == null) continue;
      const x = brentSignal(brent, obs[i][0], lag, cad);
      if (x == null) continue;
      const e = Math.log(obs[i][1] / obs[i - 1][1]) - fit.beta * x;
      sse += e * e; m++;
    }
    if (m >= 8 && sse / m < bestSse) { bestSse = sse / m; bestLag = lag; bestFit = fit; }
  }

  const start = Math.max(trainEnd, n - EVAL_MAX, 8);
  const score = { naive: { hit: 0 }, trend: { hit: 0, mae: 0 }, crude: { hit: 0, mae: 0 } };
  let scored = 0;

  for (let i = start; i < n; i++) {
    const prev = obs[i - 1][1];
    const actual = obs[i][1];
    const actualDir = dirClass(prev, actual);

    // naive predicts "no change"
    if (actualDir === 0) score.naive.hit++;

    const pTrend = predictTrend(obs, i);
    if (dirClass(prev, pTrend) === actualDir) score.trend.hit++;
    score.trend.mae += Math.abs(pTrend - actual) / Math.max(1e-9, actual);

    if (bestLag != null) {
      // β refit on an expanding window ending just before i (walk-forward honest)
      const fit = fitBeta(obs, brent, bestLag, 1, i);
      const pCrude = fit ? predictCrude(obs, i, brent, fit.beta, bestLag) : prev;
      if (dirClass(prev, pCrude) === actualDir) score.crude.hit++;
      score.crude.mae += Math.abs(pCrude - actual) / Math.max(1e-9, actual);
    }

    scored++;
  }
  if (scored < 12) return null;

  const finalFit = bestLag != null ? fitBeta(obs, brent, bestLag, 1, n) : null;
  return {
    scored,
    naiveHit: score.naive.hit / scored,
    trendHit: score.trend.hit / scored,
    trendMae: score.trend.mae / scored,
    crudeHit: bestLag != null ? score.crude.hit / scored : null,
    crudeMae: bestLag != null ? score.crude.mae / scored : null,
    lagDays: bestLag,
    beta: finalFit ? finalFit.beta : null,
  };
}

/* ---------------------------------------------------------------- main --- */

async function main() {
  console.log('backtest-forecast:');
  const [bundle, brent] = await Promise.all([loadBundle(), loadBrent()]);

  const entries = {};
  const report = [];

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
    } catch (_) {
      continue;
    }

    for (const canon of CANON_KEYS) {
      let res = null;
      try {
        const obs = historyCountrySeries(country, rows, canon);
        res = evaluate(obs, brent);
      } catch (_) {
        continue;
      }
      if (!res) continue;

      let champion = null;
      /* Economic sanity: pump follows crude, never opposes it, and pass-through
         can't plausibly exceed ~1.5× per window. A β outside (0, 1.5] is a
         spurious fit (e.g. Mongolia's -0.84 on 23 points) — never ship it. */
      const betaSane = res.beta != null && res.beta > 0 && res.beta <= 1.5;
      if (res.crudeHit != null && betaSane && res.crudeHit >= res.trendHit && res.crudeHit >= res.naiveHit + GATE_PTS) {
        champion = { model: 'crude', beta: +res.beta.toFixed(4), lagDays: res.lagDays, dirHit: +res.crudeHit.toFixed(3), n: res.scored };
      } else if (res.trendHit >= res.naiveHit + GATE_PTS) {
        champion = { model: 'trend', dirHit: +res.trendHit.toFixed(3), n: res.scored };
      }

      report.push({
        key: `${country.iso2}|${canon}`,
        n: res.scored,
        naive: +(res.naiveHit * 100).toFixed(1),
        trend: +(res.trendHit * 100).toFixed(1),
        crude: res.crudeHit != null ? +(res.crudeHit * 100).toFixed(1) : null,
        beta: res.beta != null ? +res.beta.toFixed(3) : null,
        lag: res.lagDays,
        champion: champion ? champion.model : '—',
      });
      if (champion) entries[`${country.iso2}|${canon}`] = champion;
    }
  }

  report.sort((a, b) => (b.crude ?? -1) - (a.crude ?? -1));
  const shown = VERBOSE ? report : report.slice(0, 25);
  console.log('  key            n   naive  trend  crude   beta  lag  champion');
  for (const r of shown) {
    console.log(
      `  ${r.key.padEnd(13)}${String(r.n).padStart(4)}  ${String(r.naive).padStart(5)}  ${String(r.trend).padStart(5)}  ${String(r.crude ?? '—').padStart(5)}  ${String(r.beta ?? '—').padStart(6)}  ${String(r.lag ?? '—').padStart(3)}  ${r.champion}`,
    );
  }
  console.log(`  evaluated ${report.length} series → ${Object.keys(entries).length} qualifying entries`);

  if (DRY) {
    console.log('  --dry-run: not writing assets/forecast-model.json');
    return;
  }
  const out = { generated_at: new Date().toISOString().slice(0, 10), gate_pts: GATE_PTS, entries };
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`  wrote ${OUT} (${Object.keys(entries).length} entries)`);
}

main().catch((err) => {
  // Never fail the build: keep whatever forecast-model.json already exists.
  console.warn(`backtest-forecast: FAILED (${err.message}); keeping previous forecast-model.json`);
  if (!fs.existsSync(OUT)) {
    try { fs.writeFileSync(OUT, JSON.stringify({ generated_at: null, entries: {} })); } catch (_) {}
  }
  process.exitCode = 0;
});
