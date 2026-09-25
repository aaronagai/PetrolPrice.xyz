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
import { buildMarkets, urlSlug } from './lib/market-data.mjs';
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

/** ISO numeric id → ISO2, from the dashboard's country names (assets/config.js). */
function numericToIso2() {
  const byName = new Map(COUNTRIES.map((c) => [c.name, c.iso2]));
  const src = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8');
  const cs = src.slice(src.indexOf('const COUNTRIES = {'));
  const out = { 384: 'CI' }; // Côte d'Ivoire: the apostrophe defeats the quote match
  for (const m of cs.matchAll(/(\d+):\s*\{\s*name:\s*(["'])((?:(?!\2).)+)\2/g)) {
    if (!out[m[1]] && byName.has(m[3])) out[m[1]] = byName.get(m[3]);
  }
  return out;
}

/**
 * A rough centre per country: the mean of its outline's points in the map's
 * own world file (assets/countries-110m.json, TopoJSON keyed by ISO numeric).
 * Good enough to order neighbours; not a geographic centroid.
 */
function centroids(iso2Of) {
  const topo = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'countries-110m.json'), 'utf8'));
  const [sx, sy] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  const arcs = topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * sx + tx, y * sy + ty];
    });
  });
  const out = {};
  for (const g of topo.objects.countries.geometries) {
    const iso2 = iso2Of[String(+g.id)];
    if (!iso2 || !g.arcs) continue;
    const rings = g.type === 'Polygon' ? g.arcs : g.type === 'MultiPolygon' ? g.arcs.flat() : [];
    let n = 0;
    let lon = 0;
    let lat = 0;
    for (const ring of rings) {
      for (const i of ring) {
        for (const [x, y] of arcs[i < 0 ? ~i : i]) {
          lon += x;
          lat += y;
          n++;
        }
      }
    }
    if (n) out[iso2] = [lon / n, lat / n];
  }
  return out;
}

/** Great-circle distance, km. */
function km([lon1, lat1], [lon2, lat2]) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

/**
 * Per market, its neighbours for the Highlights "near you" cards: the
 * dashboard's own map (DASHBOARD_COUNTRY_NEIGHBORS in assets/config.js, keyed
 * by ISO numeric id), and for the markets it does not cover, others in the
 * same region. Four at most — the card shows your market and three near it.
 */
function neighbours() {
  const out = {};
  try {
    const src = fs.readFileSync(path.join(ROOT, 'assets', 'config.js'), 'utf8');
    const iso2Of = numericToIso2();
    const nb = src.slice(src.indexOf('const DASHBOARD_COUNTRY_NEIGHBORS'));
    const body = nb.slice(nb.indexOf('{') + 1, nb.indexOf('});'));
    for (const m of body.matchAll(/(\d+):\s*\[([^\]]*)\]/g)) {
      const self = iso2Of[m[1]];
      if (!self) continue;
      const list = m[2].split(',').map((x) => iso2Of[x.trim()]).filter((x) => x && x !== self);
      if (list.length) out[self] = [...new Set(list)].slice(0, 4);
    }
  } catch (err) {
    console.warn(`  ! neighbours: ${err.message}`);
  }
  try {
    const { markets } = buildMarkets(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'prices-snapshot.json'), 'utf8')));
    const centre = centroids(numericToIso2());
    const byRegion = new Map();
    for (const m of markets) {
      const r = m.region && m.region.slug;
      if (!r) continue;
      if (!byRegion.has(r)) byRegion.set(r, []);
      byRegion.get(r).push(m.iso2);
    }
    for (const m of markets) {
      if (out[m.iso2]) continue;
      const same = (byRegion.get(m.region && m.region.slug) || []).filter((x) => x !== m.iso2);
      /* Nearest first by centroid; alphabetical only where the map has no shape. */
      const here = centre[m.iso2];
      if (here) same.sort((a, b) => (centre[a] ? km(here, centre[a]) : 1e9) - (centre[b] ? km(here, centre[b]) : 1e9));
      if (same.length) out[m.iso2] = same.slice(0, 4);
    }
  } catch (err) {
    console.warn(`  ! regional neighbours: ${err.message}`);
  }
  return out;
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

data.near = neighbours();
/* USD per unit, per currency, from the fuel workbook's own rates — the
   Highlights cards rank a market and its neighbours cheapest first in USD,
   as the dashboard's do. */
try {
  const { markets } = buildMarkets(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'prices-snapshot.json'), 'utf8')));
  data.fx = { USD: 1 };
  for (const m of markets) if (m.currency && Number.isFinite(m.fx) && m.fx > 0) data.fx[m.currency] = m.fx;
} catch (err) {
  console.warn(`  ! fx: ${err.message}`);
}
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
