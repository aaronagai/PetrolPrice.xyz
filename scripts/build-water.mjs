#!/usr/bin/env node
/**
 * Build `/water` from the household-water workbook.
 *
 * Same shape as build-ev-charging.mjs, minus the EV cost model: fetch the live
 * bundle (`/api/water-bundle`), fall back to the committed snapshot, join each
 * tab to its petrol identity for the flag and region, and render the index
 * with the water utility config. The build must never fail because the water
 * bundle is unreachable — that is what the snapshot is for.
 *
 *   node scripts/build-water.mjs [--dry-run] [--refresh-water-snapshot]
 *   PPX_WATER_BUNDLE_URL=… overrides the bundle URL (local dev).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMarkets, ORIGIN, urlSlug } from './lib/market-data.mjs';
import { buildWaterMarkets } from './lib/water-data.mjs';
import { renderIndex, UTILITIES } from './lib/ev-page.mjs';
import { fetchWaterBundlePayload, looksLikeWaterBundle, waterBundleReadable } from '../api/_lib/water-sheet.js';
import { COUNTRIES } from '../api/_lib/v1-common.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SNAPSHOT = path.join(ROOT, 'data', 'prices-snapshot.json');
const WATER_SNAPSHOT = process.env.PPX_WATER_SNAPSHOT || path.join(ROOT, 'data', 'water-snapshot.json');
const OUT = path.join(ROOT, 'assets', 'water-data.json');
const PAGE_DIR = path.join(ROOT, 'water');

const BUNDLE_URL = process.env.PPX_BUNDLE_URL || `${ORIGIN}/api/home-bundle`;
const WATER_BUNDLE_URL = process.env.PPX_WATER_BUNDLE_URL || null;
const DRY = process.argv.includes('--dry-run');
const REFRESH_SNAPSHOT = process.argv.includes('--refresh-water-snapshot');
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
  console.warn(`  water: fetch failed (${err.message}); falling back to snapshot`);
  if (!fs.existsSync(WATER_SNAPSHOT)) {
    console.warn(`  water: no snapshot at ${path.relative(ROOT, WATER_SNAPSHOT)} — nothing to build from`);
    return null;
  }
  const bundle = JSON.parse(fs.readFileSync(WATER_SNAPSHOT, 'utf8'));
  if (!looksLikeWaterBundle(bundle)) {
    console.warn('  water: snapshot is not a bundle');
    return null;
  }
  console.log(`  water: snapshot ${path.relative(ROOT, WATER_SNAPSHOT)} (${Object.keys(bundle.sheets).length} tabs, fetched ${bundle.fetchedAt || 'unknown'})`);
  return bundle;
}

async function loadWaterBundle() {
  try {
    let bundle;
    if (WATER_BUNDLE_URL) {
      const u = new URL(WATER_BUNDLE_URL);
      u.searchParams.set('build', String(Date.now()));
      const res = await fetch(u, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      bundle = await res.json();
      console.log(`  water: fetched from ${WATER_BUNDLE_URL}`);
    } else {
      /* Straight from the workbook, as the electricity build does: the edge
         route's cache is for readers, and a deploy wants today's sheet. */
      bundle = await fetchWaterBundlePayload({ source: 'build-water' });
      console.log(`  water: fetched from the workbook (${Object.keys(bundle.sheets).length} tabs)`);
    }
    if (!waterBundleReadable(bundle)) throw new Error('bundle failed the readability gate');
    const bootstrap = !fs.existsSync(WATER_SNAPSHOT);
    if (!DRY && (bootstrap || REFRESH_SNAPSHOT)) {
      fs.mkdirSync(path.dirname(WATER_SNAPSHOT), { recursive: true });
      fs.writeFileSync(WATER_SNAPSHOT, JSON.stringify(bundle));
      console.log(`  water: snapshot ${bootstrap ? 'created' : 'refreshed'} → ${path.relative(ROOT, WATER_SNAPSHOT)}`);
    }
    return bundle;
  } catch (err) {
    return snapshotFallback(err);
  }
}

async function main() {
  console.log('build-water');
  const [fuel, water] = await Promise.all([loadFuelBundle(), loadWaterBundle()]);
  if (!water) {
    console.warn('  water: no bundle and no snapshot — leaving /water as it is');
    return;
  }
  const { markets: fuelMarkets } = buildMarkets(fuel);
  const catalog = COUNTRIES.map((c) => ({ iso2: c.iso2, name: c.name, slug: urlSlug(c.name), currency: c.currency, fx: null }));
  const { markets, warnings, skipped } = buildWaterMarkets(water, {
    fuelMarkets,
    catalog,
    readAt: (water.fetchedAt || '').slice(0, 10) || null,
  });

  for (const m of markets) {
    const h = m.homeRates[0];
    console.log(`  ${m.iso2}  ${m.name.padEnd(22)} ${String(h.amount).padStart(9)} ${m.currency}/m³  ${h.provider}  since ${h.period}`);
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
      water_fetched_at: water.fetchedAt || null,
      water_source: water.source || null,
      built: TODAY,
      basis: 'Local currency per m³, VAT included: the monthly bill for a household using 15 m³ divided by 15 — water, sewerage where billed, fixed charges and tax. See each market\'s basis.',
      markets: Object.fromEntries(markets.map((m) => [m.iso2, m])),
    }),
  );
  console.log(`\n  wrote assets/water-data.json (${markets.length} markets)`);

  fs.mkdirSync(PAGE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(PAGE_DIR, 'index.html'),
    renderIndex(markets, {
      utility: UTILITIES.water,
      today: TODAY,
      usdRates: Object.fromEntries([
        ['USD', 1],
        ...fuelMarkets.filter((m) => m.currency && Number.isFinite(m.fx) && m.fx > 0).map((m) => [m.currency, m.fx]),
        ...markets.filter((m) => m.fx).map((m) => [m.currency, m.fx]),
      ]),
    }),
  );
  console.log(`  wrote /water (${markets.length} market(s))`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
