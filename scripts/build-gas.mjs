#!/usr/bin/env node
/**
 * Build `/natural-gas` from the household natural-gas workbook (GasPrice.xyz).
 *
 * Same shape as build-ev-charging.mjs, minus the EV cost model: fetch the live
 * bundle (`/api/gas-bundle`), fall back to the committed snapshot, join each
 * tab to its petrol identity for the flag and region, and render the index
 * with the gas utility config. The build must never fail because the gas
 * bundle is unreachable — that is what the snapshot is for.
 *
 *   node scripts/build-gas.mjs [--dry-run] [--refresh-gas-snapshot]
 *   PPX_GAS_BUNDLE_URL=… overrides the bundle URL (local dev).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMarkets, ORIGIN, urlSlug } from './lib/market-data.mjs';
import { buildGasMarkets } from './lib/gas-data.mjs';
import { renderIndex, UTILITIES } from './lib/ev-page.mjs';
import { fetchGasBundlePayload, looksLikeGasBundle, gasBundleReadable } from '../api/_lib/gas-sheet.js';
import { COUNTRIES } from '../api/_lib/v1-common.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SNAPSHOT = path.join(ROOT, 'data', 'prices-snapshot.json');
const GAS_SNAPSHOT = process.env.PPX_GAS_SNAPSHOT || path.join(ROOT, 'data', 'gas-snapshot.json');
const OUT = path.join(ROOT, 'assets', 'gas-data.json');
const PAGE_DIR = path.join(ROOT, 'natural-gas');

const BUNDLE_URL = process.env.PPX_BUNDLE_URL || `${ORIGIN}/api/home-bundle`;
const GAS_BUNDLE_URL = process.env.PPX_GAS_BUNDLE_URL || null;
const DRY = process.argv.includes('--dry-run');
const REFRESH_SNAPSHOT = process.argv.includes('--refresh-gas-snapshot');
const TODAY = new Date().toISOString().slice(0, 10);

async function loadFuelBundle() {
  try {
    const res = await fetch(BUNDLE_URL, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bundle = await res.json();
    if (!bundle || !bundle.sheets) throw new Error('bundle has no sheets');
    console.log(`  bundle: fetched from ${BUNDLE_URL}`);
    return bundle;
  } catch (err) {
    console.warn(`  bundle: fetch failed (${err.message}); falling back to snapshot`);
    if (!fs.existsSync(SNAPSHOT)) throw new Error('No bundle and no snapshot — cannot build.');
    return JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
  }
}

function snapshotFallback(err) {
  console.warn(`  gas: fetch failed (${err.message}); falling back to snapshot`);
  if (!fs.existsSync(GAS_SNAPSHOT)) {
    console.warn(`  gas: no snapshot at ${path.relative(ROOT, GAS_SNAPSHOT)} — nothing to build from`);
    return null;
  }
  const bundle = JSON.parse(fs.readFileSync(GAS_SNAPSHOT, 'utf8'));
  if (!looksLikeGasBundle(bundle)) {
    console.warn('  gas: snapshot is not a bundle');
    return null;
  }
  console.log(`  gas: snapshot ${path.relative(ROOT, GAS_SNAPSHOT)} (${Object.keys(bundle.sheets).length} tabs, fetched ${bundle.fetchedAt || 'unknown'})`);
  return bundle;
}

async function loadGasBundle() {
  try {
    let bundle;
    if (GAS_BUNDLE_URL) {
      const u = new URL(GAS_BUNDLE_URL);
      u.searchParams.set('build', String(Date.now()));
      const res = await fetch(u, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      bundle = await res.json();
      console.log(`  gas: fetched from ${GAS_BUNDLE_URL}`);
    } else {
      /* Straight from the workbook, as the electricity build does: the edge
         route's cache is for readers, and a deploy wants today's sheet. */
      bundle = await fetchGasBundlePayload({ source: 'build-gas' });
      console.log(`  gas: fetched from the workbook (${Object.keys(bundle.sheets).length} tabs)`);
    }
    if (!gasBundleReadable(bundle)) throw new Error('bundle failed the readability gate');
    const bootstrap = !fs.existsSync(GAS_SNAPSHOT);
    if (!DRY && (bootstrap || REFRESH_SNAPSHOT)) {
      fs.mkdirSync(path.dirname(GAS_SNAPSHOT), { recursive: true });
      fs.writeFileSync(GAS_SNAPSHOT, JSON.stringify(bundle));
      console.log(`  gas: snapshot ${bootstrap ? 'created' : 'refreshed'} → ${path.relative(ROOT, GAS_SNAPSHOT)}`);
    }
    return bundle;
  } catch (err) {
    return snapshotFallback(err);
  }
}

async function main() {
  console.log('build-gas');
  const [fuel, gas] = await Promise.all([loadFuelBundle(), loadGasBundle()]);
  if (!gas) {
    console.warn('  gas: no bundle and no snapshot — leaving /natural-gas as it is');
    return;
  }
  const { markets: fuelMarkets } = buildMarkets(fuel);
  const catalog = COUNTRIES.map((c) => ({ iso2: c.iso2, name: c.name, slug: urlSlug(c.name), currency: c.currency, fx: null }));
  const { markets, warnings, skipped } = buildGasMarkets(gas, {
    fuelMarkets,
    catalog,
    readAt: (gas.fetchedAt || '').slice(0, 10) || null,
  });

  for (const m of markets) {
    const h = m.homeRates[0];
    console.log(`  ${m.iso2}  ${m.name.padEnd(22)} ${String(h.amount).padStart(9)} ${m.currency}/kWh  ${h.provider}  since ${h.period}`);
  }
  if (skipped.length) console.log(`  skipped: ${skipped.map((s) => `${s.market} (${s.reason})`).join(', ')}`);
  for (const w of warnings) console.log(`  ! ${w}`);

  if (DRY) {
    console.log('\n  --dry-run: nothing written');
    return;
  }
  fs.writeFileSync(
    OUT,
    JSON.stringify({
      gas_fetched_at: gas.fetchedAt || null,
      gas_source: gas.source || null,
      built: TODAY,
      basis: 'Local currency per kWh, all taxes and fixed charges in, for a home heated with gas (Eurostat band D2, 20–199 GJ a year, or the nearest national equivalent). See each market\'s basis.',
      markets: Object.fromEntries(markets.map((m) => [m.iso2, m])),
    }),
  );
  console.log(`\n  wrote assets/gas-data.json (${markets.length} markets)`);

  fs.mkdirSync(PAGE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(PAGE_DIR, 'index.html'),
    renderIndex(markets, {
      utility: UTILITIES.gas,
      today: TODAY,
      usdRates: Object.fromEntries([
        ['USD', 1],
        ...fuelMarkets.filter((m) => m.currency && Number.isFinite(m.fx) && m.fx > 0).map((m) => [m.currency, m.fx]),
        ...markets.filter((m) => m.fx).map((m) => [m.currency, m.fx]),
      ]),
    }),
  );
  console.log(`  wrote /natural-gas (${markets.length} market(s))`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
