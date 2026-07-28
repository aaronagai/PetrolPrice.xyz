#!/usr/bin/env node
/**
 * Source-provenance audit — the seed of the source registry in BENCHMARK-PLAN.md.
 *
 * Classifies every live market by where its price actually comes from, mirroring
 * `dedicated_source_for()` and the MANUAL/dedicated blocks in pp-refresh.py.
 * Anything without a dedicated national source falls through to GlobalPetrolPrices,
 * which pp-refresh.py declares as "default for all markets".
 *
 * This exists because you cannot publish provenance you have not measured, and the
 * split between independent and third-party-derived coverage is a commercial fact,
 * not a detail.
 *
 * Usage: node scripts/audit-market-sources.mjs [--json] [--csv out.csv]
 */
import { writeFileSync } from 'node:fs';

const BUNDLE = 'https://petrolprice.xyz/api/home-bundle';

// Mirrors pp-refresh.py. Keep in step with it — a drift here is a false provenance claim.
const EU_BULLETIN_EUR = new Set(['austria', 'belgium', 'bulgaria', 'croatia', 'cyprus', 'estonia',
  'finland', 'france', 'germany', 'greece', 'ireland', 'italy', 'latvia', 'lithuania',
  'luxembourg', 'malta', 'netherlands', 'portugal', 'slovakia', 'slovenia', 'spain']);
const EU_BULLETIN_NONEURO = new Set(['czechia', 'denmark', 'hungary', 'poland', 'romania', 'sweden']);

const DEDICATED = {
  uk: ['gov.uk', 'UK Department for Energy Security & Net Zero — weekly road fuel prices'],
  usa: ['aaa', 'AAA Gas Prices (US national average)'],
  canada: ['caa', 'Canadian Automobile Association'],
  singapore: ['motorist.sg', 'Motorist.sg — per-provider pump prices'],
  indonesia: ['katadata', 'Katadata — Pertamina/BP/Vivo/Shell retail prices'],
  malaysia: ['manual', 'Hand-entered from the weekly government ceiling price'],
};

function classify(name) {
  const k = String(name).toLowerCase().replace(/\s+/g, '_');
  if (EU_BULLETIN_EUR.has(k)) return ['eu-oil-bulletin', 'European Commission Weekly Oil Bulletin', true];
  if (EU_BULLETIN_NONEURO.has(k)) return ['eu-oil-bulletin+ecb', 'EU Weekly Oil Bulletin, converted at ECB reference rate', true];
  if (DEDICATED[k]) return [...DEDICATED[k], true];
  return ['globalpetrolprices', 'GlobalPetrolPrices (pipeline default / fallback)', false];
}

const res = await fetch(BUNDLE, { headers: { 'User-Agent': 'petrolprice-sre-probe/source-audit' } });
if (!res.ok) {
  console.error(`✗ bundle fetch failed: ${res.status}`);
  process.exit(1);
}
const bundle = await res.json();
const markets = Object.keys(bundle.sheets || {}).sort();

const rows = markets.map((m) => {
  const [source, label, independent] = classify(m);
  return { market: m, source, label, independent };
});

const indep = rows.filter((r) => r.independent);
const derived = rows.filter((r) => !r.independent);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  const byS = rows.reduce((a, r) => { a[r.source] = (a[r.source] || 0) + 1; return a; }, {});
  console.log(`Source provenance — ${rows.length} live markets\n`);
  for (const [s, n] of Object.entries(byS).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(n).padStart(4)}  ${s}`);
  }
  const pct = Math.round((derived.length / rows.length) * 100);
  console.log(`\n  Independently sourced : ${indep.length} (${100 - pct}%)`);
  console.log(`  Derived from GPP      : ${derived.length} (${pct}%)`);
}

const csvArg = process.argv.indexOf('--csv');
if (csvArg >= 0 && process.argv[csvArg + 1]) {
  const out = process.argv[csvArg + 1];
  const lines = ['market,source,label,independent'];
  for (const r of rows) lines.push(`${r.market},${r.source},"${r.label}",${r.independent}`);
  writeFileSync(out, `${lines.join('\n')}\n`);
  console.log(`\n✓ ${rows.length} rows → ${out}`);
}
