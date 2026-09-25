/**
 * `/home` — every energy price at a glance, as a bento grid on the app shell.
 *
 * The page is static chrome plus empty tiles; `assets/overview.js` fills them
 * from `/api/overview` (live: the reader's pump prices, Brent, the week's
 * movers) and `/assets/overview-data.json` (built at deploy: electricity,
 * water, gas, jet fuel, token prices). Wearing the intelligence page's shell
 * (`intelligence-page.mjs`) keeps the top bar, phone menu and footer identical
 * to every other app page.
 *
 * Grid, 12 columns in the 1200px band, 16px gaps:
 *   ┌──────────────┬───────┬───────┐
 *   │ Petrol &     │ Brent │ Elec. │
 *   │ Diesel (6×2) ├───────┼───────┤
 *   │              │ Gas   │ Water │
 *   ├──────────┬─────┴────┬──────┴───┤
 *   │ Regular  │ Premium  │ Diesel   │  near you: your market + neighbours
 *   ├────────┬─┴─────┬────┴──────────┤
 *   │ Movers │ Jet   │ Tokens        │
 *   └────────┴───────┴─────────────┘
 */

import { appFooterAndMenu, appHeader, pageHead } from './intelligence-page.mjs';

export const OVERVIEW_ASSET_V = 'ov-5';

/** Line icons, the rail's own (assets/app-rail.js), so a tile and its sidebar item match. */
const ICON = {
  fuel: '<path d="M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15"/><path d="M3 20h12"/><path d="M6.5 8h5"/><path d="M14 10h2a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V8.5L18 6"/>',
  oil: '<path d="M7 3h10l-1 4H8L7 3Z"/><path d="M8 7c-1.8 1.6-3 3.9-3 6.5A7 7 0 0 0 12 20.5a7 7 0 0 0 7-7c0-2.6-1.2-4.9-3-6.5"/><path d="M12 11.5s-2.5 2.7-2.5 4.3a2.5 2.5 0 0 0 5 0c0-1.6-2.5-4.3-2.5-4.3Z"/>',
  electricity: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z"/>',
  water: '<path d="M12 3.5s-6 6.6-6 10.8a6 6 0 0 0 12 0C18 10.1 12 3.5 12 3.5Z"/>',
  gas: '<path d="M12 21a6 6 0 0 0 6-6c0-4-3.2-6.4-4.2-10.5C11.4 6.8 9 9 9 12.2c-1-.6-1.6-1.6-1.8-2.7C6.4 10.8 6 12.7 6 15a6 6 0 0 0 6 6Z"/><path d="M12 21a2.5 2.5 0 0 1-2.5-2.5c0-1.7 1.4-2.6 2.5-4.3 1.1 1.7 2.5 2.6 2.5 4.3A2.5 2.5 0 0 1 12 21Z"/>',
  movers: '<path d="M3 17 9 11l4 4 8-8"/><path d="M15 7h6v6"/>',
  jet: '<path d="M21 12.5 13.5 9V4.5a1.5 1.5 0 0 0-3 0V9L3 12.5v2l7.5-2V17L8 19v1.5l4-1 4 1V19l-2.5-2v-4.5l7.5 2v-2Z"/>',
  intelligence: '<path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5Z"/><path d="M18.5 16c.3 1.6 1 2.3 2.5 2.5-1.5.2-2.2.9-2.5 2.5-.3-1.6-1-2.3-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5Z"/>',
};

function tile(key, { label, icon, href, cls }) {
  const svg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[icon]}</svg>`;
  const head = `<div class="ov-tile-head"><span class="ov-tile-ico">${svg}</span><span class="ov-tile-label">${label}</span>${
    href ? '<span class="ov-tile-go" aria-hidden="true">→</span>' : ''
  }</div>`;
  const body = `<div class="ov-tile-body" data-ov="${key}"><div class="ov-skel"></div><div class="ov-skel ov-skel--short"></div></div>`;
  return href
    ? `<a class="ov-tile ${cls}" href="${href}" data-app-path="${href}">${head}${body}</a>`
    : `<section class="ov-tile ${cls}">${head}${body}</section>`;
}

export function renderOverviewPage({ built }) {
  const title = 'Energy prices at a glance | petrolprice.xyz';
  const description =
    'Pump prices where you are, Brent crude, household electricity, gas and water, jet fuel and AI token prices — every price we track, on one page.';
  return `${pageHead({ title, description, path: '/home', css: `/assets/overview.min.css?v=${OVERVIEW_ASSET_V}` })
    .replace('<meta name="description"', '<meta name="robots" content="noindex" />\n  <meta name="description"')
    .replace('<link rel="stylesheet" href="/assets/app.min.css', '<link rel="stylesheet" href="/assets/vendor/flag-icons/css/flag-icons.min.css" />\n  <link rel="stylesheet" href="/assets/app.min.css')}
${appHeader({ label: 'Energy overview' })}
      <main class="ov-wrap" data-built="${built}">
        <header class="ov-intro">
          <h1 class="ov-title">Energy prices at a glance</h1>
          <p class="ov-sub" data-ov="where">&nbsp;</p>
        </header>
        <div class="ov-grid">
          ${tile('fuel', { label: 'Petrol &amp; Diesel', icon: 'fuel', href: '/', cls: 'ov-fuel' })}
          ${tile('brent', { label: 'Brent crude', icon: 'oil', href: null, cls: 'ov-brent' })}
          ${tile('electricity', { label: 'Electricity', icon: 'electricity', href: '/electricity', cls: 'ov-elec' })}
          ${tile('gas', { label: 'Natural gas', icon: 'gas', href: '/natural-gas', cls: 'ov-gas' })}
          ${tile('water', { label: 'Water', icon: 'water', href: '/water', cls: 'ov-water' })}
          ${tile('near-RON95', { label: 'Regular near you', icon: 'fuel', href: '/', cls: 'ov-near' })}
          ${tile('near-RON97', { label: 'Premium near you', icon: 'fuel', href: '/', cls: 'ov-near' })}
          ${tile('near-diesel', { label: 'Diesel near you', icon: 'fuel', href: '/', cls: 'ov-near' })}
          ${tile('movers', { label: 'Biggest moves this week', icon: 'movers', href: '/compare', cls: 'ov-movers' })}
          ${tile('jet', { label: 'Jet fuel', icon: 'jet', href: '/jet-fuel', cls: 'ov-jet' })}
          ${tile('ai', { label: 'Intelligence', icon: 'intelligence', href: '/intelligence', cls: 'ov-ai' })}
        </div>
      </main>
${appFooterAndMenu({ current: 'home' })}
  <script defer src="/assets/overview.min.js?v=${OVERVIEW_ASSET_V}"></script>
</body>
</html>
`;
}
