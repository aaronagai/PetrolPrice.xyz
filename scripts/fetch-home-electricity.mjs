#!/usr/bin/env node
/**
 * Refreshes data/home-electricity-rates.json from every automated source we have.
 *
 *   node scripts/fetch-home-electricity.mjs             # fetch + write
 *   node scripts/fetch-home-electricity.mjs --dry-run   # report only
 *   node scripts/fetch-home-electricity.mjs --gaps      # list markets with no rate
 *
 * Sources live in scripts/lib/electricity-sources/ — one file each, tried in
 * order, first to return a market wins it. See that directory's index.mjs.
 *
 * Precedence, highest first:
 *   1. curated entries (`manual: true`) — a hand-read national tariff
 *   2. automated adapters, in registry order
 *
 * Curated always wins. A national regulator publishing the tariff a household
 * actually pays beats a cross-country statistical average, and it is the only
 * kind of source available for most of the world.
 *
 * Nothing here runs at deploy time. The build reads the committed JSON, so a
 * source going down can never take the site with it.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMarkets, ORIGIN } from './lib/market-data.mjs';
import { SOURCES } from './lib/electricity-sources/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'home-electricity-rates.json');

const DRY = process.argv.includes('--dry-run');
const GAPS = process.argv.includes('--gaps');
const TODAY = new Date().toISOString().slice(0, 10);

async function main() {
  console.log('fetch-home-electricity');

  const existing = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const curated = Object.entries(existing.rates).filter(([, r]) => r.manual);
  console.log(`  curated: ${curated.length} hand-sourced entr${curated.length === 1 ? 'y' : 'ies'}`);

  /* Currency comes from our own bundle, never from the source. Eurostat's NAC
     means "whatever this country uses" without naming it, and the label has to
     match what we already print elsewhere on the site. */
  const bundle = await fetch(`${ORIGIN}/api/home-bundle`, { headers: { accept: 'application/json' } }).then((r) =>
    r.json(),
  );
  const { markets } = buildMarkets(bundle);
  const currencyOf = new Map(markets.map((m) => [m.iso2, m.currency]));

  const rates = Object.fromEntries(curated);
  const skipped = [];
  const failures = [];

  for (const source of SOURCES) {
    let result;
    try {
      result = await source.fetchRates({ currencyOf, today: TODAY });
    } catch (err) {
      /* One bad source must not cost us the others. Report loudly, keep going —
         the previous run's figures stay in the file untouched. */
      failures.push(`${source.id}: ${err.message}`);
      console.log(`  ${source.id}: FAILED — ${err.message}`);
      continue;
    }

    let taken = 0;
    for (const r of result.rows) {
      const currency = currencyOf.get(r.iso2);
      if (!currency) {
        skipped.push(`${r.iso2} (${r.name}) — not a market we track`);
        continue;
      }
      if (rates[r.iso2]) {
        skipped.push(`${r.iso2} — ${rates[r.iso2].manual ? 'curated entry' : 'an earlier source'} takes precedence`);
        continue;
      }
      const prev = existing.rates[r.iso2] || {};
      rates[r.iso2] = {
        amount: r.amount,
        currency,
        /* Keep a hand-set provider label across automated refreshes. */
        ...(prev.provider ? { provider: prev.provider } : {}),
        basis: r.basis,
        period: r.period,
        authority: r.authority,
        url: r.url,
        confidence: r.confidence,
        verified: TODAY,
        source: source.id,
        /* How long this figure stays current, per its publisher's own rhythm —
           not a fixed clock. See DEFAULT_HOME_REVIEW_DAYS in lib/ev-charging.mjs. */
        reviewDays: source.reviewDays,
        ...(r.dataset ? { dataset: r.dataset } : {}),
      };
      taken += 1;
    }
    console.log(`  ${source.id}: ${taken} market(s) taken${result.note ? ` — ${result.note}` : ''}`);
  }

  const sorted = Object.fromEntries(Object.keys(rates).sort().map((k) => [k, rates[k]]));
  const next = { ...existing, version: 3, updated: TODAY, rates: sorted };

  const have = new Set(Object.keys(sorted));
  const missing = markets.filter((m) => !have.has(m.iso2));
  console.log(
    `\n  coverage: ${have.size} of ${markets.length} markets (${Math.round((have.size / markets.length) * 100)}%)`,
  );

  if (skipped.length) {
    console.log(`  ${skipped.length} row(s) skipped`);
    if (GAPS) for (const s of skipped) console.log(`    - ${s}`);
  }

  if (GAPS) {
    console.log(`\n  no rate yet (${missing.length}):`);
    for (const m of missing) console.log(`    ${m.iso2}  ${m.name}`);
  } else if (missing.length) {
    console.log(`  ${missing.length} market(s) still have no rate — run with --gaps to list them`);
  }

  /* Eurostat publishes twice a year, so this is months old by design — the
     freshness rule for it is cadence, not days. Say so rather than let it read
     as a live feed. */
  console.log('\n  NOTE: household tariffs are published, not traded. These are half-yearly to annual figures.');

  if (failures.length) {
    console.log(`\n  ${failures.length} source(s) failed: ${failures.join('; ')}`);
  }

  if (DRY) {
    console.log('  --dry-run: nothing written');
    return;
  }
  fs.writeFileSync(OUT, `${JSON.stringify(next, null, 2)}\n`);
  console.log('  wrote data/home-electricity-rates.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
