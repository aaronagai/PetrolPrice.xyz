/**
 * `/home` — today's prices, laid out after Origin's "Market watch" (Mobbin,
 * measured 2026-09-27): quiet panels under small spaced labels, no icons, the
 * numbers carry it. Replaced an eleven-tile bento the user found "too AI".
 *
 * The page is static chrome plus empty slots; `assets/overview.js` fills them
 * from `/api/overview` (live: the reader's pump prices, Brent, the week's
 * movers) and `/assets/overview-data.json` (built at deploy: electricity,
 * water, gas, jet fuel, token prices). Wearing the intelligence page's shell
 * (`intelligence-page.mjs`) keeps the top bar, phone menu and footer identical
 * to every other app page.
 *
 *   Saturday 27 September                          Prices for Malaysia
 *   ┌ PRICES AT A GLANCE ─────────────────────┐  ┌ HOUSEHOLD BILLS ──┐
 *   │ Petrol 95 │ Diesel │ Brent │ Jet fuel   │  │ Electricity  0.52 │
 *   │  ~~~~     │  ~~~~  │ ~~~~  │  ~~~~      │  │ Natural gas  0.21 │
 *   └─────────────────────────────────────────┘  │ Water        1.10 │
 *   ┌ BIGGEST MOVES THIS WEEK › ──────────────┐  └───────────────────┘
 *   │ Nepal        ░░░░░░|████████    +4.1%   │  ┌ CHEAPEST AI MODELS ┐
 *   │ Chile        ░░░░███|░░░░░░░    −2.0%   │  │ Mistral Large 0.75 │
 *   └─────────────────────────────────────────┘  └───────────────────┘
 *   ┌ NEAR YOU · US$ PER LITRE ───────────────┐
 *   │ Market      Regular  Premium  Diesel    │
 *   └─────────────────────────────────────────┘
 *
 * Phones: one column; the four charts scroll sideways.
 */

import { appFooterAndMenu, appHeader, pageHead } from './intelligence-page.mjs';

export const OVERVIEW_ASSET_V = 'ov-16';

const SKEL = '<div class="ov-skel"></div><div class="ov-skel ov-skel--short"></div>';

function cell(key, href) {
  return href
    ? `<a class="ov-cell" href="${href}" data-app-path="${href}" data-ov="${key}">${SKEL}</a>`
    : `<div class="ov-cell" data-ov="${key}">${SKEL}</div>`;
}

/** `key` is the label's i18n key (assets/i18n/*.json); the English is the fallback. */
function panel(label, body, { href = null, cls = '', key = null } = {}) {
  if (key) label = `<span data-i18n="${key}">${label}</span>`;
  const head = href
    ? `<a class="ov-panel-link" href="${href}" data-app-path="${href}">${label}<span class="ov-panel-chev" aria-hidden="true">›</span></a>`
    : label;
  return `<section class="ov-panel ${cls}"><h2 class="ov-panel-head">${head}</h2>${body}</section>`;
}

export function renderOverviewPage({ built }) {
  const title = 'Energy prices today | petrolprice.xyz';
  const description =
    'Pump prices where you are, Brent crude, household electricity, gas and water, jet fuel and AI token prices — every price we track, on one page.';
  return `${pageHead({ title, description, path: '/', css: `/assets/overview.min.css?v=${OVERVIEW_ASSET_V}` })
    .replace('<meta name="description"', '<meta name="robots" content="noindex" />\n  <meta name="description"')
    .replace('<link rel="stylesheet" href="/assets/app.min.css', '<link rel="stylesheet" href="/assets/vendor/flag-icons/css/flag-icons.min.css" />\n  <link rel="stylesheet" href="/assets/app.min.css')}
${appHeader({ label: 'Energy overview' })}
      <main class="ov-wrap" data-built="${built}">
        <header class="ov-intro">
          <h1 class="ov-title" data-ov="date">Today</h1>
          <p class="ov-where" data-ov="where">&nbsp;</p>
        </header>
        <div class="ov-layout">
          <div class="ov-main">
            ${panel(
              'Prices at a glance',
              `<div class="ov-strip">${cell('fuel', '/petrol')}${cell('diesel', '/petrol')}${cell('brent', null)}${cell('jet', '/jet-fuel')}</div>`,
              { cls: 'ov-panel--strip', key: 'ov.atAGlance' },
            )}
            ${panel('Biggest moves this week', `<div class="ov-panel-body" data-ov="movers">${SKEL}</div>`, { href: '/compare', key: 'ov.biggestMoves' })}
            ${panel('<span data-i18n="ov.nearYou">Near you</span> · <span data-ov="near-unit">US$ per litre</span>', `<div class="ov-panel-body" data-ov="near">${SKEL}</div>`, { href: '/petrol' })}
          </div>
          <aside class="ov-side">
            ${panel('Watchlist', `<div class="ov-wl-body" data-ov="watch">${SKEL}</div>`, { cls: 'ov-panel--watch', key: 'ov.watchlist' })}
            ${panel(
              'Household bills',
              `<div class="ov-watch">${['electricity', 'gas', 'water']
                .map((k) => `<a class="ov-watch-row" href="/${k === 'gas' ? 'natural-gas' : k}" data-app-path="/${k === 'gas' ? 'natural-gas' : k}" data-ov="${k}">${SKEL}</a>`)
                .join('')}</div>`,
              { key: 'ov.householdBills' },
            )}
            ${panel('Cheapest AI models', `<div class="ov-panel-body" data-ov="ai">${SKEL}</div>`, { href: '/intelligence', key: 'ov.cheapestAi' })}
          </aside>
        </div>
      </main>
${appFooterAndMenu({ current: 'home' })}
  <script defer src="/assets/overview.min.js?v=${OVERVIEW_ASSET_V}"></script>
</body>
</html>
`;
}
