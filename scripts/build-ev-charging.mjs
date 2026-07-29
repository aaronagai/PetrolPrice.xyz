#!/usr/bin/env node
/**
 * Merges the EV charging tariff registry with live fuel prices into the
 * per-market comparison payload. See EV-CHARGING-PLAN.md.
 *
 *   node scripts/build-ev-charging.mjs              # build + write
 *   node scripts/build-ev-charging.mjs --dry-run    # report only
 *
 * Data comes from the same home-bundle payload the market pages use, with the
 * same snapshot fallback, so this never depends on the site being up.
 *
 * Writes the data layer and the /electricity pages. The dashboard "Charge vs
 * fill" card is still v1 scope in the plan and not built yet.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMarkets, ORIGIN } from './lib/market-data.mjs';
import { buildMarketCharging } from './lib/ev-charging.mjs';
import { renderMarketPage, renderIndex } from './lib/ev-page.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SNAPSHOT = path.join(ROOT, 'data', 'prices-snapshot.json');
const OUT = path.join(ROOT, 'assets', 'ev-charging-data.json');
const PAGE_DIR = path.join(ROOT, 'electricity');

const BUNDLE_URL = process.env.PPX_BUNDLE_URL || `${ORIGIN}/api/home-bundle`;
const DRY = process.argv.includes('--dry-run');
const TODAY = new Date().toISOString().slice(0, 10);

async function loadBundle() {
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

/**
 * Returns the multiplier that converts this market's local currency to USD.
 *
 * The Currency tab stores FX in inconsistent directions: most markets hold
 * USD-per-unit (TRY 0.021, MYR 0.245), but a handful hold units-per-USD
 * (HUF 317, CZK 21.2, SEK 9.69, DKK 6.56, LYD 0.156). Multiplying blindly puts
 * Hungary at $13,413/kWh.
 *
 * Rather than hardcode a currency list that will drift, resolve per market
 * against that market's own petrol price — retail petrol is between $0.15 and
 * $4.00 a litre essentially everywhere, which identifies the direction
 * unambiguously. Every inversion is logged: the real fix belongs in the sheet,
 * and `neighboursFor()` in build-market-pages.mjs has the same latent bug.
 */
const FX_INVERTED = [];
function usdMultiplier(market) {
  if (!market || !market.fx) return null;
  const p = market.latest && market.latest.prices ? market.latest.prices[market.headlineGrade] : null;
  if (p == null) return market.fx;
  const plausible = (v) => v >= 0.15 && v <= 4.0;
  if (plausible(p * market.fx)) return market.fx;
  if (plausible(p / market.fx)) {
    FX_INVERTED.push(`${market.iso2} (${market.currency}, fx=${market.fx})`);
    return 1 / market.fx;
  }
  return market.fx;
}

function money(n, currency) {
  if (n == null) return '—';
  const sym = { EUR: '€', GBP: '£', USD: '$' }[currency] || `${currency} `;
  return `${sym}${n.toFixed(2)}`;
}

async function main() {
  console.log('build-ev-charging');

  const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ev-charging-networks.json'), 'utf8'));
  const homeRates = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'home-electricity-rates.json'), 'utf8'));
  const bundle = await loadBundle();
  const { markets } = buildMarkets(bundle);

  /* Markets in progress count too: one with a home rate and nothing but pending
     networks still belongs in the report, or the gap is invisible. */
  const covered = [
    ...new Set([...registry.networks.map((n) => n.iso2), ...Object.keys(homeRates.rates)]),
  ].sort();
  console.log(`  registry: ${registry.networks.length} tariffs across ${covered.join(', ')} (${registry.todo.length} pending)`);

  const out = {};
  const allWarnings = [];

  for (const iso2 of covered) {
    const market = markets.find((m) => m.iso2 === iso2);
    if (!market) {
      allWarnings.push(`${iso2}: no fuel prices in the bundle; charging rows built without a comparison`);
    }

    const missingMajor = registry.todo
      .filter((t) => t.major && (t.iso2 || []).includes(iso2))
      .map((t) => t.network);

    const result = buildMarketCharging({
      iso2,
      today: TODAY,
      networks: registry.networks,
      homeRate: homeRates.rates[iso2] || null,
      fuel: market
        ? { currency: market.currency, date: market.latest.date, prices: market.latest.prices }
        : null,
      missingMajor,
    });

    out[iso2] = {
      ...result,
      name: market ? market.name : iso2,
      slug: market ? market.slug : iso2.toLowerCase(),
      fuelAsOf: market ? market.latest.date : null,
      region: market && market.region ? market.region : null,
      /* Multiply local → USD. The index ranks 39 markets against each other, and
         a column interleaving €0.10 with CZK 7.85 is not a ranking. */
      fx: usdMultiplier(market),
    };
    allWarnings.push(...result.warnings);

    /* ---- report ---- */
    const cur = result.cheapestCharge ? result.cheapestCharge.currency : '';
    console.log(`\n  ${iso2} ${market ? market.name : ''} — cost per 100 km`);
    for (const row of result.charging) {
      const flags = [row.stale ? 'STALE' : null, row.converted ? `converted @${row.assumedKw}kW` : null]
        .filter(Boolean)
        .join(' ');
      const mark = row === result.cheapestCharge ? '←' : ' ';
      console.log(
        `    ${money(row.per100km, row.currency).padStart(8)}  ${row.label.padEnd(16)} ${String(row.perKwh).padStart(6)}/kWh ${mark} ${flags}`,
      );
    }
    for (const row of result.fuel) {
      console.log(`    ${money(row.per100km, row.currency).padStart(8)}  ${row.label.padEnd(16)} ${String(row.perLitre).padStart(6)}/L`);
    }
    if (result.savingPer100km != null) {
      const verdict =
        result.savingPer100km > 0
          ? `charging saves ${money(result.savingPer100km, cur)} per 100 km vs the cheapest fuel`
          : `fuel is cheaper by ${money(Math.abs(result.savingPer100km), cur)} per 100 km`;
      console.log(`    → ${verdict}`);
    }
    /* Since coverage gates the claim rather than the page, "missing a major
       network" no longer implies blocked — say which it is. */
    const note = result.indexable
      ? result.missingMajor.length
        ? `  (not yet covering: ${result.missingMajor.join(', ')})`
        : ''
      : result.claimsRanking && !result.coverageComplete
        ? `  (blocked — ranks networks but missing ${result.missingMajor.join(', ')})`
        : '  (blocked)';
    console.log(`    indexable: ${result.indexable}${note}`);
  }

  if (allWarnings.length) {
    console.log('\n  warnings:');
    for (const w of allWarnings) console.log(`    ! ${w}`);
  }

  if (FX_INVERTED.length) {
    console.log(
      `\n  ⚠ FX stored inverted (units-per-USD, not USD-per-unit) for ${FX_INVERTED.length} market(s):\n` +
        `    ${FX_INVERTED.join(', ')}\n` +
        '    Corrected here, but the Currency sheet tab is the real fix — and\n' +
        '    neighboursFor() in build-market-pages.mjs multiplies blindly, so those\n' +
        '    markets get wrong USD neighbours on the live market pages.',
    );
  }

  if (DRY) {
    console.log('\n  --dry-run: nothing written');
    return;
  }

  fs.writeFileSync(
    OUT,
    JSON.stringify({
      updated_at: bundle.updated_at || null,
      built: TODAY,
      convention: registry.convention,
      assumptions: { kwhPer100km: 18, lPer100km: 7.0 },
      markets: out,
    }),
  );
  console.log(`\n  wrote assets/ev-charging-data.json (${covered.length} markets)`);

  /* Pages. Only markets that actually have a charging row get one — a page whose
     table is nothing but petrol prices is a fuel page with a misleading title. */
  const publishable = Object.values(out).filter((m) => m.charging.length > 0);
  fs.mkdirSync(PAGE_DIR, { recursive: true });
  for (const m of publishable) {
    const dir = path.join(PAGE_DIR, m.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'index.html'),
      renderMarketPage(m, {
        homeRate: homeRates.rates[m.iso2] || null,
        notes: (registry.market_notes || {})[m.iso2] || [],
      }),
    );
  }
  fs.writeFileSync(path.join(PAGE_DIR, 'index.html'), renderIndex(publishable));

  const indexableCount = publishable.filter((m) => m.indexable).length;
  console.log(
    `  wrote /electricity + ${publishable.length} market page(s) → electricity/ ` +
      `(${indexableCount} indexable, ${publishable.length - indexableCount} noindex)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
