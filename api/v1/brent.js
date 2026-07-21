/**
 * GET /api/v1/brent — daily Brent crude (USD/bbl, ~3y) plus recent USD→local
 * FX rates for the currencies the forecast model uses.
 *
 * Feeds the crude-led price forecast: the client computes each market's signal
 * from Brent × FX in the market's own currency (see scripts/backtest-forecast.mjs
 * for the fitted parameters). FX covers the last ~120 days — enough for any
 * signal window; the deep history lives only in the backtester.
 *
 * Upstreams: FRED (keyless CSV; blocks UA-less datacenter requests, hence the
 * explicit user-agent) and Frankfurter/ECB. Each part falls back independently
 * to its build-refreshed snapshot (api/_lib/*-snapshot.js) marked `stale`;
 * this endpoint never 500s for a fetch failure.
 *
 * Response: { updated_at, source, stale?, fx_stale?, series: [[iso, usd]…],
 *             fx: { MYR: [[iso, rate]…], … } }
 */
import { jsonResponse, preflightResponse } from '../_lib/v1-common.js';
import { authenticateRequest, applyAuthHeaders } from '../_lib/api-auth.js';
import brentSnapshot from '../_lib/brent-snapshot.js';
import fxSnapshot from '../_lib/fx-snapshot.js';

export const config = { runtime: 'edge' };

const FRED_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILBRENTEU';
const FX_BASE = 'https://api.frankfurter.dev/v1';
const WINDOW_MS = 3 * 365.25 * 86400000;
const FX_DAYS = 120;
const UA = 'Mozilla/5.0 (compatible; PetrolPriceBot/1.0; +https://petrolprice.xyz)';

const SUCCESS_CACHE = 'public, s-maxage=21600, stale-while-revalidate=604800';
const FALLBACK_CACHE = 'public, s-maxage=1800, stale-while-revalidate=86400';
const ERROR_CACHE = 'public, max-age=0, must-revalidate';

function parseFredCsv(csv) {
  const lines = String(csv || '').trim().split('\n');
  if (lines.length < 2) return null;
  const cutoff = Date.now() - WINDOW_MS;
  const series = [];
  for (let i = 1; i < lines.length; i++) {
    const comma = lines[i].indexOf(',');
    if (comma === -1) continue;
    const date = lines[i].slice(0, comma).trim();
    const v = parseFloat(lines[i].slice(comma + 1));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!Number.isFinite(v) || v <= 0) continue;
    const t = Date.parse(date);
    if (!Number.isFinite(t) || t < cutoff) continue;
    series.push([date, v]);
  }
  if (series.length < 100) return null;
  return series;
}

async function loadBrent() {
  try {
    const res = await fetch(FRED_URL, {
      headers: { accept: 'text/csv,text/plain,*/*', 'user-agent': UA },
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
    });
    if (res.ok) {
      const series = parseFredCsv(await res.text());
      if (series) return { series, stale: false };
    }
  } catch (_) {}
  return { series: brentSnapshot.series, stale: true };
}

async function loadFx() {
  const symbols = Object.keys(fxSnapshot.fx || {});
  if (!symbols.length) return { fx: {}, stale: false };
  try {
    const from = new Date(Date.now() - FX_DAYS * 86400000).toISOString().slice(0, 10);
    const res = await fetch(`${FX_BASE}/${from}..?base=USD&symbols=${symbols.join(',')}`, {
      headers: { accept: 'application/json', 'user-agent': UA },
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
    });
    if (res.ok) {
      const body = await res.json();
      const dates = Object.keys(body.rates || {}).sort();
      if (dates.length >= 20) {
        const fx = {};
        for (const sym of symbols) fx[sym] = [];
        for (const d of dates) {
          for (const sym of symbols) {
            const v = body.rates[d][sym];
            if (Number.isFinite(v) && v > 0) fx[sym].push([d, v]);
          }
        }
        return { fx, stale: false };
      }
    }
  } catch (_) {}
  return { fx: fxSnapshot.fx || {}, stale: true };
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' }, { 'Cache-Control': ERROR_CACHE });
  }

  const auth = await authenticateRequest(req);
  if (auth.response) return auth.response;

  const [brent, fx] = await Promise.all([loadBrent(), loadFx()]);

  const payload = {
    updated_at: brent.series.length ? brent.series[brent.series.length - 1][0] : null,
    source: 'FRED DCOILBRENTEU + ECB/Frankfurter',
    series: brent.series,
    fx: fx.fx,
  };
  if (brent.stale) payload.stale = true;
  if (fx.stale) payload.fx_stale = true;

  return jsonResponse(200, payload, applyAuthHeaders({
    'Cache-Control': brent.stale || fx.stale ? FALLBACK_CACHE : SUCCESS_CACHE,
    'Vary': 'Accept-Encoding, Origin',
    'X-PetrolPrice-Api': 'v1',
  }, auth));
}
