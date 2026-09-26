import { kvGetBundle } from './_lib/bundle-kv.js';
import { isUsableSheetCsv } from './_lib/bundle-quality.js';
import {
  COUNTRIES,
  PER_REGION_KEY_BY_COUNTRY,
  historyCountrySeries,
  jsonResponse,
  normalizedMyRows,
  normalizedSheetRows,
  preflightResponse,
} from './_lib/v1-common.js';
import BRENT_SNAPSHOT from './_lib/brent-snapshot.js';

/**
 * The live half of `/home` (the bento overview). Two cheap, CDN-cached reads:
 *
 *   GET /api/overview?country=MY   one market's pump prices (RON95 / RON97 /
 *                                  diesel), their 30-day change, 120-day
 *                                  RON95 and diesel lines, and Brent
 *   GET /api/overview?part=movers  the week's biggest RON95 moves across every
 *                                  market, up and down
 *
 * One market per request, never the list: this is what the public
 * /fuel-prices/<market> page already shows a person, not a bulk feed — the
 * structured all-market read stays `/api/v1/prices`, behind a key. The slow
 * utilities (electricity, water, gas, jet fuel, tokens) change weekly at most
 * and ship in `assets/overview-data.json`, built at deploy.
 *
 * Edge, not Node: the Hobby plan deploys at most 12 Node functions and they
 * are all spoken for (scripts/validate-vercel-json.mjs enforces it).
 */
export const config = { runtime: 'edge' };

const CACHE = 'public, max-age=300, s-maxage=10800, stale-while-revalidate=86400';
const GRADES = ['RON95', 'RON97', 'diesel'];
const DAY = 86400000;
const FRED_BRENT = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILBRENTEU';

async function loadBundle() {
  try {
    const fresh = await kvGetBundle('prices:all');
    if (fresh && fresh.sheets) return fresh;
    const last = await kvGetBundle('prices:all:last');
    if (last && last.sheets) return last;
  } catch (_) {}
  /* Local dev has no KV: `PPX_OVERVIEW_BUNDLE_URL=https://app.petrolprice.xyz/api/home-bundle`
     reads production's public bundle instead. Unset in production. */
  const devUrl = typeof process !== 'undefined' && process.env && process.env.PPX_OVERVIEW_BUNDLE_URL;
  if (devUrl) {
    try {
      const res = await fetch(devUrl, { headers: { accept: 'application/json' } });
      if (res.ok) return await res.json();
    } catch (_) {}
  }
  return null;
}

function rowsFor(country, bundle) {
  try {
    if (country.source === 'my-fuel') {
      if (typeof bundle.my !== 'string' || bundle.my.trim().length < 20) return [];
      return normalizedMyRows(country, JSON.parse(bundle.my));
    }
    const csv = bundle.sheets[country.sheet];
    if (!isUsableSheetCsv(csv)) return [];
    return normalizedSheetRows(country, csv);
  } catch (_) {
    return [];
  }
}

/** The newest value at or before `t`, as `homeFindValueAtOrBefore` does on the dashboard. */
function valueAtOrBefore(series, t) {
  let v = null;
  for (const [d, x] of series) {
    if (d > t) break;
    v = x;
  }
  return v;
}

function pct(from, to) {
  return Number.isFinite(from) && Number.isFinite(to) && from > 0 ? ((to - from) / from) * 100 : null;
}

const iso = (t) => new Date(t).toISOString().slice(0, 10);

/** A market's series for one grade, up to today. A row dated in the future is
    a typing error on the sheet (Myanmar carried 2026-11-05 in September
    2026), and read as "latest" it would headline a price nobody pays yet. */
function seriesFor(country, rows, grade) {
  const cap = Date.now() + DAY;
  return historyCountrySeries(country, rows, grade).filter(([t]) => t <= cap);
}

/** Latest value within 120 days and its 30-day change, for one series. */
function latestOf(s) {
  if (!s.length) return null;
  const [t, v] = s[s.length - 1];
  if (Date.now() - t > 120 * DAY) return null;
  return { t, price: v, change30: pct(valueAtOrBefore(s, t - 30 * DAY), v) };
}

/**
 * The market's own granularity: one price per state, province, city or fuel
 * company, per grade — the rows the dashboard lists under the country. The
 * column each market is split by is the dashboard's (PER_REGION_KEY_BY_COUNTRY).
 */
function regionVariants(country, rows) {
  const dim = PER_REGION_KEY_BY_COUNTRY[country.iso2];
  if (!dim) return [];
  const groups = new Map();
  for (const r of rows) {
    const name = String((r && r[dim]) || '').trim();
    if (!name) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(r);
  }
  const out = [];
  for (const [where, groupRows] of groups) {
    for (const g of GRADES) {
      const l = latestOf(seriesFor(country, groupRows, g));
      if (l) out.push({ grade: g, where, price: l.price, change30: l.change30 });
    }
  }
  return out.slice(0, 400);
}

/**
 * Malaysia's pump prices are not split by a column but by subsidy scheme and
 * region, in fields the national average leaves out: BUDI95 (the subsidised
 * RON95 most drivers pay) and East Malaysia's diesel. Read off data.gov.my's
 * own rows, as the dashboard does.
 */
function malaysiaVariants(bundle) {
  let raw = [];
  try {
    raw = JSON.parse(bundle.my);
    raw = Array.isArray(raw) ? raw : raw.data || raw.results || [];
  } catch (_) {
    return [];
  }
  const level = raw
    .filter((r) => r && String(r.series_type || '').toLowerCase() === 'level' && r.date)
    .map((r) => ({ t: Date.parse(r.date), r }))
    .filter((x) => Number.isFinite(x.t) && x.t <= Date.now() + DAY)
    .sort((a, b) => a.t - b.t);
  const fields = [
    { field: 'ron95_budi95', grade: 'RON95', where: 'BUDI95 subsidy' },
    { field: 'diesel_eastmsia', grade: 'diesel', where: 'East Malaysia' },
  ];
  const out = [];
  for (const f of fields) {
    const s = level.map((x) => [x.t, Number(x.r[f.field])]).filter(([, v]) => Number.isFinite(v) && v > 0);
    const l = latestOf(s);
    if (l) out.push({ grade: f.grade, where: f.where, price: l.price, change30: l.change30 });
  }
  return out;
}

export function marketCard(country, bundle) {
  const rows = rowsFor(country, bundle);
  const prices = {};
  const change30 = {};
  let updated = 0;
  let line = [];
  let dieselLine = [];
  for (const g of GRADES) {
    const s = seriesFor(country, rows, g);
    if (!s.length) continue;
    const [t, v] = s[s.length - 1];
    /* A grade that stopped being quoted months ago is not a current price. */
    if (Date.now() - t > 120 * DAY) continue;
    prices[g] = v;
    change30[g] = pct(valueAtOrBefore(s, t - 30 * DAY), v);
    if (t > updated) updated = t;
    const tail = s.filter(([d]) => d >= t - 120 * DAY).map(([d, x]) => [iso(d), x]);
    if (g === 'RON95') line = tail;
    if (g === 'diesel') dieselLine = tail;
  }
  if (!Object.keys(prices).length) return null;
  return {
    iso2: country.iso2,
    name: country.name,
    currency: country.currency,
    updated_at: iso(updated),
    prices,
    change30,
    line,
    dieselLine,
    variants: country.iso2 === 'MY' ? malaysiaVariants(bundle) : regionVariants(country, rows),
  };
}

export function movers(bundle) {
  const moves = [];
  for (const c of COUNTRIES) {
    const s = seriesFor(c, rowsFor(c, bundle), 'RON95');
    if (s.length < 2) continue;
    const [t, v] = s[s.length - 1];
    if (Date.now() - t > 21 * DAY) continue; // only markets that actually moved recently
    const p = pct(valueAtOrBefore(s, t - 7 * DAY), v);
    /* Over 60% in a week is a redenomination or a units fix, not a price move. */
    if (p == null || Math.abs(p) < 0.05 || Math.abs(p) > 60) continue;
    moves.push({ iso2: c.iso2, name: c.name, pct: Math.round(p * 10) / 10, currency: c.currency, price: v, updated_at: iso(t) });
  }
  moves.sort((a, b) => b.pct - a.pct);
  return {
    up: moves.filter((m) => m.pct > 0).slice(0, 6),
    down: moves.filter((m) => m.pct < 0).slice(-6).reverse(),
    markets: moves.length,
  };
}

async function brent() {
  let series = null;
  try {
    const since = iso(Date.now() - 130 * DAY);
    const res = await fetch(`${FRED_BRENT}&cosd=${since}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PetrolPriceBot/1.0; +https://petrolprice.xyz)' },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      series = (await res.text())
        .trim()
        .split('\n')
        .slice(1)
        .map((l) => l.split(','))
        .map(([d, v]) => [d, Number(v)])
        .filter(([d, v]) => d && Number.isFinite(v) && v > 0);
    }
  } catch (_) {}
  if (!series || series.length < 10) {
    series = (BRENT_SNAPSHOT.series || []).slice(-90);
  }
  const tail = series.slice(-90);
  if (!tail.length) return null;
  const [date, latest] = tail[tail.length - 1];
  const t = Date.parse(date);
  const month = tail.filter(([d]) => Date.parse(d) <= t - 30 * DAY);
  return {
    date,
    latest,
    change30: month.length ? pct(month[month.length - 1][1], latest) : null,
    line: tail,
  };
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' });
  }
  const url = new URL(req.url);
  const bundle = await loadBundle();
  if (!bundle) return jsonResponse(503, { error: 'prices unavailable' }, { 'Cache-Control': 'no-store' });

  if (url.searchParams.get('part') === 'movers') {
    return jsonResponse(200, { movers: movers(bundle), fetchedAt: bundle.fetchedAt || null }, { 'Cache-Control': CACHE });
  }

  const code = String(url.searchParams.get('country') || '').toUpperCase();
  const country = COUNTRIES.find((c) => c.iso2 === code);
  if (!country) return jsonResponse(400, { error: 'country must be a supported ISO 3166-1 alpha-2 code' });
  const [card, oil] = [marketCard(country, bundle), await brent()];
  return jsonResponse(
    200,
    { market: card, brent: oil, fetchedAt: bundle.fetchedAt || null },
    { 'Cache-Control': CACHE },
  );
}
