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

const DAY = 86400000;

/** Mirrors `slugish` in ev-page.mjs, which builds the utility pages' row ids. */
const slugish = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Change over a year for a household tariff: the latest figure against the
 * one in force a year before it took effect. Measured back from the figure's
 * own date, not from today, because official series land late — Eurostat's
 * newest half-year is already a year old, and "a year ago today" would fall
 * inside it and read 0%. Tariffs move once or twice a year, so a month's
 * change is almost always 0% and says nothing.
 */
function yearChange(m, provider) {
  const series = Array.isArray(m.series) ? m.series : [];
  const s = series.find((x) => x && x.label === provider) || series.find((x) => x && x.kind === 'home');
  const pts = ((s && s.points) || [])
    .filter((p) => p && Number.isFinite(p.value) && p.date && (!p.tier || p.tier === 'household'))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  const cut = Date.parse(last.date) - 365 * DAY;
  let prior = null;
  let after = null;
  for (const p of pts) {
    if (Date.parse(p.date) <= cut) prior = p;
    else if (!after) after = p;
  }
  if (!prior || !(prior.value > 0)) return null;
  /* A hole in the series is not a year of no change. When the gap after the
     "year ago" point is far longer than the series' own rhythm, the source
     broke (the UK's gas: Eurostat to 2020, Ofgem from 2026) and the change
     would span six years, not one — say nothing rather than +98%. A tariff
     that simply never moved (two points, 2011 and 2026) is its own rhythm. */
  const gaps = [];
  for (let i = 1; i < pts.length; i++) gaps.push(Date.parse(pts[i].date) - Date.parse(pts[i - 1].date));
  gaps.sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)] || 0;
  if (after && Date.parse(after.date) - Date.parse(prior.date) > Math.max(400 * DAY, 3 * median)) return null;
  return Math.round(((last.value - prior.value) / prior.value) * 1000) / 10;
}

/**
 * `assets/<utility>-data.json` → `{ n, markets: { ISO: { name, v, c, usd, rank, since, yoy, id } }, cheapest, dearest }`.
 * `id` is the utility page's `?market=` row id for the headline tariff, kept
 * only when `rowIds` (read off the built page) confirms it exists.
 */
export function utilityTile(data, { rowIds = null } = {}) {
  const rows = [];
  for (const [iso2, m] of Object.entries((data && data.markets) || {})) {
    const h = Array.isArray(m.homeRates) && m.homeRates[0];
    if (!h || !Number.isFinite(h.amount)) continue;
    const fx = Number.isFinite(m.fx) && m.fx > 0 ? m.fx : h.currency === 'USD' ? 1 : null;
    const id = m.slug ? `${m.slug}-household-${slugish(h.provider)}` : null;
    /* Every utility billing the market, not just the headline: Malaysia is
       three (Peninsular, Sabah, Sarawak) at different prices, and showing one
       as "Malaysia" misleads everyone the other two bill. */
    const providers = (m.homeRates || [])
      .filter((x) => x && Number.isFinite(x.amount))
      .map((x) => {
        const pid = m.slug ? `${m.slug}-household-${slugish(x.provider)}` : null;
        return {
          p: x.provider,
          v: x.amount,
          c: x.currency || m.currency,
          yoy: yearChange(m, x.provider),
          id: pid && (!rowIds || rowIds.has(pid)) ? pid : null,
        };
      });
    rows.push({
      providers: providers.length > 1 ? providers : null,
      iso2,
      name: m.name || iso2,
      v: h.amount,
      c: h.currency || m.currency,
      usd: fx ? Math.round(h.amount * fx * 10000) / 10000 : null,
      since: h.period || null,
      yoy: yearChange(m, h.provider),
      id: id && (!rowIds || rowIds.has(id)) ? id : null,
    });
  }
  const ranked = rows.filter((r) => r.usd != null).sort((a, b) => a.usd - b.usd);
  ranked.forEach((r, i) => {
    r.rank = i + 1;
  });
  const markets = {};
  for (const r of rows) {
    markets[r.iso2] = { name: r.name, v: r.v, c: r.c, usd: r.usd, rank: r.rank || null, since: r.since, yoy: r.yoy, id: r.id };
    if (r.providers) markets[r.iso2].providers = r.providers;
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

export function buildOverviewData({ electricity, water, gas, jetBench, aiBundle, today, rowIds = {} }) {
  return {
    built: today,
    electricity: utilityTile(electricity, { rowIds: rowIds.electricity }),
    water: utilityTile(water, { rowIds: rowIds.water }),
    gas: utilityTile(gas, { rowIds: rowIds.gas }),
    jet: jetTile(jetBench),
    ai: aiBundle ? aiTile(aiBundle, { today }) : null,
  };
}
