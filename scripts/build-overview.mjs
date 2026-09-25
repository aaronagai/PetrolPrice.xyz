#!/usr/bin/env node
/**
 * Build `/home` (the bento overview) and `assets/overview-data.json`.
 *
 * Runs after the utility builds, because it reads what they wrote:
 * assets/ev-charging-data.json, water-data.json, gas-data.json, plus the jet
 * fuel benchmark and the intelligence snapshot in data/. Nothing here fetches;
 * the live tiles are `/api/overview`'s job.
 *
 *   node scripts/build-overview.mjs [--dry-run]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildOverviewData } from './lib/overview-data.mjs';
import { renderOverviewPage } from './lib/overview-page.mjs';
import { urlSlug } from './lib/market-data.mjs';
import { COUNTRIES, PER_REGION_KEY_BY_COUNTRY, normalizedSheetRows } from '../api/_lib/v1-common.js';

/* Names people type that the registry spells differently. */
const SEARCH_ALIASES = {
  GB: 'uk britain great britain england',
  US: 'usa us america',
  AE: 'uae emirates dubai',
  KR: 'korea',
  KP: 'korea',
  CZ: 'czech republic',
  TR: 'turkiye',
  NL: 'holland',
  CI: 'ivory coast',
};

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Per market, the place names its rows are split by: the fuel sheet's region
 * or provider column (read off the committed snapshot — names are stable, the
 * prices come live from /api/overview) and every electricity and water utility.
 */
function placeNames() {
  const out = {};
  const add = (iso2, name) => {
    const n = String(name || '').trim();
    if (!n) return;
    (out[iso2] = out[iso2] || new Set()).add(n);
  };
  try {
    const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'prices-snapshot.json'), 'utf8'));
    for (const c of COUNTRIES) {
      const dim = PER_REGION_KEY_BY_COUNTRY[c.iso2];
      const csv = dim && c.source === 'sheet' && bundle.sheets && bundle.sheets[c.sheet];
      if (!csv) continue;
      for (const r of normalizedSheetRows(c, csv)) add(c.iso2, r && r[dim]);
    }
  } catch (err) {
    console.warn(`  ! place names: ${err.message}`);
  }
  out.MY = out.MY || new Set();
  ['West Malaysia', 'East Malaysia', 'BUDI95'].forEach((n) => out.MY.add(n));
  for (const k of ['electricity', 'water', 'gas']) {
    for (const [iso2, m] of Object.entries(data[k].markets)) {
      for (const p of m.providers || []) add(iso2, p.p);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]));
}
const DRY = process.argv.includes('--dry-run');
const TODAY = new Date().toISOString().slice(0, 10);

function read(rel) {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  } catch (err) {
    console.warn(`  ! ${rel}: ${err.message} — that tile will say so`);
    return null;
  }
}

/* The utility pages' `?market=` row ids, read off what their builds just wrote. */
function rowIds(page) {
  try {
    const html = fs.readFileSync(path.join(ROOT, page, 'index.html'), 'utf8');
    return new Set([...html.matchAll(/data-ev-open="([^"]+)"/g)].map((m) => m[1]));
  } catch (_) {
    return new Set();
  }
}

const data = buildOverviewData({
  rowIds: { electricity: rowIds('electricity'), water: rowIds('water'), gas: rowIds('natural-gas') },
  electricity: read('assets/ev-charging-data.json'),
  water: read('assets/water-data.json'),
  gas: read('assets/gas-data.json'),
  jetBench: read('data/jetfuel-benchmark.json'),
  aiBundle: read('data/intelligence-snapshot.json'),
  today: TODAY,
});

console.log('build-overview');
console.log(`  electricity ${data.electricity.n} · water ${data.water.n} · gas ${data.gas.n} markets ranked`);
console.log(`  jet ${data.jet ? `${data.jet.latest.m} $${data.jet.latest.usdL}/L` : 'none'} · ai ${data.ai ? data.ai.models : 0} models`);

if (DRY) {
  console.log('  --dry-run: nothing written');
} else {
  fs.writeFileSync(path.join(ROOT, 'assets', 'overview-data.json'), JSON.stringify(data));
  /* The sidebar's ⌘K search (assets/app-rail.js): every market, by the slug
     the dashboard's ?country= reads (checked in overview.test.mjs), with the
     places inside it a reader might type instead — states, cities, fuel
     companies, utilities — so "texas" or "sabah" finds its own rows. */
  const places = placeNames();
  fs.writeFileSync(
    path.join(ROOT, 'assets', 'search-index.json'),
    JSON.stringify(
      COUNTRIES.map((c) => ({
        n: c.name,
        s: urlSlug(c.name),
        i: c.iso2,
        ...(SEARCH_ALIASES[c.iso2] ? { a: SEARCH_ALIASES[c.iso2] } : {}),
        ...(places[c.iso2] && places[c.iso2].length ? { r: places[c.iso2] } : {}),
      })).sort((a, b) => a.n.localeCompare(b.n)),
    ),
  );
  fs.mkdirSync(path.join(ROOT, 'home'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'home', 'index.html'), renderOverviewPage({ built: TODAY }));
  console.log('  wrote assets/overview-data.json, assets/search-index.json and /home');
}
