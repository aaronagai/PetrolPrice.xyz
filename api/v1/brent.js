/**
 * GET /api/v1/brent — daily Brent crude spot series (USD/bbl), last ~3 years.
 *
 * Feeds the crude-led price forecast: the client regresses each market's pump
 * changes on lagged Brent moves (see scripts/backtest-forecast.mjs for the
 * fitted parameters) and needs the recent series to compute the current signal.
 *
 * Upstream is FRED's keyless CSV export (series DCOILBRENTEU, official EIA
 * data). On upstream failure we serve the bundled break-glass snapshot
 * (data/brent-snapshot.json — committed once, refreshed only deliberately)
 * marked `stale: true`; this endpoint never 500s for a fetch failure.
 *
 * Response: { updated_at, source, stale?, series: [[isoDate, usdPerBbl], …] }
 */
import { jsonResponse, preflightResponse } from '../_lib/v1-common.js';
import snapshot from '../_lib/brent-snapshot.js';

export const config = { runtime: 'edge' };

const FRED_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILBRENTEU';
const WINDOW_MS = 3 * 365.25 * 86400000;

/* Brent settles once per weekday; 6h at the edge keeps us at most a few hours
   behind while SWR absorbs FRED hiccups between revalidations. */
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
  if (series.length < 100) return null; // truncated/garbled upstream — don't trust it
  return {
    updated_at: series[series.length - 1][0],
    source: 'FRED DCOILBRENTEU',
    series,
  };
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' }, { 'Cache-Control': ERROR_CACHE });
  }

  try {
    const res = await fetch(FRED_URL, {
      headers: {
        accept: 'text/csv,text/plain,*/*',
        /* FRED appears to reject UA-less datacenter requests (edge fetches came
           back failing while the same URL worked from build/dev machines). */
        'user-agent':
          'Mozilla/5.0 (compatible; PetrolPriceBot/1.0; +https://petrolprice.xyz)',
      },
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
    });
    if (res.ok) {
      const parsed = parseFredCsv(await res.text());
      if (parsed) {
        return jsonResponse(200, parsed, {
          'Cache-Control': SUCCESS_CACHE,
          'Vary': 'Accept-Encoding',
          'X-PetrolPrice-Api': 'v1',
        });
      }
    }
  } catch (_) {
    /* fall through to snapshot */
  }

  return jsonResponse(200, { ...snapshot, stale: true }, {
    'Cache-Control': FALLBACK_CACHE,
    'Vary': 'Accept-Encoding',
    'X-PetrolPrice-Api': 'v1',
  });
}
