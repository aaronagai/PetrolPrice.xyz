import { MARKET_SLUGS } from './_lib/market-slugs.js';

/**
 * Share link target: `petrolprice.xyz/s/<market-slug>` (see the rewrite in
 * vercel.json). Serves per-market Open Graph tags to link scrapers and bounces
 * people through to the dashboard.
 *
 * Why this exists at all: the dashboard is a static rewrite to one HTML file, so
 * `app.petrolprice.xyz/?market=…` hands every market the same og:image and the
 * same title. Scrapers never run JavaScript, so nothing the app does at runtime
 * can change that. This route is the only place per-market meta can come from.
 *
 * It answers 200 with HTML rather than redirecting: a 3xx would be followed by
 * most scrapers straight to the app's generic tags, which is the exact problem
 * being solved. People are moved on by the meta refresh and the script below.
 *
 * The card image carries no price — see scripts/lib/og-share-card.mjs. The live
 * figure travels in the message text the sharer's device writes.
 */
export const config = { runtime: 'edge' };

const ORIGIN = 'https://petrolprice.xyz';
const APP_ORIGIN = 'https://app.petrolprice.xyz';

/**
 * Answer on whichever host was asked, so staging previews its own card instead
 * of pointing at a production image that won't exist until the branch ships.
 *
 * The host is only trusted when it is ours: `Host` is caller-controlled, and an
 * unchecked one would let a crafted request emit og:image and redirect URLs on
 * someone else's domain. Anything unrecognised falls back to production.
 */
function origins(url) {
  const host = String(url.hostname || '').toLowerCase();
  const mine = host === 'petrolprice.xyz' || host.endsWith('.petrolprice.xyz');
  if (!mine) return { site: ORIGIN, app: APP_ORIGIN };
  return {
    site: `https://${host}`,
    app: host.startsWith('staging.') ? `https://app.${host}` : APP_ORIGIN,
  };
}

const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Where a visitor ends up. `m` is the dashboard's row key (country|region|fuel),
 * which opens that exact market; without one the country page is the honest
 * fallback. Rebuilt from scratch rather than interpolated so a crafted value
 * cannot redirect off-site.
 */
function destination(site, app, slug, rowKey) {
  if (rowKey) return `${app}/?market=${encodeURIComponent(rowKey)}`;
  return `${site}/fuel-prices/${encodeURIComponent(slug)}/`;
}

export default function handler(req) {
  const url = new URL(req.url);
  const { site, app } = origins(url);
  const slug = String(url.searchParams.get('slug') || '').trim().toLowerCase();
  const name = Object.prototype.hasOwnProperty.call(MARKET_SLUGS, slug) ? MARKET_SLUGS[slug] : null;

  /* Unknown slug: send it to the market index rather than rendering a card for
     a market we can't name. */
  if (!name) {
    return new Response(null, {
      status: 302,
      headers: { Location: `${site}/fuel-prices/`, 'Cache-Control': 'public, max-age=300' },
    });
  }

  const rowKey = String(url.searchParams.get('m') || '').slice(0, 120);
  const to = destination(site, app, slug, rowKey);
  const title = `Petrol & diesel prices in ${name} — PetrolPrice`;
  const desc =
    `Live petrol and diesel prices for ${name}, updated daily from official sources. ` +
    `Compare 196 markets, track the 30-day trend, and see what a tank costs.`;
  /* Cache-busted by the mascot art, not by price: these cards are price-free, so
     the only thing that invalidates them is a redesign. */
  const image = `${site}/og/share/${encodeURIComponent(slug)}.png?v=1`;

  return new Response(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}" />
<link rel="canonical" href="${esc(site)}/fuel-prices/${esc(slug)}/" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="PetrolPrice" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:image" content="${esc(image)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:url" content="${esc(site)}/s/${esc(slug)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(desc)}" />
<meta name="twitter:image" content="${esc(image)}" />
<meta name="robots" content="noindex, follow" />
<meta http-equiv="refresh" content="0; url=${esc(to)}" />
</head>
<body>
<p>Opening <a href="${esc(to)}">live fuel prices in ${esc(name)}</a>…</p>
<script>location.replace(${JSON.stringify(to)});</script>
</body>
</html>`, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      /* Scrapers may hold this for days; that is fine because nothing on the page
         moves. The redirect target is derived from the URL, not from live data. */
      'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
    },
  });
}
