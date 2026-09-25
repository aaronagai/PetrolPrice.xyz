#!/usr/bin/env node
/**
 * Renders /methodology from data/source-registry.json.
 *
 * The page states how each market's price is obtained and names the official
 * publisher for it. The registry's `status` decides the wording, and that
 * distinction is the whole point:
 *
 *   active   → the pipeline reads that publisher directly ("Primary feed")
 *   verified → the publisher exists and is used to cross-check, but the pipeline
 *              does not read it ("Cross-checked")
 *
 * A market never renders as a primary feed unless the pipeline actually reads it.
 * Overstating provenance on the page whose job is provenance would be the single
 * most damaging thing this site could publish.
 *
 * Usage: node scripts/build-methodology.mjs [--dry-run]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEME_BOOT } from './lib/theme-boot.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const REGISTRY = path.join(ROOT, 'data', 'source-registry.json');
const SNAPSHOT = path.join(ROOT, 'data', 'prices-snapshot.json');
const OUT_DIR = path.join(ROOT, 'methodology');
const BUNDLE_URL = process.env.PPX_BUNDLE_URL || 'https://petrolprice.xyz/api/home-bundle';
const DRY = process.argv.includes('--dry-run');

const ltHeader = readFileSync(path.join(ROOT, 'partials/lt-header.html'), 'utf8').trimEnd();
const ltFooter = readFileSync(path.join(ROOT, 'partials/lt-footer.html'), 'utf8')
  .replace(/class="lt-easter"/, 'class="lt-easter lt-easter--compact"')
  .trimEnd();

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const titleCase = (s) => String(s).replace(/_/g, ' ')
  .replace(/\b\w/g, (c) => c.toUpperCase());

async function liveMarkets() {
  try {
    const res = await fetch(BUNDLE_URL, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bundle = await res.json();
    const names = Object.keys(bundle.sheets || {});
    // Malaysia is served by its own API rather than the sheet pipeline, so it is
    // absent from `sheets` by design — see CLAUDE.md. Count it anyway.
    if (bundle.my && !names.some((n) => n.toLowerCase() === 'malaysia')) names.push('Malaysia');
    return names;
  } catch (err) {
    console.warn(`  bundle: fetch failed (${err.message}); falling back to snapshot`);
    try {
      return Object.keys(JSON.parse(readFileSync(SNAPSHOT, 'utf8')).sheets || {});
    } catch {
      return [];
    }
  }
}

/** Flatten the registry: the EU bulletin is one entry covering many markets. */
function expand(registry) {
  const out = new Map();
  for (const [key, entry] of Object.entries(registry.markets)) {
    if (Array.isArray(entry.applies_to)) {
      for (const m of entry.applies_to) out.set(m, { ...entry, market: m });
    } else {
      out.set(key, { ...entry, market: key });
    }
  }
  return out;
}

const registry = JSON.parse(readFileSync(REGISTRY, 'utf8'));
const documented = expand(registry);
const markets = await liveMarkets();

const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '_');
const liveNorm = new Set(markets.map(norm));

const primary = [...documented.values()].filter((e) => e.status === 'active');
const crossChecked = [...documented.values()].filter((e) => e.status === 'verified');
const documentedNames = new Set([...documented.keys()]);
const undocumented = markets.filter((m) => !documentedNames.has(norm(m)));

/**
 * A reader must be able to tell a statutory regulator from a motoring club.
 * Presenting AAA and Kenya's EPRA as interchangeable "publishers" would be
 * the quiet kind of overclaim this page exists to prevent.
 */
const KIND_LABEL = {
  government: 'Government',
  'government-regulator': 'Regulator',
  'state-corporation': 'State-owned',
  industry: 'Industry body',
  commercial: 'Private',
  media: 'Media',
};

const row = (e) => `        <tr>
          <td>${esc(titleCase(e.market))}</td>
          <td>${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${esc(e.authority)}</a>` : esc(e.authority)}<span class="mth-kind">${esc(KIND_LABEL[e.kind] || '')}</span></td>
          <td>${esc(e.cadence || '—')}</td>
        </tr>`;

const byName = (a, b) => a.market.localeCompare(b.market);

const GOV_KINDS = new Set(['government', 'government-regulator', 'state-corporation']);
const govCount = [...documented.values()].filter((e) => GOV_KINDS.has(e.kind)).length;
const nonGovCount = documented.size - govCount;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  ${THEME_BOOT}
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="application-name" content="PetrolPrice" />
  <meta name="theme-color" content="#ffffff" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=4" />
  <link rel="icon" type="image/png" href="/assets/brand/favicons/favicon-64.png?v=1" />
  <script>
    (function () {
      try {
        var h = window.location.hostname;
        var staging = h === 'staging.petrolprice.xyz' || h.endsWith('.staging.petrolprice.xyz');
        if (h !== 'localhost' && h !== '127.0.0.1' && !staging) return;
        var icon = document.querySelector('link[rel="icon"]');
        if (icon) icon.href = '/assets/brand/favicons/favicon-mono-64.png';
        document.querySelectorAll('link[rel="apple-touch-icon"]').forEach(function (el) {
          el.href = '/assets/brand/favicons/apple-touch-icon-mono.png';
        });
        var manifest = document.querySelector('link[rel="manifest"]');
        if (manifest) manifest.href = '/manifest-staging.webmanifest';
      } catch (_) {}
    })();
  </script>
  <title>Methodology | PetrolPrice.xyz</title>
  <meta name="description" content="How PetrolPrice.xyz collects, checks and publishes retail fuel prices — sources per market, publication cadence, freshness rules, units and corrections policy." />
  <link rel="canonical" href="https://petrolprice.xyz/methodology" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://petrolprice.xyz/methodology" />
  <meta property="og:title" content="Methodology — PetrolPrice.xyz" />
  <meta property="og:description" content="How PetrolPrice.xyz collects, checks and publishes retail fuel prices — sources per market, publication cadence, freshness rules, units and corrections policy." />
  <meta property="og:image" content="https://petrolprice.xyz/assets/brand/og-image.png?v=4" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="petrolprice.xyz" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="Methodology — PetrolPrice.xyz" />
  <meta name="twitter:description" content="How PetrolPrice.xyz collects, checks and publishes retail fuel prices — sources per market, publication cadence, freshness rules, units and corrections policy." />
  <meta name="twitter:image" content="https://petrolprice.xyz/assets/brand/og-image.png?v=4" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link
    rel="stylesheet"
    href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@600&family=Inter:wght@400;500;600&display=swap"
    media="print"
    onload="this.media='all'"
  />
  <noscript>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@600&family=Inter:wght@400;500;600&display=swap" />
  </noscript>
  <link rel="stylesheet" href="/assets/lt-shell.css?v=11" />
  <link rel="stylesheet" href="/assets/careers.css?v=12" />
  <style>
    .mth-table { width: 100%; border-collapse: collapse; margin: 12px 0 4px; font-size: 14px; }
    .mth-table th, .mth-table td { text-align: left; padding: 8px 10px; border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent); vertical-align: top; }
    .mth-table th { font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.6; }
    .mth-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .mth-note { font-size: 13px; opacity: 0.7; margin: 6px 0 0; }
    .mth-kind { display: block; font-size: 12px; opacity: 0.55; margin-top: 2px; }
    .mth-count { font-variant-numeric: tabular-nums; font-weight: 600; }
  </style>
  <script>
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  </script>
  <script defer src="/_vercel/insights/script.js"></script>
  <script defer src="/assets/posthog.min.js?v=2"></script>
  <script>
    window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };
  </script>
  <script defer src="/_vercel/speed-insights/script.js"></script>
</head>
<body class="lt-page">
${ltHeader}

  <main class="careers-main">
    <h1 class="careers-title">Methodology</h1>
    <p class="careers-page-lede">How our fuel-price data is collected, checked, dated and made usable in the app, MCP server and API. Last updated ${esc(registry.updated)}.</p>

    <div class="careers-intro">
      <p>We publish retail pump prices for ${markets.length} markets. This page states where each number comes from, how often it changes, and what we do when it is wrong. The same source discipline feeds the free app, free MCP history window and paid API. If something here is unclear or you believe a figure is incorrect, write to <a href="mailto:hello@petrolprice.xyz">hello@petrolprice.xyz</a> and we will look at it.</p>
    </div>

      <hr class="careers-rule" aria-hidden="true" />

      <h2 class="careers-section-title">How a price reaches this site</h2>
      <div class="careers-intro">
        <p>An automated pipeline runs daily. Prices arrive by one of two routes, and the table below tells you which applies to each market.</p>
        <p><strong>Primary feed.</strong> The pipeline reads the market&rsquo;s official publisher directly &mdash; a ministry, regulator, statistics office or national motoring body. <span class="mth-count">${primary.length}</span> markets are on a primary feed today.</p>
        <p><strong>Aggregated and cross-checked.</strong> The price is collected from published public sources and checked against the official publisher named in the table. Where a regulator sets the price by law, that published figure is the reference.</p>
        <p><strong>Not every publisher is a government.</strong> Of the <span class="mth-count">${documented.size}</span> markets documented below, <span class="mth-count">${govCount}</span> name a government department, statutory regulator or state-owned corporation. The other <span class="mth-count">${nonGovCount}</span> name a motoring association, industry body or private publisher, because in those markets no government agency publishes retail pump prices &mdash; often precisely because the market is deregulated. The <em>Type</em> column says which is which, and you should weigh them differently.</p>
        <p>We are steadily converting markets from the second route to the first. This page is generated from the source registry in our codebase, so the counts above are the live state rather than an aspiration.</p>
      </div>

      <hr class="careers-rule" aria-hidden="true" />

      <h2 class="careers-section-title">Reference source by market</h2>
      <div class="careers-intro">
        <p>The authoritative reference we publish against for each market, and how often it updates.</p>
      </div>
      <div class="mth-scroll">
        <table class="mth-table">
          <thead><tr><th>Market</th><th>Reference</th><th>Cadence</th></tr></thead>
          <tbody>
${[...primary, ...crossChecked].sort(byName).map(row).join('\n')}
          </tbody>
        </table>
      </div>
      <p class="mth-note">A further <span class="mth-count">${undocumented.length}</span> markets do not yet have a documented reference on this page. We are working through them; until a market appears above, treat its figure as an aggregated public estimate.</p>

      <hr class="careers-rule" aria-hidden="true" />

      <h2 class="careers-section-title">Freshness</h2>
      <div class="careers-intro">
        <p>Markets publish at very different rhythms. A weekly market that has not moved in three weeks is stale; a market that publishes twice a year is not. So we do not use a fixed cut-off. A market is flagged stale only when it is overdue <em>relative to its own publication rhythm</em> &mdash; the greater of 14 days or twice its median gap between updates, capped at 120 days.</p>
        <p>Stale markets are still shown, clearly marked, and are excluded from our sitemap and search indexing until they refresh.</p>
      </div>

      <h2 class="careers-section-title">Units, currency and grades</h2>
      <div class="careers-intro">
        <p>All prices are published <strong>per litre in the market&rsquo;s local currency</strong>, including markets that quote in gallons domestically &mdash; United States figures are converted from US gallons at 3.785411784 litres. Grade names are mapped to a common set (entry, regular, premium, diesel and market-specific variants) because a &ldquo;RON 95&rdquo; in one market is not the same product as in another. Where a market reports by region, province or fuel brand, we keep that dimension rather than flattening it to a single national average.</p>
      </div>

      <h2 class="careers-section-title">Natural gas</h2>
      <div class="careers-intro">
        <p>The <a href="https://app.petrolprice.xyz/natural-gas">natural gas page</a> publishes what a household that <strong>heats with gas</strong> pays <strong>per kWh, all taxes, levies and fixed charges in</strong>, in local currency &mdash; per kWh rather than per cubic metre so it can be read beside electricity. In Europe the figure is Eurostat&rsquo;s band D2 (20&ndash;199 GJ a year, series <code>nrg_pc_202</code>); euro-area markets are taken in euros throughout, because Eurostat&rsquo;s &ldquo;national currency&rdquo; series changes unit when a country adopts the euro. The United States row is the EIA&rsquo;s average residential price, which already includes every tax and charge, weighted by residential volume into half-years and converted from thousand cubic feet at 1,036 Btu per cubic foot. Great Britain after 2020 is the Ofgem default-tariff cap for Direct Debit customers, with the daily standing charge spread over Ofgem&rsquo;s typical 11,500 kWh a year.</p>
        <p>These are official statistics, not live tariffs: Eurostat publishes half-years about nine months after they end. Every figure is dated to the <strong>period it describes</strong>, never to the day we collected it, and each row says which period that is. Markets whose newest official figure is more than three years old (Poland, Ukraine, Albania) are left out rather than shown as current.</p>
      </div>

      <h2 class="careers-section-title">Jet fuel</h2>
      <div class="careers-intro">
        <p>The <a href="https://app.petrolprice.xyz/jet-fuel">jet fuel page</a> uses the same units rule &mdash; <strong>per litre in local currency</strong> &mdash; but its figures are not all the same kind of price, and each row says which it is. The United States row is the <strong>US Gulf Coast spot price</strong> (EIA, via FRED), a wholesale benchmark converted from US gallons; it is not what any airport charges. The other rows are <strong>posted airport prices</strong> from the body that sets or publishes them: Mexico City from Aeropuertos y Servicios Auxiliares (Pemex price plus storage and hydrant delivery, before VAT, weekly); Lusaka from Zambia&rsquo;s Energy Regulation Board; Delhi from IndianOil; Jakarta from Pertamina; Bangladesh from its Energy Regulatory Commission. Where a market prices domestic and international flights separately, we show the domestic price.</p>
        <p>We do not republish the IATA/Platts regional jet fuel index: it is licensed data. The page&rsquo;s benchmark chart sets US Gulf Coast jet fuel against Brent crude, both per barrel, so the refining margin between them is visible.</p>
        <p>The Singapore row is the Singapore jet fuel benchmark as Korean Air discloses it each month to set its fuel surcharge, converted from barrels at 158.987 litres. <strong>Airline fuel surcharges</strong> &mdash; what airlines add to each ticket for fuel &mdash; come from each airline&rsquo;s own announcement or, in the Philippines, the Civil Aeronautics Board&rsquo;s cap. Each amount is one way, per passenger, per flight, in the currency the airline charges, dated from the first ticketing day it applies to. Where an airline&rsquo;s site cannot be read automatically the amount is typed from its announcement, and the page says so.</p>
      </div>

      <h2 class="careers-section-title">Corrections</h2>
      <div class="careers-intro">
        <p>Historical figures are occasionally corrected &mdash; a source restates a number, or we find a parsing error. When that happens we fix the series rather than leaving a known-wrong value in place. If a correction affects a figure you have already cited, write to us and we will tell you exactly what changed and when.</p>
      </div>

      <h2 class="careers-section-title">Independence</h2>
      <div class="careers-intro">
        <p>We do not trade fuel, and we take no payment from fuel retailers, distributors or regulators to influence a published price. Where our own figure disagrees with an official publisher, the official publisher is right and we correct ours.</p>
      </div>

      <h2 class="careers-section-title">Citing this data</h2>
      <div class="careers-intro">
        <p>Cite the market page you used, with the date you retrieved it &mdash; prices change and the page you saw is a point in time. For example:</p>
        <p><em>PetrolPrice.xyz (${new Date().getFullYear()}). Retail fuel prices: Malaysia. Retrieved ${esc(new Date().toISOString().slice(0, 10))}, from https://petrolprice.xyz/fuel-prices/malaysia</em></p>
      <p>For machine access see the <a href="/mcp">MCP server</a>.</p>
    </div>
  </main>

${ltFooter}
  <script defer src="/assets/lt-shell.js?v=3"></script>
</body>
</html>
`;

console.log('Methodology page');
console.log(`  primary feeds      : ${primary.length}`);
console.log(`  cross-checked      : ${crossChecked.length}`);
console.log(`  undocumented       : ${undocumented.length} of ${markets.length} live markets`);

if (DRY) {
  console.log('  --dry-run: nothing written');
} else {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(path.join(OUT_DIR, 'index.html'), html);
  console.log(`  ✓ methodology/index.html (${(html.length / 1024).toFixed(1)} KB)`);
}
