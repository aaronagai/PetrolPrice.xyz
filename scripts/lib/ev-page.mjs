/**
 * Static renderer for /electricity and /electricity/{market} — see EV-CHARGING-PLAN.md.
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

/* Currencies are written as ISO codes, never symbols.
 *
 * A symbol set has to be complete to be safe: the markets without one fell back
 * to a code, so one table could read "RM0.44" beside "0.31 SGD" and a reader had
 * to know that RM and MYR were the same thing. "$" is worse — it is eleven
 * different currencies, and this page ranks markets against each other in USD.
 * A code is unambiguous everywhere and needs no lookup table to stay correct as
 * markets are added. */

/** Provider name → a token safe for an element id. */
function slugish(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Currencies with no circulating minor unit — the ISO 4217 zero-decimal set,
 * plus IDR, whose sen has not been in use for decades.
 */
const ZERO_DECIMAL = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'IDR', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG',
  'RWF', 'UGX', 'UYI', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
]);

function money(amount, currency, dp = 2) {
  if (amount == null || !Number.isFinite(amount)) return '—';
  /* Annual figures run to four and five digits, and in the weaker currencies to
     seven — "1029" and "2437500" are not numbers anyone reads at a glance.

     Decimals go the other way. "98,502.54 IDR" claims a precision no rupiah
     tariff has, and several currencies here (IDR, VND, KRW, JPY, CLP) have no
     circulating minor unit at all — "744.55 JPY" is not a price that can exist.
     So: no decimals for those currencies, and none once a number is large enough
     that they cannot matter regardless of currency. */
  const places = dp === 2 && (ZERO_DECIMAL.has(currency) || Math.abs(amount) >= 1000) ? 0 : dp;
  const n = amount.toLocaleString('en-GB', { minimumFractionDigits: places, maximumFractionDigits: places });
  return currency ? `${n} ${currency}` : n;
}

/** Per-kWh and per-litre need more precision than a per-100km total. */
function rate(amount, currency) {
  return money(amount, currency, amount != null && amount < 1 ? 3 : 2);
}

/** Same currency codes the dashboard Settings list offers. */
const PPX_CURRENCIES = ['local', 'USD', 'EUR', 'GBP', 'CNY', 'JPY', 'RUB', 'AED', 'SAR', 'MXN', 'MYR', 'SGD'];

/** Table cell amount only — unit lives in the `/kWh` column header (`$0.054`, `€0.047`). */
function formatKwh(amount, currency) {
  return rate(amount, currency);
}

/** 1M % against the nearest reading ~30 days before the latest, same window as fuel. */
function pct1mFromPoints(points, tier) {
  if (!points || points.length < 2) return null;
  const series = tier
    ? points.filter((p) => !p.tier || p.tier === tier)
    : points;
  if (series.length < 2) return null;
  const latest = series[series.length - 1];
  const now = latest.value;
  if (!Number.isFinite(now) || now === 0) return null;
  const targetMs = Date.parse(latest.date) - 30 * 86400000;
  let best = null;
  for (const p of series) {
    if (!Number.isFinite(p.value)) continue;
    const t = Date.parse(p.date);
    if (t > targetMs) break;
    best = p;
  }
  if (!best || best.date === latest.date) return null;
  const spanDays = (Date.parse(latest.date) - Date.parse(best.date)) / 86400000;
  if (spanDays < 15 || spanDays > 75) return null;
  if (!best.value) return null;
  return ((now - best.value) / best.value) * 100;
}

function freshnessDays(iso, today) {
  if (!iso) return null;
  const a = Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((b - a) / 86400000));
}

function freshnessHtml(days) {
  if (days == null || !Number.isFinite(days)) return '';
  const band = days <= 7 ? 'fresh' : days <= 14 ? 'warn' : 'stale';
  const label = days === 0 ? 'today' : `${days}d`;
  return `<span class="ppx-freshness ppx-freshness--${band}"> ${esc(label)}</span>`;
}

/**
 * When a tariff took effect.
 *
 * The rows carried a fuel-style freshness age computed from `verified`, which is
 * the date we last read the workbook — so every row read "today", including
 * Sarawak Energy's, whose rate has been in force since January 2015. A price the
 * page fetched today is not a price set today, and saying so was simply wrong.
 *
 * The age idiom does not transfer either. A pump price from 2015 is stale; a
 * regulated tariff from 2015 is current, because the regulator has not changed
 * it. Showing "4245d" would trade one wrong answer for another, so the row shows
 * the date the tariff has applied from and leaves the reader to judge it.
 */
function sinceHtml(period) {
  const iso = String(period || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  const label = d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `<span class="ppx-freshness ppx-freshness--since"> since ${esc(label)}</span>`;
}

function pctCellHtml(p) {
  if (p == null || !Number.isFinite(p)) return '<span class="app-dsh-pct app-dsh-pct--na">—</span>';
  const up = p > 0.0001;
  const down = p < -0.0001;
  const arrow = up ? '▲' : down ? '▼' : '';
  const cls = up
    ? 'app-dsh-pct app-dsh-pct--up'
    : down
      ? 'app-dsh-pct app-dsh-pct--down'
      : 'app-dsh-pct app-dsh-pct--flat';
  const s = `${Math.abs(p).toFixed(1)}%`;
  return `<span class="${cls}">${arrow ? `${arrow} ` : ''}${esc(s)}</span>`;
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
    /* The dashboard declares this on html,body in app.html's inline <style> —
       not in app.css — so every page that loads app.css without app.html gets
       macOS's default subpixel antialiasing instead. Same font, same weight,
       same size, visibly heavier strokes: it made every bold thing here (market
       names, prices, column heads, the h1) read a notch bolder than the same
       element on /home. Kept to the one property app.html sets, so the two
       surfaces stay identical rather than merely both being deliberate. */
    html, body{ -webkit-font-smoothing: antialiased; }

    /* .mk-header-cta lives in market.css, which the dashboard never loads —
       so the link gets its own minimal styling rather than a borrowed class. */
    .ev-cta{ font-size: 13px; font-weight: 600; text-decoration: none; color: var(--text); border: 1px solid color-mix(in srgb, var(--line) 72%, transparent); border-radius: 999px; padding: 7px 12px; white-space: nowrap; }
    .ev-cta:hover{ background: color-mix(in srgb, var(--line) 45%, transparent); }
    /* The dashboard does not centre a fixed-width column — --ppx-dsh-page-inset
       already resolves to max(48px, (100vw - 1200px)/2), so each block just takes
       that margin. Adding our own max-width on top produced the narrow column. */
    .ev-wrap{ padding: 0 0 48px; margin: 0; max-width: none; }
    .ev-wrap > .ev-hero,
    .ev-wrap > .ev-lede,
    .ev-wrap > .ev-controls,
    .ev-wrap > .ev-meta,
    .ev-wrap > .ev-empty,
    .ev-wrap > .ev-grid{ margin-left: var(--ppx-dsh-page-inset); margin-right: var(--ppx-dsh-page-inset); }
    .ev-lede{ margin: 0 0 18px; color: var(--muted); font-size: 14px; line-height: 1.5; max-width: 60ch; }
    /* The card class is shared with the home carousel, which reserves a fixed
       slide height. These are page cards, so they size to their content. */
    .ev-wrap .app-home-near-you-card{ min-height: 0; }
    .ev-hero{ margin: 20px 0 16px; }
    .ev-hero-kicker{ font-size: 12px; font-weight: 500; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); margin: 0 0 6px; }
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

    /* History sparkline. Deliberately the same shape as the fuel market pages'
       chart — server-rendered SVG, no canvas, no JS — but drawn with this
       page's own tokens, because market.css is never loaded here. The accent
       carries the series a reader came for; anything else is a hairline in the
       text colour, so the chart stays monochrome-plus-one like the rest. */
    .ev-chart-figure{ margin: 2px 0 0; }
    .ev-chart{ display: block; width: 100%; height: 180px; overflow: visible; }
    .ev-chart-line{ fill: none; stroke-width: 1.75; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    .ev-chart-line-0{ stroke: var(--orange); }
    .ev-chart-line-1{ stroke: color-mix(in srgb, var(--text) 55%, transparent); }
    .ev-chart-line-2{ stroke: color-mix(in srgb, var(--text) 35%, transparent); }
    .ev-chart-line-3{ stroke: color-mix(in srgb, var(--text) 22%, transparent); }
    .ev-chart-caption{ display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; justify-content: space-between; font-size: 12px; color: var(--muted); margin-top: 6px; font-variant-numeric: tabular-nums; }
    .ev-chart-legend{ display: flex; flex-wrap: wrap; gap: 10px; }
    .ev-legend-item{ display: inline-flex; align-items: center; gap: 5px; }
    .ev-swatch{ width: 10px; height: 2px; border-radius: 2px; display: inline-block; }
    .ev-swatch-0{ background: var(--orange); }
    .ev-swatch-1{ background: color-mix(in srgb, var(--text) 55%, transparent); }
    .ev-swatch-2{ background: color-mix(in srgb, var(--text) 35%, transparent); }
    .ev-swatch-3{ background: color-mix(in srgb, var(--text) 22%, transparent); }

    /* ------------------------------------------------------------------
       MIRRORED FROM app.html's inline <style> — tokens only.

       app.css already owns every .app-home-* rule this page borrows: the
       table, the header cells, the rows, the flags, and the responsive steps
       that go with them. What it does not define is this handful of tokens,
       which live in app.html's inline block that this page never loads.

       This block used to mirror the component rules too, and that quietly
       cost us parity rather than buying it: our <style> sits *after*
       app.min.css here and *before* it on the dashboard, so copies that are
       inert there shadowed the real rules here. Phones kept desktop header
       sizes, the header hairline doubled up against the sticky shadow, and
       the row rules drifted from the dashboard's. Add tokens here if you
       need them; do not copy .app-home-* component rules back in.
       ------------------------------------------------------------------ */
    :root{
      --ppx-bg: #f1f1f0;
      --ppx-muted: rgba(0, 0, 0, 0.55);
      --ppx-line: rgba(0, 0, 0, 0.1);
    }
    @media (prefers-color-scheme: dark){
      :root:not([data-theme="light"]){
        --ppx-bg: #0c0c0c;
        --ppx-muted: rgba(255, 255, 255, 0.55);
        --ppx-line: rgba(255, 255, 255, 0.1);
      }
    }
    :root[data-theme="dark"]{
      --ppx-bg: #0c0c0c;
      --ppx-muted: rgba(255, 255, 255, 0.55);
      --ppx-line: rgba(255, 255, 255, 0.1);
    }
    /* ------------------------- end mirrored block ------------------------- */

    /* Index-specific additions. */
    .ev-controls{ display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin: 4px 0 10px; }
    /* app.css gives .app-home-fuel-tabs width:100%, which would push the search
       box onto its own line. */
    .ev-tabs{ flex: 1 1 auto; min-width: 0; width: auto; }
    /* Ink bar is .app-home-fuel-tabs-indicator from app.css — JS positions it
       the same way as petrol (homePositionFuelTabIndicator). Do not draw a
       per-tab ::after; that would stack on top of the sliding bar. */
    /* app.html strips the UA button chrome off this trigger in the same rule as
       the column-head buttons. Only that rule's other half was ever mirrored
       here, so the button kept its default border — and app.css's
       border-radius:999px turned it into an oval floating around the icon.
       Sizing, colour and font all come from app.css; this is only the reset. */
    .app-home-period-trigger{ margin: 0; border: none; background: transparent; cursor: pointer; }
    .ev-dd{ position: relative; }
    /* One market picked and the trigger is the dashboard's exactly: the flag
       says which, so the label stays screen-reader-only. Several picked is the
       one case the dashboard reads poorly — it shows a bare globe and hides
       "3 countries" from sight — so the count surfaces here. */
    .ev-dd .app-home-country-tabs-trigger--filtered.is-multi .app-home-country-trigger-label{
      position: static; width: auto; height: auto; margin: 0; padding: 0;
      clip: auto; max-width: 14ch; overflow: hidden; text-overflow: ellipsis;
    }
    /* app.css's --filtered pill tint is written at a lower specificity than the
       plain "background: transparent" two rules above it, so it never lands and
       its orange status dot is left floating over bare canvas. Re-assert it at
       a weight that sticks: the dot needs a pill to sit in to read as attached. */
    .ev-dd .app-home-country-trigger.app-home-country-tabs-trigger--filtered{
      background: color-mix(in srgb, var(--orange) 14%, transparent);
      color: var(--text);
    }
    .ev-dd .app-home-country-trigger.app-home-country-tabs-trigger--filtered:hover{
      background: color-mix(in srgb, var(--orange) 20%, transparent);
    }
    /* The light theme paints every country trigger #f8fafc at a specificity even
       that can't reach, so tint over the top of it. */
    html[data-theme="light"] .app-home .ev-dd .app-home-country-tabs-trigger--filtered{
      background: color-mix(in srgb, var(--orange) 14%, #f8fafc);
    }
    /* The dot lands on top of the chevron once the label widens the pill. */
    .ev-dd .app-home-country-tabs-trigger--filtered{ padding-inline-end: 8px; }
    .ev-dd .app-home-country-tabs-trigger--filtered::before{ top: 5px; right: 5px; }
    /* Sort rows borrow the country option so they get its ✓; without a flag to
       sit beside it, the label wants the gap back. */
    .ev-sort-option{ gap: 0; }
    /* The two sheets are app.css's, but its search field lives inside the
       dashboard's own shell; these are the few properties that shell supplies. */
    .app-home-bottom-sheet .app-home-search{ display: flex; align-items: center; gap: 8px; padding: 0 16px 12px; border-bottom: 1px solid var(--hairline); }
    .app-home-bottom-sheet .app-home-search > svg{ flex: 0 0 auto; width: 16px; height: 16px; color: var(--muted); }
    /* 16px keeps iOS from auto-zooming the field on focus. */
    .app-home-bottom-sheet .app-home-search-input{ flex: 1 1 auto; min-width: 0; margin: 0; padding: 4px 0; border: none; background: transparent; font-family: var(--font); font-size: 16px; color: var(--text); }
    .app-home-bottom-sheet .app-home-search-input:focus{ outline: none; }
    .app-home-bottom-sheet .app-home-search-input::placeholder{ color: var(--muted); }
    .app-home-region-search-sheet a.app-home-search-suggest-item,
    .app-home-region-search-sheet button.app-home-search-suggest-item{ text-decoration: none; color: inherit; background: transparent; font: inherit; width: 100%; }
    .app-home-region-search-sheet-scroll{ overflow-y: auto; -webkit-overflow-scrolling: touch; flex: 1 1 auto; min-height: 0; padding-bottom: calc(24px + env(safe-area-inset-bottom, 0px)); }
    .ev-table-outer{ margin-bottom: 8px; }
    /* Column widths come from app.css (.app-home-th--rank / --name / --price / --chg)
       — same rules the fuel table uses. Do not re-pin widths here. */
    .ev-hidden-class{ display: none !important; }
    .ev-row-class{ color: var(--muted); }
    .ev-trow-link{ text-decoration: none; color: inherit; display: block; width: 100%;
      background: none; border: 0; padding: 0; margin: 0; font: inherit; text-align: left; cursor: pointer; }
    .ev-trow-link:hover .app-home-region-country{ text-decoration: underline; }
    .ev-empty{ color: var(--muted); font-size: 14px; padding: 12px 2px; }
    .ev-table .app-home-col-head-btn{ cursor: pointer; }
    /* Every rule that used to live here — a hand-rolled two-line market cell, a
       flex price stack, a native-currency subline, the up/down colours — has
       been dropped in favour of the dashboard's own classes on the markup side
       (app-home-region-country / -place, app-home-price-native).

       The hand-rolled set was not merely duplicative, it was a shade off in
       every direction: .app-home-td--name sets font-weight 600, and where the
       dashboard resets it to 400 on the secondary lines, these never did. So
       both sublines came out bold, the region name 13px against the
       dashboard's 14px, and the native quote 13px against its 11.5px. The row
       read as one flat weight instead of a name with detail beneath it. */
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
<!-- Same icons, same cache-bust versions, as the market pages and the dashboard.
     These were missing here, so every /electricity page fell back to whatever the
     browser guessed. -->
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=4" />
<link rel="icon" type="image/png" href="/assets/favicon-64.png?v=1" />
<script>
  /* Non-prod icons: monochrome mark on localhost and staging so tabs
     and Add-to-Home-Screen are never mistaken for live production. */
  (function () {
    try {
      var h = window.location.hostname;
      var staging = h === 'staging.petrolprice.xyz' || h.endsWith('.staging.petrolprice.xyz');
      if (h !== 'localhost' && h !== '127.0.0.1' && !staging) return;
      var icon = document.querySelector('link[rel="icon"]');
      if (icon) icon.href = '/assets/favicon-mono-64.png';
      document.querySelectorAll('link[rel="apple-touch-icon"]').forEach(function (el) {
        el.href = '/assets/apple-touch-icon-mono.png';
      });
      var manifest = document.querySelector('link[rel="manifest"]');
      if (manifest) manifest.href = '/manifest-staging.webmanifest';
    } catch (_) {}
  })();
</script>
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
     Loaded plainly (not media=print→all) so the class-tab ink bar can measure
     offsetLeft/Width on first paint — same trap as petrol if CSS arrives late. -->
<link rel="stylesheet" href="/assets/shared.min.css?v=272" />
<link rel="stylesheet" href="/assets/vendor/flag-icons/css/flag-icons.min.css" />
<link rel="stylesheet" href="/assets/app.min.css?v=src-1" />
<style>${PAGE_CSS}</style>
</head>`;
}

/* The dashboard's own top bar, markup-for-markup: brand lockup, account icon,
   hamburger with the icon-swap. Anything less reads as a different site. The
   account button and menu trigger are wired by app-nav-menu.min.js, the same
   script /home and /compare use. */
function header(contextLabel) {
  return `<body class="ppx-shell ppx-shell--home">
<div class="app-home app-home--page" id="app-home">
<header class="app-home-top" aria-label="${esc(contextLabel)}">
  <div class="app-home-top-brand-row">
    <a href="https://app.petrolprice.xyz/" class="app-home-brand site-wordmark site-wordmark-lockup" aria-label="PetrolPrice.xyz dashboard">
      <img src="/assets/logo.svg" alt="" class="site-wordmark-logo" width="28" height="28" decoding="async" fetchpriority="high" />
      <span>petrolprice.xyz</span>
    </a>
    <div class="app-topbar-actions">
      <a id="app-topbar-account" class="app-topbar-icon-btn" href="https://app.petrolprice.xyz/me" aria-label="Account">
        <!-- user-circle (outline) from Reicon — https://reicon.dev — MIT, github.com/dqev/reicon -->
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path fill-rule="evenodd" clip-rule="evenodd" d="M8.25 9C8.25 6.92893 9.92893 5.25 12 5.25C14.0711 5.25 15.75 6.92893 15.75 9C15.75 11.0711 14.0711 12.75 12 12.75C9.92893 12.75 8.25 11.0711 8.25 9ZM12 6.75C10.7574 6.75 9.75 7.75736 9.75 9C9.75 10.2426 10.7574 11.25 12 11.25C13.2426 11.25 14.25 10.2426 14.25 9C14.25 7.75736 13.2426 6.75 12 6.75Z" fill="currentColor"/>
          <path fill-rule="evenodd" clip-rule="evenodd" d="M1.25 12C1.25 6.06294 6.06294 1.25 12 1.25C17.9371 1.25 22.75 6.06294 22.75 12C22.75 17.9371 17.9371 22.75 12 22.75C6.06294 22.75 1.25 17.9371 1.25 12ZM12 2.75C6.89137 2.75 2.75 6.89137 2.75 12C2.75 14.5456 3.77827 16.851 5.4421 18.5235C5.6225 17.5504 5.97694 16.6329 6.68837 15.8951C7.75252 14.7915 9.45416 14.25 12 14.25C14.5457 14.25 16.2474 14.7915 17.3115 15.8951C18.023 16.6329 18.3774 17.5505 18.5578 18.5236C20.2217 16.8511 21.25 14.5456 21.25 12C21.25 6.89137 17.1086 2.75 12 2.75ZM17.1937 19.6554C17.0918 18.4435 16.8286 17.5553 16.2318 16.9363C15.5823 16.2628 14.3789 15.75 12 15.75C9.62099 15.75 8.41761 16.2628 7.76815 16.9363C7.17127 17.5553 6.90811 18.4434 6.80622 19.6553C8.28684 20.6618 10.0747 21.25 12 21.25C13.9252 21.25 15.7131 20.6618 17.1937 19.6554Z" fill="currentColor"/>
        </svg>
      </a>
      <div class="app-nav-menu-anchor">
        <button type="button" id="app-nav-menu-trigger" class="app-topbar-icon-btn app-nav-menu-trigger"
          aria-label="Open menu" aria-expanded="false" aria-controls="app-nav-overlay" aria-haspopup="menu">
          <span class="t-icon-swap" data-state="a" aria-hidden="true">
            <svg class="t-icon" data-icon="a" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
              <line x1="3" y1="5.5" x2="17" y2="5.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
              <line x1="3" y1="10" x2="17" y2="10" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
              <line x1="3" y1="14.5" x2="17" y2="14.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
            </svg>
            <svg class="t-icon" data-icon="b" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
              <line x1="5" y1="5" x2="15" y2="15" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
              <line x1="15" y1="5" x2="5" y2="15" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
            </svg>
          </span>
        </button>
      </div>
    </div>
  </div>
</header>
<div class="app-home-scroll">`;
}

/* Same overlay the dashboard uses. The rows that open in-app panels there
   (Garage, Fuel Log, Time Machine, Settings) are plain links here, because this
   is a static page with no SPA to open — the app host rewrites those paths. */
function navOverlay(current) {
  /* `data-app-path` is what keeps a staging reader on staging: the href is the
     production URL for the no-JS case, and the script below rewrites it to the
     host actually being read. */
  const item = (path, label, sub, isCurrent, opts) => {
    const o = opts || {};
    const attrs = [
      o.id ? `id="${o.id}"` : '',
      'class="app-nav-menu-item"',
      'role="menuitem"',
      o.site ? `href="https://petrolprice.xyz${path}"` : `href="https://app.petrolprice.xyz${path}"`,
      o.site ? '' : `data-app-path="${path}"`,
      isCurrent ? 'data-current="1" aria-disabled="true"' : '',
    ].filter(Boolean).join(' ');
    return `<a ${attrs}>
      <span>${esc(label)}</span>
      <span class="app-nav-menu-item-sub">${esc(sub)}</span>
    </a>`;
  };

  return `<div id="app-nav-overlay" class="app-nav-overlay" hidden aria-hidden="true">
  <button type="button" class="app-nav-overlay-scrim" aria-label="Close menu" data-nav-dismiss></button>
  <div class="app-nav-overlay-panel" role="presentation">
    <div id="app-nav-menu" class="app-nav-menu" role="menu" aria-label="Site menu">
      ${item('/', 'Petrol & Diesel', 'Pump prices in 196 markets', false, { id: 'app-nav-dashboard-link' })}
      ${item('/electricity', 'Electricity', 'Household price per kWh', current === 'electricity')}
      ${item('/intelligence', 'Intelligence', 'What a million tokens costs', current === 'intelligence')}
      ${item('/compare', 'Compare Markets', 'Find the cheapest fuel', false)}
      ${item('/garage', 'My Garage', 'Know what every tank costs', false)}
      ${item('/fuel-log', 'Fuel Log', 'Track fuel & spending', false)}
      ${item('/time-machine', 'Time Machine', 'Prices on any past date', false)}
      ${item('/settings', 'Settings', 'Currency, units & display', false)}
      ${item('/', 'About', 'About us & support', false, { id: 'app-nav-home-link', site: true })}
    </div>
  </div>
</div>
<script defer src="/assets/app-nav-menu.min.js?v=navcurrent-0723"></script>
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

function footer() {
  return `<footer class="site-footer site-footer--home">
  <div class="footer-row footer-row-top">
    <div class="footer-brand site-wordmark">petrolprice.xyz</div>
    <nav class="footer-nav-primary" aria-label="Footer">
      <a href="/fuel-prices/">Fuel prices</a>
      <a href="/electricity">Electricity</a>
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
</footer>`;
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

/**
 * Every household tariff in the market, when there is more than one.
 *
 * The index lists a row per utility, and all of those rows link here. Without
 * this card a reader who clicked "Tenaga Nasional, RM0.4443" would land on a
 * page headlining RM0.250 with no mention of Tenaga anywhere on it — the index
 * and the page telling different stories about the same country.
 *
 * Returns nothing for a single-tariff market, the same guard `subnationalTable`
 * uses on the fuel side: a "by provider" table with one provider in it is not a
 * breakdown, it is a repetition of the headline.
 */
const CLASS_LABEL = { household: 'Household', business: 'Business', industrial: 'Industrial' };
const CLASS_ORDER = ['household', 'business', 'industrial'];

/**
 * "Sarawak Energy (Sarawak)" → brand on the first line, territory on the
 * second. A name with no parenthetical stays the brand; the country fills
 * the place line instead.
 */
function splitProviderLabel(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(.*?)\s*\((.+)\)\s*$/);
  if (m) return { brand: m[1].trim(), place: m[2].trim() };
  return { brand: s || 'Household tariff', place: '' };
}

function rowSubline(place, clsLabel) {
  return [place, clsLabel].filter(Boolean).join(' · ');
}

function tariffsCard(m) {
  const tariffs = Array.isArray(m.homeRates) ? m.homeRates : [];
  if (!tariffs.length) return '';

  /* Only the classes somebody actually publishes get a column — the same rule
     the fuel page's `subnationalTable` applies to grades, and for the same
     reason: an all-empty column is a question the table cannot answer, dressed
     up as one it can. */
  const classes = CLASS_ORDER.filter((c) => tariffs.some((t) => t.classes && t.classes[c] != null));

  /* Nothing to break out: one provider and no class detail is the headline
     restated. The 62 single-tariff markets took this path before classes
     existed and still do. */
  if (tariffs.length < 2 && classes.length < 2) return '';

  const cur = tariffs[0].currency;
  const head = m.charging.find((r) => r.kind === 'home') || null;

  const body = tariffs
    .map((t) => {
      const cells = classes
        .map((c) => {
          const v = t.classes ? t.classes[c] : c === 'household' ? t.amount : null;
          return `<td class="app-home-td app-home-td--price">${v == null ? '—' : esc(rate(v, t.currency))}</td>`;
        })
        .join('');
      const isHead = head != null && t.provider === head.label;
      return `<tr><th scope="row" class="app-home-td app-home-td--name">${esc(t.provider)}${
        isHead ? ' <span class="ev-tag">headline</span>' : ''
      }</th>${cells}</tr>`;
    })
    .join('\n');

  return card(
    'By provider and customer',
    `<div class="app-home-table-outer">
    <table class="app-home-table ev-table">
      <thead>
        <tr>
          <th class="app-home-th app-home-th--name" scope="col">Provider</th>
          ${classes.map((c) => `<th class="app-home-th app-home-th--price" scope="col">${esc(CLASS_LABEL[c])}</th>`).join('\n          ')}
        </tr>
      </thead>
      <tbody>
${body}
      </tbody>
    </table>
  </div>
  <p class="ev-meta">Per kWh in ${esc(cur)}, all taxes and levies included.${
    tariffs.length > 1
      ? ` Different utilities supply different parts of ${esc(m.name)}, at prices set separately —
  you pay the rate of whichever supplies your address, not an average of them.`
      : ''
  }</p>
  ${
    classes.length > 1
      ? `<p class="ev-meta">These are different customers, not different products, and they are never
  ranked against each other: a business or industrial rate below the household one reflects how the
  tariff is structured, not a cheaper way to buy the same electricity.</p>`
      : ''
  }`,
  );
}

/** The comparison table: charging rows, a rule, then fuel. Never interleaved. */
function comparisonCard(m) {
  const cur = m.cheapestCharge ? m.cheapestCharge.currency : null;
  const rows = [];

  /* In survey mode the page has already said it is not a league table. Leaving an
     orange "cheapest" marker on a network row would say the opposite, louder, and
     be the first thing anyone's eye lands on. Home keeps its marker: nothing we
     are missing could undercut it. */
  const isBest = (r) => r === m.cheapestCharge && (m.mode !== 'survey' || r.kind === 'home');

  rows.push('<div class="ev-group-label">Charging</div>');
  for (const r of m.charging) {
    rows.push(
      row({
        label: r.kind === 'home' ? 'Household electricity' : r.label,
        value: money(r.per100km, r.currency),
        valueSub: `${rate(r.perKwh, r.currency)}/kWh`,
        /* The billed figure is the headline, but a reader whose car reports
           18 kWh/100 km will do the multiplication and get a smaller number.
           Show the difference rather than let it read as an error — tersely,
           since it repeats on every row and the explanation belongs once, below. */
        sub:
          r.per100kmBattery != null && r.per100kmBattery !== r.per100km
            ? `${money(r.per100kmBattery, r.currency)} of it reaches the battery`
            : null,
        best: isBest(r),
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

  /* Same figure, different claim. In survey mode it is the cheapest rate we have
     read, not the cheapest that exists, and the label has to carry that — an
     unverified operator could sit below it. */
  const publicLabel = m.mode === 'survey' ? 'The cheapest public rate we have verified' : 'Public fast charging';
  const verdicts = [line('Household electricity', m.verdicts.home), line(publicLabel, m.verdicts.public)].filter(Boolean);
  if (m.verdicts.public == null && m.cheapestFuel) {
    verdicts.push(
      'We have no verified public charging rate in this market yet, so there is no public-vs-fuel comparison to draw.',
    );
  }

  const lossy = m.charging.some((r) => r.per100kmBattery != null && r.per100kmBattery !== r.per100km);

  return card(
    'Cost per 100 km',
    `<div class="app-home-near-you-list" role="list">${rows.join('\n')}</div>
  ${verdicts.length ? `<div class="ev-verdicts">${verdicts.map((v) => `<p class="ev-meta">${v}</p>`).join('')}</div>` : ''}
  ${
    lossy
      ? `<p class="ev-meta">Charging figures are what the meter bills. Some of every kWh is lost turning
  mains electricity into charge in the battery, so these sit above what a car's own consumption implies.
  Fuel is not adjusted — a pump meters what enters the tank.</p>`
      : ''
  }`,
  );
}

/**
 * What one charge costs.
 *
 * "Per 100 km" is the honest unit for comparing a kWh with a litre and a poor
 * one for recognising your own life in the number. Nobody buys 100 km — they
 * plug in overnight, or stop for twenty minutes on a motorway.
 *
 * Home fills to 100%; rapid rows stop at 80%, because the taper past that point
 * makes the last fifth cost more time than it is worth. Quoting a rapid charger
 * to 100% would inflate its session cost against home in a way no driver would
 * recognise.
 */
function sessionsCard(m) {
  const ev = m.ev;
  if (!ev || !ev.sessions.length) return '';

  const rows = ev.sessions.map((s) =>
    row({
      label: s.label,
      value: money(s.cost, s.currency),
      // Three decimals on a kWh reading implies a precision the tariff does not have.
      valueSub: `${s.kwhMetered.toFixed(1)} kWh metered`,
      tag: `${s.fromPct}→${s.toPct}%`,
      best: s.kind === 'home',
    }),
  );

  return card(
    'What one charge costs',
    `<div class="app-home-near-you-list" role="list">${rows.join('\n')}</div>
  <p class="ev-meta">On a <strong>${ev.batteryKwh} kWh</strong> battery. Home charging fills the pack;
  rapid charging is shown to 80%, where the charging curve slows sharply. The kWh figure is what the
  meter counts, which is more than the battery receives.</p>`,
  );
}

/**
 * The number the decision actually turns on. Cost per 100 km is abstract; the
 * gap between two annual figures is what somebody weighs against a car's price.
 */
function annualCard(m) {
  const a = m.ev && m.ev.annual;
  if (!a || !a.rows.length) return '';

  const cheapest = a.rows.reduce((min, r) => (r.cost != null && (!min || r.cost < min.cost) ? r : min), null);
  const rows = a.rows.map((r) =>
    row({
      label: r.kind === 'fuel' ? gradeLabel(r.label) : r.label,
      value: money(r.cost, r.currency, 0),
      valueSub: r.kind === 'fuel' ? 'fuel' : r.kind === 'home' ? 'at home' : 'public',
      // Same rule as the comparison table: no "cheapest" badge on a network we
      // cannot say is cheapest.
      best: r === cheapest && (m.mode !== 'survey' || r.kind !== 'network'),
    }),
  );

  const verdicts = [];
  if (a.savingHome != null) {
    verdicts.push(
      a.savingHome > 0
        ? `Charging at home instead of buying fuel saves about <strong>${esc(money(a.savingHome, a.currency, 0))} a year</strong>.`
        : `Charging at home costs about <strong>${esc(money(Math.abs(a.savingHome), a.currency, 0))} a year more</strong> than fuel.`,
    );
  }
  if (a.savingPublic != null) {
    verdicts.push(
      a.savingPublic > 0
        ? `Relying on public charging still saves about <strong>${esc(money(a.savingPublic, a.currency, 0))} a year</strong>.`
        : `Relying only on public charging costs about <strong>${esc(money(Math.abs(a.savingPublic), a.currency, 0))} a year more</strong> than fuel.`,
    );
  }

  return card(
    `A year of driving`,
    `<div class="app-home-near-you-list" role="list">${rows.join('\n')}</div>
  ${verdicts.length ? `<div class="ev-verdicts">${verdicts.map((v) => `<p class="ev-meta">${v}</p>`).join('')}</div>` : ''}
  <p class="ev-meta">At <strong>${a.km.toLocaleString('en-GB')} km</strong> a year. Purchase price, insurance,
  servicing and depreciation are not in this — it is fuel against electricity, nothing else.</p>`,
  );
}

/**
 * One consumption figure hides the largest variable a buyer controls. The spread
 * between a small hatchback and a loaded SUV is wider than the spread between
 * most countries' electricity prices, so a single number quietly implies a
 * precision the comparison does not have.
 */
function bandCard(m) {
  const band = m.ev && m.ev.band;
  if (!band || !band.length) return '';

  const rows = band.map((b) =>
    row({
      label: b.label,
      value: money(b.per100km, b.currency),
      valueSub: `${b.kwhPer100km} kWh/100 km`,
      tag: b.isDefault ? 'assumed' : null,
      best: b.isDefault,
    }),
  );

  return card(
    'If your car is not the average car',
    `<div class="app-home-near-you-list" role="list">${rows.join('\n')}</div>
  <p class="ev-meta">Cost per 100 km on ${esc(String(m.ev.bandBasis || 'the cheapest rate'))}. Consumption
  moves the answer more than most price differences between markets do — and cold weather, motorway speeds
  and a roof box all push a car toward the bottom row.</p>`,
  );
}

/* --------------------------------------------------------------------------
   History
-------------------------------------------------------------------------- */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthYear(iso) {
  const m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(iso || '');
}

function yearOf(iso) {
  return String(iso || '').slice(0, 4);
}

/**
 * Server-rendered sparkline, x-scaled by date rather than by index.
 *
 * That distinction is not cosmetic here. These series are irregular by nature —
 * Eurostat lands twice a year, an operator reprices when it feels like it, and
 * the Malaysian home tariff sat unchanged from 2014 to 2025. Spacing readings
 * evenly would draw eleven years of stability as a steady climb, which is a
 * chart telling a story the data does not.
 */
function historyChart(series) {
  const W = 720;
  const H = 180;
  const PAD = { t: 10, r: 12, b: 8, l: 12 };

  const times = [];
  const values = [];
  for (const s of series) {
    for (const p of s.points) {
      const t = Date.parse(`${p.date}T00:00:00Z`);
      if (Number.isFinite(t)) {
        times.push(t);
        values.push(p.value);
      }
    }
  }
  if (values.length < 2) return '';

  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max === min) {
    max = min * 1.05 || 1;
    min = min * 0.95;
  }
  const padY = (max - min) * 0.12;
  min -= padY;
  max += padY;

  const x = (iso) => {
    const t = Date.parse(`${iso}T00:00:00Z`);
    const frac = t1 === t0 ? 0.5 : (t - t0) / (t1 - t0);
    return PAD.l + frac * (W - PAD.l - PAD.r);
  };
  const y = (v) => PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b);

  const lines = series
    .map((s, i) => {
      const pts = s.points.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
      if (!pts) return '';
      return `<polyline class="ev-chart-line ev-chart-line-${i}" points="${pts}" />`;
    })
    .filter(Boolean)
    .join('\n        ');

  /* No end marker, deliberately. `preserveAspectRatio="none"` stretches the box
     horizontally to whatever width it lands in, so a circle draws as an oval —
     the strokes escape it via `vector-effect`, a filled shape cannot. The fuel
     market pages solve it the same way: the caption's two dates say which end
     is which, and the "Latest" row underneath gives the current figure. */
  return { W, H, lines };
}

/**
 * The price history — the one thing these pages have never had.
 *
 * The workbook behind them carries readings back to 2007, and until now the
 * site showed a single current number per market: true, and mute on the only
 * question a tariff invites, which is whether it is high or low *for here*.
 *
 * Shown in the currency the figures were published in, which for most markets
 * is USD and is stated plainly. Re-pricing 2007 at today's exchange rate would
 * manufacture movement that never happened — EUR/USD was 1.33 then.
 */
function historyCard(m) {
  const h = m.history;
  if (!h || !h.series || !h.series.length) return '';
  const total = h.series.reduce((n, s) => n + s.points.length, 0);
  if (total < 3) return '';

  const chart = historyChart(h.series);
  if (!chart) return '';

  const cur = h.currency;
  const primary = h.series[0];
  const st = primary.stats;
  const multi = h.series.length > 1;

  const legend = multi
    ? `<span class="ev-chart-legend">${h.series
        .map(
          (s, i) =>
            `<span class="ev-legend-item"><i class="ev-swatch ev-swatch-${i}"></i>${esc(s.label)}</span>`,
        )
        .join('')}</span>`
    : '';

  const first = primary.points[0];
  const last = primary.points[primary.points.length - 1];

  /* The axis is shared, so the caption has to describe the whole chart, not the
     first line on it — a market whose operator rows run a year past the home
     tariff was labelling its right-hand edge with the wrong date. */
  const allDates = h.series.flatMap((s) => s.points.map((p) => p.date)).sort();
  const spanFrom = allDates[0];
  const spanTo = allDates[allDates.length - 1];

  const rows = [];
  rows.push(
    row({
      label: 'Latest',
      value: `${rate(last.value, cur)}/kWh`,
      valueSub: monthYear(last.date),
      best: true,
    }),
  );
  if (st) {
    rows.push(
      row({
        label: 'Highest we hold',
        value: `${rate(st.max.value, cur)}/kWh`,
        valueSub: monthYear(st.max.date),
      }),
    );
    rows.push(
      row({
        label: 'Lowest we hold',
        value: `${rate(st.min.value, cur)}/kWh`,
        valueSub: monthYear(st.min.date),
      }),
    );
  }

  /* Prose, not just a table: "electricity price history <market>" is the query
     this section answers, and a number in a cell is not a sentence. */
  const changeLine =
    st && st.changePct != null
      ? `<p class="ev-meta"><strong>${esc(primary.label)}</strong> in ${esc(m.name)} has gone from
    ${esc(rate(first.value, cur))} to ${esc(rate(last.value, cur))} per kWh since ${esc(monthYear(first.date))} —
    ${
      st.changePct > 0
        ? `up <strong>${Math.abs(st.changePct)}%</strong>`
        : st.changePct < 0
          ? `down <strong>${Math.abs(st.changePct)}%</strong>`
          : '<strong>unchanged</strong>'
    } across ${st.n} readings.</p>`
      : '';

  return card(
    /* `card()` escapes its own title. */
    `Price history since ${yearOf(spanFrom)}`,
    `<figure class="ev-chart-figure">
    <svg class="ev-chart" viewBox="0 0 ${chart.W} ${chart.H}" role="img" preserveAspectRatio="none"
         aria-label="Electricity price history for ${esc(m.name)}, ${esc(monthYear(spanFrom))} to ${esc(
           monthYear(spanTo),
         )}, in ${esc(cur)} per kWh. The same figures are listed below.">
      <g>
        ${chart.lines}
      </g>
    </svg>
    <figcaption class="ev-chart-caption">
      <span>${esc(monthYear(spanFrom))}</span>
      ${legend}
      <span>${esc(monthYear(spanTo))}</span>
    </figcaption>
  </figure>
  <div class="app-home-near-you-list" role="list">${rows.join('\n')}</div>
  ${changeLine}
  <p class="ev-meta">In <strong>${esc(cur)} per kWh</strong> — the currency each figure was published in, not
  today's exchange rate applied backwards. Household tariffs are published, not traded: these move on a
  publisher's cadence of months, not by the day.${
    h.omittedPoints
      ? ` ${h.omittedPoints} further reading${h.omittedPoints === 1 ? ' is' : 's are'} published in a different
  currency and ${h.omittedPoints === 1 ? 'is' : 'are'} left off rather than converted at a rate that would
  invent movement.`
      : ''
  }</p>`,
    'ev-span',
  );
}

function coverageNote(m) {
  if (m.mode === 'ranked') return '';

  /* Three different situations, and conflating them would be dishonest in
     different directions. Ranking none is simply a narrower page. Ranking some
     while missing the biggest would be a wrong answer — so this page does not
     rank at all, and says so before showing a single number. */
  if (m.mode === 'survey') {
    const names = m.missingMajor.map((n) => `<li>${esc(n)}</li>`).join('');
    return `<div class="ev-note ev-span">
  <div class="ev-note-title">Verified tariffs, not a complete ranking</div>
  Every public rate below was read from the operator's own published tariff. But we have not yet
  verified ${m.missingMajor.length === 1 ? 'one major network' : `${m.missingMajor.length} major networks`} here:
  <ul class="ev-list">${names}</ul>
  So this is a survey of what we can confirm, not a league table. One of those may well undercut
  everything listed, which is why we do not name a cheapest public network in this market. Home
  charging is a different matter — that comparison is complete, and it is the one most charging
  actually happens on.
</div>`;
  }

  return `<div class="ev-note ev-span">
  <div class="ev-note-title">Household electricity only, for now</div>
  This page compares charging at home against fuel. We do not yet carry verified public
  charging rates for this market — operators here publish tariffs in their apps rather than on
  the web, so each one has to be entered by hand.
</div>`;
}

function assumptionsCard(m, homeRate) {
  const a = m.assumptions;
  const eff = a.efficiency || {};
  const pct = (v) => `${Math.round(v * 100)}%`;
  const bits = [
    `<li>Electric consumption assumed at <strong>${a.kwhPer100km} kWh per 100 km</strong> drawn from the battery — what a trip computer shows.</li>`,
    `<li>Charging losses are applied on top: <strong>${pct(eff.ac || 0.88)}</strong> efficient at home and on AC posts,
     <strong>${pct(eff.dc || 0.94)}</strong> on DC rapids. You are billed for what leaves the meter, not what reaches the
     battery, so every charging figure here sits above the car's own consumption. A litre gets no such adjustment —
     a pump meters what enters the tank — so this removes a bias in the EV's favour rather than adding one.</li>`,
    `<li>Fuel consumption assumed at <strong>${a.lPer100km} L per 100 km</strong>.</li>`,
    `<li>Session costs use a <strong>${a.batteryKwh} kWh</strong> battery; annual costs use <strong>${(a.annualKm || 0).toLocaleString('en-GB')} km</strong> a year.</li>`,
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
  const title = `Electricity price in ${m.name} — per kWh for households`;
  const description =
    `What a kilowatt-hour of household electricity costs in ${m.name}, all taxes included, with its price ` +
    `history — plus what that means for charging an electric car against petrol and diesel.`;
  const canonical = `${ORIGIN}/electricity/${m.slug}`;

  /* The household rate is the page's headline now, not the cheapest way to
     charge. They are usually the same row, but not always — a market with an
     unusually cheap public network would otherwise headline a commercial
     tariff as though it were the country's electricity price. */
  const household = m.charging.find((r) => r.kind === 'home') || null;
  const cheapest = m.cheapestCharge;
  const hero = `<div class="ev-hero">
  <div class="ev-hero-kicker">Electricity · ${esc(m.name)}</div>
  <h1 class="ev-hero-title">What electricity costs in ${esc(m.name)}</h1>
  ${
    household
      ? `<div class="ev-hero-figure">${esc(rate(household.perKwh, household.currency))} <span style="font-size:14px;font-weight:400;color:var(--muted)">per kWh</span></div>
  <div class="ev-hero-sub">Household electricity, all taxes and levies included</div>
  ${
    household.per100km != null
      ? `<div class="ev-hero-sub">${esc(money(household.per100km, household.currency))} per 100 km in an electric car${
          m.ev && m.ev.annual && m.ev.annual.savingHome != null
            ? m.ev.annual.savingHome > 0
              ? `, about ${esc(money(m.ev.annual.savingHome, m.ev.annual.currency, 0))} a year less than running on fuel`
              : `, about ${esc(money(Math.abs(m.ev.annual.savingHome), m.ev.annual.currency, 0))} a year <em>more</em> than running on fuel`
            : ''
        }</div>`
      : ''
  }`
      : cheapest
        ? `<div class="ev-hero-figure">${esc(rate(cheapest.perKwh, cheapest.currency))} <span style="font-size:14px;font-weight:400;color:var(--muted)">per kWh</span></div>
  <div class="ev-hero-sub">${esc(cheapest.label)} — no household rate for this market yet</div>`
        : '<div class="ev-hero-sub">No verified electricity rate for this market yet.</div>'
  }
</div>
<p class="ev-lede">This is the price a household pays per kilowatt-hour, taxes included. Public fast charging is a
different product priced commercially — commonly two to four times the household rate — so it is listed
separately below and never averaged in.</p>`;

  return `${head({ title, description, canonical, noindex: !m.indexable })}
${header(`Electricity in ${m.name}`)}
<main class="ev-wrap">
${hero}
<div class="ev-grid">
${coverageNote(m)}
${comparisonCard(m)}
${tariffsCard(m)}
${annualCard(m)}
${/* After the two headline cards, not between them: this one spans the grid,
      and a full-width item placed after a single column-one card starts a new
      row and leaves column two empty — a hole beside "Cost per 100 km". */ ''}
${historyCard(m)}
${sessionsCard(m)}
${bandCard(m)}
<div style="display:grid;gap:12px">
${assumptionsCard(m, homeRate)}
${sourcesCard(m, homeRate)}
</div>
${caveatsCard(notes)}
</div>
</main>
${footer()}
</div><!-- /.app-home-scroll -->
</div><!-- /.app-home -->
${navOverlay('electricity')}
</body>
</html>
`;
}

const MAGNIFIER =
  '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>';

const GLOBE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M2 12h20"></path><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>';

/* Both sheets are the dashboard's, markup-for-markup — app.css already carries
   the whole vocabulary (backdrop, panel, grab handle, header, option rows, the
   ✓ on aria-selected), so this borrows it rather than restyling a lookalike.

   They sit as siblings of #app-home, exactly where the dashboard puts its own.
   That is load-bearing, not incidental: below 900px app.css transforms
   .app-home--page to push the page back behind a sheet, and a transform makes
   an element a containing block — a fixed-position sheet nested inside would
   re-anchor to the scaled box and shrink along with the page.

   Both lists are left empty here and filled by script from the table rows on
   first open. A sheet cannot open without JS anyway, so server-rendering them
   would buy nothing and cost ~35 KB of markup duplicating the table — and a
   second copy of the same 63 markets is a second thing to drift. */
function marketSheet() {
  return `<div class="app-home-country-sheet app-home-bottom-sheet" id="ev-market-sheet" hidden>
  <button type="button" class="app-home-country-sheet-backdrop app-home-bottom-sheet-backdrop" aria-label="Close" data-ev-dismiss></button>
  <div class="app-home-country-sheet-panel app-home-bottom-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="ev-market-sheet-title">
    <div class="app-home-country-sheet-handle app-home-bottom-sheet-handle" role="presentation"><span class="app-home-country-sheet-handle-bar app-home-bottom-sheet-handle-bar"></span></div>
    <div class="app-home-country-sheet-header app-home-bottom-sheet-header">
      <h2 class="app-home-country-sheet-title app-home-bottom-sheet-title" id="ev-market-sheet-title">Market</h2>
      <button type="button" class="app-home-bottom-sheet-close" aria-label="Close" data-ev-dismiss>&times;</button>
    </div>
    <div class="app-home-country-sheet-search app-home-region-search-sheet-field search-field" role="search">
      <div class="app-home-search search">${MAGNIFIER}<input class="app-home-search-input" id="ev-market-search" type="search" placeholder="Search markets…" autocomplete="off" spellcheck="false" aria-label="Search markets" /></div>
    </div>
    <div class="app-home-country-sheet-list app-home-bottom-sheet-list" id="ev-market-list" role="listbox" aria-multiselectable="true" aria-label="Markets"></div>
  </div>
</div>`;
}

/* The dashboard's near-table section, borrowed whole — app.css already gives it
   the hairline divider above, the display-font title, and non-sticky headers.

   Starts hidden and stays hidden unless geo resolves to a market we actually
   price, so a visitor we can't place never sees an empty box. The body is
   filled by script from the rows already in the table. */
function nearSection() {
  return `<section id="ev-near-section" class="app-home-near-table-section" hidden aria-hidden="true" aria-label="Electricity rates near you">
  <h2 class="app-home-near-table-title" id="ev-near-title"></h2>
  <div class="app-home-near-table-outer app-home-table-outer">
    <table class="app-home-table app-home-near-table ev-table" aria-label="Electricity rates near you">
      <thead>
        <tr>
          <th class="app-home-th app-home-th--rank" scope="col">#</th>
          <th class="app-home-th app-home-th--name" scope="col">Market</th>
          <th class="app-home-th app-home-th--price" scope="col">/kWh</th>
          <th class="app-home-th app-home-th--chg" scope="col">1M %</th>
        </tr>
      </thead>
      <tbody id="ev-near-body"></tbody>
    </table>
  </div>
</section>`;
}

/**
 * The market detail sheet — the pull-up card a row opens.
 *
 * Markup is copied from the dashboard fuel market detail sheet in `app.html`
 * (`#app-home-detail-sheet`): same chrome, chart card, timeframe tabs, and
 * source card. Pin is omitted (no electricity pin list); share stays. My Car /
 * bulk diesel / forecast are fuel-only and are not invented here.
 *
 * The shell is static; `indexScript` fills title, price, delta, chart and
 * source from the per-row payload when a table row is tapped.
 */
function marketDetailSheet() {
  return `<div class="app-home-detail-sheet app-home-bottom-sheet" id="ev-market-detail" hidden aria-hidden="true">
  <button type="button" class="app-home-detail-sheet-backdrop app-home-bottom-sheet-backdrop" id="ev-detail-backdrop" tabindex="-1" aria-label="Close details" data-ev-dismiss></button>
  <div class="app-home-detail-sheet-panel app-home-bottom-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="ev-detail-sheet-title">
    <div class="app-home-detail-sheet-handle app-home-bottom-sheet-handle" id="ev-detail-sheet-handle" role="button" tabindex="0" aria-label="Drag down to close">
      <span class="app-home-bottom-sheet-handle-bar" aria-hidden="true"></span>
    </div>
    <div class="app-home-detail-actions">
      <button type="button" class="app-home-detail-action" id="ev-detail-share" aria-label="Share this market">
        <svg class="app-home-detail-action-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 15V3"></path>
          <path d="M8 7l4-4 4 4"></path>
          <path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"></path>
        </svg>
      </button>
    </div>
    <button type="button" class="app-home-detail-sheet-close app-home-bottom-sheet-close" id="ev-detail-sheet-close" aria-label="Close" data-ev-dismiss>×</button>
    <h2 id="ev-detail-sheet-title" class="app-home-detail-sheet-sr-title" hidden>Market details</h2>
    <div class="app-home-detail-body sheet" id="ev-detail-body" aria-label="Market details">
      <div class="sheet-scroll app-home-detail-scroll" id="ev-detail-scroll">
        <div class="sheet-cards-stack">
          <div class="card" id="ev-detail-chart-card">
            <div class="app-home-detail-chart-head">
              <div class="app-home-detail-chart-title-row">
                <span class="app-home-flag app-home-flag--placeholder" id="ev-detail-chart-flag" aria-hidden="true"></span>
                <div class="app-home-detail-chart-title-stack">
                  <div class="app-home-detail-chart-title" id="ev-detail-chart-title">—</div>
                  <div class="app-home-detail-chart-sub" id="ev-detail-chart-sub">—</div>
                </div>
              </div>
              <div class="app-home-detail-chart-metric">
                <div class="app-home-detail-chart-price" id="ev-detail-chart-price">—</div>
                <div class="app-home-detail-chart-delta" id="ev-detail-chart-delta">—</div>
              </div>
            </div>
            <div class="chart-wrap">
              <canvas id="ev-detail-chart" aria-label="Price history chart"></canvas>
              <div class="app-home-detail-chart-xfollow" id="ev-detail-chart-xfollow" aria-hidden="true"></div>
            </div>
            <div class="app-home-detail-chart-footer">
              <div class="app-home-detail-chart-tabs" role="tablist" aria-label="Chart timeframe" id="ev-detail-chart-tabs">
                <span class="app-home-detail-chart-tabs-pill" aria-hidden="true"></span>
                <button type="button" class="app-home-detail-chart-tab" data-range="1w" role="tab" aria-selected="false">1W</button>
                <button type="button" class="app-home-detail-chart-tab is-active" data-range="1m" role="tab" aria-selected="true">1M</button>
                <button type="button" class="app-home-detail-chart-tab" data-range="1y" role="tab" aria-selected="false">1Y</button>
                <button type="button" class="app-home-detail-chart-tab" data-range="5y" role="tab" aria-selected="false" hidden>5Y</button>
              </div>
            </div>
          </div>
          <div class="card" id="ev-detail-hi-card">
            <div class="pad">
              <div class="sub" id="ev-detail-hi-sub">—</div>
              <p class="app-home-detail-source" id="ev-detail-source" hidden></p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>`;
}

function sortSheet(options) {
  return `<div class="app-home-period-sheet app-home-bottom-sheet" id="ev-sort-sheet" hidden>
  <button type="button" class="app-home-bottom-sheet-backdrop" aria-label="Close" data-ev-dismiss></button>
  <div class="app-home-period-sheet-panel app-home-bottom-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="ev-sort-sheet-title">
    <div class="app-home-bottom-sheet-handle" role="presentation"><span class="app-home-bottom-sheet-handle-bar"></span></div>
    <div class="app-home-bottom-sheet-header">
      <h2 class="app-home-bottom-sheet-title" id="ev-sort-sheet-title">Sort</h2>
      <button type="button" class="app-home-bottom-sheet-close" aria-label="Close" data-ev-dismiss>&times;</button>
    </div>
    <div class="app-home-period-sheet-list app-home-bottom-sheet-list" id="ev-sort-list" role="listbox" aria-label="Sort">${options}</div>
  </div>
</div>`;
}

function searchSheet() {
  return `<div class="app-home-region-search-sheet app-home-bottom-sheet" id="ev-search-sheet" hidden>
  <button type="button" class="app-home-bottom-sheet-backdrop" aria-label="Close" data-ev-dismiss></button>
  <div class="app-home-region-search-sheet-panel app-home-bottom-sheet-panel" role="dialog" aria-modal="true" aria-label="Search markets">
    <div class="app-home-bottom-sheet-handle" role="presentation"><span class="app-home-bottom-sheet-handle-bar"></span></div>
    <div class="app-home-region-search-sheet-field search-field" role="search">
      <div class="app-home-search search">${MAGNIFIER}<input class="app-home-search-input" id="ev-search" type="search" placeholder="Search markets…" autocomplete="off" spellcheck="false" aria-label="Search markets" /></div>
    </div>
    <div class="app-home-region-search-sheet-scroll">
      <div class="app-home-search-suggestions">
        <section class="app-home-search-suggest-section">
          <div class="app-home-search-suggest-head"><span class="app-home-search-suggest-title" id="ev-search-head">All markets</span></div>
          <div class="app-home-search-suggest-list" role="list" id="ev-search-list"></div>
          <p class="ev-empty" id="ev-search-empty" hidden>No markets match that search.</p>
        </section>
      </div>
    </div>
  </div>
</div>`;
}

export function renderIndex(markets, opts = {}) {
  const today = opts.today || new Date().toISOString().slice(0, 10);
  const usdRates = opts.usdRates && typeof opts.usdRates === 'object' ? opts.usdRates : { USD: 1 };
  const title = 'Electricity prices by country — cost to charge an EV | petrolprice.xyz';
  /* Count came from the markets actually published, not a number typed once and
     left behind — it said 39 while the table listed 63. */
  const description =
    `Household electricity price per kWh in ${markets.length} markets, and what that costs to drive 100 km in an electric car.`;

  /* Rows are rendered server-side so the table is complete without JS and
     crawlable; the script below only filters, sorts, and paints the display
     currency. Ranking stays in USD (`data-kwh`) so the order stays comparable
     the way the fuel table does — a column mixing €0.10 with CZK 7.85 is not
     a ranking. Markets without an FX rate keep their local figure and sort last.
     Display follows Settings (`ppx:currency`), same path as homeFormatSpot. */
  const usdRate = (v, fx) => (v == null || !fx ? null : +(v * fx).toFixed(3));

  /* One row per household tariff, not per market. A country billed by several
     regional utilities earns a row each — Malaysia's three sit at genuinely
     different prices, and collapsing them to whichever ranked first would put a
     Peninsular figure against a Sarawak reader's bill.

     Markets with a single tariff, which is every market but Malaysia, take the
     original path unchanged: the row still reads from `cheapestCharge`, so the
     133 rows that were correct yesterday are byte-identical today. */
  /* One row per tariff AND per customer class, not per market.
     
     Household, business and industrial are separate products with separate
     prices, exactly as RON 95, RON 97 and diesel are on the fuel side — so they
     get a row each and a tab each, rather than three columns a reader has to
     scan across. A market billed by three utilities across three classes is
     nine rows, and the tab bar is what makes that legible. */
  const rowsFor = (m) => {
    const fx = m.fx || null;
    const base = {
      iso2: (m.iso2 || '').toLowerCase(),
      name: m.name,
      slug: m.slug,
      /* Geographic region — used by the market-filter sheet, not shown on the row. */
      region: m.region ? m.region.name : '',
      regionSlug: m.region ? m.region.slug : '',
      fx,
    };
    const seriesFor = (provider) => {
      const all = Array.isArray(m.series) && m.series.length
        ? m.series
        : m.history && Array.isArray(m.history.series)
          ? m.history.series
          : [];
      return all.find((s) => s.label === provider && s.kind === 'home') || all.find((s) => s.label === provider) || null;
    };
    const tariffs = Array.isArray(m.homeRates) ? m.homeRates : [];
    const out = [];
    for (const h of tariffs) {
      const provider = h.provider || 'Household tariff';
      /* A tariff with no class breakdown is a household rate that predates the
         class columns — it still earns its row, under the class it actually is. */
      const byClass = h.classes || { household: h.amount ?? null };
      const ser = seriesFor(provider);
      for (const cls of CLASS_ORDER) {
        const amount = byClass[cls];
        if (amount == null) continue;
        const allPts = (ser && Array.isArray(ser.points) ? ser.points : []).filter(
          (p) => p && Number.isFinite(p.value),
        );
        const classPts = allPts.filter((p) => !p.tier || p.tier === cls);
        const points = classPts.length >= 2 ? classPts : cls === 'household' && allPts.length >= 2 ? allPts : classPts;
        out.push({
          ...base,
          provider,
          ...splitProviderLabel(provider),
          cls,
          clsLabel: CLASS_LABEL[cls],
          rowId: `${m.slug}-${cls}-${slugish(provider)}`,
          perKwh: amount,
          currency: h.currency || null,
          perKwhUsd: usdRate(amount, fx),
          pct1m: pct1mFromPoints(ser && ser.points, cls),
          effectiveFrom: h.period || null,
          basis: h.basis || null,
          authority: h.authority || null,
          url: h.url || null,
          verified: h.verified || null,
          points: points.map((p) => ({ date: p.date, value: p.value })),
        });
      }
    }
    if (out.length) return out;

    /* No tariff data at all: keep the market visible with whatever rate the
       charging model settled on, rather than dropping it from the table. */
    const c = m.cheapestCharge;
    const provider = m.provider || 'Household tariff';
    const fallbackSeries = seriesFor(provider);
    const fbPts = (fallbackSeries && Array.isArray(fallbackSeries.points) ? fallbackSeries.points : [])
      .filter((p) => p && Number.isFinite(p.value))
      .map((p) => ({ date: p.date, value: p.value }));
    return [
      {
        ...base,
        provider,
        ...splitProviderLabel(provider),
        cls: 'household',
        clsLabel: CLASS_LABEL.household,
        rowId: `${m.slug}-household`,
        perKwh: c ? c.perKwh : null,
        currency: c ? c.currency : null,
        perKwhUsd: c ? usdRate(c.perKwh, fx) : null,
        pct1m: pct1mFromPoints(fallbackSeries && fallbackSeries.points, 'household'),
        effectiveFrom: (c && (c.period || c.verified)) || null,
        points: fbPts,
      },
    ];
  };

  const rows = markets
    .flatMap(rowsFor)
    .sort((a, b) => (a.perKwhUsd ?? Infinity) - (b.perKwhUsd ?? Infinity));

  const SORTS = [
    ['kwh', '/kWh'],
    ['chg', '1M %'],
    ['name', 'Market A–Z'],
  ];
  /* app-home-country-option rather than app-home-period-option: the period rows
     app.css ships have no selected state at all, and this list needs to show
     which sort is on. The country row is the generic sheet option — label plus
     a ✓ on aria-selected — and without a flag span it is just the label. */
  const sortOptions = SORTS.map(
    ([k, label], i) =>
      `<button type="button" class="app-home-country-option ev-sort-option" role="option" aria-selected="${
        i === 0 ? 'true' : 'false'
      }" data-sortopt="${k}"><span class="app-home-country-option-label">${esc(label)}</span></button>`,
  ).join('');

  /* The dashboard gives each trigger's chevron its own class so it renders
     muted against the trigger's own colour. Without them the region chevron
     inherited the trigger's full-strength text colour and read a full shade
     darker than the one beside it. */
  const chevron = (cls) =>
    `<svg class="${cls}" width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

  const actions = `<div class="app-home-fuel-tabs-actions">
    <button type="button" id="ev-search-btn" class="app-home-fuel-tabs-search-btn" aria-label="Search markets" aria-haspopup="dialog" aria-controls="ev-search-sheet" aria-expanded="false">
      ${MAGNIFIER}
    </button>
    <div class="app-home-country-dropdown ev-dd" id="ev-market-dd">
      <button type="button" id="ev-market-trigger" class="app-home-country-trigger app-home-country-tabs-trigger" aria-haspopup="dialog" aria-controls="ev-market-sheet" aria-expanded="false" aria-label="Filter by market, all markets">
        <span class="app-home-country-trigger-icon" id="ev-market-icon" aria-hidden="true">${GLOBE_SVG}</span>
        <span class="app-home-country-trigger-label" id="ev-market-label">All markets</span>
        ${chevron('app-home-country-tabs-trigger-chevron')}
      </button>
    </div>
    <div class="app-home-period-dropdown ev-dd" id="ev-sort-dd">
      <button type="button" id="ev-sort-trigger" class="app-home-period-trigger app-home-period-tabs-trigger" aria-haspopup="dialog" aria-controls="ev-sort-sheet" aria-expanded="false" aria-label="Choose sort, /kwh">
        <span class="app-home-period-trigger-label" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M3 12h12M3 18h6" /></svg>
        </span>
        ${chevron('app-home-period-tabs-trigger-chevron')}
      </button>
    </div>
  </div>`;

  /* Only classes somebody publishes get a tab — the fuel tabs do the same with
     grades, and an empty tab is a promise the table cannot keep. "All" leads
     because it is the state the page loads in. */
  const presentClasses = CLASS_ORDER.filter((c) => rows.some((r) => r.cls === c));
  /* Household is the default, not All. Most readers want what a home pays, and
     an All view mixes three customers into one ranking where the cheapest row
     may be an industrial tariff nobody reading can buy. All stays available. */
  const defaultClass = presentClasses.includes('household') ? 'household' : 'all';
  const classTabs = [['all', 'All'], ...presentClasses.map((c) => [c, CLASS_LABEL[c]])]
    .map(
      ([key, label]) =>
        `<button type="button" role="tab" class="app-home-fuel-tab${
          key === defaultClass ? ' app-home-fuel-tab--active' : ''
        }" data-ev-class="${esc(key)}" aria-selected="${key === defaultClass ? 'true' : 'false'}">${esc(label)}</button>`,
    )
    .join('\n      ');

  const body = rows
    .map((r, i) => {
      const flag = r.iso2
        ? `<span class="app-home-flag fi fi-${esc(r.iso2)}" aria-hidden="true"></span>`
        : '<span class="app-home-flag app-home-flag--placeholder" aria-hidden="true"></span>';
      const priceHtml =
        `<span class="ppx-price-val" data-local="${esc(String(r.perKwh ?? ''))}" data-ccy="${esc(
          r.currency || '',
        )}" data-fx="${esc(r.fx == null ? '' : String(r.fx))}">${esc(
          formatKwh(r.perKwhUsd ?? r.perKwh, r.perKwhUsd != null ? 'USD' : r.currency),
        )}</span>` + sinceHtml(r.effectiveFrom);

      return `<tr class="app-home-row ev-trow" data-slug="${esc(r.slug)}" data-region="${esc(
        r.regionSlug,
      )}" data-region-name="${esc(r.region)}" data-provider="${esc(
        r.provider,
      )}" data-place="${esc(r.place || r.name)}" data-country="${esc(
        r.name,
      )}" data-class="${esc(r.cls)}" data-name="${esc((r.brand || r.name).toLowerCase())}" data-kwh="${
        r.perKwhUsd ?? ''
      }" data-chg="${r.pct1m == null || !Number.isFinite(r.pct1m) ? '' : r.pct1m}" data-local="${esc(
        String(r.perKwh ?? ''),
      )}" data-ccy="${esc(r.currency || '')}" data-fx="${esc(r.fx == null ? '' : String(r.fx))}">
  <td class="app-home-td app-home-td--rank">${i + 1}</td>
  <td class="app-home-td app-home-td--name">
    <button type="button" class="ev-trow-link" data-ev-open="${esc(r.rowId)}" aria-haspopup="dialog" aria-controls="ev-market-detail">
      <div class="app-home-region-cell">${flag}<div class="app-home-search-suggest-text app-home-near-table-text"><div class="app-home-region-label"><span class="app-home-region-country">${esc(
        r.brand || r.provider,
      )}</span><span class="app-home-region-place-row"><span class="app-home-region-place">${esc(
        rowSubline(r.place || r.name, r.clsLabel),
      )}</span></span></div></div></div>
    </button>
  </td>
  <td class="app-home-td app-home-td--price">${priceHtml}</td>
  <td class="app-home-td app-home-td--chg">${pctCellHtml(r.pct1m)}</td>
</tr>`;
    })
    .join('\n');

  /* aria-sort plus the --active class is how the dashboard marks the column it
     is sorted by: app.css hangs the ↑ / ↓ off the first and the full-strength
     text off the second. Rendering it server-side means the arrow is on the
     default (cheapest /kWh) column before any script runs — which is
     also the only thing telling a reader these headers are sortable at all. */
  const th = (label, col, cls = '', sorted = false) =>
    `<th class="app-home-th ${cls} app-home-th--sortable" data-sort-col="${col}" scope="col"${
      sorted ? ' aria-sort="ascending"' : ''
    }>
      <button type="button" class="app-home-col-head-btn${
        sorted ? ' app-home-col-head-btn--active' : ''
      }" data-sort="${col}">${esc(label)}</button>
    </th>`;

  return `${head({ title, description, canonical: `${ORIGIN}/electricity`, noindex: !markets.some((m) => m.indexable) })}
${header('Electricity')}
<main class="ev-wrap">
<div class="ev-hero">
  <h1 class="ev-hero-kicker">Electricity</h1>
</div>

${nearSection()}

<div class="ev-controls">
  <nav class="app-home-fuel-tabs ev-tabs" aria-label="Customer type" role="tablist">
    <div class="app-home-fuel-tabs-scroll" role="presentation">
      ${classTabs}
      <span class="app-home-fuel-tabs-indicator" aria-hidden="true"></span>
    </div>
    ${actions}
  </nav>
</div>

<div class="app-home-table-outer ev-table-outer">
  <table class="app-home-table ev-table" aria-label="Electricity prices by market">
    <thead>
      <tr>
        <th class="app-home-th app-home-th--rank">#</th>
        ${th('Market', 'name', 'app-home-th--name')}
        ${th('/kWh', 'kwh', 'app-home-th--price', true)}
        ${th('1M %', 'chg', 'app-home-th--chg')}

      </tr>
    </thead>
    <tbody id="ev-tbody">
${body}
    </tbody>
  </table>
</div>
<p class="ev-empty" id="ev-empty" hidden>No markets match that search.</p>
<p class="ev-meta">Prices follow the currency in Settings, with each market ranked in USD so the
order stays comparable. These are <strong>household</strong> tariffs, not public fast-charging,
which typically costs two to four times as much. Each market's page sets its rate against the petrol and diesel
we track there.</p>
</main>
${footer()}
</div><!-- /.app-home-scroll -->
</div><!-- /.app-home -->
${navOverlay('electricity')}
${marketSheet()}
${searchSheet()}
${sortSheet(sortOptions)}
${marketDetailSheet()}
${/* Last in the document on purpose: it resolves the sheets by id at start-up,
      and the sheets have to be siblings of .app-home (see marketSheet), so they
      are parsed after everything else. Run it any earlier — where it used to
      sit, inside .app-home-scroll — and every getElementById for a sheet part
      comes back null, silently, leaving both sheets to open empty. */ ''}${indexScript(usdRates, rows)}
</body>
</html>
`;
}

/* Progressive enhancement only: every row is already in the HTML, so with JS off
   the table is complete and simply unfiltered. */
function indexScript(usdRates, detailRows) {
  const detailPayload = {};
  for (const r of detailRows || []) {
    detailPayload[r.rowId] = {
      brand: r.brand || r.provider,
      place: r.place || r.name,
      clsLabel: r.clsLabel || '',
      iso2: r.iso2 || '',
      name: r.name || '',
      slug: r.slug || '',
      perKwh: r.perKwh,
      currency: r.currency || '',
      fx: r.fx,
      pct1m: r.pct1m,
      freshDays: r.freshDays,
      authority: r.authority || '',
      url: r.url || '',
      verified: r.verified || '',
      basis: r.basis || '',
      points: Array.isArray(r.points) ? r.points : [],
    };
  }
  return `<script>
(function(){
  var USD_RATES = ${JSON.stringify(usdRates && typeof usdRates === 'object' ? usdRates : { USD: 1 })};
  var PPX_CURRENCIES = ${JSON.stringify(PPX_CURRENCIES)};
  var EV_DETAIL = ${JSON.stringify(detailPayload)};
  var tbody = document.getElementById('ev-tbody');
  if (!tbody) return;
  var rows = Array.prototype.slice.call(tbody.querySelectorAll('.ev-trow'));
  var empty = document.getElementById('ev-empty');
  /* Empty = no filter = every market, which is also the no-JS state. Same shape
     as the dashboard's country filter, which is likewise a set, not one value. */
  var picked = {};
  var pickedCount = 0;
  var sortCol = 'kwh';
  var sortDir = 1;
  /* A column's first click lands on the direction its own name promises —
     cheapest first for /kWh, biggest movers first for 1M %, A→Z for names. */
  var FIRST_DIR = { name: 1, kwh: 1, chg: -1 };

  function formatKwhJs(amount, currency) {
    if (amount == null || !isFinite(amount)) return '—';
    var code = String(currency || '').toUpperCase();
    var d = Math.abs(amount) < 1 ? 3 : 2;
    var n = Number(amount).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
    return n + (code ? ' ' + code : '');
  }
  function currencyPref() {
    try {
      var raw = new URLSearchParams(window.location.search || '').get('currency');
      var code = raw == null ? '' : String(raw).trim();
      if (code && PPX_CURRENCIES.indexOf(code) !== -1) return code;
    } catch (_) {}
    try {
      var v = localStorage.getItem('ppx:currency');
      if (v && PPX_CURRENCIES.indexOf(v) !== -1) return v;
      if (localStorage.getItem('app_highlight_usd') === '1') return 'USD';
    } catch (_) {}
    return 'USD';
  }
  function usdMult(sym) {
    var code = String(sym || '').trim().toUpperCase();
    var x = USD_RATES[code];
    return x != null && isFinite(x) && x > 0 ? Number(x) : null;
  }
  /* storage → USD via the row's fx (same oriented rate fuel uses), then into
     the Settings currency. 'local' and missing FX both show the published unit. */
  function displayOf(local, ccy, fx) {
    var loc = parseFloat(local);
    if (!isFinite(loc)) return '—';
    var pref = currencyPref();
    if (pref === 'local') return formatKwhJs(loc, ccy);
    var mFrom = (fx != null && isFinite(fx) && fx > 0) ? fx : usdMult(ccy);
    if (mFrom == null) return formatKwhJs(loc, ccy);
    if (pref === 'USD') return formatKwhJs(loc * mFrom, 'USD');
    var mTo = usdMult(pref);
    if (mTo == null) return formatKwhJs(loc, ccy);
    return formatKwhJs(loc * mFrom / mTo, pref);
  }
  function displayAmount(local, ccy, fx) {
    var loc = parseFloat(local);
    if (!isFinite(loc)) return null;
    var pref = currencyPref();
    if (pref === 'local') return { amount: loc, ccy: ccy };
    var mFrom = (fx != null && isFinite(fx) && fx > 0) ? fx : usdMult(ccy);
    if (mFrom == null) return { amount: loc, ccy: ccy };
    if (pref === 'USD') return { amount: loc * mFrom, ccy: 'USD' };
    var mTo = usdMult(pref);
    if (mTo == null) return { amount: loc, ccy: ccy };
    return { amount: loc * mFrom / mTo, ccy: pref };
  }
  function paintPrices() {
    var nodes = document.querySelectorAll('.ppx-price-val, .app-home-detail-chart-price[data-local]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var local = el.getAttribute('data-local');
      if (local == null || local === '') continue;
      var fxRaw = parseFloat(el.getAttribute('data-fx'));
      el.textContent = displayOf(local, el.getAttribute('data-ccy'), isFinite(fxRaw) ? fxRaw : null);
    }
  }

  function num(el, key){ var v = el.getAttribute(key); return v === '' || v === null ? NaN : parseFloat(v); }

  /* The class tabs and the market picker both narrow the same table, so they
     share one visibility pass. Two independent filters each toggling hidden
     would fight: whichever ran last would reveal rows the other had hidden. */
  /* Matches the tab the server rendered as active. Read from the DOM rather
     than hardcoded, so the two cannot drift apart. */
  var classFilter = (function(){
    var on = document.querySelector('[data-ev-class].app-home-fuel-tab--active');
    return (on && on.getAttribute('data-ev-class')) || 'all';
  })();
  var CLASS_NEAR = { household: 'Household', business: 'Business', industrial: 'Industrial' };
  function rowSublineJs(place, cls){
    return [place, CLASS_NEAR[cls]].filter(Boolean).join(' · ');
  }

  function apply(){
    var shown = 0;
    rows.forEach(function(r){
      var inMarket = pickedCount === 0 || picked[r.getAttribute('data-slug')] === true;
      var inClass = classFilter === 'all' || r.getAttribute('data-class') === classFilter;
      var show = inMarket && inClass;
      r.hidden = !show;
      if (show) shown++;
    });
    // Rank reflects what you can actually see, so it never skips numbers.
    var n = 0;
    rows.forEach(function(r){
      if (r.hidden) return;
      var cell = r.querySelector('.app-home-td--rank');
      if (cell) cell.textContent = ++n;
    });
    if (empty) empty.hidden = shown !== 0;
  }

  /* Same two hooks the dashboard uses — app.css draws the ↑ / ↓ off aria-sort
     and the full-strength label off --active. Keeping the sort menu's tick in
     step matters because the four menu entries and the four sortable columns
     are the same four sorts reached two different ways. */
  function markSort(col, dir){
    document.querySelectorAll('.ev-table .app-home-th--sortable').forEach(function(th){
      var on = th.getAttribute('data-sort-col') === col;
      var btn = th.querySelector('.app-home-col-head-btn');
      if (on) th.setAttribute('aria-sort', dir > 0 ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
      if (btn) btn.classList.toggle('app-home-col-head-btn--active', on);
    });
    var list = document.getElementById('ev-sort-list');
    var trigger = document.getElementById('ev-sort-trigger');
    if (!list) return;
    var chosen = null;
    list.querySelectorAll('[data-sortopt]').forEach(function(o){
      var on = o.getAttribute('data-sortopt') === col;
      if (on) chosen = o;
      o.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (trigger && chosen) trigger.setAttribute('aria-label', 'Choose sort, ' + chosen.textContent.toLowerCase());
  }

  function sort(col){
    if (sortCol === col) { sortDir = -sortDir; } else { sortCol = col; sortDir = FIRST_DIR[col] || 1; }
    var sorted = rows.slice().sort(function(a,b){
      if (col === 'name') {
        return a.getAttribute('data-name').localeCompare(b.getAttribute('data-name')) * sortDir;
      }
      var key = col === 'chg' ? 'data-chg' : 'data-kwh';
      var av = num(a, key), bv = num(b, key);
      // Missing values sink to the bottom whichever way the column is sorted.
      if (isNaN(av) && isNaN(bv)) return 0;
      if (isNaN(av)) return 1;
      if (isNaN(bv)) return -1;
      return (av - bv) * sortDir;
    });
    sorted.forEach(function(r){ tbody.appendChild(r); });
    rows = sorted;
    markSort(col, sortDir);
    apply();
  }

  // Column headers still sort, so the table works without touching the toolbar.
  document.querySelectorAll('[data-sort]').forEach(function(b){
    b.addEventListener('click', function(){ sort(b.getAttribute('data-sort')); });
  });

  /* ---------------------------------------------------------------- sheets */

  var GLOBE = ${JSON.stringify(GLOBE_SVG)};
  /* One market per row, so the row is the record: everything either sheet needs
     is already on it. Read once, and neither list can drift from the table. */
  var markets = rows.map(function(r){
    var flag = r.querySelector('.app-home-flag');
    var iso = (flag && (flag.className.match(/fi-([a-z]{2})\\b/) || [])[1]) || '';
    var prices = r.querySelectorAll('.app-home-td--price');
    var kwh = prices[0];
    var chg = r.querySelector('.app-home-td--chg');
    var n = parseFloat(r.getAttribute('data-kwh'));
    return {
      slug: r.getAttribute('data-slug'),
      name: r.getAttribute('data-country') || (r.querySelector('.app-home-region-country') || {}).textContent || '',
      brand: (r.querySelector('.app-home-region-country') || {}).textContent || '',
      provider: r.getAttribute('data-provider') || '',
      place: r.getAttribute('data-place') || '',
      cls: r.getAttribute('data-class') || '',
      region: r.getAttribute('data-region-name') || '',
      regionSlug: r.getAttribute('data-region') || '',
      iso: iso,
      rowId: (r.querySelector('[data-ev-open]') || {}).getAttribute
        ? r.querySelector('[data-ev-open]').getAttribute('data-ev-open') : '',
      kwhHtml: kwh ? kwh.innerHTML : '',
      chgHtml: chg ? chg.innerHTML : '',
      kwhUsd: isNaN(n) ? Infinity : n
    };
  }).sort(function(a,b){ return a.name.localeCompare(b.name); });

  /* One entry per country for the market picker.
     
     The table carries a row per provider and per customer class, so feeding
     the markets array straight into the picker listed Malaysia nine times — once per
     row rather than once per country. The picker filters by market, so market
     is the unit it must be built from. */
  var countries = (function(){
    var seen = {};
    var out = [];
    markets.forEach(function(m){
      if (seen[m.slug]) return;
      seen[m.slug] = true;
      out.push(m);
    });
    return out;
  })();

  /* Picking a region one market at a time is ten taps for Europe, so the
     regions are rows of their own — the bulk pick the old region menu used to
     be, folded into the market list rather than living as a second control. */
  var regions = [];
  (function(){
    var seen = {};
    markets.forEach(function(m){
      if (!m.regionSlug || seen[m.regionSlug]) return;
      seen[m.regionSlug] = true;
      regions.push({ slug: m.regionSlug, name: m.region });
    });
    regions.sort(function(a,b){ return a.name.localeCompare(b.name); });
  })();

  function regionMarkets(slug){
    return markets.filter(function(m){ return m.regionSlug === slug; });
  }
  function regionFullyPicked(slug){
    var inRegion = regionMarkets(slug);
    return inRegion.length > 0 && inRegion.every(function(m){ return picked[m.slug] === true; });
  }

  function flagSpan(m, cls){
    return m.iso
      ? '<span class="' + cls + ' fi fi-' + m.iso + '" aria-hidden="true"></span>'
      : '<span class="' + cls + '" aria-hidden="true"></span>';
  }

  var openSheet = null;
  var lastFocus = null;

  /* Same ink-bar placement as petrol homePositionFuelTabIndicator: width +
     translateX of the selected tab. First place / resize snap instant; tab
     switches tween via --tabs-dur / --tabs-ease on .app-home-fuel-tabs-indicator.
     Refuse to place until offsetParent is the scroll strip (invalid geometry
     if styles have not applied yet). */
  var tabScroll = document.querySelector('.ev-tabs .app-home-fuel-tabs-scroll');
  function positionClassTabIndicator(animate) {
    if (!tabScroll) return;
    var indicator = tabScroll.querySelector('.app-home-fuel-tabs-indicator');
    if (!indicator) return;
    var active = tabScroll.querySelector('.app-home-fuel-tab[aria-selected="true"]');
    if (!active) {
      indicator.hidden = true;
      delete indicator.dataset.ppxPlaced;
      return;
    }
    if (active.offsetParent !== tabScroll || !active.offsetWidth) {
      indicator.hidden = true;
      delete indicator.dataset.ppxPlaced;
      return;
    }
    indicator.hidden = false;
    var instant = !animate || !indicator.dataset.ppxPlaced;
    if (instant) indicator.style.transition = 'none';
    indicator.style.width = active.offsetWidth + 'px';
    indicator.style.transform = 'translateX(' + active.offsetLeft + 'px)';
    if (instant) {
      void indicator.offsetWidth;
      indicator.style.transition = '';
    }
    indicator.dataset.ppxPlaced = '1';
  }
  function syncClassTabsUi() {
    positionClassTabIndicator(true);
    if (!tabScroll) return;
    var activeTab = tabScroll.querySelector('.app-home-fuel-tab[aria-selected="true"]');
    if (activeTab && typeof activeTab.scrollIntoView === 'function') {
      try { activeTab.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {}
    }
  }
  if (tabScroll) {
    tabScroll.addEventListener('scroll', function () { positionClassTabIndicator(false); });
    window.addEventListener('resize', function () { positionClassTabIndicator(false); });
    (function snapInkBarWhenReady(tries) {
      positionClassTabIndicator(false);
      var ind = tabScroll.querySelector('.app-home-fuel-tabs-indicator');
      if ((!ind || !ind.dataset.ppxPlaced) && tries > 0) {
        requestAnimationFrame(function () { snapInkBarWhenReady(tries - 1); });
      }
    })(180);
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(function () { positionClassTabIndicator(false); });
    }
    window.addEventListener('load', function () { positionClassTabIndicator(false); });
  }

  document.addEventListener('click', function(e){
    var tab = e.target && e.target.closest ? e.target.closest('[data-ev-class]') : null;
    if (!tab) return;
    var all = document.querySelectorAll('[data-ev-class]');
    for (var i = 0; i < all.length; i++) {
      var on = all[i] === tab;
      all[i].classList.toggle('app-home-fuel-tab--active', on);
      all[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    classFilter = tab.getAttribute('data-ev-class') || 'all';
    syncClassTabsUi();
    apply();
    /* Near You is geo-picked and stays put — class tabs only filter the main table. */
  });

  /* Detail card: same shell as the fuel market sheet. Fill title / price / delta /
     chart / source from EV_DETAIL when a row is tapped. */
  var evDetailChart = null;
  var evDetailRange = '1m';
  var evDetailActiveId = null;
  var evChartJsPromise = null;

  /* #rrggbb + alpha → rgba(). The fuel chart's withAlpha does the same job. */
  function withAlphaHex(hex, a) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return hex;
    var n = parseInt(m[1], 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* Scrub state for the detail chart: which point the finger is on, and the two
     closures that move the header there and back. Reassigned per chart build
     because they close over that window's points. */
  var evScrubIndex = null;
  var evScrubPointerActive = false;
  var scrubTo = function(){};
  var scrubEnd = function(){};
  var evDetailBound = false;
  var evDetailHistoryDepth = 0;
  var evDetailClosingFromPopstate = false;
  var evDetailFromNear = false;
  var evChartResizeT = 0;

  function loadChartJs() {
    if (typeof window.Chart !== 'undefined') return Promise.resolve(window.Chart);
    if (evChartJsPromise) return evChartJsPromise;
    evChartJsPromise = new Promise(function(resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js';
      s.onload = function(){ resolve(window.Chart); };
      s.onerror = function(){ reject(new Error('chart.js')); };
      document.head.appendChild(s);
    });
    return evChartJsPromise;
  }

  function destroyEvChart() {
    if (evDetailChart) {
      try { evDetailChart.destroy(); } catch (_) {}
      evDetailChart = null;
    }
  }

  function rangeLookbackDays(range) {
    if (range === '1w') return 7;
    if (range === '1m') return 30;
    if (range === '1y') return 365;
    if (range === '5y') return 1825;
    return 30;
  }

  function slicePoints(points, range) {
    if (!points || !points.length) return [];
    var days = rangeLookbackDays(range);
    var last = points[points.length - 1];
    var endMs = Date.parse(last.date);
    if (!isFinite(endMs)) return points.slice();
    var cut = endMs - days * 86400000;
    return points.filter(function(p) {
      var t = Date.parse(p.date);
      return isFinite(t) && t >= cut;
    });
  }

  function visibleRanges(points) {
    var all = ['1w', '1m', '1y', '5y'];
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (slicePoints(points, all[i]).length >= 2) out.push(all[i]);
    }
    /* Sparse series (semi-annual tariffs): if no short window has 2 points,
       show the full series under the longest tab that still fits. */
    if (!out.length && points && points.length >= 2) {
      if (points.length >= 2) out.push('5y');
    }
    return out;
  }

  function syncRangeTabs(points) {
    var wrap = document.getElementById('ev-detail-chart-tabs');
    if (!wrap) return;
    var vis = visibleRanges(points);
    if (vis.length && vis.indexOf(evDetailRange) === -1) evDetailRange = vis[0];
    var tabs = wrap.querySelectorAll('.app-home-detail-chart-tab');
    for (var i = 0; i < tabs.length; i++) {
      var r = tabs[i].getAttribute('data-range');
      var on = vis.indexOf(r) !== -1;
      tabs[i].hidden = !on;
      var active = r === evDetailRange;
      tabs[i].classList.toggle('is-active', active);
      tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    var pill = wrap.querySelector('.app-home-detail-chart-tabs-pill');
    var activeBtn = wrap.querySelector('.app-home-detail-chart-tab[aria-selected="true"]');
    if (pill && activeBtn && activeBtn.offsetWidth) {
      var instant = !pill.dataset.ppxPlaced;
      if (instant) pill.style.transition = 'none';
      pill.style.width = activeBtn.offsetWidth + 'px';
      pill.style.height = activeBtn.offsetHeight + 'px';
      pill.style.top = activeBtn.offsetTop + 'px';
      pill.style.transform = 'translateX(' + activeBtn.offsetLeft + 'px)';
      if (instant) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }
      pill.dataset.ppxPlaced = '1';
    } else if (pill) {
      delete pill.dataset.ppxPlaced;
    }
  }

  function formatDelta(pct, ccy, fx, absLocal) {
    if (pct == null || !isFinite(pct) || Math.abs(pct) < 0.0001) {
      return { text: '—', dir: 'flat' };
    }
    var up = pct > 0;
    var dir = up ? 'up' : 'down';
    var pctStr = Math.abs(pct).toFixed(2);
    var absBit = '';
    if (absLocal != null && isFinite(absLocal) && Math.abs(absLocal) > 0) {
      absBit = displayOf(Math.abs(absLocal), ccy, fx) + ' ';
    }
    return {
      text: (up ? '↑' : '↓') + ' ' + absBit + '(' + (up ? '+' : '-') + pctStr + '%)',
      dir: dir,
    };
  }

  function windowDeltaSpec(points, range, ccy, fx) {
    var sliced = slicePoints(points, range);
    if (sliced.length < 2) sliced = points && points.length >= 2 ? points : [];
    var first = null, last = null;
    for (var i = 0; i < sliced.length; i++) {
      var v = sliced[i] && sliced[i].value;
      if (v == null || !isFinite(v)) continue;
      if (first === null) first = v;
      last = v;
    }
    if (first == null || last == null || !first) return formatDelta(null);
    return formatDelta(((last - first) / first) * 100, ccy, fx, last - first);
  }

  function paintEvDelta(el, delta) {
    if (!el) return;
    el.classList.toggle('is-up', delta.dir === 'up');
    el.classList.toggle('is-down', delta.dir === 'down');
    el.textContent = delta.text || '—';
  }

  function paintEvSource(d) {
    var el = document.getElementById('ev-detail-source');
    if (!el) return;
    el.textContent = '';
    if (!d.authority && !d.basis) {
      el.hidden = true;
      return;
    }
    var parts = [];
    if (d.authority) {
      var wrap = document.createElement('span');
      wrap.appendChild(document.createTextNode('Source: '));
      if (d.url) {
        var a = document.createElement('a');
        a.href = d.url;
        a.target = '_blank';
        a.rel = 'noopener nofollow';
        a.textContent = d.authority;
        wrap.appendChild(a);
      } else {
        wrap.appendChild(document.createTextNode(d.authority));
      }
      parts.push(wrap);
    }
    if (d.slug) {
      var link = document.createElement('a');
      link.href = '/electricity/' + d.slug;
      link.textContent = 'Full history';
      parts.push(link);
    }
    parts.forEach(function(node, i) {
      if (i) el.appendChild(document.createTextNode(' · '));
      el.appendChild(node);
    });
    el.hidden = !parts.length;
  }

  function paintEvHiSub(d) {
    var el = document.getElementById('ev-detail-hi-sub');
    if (!el) return;
    var bits = [];
    if (d.freshDays != null && isFinite(d.freshDays)) {
      bits.push(d.freshDays === 0 ? 'Updated today' : ('Updated ' + d.freshDays + 'd ago'));
    } else if (d.verified) {
      bits.push('Checked ' + d.verified);
    }
    if (d.basis) bits.push(d.basis);
    el.textContent = bits.length ? bits.join(' · ') : '—';
  }

  function setXFollow(xPx, text) {
    var el = document.getElementById('ev-detail-chart-xfollow');
    if (!el) return;
    if (!text) {
      el.textContent = '';
      el.classList.remove('is-on');
      return;
    }
    el.textContent = String(text);
    el.classList.add('is-on');
    var chart = evDetailChart;
    var area = chart && chart.chartArea;
    if (!area) return;
    var x = Number(xPx);
    if (!isFinite(x)) return;
    var xc = Math.max(area.left + 10, Math.min(area.right - 10, x));
    el.style.left = xc + 'px';
    el.style.transform = 'translateX(-50%)';
  }

  var evCrosshairPlugin = {
    id: 'evDetailCrosshair',
    afterDraw: function(chart) {
      if (evScrubIndex == null || !chart) return;
      var meta = chart.getDatasetMeta(0);
      var pt = meta && meta.data && meta.data[evScrubIndex];
      if (!pt || !isFinite(pt.x)) return;
      var area = chart.chartArea;
      if (!area) return;
      var c = chart.ctx;
      c.save();
      c.beginPath();
      c.moveTo(pt.x, area.top);
      c.lineTo(pt.x, area.bottom);
      c.lineWidth = 1;
      c.strokeStyle = 'rgba(128,128,128,0.45)';
      c.stroke();
      c.restore();
    }
  };

  function scheduleEvChartResize() {
    if (evChartResizeT) window.clearTimeout(evChartResizeT);
    evChartResizeT = window.setTimeout(function() {
      evChartResizeT = 0;
      try { if (evDetailChart) evDetailChart.resize(); } catch (_) {}
    }, 72);
  }

  function drawEvChart(points, ccy, fx) {
    destroyEvChart();
    setXFollow(0, '');
    var cv = document.getElementById('ev-detail-chart');
    if (!cv) return Promise.resolve();
    var sliced = slicePoints(points, evDetailRange);
    if (sliced.length < 2) sliced = points && points.length >= 2 ? points : [];
    return loadChartJs().then(function(Chart) {
      var ctx = cv.getContext('2d');
      if (!ctx) return;
      if (sliced.length < 2) {
        evDetailChart = new Chart(ctx, {
          type: 'line',
          data: { labels: ['—'], datasets: [{ data: [null], showLine: false }] },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: { x: { display: false }, y: { display: false } },
          },
        });
        return;
      }
      var labels = sliced.map(function(p) {
        try {
          return new Date(p.date + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        } catch (_) { return p.date; }
      });
      var data = sliced.map(function(p) {
        var disp = displayAmount(p.value, ccy, fx);
        return disp ? disp.amount : p.value;
      });
      /* Stroke follows the trend of the window, the same reading as every other
         delta on the site: a price that ROSE is bad news for the buyer (red),
         one that FELL is good (green). Flat is grey. The fuel detail chart uses
         these exact three values — see HOME_DETAIL_DELTA_*_COLOR in
         app-home-core.js — so the two charts cannot disagree about what a colour
         means, which matters more than sharing the code. */
      var first = null, last = null;
      for (var di = 0; di < data.length; di++) {
        var dv = data[di];
        if (dv == null || !isFinite(dv)) continue;
        if (first === null) first = dv;
        last = dv;
      }
      var dir = (first === null || last === null || Math.abs(last - first) < 1e-12)
        ? 'flat'
        : (last > first ? 'up' : 'down');
      var stroke = dir === 'up' ? '#dc2626' : dir === 'down' ? '#16a34a' : '#9ca3af';

      /* The header as it reads with no finger on the chart: the latest value and
         the window's own change. Captured before any scrub so leaving the chart
         restores exactly what was there, rather than a recomputation that might
         round differently. */
      var priceEl = document.getElementById('ev-detail-chart-price');
      var subEl = document.getElementById('ev-detail-chart-sub');
      var idlePrice = priceEl ? priceEl.textContent : '';
      var idleSub = subEl ? subEl.textContent : '';
      var idleDeltaHtml = (function(){
        var d = document.getElementById('ev-detail-chart-delta');
        return d ? d.innerHTML : '';
      })();
      var base = null;
      var baseLocal = null;
      for (var bi = 0; bi < sliced.length; bi++) {
        var bv = sliced[bi] && sliced[bi].value;
        if (bv != null && isFinite(bv)) { base = data[bi]; baseLocal = bv; break; }
      }

      function dateLabel(iso) {
        try {
          return new Date(iso + 'T00:00:00Z').toLocaleDateString(undefined, {
            day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
          });
        } catch (_) { return iso; }
      }

      scrubTo = function(i) {
        var pt = sliced[i];
        var v = data[i];
        if (!pt || v == null || !isFinite(v)) return;
        if (priceEl) priceEl.textContent = displayOf(pt.value, ccy, fx);
        var d = document.getElementById('ev-detail-chart-delta');
        if (d && base != null && base !== 0) {
          paintEvDelta(d, formatDelta(((v - base) / base) * 100, ccy, fx, pt.value - baseLocal));
        }
        var chart = evDetailChart;
        var meta = chart && chart.getDatasetMeta && chart.getDatasetMeta(0);
        var elPt = meta && meta.data && meta.data[i];
        setXFollow(elPt ? elPt.x : 0, dateLabel(pt.date));
      };

      scrubEnd = function() {
        evScrubIndex = null;
        evScrubPointerActive = false;
        if (priceEl) priceEl.textContent = idlePrice;
        if (subEl) subEl.textContent = idleSub;
        var d = document.getElementById('ev-detail-chart-delta');
        if (d) d.innerHTML = idleDeltaHtml;
        setXFollow(0, '');
        var wrap = cv.closest && cv.closest('.chart-wrap');
        if (wrap) wrap.classList.remove('is-chart-scrubbing');
        try { if (evDetailChart) evDetailChart.update('none'); } catch (_) {}
      };

      /* Fill under the line, rebuilt against the plot area rather than the
         canvas: a gradient anchored to the canvas drifts as the sheet resizes. */
      var fill = (function(){
        try {
          return {
            gradient: function(chart){
              var area = chart && chart.chartArea;
              if (!area) return 'transparent';
              var g = ctx.createLinearGradient(0, area.top, 0, area.bottom);
              g.addColorStop(0, withAlphaHex(stroke, 0.35));
              g.addColorStop(1, withAlphaHex(stroke, 0));
              return g;
            }
          };
        } catch (_) { return null; }
      })();
      evDetailChart = new Chart(ctx, {
        type: 'line',
        data: {
          labels: labels,
          datasets: [{
            data: data,
            borderColor: stroke,
            backgroundColor: function(c){
              return fill && c && c.chart ? fill.gradient(c.chart) : 'transparent';
            },
            fill: true,
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4,
            pointBackgroundColor: stroke,
            pointBorderColor: stroke,
            borderCapStyle: 'round',
            borderJoinStyle: 'round',
            tension: 0.4,
            cubicInterpolationMode: 'monotone',
            spanGaps: true,
          }],
        },
        plugins: [evCrosshairPlugin],
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          /* Same insets the fuel chart uses, so the line does not touch the
             card edge and the top tick has room. */
          layout: { padding: { top: 14, bottom: 6, left: 0, right: 0 } },
          interaction: { mode: 'index', intersect: false, axis: 'x' },
          /* Axes stay off — petrol's chart is the line plus the header, not a
             labelled plot. Hover/drag rewrites the big figure instead. */
          onHover: function(evt, els) {
            if (evScrubPointerActive) return;
            if (!evt || evt.type === 'mouseout') return;
            if (!els || !els.length) return;
            var i = els[0].index;
            if (i == null || i === evScrubIndex) return;
            evScrubIndex = i;
            scrubTo(i);
            try { if (evDetailChart) evDetailChart.update('none'); } catch (_) {}
          },
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
          scales: {
            x: { display: false, border: { display: false }, grid: { display: false } },
            y: { display: false, border: { display: false }, grid: { display: false } },
          },
        },
      });
      scheduleEvChartResize();
    }).catch(function(){ /* chart optional */ });
  }

  function fillMarketDetail(id) {
    var d = EV_DETAIL[id];
    if (!d) return false;
    evDetailActiveId = id;
    evDetailRange = '1m';
    var title = document.getElementById('ev-detail-chart-title');
    var sub = document.getElementById('ev-detail-chart-sub');
    var price = document.getElementById('ev-detail-chart-price');
    var delta = document.getElementById('ev-detail-chart-delta');
    var flag = document.getElementById('ev-detail-chart-flag');
    var scroll = document.getElementById('ev-detail-scroll');
    if (scroll) {
      scroll.scrollTop = 0;
      scroll.style.setProperty('--sheet-top-fade', '0px');
    }
    if (title) title.textContent = d.brand || '—';
    var pref = currencyPref();
    var ccyLabel = pref === 'local' ? (d.currency || '') : (pref === 'USD' ? 'USD' : pref);
    if (sub) {
      sub.textContent = [d.place || d.name, d.clsLabel, ccyLabel].filter(Boolean).join(' · ');
    }
    if (flag) {
      if (d.iso2) flag.className = 'app-home-flag fi fi-' + d.iso2;
      else flag.className = 'app-home-flag app-home-flag--placeholder';
    }
    if (price) {
      price.setAttribute('data-local', d.perKwh == null ? '' : String(d.perKwh));
      price.setAttribute('data-ccy', d.currency || '');
      price.setAttribute('data-fx', d.fx == null ? '' : String(d.fx));
      price.textContent = displayOf(d.perKwh, d.currency, d.fx);
    }
    syncRangeTabs(d.points || []);
    paintEvDelta(delta, windowDeltaSpec(d.points || [], evDetailRange, d.currency, d.fx));
    paintEvHiSub(d);
    paintEvSource(d);
    var sr = document.getElementById('ev-detail-sheet-title');
    if (sr) sr.textContent = (d.brand || 'Market') + ' details';
    return true;
  }

  function paintOpenDetailChart() {
    if (!evDetailActiveId || !EV_DETAIL[evDetailActiveId]) return;
    var d = EV_DETAIL[evDetailActiveId];
    var pill = document.querySelector('#ev-detail-chart-tabs .app-home-detail-chart-tabs-pill');
    if (pill) delete pill.dataset.ppxPlaced;
    syncRangeTabs(d.points || []);
    drawEvChart(d.points || [], d.currency, d.fx);
  }

  function refreshOpenDetailCurrency() {
    var sheet = document.getElementById('ev-market-detail');
    if (!sheet || sheet.hidden || !evDetailActiveId || !EV_DETAIL[evDetailActiveId]) return;
    var d = EV_DETAIL[evDetailActiveId];
    var sub = document.getElementById('ev-detail-chart-sub');
    var pref = currencyPref();
    var ccyLabel = pref === 'local' ? (d.currency || '') : (pref === 'USD' ? 'USD' : pref);
    if (sub && !evScrubPointerActive) {
      sub.textContent = [d.place || d.name, d.clsLabel, ccyLabel].filter(Boolean).join(' · ');
    }
    var delta = document.getElementById('ev-detail-chart-delta');
    paintEvDelta(delta, windowDeltaSpec(d.points || [], evDetailRange, d.currency, d.fx));
    paintOpenDetailChart();
  }

  function highlightActiveRow(id) {
    document.querySelectorAll('tr.app-home-row.app-home-row--active').forEach(function(tr) {
      tr.classList.remove('app-home-row--active');
    });
    if (!id) return;
    var btn = document.querySelector('[data-ev-open="' + id + '"]');
    var tr = btn && btn.closest ? btn.closest('tr.app-home-row') : null;
    if (tr) tr.classList.add('app-home-row--active');
  }

  function detailPageUrl(rowId) {
    var params = new URLSearchParams(window.location.search || '');
    if (rowId) params.set('market', rowId);
    else params.delete('market');
    var qs = params.toString();
    return window.location.pathname + (qs ? '?' + qs : '') + (window.location.hash || '');
  }

  function detailSyncUrl(rowId, opts) {
    try {
      var next = detailPageUrl(rowId);
      var current = window.location.pathname + window.location.search + window.location.hash;
      if (current === next) return;
      var push = !!(opts && opts.push) && !!rowId && evDetailHistoryDepth === 0;
      if (push && history.pushState) {
        history.pushState({ evMarket: rowId }, '', next);
        evDetailHistoryDepth = 1;
      } else if (history.replaceState) {
        history.replaceState({ evMarket: rowId || null }, '', next);
      }
    } catch (_) {}
  }

  function detailPopOwnHistory() {
    if (!evDetailHistoryDepth) return false;
    evDetailHistoryDepth = 0;
    try { history.back(); return true; } catch (_) { return false; }
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function applyDetailSheetHeight() {
    var sheet = document.getElementById('ev-market-detail');
    if (!sheet) return;
    var vh = window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight;
    var expanded = Math.round(Math.min(vh - 48, vh * 0.97));
    sheet.style.setProperty('--home-detail-sheet-h', expanded + 'px');
  }

  function visibleDetailIds() {
    var root = evDetailFromNear
      ? document.getElementById('ev-near-body')
      : document.getElementById('ev-tbody');
    if (!root) return [];
    var out = [];
    var list = root.querySelectorAll('tr.ev-trow');
    for (var i = 0; i < list.length; i++) {
      if (list[i].hidden) continue;
      var btn = list[i].querySelector('[data-ev-open]');
      var id = btn && btn.getAttribute('data-ev-open');
      if (id) out.push(id);
    }
    return out;
  }

  function stepDetailMarket(dir) {
    var ids = visibleDetailIds();
    var at = ids.indexOf(evDetailActiveId);
    if (at < 0) return;
    var next = ids[at + dir];
    if (!next) return;
    openMarketDetail(next, { fromHistory: true });
  }

  function openMarketDetail(slug, opts) {
    if (!fillMarketDetail(slug)) return;
    wireEvDetailSheet();
    var sheet = document.getElementById('ev-market-detail');
    var already = !!(sheet && !sheet.hidden && openSheet && openSheet.id === 'ev-market-detail');
    if (!already) showSheet('ev-market-detail', null, null);
    else applyDetailSheetHeight();
    highlightActiveRow(slug);
    detailSyncUrl(slug, { push: !(opts && opts.fromHistory) && !already });
    requestAnimationFrame(function() {
      paintOpenDetailChart();
      scheduleEvChartResize();
    });
  }

  document.addEventListener('click', function(e){
    var btn = e.target && e.target.closest ? e.target.closest('[data-ev-open]') : null;
    if (!btn) return;
    e.preventDefault();
    evDetailFromNear = !!(btn.closest && btn.closest('#ev-near-body'));
    openMarketDetail(btn.getAttribute('data-ev-open'));
  });

  var tabsRoot = document.getElementById('ev-detail-chart-tabs');
  if (tabsRoot) {
    tabsRoot.addEventListener('click', function(ev) {
      var tab = ev.target && ev.target.closest && ev.target.closest('.app-home-detail-chart-tab');
      if (!tab || tab.hidden) return;
      var r = tab.getAttribute('data-range');
      if (!r || r === evDetailRange) return;
      evDetailRange = r;
      if (!evDetailActiveId || !EV_DETAIL[evDetailActiveId]) return;
      var d = EV_DETAIL[evDetailActiveId];
      var delta = document.getElementById('ev-detail-chart-delta');
      paintEvDelta(delta, windowDeltaSpec(d.points || [], evDetailRange, d.currency, d.fx));
      syncRangeTabs(d.points || []);
      drawEvChart(d.points || [], d.currency, d.fx);
    });
  }

  var shareBtn = document.getElementById('ev-detail-share');
  if (shareBtn) {
    shareBtn.addEventListener('click', function() {
      var d = evDetailActiveId ? EV_DETAIL[evDetailActiveId] : null;
      var title = d ? (d.brand + ' electricity') : 'Electricity prices';
      var url = window.location.origin + detailPageUrl(evDetailActiveId).split('#')[0];
      if (navigator.share) {
        navigator.share({ title: title, url: url }).catch(function(){});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).catch(function(){});
      }
    });
  }

  function syncHomeSheetOpen() {
    var home = document.getElementById('app-home');
    if (!home) return;
    var present = false;
    if (openSheet) {
      var el = document.getElementById(openSheet.id);
      present = !!(el && !el.hidden && !el.classList.contains('is-closing'));
    }
    home.classList.toggle('app-home--sheet-open', present);
  }

  function closeSheet(opts) {
    if (!openSheet) return;
    var el = document.getElementById(openSheet.id);
    var instant = !!(opts && opts.instant);
    if (el && el.classList.contains('is-closing') && !instant) return;
    var isDetail = openSheet.id === 'ev-market-detail';
    var panel = el && el.querySelector('.app-home-bottom-sheet-panel');
    var triggerId = openSheet.trigger;

    function finalize() {
      if (el) {
        el.classList.remove('is-closing');
        el.hidden = true;
        el.setAttribute('aria-hidden', 'true');
        if (isDetail) {
          el.classList.remove('app-home-detail-sheet--peek');
          el.style.removeProperty('--home-detail-sheet-h');
        }
      }
      if (panel) {
        panel.classList.remove('is-sheet-dragging');
        panel.style.transition = '';
        panel.style.transform = '';
        panel.style.animation = '';
      }
      var t = document.getElementById(triggerId);
      if (t) t.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
      if (isDetail) {
        destroyEvChart();
        highlightActiveRow(null);
        var body = document.getElementById('ev-detail-body');
        if (body) body.classList.remove('sheet-scrollable');
        if (evDetailClosingFromPopstate || !detailPopOwnHistory()) {
          detailSyncUrl(null);
        }
      }
      openSheet = null;
      syncHomeSheetOpen();
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    if (!el) { openSheet = null; finalize(); return; }

    if (instant || prefersReducedMotion() || !panel) {
      finalize();
      return;
    }

    el.classList.add('is-closing');
    el.setAttribute('aria-hidden', 'true');
    syncHomeSheetOpen();

    var done = false;
    var cleanup = function() {
      if (done) return;
      done = true;
      panel.removeEventListener('transitionend', onEnd);
      finalize();
    };
    var onEnd = function(ev) {
      if (!ev || ev.target !== panel) return;
      if (ev.propertyName && ev.propertyName !== 'transform' && ev.propertyName !== 'opacity') return;
      cleanup();
    };
    panel.addEventListener('transitionend', onEnd);
    setTimeout(cleanup, 420);
  }

  function showSheet(id, triggerId, focusId){
    closeSheet({ instant: true });
    var el = document.getElementById(id);
    if (!el) return;
    lastFocus = document.activeElement;
    el.classList.remove('is-closing');
    el.hidden = false;
    el.setAttribute('aria-hidden', 'false');
    var t = document.getElementById(triggerId);
    if (t) t.setAttribute('aria-expanded','true');
    // The sheet scrolls its own list; the page behind it must not scroll too.
    document.body.style.overflow = 'hidden';
    openSheet = { id: id, trigger: triggerId };
    if (id === 'ev-market-detail') applyDetailSheetHeight();
    syncHomeSheetOpen();
    var f = focusId && document.getElementById(focusId);
    if (f) setTimeout(function(){ f.focus(); }, 60);
  }

  function wireEvDetailPullDismiss(panel) {
    if (!panel || panel.dataset.ppxPullDismissWired === '1') return;
    panel.dataset.ppxPullDismissWired = '1';
    var scrollEl = document.getElementById('ev-detail-scroll');
    var handleSelector = '.app-home-detail-sheet-handle';
    var chromeSelector = '.app-home-detail-chart-head';
    var blockDragSelector = '.chart-wrap, #ev-detail-chart';
    var DISMISS_PX = 72;
    var DISMISS_FRAC = 0.12;
    var TAP_PX = 10;
    var SCROLL_DRAG_START_PX = 8;
    var dragging = false;
    var suppressClick = false;
    var startY = 0;
    var startX = 0;
    var activePointer = null;
    var captureEl = null;
    var tapOnHandle = false;
    var pendingScroll = null;

    var clearTransform = function(animate) {
      panel.classList.remove('is-sheet-dragging');
      panel.style.animation = '';
      panel.style.transition = animate ? 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)' : 'none';
      panel.style.transform = '';
      if (!animate) panel.style.transition = '';
    };
    var setTransformDy = function(dy) {
      var y = Math.max(0, dy);
      panel.style.transform = y > 0.5 ? 'translateY(' + y + 'px)' : '';
    };
    var unbindWindowDrag = function() {
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerEnd, true);
      window.removeEventListener('pointercancel', onPointerEnd, true);
    };
    var finishDrag = function(dy, totalMove) {
      unbindWindowDrag();
      var h = panel.getBoundingClientRect().height || 400;
      if (tapOnHandle && totalMove < TAP_PX) {
        clearTransform(false);
        closeSheet();
        return;
      }
      if (dy >= SCROLL_DRAG_START_PX) suppressClick = true;
      if (dy >= DISMISS_PX || dy >= h * DISMISS_FRAC) {
        var closed = false;
        var runClose = function() {
          if (closed) return;
          closed = true;
          clearTransform(false);
          closeSheet();
        };
        panel.style.transition = 'transform 0.25s cubic-bezier(0.4, 0, 1, 1)';
        panel.style.transform = 'translateY(' + Math.ceil(h + 48) + 'px)';
        var done = function() {
          panel.removeEventListener('transitionend', done);
          runClose();
        };
        panel.addEventListener('transitionend', done);
        window.setTimeout(runClose, 320);
        return;
      }
      clearTransform(true);
    };
    var beginDrag = function(ev, el, fromHandle) {
      dragging = true;
      tapOnHandle = !!fromHandle;
      captureEl = el || panel;
      startY = ev.clientY;
      startX = ev.clientX;
      activePointer = ev.pointerId != null ? ev.pointerId : null;
      panel.classList.add('is-sheet-dragging');
      panel.style.animation = 'none';
      panel.style.transition = 'none';
      if (scrollEl) scrollEl.style.touchAction = 'none';
      if (captureEl.setPointerCapture && activePointer != null) {
        try { captureEl.setPointerCapture(activePointer); } catch (_) {}
      }
      window.addEventListener('pointermove', onPointerMove, true);
      window.addEventListener('pointerup', onPointerEnd, true);
      window.addEventListener('pointercancel', onPointerEnd, true);
    };
    var onPointerDown = function(ev) {
      if (ev.button != null && ev.button !== 0) return;
      var sheet = panel.closest('.app-home-bottom-sheet');
      if (sheet && sheet.hidden) return;
      var target = ev.target;
      if (target && target.closest && target.closest('input, textarea')) return;
      if (blockDragSelector && target && target.closest && target.closest(blockDragSelector)) return;
      var onHandle = !!(target && target.closest && target.closest(handleSelector));
      var onChrome = !!(target && target.closest && target.closest(chromeSelector));
      var inScroll = !!(scrollEl && target && scrollEl.contains(target));
      if (onHandle) {
        beginDrag(ev, target.closest(handleSelector), true);
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (onChrome) {
        beginDrag(ev, target.closest(chromeSelector), false);
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (inScroll && scrollEl && (scrollEl.scrollTop || 0) <= 2) {
        pendingScroll = { startY: ev.clientY, startX: ev.clientX, pointerId: ev.pointerId != null ? ev.pointerId : null };
      }
    };
    var onPointerMove = function(ev) {
      if (evScrubPointerActive) {
        if (pendingScroll) pendingScroll = null;
        if (dragging) {
          dragging = false;
          unbindWindowDrag();
          clearTransform(false);
          if (scrollEl) scrollEl.style.touchAction = '';
        }
        return;
      }
      if (pendingScroll && !dragging) {
        if (pendingScroll.pointerId != null && ev.pointerId !== pendingScroll.pointerId) return;
        var pdy = ev.clientY - pendingScroll.startY;
        var pdx = ev.clientX - pendingScroll.startX;
        if (pdy > SCROLL_DRAG_START_PX && pdy > Math.abs(pdx) * 1.1) {
          if (scrollEl && (scrollEl.scrollTop || 0) > 2) { pendingScroll = null; return; }
          pendingScroll = null;
          beginDrag(ev, scrollEl, false);
          setTransformDy(pdy);
          if (ev.cancelable) ev.preventDefault();
        }
        return;
      }
      if (!dragging) return;
      if (scrollEl && (scrollEl.scrollTop || 0) > 2 && ev.clientY - startY < 0) {
        dragging = false;
        unbindWindowDrag();
        clearTransform(false);
        if (scrollEl) scrollEl.style.touchAction = '';
        return;
      }
      var dy = ev.clientY - startY;
      if (dy > 0) setTransformDy(dy);
      else clearTransform(false);
      if (ev.cancelable) ev.preventDefault();
    };
    var onPointerEnd = function(ev) {
      if (pendingScroll) {
        if (pendingScroll.pointerId == null || ev.pointerId === pendingScroll.pointerId) pendingScroll = null;
        return;
      }
      if (!dragging) return;
      dragging = false;
      if (scrollEl) scrollEl.style.touchAction = '';
      if (captureEl && captureEl.releasePointerCapture && activePointer != null) {
        try { captureEl.releasePointerCapture(activePointer); } catch (_) {}
      }
      captureEl = null;
      activePointer = null;
      finishDrag(Math.max(0, ev.clientY - startY), Math.abs(ev.clientY - startY));
      if (ev.cancelable) ev.preventDefault();
    };
    panel.addEventListener('pointerdown', onPointerDown);
    panel.addEventListener('pointermove', onPointerMove);
    panel.addEventListener('pointerup', onPointerEnd);
    panel.addEventListener('pointercancel', onPointerEnd);
    panel.addEventListener('click', function(ev) {
      if (!suppressClick) return;
      suppressClick = false;
      ev.preventDefault();
      ev.stopPropagation();
    }, true);
    var handle = panel.querySelector(handleSelector);
    if (handle) {
      handle.style.touchAction = 'none';
      handle.addEventListener('keydown', function(ev) {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        var sheet = panel.closest('.app-home-bottom-sheet');
        if (sheet && sheet.hidden) return;
        ev.preventDefault();
        closeSheet();
      });
    }
  }

  function wireEvDetailSheet() {
    if (evDetailBound) return;
    var sheet = document.getElementById('ev-market-detail');
    if (!sheet) return;
    evDetailBound = true;
    var panel = sheet.querySelector('.app-home-detail-sheet-panel');
    var scrollEl = document.getElementById('ev-detail-scroll');
    var chartCanvas = document.getElementById('ev-detail-chart');
    if (scrollEl) {
      var lastFade = -1;
      scrollEl.addEventListener('scroll', function() {
        var fade = Math.min(Math.round(scrollEl.scrollTop || 0), 56);
        if (fade === lastFade) return;
        lastFade = fade;
        scrollEl.style.setProperty('--sheet-top-fade', fade + 'px');
      }, { passive: true });
    }
    if (panel) {
      wireEvDetailPullDismiss(panel);
      var swipeX0 = 0, swipeY0 = 0, swipeTracking = false;
      panel.addEventListener('pointerdown', function(ev) {
        if (!ev.isPrimary || (ev.button != null && ev.button !== 0)) return;
        if (ev.target && ev.target.closest && ev.target.closest('.chart-wrap, #ev-detail-chart')) return;
        swipeTracking = true;
        swipeX0 = ev.clientX;
        swipeY0 = ev.clientY;
      }, { passive: true });
      panel.addEventListener('pointerup', function(ev) {
        if (!swipeTracking) return;
        swipeTracking = false;
        var dx = ev.clientX - swipeX0;
        var dy = ev.clientY - swipeY0;
        if (Math.abs(dx) < 60 || Math.abs(dy) > 45) return;
        stepDetailMarket(dx < 0 ? 1 : -1);
      }, { passive: true });
      panel.addEventListener('pointercancel', function() { swipeTracking = false; }, { passive: true });
    }
    if (chartCanvas && chartCanvas.dataset.ppxScrubWired !== '1') {
      chartCanvas.dataset.ppxScrubWired = '1';
      chartCanvas.addEventListener('pointerdown', function(ev) {
        if (!ev || (ev.button != null && ev.button !== 0)) return;
        if (!evDetailChart) return;
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        evScrubPointerActive = true;
        var wrap = chartCanvas.closest('.chart-wrap');
        if (wrap) wrap.classList.add('is-chart-scrubbing');
        try { chartCanvas.setPointerCapture(ev.pointerId); } catch (_) {}
        try {
          var els = evDetailChart.getElementsAtEventForMode(ev, 'index', { intersect: false }, false);
          if (els && els.length && els[0] && isFinite(els[0].index)) {
            evScrubIndex = els[0].index;
            scrubTo(evScrubIndex);
            evDetailChart.update('none');
          }
        } catch (_) {}
      });
      chartCanvas.addEventListener('pointermove', function(ev) {
        if (!evScrubPointerActive || !evDetailChart) return;
        try {
          var els = evDetailChart.getElementsAtEventForMode(ev, 'index', { intersect: false }, false);
          if (els && els.length && els[0] && isFinite(els[0].index) && els[0].index !== evScrubIndex) {
            evScrubIndex = els[0].index;
            scrubTo(evScrubIndex);
            evDetailChart.update('none');
          }
        } catch (_) {}
      });
      var endScrub = function(ev) {
        if (!evScrubPointerActive) {
          if (ev && ev.pointerType === 'mouse') scrubEnd();
          return;
        }
        try { if (ev) chartCanvas.releasePointerCapture(ev.pointerId); } catch (_) {}
        scrubEnd();
      };
      chartCanvas.addEventListener('pointerup', endScrub);
      chartCanvas.addEventListener('pointercancel', endScrub);
      chartCanvas.addEventListener('pointerleave', endScrub);
    }
    window.addEventListener('resize', function() {
      var sheetNow = document.getElementById('ev-market-detail');
      if (!sheetNow || sheetNow.hidden) return;
      applyDetailSheetHeight();
      scheduleEvChartResize();
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function() {
        var sheetNow = document.getElementById('ev-market-detail');
        if (!sheetNow || sheetNow.hidden) return;
        applyDetailSheetHeight();
        scheduleEvChartResize();
      });
    }
    window.addEventListener('popstate', function() {
      var params = new URLSearchParams(window.location.search || '');
      var rowKey = params.get('market');
      var sheetNow = document.getElementById('ev-market-detail');
      var isOpen = !!(sheetNow && !sheetNow.hidden);
      evDetailHistoryDepth = 0;
      if (!rowKey) {
        if (isOpen) {
          evDetailClosingFromPopstate = true;
          try { closeSheet(); } finally { evDetailClosingFromPopstate = false; }
        }
        return;
      }
      if (!isOpen || evDetailActiveId !== rowKey) {
        openMarketDetail(rowKey, { fromHistory: true });
      }
    });
  }

  document.addEventListener('click', function(e){
    var d = e.target.closest && e.target.closest('[data-ev-dismiss]');
    if (d) { e.preventDefault(); closeSheet(); }
  });
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape' && openSheet) closeSheet();
  });

  /* ------------------------------------------------- market filter sheet */

  var mList = document.getElementById('ev-market-list');
  var mSearch = document.getElementById('ev-market-search');
  var mTrigger = document.getElementById('ev-market-trigger');

  function renderMarketList(q){
    if (!mList) return;
    q = (q || '').trim().toLowerCase();
    var hits = countries.filter(function(m){
      return !q || m.name.toLowerCase().indexOf(q) !== -1
        || (m.brand || '').toLowerCase().indexOf(q) !== -1
        || (m.place || '').toLowerCase().indexOf(q) !== -1
        || (m.provider || '').toLowerCase().indexOf(q) !== -1
        || (m.region || '').toLowerCase().indexOf(q) !== -1;
    });
    var html = '';
    // "All markets" is the reset, so it only belongs in an unfiltered list.
    if (!q) {
      html += '<button type="button" class="app-home-country-option app-home-country-option--all" role="option" aria-selected="' +
        (pickedCount === 0) + '" data-pick="">' +
        '<span class="app-home-country-option-flag app-home-country-option-flag--globe" aria-hidden="true">' + GLOBE + '</span>' +
        '<span class="app-home-country-option-label">All markets</span></button>';
    }
    if (hits.length) {
      hits.forEach(function(m){
        html += '<button type="button" class="app-home-country-option" role="option" aria-selected="' +
          (picked[m.slug] === true) + '" data-pick="' + m.slug + '">' +
          flagSpan(m, 'app-home-country-option-flag') +
          '<span class="app-home-country-option-label">' + m.name + '</span></button>';
      });
    }
    if (!hits.length) html += '<p class="ev-empty">No markets match that search.</p>';
    mList.innerHTML = html;
  }

  /* The dashboard's trigger states, one for one: globe when nothing is picked,
     the market's own flag when exactly one is, globe and a count beyond that. */
  function syncMarketTrigger(){
    var icon = document.getElementById('ev-market-icon');
    var label = document.getElementById('ev-market-label');
    if (!mTrigger || !icon || !label) return;
    var only = null;
    if (pickedCount === 1) {
      for (var i = 0; i < countries.length; i++) if (picked[countries[i].slug]) { only = countries[i]; break; }
    }
    if (pickedCount === 0) {
      icon.className = 'app-home-country-trigger-icon';
      icon.innerHTML = GLOBE;
      label.textContent = 'All markets';
    } else if (only) {
      if (only.iso) { icon.className = 'app-home-country-trigger-icon fi fi-' + only.iso; icon.innerHTML = ''; }
      else { icon.className = 'app-home-country-trigger-icon'; icon.innerHTML = GLOBE; }
      label.textContent = only.name;
    } else {
      // Exactly one region's worth and nothing else? Name it — "Europe" tells
      // you what you are looking at in a way "38 markets" never does.
      var whole = null;
      for (var j = 0; j < regions.length; j++) {
        if (regionFullyPicked(regions[j].slug) && regionMarkets(regions[j].slug).length === pickedCount) {
          whole = regions[j];
          break;
        }
      }
      icon.className = 'app-home-country-trigger-icon';
      icon.innerHTML = GLOBE;
      label.textContent = whole ? whole.name : pickedCount + ' markets';
    }
    mTrigger.classList.toggle('app-home-country-tabs-trigger--filtered', pickedCount > 0);
    mTrigger.classList.toggle('is-multi', pickedCount > 1);
    mTrigger.setAttribute('aria-label', 'Filter by market, ' + label.textContent.toLowerCase());
  }

  function setPicked(slug, on){
    if (on && !picked[slug]) { picked[slug] = true; pickedCount++; }
    else if (!on && picked[slug]) { delete picked[slug]; pickedCount--; }
  }

  if (mList) mList.addEventListener('click', function(e){
    var g = e.target.closest('[data-pick-region]');
    if (g) {
      var gs = g.getAttribute('data-pick-region');
      // Already all in? Then the tap means "drop this region", not "re-add it".
      var on = !regionFullyPicked(gs);
      regionMarkets(gs).forEach(function(m){ setPicked(m.slug, on); });
    } else {
      var b = e.target.closest('[data-pick]');
      if (!b) return;
      var slug = b.getAttribute('data-pick');
      if (!slug) { picked = {}; pickedCount = 0; }
      else setPicked(slug, !picked[slug]);
    }
    renderMarketList(mSearch ? mSearch.value : '');
    syncMarketTrigger();
    apply();
  });
  if (mSearch) mSearch.addEventListener('input', function(){ renderMarketList(mSearch.value); });
  if (mTrigger) mTrigger.addEventListener('click', function(e){
    e.stopPropagation();
    renderMarketList('');
    if (mSearch) mSearch.value = '';
    showSheet('ev-market-sheet','ev-market-trigger','ev-market-search');
  });

  /* -------------------------------------------------------- search sheet */

  var sList = document.getElementById('ev-search-list');
  var sSearch = document.getElementById('ev-search');
  var sHead = document.getElementById('ev-search-head');
  var sEmpty = document.getElementById('ev-search-empty');

  function renderSearchList(q){
    if (!sList) return;
    q = (q || '').trim().toLowerCase();
    var hits = markets.filter(function(m){
      return !q || m.name.toLowerCase().indexOf(q) !== -1
        || (m.brand || '').toLowerCase().indexOf(q) !== -1
        || (m.place || '').toLowerCase().indexOf(q) !== -1
        || (m.provider || '').toLowerCase().indexOf(q) !== -1
        || (m.region || '').toLowerCase().indexOf(q) !== -1;
    });
    sList.innerHTML = hits.map(function(m){
      var open = m.rowId
        ? 'button type="button" class="app-home-search-suggest-item" role="listitem" data-ev-open="' + m.rowId + '" aria-haspopup="dialog" aria-controls="ev-market-detail"'
        : 'span class="app-home-search-suggest-item" role="listitem"';
      var close = m.rowId ? 'button' : 'span';
      return '<' + open + '>' +
        '<div class="app-home-search-suggest-item-main">' +
          flagSpan(m, 'app-home-flag') +
          '<div class="app-home-search-suggest-text">' +
            '<div class="app-home-region-label">' +
              '<span class="app-home-region-country">' + (m.brand || m.provider) + '</span>' +
              '<span class="app-home-region-place-row"><span class="app-home-region-place">' +
                rowSublineJs(m.place || m.name, m.cls) +
              '</span></span>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</' + close + '>';
    }).join('');
    if (sHead) sHead.textContent = q ? hits.length + (hits.length === 1 ? ' market' : ' markets') : 'All markets';
    if (sEmpty) sEmpty.hidden = hits.length !== 0;
  }

  var searchBtn = document.getElementById('ev-search-btn');
  if (searchBtn) searchBtn.addEventListener('click', function(e){
    e.stopPropagation();
    renderSearchList('');
    if (sSearch) sSearch.value = '';
    showSheet('ev-search-sheet','ev-search-btn','ev-search');
  });
  if (sSearch) sSearch.addEventListener('input', function(){ renderSearchList(sSearch.value); });

  /* ---------------------------------------------------------- sort sheet */

  var sortTrigger = document.getElementById('ev-sort-trigger');
  var sortList = document.getElementById('ev-sort-list');
  if (sortTrigger) sortTrigger.addEventListener('click', function(e){
    e.stopPropagation();
    showSheet('ev-sort-sheet','ev-sort-trigger');
  });
  if (sortList) sortList.addEventListener('click', function(e){
    var b = e.target.closest('[data-sortopt]');
    if (!b) return;
    // Always land on the column's own default, never toggle out from under it.
    sortCol = null;
    sort(b.getAttribute('data-sortopt')); // markSort() ticks the option
    closeSheet();
  });

  /* ------------------------------------------------------------- near you */

  /* Located the way the dashboard locates you: IP geo from /api/v1/geo, which
     reads Vercel's edge headers. Deliberately not navigator.geolocation — a
     permission prompt on load to reorder a table nobody asked to reorder is a
     bad trade, and the dashboard doesn't make it either.

     Country first; in Malaysia, the local utility if geo can name it.
     Tenaga Nasional, SESB and Sarawak Energy do not share a grid, so a KL
     visitor should not be shown a Kuching tariff. Ambiguous geo keeps every
     Malaysian utility rather than guessing. */
  var nearIso = '';
  var nearElectricity = '';

  function providerMatchesElectricity(provider, region) {
    if (!region) return true;
    var p = String(provider || '').toLowerCase();
    if (region === 'Semenanjung') return /tenaga|peninsular/.test(p);
    if (region === 'Sabah') return /sabah/.test(p);
    if (region === 'Sarawak') return /sarawak/.test(p);
    return true;
  }

  function nearRow(m, idx){
    var open = m.rowId
      ? 'button type="button" class="ev-trow-link" data-ev-open="' + m.rowId + '" aria-haspopup="dialog" aria-controls="ev-market-detail"'
      : 'a class="ev-trow-link" href="/electricity/' + m.slug + '"';
    var close = m.rowId ? 'button' : 'a';
    return '<tr class="app-home-row ev-trow app-home-near-table-row">' +
      '<td class="app-home-td app-home-td--rank">' + (idx + 1) + '</td>' +
      '<td class="app-home-td app-home-td--name">' +
        '<' + open + '>' +
          '<div class="app-home-region-cell">' +
            flagSpan(m, 'app-home-flag') +
            '<div class="app-home-search-suggest-text app-home-near-table-text">' +
              '<div class="app-home-region-label">' +
                '<span class="app-home-region-country">' + (m.brand || m.provider) + '</span>' +
                '<span class="app-home-region-place-row"><span class="app-home-region-place">' +
                  rowSublineJs(m.place || m.name, m.cls) +
                '</span></span>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</' + close + '>' +
      '</td>' +
      '<td class="app-home-td app-home-td--price">' + m.kwhHtml + '</td>' +
      '<td class="app-home-td app-home-td--chg">' + (m.chgHtml || '') + '</td>' +
    '</tr>';
  }

  function renderNear(iso, electricityRegion){
    var section = document.getElementById('ev-near-section');
    var body = document.getElementById('ev-near-body');
    var title = document.getElementById('ev-near-title');
    if (!section || !body || !title) return;
    var mine = [];
    for (var i = 0; i < markets.length; i++) {
      if (markets[i].iso === iso) mine.push(markets[i]);
    }
    // No household rate for where they are: nothing here is "near you".
    if (!mine.length) return;
    var local = mine.filter(function(m){ return providerMatchesElectricity(m.provider, electricityRegion); });
    if (!local.length) local = mine;
    /* Do not re-filter by Household/Business/Industrial — those tabs only
       narrow the main table. Near You stays on the geo-picked utility's rows. */
    // Same as fuel Near You: cheapest first so the # column is a real ranking.
    local = local.slice().sort(function(a, b){
      var av = a.kwhUsd, bv = b.kwhUsd;
      if (av === bv) return 0;
      if (!(av < Infinity) && !(bv < Infinity)) return 0;
      if (!(av < Infinity)) return 1;
      if (!(bv < Infinity)) return -1;
      return av - bv;
    });
    var html = '';
    for (var j = 0; j < local.length; j++) html += nearRow(local[j], j);
    body.innerHTML = html;
    title.textContent = mine[0].name;
    section.hidden = false;
    section.removeAttribute('aria-hidden');
    paintPrices();
  }

  /* Open on the reader's own market when we publish it.
     
     Deliberately conditional. Preselecting a country we do not carry would show
     an empty table to someone who had chosen nothing, which is worse than the
     full list — so a reader in a market we have no tariff for keeps All markets.
     It also yields to any choice already made: geo resolves asynchronously, and
     a reader who picked a market in the meantime should not have it overwritten
     from under them. */
  function preselectOwnMarket(iso){
    if (pickedCount !== 0) return;
    var mine = null;
    for (var i = 0; i < countries.length; i++) {
      if ((countries[i].iso || '').toLowerCase() === iso) { mine = countries[i]; break; }
    }
    if (!mine) return;
    setPicked(mine.slug, true);
    renderMarketList(mSearch ? mSearch.value : '');
    syncMarketTrigger();
    apply();
  }

  try {
    fetch('/api/v1/geo', { headers: { accept: 'application/json' } })
      .then(function(r){ return r && r.ok ? r.json() : null; })
      .then(function(g){
        var iso = g && g.country_code ? String(g.country_code).toLowerCase() : '';
        if (!iso) return;
        nearIso = iso;
        nearElectricity = (g && g.my_electricity) ? String(g.my_electricity) : '';
        renderNear(nearIso, nearElectricity);
        preselectOwnMarket(iso);
      })
      .catch(function(){ /* no geo, no section — never an error state */ });
  } catch (_) {}

  /* The default tab is rendered active, so narrow the table to match it. */
  apply();

  function paintPricesAndDetail() {
    paintPrices();
    refreshOpenDetailCurrency();
  }
  paintPricesAndDetail();
  window.addEventListener('pageshow', paintPricesAndDetail);
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) paintPricesAndDetail(); });
  window.addEventListener('focus', paintPricesAndDetail);
  window.addEventListener('storage', function(e){
    if (!e.key || e.key === 'ppx:currency' || e.key === 'app_highlight_usd') paintPricesAndDetail();
  });
  try {
    var bootMarket = new URLSearchParams(window.location.search || '').get('market');
    if (bootMarket) openMarketDetail(bootMarket, { fromHistory: true });
  } catch (_) {}
})();
</script>`;
}

export { formatKwh, pct1mFromPoints, freshnessDays, freshnessHtml, pctCellHtml };
