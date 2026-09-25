/**
 * The slow half of `/home` (the bento overview), built at deploy.
 *
 * Electricity, water and natural gas move weekly at most (Eurostat twice a
 * year), jet fuel monthly, token list prices when a vendor announces — so
 * they ship as one static file rather than a request each. Pump prices,
 * Brent and the week's movers are live, from `/api/overview`.
 *
 * Per utility: every market's household figure in its own currency, its USD
 * equivalent and its rank (1 = cheapest), so the page can say "9th cheapest
 * of 148" for the reader's own market without a second fetch. Rank counts
 * only markets with a USD rate — the same set the utility page ranks.
 *
 * Pure: no fs, no fetch, no clock.
 */

import { filterByGrade, rankRows, rowsFromBundle } from './ai-prices.mjs';

const LITRES_PER_BARREL = 158.987294928;

/** `assets/<utility>-data.json` → `{ n, markets: { ISO: { name, v, c, usd, rank, since } }, cheapest, dearest }`. */
export function utilityTile(data) {
  const rows = [];
  for (const [iso2, m] of Object.entries((data && data.markets) || {})) {
    const h = Array.isArray(m.homeRates) && m.homeRates[0];
    if (!h || !Number.isFinite(h.amount)) continue;
    const fx = Number.isFinite(m.fx) && m.fx > 0 ? m.fx : h.currency === 'USD' ? 1 : null;
    rows.push({
      iso2,
      name: m.name || iso2,
      v: h.amount,
      c: h.currency || m.currency,
      usd: fx ? Math.round(h.amount * fx * 10000) / 10000 : null,
      since: h.period || null,
    });
  }
  const ranked = rows.filter((r) => r.usd != null).sort((a, b) => a.usd - b.usd);
  ranked.forEach((r, i) => {
    r.rank = i + 1;
  });
  const markets = {};
  for (const r of rows) {
    markets[r.iso2] = { name: r.name, v: r.v, c: r.c, usd: r.usd, rank: r.rank || null, since: r.since };
  }
  const pick = (r) => (r ? { iso2: r.iso2, name: r.name, v: r.v, c: r.c, usd: r.usd } : null);
  return { n: ranked.length, markets, cheapest: pick(ranked[0]), dearest: pick(ranked[ranked.length - 1]) };
}

/** `data/jetfuel-benchmark.json` (monthly US Gulf Coast jet, USD/bbl) → last 12 months per litre. */
export function jetTile(bench) {
  const rows = ((bench && bench.rows) || []).filter((r) => r && r.m && Number.isFinite(r.jet));
  const raw = rows.slice(-12);
  if (!raw.length) return null;
  const tail = raw.map((r) => ({ m: r.m, usdL: Math.round((r.jet / LITRES_PER_BARREL) * 1000) / 1000 }));
  /* The change comes from the published barrel prices, not the rounded litres. */
  const [prev, last] = raw.length > 1 ? raw.slice(-2) : [null, raw[0]];
  return {
    months: tail,
    latest: tail[tail.length - 1],
    change1m: prev && prev.jet > 0 ? Math.round(((last.jet - prev.jet) / prev.jet) * 1000) / 10 : null,
  };
}

/** The intelligence workbook bundle → the three cheapest models per grade, USD per 1M blended tokens. */
export function aiTile(bundle, { today } = {}) {
  const { rows } = rowsFromBundle(bundle, { today });
  const ranked = rankRows(rows);
  const top = (grade) =>
    filterByGrade(ranked, grade)
      .slice(0, 3)
      .map((r) => ({ model: r.model, provider: r.providerName, perM: Math.round(r.blended * 100) / 100 }));
  return { advanced: top('advanced'), regular: top('regular'), models: ranked.length };
}

export function buildOverviewData({ electricity, water, gas, jetBench, aiBundle, today }) {
  return {
    built: today,
    electricity: utilityTile(electricity),
    water: utilityTile(water),
    gas: utilityTile(gas),
    jet: jetTile(jetBench),
    ai: aiBundle ? aiTile(aiBundle, { today }) : null,
  };
}
