/**
 * Static renderer for /ev and /ev/{market} — see EV-CHARGING-PLAN.md.
 *
 * Visual approach: this loads the dashboard's own `assets/app.min.css` and uses
 * the dashboard's own class names (`app-home-top`, `app-home-near-you-card`,
 * `app-home-search-suggest-item`). It is not styled to *resemble* the app; it is
 * the app's stylesheet. Custom CSS is confined to the `.ev-` block below and
 * covers only what the dashboard has no equivalent for.
 *
 * Per DESIGN.md: industrial/utilitarian, monochrome with the single orange
 * accent, borders and typography carrying hierarchy. Nothing decorative added.
 */

const ORIGIN = 'https://petrolprice.xyz';

export function esc(s) {
  return String(s == null ? '' : s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

const SYMBOL = { EUR: '€', GBP: '£', USD: '$', MYR: 'RM' };

function money(amount, currency, dp = 2) {
  if (amount == null || !Number.isFinite(amount)) return '—';
  const sym = SYMBOL[currency] || '';
  const n = amount.toFixed(dp);
  return sym === 'RM' ? `RM${n}` : sym ? `${sym}${n}` : `${n} ${currency}`;
}

/** Per-kWh and per-litre need more precision than a per-100km total. */
function rate(amount, currency) {
  return money(amount, currency, amount != null && amount < 1 ? 3 : 2);
}

function gradeLabel(g) {
  const named = {
    RON95: 'RON 95',
    RON97: 'RON 97',
    diesel: 'Diesel',
    diesel_plus: 'Diesel (premium)',
    diesel_budi: 'Diesel (BUDI subsidy)',
    x_diesel_eastmsia: 'Diesel (East Malaysia)',
    e10: 'E10',
  };
  if (named[g]) return named[g];
  return String(g).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/* --------------------------------------------------------------------------
   Shell
-------------------------------------------------------------------------- */

/* Copied from app.html: applies the stored theme before first paint so the page
   doesn't flash light before going dark. Kept byte-identical in behaviour — if
   app.html's version changes, change this too. */
const THEME_SCRIPT = `(function(){try{var KEY='ppx:theme';var LEGACY=['ppx_theme','app_theme','theme'];
function norm(raw){if(!raw)return null;var v=String(raw).trim().toLowerCase();
if(v==='device'||v==='auto'||v==='os')v='system';
if(v==='light'||v==='dark'||v==='system')return v;return null;}
var pref=norm(localStorage.getItem(KEY));
if(!pref){for(var i=0;i<LEGACY.length;i++){pref=norm(localStorage.getItem(LEGACY[i]));if(pref)break;}}
if(!pref)pref='system';
var resolved=pref==='system'?(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):pref;
document.documentElement.setAttribute('data-theme',resolved);}catch(e){}})();`;

/* Only what app.css has no equivalent for. Everything structural above this
   uses the dashboard's own classes. */
const PAGE_CSS = `
    /* .mk-header-cta lives in market.css, which the dashboard never loads —
       so the link gets its own minimal styling rather than a borrowed class. */
    .ev-cta{ font-size: 13px; font-weight: 600; text-decoration: none; color: var(--text); border: 1px solid color-mix(in srgb, var(--line) 72%, transparent); border-radius: 999px; padding: 7px 12px; white-space: nowrap; }
    .ev-cta:hover{ background: color-mix(in srgb, var(--line) 45%, transparent); }
    .ev-wrap{ padding: 0 var(--ppx-dsh-page-inset, 20px) 48px; max-width: var(--ppx-dsh-content-max, 1200px); margin: 0 auto; box-sizing: border-box; }
    .ev-lede{ margin: 0 0 18px; color: var(--muted); font-size: 14px; line-height: 1.5; max-width: 60ch; }
    /* The card class is shared with the home carousel, which reserves a fixed
       slide height. These are page cards, so they size to their content. */
    .ev-wrap .app-home-near-you-card{ min-height: 0; }
    .ev-hero{ margin: 20px 0 16px; }
    .ev-hero-kicker{ font-size: 12px; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; }
    .ev-hero-title{ font-family: var(--font-display); font-size: 22px; font-weight: 600; letter-spacing: -0.01em; margin: 0 0 10px; }
    .ev-hero-figure{ font-family: var(--font-display); font-size: 2rem; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.1; }
    .ev-hero-sub{ font-size: 13px; color: var(--muted); margin-top: 4px; }
    .ev-grid{ display: grid; gap: 12px; grid-template-columns: 1fr; }
    @media (min-width: 860px){ .ev-grid{ grid-template-columns: 1fr 1fr; align-items: start; } .ev-grid > .ev-span{ grid-column: 1 / -1; } }
    /* Dashboard row, minus the affordances of something you can tap. */
    .ev-wrap .app-home-search-suggest-item{ cursor: default; }
    .ev-wrap .app-home-search-suggest-item:hover{ background: transparent; }
    .ev-row-label{ display: flex; align-items: center; gap: 8px; min-width: 0; }
    .ev-row-sub{ font-size: 12px; color: var(--muted); }
    .ev-value{ font-variant-numeric: tabular-nums; font-weight: 600; font-size: var(--ppx-dsh-fs-suggest-val, 1.0625rem); white-space: nowrap; }
    .ev-value-sub{ font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; text-align: end; }
    .ev-cell{ display: flex; flex-direction: column; align-items: flex-end; gap: 1px; }
    .ev-best{ color: var(--orange); }
    .ev-divider{ height: 1px; background: color-mix(in srgb, var(--line) 72%, transparent); margin: 8px 2px; }
    .ev-group-label{ font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); padding: 6px 2px 2px; }
    .ev-note{ border: 1px solid color-mix(in srgb, var(--line) 72%, transparent); border-radius: 12px; padding: 12px 14px; font-size: 13px; line-height: 1.55; color: var(--muted); }
    .ev-note strong{ color: var(--text); font-weight: 600; }
    .ev-warn{ border-color: color-mix(in srgb, var(--fresh-warn, #b45309) 40%, transparent); }
    .ev-warn .ev-note-title{ color: var(--fresh-warn, #b45309); }
    .ev-note-title{ font-weight: 600; color: var(--text); margin-bottom: 4px; font-size: 13px; }
    .ev-list{ margin: 6px 0 0; padding-left: 18px; }
    .ev-list li{ margin: 3px 0; }
    .ev-meta{ font-size: 12px; color: var(--muted); margin-top: 10px; line-height: 1.5; }
    .ev-verdicts{ margin-top: 10px; padding-top: 10px; border-top: 1px solid color-mix(in srgb, var(--line) 72%, transparent); }
    .ev-verdicts .ev-meta{ margin: 0 0 4px; font-size: 13px; }
    .ev-verdicts .ev-meta:last-child{ margin-bottom: 0; }
    .ev-verdicts strong{ color: var(--text); font-weight: 600; }
    .ev-meta a{ color: inherit; }
    .ev-tag{ font-size: 11px; font-weight: 600; letter-spacing: 0.03em; text-transform: uppercase; padding: 2px 6px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--line) 80%, transparent); color: var(--muted); white-space: nowrap; }
    .ev-markets{ display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .ev-market-link{ display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--line) 72%, transparent); text-decoration: none; color: var(--text); font-size: 14px; font-weight: 600; }
`;

function head({ title, description, canonical, noindex }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${noindex ? '<meta name="robots" content="noindex, follow" />\n' : ''}<link rel="canonical" href="${esc(canonical)}" />
<meta name="color-scheme" content="light dark" />
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff" />
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0c0c0c" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${esc(canonical)}" />
<script>${THEME_SCRIPT}</script>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap" />
<!-- Same two sheets the dashboard loads, in the same order: shared.min.css owns
     the wordmark lockup and footer, app.min.css owns the cards, rows and tokens.
     Loaded plainly rather than with app.html's media=print swap — this page has no
     boot scripts measuring layout, so there is nothing to race. -->
<link rel="stylesheet" href="/assets/shared.min.css?v=272" />
<link rel="stylesheet" href="/assets/app.min.css?v=src-1" />
<style>${PAGE_CSS}</style>
</head>`;
}

function header(contextLabel) {
  return `<body>
<div class="app-home app-home--page">
<header class="app-home-top" aria-label="${esc(contextLabel)}">
  <div class="app-home-top-brand-row">
    <a href="/" class="app-home-brand site-wordmark site-wordmark-lockup" aria-label="PetrolPrice.xyz home">
      <img src="/assets/logo.svg" alt="" class="site-wordmark-logo" width="28" height="28" decoding="async" />
      <span>petrolprice.xyz</span>
    </a>
    <div class="app-topbar-actions">
      <a class="ev-cta" href="https://app.petrolprice.xyz/">Open app<span aria-hidden="true"> →</span></a>
    </div>
  </div>
</header>`;
}

function footer() {
  return `<footer class="site-footer">
  <div class="footer-row footer-row-top">
    <div class="footer-brand site-wordmark">petrolprice.xyz</div>
    <nav class="footer-nav-primary" aria-label="Footer">
      <a href="/fuel-prices/">Fuel prices</a>
      <a href="/ev">EV charging</a>
      <a href="/about/">About</a>
      <a href="/faq/">FAQ</a>
      <a href="/api">API</a>
    </nav>
  </div>
  <div class="footer-divider" aria-hidden="true"></div>
  <div class="footer-row footer-row-bottom">
    <div class="footer-legal">
      <span class="footer-copyright">© 2026 petrolprice.xyz. All rights reserved.</span>
      <span class="footer-legal-sep" aria-hidden="true">·</span>
      <a href="/privacy/">Privacy Policy</a>
      <span class="footer-legal-sep" aria-hidden="true">·</span>
      <a href="/terms/">Terms of Service</a>
    </div>
    <div class="footer-contact"><a href="mailto:hello@petrolprice.xyz">hello@petrolprice.xyz</a></div>
  </div>
</footer>
</div>
</body>
</html>
`;
}

/* --------------------------------------------------------------------------
   Pieces
-------------------------------------------------------------------------- */

function card(title, bodyHtml, extraClass = '') {
  return `<section class="app-home-near-you-card ${extraClass}">
  <div class="app-home-near-you-head">
    <div class="app-home-near-you-title-wrap">
      <h2 class="app-home-near-you-title">${esc(title)}</h2>
    </div>
  </div>
  ${bodyHtml}
</section>`;
}

function row({ label, sub, value, valueSub, best, tag }) {
  return `<div class="app-home-search-suggest-item" role="listitem">
  <div class="app-home-search-suggest-item-main">
    <div class="ev-row-label">
      <span>${esc(label)}</span>
      ${tag ? `<span class="ev-tag">${esc(tag)}</span>` : ''}
    </div>
  </div>
  <div class="ev-cell">
    <span class="ev-value${best ? ' ev-best' : ''}">${esc(value)}</span>
    ${valueSub ? `<span class="ev-value-sub">${esc(valueSub)}</span>` : ''}
  </div>
</div>${sub ? `<div class="ev-row-sub" style="padding:0 2px 4px">${esc(sub)}</div>` : ''}`;
}

/** The comparison table: charging rows, a rule, then fuel. Never interleaved. */
function comparisonCard(m) {
  const cur = m.cheapestCharge ? m.cheapestCharge.currency : null;
  const rows = [];

  rows.push('<div class="ev-group-label">Charging</div>');
  for (const r of m.charging) {
    rows.push(
      row({
        label: r.kind === 'home' ? 'Home charging' : r.label,
        value: money(r.per100km, r.currency),
        valueSub: `${rate(r.perKwh, r.currency)}/kWh`,
        best: r === m.cheapestCharge,
        tag: r.stale ? 'unverified' : r.converted ? 'converted' : null,
      }),
    );
  }

  if (m.fuel.length) {
    rows.push('<div class="ev-divider" aria-hidden="true"></div>');
    rows.push('<div class="ev-group-label">Fuel</div>');
    for (const r of m.fuel) {
      rows.push(
        row({
          label: gradeLabel(r.label),
          value: money(r.per100km, r.currency),
          valueSub: `${rate(r.perLitre, r.currency)}/L`,
          best: r === m.cheapestFuel,
        }),
      );
    }
  }

  /* Two lines, never one. The cheapest charge is nearly always the home rate, so
     a lone "charging saves X" can read as good news while the public rows above
     cost more than petrol. */
  // Not lowercased: grade names are proper labels ("RON 95"), not common nouns.
  const fuelName = m.cheapestFuel ? gradeLabel(m.cheapestFuel.label) : 'fuel';
  const line = (label, delta) =>
    delta == null
      ? null
      : delta > 0
        ? `<strong>${esc(label)}</strong> is ${esc(money(delta, cur))} cheaper per 100 km than ${esc(fuelName)}.`
        : `<strong>${esc(label)}</strong> costs ${esc(money(Math.abs(delta), cur))} <em>more</em> per 100 km than ${esc(fuelName)}.`;

  const verdicts = [line('Charging at home', m.verdicts.home), line('Public fast charging', m.verdicts.public)].filter(
    Boolean,
  );
  if (m.verdicts.public == null && m.cheapestFuel) {
    verdicts.push(
      'We have no verified public charging rate in this market yet, so there is no public-vs-fuel comparison to draw.',
    );
  }

  return card(
    'Cost per 100 km',
    `<div class="app-home-near-you-list" role="list">${rows.join('\n')}</div>
  ${verdicts.length ? `<div class="ev-verdicts">${verdicts.map((v) => `<p class="ev-meta">${v}</p>`).join('')}</div>` : ''}`,
  );
}

function coverageNote(m) {
  if (m.coverageComplete && m.claimsRanking) return '';

  /* Two different situations, and conflating them would be dishonest in opposite
     directions. Ranking some networks while missing the biggest is a wrong answer.
     Ranking none is simply a narrower page — no warning warranted, just a note on
     what it does not cover. */
  if (!m.claimsRanking) {
    return `<div class="ev-note ev-span">
  <div class="ev-note-title">Home charging only, for now</div>
  This page compares charging at home against fuel. We do not yet carry verified public
  charging rates for this market — operators here publish tariffs in their apps rather than on
  the web, so each one has to be entered by hand.
</div>`;
  }

  const names = m.missingMajor.map((n) => `<li>${esc(n)}</li>`).join('');
  return `<div class="ev-note ev-warn ev-span">
  <div class="ev-note-title">This ranking is incomplete</div>
  We have not verified tariffs for ${m.missingMajor.length === 1 ? 'one major network' : `${m.missingMajor.length} major networks`} in this market:
  <ul class="ev-list">${names}</ul>
  Until they are published, treat the order above as provisional — one of them may well be cheaper than
  everything listed. The page is excluded from search results for this reason.
</div>`;
}

function assumptionsCard(m, homeRate) {
  const a = m.assumptions;
  const bits = [
    `<li>Electric consumption assumed at <strong>${a.kwhPer100km} kWh per 100 km</strong>.</li>`,
    `<li>Fuel consumption assumed at <strong>${a.lPer100km} L per 100 km</strong>.</li>`,
  ];
  if (homeRate && homeRate.tiered) {
    bits.push(
      `<li>The home rate is the <strong>marginal</strong> rate, not the average — charging pushes a household into a higher tariff block, and billing follows the block you land in.</li>`,
    );
  }
  if (m.charging.some((r) => r.converted)) {
    bits.push(`<li>Per-minute tariffs are converted at an assumed ${a.assumedChargeKw} kW charge rate and tagged.</li>`);
  }
  return card('Assumptions', `<div class="ev-note" style="border:none;padding:0"><ul class="ev-list" style="margin-top:0">${bits.join('')}</ul></div>`);
}

function sourcesCard(m, homeRate) {
  const items = [];
  if (homeRate) {
    items.push(
      `<li>Home rate — ${esc(homeRate.authority || 'composed from published components')}${
        homeRate.url ? ` · <a href="${esc(homeRate.url)}" rel="nofollow noopener">source</a>` : ''
      }${homeRate.confidence === 'derived' ? ' · <em>derived, not read from a bill</em>' : ''}</li>`,
    );
  }
  for (const r of m.charging.filter((x) => x.kind === 'network')) {
    items.push(
      `<li>${esc(r.label)}${r.source ? ` · <a href="${esc(r.source)}" rel="nofollow noopener">tariff page</a>` : ''}${
        r.verified ? ` · verified ${esc(r.verified)}` : ''
      }</li>`,
    );
  }
  if (m.fuel.length && m.fuelAsOf) items.push(`<li>Fuel prices — petrolprice.xyz, ${esc(m.fuelAsOf)}</li>`);
  return card('Sources', `<ul class="ev-list" style="margin:0;font-size:13px;color:var(--muted)">${items.join('')}</ul>`);
}

function caveatsCard(notes) {
  if (!notes || !notes.length) return '';
  return `<div class="ev-note ev-span">
  <div class="ev-note-title">Worth knowing</div>
  <ul class="ev-list">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>
</div>`;
}

/* --------------------------------------------------------------------------
   Pages
-------------------------------------------------------------------------- */

export function renderMarketPage(m, { homeRate, notes }) {
  const title = `EV charging cost in ${m.name} — per kWh and per 100 km`;
  const description =
    `What it costs to charge an electric car in ${m.name}: home rate, every public network we have verified, ` +
    `and how each compares with petrol and diesel per 100 km.`;
  const canonical = `${ORIGIN}/ev/${m.slug}`;

  const cheapest = m.cheapestCharge;
  const hero = `<div class="ev-hero">
  <div class="ev-hero-kicker">EV charging · ${esc(m.name)}</div>
  <h1 class="ev-hero-title">What it costs to charge in ${esc(m.name)}</h1>
  ${
    cheapest
      ? `<div class="ev-hero-figure">${esc(money(cheapest.per100km, cheapest.currency))} <span style="font-size:14px;font-weight:400;color:var(--muted)">per 100 km</span></div>
  <div class="ev-hero-sub">${esc(cheapest.kind === 'home' ? 'Charging at home' : cheapest.label)} · ${esc(rate(cheapest.perKwh, cheapest.currency))}/kWh</div>`
      : '<div class="ev-hero-sub">No verified charging rate for this market yet.</div>'
  }
</div>
<p class="ev-lede">Public fast charging and home charging are different products, and we never average them —
public rates commonly run two to four times the home rate. Both are shown separately below.</p>`;

  return `${head({ title, description, canonical, noindex: !m.indexable })}
${header(`EV charging in ${m.name}`)}
<main class="ev-wrap">
${hero}
<div class="ev-grid">
${coverageNote(m)}
${comparisonCard(m)}
<div style="display:grid;gap:12px">
${assumptionsCard(m, homeRate)}
${sourcesCard(m, homeRate)}
</div>
${caveatsCard(notes)}
</div>
</main>
${footer()}`;
}

export function renderIndex(markets) {
  const title = 'EV charging costs by country — petrolprice.xyz';
  const description =
    'What it costs to charge an electric car, per kWh and per 100 km, compared with petrol and diesel in the same market.';
  const links = markets
    .map(
      (m) =>
        `<a class="ev-market-link" href="/ev/${esc(m.slug)}">${esc(m.name)}<span style="font-weight:400;color:var(--muted)">${esc(
          m.cheapestCharge ? `${money(m.cheapestCharge.per100km, m.cheapestCharge.currency)}/100km` : '—',
        )}</span></a>`,
    )
    .join('\n');

  return `${head({ title, description, canonical: `${ORIGIN}/ev`, noindex: !markets.some((m) => m.indexable) })}
${header('EV charging')}
<main class="ev-wrap">
<div class="ev-hero">
  <div class="ev-hero-kicker">EV charging</div>
  <h1 class="ev-hero-title">What it costs to charge an electric car</h1>
</div>
<p class="ev-lede">Home and public charging priced separately, per kWh and per 100 km, next to the petrol and diesel
prices we already track in the same market. Public charging tariffs are read from each operator's own published
page — where we have not verified an operator, we say so rather than estimate.</p>
${card(
  'Markets',
  `<div class="ev-markets">${links}</div>
  <p class="ev-meta">More markets as operator tariffs are verified. Coverage is deliberately narrow: there is no
  authoritative feed for public charging prices, so every figure is entered by hand from the operator.</p>`,
)}
</main>
${footer()}`;
}
