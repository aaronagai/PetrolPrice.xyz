/**
 * HTML renderer for `/fuel-prices/{market}` and the region hubs.
 *
 * Everything a search engine needs is in the raw HTML: the H1, every current
 * price, the history table, the sources, and the JSON-LD. No JavaScript runs to
 * produce content — the chart is a server-rendered SVG drawn from the same rows
 * as the table beneath it.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GRADE_LABELS,
  ORIGIN,
  US_GALLON_LITERS,
  formatDateLong,
  formatLocal,
  formatUsd,
  toUsd,
} from './market-data.mjs';

/**
 * Documented reference source per market, shared with /methodology so the two
 * surfaces cannot disagree. A market absent from the registry gets an honest
 * "not yet documented" line rather than a blanket claim about official sources.
 */
const SOURCE_REGISTRY = (() => {
  try {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'source-registry.json');
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    const out = new Map();
    for (const [key, entry] of Object.entries(raw.markets || {})) {
      if (Array.isArray(entry.applies_to)) {
        for (const m of entry.applies_to) out.set(m, entry);
      } else {
        out.set(key, entry);
      }
    }
    return out;
  } catch {
    return new Map();
  }
})();

const registryKey = (name) => String(name).toLowerCase().replace(/\s+/g, '_');

/**
 * The registry is keyed the way the pipeline names markets ("usa", "uk"); the
 * page renderer knows them by display name ("United States"). Without this the
 * lookup silently misses and the page claims no documented source — which is a
 * worse failure than it looks, because it reads as an honest disclosure.
 */
const NAME_ALIASES = {
  united_states: 'usa',
  united_kingdom: 'uk',
  great_britain: 'uk',
};

/** Registry keys resolved during this build, so the caller can spot dead entries. */
export const RESOLVED_SOURCE_KEYS = new Set();

const sourceFor = (market) => {
  const key = registryKey(market.name);
  const resolved = SOURCE_REGISTRY.has(key) ? key : NAME_ALIASES[key];
  if (!resolved || !SOURCE_REGISTRY.has(resolved)) return null;
  RESOLVED_SOURCE_KEYS.add(resolved);
  return SOURCE_REGISTRY.get(resolved);
};

/** Registry entries that matched no market in this build — a silent typo otherwise. */
export function unmatchedSourceKeys() {
  return [...SOURCE_REGISTRY.keys()].filter((k) => !RESOLVED_SOURCE_KEYS.has(k));
}

/** Matches /methodology — a reader must be able to tell a regulator from a motoring club. */
const KIND_LABEL = {
  government: 'Government',
  'government-regulator': 'Regulator',
  'state-corporation': 'State-owned',
  industry: 'Industry body',
  commercial: 'Private',
  media: 'Media',
};

const SHARED_CSS_V = 269;
const MARKET_CSS_V = 3;
const LT_SHELL_CSS_V = 4;
const CAREERS_CSS_V = 11;
const LT_SHELL_JS_V = 3;

const PARTIALS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'partials');

function readPartial(name) {
  return readFileSync(path.join(PARTIALS_DIR, name), 'utf8').trimEnd();
}

const LT_HEADER = readPartial('lt-header.html');
const LT_FOOTER = readPartial('lt-footer.html').replace(
  /class="lt-easter"/,
  'class="lt-easter lt-easter--compact"', // no-op since the line left the shared footer
);

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** This market's own name for a grade — "RON 95", "Gasohol 95", "Regular". */
function gname(market, g) {
  return (market.gradeNames && market.gradeNames[g]) || GRADE_LABELS[g] || g;
}

/**
 * Prices are stored per litre everywhere. The USA is published in gallons and searched
 * in gallons, so its pages are denominated in gallons; the per-litre figure stays
 * visible underneath. Percentage changes are unit-invariant and need no conversion.
 */
const isGal = (m) => m.unit === 'gal';
const dispVal = (m, v) => (v == null ? null : isGal(m) ? v * US_GALLON_LITERS : v);
const unitSuffix = (m) => (isGal(m) ? '/gal' : '/L');
const unitPer = (m) => (isGal(m) ? 'per US gallon' : 'per litre');

/** The grade this page leads with (USA: Regular, not the API's mid-grade slot). */
const headline = (m) => m.headlineGrade;

/** Country names that take a definite article in running prose. */
const NEEDS_THE = new Set([
  'United States',
  'United Kingdom',
  'United Arab Emirates',
  'Netherlands',
  'Philippines',
  'Bahamas',
  'Gambia',
  'Maldives',
  'Comoros',
  'Seychelles',
  'Marshall Islands',
  'Solomon Islands',
  'Central African Republic',
  'Dominican Republic',
  'Democratic Republic of the Congo',
  'Republic of the Congo',
  'Vatican',
]);

/** "the United States" mid-sentence; plain "Malaysia" everywhere else. */
function theName(market) {
  return NEEDS_THE.has(market.name) ? `the ${market.name}` : market.name;
}

/** Same, capitalised for the start of a sentence. */
function TheName(market) {
  return NEEDS_THE.has(market.name) ? `The ${market.name}` : market.name;
}

/** JSON-LD must never be able to close its own <script> tag. */
function jsonLd(obj) {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
}

function pct(n) {
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toFixed(1)}%`;
}

function changeClass(n) {
  if (n > 0.05) return 'mk-up';
  if (n < -0.05) return 'mk-down';
  return 'mk-flat';
}

/* ---------------------------------------------------------------------------
   Shared chrome
--------------------------------------------------------------------------- */

export function head({
  title,
  description,
  canonical,
  noindex,
  extraLd = [],
  ogImage = `${ORIGIN}/assets/brand/og-image.png?v=4`,
}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="application-name" content="PetrolPrice" />
  <meta name="theme-color" content="#f1f1f0" media="(prefers-color-scheme: light)" />
  <meta name="theme-color" content="#0c0c0c" media="(prefers-color-scheme: dark)" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=4" />
  <link rel="icon" type="image/png" href="/assets/brand/favicons/favicon-64.png?v=1" />
  <script>
    /* Non-prod icons: monochrome mark on localhost and staging so tabs
       and Add-to-Home-Screen are never mistaken for live production. */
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
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
${noindex ? '  <meta name="robots" content="noindex,follow" />\n' : ''}  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${esc(ogImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="petrolprice.xyz" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(ogImage)}" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link
    rel="stylesheet"
    href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600&display=swap"
    media="print"
    onload="this.media='all'"
  />
  <noscript>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600&display=swap" />
  </noscript>
  <link rel="stylesheet" href="/assets/shared.css?v=${SHARED_CSS_V}" />
  <link rel="stylesheet" href="/assets/market.css?v=${MARKET_CSS_V}" />
${extraLd.map((o) => `  <script type="application/ld+json">\n${jsonLd(o)}\n  </script>`).join('\n')}
  <script>
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };
    window.addEventListener('load', function () {
      ['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js', '/assets/posthog.min.js?v=2']
        .forEach(function (src) {
          var s = document.createElement('script'); s.src = src; s.defer = true;
          document.head.appendChild(s);
        });
    }, { once: true });
    /* Same host mapping as landing/landing.js: point "Open app" at the app host
       that matches the one being read, so staging stays on staging instead of
       sending readers to production. Unknown hosts (Vercel preview URLs) have
       no app.<host> counterpart and keep the hardcoded production href. */
    document.addEventListener('DOMContentLoaded', function () {
      try {
        var h = location.hostname;
        var port = location.port ? ':' + location.port : '';
        var base = null;
        if (h.indexOf('app.') === 0) base = '';
        else if (h === 'localhost' || h === '127.0.0.1') base = location.protocol + '//app.localhost' + port;
        else if (/(^|\\.)petrolprice\\.xyz$/.test(h)) base = location.protocol + '//app.' + h.replace(/^www\\./, '') + port;
        if (base === null) return;
        document.querySelectorAll('[data-app-path]').forEach(function (el) {
          el.href = base + (el.getAttribute('data-app-path') || '/');
        });
      } catch (_) {}
    });
  </script>
</head>`;
}

export function siteHeader(contextLabel) {
  return `<body>
  <header>
    <div class="logo-block">
      <div class="logo-block-lockup-row">
        <a href="/" class="site-wordmark site-wordmark-lockup" aria-label="PetrolPrice.xyz home">
          <img src="/assets/brand/logo.svg" alt="" class="site-wordmark-logo" width="28" height="28" decoding="async" />
          <span>petrolprice.xyz</span>
        </a>
        <span class="header-context-sep" aria-hidden="true">|</span>
        <span class="header-context-label" aria-current="page">${esc(contextLabel)}</span>
      </div>
      <a class="mk-header-cta" data-app-path="/" href="https://app.petrolprice.xyz/">Open app<span aria-hidden="true"> →</span></a>
    </div>
  </header>`;
}

export function siteFooter() {
  return `  <footer class="site-footer">
    <div class="footer-row footer-row-top">
      <div class="footer-brand site-wordmark">petrolprice.xyz</div>
      <nav class="footer-nav-primary" aria-label="Footer">
        <a href="/fuel-prices/">Fuel prices</a>
        <a data-app-path="/intelligence" href="https://app.petrolprice.xyz/intelligence">Intelligence</a>
        <a href="/about/">About</a>
        <a href="/faq/">FAQ</a>
        <a href="/brand/">Brand</a>
        <a href="/mcp">MCP</a>
      </nav>
    </div>
    <div class="footer-divider" aria-hidden="true"></div>
    <div class="footer-row footer-row-bottom">
      <div class="footer-legal">
        <span class="footer-copyright">© 2026 petrolprice.xyz. <br class="footer-copyright-break" aria-hidden="true">All rights reserved.</span>
        <span class="footer-legal-sep" aria-hidden="true">·</span>
        <a href="/privacy/">Privacy Policy</a>
        <span class="footer-legal-sep" aria-hidden="true">·</span>
        <a href="/terms/">Terms of Service</a>
      </div>
      <div class="footer-contact">
        <a href="mailto:hello@petrolprice.xyz">hello@petrolprice.xyz</a>
      </div>
    </div>
  </footer>
</body>
</html>
`;
}

/** Marketing lt-shell <head> for the /fuel-prices hub (matches About/FAQ chrome). */
export function headLtShell({
  title,
  description,
  canonical,
  noindex,
  extraLd = [],
  ogImage = `${ORIGIN}/assets/brand/og-image.png?v=4`,
}) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="application-name" content="PetrolPrice" />
  <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
  <meta name="theme-color" content="#0a0a0b" media="(prefers-color-scheme: dark)" />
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
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
${noindex ? '  <meta name="robots" content="noindex,follow" />\n' : ''}  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${esc(ogImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="petrolprice.xyz" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(ogImage)}" />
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
  <link rel="stylesheet" href="/assets/lt-shell.css?v=${LT_SHELL_CSS_V}" />
  <link rel="stylesheet" href="/assets/careers.css?v=${CAREERS_CSS_V}" />
${extraLd.map((o) => `  <script type="application/ld+json">\n${jsonLd(o)}\n  </script>`).join('\n')}
  <script>
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };
    window.addEventListener('load', function () {
      ['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js', '/assets/posthog.min.js?v=2']
        .forEach(function (src) {
          var s = document.createElement('script'); s.src = src; s.defer = true;
          document.head.appendChild(s);
        });
    }, { once: true });
  </script>
</head>`;
}

export function ltShellHeader() {
  return `<body class="lt-page">
${LT_HEADER}
`;
}

export function ltShellFooter() {
  return `${LT_FOOTER}
  <script defer src="/assets/lt-shell.js?v=${LT_SHELL_JS_V}"></script>
</body>
</html>
`;
}

/* ---------------------------------------------------------------------------
   Server-rendered sparkline chart (no JS, no canvas)
--------------------------------------------------------------------------- */

/**
 * "Price records" — 9 years of history turned into context Google's answer box
 * can't give: percentile vs all readings, all-time records, 52-week range and
 * typical move. The prose sentence is the long-tail SEO payload ("highest
 * petrol price ever <market>"). Records don't stale, so stale markets keep it.
 */
function recordsSection(market) {
  if (!market.records) return '';
  const rows = market.grades
    .filter((g) => market.records[g])
    .map((g) => {
      const r = market.records[g];
      const cur = market.currency;
      const val = (v) => `${formatLocal(dispVal(market, v))}`;
      const bits = [];
      bits.push(`Record high <strong>${esc(val(r.high.v))} ${esc(cur)}</strong> (${esc(formatDateLong(r.high.date))})`);
      bits.push(`record low <strong>${esc(val(r.low.v))} ${esc(cur)}</strong> (${esc(formatDateLong(r.low.date))})`);
      if (r.yearRange) bits.push(`52-week range ${esc(val(r.yearRange.min))}–${esc(val(r.yearRange.max))}`);
      if (r.typicalStep != null) bits.push(`typical move ±${esc(val(r.typicalStep))}`);
      /* Phrase from whichever side reads naturally: near record highs,
         "cheaper than 3%" is technically true but lands backwards. */
      const pctLine =
        r.percentile != null
          ? `<p class="mk-record-prose">${esc(gname(market, g))} at ${esc(val(r.today))} ${esc(cur)} is ${
              r.percentile >= 50
                ? `cheaper than <strong>${r.percentile}%</strong>`
                : `more expensive than <strong>${100 - r.percentile}%</strong>`
            } of the ${r.n} readings we hold since ${esc(formatDateLong(r.since))}.</p>`
          : '';
      return `      <li class="mk-record">
        <span class="mk-record-grade">${esc(gname(market, g))}</span>
        <span class="mk-record-stats">${bits.join(' · ')}</span>
${pctLine ? '        ' + pctLine + '\n' : ''}      </li>`;
    });
  if (!rows.length) return '';
  return `
    <section class="mk-section" aria-labelledby="mk-records-title">
      <h2 class="mk-section-title" id="mk-records-title">Price records for ${esc(theName(market))}</h2>
      <p class="mk-section-note">Computed from every reading we hold for ${esc(theName(market))}, in ${esc(market.currency)} ${esc(unitPer(market))}.</p>
      <ul class="mk-record-list">
${rows.join('\n')}
      </ul>
    </section>`;
}

function historyChart(market, grades, points) {
  if (points.length < 3) return '';
  const W = 720;
  const H = 200;
  const PAD = { t: 12, r: 12, b: 22, l: 12 };

  const all = [];
  for (const p of points) for (const g of grades) if (p.prices[g] != null) all.push(p.prices[g]);
  if (!all.length) return '';
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (max === min) { max = min * 1.05 || 1; min = min * 0.95; }
  const padY = (max - min) * 0.12;
  min -= padY; max += padY;

  const x = (i) => PAD.l + (i / (points.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);

  const lines = grades
    .map((g, gi) => {
      const pts = points
        .map((p, i) => (p.prices[g] == null ? null : `${x(i).toFixed(1)},${y(p.prices[g]).toFixed(1)}`))
        .filter(Boolean)
        .join(' ');
      if (!pts) return '';
      return `<polyline class="mk-line mk-line-${gi}" points="${pts}" />`;
    })
    .join('\n      ');

  const first = points[0].date;
  const last = points[points.length - 1].date;

  return `
    <figure class="mk-chart-figure">
      <svg class="mk-chart" viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="none"
           aria-label="Price history for ${esc(theName(market))} from ${esc(first)} to ${esc(last)}. The same figures appear in the table below.">
      ${lines}
      </svg>
      <figcaption class="mk-chart-caption">
        <span>${esc(formatDateLong(first))}</span>
        <span class="mk-chart-legend">
          ${grades.map((g, gi) => `<span class="mk-legend-item"><i class="mk-swatch mk-swatch-${gi}"></i>${esc(gname(market, g))}</span>`).join('')}
        </span>
        <span>${esc(formatDateLong(last))}</span>
      </figcaption>
    </figure>`;
}

/* ---------------------------------------------------------------------------
   Market page
--------------------------------------------------------------------------- */

function priceCards(market) {
  return market.grades
    .map((g) => {
      const v = market.latest.prices[g];
      const usd = toUsd(v, market.fx);
      const gal = usd == null ? null : usd * US_GALLON_LITERS;
      const ch = market.changes[g] && market.changes[g].d30;
      const subsidised = market.subsidised && g === 'diesel_budi';

      let sub;
      if (usd == null) sub = 'USD rate unavailable';
      else if (market.currency === 'USD') sub = isGal(market) ? `${formatUsd(usd)} per litre` : `${formatUsd(gal)} per US gallon`;
      else sub = `${formatUsd(usd)}/L · ${formatUsd(gal)}/gal`;

      return `      <li class="mk-price-card">
        <span class="mk-price-grade">${esc(gname(market, g))}${subsidised ? ' <em>subsidised</em>' : ''}</span>
        <span class="mk-price-main"><span class="mk-price-value">${esc(formatLocal(dispVal(market, v)))}</span> <span class="mk-price-cur">${esc(market.currency + unitSuffix(market))}</span></span>
        <span class="mk-price-sub">${esc(sub)}</span>
        ${ch ? `<span class="mk-price-change ${changeClass(ch.pct)}">${esc(pct(ch.pct))} in 30 days</span>` : '<span class="mk-price-change mk-flat">No 30-day comparison</span>'}
      </li>`;
    })
    .join('\n');
}

function changeTable(market) {
  const spans = [
    ['d30', '30 days'],
    ['d90', '90 days'],
    ['d365', '1 year'],
  ];
  const anyChange = market.grades.some((g) => spans.some(([k]) => market.changes[g] && market.changes[g][k]));
  if (!anyChange) return '';

  const rows = market.grades
    .map((g) => {
      const cells = spans
        .map(([k]) => {
          const c = market.changes[g] && market.changes[g][k];
          if (!c) return '<td class="mk-flat">—</td>';
          return `<td class="${changeClass(c.pct)}">${esc(pct(c.pct))}</td>`;
        })
        .join('');
      return `          <tr><th scope="row">${esc(gname(market, g))}</th>${cells}</tr>`;
    })
    .join('\n');

  return `
    <section class="mk-section" aria-labelledby="mk-change-title">
      <h2 class="mk-section-title" id="mk-change-title">How fuel prices have moved in ${esc(theName(market))}</h2>
      <div class="mk-table-wrap">
        <table class="mk-table">
          <caption class="mk-sr-only">Percentage change in fuel prices in ${esc(theName(market))} over 30 days, 90 days and one year.</caption>
          <thead>
            <tr><th scope="col">Fuel</th>${spans.map(([, label]) => `<th scope="col">${esc(label)}</th>`).join('')}</tr>
          </thead>
          <tbody>
${rows}
          </tbody>
        </table>
      </div>
    </section>`;
}

function subnationalTable(market) {
  if (!market.subnational) return '';
  const { label, areas } = market.subnational;
  const grades = market.grades.filter((g) => areas.some((a) => a.prices[g] != null));
  if (!grades.length) return '';

  const rows = areas
    .map(
      (a) =>
        `          <tr><th scope="row">${esc(a.name)}</th>${grades
          .map((g) => `<td>${esc(formatLocal(dispVal(market, a.prices[g])))}</td>`)
          .join('')}</tr>`,
    )
    .join('\n');

  const heading =
    label === 'Provider'
      ? `Petrol prices by provider in ${theName(market)}`
      : `Fuel prices by ${label.toLowerCase()} in ${theName(market)}`;

  return `
    <section class="mk-section" aria-labelledby="mk-region-title">
      <h2 class="mk-section-title" id="mk-region-title">${esc(heading)}</h2>
      <p class="mk-section-note">Figures for ${esc(formatDateLong(market.latest.date))}, in ${esc(market.currency)} ${esc(unitPer(market))}.</p>
      <div class="mk-table-wrap">
        <table class="mk-table">
          <thead>
            <tr><th scope="col">${esc(label)}</th>${grades.map((g) => `<th scope="col">${esc(gname(market, g))}</th>`).join('')}</tr>
          </thead>
          <tbody>
${rows}
          </tbody>
        </table>
      </div>
    </section>`;
}

function historyTable(market, points) {
  const grades = market.grades.filter((g) => points.some((p) => p.prices[g] != null));
  const rows = [...points]
    .reverse()
    .map(
      (p) =>
        `          <tr><th scope="row"><time datetime="${esc(p.date)}">${esc(formatDateLong(p.date))}</time></th>${grades
          .map((g) => `<td>${esc(formatLocal(dispVal(market, p.prices[g])))}</td>`)
          .join('')}</tr>`,
    )
    .join('\n');

  return `
    <section class="mk-section" aria-labelledby="mk-history-title">
      <h2 class="mk-section-title" id="mk-history-title">Fuel price history for ${esc(theName(market))}</h2>
      <p class="mk-section-note">The last ${points.length} published updates, in ${esc(market.currency)} ${esc(unitPer(market))}. We hold ${market.historyPoints} readings for ${esc(theName(market))}, back to ${esc(formatDateLong(market.series[0].date))}.</p>
${historyChart(market, grades, points)}
      <div class="mk-table-wrap mk-table-scroll">
        <table class="mk-table">
          <caption class="mk-sr-only">Recent fuel prices in ${esc(theName(market))}, ${esc(market.currency)} ${esc(unitPer(market))}.</caption>
          <thead>
            <tr><th scope="col">Date</th>${grades.map((g) => `<th scope="col">${esc(gname(market, g))}</th>`).join('')}</tr>
          </thead>
          <tbody>
${rows}
          </tbody>
        </table>
      </div>
    </section>`;
}

/** Real questions with answers computed from this market's own data. */
function faqEntries(market) {
  const out = [];
  const hg = headline(market);
  const petrol = market.latest.prices[hg];
  const diesel = market.latest.prices.diesel;
  const when = formatDateLong(market.latest.date);
  const per = unitPer(market);
  const cur = market.currency;
  const D = (v) => formatLocal(dispVal(market, v));

  // "How much is RON 95 in Malaysia today?" — the phrasing people actually search.
  const petrolName = gname(market, hg);
  if (petrol != null) {
    const usd = toUsd(petrol, market.fx);
    out.push({
      q: `How much is petrol in ${theName(market)} today?`,
      a:
        `As of ${when}, ${petrolName} petrol in ${theName(market)} costs ${D(petrol)} ${cur} ${per}` +
        (usd != null ? ` — about ${formatUsd(usd)} per litre, or ${formatUsd(usd * US_GALLON_LITERS)} per US gallon.` : '.'),
    });
    if (petrolName !== 'Petrol') {
      out.push({
        q: `What is the ${petrolName} price in ${theName(market)}?`,
        a: `${petrolName} costs ${D(petrol)} ${cur} ${per} in ${theName(market)} as of ${when}.`,
      });
    }
  }

  if (petrol != null && diesel != null) {
    const cheaper = diesel < petrol ? 'Diesel' : 'Petrol';
    const dearer = diesel < petrol ? 'petrol' : 'diesel';
    const gap = Math.abs(diesel - petrol);
    const gapPct = (gap / Math.max(diesel, petrol)) * 100;
    out.push({
      q: `Is diesel cheaper than petrol in ${theName(market)}?`,
      a:
        gapPct < 0.5
          ? `Petrol and diesel cost about the same in ${theName(market)} — ${D(petrol)} and ${D(diesel)} ${cur} ${per} respectively, as of ${when}.`
          : `${cheaper} is cheaper. As of ${when}, diesel costs ${D(diesel)} ${cur} ${per} and petrol ${D(petrol)} ${cur} ${per} — a difference of ${D(gap)} ${cur} (${gapPct.toFixed(1)}% less than ${dearer}).`,
    });
  }

  const c30 = market.changes[hg] && market.changes[hg].d30;
  if (c30) {
    const dir = c30.pct > 0.05 ? 'risen' : c30.pct < -0.05 ? 'fallen' : 'held steady';
    out.push({
      q: `Have fuel prices gone up in ${theName(market)}?`,
      a:
        dir === 'held steady'
          ? `Petrol in ${theName(market)} has held steady over the past month, at ${D(petrol)} ${cur} ${per}.`
          : `Petrol in ${theName(market)} has ${dir} ${Math.abs(c30.pct).toFixed(1)}% in the past 30 days, from ${D(c30.from)} to ${D(petrol)} ${cur} ${per}.`,
    });
  }

  if (market.subsidised) {
    out.push({
      q: `Are fuel prices in ${theName(market)} subsidised?`,
      a: `Yes. ${TheName(market)} subsidises ${market.subsidised.join(', ')}, so the pump price does not reflect the market rate.`,
    });
  }

  out.push({
    q: `When were these ${theName(market)} fuel prices last updated?`,
    a:
      `These prices were last updated on ${when}` +
      (market.cadenceDays
        ? `. ${TheName(market)} typically publishes new fuel prices about every ${market.cadenceDays} day${market.cadenceDays === 1 ? '' : 's'}.`
        : '.'),
  });

  return out;
}

function faqSection(entries) {
  return `
    <section class="mk-section" aria-labelledby="mk-faq-title">
      <h2 class="mk-section-title" id="mk-faq-title">Frequently asked questions</h2>
      <div class="mk-faq">
${entries
  .map(
    (e) => `        <details class="mk-faq-item">
          <summary>${esc(e.q)}</summary>
          <div class="mk-faq-body"><p>${esc(e.a)}</p></div>
        </details>`,
  )
  .join('\n')}
      </div>
    </section>`;
}

function relatedSection(market, neighbours) {
  if (!neighbours.length) return '';
  return `
    <section class="mk-section" aria-labelledby="mk-related-title">
      <h2 class="mk-section-title" id="mk-related-title">Compare with nearby markets</h2>
      <ul class="mk-related">
${neighbours
  .map(
    (n) =>
      `        <li><a href="/fuel-prices/${esc(n.slug)}"><span class="mk-related-name">${esc(n.name)}</span><span class="mk-related-price">${esc(formatLocal(dispVal(n, n.latest.prices[headline(n)])))} ${esc(n.currency + unitSuffix(n))}</span></a></li>`,
  )
  .join('\n')}
      </ul>
      <p class="mk-section-note">
        Or <a href="https://app.petrolprice.xyz/compare">compare ${esc(theName(market))} against any market side by side</a>${
          market.region ? ` · <a href="/fuel-prices/${esc(market.region.slug)}">All fuel prices in ${esc(market.region.name)}</a>` : ''
        }
      </p>
    </section>`;
}

/** Named source where we genuinely know it; an honest description where we don't. */
function sourceLine(market) {
  if (market.iso2 === 'MY') {
    return `Official data from <a href="https://data.gov.my/data-catalogue/fuelprice" rel="nofollow noopener" target="_blank">data.gov.my</a>, the Malaysian government open data portal.`;
  }
  /* Only name a reference we have actually documented. The old blanket
     "compiled from official government publications" ran on every page,
     including markets where no such publication had been identified. */
  const src = sourceFor(market);
  if (src) {
    const name = src.url
      ? `<a href="${esc(src.url)}" rel="nofollow noopener" target="_blank">${esc(src.authority)}</a>`
      : esc(src.authority);
    return `Published against ${name}${src.cadence ? `, which updates ${esc(src.cadence)}` : ''}. See our <a href="/methodology">methodology</a>. Every figure here is in our <a href="/mcp">MCP server</a>.`;
  }
  return `Aggregated from public fuel price sources for ${esc(theName(market))}; we have not yet documented a single official publisher for this market. See our <a href="/methodology">methodology</a>. Every figure here is in our <a href="/mcp">MCP server</a>.`;
}

/**
 * The trust block: what we hold, how current it is, and when to expect more.
 * All of it is already computed in market-data.mjs and was never shown.
 */
function provenanceSection(market) {
  const src = sourceFor(market);
  const rows = [];

  rows.push([
    'Reference',
    src
      ? `${src.url ? `<a href="${esc(src.url)}" rel="nofollow noopener" target="_blank">${esc(src.authority)}</a>` : esc(src.authority)}${
          src.kind ? ` <span class="mk-prov-kind">${esc(KIND_LABEL[src.kind] || src.kind)}</span>` : ''
        }`
      : 'Not yet documented for this market',
  ]);

  const cadenceBits = [];
  if (market.cadenceDays) {
    cadenceBits.push(
      market.cadenceDays <= 1.5
        ? 'Updates roughly daily'
        : market.cadenceDays <= 9
          ? 'Updates roughly weekly'
          : market.cadenceDays <= 45
            ? `Updates about every ${Math.round(market.cadenceDays)} days`
            : `Publishes infrequently — about every ${Math.round(market.cadenceDays)} days`,
    );
  } else if (src?.cadence) {
    cadenceBits.push(`Publisher updates ${esc(src.cadence)}`);
  }
  if (market.nextExpected) cadenceBits.push(`next update expected around ${esc(formatDateLong(market.nextExpected))}`);
  if (cadenceBits.length) rows.push(['Publication', cadenceBits.join(' · ')]);

  const fresh = market.ageDays <= market.allowedAgeDays;
  rows.push([
    'Last update',
    `<time datetime="${esc(market.latest.date)}">${esc(formatDateLong(market.latest.date))}</time> — ${
      market.ageDays === 0 ? 'today' : `${market.ageDays} day${market.ageDays === 1 ? '' : 's'} ago`
    }. <span class="mk-prov-state">${
      fresh
        ? 'Current for this market’s publication rhythm.'
        : `Overdue — we expect an update within ${market.allowedAgeDays} days for this market.`
    }</span>`,
  ]);

  rows.push([
    'History held',
    `${market.historyPoints} reading${market.historyPoints === 1 ? '' : 's'}, from ${esc(
      formatDateLong(market.series[0].date),
    )} to ${esc(formatDateLong(market.latest.date))}`,
  ]);

  return `
    <section class="mk-section" aria-labelledby="mk-prov-title">
      <h2 class="mk-section-title" id="mk-prov-title">Where this data comes from</h2>
      <p class="mk-section-note">We judge freshness against each market’s own publication rhythm rather than a fixed cut-off, so a market that publishes twice a year is not marked stale at three weeks.</p>
      <dl class="mk-prov">
${rows.map(([k, v]) => `        <div class="mk-prov-row"><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('\n')}
      </dl>
      <p class="mk-section-note"><a href="/methodology">Full methodology</a> — sources by market, units and currency, corrections policy, and how to cite this data.</p>
    </section>`;
}

export function renderMarketPage(market, neighbours) {
  const hg = headline(market);
  const petrol = market.latest.prices[hg];
  const diesel = market.latest.prices.diesel;
  const when = formatDateLong(market.latest.date);
  const canonical = `${ORIGIN}/fuel-prices/${market.slug}`;
  const points = market.series.slice(-24);
  const u = market.currency + unitSuffix(market);
  const D = (v) => formatLocal(dispVal(market, v));

  const title = `Petrol & Diesel Prices in ${market.name} — ${when}`;
  const petrolName = gname(market, hg);
  const petrolWord = petrolName === 'Petrol' ? 'Petrol' : `Petrol (${petrolName})`;
  const priceBit =
    petrol != null
      ? `${petrolWord} is ${D(petrol)} ${u}${diesel != null ? ` and diesel ${D(diesel)} ${u}` : ''}`
      : `Current fuel prices`;
  const description = `${priceBit} in ${theName(market)} as of ${when}. Live prices in local currency and USD, 30-day and 1-year change, and full price history.`;

  /* Per-market share card, cache-busted by the price date so scrapers refetch
     when the price moves. `market.ogCard` is set by the build only for cards it
     actually rendered; anything else keeps the generic brand image. */
  const ogImage = market.ogCard
    ? `${ORIGIN}/og/${market.slug}.png?d=${market.latest.date}`
    : `${ORIGIN}/assets/brand/og-image.png?v=4`;

  const faq = faqEntries(market);

  const datasetLd = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `Petrol and diesel prices in ${market.name}`,
    description: `Time series of retail petrol and diesel prices in ${theName(market)}, in ${market.currency} ${unitPer(market)}, compiled from official and open data sources.`,
    url: canonical,
    keywords: [`fuel prices ${market.name}`, `petrol price ${market.name}`, `diesel price ${market.name}`],
    isAccessibleForFree: true,
    creator: { '@type': 'Organization', name: 'petrolprice.xyz', url: ORIGIN },
    spatialCoverage: { '@type': 'Country', name: market.name },
    temporalCoverage: `${market.series[0].date}/${market.latest.date}`,
    dateModified: market.latest.date,
    measurementTechnique: 'Aggregation of officially published retail fuel prices',
    variableMeasured: market.grades.map((g) => ({
      '@type': 'PropertyValue',
      name: gname(market, g),
      value: dispVal(market, market.latest.prices[g]),
      unitText: `${market.currency} ${unitPer(market)}`,
    })),
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: `${ORIGIN}/api/v1/prices`,
      },
    ],
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((e) => ({
      '@type': 'Question',
      name: e.q,
      acceptedAnswer: { '@type': 'Answer', text: e.a },
    })),
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: ORIGIN },
      { '@type': 'ListItem', position: 2, name: 'Fuel prices', item: `${ORIGIN}/fuel-prices` },
      ...(market.region
        ? [{ '@type': 'ListItem', position: 3, name: market.region.name, item: `${ORIGIN}/fuel-prices/${market.region.slug}` }]
        : []),
      {
        '@type': 'ListItem',
        position: market.region ? 4 : 3,
        name: market.name,
        item: canonical,
      },
    ],
  };

  const staleNotice = market.indexable
    ? ''
    : `
      <div class="mk-stale" role="note">
        <strong>This data is ${market.ageDays} days old.</strong>
        We publish it because it is the most recent officially available figure for ${esc(theName(market))}, but it may no longer reflect the price at the pump. This page is excluded from search results until the source updates.
      </div>`;

  return `${head({ title, description, canonical, noindex: !market.indexable, extraLd: [datasetLd, faqLd, breadcrumbLd], ogImage })}
${siteHeader('Fuel prices')}

  <main class="mk-main">
    <nav class="mk-breadcrumb" aria-label="Breadcrumb">
      <ol>
        <li><a href="/">Home</a></li>
        <li><a href="/fuel-prices/">Fuel prices</a></li>
        ${market.region ? `<li><a href="/fuel-prices/${esc(market.region.slug)}">${esc(market.region.name)}</a></li>` : ''}
        <li><span aria-current="page">${esc(market.name)}</span></li>
      </ol>
    </nav>

    <header class="mk-hero">
      <h1 class="mk-title">Petrol and diesel prices in ${esc(theName(market))}</h1>
      <p class="mk-updated">
        <span class="mk-dot" aria-hidden="true"></span>
        Last updated <time datetime="${esc(market.latest.date)}">${esc(when)}</time>
        ${market.indexable && market.ageDays <= 2 ? '<span class="mk-badge">Today’s prices</span>' : ''}
      </p>
      <p class="mk-source">${sourceLine(market)}</p>${staleNotice}
    </header>

    <section class="mk-section" aria-labelledby="mk-prices-title">
      <h2 class="mk-section-title" id="mk-prices-title">Current fuel prices in ${esc(theName(market))}</h2>
      <ul class="mk-price-grid">
${priceCards(market)}
      </ul>
      ${market.subsidised ? `<p class="mk-subsidy" role="note"><strong>Subsidised market.</strong> ${esc(TheName(market))} subsidises ${esc(market.subsidised.join(', '))}, so pump prices here are set by government policy rather than the market.</p>` : ''}
      ${market.nextExpected && market.cadenceDays ? `<p class="mk-section-note mk-next-update">Prices here typically update every ~${Math.round(market.cadenceDays)} days; the next update is expected around ${esc(formatDateLong(market.nextExpected))}.</p>` : ''}
    </section>
${changeTable(market)}
${recordsSection(market)}
${subnationalTable(market)}
${historyTable(market, points)}
${provenanceSection(market)}
${faqSection(faq)}
${relatedSection(market, neighbours)}
  </main>

${siteFooter()}`;
}

/* ---------------------------------------------------------------------------
   Region hub + index
--------------------------------------------------------------------------- */

function marketRows(markets) {
  return markets
    .map((m) => {
      // The USD/L column is the only one comparable across rows; local columns carry
      // their own unit because the USA publishes in gallons.
      const usd = toUsd(m.latest.prices[headline(m)], m.fx);
      const unit = m.currency + unitSuffix(m);
      const petrol = m.latest.prices[headline(m)];
      const diesel = m.latest.prices.diesel;
      return `          <tr>
            <th scope="row"><a href="/fuel-prices/${esc(m.slug)}">${esc(m.name)}</a></th>
            <td>${esc(formatLocal(dispVal(m, petrol)))} <span class="mk-cur">${esc(unit)}</span></td>
            <td>${diesel == null ? '—' : `${esc(formatLocal(dispVal(m, diesel)))} <span class="mk-cur">${esc(unit)}</span>`}</td>
            <td>${usd == null ? '—' : esc(formatUsd(usd))}</td>
            <td><time datetime="${esc(m.latest.date)}">${esc(m.latest.date)}</time></td>
          </tr>`;
    })
    .join('\n');
}

export function renderRegionHub(region, markets) {
  const canonical = `${ORIGIN}/fuel-prices/${region.slug}`;
  const sorted = [...markets].sort((a, b) => {
    const av = toUsd(a.latest.prices[headline(a)], a.fx);
    const bv = toUsd(b.latest.prices[headline(b)], b.fx);
    if (av == null) return 1;
    if (bv == null) return -1;
    return av - bv;
  });
  const cheapest = sorted[0];
  const dearest = sorted[sorted.length - 1];

  const title = `Petrol & Diesel Prices in ${region.name.replace(/^the /, '')} (${markets.length} markets)`;
  const description = `Compare current petrol and diesel prices across ${markets.length} markets in ${region.name}. Updated daily from official sources, in local currency and USD.`;

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: ORIGIN },
      { '@type': 'ListItem', position: 2, name: 'Fuel prices', item: `${ORIGIN}/fuel-prices` },
      { '@type': 'ListItem', position: 3, name: region.name, item: canonical },
    ],
  };

  return `${head({ title, description, canonical, noindex: false, extraLd: [breadcrumbLd] })}
${siteHeader('Fuel prices')}

  <main class="mk-main">
    <nav class="mk-breadcrumb" aria-label="Breadcrumb">
      <ol>
        <li><a href="/">Home</a></li>
        <li><a href="/fuel-prices/">Fuel prices</a></li>
        <li><span aria-current="page">${esc(region.name)}</span></li>
      </ol>
    </nav>

    <header class="mk-hero">
      <h1 class="mk-title">Fuel prices in ${esc(region.name)}</h1>
      <p class="mk-lede">
        Current petrol and diesel prices across ${markets.length} markets${
          cheapest && dearest && cheapest !== dearest
            ? `. Petrol is cheapest in <a href="/fuel-prices/${esc(cheapest.slug)}">${esc(cheapest.name)}</a> and most expensive in <a href="/fuel-prices/${esc(dearest.slug)}">${esc(dearest.name)}</a>`
            : ''
        }.
      </p>
    </header>

    <section class="mk-section">
      <div class="mk-table-wrap">
        <table class="mk-table mk-table-hub">
          <caption class="mk-sr-only">Petrol and diesel prices by market in ${esc(region.name)}, sorted cheapest first.</caption>
          <thead>
            <tr>
              <th scope="col">Market</th>
              <th scope="col">Petrol</th>
              <th scope="col">Diesel</th>
              <th scope="col">Petrol (USD/L)</th>
              <th scope="col">Updated</th>
            </tr>
          </thead>
          <tbody>
${marketRows(sorted)}
          </tbody>
        </table>
      </div>
    </section>

    <section class="mk-section">
      <p class="mk-section-note"><a href="/fuel-prices/">← All regions</a> · <a href="https://app.petrolprice.xyz/compare">Compare two markets side by side</a></p>
    </section>
  </main>

${siteFooter()}`;
}

export function renderIndex(byRegion, totalBuilt, totalIndexable) {
  const canonical = `${ORIGIN}/fuel-prices`;
  const title = `Fuel Prices by Country — ${totalBuilt} Markets | PetrolPrice.xyz`;
  const description = `Current petrol and diesel prices in ${totalBuilt} countries and territories, updated daily from official sources. Local currency and USD, with full price history.`;

  const regions = Object.values(byRegion).sort((a, b) => b.markets.length - a.markets.length);

  const itemListLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Fuel prices by country',
    numberOfItems: totalBuilt,
    itemListElement: regions.flatMap((r) =>
      r.markets.map((m) => ({
        '@type': 'ListItem',
        name: `Fuel prices in ${m.name}`,
        url: `${ORIGIN}/fuel-prices/${m.slug}`,
      })),
    ),
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: ORIGIN },
      { '@type': 'ListItem', position: 2, name: 'Fuel prices', item: canonical },
    ],
  };

  return `${headLtShell({ title, description, canonical, noindex: false, extraLd: [itemListLd, breadcrumbLd] })}
${ltShellHeader()}
  <main class="mk-main">
    <nav class="mk-breadcrumb" aria-label="Breadcrumb">
      <ol>
        <li><a href="/">Home</a></li>
        <li><span aria-current="page">Fuel prices</span></li>
      </ol>
    </nav>

    <header class="mk-hero">
      <h1 class="mk-title">Fuel prices by country</h1>
      <p class="mk-lede">
        Petrol and diesel prices for ${totalBuilt} markets, refreshed every day from official government and open-data publications. Every page shows local currency and USD, per litre and per gallon, with the full price history behind it.
      </p>
    </header>

${regions
  .map(
    (r) => `    <section class="mk-section" aria-labelledby="mk-r-${esc(r.region.slug)}">
      <h2 class="mk-section-title" id="mk-r-${esc(r.region.slug)}">
        <a href="/fuel-prices/${esc(r.region.slug)}">${esc(r.region.name)}</a>
        <span class="mk-count">${r.markets.length}</span>
      </h2>
      <ul class="mk-market-links">
${[...r.markets]
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((m) => `        <li><a href="/fuel-prices/${esc(m.slug)}">${esc(m.name)}</a></li>`)
  .join('\n')}
      </ul>
    </section>`,
  )
  .join('\n')}
  </main>

${ltShellFooter()}`;
}
