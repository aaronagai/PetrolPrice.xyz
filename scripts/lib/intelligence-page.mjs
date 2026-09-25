/**
 * The app shell for `/intelligence`.
 *
 * `/intelligence` lives on app.petrolprice.xyz and has to read as the dashboard,
 * not as a page that resembles it — so it loads the dashboard's own stylesheets
 * (`app.min.css`) and wears the app's chrome: same top bar, same nav overlay,
 * same footer, same `ppx-shell--home` canvas. The table markup is the dashboard's
 * (`.app-home-table`, `.app-home-row`), which is why almost none of the styling
 * lives in `assets/intelligence.css`.
 *
 * Modelled on `compare/index.html`, the existing precedent for a static page
 * wearing the app's chrome. If that page's chrome changes, this is the other
 * place to look.
 */

import { THEME_BOOT } from './theme-boot.mjs';

const APP_ORIGIN = 'https://app.petrolprice.xyz';

/** Bumped when app.min.css / shared.min.css change — mirrors compare/index.html. */
export const ASSET_V = {
  shared: '268',
  app: 'pages-1',
  nav: 'navhosts-0921-2',
  page: 'intel-1',
};

const ACCOUNT_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path fill-rule="evenodd" clip-rule="evenodd" d="M8.25 9C8.25 6.92893 9.92893 5.25 12 5.25C14.0711 5.25 15.75 6.92893 15.75 9C15.75 11.0711 14.0711 12.75 12 12.75C9.92893 12.75 8.25 11.0711 8.25 9ZM12 6.75C10.7574 6.75 9.75 7.75736 9.75 9C9.75 10.2426 10.7574 11.25 12 11.25C13.2426 11.25 14.25 10.2426 14.25 9C14.25 7.75736 13.2426 6.75 12 6.75Z" fill="currentColor"/>
            <path fill-rule="evenodd" clip-rule="evenodd" d="M1.25 12C1.25 6.06294 6.06294 1.25 12 1.25C17.9371 1.25 22.75 6.06294 22.75 12C22.75 17.9371 17.9371 22.75 12 22.75C6.06294 22.75 1.25 17.9371 1.25 12ZM12 2.75C6.89137 2.75 2.75 6.89137 2.75 12C2.75 14.5456 3.77827 16.851 5.4421 18.5235C5.6225 17.5504 5.97694 16.6329 6.68837 15.8951C7.75252 14.7915 9.45416 14.25 12 14.25C14.5457 14.25 16.2474 14.7915 17.3115 15.8951C18.023 16.6329 18.3774 17.5505 18.5578 18.5236C20.2217 16.8511 21.25 14.5456 21.25 12C21.25 6.89137 17.1086 2.75 12 2.75ZM17.1937 19.6554C17.0918 18.4435 16.8286 17.5553 16.2318 16.9363C15.5823 16.2628 14.3789 15.75 12 15.75C9.62099 15.75 8.41761 16.2628 7.76815 16.9363C7.17127 17.5553 6.90811 18.4434 6.80622 19.6553C8.28684 20.6618 10.0747 21.25 12 21.25C13.9252 21.25 15.7131 20.6618 17.1937 19.6554Z" fill="currentColor"/>
          </svg>`;

const MENU_ICON = `<span class="t-icon-swap" data-state="a" aria-hidden="true">
              <svg class="t-icon" data-icon="a" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                <line x1="3" y1="5.5" x2="17" y2="5.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
                <line x1="3" y1="10" x2="17" y2="10" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
                <line x1="3" y1="14.5" x2="17" y2="14.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
              </svg>
              <svg class="t-icon" data-icon="b" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                <line x1="5" y1="5" x2="15" y2="15" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
                <line x1="15" y1="5" x2="5" y2="15" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
              </svg>
            </span>`;

export function pageHead({ title, description, path = '/intelligence', css = `/assets/intelligence.css?v=${ASSET_V.page}` }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  ${THEME_BOOT}
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="application-name" content="PetrolPrice" />
  <meta name="theme-color" content="#f1f1f0" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=4" />
  <link rel="icon" type="image/png" href="/assets/brand/favicons/favicon-64.png?v=1" />
  <title>${title}</title>
  <meta name="description" content="${description}" />
  <link rel="canonical" href="${APP_ORIGIN}${path}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${APP_ORIGIN}${path}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:image" content="https://petrolprice.xyz/assets/brand/og-image.png?v=4" />
  <meta property="og:site_name" content="petrolprice.xyz" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600&display=swap" media="print" onload="this.media='all'" />
  <noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600&display=swap" /></noscript>
  <link rel="stylesheet" href="/assets/shared.min.css?v=${ASSET_V.shared}" />
  <link rel="stylesheet" href="/assets/app.min.css?v=${ASSET_V.app}" />
  <link rel="stylesheet" href="/assets/app-rail.min.css?v=rail-23" />
  <link rel="stylesheet" href="${css}" />
  <script>
    /* Non-prod icons: monochrome mark on localhost and staging, same as the app. */
    (function () {
      try {
        var h = window.location.hostname;
        var staging = h.indexOf('staging.') !== -1;
        if (h !== 'localhost' && h !== '127.0.0.1' && !staging) return;
        var icon = document.querySelector('link[rel="icon"]');
        if (icon) icon.href = '/assets/brand/favicons/favicon-mono-64.png';
      } catch (_) {}
    })();
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  </script>
  <script defer src="/_vercel/insights/script.js"></script>
  <script defer src="/assets/posthog.min.js?v=2"></script>
</head>`;
}

export function appHeader({ label = 'Intelligence prices' } = {}) {
  return `<body class="ppx-shell ppx-shell--home">
  <script src="/assets/app-rail.min.js?v=rail-23"></script>
  <div class="app-home app-home--page" id="app-home" aria-hidden="false">
    <header class="app-home-top" aria-label="${label}">
      <div class="app-home-top-brand-row">
        <a href="/" class="app-home-brand site-wordmark site-wordmark-lockup" aria-label="PetrolPrice.xyz home">
          <img src="/assets/brand/logo.svg" alt="" class="site-wordmark-logo" width="28" height="28" decoding="async" fetchpriority="high" />
          <span>petrolprice.xyz</span>
        </a>
        <div class="app-topbar-actions">
          <a href="/me" id="app-topbar-account" class="app-topbar-icon-btn" aria-label="Account">
            ${ACCOUNT_ICON}
          </a>
          <div class="app-nav-menu-anchor">
            <button type="button" id="app-nav-menu-trigger" class="app-topbar-icon-btn app-nav-menu-trigger"
              aria-label="Open menu" aria-expanded="false" aria-controls="app-nav-overlay" aria-haspopup="menu">
              ${MENU_ICON}
            </button>
          </div>
        </div>
      </div>
    </header>
    <div class="app-home-scroll">`;
}

/**
 * The app's menu, item for item and in the app's order. The dashboard opens
 * Garage, Fuel Log, Time Machine and Settings as in-app panels; here they are
 * plain links, which land on the same views because the app host rewrites those
 * paths to the SPA. A menu that differs page to page reads as a different site.
 */
export function appFooterAndMenu({ current = 'intelligence' } = {}) {
  const cur = (key) => (key === current ? ' data-current="1" aria-disabled="true"' : '');
  return `    <footer class="site-footer site-footer--home" aria-label="Site footer">
      <div class="footer-row footer-row-top">
        <div class="footer-brand site-wordmark">petrolprice.xyz</div>
        <nav class="footer-nav-primary" aria-label="Footer">
          <a data-site-path="/about/" href="https://petrolprice.xyz/about/">About</a>
          <a data-site-path="/careers/" href="https://petrolprice.xyz/careers/">Careers</a>
          <a data-site-path="/blog/" href="https://petrolprice.xyz/blog/">Blog</a>
          <a data-site-path="/brand/" href="https://petrolprice.xyz/brand/">Brand</a>
          <a data-site-path="/faq/" href="https://petrolprice.xyz/faq/">FAQ</a>
          <a data-site-path="/methodology/" href="https://petrolprice.xyz/methodology/">Methodology</a>
          <a data-site-path="/mcp" href="https://petrolprice.xyz/mcp">MCP</a>
        </nav>
      </div>
      <div class="footer-divider" aria-hidden="true"></div>
      <div class="footer-row footer-row-bottom">
        <div class="footer-legal">
          <span class="footer-copyright">© 2026 PetrolPrice. All rights reserved.</span>
        </div>
      </div>
    </footer>
    </div>
  </div>
  <div id="app-nav-overlay" class="app-nav-overlay" hidden aria-hidden="true">
    <button type="button" class="app-nav-overlay-scrim" aria-label="Close menu" data-nav-dismiss></button>
    <div class="app-nav-overlay-panel" role="presentation">
      <div id="app-nav-menu" class="app-nav-menu" role="menu" aria-label="Site menu">
        <a id="app-nav-overview-link" class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/home" data-app-path="/home"${cur('home')}>
          <span>Home</span>
          <span class="app-nav-menu-item-sub">Every energy price at a glance</span>
        </a>
        <a id="app-nav-dashboard-link" class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/" data-app-path="/">
          <span>Petrol &amp; Diesel</span>
          <span class="app-nav-menu-item-sub">Pump prices in 196 markets</span>
        </a>
        <a id="app-nav-electricity-link" class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/electricity" data-app-path="/electricity">
          <span>Electricity</span>
          <span class="app-nav-menu-item-sub">Cost per kWh &amp; per 100 km</span>
        </a>
        <a id="app-nav-water-link" class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/water" data-app-path="/water">
          <span>Water</span>
          <span class="app-nav-menu-item-sub">Household price per m³</span>
        </a>
        <a id="app-nav-gas-link" class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/natural-gas" data-app-path="/natural-gas">
          <span>Natural gas</span>
          <span class="app-nav-menu-item-sub">Household price per kWh</span>
        </a>
        <a id="app-nav-jetfuel-link" class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/jet-fuel" data-app-path="/jet-fuel">
          <span>Jet fuel</span>
          <span class="app-nav-menu-item-sub">Airport and benchmark prices</span>
        </a>
        <a id="app-nav-intelligence-link" class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/intelligence" data-app-path="/intelligence"${cur('intelligence')}>
          <span>Intelligence</span>
          <span class="app-nav-menu-item-sub">What a million tokens costs</span>
        </a>
        <a id="app-nav-compare-link" class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/compare" data-app-path="/compare">
          <span>Compare Markets</span>
          <span class="app-nav-menu-item-sub">Find the cheapest fuel</span>
        </a>
        <a class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/garage" data-app-path="/garage">
          <span>My Garage</span>
          <span class="app-nav-menu-item-sub">Know what every tank costs</span>
        </a>
        <a class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/fuel-log" data-app-path="/fuel-log">
          <span>Fuel Log</span>
          <span class="app-nav-menu-item-sub">Track fuel &amp; spending</span>
        </a>
        <a class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/time-machine" data-app-path="/time-machine">
          <span>Time Machine</span>
          <span class="app-nav-menu-item-sub">Prices on any past date</span>
        </a>
        <a class="app-nav-menu-item" role="menuitem" href="https://app.petrolprice.xyz/settings" data-app-path="/settings">
          <span>Settings</span>
          <span class="app-nav-menu-item-sub">Currency, units &amp; display</span>
        </a>
        <a id="app-nav-home-link" class="app-nav-menu-item" role="menuitem" href="https://petrolprice.xyz/">
          <span>About</span>
          <span class="app-nav-menu-item-sub">About us &amp; support</span>
        </a>
      </div>
    </div>
  </div>
  <script defer src="/assets/app-nav-menu.min.js?v=${ASSET_V.nav}"></script>
  <script>
  /* Menu links follow the host you are reading. app-nav-menu.js already maps
     Dashboard and About by id; these are the rest. Hrefs in the markup are the
     production URLs so the menu still works with JS off, and an unknown host
     (a Vercel preview) is left alone rather than guessed at. */
  (function () {
    try {
      var h = location.hostname;
      var port = location.port ? ':' + location.port : '';
      var known = /(^|\.)petrolprice\.xyz$/.test(h) || h === 'localhost' || h === '127.0.0.1';
      if (!known) return;
      var onApp = h.indexOf('app.') === 0 || h === 'localhost' || h === '127.0.0.1';
      var appBase = location.protocol + '//' + (onApp ? h : 'app.' + h.replace(/^www\./, '')) + port;
      document.querySelectorAll('[data-app-path]').forEach(function (el) {
        el.setAttribute('href', appBase + el.getAttribute('data-app-path'));
      });
    } catch (_) {}
  })();
</script>`;
}
