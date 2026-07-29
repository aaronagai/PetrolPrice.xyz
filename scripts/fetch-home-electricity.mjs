#!/usr/bin/env node
/**
 * Refreshes data/home-electricity-rates.json from Eurostat.
 *
 *   node scripts/fetch-home-electricity.mjs             # fetch + write
 *   node scripts/fetch-home-electricity.mjs --dry-run   # report only
 *
 * Dataset nrg_pc_204 — household electricity prices, bi-annual. We take one
 * series and only one, so every market is comparable:
 *
 *   nrg_cons = KWH2500-4999   the standard "typical household" band
 *   tax      = I_TAX          all taxes and levies included
 *   currency = NAC            national currency, matching our fuel prices
 *
 * Tax-inclusive is not a preference. Our fuel prices are retail pump prices that
 * include tax; an ex-tax kWh price would tilt every petrol-vs-EV comparison in
 * the EV's favour.
 *
 * Entries flagged `manual: true` are never touched — they are markets Eurostat
 * does not cover (GB post-Brexit, MY) where a human sourced the number.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMarkets, ORIGIN } from './lib/market-data.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'home-electricity-rates.json');

const DRY = process.argv.includes('--dry-run');
const TODAY = new Date().toISOString().slice(0, 10);

const EUROSTAT =
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nrg_pc_204' +
  '?format=JSON&lang=EN&lastTimePeriod=1&nrg_cons=KWH2500-4999&tax=I_TAX&currency=NAC';

/** Eurostat geo codes that differ from ISO 3166-1 alpha-2. */
const GEO_TO_ISO2 = { EL: 'GR', UK: 'GB' };

/** Not countries. They carry no data today, but never let one through as a market. */
const AGGREGATES = new Set(['EU27_2020', 'EA', 'EU28', 'EU27_2007']);

async function fetchEurostat() {
  const res = await fetch(EUROSTAT, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Eurostat HTTP ${res.status}`);
  const d = await res.json();

  /* JSON-stat flattens every dimension into one index. We filter all of them to a
     single value except geo, which makes the flat index equal the geo index — but
     only while that holds. Assert it rather than silently mis-attributing prices
     to the wrong countries if Eurostat widens a dimension. */
  const sizes = Object.fromEntries(d.id.map((k, i) => [k, d.size[i]]));
  for (const [dim, size] of Object.entries(sizes)) {
    if (dim !== 'geo' && size !== 1) {
      throw new Error(`Eurostat returned ${size} values for '${dim}'; the flat-index assumption no longer holds`);
    }
  }

  const period = Object.keys(d.dimension.time.category.index)[0];
  const { index, label } = d.dimension.geo.category;
  const rows = [];
  for (const [geo, i] of Object.entries(index)) {
    if (AGGREGATES.has(geo)) continue;
    const value = d.value[i];
    if (value == null) continue;
    rows.push({ iso2: GEO_TO_ISO2[geo] || geo, geo, name: label[geo], amount: value });
  }
  return { period, rows };
}

async function main() {
  console.log('fetch-home-electricity');

  const existing = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const manual = Object.entries(existing.rates).filter(([, r]) => r.manual);
  console.log(`  keeping ${manual.length} manual entr${manual.length === 1 ? 'y' : 'ies'}: ${manual.map(([k]) => k).join(', ')}`);

  const { period, rows } = await fetchEurostat();
  console.log(`  eurostat: ${rows.length} markets, period ${period}`);

  /* Currency comes from our own bundle, not from Eurostat — NAC means "whatever
     this country uses" without naming it, and the label has to match what we
     already print elsewhere on the site. */
  const bundle = await fetch(`${ORIGIN}/api/home-bundle`, { headers: { accept: 'application/json' } }).then((r) =>
    r.json(),
  );
  const { markets } = buildMarkets(bundle);
  const currencyOf = new Map(markets.map((m) => [m.iso2, m.currency]));

  const rates = Object.fromEntries(manual);
  const skipped = [];

  for (const r of rows) {
    const currency = currencyOf.get(r.iso2);
    if (!currency) {
      skipped.push(`${r.iso2} (${r.name}) — not a market we track`);
      continue;
    }
    if (rates[r.iso2]) {
      skipped.push(`${r.iso2} — manual entry takes precedence`);
      continue;
    }
    rates[r.iso2] = {
      amount: +r.amount.toFixed(4),
      currency,
      basis: 'Household, band DC (2 500–4 999 kWh/year), all taxes and levies included',
      period,
      authority: 'Eurostat',
      url: 'https://ec.europa.eu/eurostat/databrowser/view/nrg_pc_204/default/table',
      confidence: 'official',
      verified: TODAY,
      dataset: 'nrg_pc_204',
    };
  }

  const sorted = Object.fromEntries(Object.keys(rates).sort().map((k) => [k, rates[k]]));
  const next = {
    ...existing,
    version: 2,
    updated: TODAY,
    rates: sorted,
  };

  console.log(`  result: ${Object.keys(sorted).length} markets`);
  for (const s of skipped) console.log(`    skipped ${s}`);

  /* Eurostat publishes twice a year, so this is months old by design — the freshness
     rule for it is cadence, not days. Say so rather than let it read as a live feed. */
  console.log(`\n  NOTE: latest Eurostat period is ${period}. This is half-yearly data, not a live feed.`);

  if (DRY) {
    console.log('  --dry-run: nothing written');
    return;
  }
  fs.writeFileSync(OUT, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`  wrote data/home-electricity-rates.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
