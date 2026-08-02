#!/usr/bin/env node
/**
 * Static generator for /fuel-prices/{market}, the region hubs, and /fuel-prices.
 *
 *   node scripts/build-market-pages.mjs                    # all 196 markets
 *   node scripts/build-market-pages.mjs --pilot            # 20-market subset
 *   node scripts/build-market-pages.mjs --dry-run          # report, write nothing
 *   node scripts/build-market-pages.mjs --refresh-snapshot # also rewrite the fallback
 *
 * Data comes from the same home-bundle payload the cron writes to KV. If the
 * bundle can't be fetched, the build falls back to `data/prices-snapshot.json`
 * so a deploy never depends on the site already being up.
 *
 * Guard rails, in order of importance:
 *   - fail if fewer than MIN_RESOLVED markets produce prices (never ship empty pages)
 *   - never fail for a stale market: build it, noindex it, keep it out of the sitemap
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMarkets, REGIONS, ORIGIN } from './lib/market-data.mjs';
import { renderMarketPage, renderRegionHub, renderIndex, unmatchedSourceKeys } from './lib/market-page.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'fuel-prices');
/* Per-market OG cards. Generated at build (served from outputDirectory ".") and
   gitignored — 196 binaries don't belong in git, and every deploy re-renders
   them from that day's prices. */
const OG_DIR = path.join(ROOT, 'og');
const SHARE_OG_DIR = path.join(OG_DIR, 'share');
/* Written into api/ so the share route can trust a slug without a data lookup.
   Vercel runs the build command before it bundles functions, so a fresh list
   ships with every deploy; the committed copy is what local dev and any
   build-less environment read. */
const SLUG_MODULE = path.join(ROOT, 'api', '_lib', 'market-slugs.js');
const SNAPSHOT = path.join(ROOT, 'data', 'prices-snapshot.json');

const BUNDLE_URL = process.env.PPX_BUNDLE_URL || `${ORIGIN}/api/home-bundle`;
const MIN_RESOLVED = 190;

/**
 * `--pilot` publishes this subset instead of all 196, ordered by
 * English-searching × volume × weak-incumbent (see SEO-PLAN.md). Kept as an escape
 * hatch if Search Console ever says the template is being read as thin.
 */
const PILOT = [
  'IN', 'PH', 'NG', 'PK', 'MY', 'SG', 'ZA', 'KE', 'GH', 'AE',
  'GB', 'AU', 'IE', 'NZ', 'CA', 'BD', 'LK', 'TZ', 'UG', 'US',
];

const args = process.argv.slice(2);
const PILOT_ONLY = args.includes('--pilot');
const ALL = !PILOT_ONLY;
const DRY = args.includes('--dry-run');
const REFRESH_SNAPSHOT = args.includes('--refresh-snapshot');

/* ------------------------------------------------------------------------- */

async function loadBundle() {
  try {
    const res = await fetch(BUNDLE_URL, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bundle = await res.json();
    if (!bundle || !bundle.sheets) throw new Error('bundle has no sheets');
    console.log(`  bundle: fetched from ${BUNDLE_URL}`);

    // The snapshot is a break-glass fallback, not a cache. Rewriting 1.2 MB on every
    // build would add ~70 MB/year of git history once the daily rebuild runs, and a
    // stale fallback costs nothing: markets it makes stale simply get noindexed.
    const bootstrap = !fs.existsSync(SNAPSHOT);
    if (!DRY && (bootstrap || REFRESH_SNAPSHOT)) {
      fs.mkdirSync(path.dirname(SNAPSHOT), { recursive: true });
      fs.writeFileSync(SNAPSHOT, JSON.stringify(bundle));
      console.log(`  bundle: snapshot ${bootstrap ? 'created' : 'refreshed'} → data/prices-snapshot.json`);
    }
    return bundle;
  } catch (err) {
    console.warn(`  bundle: fetch failed (${err.message}); falling back to snapshot`);
    if (!fs.existsSync(SNAPSHOT)) {
      throw new Error('No bundle and no data/prices-snapshot.json — cannot build market pages.');
    }
    return JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
  }
}

function writePage(relDir, html) {
  const dir = path.join(OUT_DIR, relDir);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
}

/** Same region, closest petrol price in USD — genuinely useful, not filler. */
function neighboursFor(market, published) {
  if (!market.region) return [];
  const usd = (m) => (m.fx ? m.latest.prices[m.headlineGrade] * m.fx : null);
  const price = usd(market);
  return published
    .filter(
      (m) =>
        m.iso2 !== market.iso2 &&
        m.region &&
        m.region.slug === market.region.slug &&
        m.latest.prices[m.headlineGrade] != null,
    )
    .sort((a, b) => {
      if (price == null || !a.fx || !b.fx) return 0;
      return Math.abs(usd(a) - price) - Math.abs(usd(b) - price);
    })
    .slice(0, 5);
}

function buildSitemap(published) {
  const staticPages = [
    { loc: `${ORIGIN}/`, priority: null },
    { loc: `${ORIGIN}/fuel-prices`, priority: null },
    { loc: `${ORIGIN}/tools/fuel-surcharge`, priority: null },
    { loc: `${ORIGIN}/about`, priority: null },
    { loc: `${ORIGIN}/faq`, priority: null },
    { loc: `${ORIGIN}/api`, priority: null },
    { loc: `${ORIGIN}/careers`, priority: null },
    { loc: `${ORIGIN}/investors`, priority: null },
    { loc: `${ORIGIN}/privacy`, priority: null },
    { loc: `${ORIGIN}/terms`, priority: null },
  ];

  const today = new Date().toISOString().slice(0, 10);
  const indexable = published.filter((m) => m.indexable);

  const regionSlugs = [...new Set(indexable.map((m) => m.region && m.region.slug).filter(Boolean))];

  const urls = [
    ...staticPages.map((p) => `  <url>\n    <loc>${p.loc}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`),
    ...regionSlugs.map(
      (slug) => `  <url>\n    <loc>${ORIGIN}/fuel-prices/${slug}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`,
    ),
    // Per-market lastmod is that market's own publication date, not the build date.
    ...indexable.map(
      (m) => `  <url>\n    <loc>${ORIGIN}/fuel-prices/${m.slug}</loc>\n    <lastmod>${m.latest.date}</lastmod>\n  </url>`,
    ),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}

/* ------------------------------------------------------------------------- */

async function main() {
  console.log('build-market-pages');
  const bundle = await loadBundle();

  const { markets, skipped } = buildMarkets(bundle);
  console.log(`  markets: ${markets.length} resolved, ${skipped.length} skipped`);
  for (const s of skipped) console.log(`    ! ${s.iso2} ${s.name}: ${s.reason}`);

  if (markets.length < MIN_RESOLVED) {
    console.error(
      `\nFAIL: only ${markets.length} of 196 markets resolved (minimum ${MIN_RESOLVED}).\n` +
        'Refusing to ship market pages from a bad bundle.',
    );
    process.exit(1);
  }

  const published = ALL ? markets : markets.filter((m) => PILOT.includes(m.iso2));
  if (!ALL) {
    const missing = PILOT.filter((iso) => !published.some((m) => m.iso2 === iso));
    if (missing.length) console.warn(`  ! pilot markets absent from bundle: ${missing.join(', ')}`);
  }

  const indexable = published.filter((m) => m.indexable);
  const blocked = published.filter((m) => !m.indexable);

  console.log(`  publishing: ${published.length} pages (${indexable.length} indexable, ${blocked.length} noindex)`);
  for (const m of blocked) console.log(`    noindex ${m.iso2} ${m.name}: ${m.blockReasons.join('; ')}`);

  // Region hubs list every published market in the region, indexed or not.
  const byRegion = {};
  for (const m of published) {
    if (!m.region) continue;
    if (!byRegion[m.region.slug]) byRegion[m.region.slug] = { region: m.region, markets: [] };
    byRegion[m.region.slug].markets.push(m);
  }

  if (DRY) {
    console.log('\n  --dry-run: no files written');
    console.log(`  would write ${published.length} market pages, ${Object.keys(byRegion).length} hubs, 1 index, sitemap.xml`);
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  /* Slug → display name for the /s/<slug> share route. The route renders the
     name straight into og:title, so this list is also what stops a crafted URL
     unfurling attacker-chosen text under our domain: anything not in it 404s. */
  function writeMarketSlugs(markets) {
    const map = {};
    for (const m of markets.slice().sort((a, b) => (a.slug < b.slug ? -1 : 1))) map[m.slug] = m.name;
    const body =
      '/* GENERATED by scripts/build-market-pages.mjs — do not edit by hand.\n' +
      '   Slug → display name for the /s/<slug> share route. Committed so local dev\n' +
      '   works without a build; regenerated on every deploy. */\n' +
      `export const MARKET_SLUGS = ${JSON.stringify(map, null, 2)};\n`;
    fs.writeFileSync(SLUG_MODULE, body);
    console.log(`  wrote ${Object.keys(map).length} slugs → api/_lib/market-slugs.js`);
  }

  /* OG share cards first, so a page only points at a card that actually
     rendered (market.ogCard). The renderer is imported lazily and inside a
     try/catch: satori + @resvg/resvg-js is a native dep, and if it can't load on
     the build platform the pages must still ship on the generic brand image —
     never a broken build. */
  let renderOgCardPng = null;
  try {
    ({ renderOgCardPng } = await import('./lib/og-card.mjs'));
  } catch (err) {
    console.warn(`  ! OG card renderer unavailable, using fallback image: ${err && err.message ? err.message : err}`);
  }
  if (renderOgCardPng) {
    fs.mkdirSync(OG_DIR, { recursive: true });
    let ogOk = 0;
    let ogFail = 0;
    for (const m of published) {
      try {
        const png = await renderOgCardPng(m);
        fs.writeFileSync(path.join(OG_DIR, `${m.slug}.png`), png);
        m.ogCard = true;
        ogOk += 1;
      } catch (err) {
        ogFail += 1;
        if (ogFail <= 3) console.warn(`  ! og card ${m.iso2} ${m.name}: ${err && err.message ? err.message : err}`);
      }
    }
    console.log(`  wrote ${ogOk} OG cards → og/${ogFail ? ` (${ogFail} failed, using fallback image)` : ''}`);
  }

  /* Share cards for the in-app share link (/s/<slug>). Separate from the page
     cards above because these carry no price — see lib/og-share-card.mjs. Same
     lazy import and same never-fail-the-build stance. */
  let renderShareCardPng = null;
  try {
    ({ renderShareCardPng } = await import('./lib/og-share-card.mjs'));
  } catch (err) {
    console.warn(`  ! share card renderer unavailable: ${err && err.message ? err.message : err}`);
  }
  if (renderShareCardPng) {
    fs.mkdirSync(SHARE_OG_DIR, { recursive: true });
    let ok = 0;
    let fail = 0;
    for (const m of published) {
      try {
        fs.writeFileSync(path.join(SHARE_OG_DIR, `${m.slug}.png`), await renderShareCardPng(m.name));
        ok += 1;
      } catch (err) {
        fail += 1;
        if (fail <= 3) console.warn(`  ! share card ${m.slug}: ${err && err.message ? err.message : err}`);
      }
    }
    console.log(`  wrote ${ok} share cards → og/share/${fail ? ` (${fail} failed)` : ''}`);
  }

  writeMarketSlugs(published);

  for (const m of published) {
    writePage(m.slug, renderMarketPage(m, neighboursFor(m, published)));
  }
  for (const { region, markets: rm } of Object.values(byRegion)) {
    writePage(region.slug, renderRegionHub(region, rm));
  }
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), renderIndex(byRegion, published.length, indexable.length));
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), buildSitemap(published));

  /* Diesel index for the public surcharge calculator (/tools/fuel-surcharge).
     Built from the fully-resolved bundle so it's complete and stable, unlike the
     live-aggregating /api/v1/prices which drops markets under load. Daily-fresh,
     tiny, CDN-cached — same reliability story as the market pages. */
  {
    const dieselMarkets = published
      .map((m) => {
        const d = m.latest && m.latest.prices ? m.latest.prices.diesel : null;
        if (d == null || !Number.isFinite(+d)) return null;
        return {
          code: m.iso2,
          name: m.name,
          currency: m.currency,
          diesel: +(+d).toFixed(4),
          asOf: m.latest.date,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name));
    fs.writeFileSync(
      path.join(ROOT, 'assets', 'fuel-surcharge-data.json'),
      JSON.stringify({ updated_at: bundle.updated_at || null, markets: dieselMarkets }),
    );
    console.log(`  wrote assets/fuel-surcharge-data.json (${dieselMarkets.length} diesel markets)`);
  }

  console.log(`\n  wrote ${published.length} market pages → fuel-prices/`);
  console.log(`  wrote ${Object.keys(byRegion).length} region hubs`);
  console.log(`  wrote fuel-prices/index.html`);
  console.log(`  wrote sitemap.xml (${indexable.length} market URLs + ${Object.keys(byRegion).length} hubs + 9 static)`);
  // A registry entry matching no market renders nowhere, so the page quietly
  // claims "not yet documented" for a market we did document. Surface it.
  const orphans = unmatchedSourceKeys();
  if (orphans.length) {
    console.warn(`\n  ⚠ source-registry entries matched no market: ${orphans.join(', ')}`);
    if (ALL) console.warn('     (full build — these are real typos or naming drift, not pilot gaps)');
  }

  console.log(`\n  ${ALL ? 'FULL (196 markets)' : 'PILOT'} build complete.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
