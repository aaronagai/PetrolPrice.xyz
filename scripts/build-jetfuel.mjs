#!/usr/bin/env node
/**
 * Build `/jet-fuel` from the jet fuel workbook.
 *
 * Same shape as build-water.mjs: read the workbook (falling back to the
 * committed snapshot), join each tab to its petrol identity for the flag and
 * region, and render the index with the jet fuel utility config. On top sits
 * the benchmark card — US Gulf Coast jet fuel against Brent since 1990 — built
 * from FRED at build time, with its own committed fallback. The build must
 * never fail because either source is unreachable.
 *
 *   node scripts/build-jetfuel.mjs [--dry-run] [--refresh-jetfuel-snapshot]
 *   PPX_JETFUEL_BUNDLE_URL=… overrides the bundle URL (local dev).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMarkets, ORIGIN, urlSlug } from './lib/market-data.mjs';
import { buildJetFuelMarkets } from './lib/jetfuel-data.mjs';
import { monthlyFromDaily, parseFredCsv, renderBenchmarkCard } from './lib/jetfuel-chart.mjs';
import { buildSurcharges, renderSurchargeSection } from './lib/jetfuel-surcharges.mjs';
import { renderIndex, UTILITIES } from './lib/ev-page.mjs';
import { fetchJetFuelBundlePayload, looksLikeJetFuelBundle, jetfuelBundleReadable } from '../api/_lib/jetfuel-sheet.js';
import { COUNTRIES } from '../api/_lib/v1-common.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SNAPSHOT = path.join(ROOT, 'data', 'prices-snapshot.json');
const JETFUEL_SNAPSHOT = process.env.PPX_JETFUEL_SNAPSHOT || path.join(ROOT, 'data', 'jetfuel-snapshot.json');
const BENCH_SNAPSHOT = path.join(ROOT, 'data', 'jetfuel-benchmark.json');
const PAGE_DIR = path.join(ROOT, 'jet-fuel');

const BUNDLE_URL = process.env.PPX_BUNDLE_URL || `${ORIGIN}/api/home-bundle`;
const JETFUEL_BUNDLE_URL = process.env.PPX_JETFUEL_BUNDLE_URL || null;
const DRY = process.argv.includes('--dry-run');
const REFRESH_SNAPSHOT = process.argv.includes('--refresh-jetfuel-snapshot');
const TODAY = new Date().toISOString().slice(0, 10);
/* FRED refuses UA-less datacenter clients (see api/v1/brent.js). */
const FRED_UA = 'Mozilla/5.0 (compatible; PetrolPriceBot/1.0; +https://petrolprice.xyz)';
const fredUrl = (id) => `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`;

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
  console.warn(`  jet fuel: fetch failed (${err.message}); falling back to snapshot`);
  if (!fs.existsSync(JETFUEL_SNAPSHOT)) {
    console.warn(`  jet fuel: no snapshot at ${path.relative(ROOT, JETFUEL_SNAPSHOT)} — nothing to build from`);
    return null;
  }
  const bundle = JSON.parse(fs.readFileSync(JETFUEL_SNAPSHOT, 'utf8'));
  if (!looksLikeJetFuelBundle(bundle)) {
    console.warn('  jet fuel: snapshot is not a bundle');
    return null;
  }
  console.log(`  jet fuel: snapshot ${path.relative(ROOT, JETFUEL_SNAPSHOT)} (${Object.keys(bundle.sheets).length} tabs, fetched ${bundle.fetchedAt || 'unknown'})`);
  return bundle;
}

async function loadJetFuelBundle() {
  try {
    let bundle;
    if (JETFUEL_BUNDLE_URL) {
      const u = new URL(JETFUEL_BUNDLE_URL);
      u.searchParams.set('build', String(Date.now()));
      const res = await fetch(u, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      bundle = await res.json();
      console.log(`  jet fuel: fetched from ${JETFUEL_BUNDLE_URL}`);
    } else {
      bundle = await fetchJetFuelBundlePayload({ source: 'build-jetfuel' });
      console.log(`  jet fuel: fetched from the workbook (${Object.keys(bundle.sheets).length} tabs)`);
    }
    if (!jetfuelBundleReadable(bundle)) throw new Error('bundle failed the readability gate');
    const bootstrap = !fs.existsSync(JETFUEL_SNAPSHOT);
    if (!DRY && (bootstrap || REFRESH_SNAPSHOT)) {
      fs.mkdirSync(path.dirname(JETFUEL_SNAPSHOT), { recursive: true });
      fs.writeFileSync(JETFUEL_SNAPSHOT, JSON.stringify(bundle));
      console.log(`  jet fuel: snapshot ${bootstrap ? 'created' : 'refreshed'} → ${path.relative(ROOT, JETFUEL_SNAPSHOT)}`);
    }
    return bundle;
  } catch (err) {
    return snapshotFallback(err);
  }
}

/** Monthly jet vs Brent, USD/bbl. Same snapshot rule as the bundle: written on
    bootstrap or on request, never on an ordinary build. */
async function loadBenchmark() {
  try {
    const texts = await Promise.all(
      ['DJFUELUSGULF', 'DCOILBRENTEU'].map(async (id) => {
        const res = await fetch(fredUrl(id), { headers: { 'user-agent': FRED_UA } });
        if (!res.ok) throw new Error(`${id} HTTP ${res.status}`);
        return res.text();
      }),
    );
    const rows = monthlyFromDaily(parseFredCsv(texts[0]), parseFredCsv(texts[1]));
    if (rows.length < 24) throw new Error(`only ${rows.length} months`);
    console.log(`  benchmark: FRED, ${rows.length} months ${rows[0].m} → ${rows[rows.length - 1].m}`);
    const bootstrap = !fs.existsSync(BENCH_SNAPSHOT);
    if (!DRY && (bootstrap || REFRESH_SNAPSHOT)) {
      fs.writeFileSync(BENCH_SNAPSHOT, JSON.stringify({ fetchedAt: new Date().toISOString(), rows }));
      console.log(`  benchmark: snapshot ${bootstrap ? 'created' : 'refreshed'} → ${path.relative(ROOT, BENCH_SNAPSHOT)}`);
    }
    return rows;
  } catch (err) {
    console.warn(`  benchmark: FRED failed (${err.message}); falling back to snapshot`);
    if (!fs.existsSync(BENCH_SNAPSHOT)) return [];
    return JSON.parse(fs.readFileSync(BENCH_SNAPSHOT, 'utf8')).rows || [];
  }
}

async function main() {
  console.log('build-jetfuel');
  const [fuel, jet, bench] = await Promise.all([loadFuelBundle(), loadJetFuelBundle(), loadBenchmark()]);
  if (!jet) {
    console.warn('  jet fuel: no bundle and no snapshot — leaving /jet-fuel as it is');
    return;
  }
  const { markets: fuelMarkets } = buildMarkets(fuel);
  const catalog = COUNTRIES.map((c) => ({ iso2: c.iso2, name: c.name, slug: urlSlug(c.name), currency: c.currency, fx: null }));
  const { markets, warnings, skipped } = buildJetFuelMarkets(jet, {
    fuelMarkets,
    catalog,
    readAt: (jet.fetchedAt || '').slice(0, 10) || null,
  });

  for (const m of markets) {
    const h = m.homeRates[0];
    console.log(`  ${m.iso2}  ${m.name.padEnd(22)} ${String(h.amount).padStart(9)} ${m.currency}/L  ${h.provider}  since ${h.period}`);
  }
  if (skipped.length) console.log(`  skipped: ${skipped.map((s) => `${s.market} (${s.reason})`).join(', ')}`);
  for (const w of warnings) console.log(`  ! ${w}`);

  const surcharges = buildSurcharges(jet, { today: TODAY });
  for (const sc of surcharges) {
    const top = sc.routes[0];
    const shown = top.current || top.upcoming;
    console.log(`  ✈ ${sc.airline.padEnd(24)} from ${sc.origin.padEnd(26)} ${sc.routes.length} route(s), top ${shown.amount} ${shown.currency}`);
  }

  if (DRY) {
    console.log('\n  --dry-run: nothing written');
    return;
  }
  const usdRates = Object.fromEntries([
    ['USD', 1],
    ...fuelMarkets.filter((m) => m.currency && Number.isFinite(m.fx) && m.fx > 0).map((m) => [m.currency, m.fx]),
    ...markets.filter((m) => m.fx).map((m) => [m.currency, m.fx]),
  ]);
  for (const sc of surcharges) {
    if (!usdRates[sc.currency]) console.warn(`  ! ${sc.key}: no USD rate for ${sc.currency}; shown in ${sc.currency} only`);
  }
  fs.mkdirSync(PAGE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(PAGE_DIR, 'index.html'),
    renderIndex(markets, {
      utility: UTILITIES.jetfuel,
      today: TODAY,
      introHtml: renderBenchmarkCard(bench, { today: TODAY }),
      outroHtml: renderSurchargeSection(surcharges, { usdRates, today: TODAY }),
      usdRates,
    }),
  );
  console.log(`  wrote /jet-fuel (${markets.length} market(s), ${surcharges.length} surcharge schedule(s))`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
