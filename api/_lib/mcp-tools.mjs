/**
 * PetrolPrice MCP tools — pure, dependency-free tool definitions shared by the
 * MCP server (`api/mcp.js`) and its test (`scripts/mcp-tools.test.mjs`).
 *
 * Each tool is `{ name, title, description, inputSchema, annotations, handler }`.
 * `handler(args, ctx)` returns an MCP tool result: `{ content: [...], structuredContent }`
 * (or `{ isError: true, content }`). No SDK/Zod here so it runs under plain `node`.
 *
 * Design notes:
 * - Tools wrap the public v1 JSON API (the same contract as /openapi.json). We call
 *   over HTTPS with a dedicated User-Agent so the traffic is identifiable (and can be
 *   excluded from the API's anonymous-shadow counters — see CLAUDE.md / api-auth).
 * - Two of those HTTPS hops are avoidable and are short-circuited (see `resolveMarketCode`
 *   and `recordFromBundle`). This server runs on Node in a single region, so every
 *   `apiGet` leaves the datacentre, re-enters through the CDN, and wakes a second Edge
 *   function that reads the very KV bundle we can read ourselves. Measured from Singapore
 *   the MCP endpoint's p50 was 417 ms against 160 ms for `/api/v1/prices` direct, and a
 *   name lookup like "United Kingdom" cost *two* such hops. The short-circuits are only
 *   ever taken where the v1 route would have added nothing — never where it meters.
 * - `ctx.apiKey` or `ctx.oauthToken` is the caller's own credential, forwarded verbatim
 *   on every upstream call. Entitlement therefore lives in exactly one place —
 *   `/api/v1/history` decides depth from the tier on that credential. This server is a
 *   thin proxy and never decides for itself what a customer is allowed to see;
 *   duplicating that logic here would be a second source of truth to drift.
 * - Prices are **per litre in each market's own currency** and are never converted, so
 *   nothing here ranks across currencies. `compare_fuel_prices` was removed 2026-08-23:
 *   it returned a multi-market list the caller still had to normalise by hand, which is
 *   precisely the work an analyst is paying to avoid — better absent than disappointing.
 *   The replacement is a USD-normalized comparison, deferred to its own piece of work.
 *   Note `/api/v1/brent` already carries dated per-currency FX series, so the blocker is
 *   no longer "we have no FX" — it is deciding how to expose it.
 * - Every price result surfaces `updated_at`; readings are irregular, so the model must
 *   be able to tell the user how fresh a number is.
 */

import {
  COUNTRIES,
  COUNTRIES_BY_ISO2,
  snapshotFromSheetCsv,
  snapshotFromMyJson,
  publicCountryRecord,
} from './v1-common.js';
import { kvGetBundle } from './bundle-kv.js';
import { kvReady } from './kv-rest.js';
import { isUsableSheetCsv } from './bundle-quality.js';

const BASE = process.env.PPX_MCP_BASE || 'https://petrolprice.xyz';
const UA = 'petrolprice-mcp/1.0 (+https://petrolprice.xyz)';

/** Human labels for the API's grade codes. */
const GRADE_LABELS = {
  RON95: 'Regular unleaded (RON95)',
  RON97: 'Premium unleaded (RON97)',
  RON98: 'Premium unleaded (RON98)',
  diesel: 'Diesel',
  diesel_plus: 'Premium diesel',
  diesel_budi: 'Subsidised diesel (BUDI)',
};
const GRADE_CODES = Object.keys(GRADE_LABELS);

async function apiGet(path, ctx) {
  const headers = { 'User-Agent': UA, Accept: 'application/json' };
  // Act on the caller's behalf, never on our own authority — see the header comment.
  if (ctx && ctx.apiKey) headers['X-API-Key'] = ctx.apiKey;
  else if (ctx && ctx.oauthToken) headers.Authorization = `Bearer ${ctx.oauthToken}`;
  const res = await fetch(BASE + path, { headers });
  if (res.status === 404) return { notFound: true };
  if (!res.ok) throw new Error(`upstream ${res.status} for ${path}`);
  return { data: await res.json() };
}

function textResult(text, structuredContent) {
  const out = { content: [{ type: 'text', text }] };
  if (structuredContent !== undefined) out.structuredContent = structuredContent;
  return out;
}

function errorResult(text) {
  return { isError: true, content: [{ type: 'text', text }] };
}

/**
 * The registry, built from the same `COUNTRIES` constant `/api/v1/countries` maps over.
 *
 * That route is static — no auth, no KV, no network — so fetching it over HTTPS bought us
 * nothing but a round trip. Reading the module directly also removes the cache this used
 * to need: the previous `let _registry` was module-scoped, so on a warm lambda it survived
 * *across* invocations rather than "within a single invocation" as its comment claimed,
 * and it had no expiry — a renamed market would have been served stale until the next cold
 * start. A build-time constant cannot go stale.
 */
const REGISTRY = COUNTRIES.map((c) => ({
  country: c.name,
  country_code: c.iso2,
  currency: c.currency,
}));

/** Resolve a user-supplied market (ISO alpha-2 code or country name) to a code. */
function resolveMarketCode(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
  const lc = raw.toLowerCase();
  const exact = REGISTRY.find((c) => c.country.toLowerCase() === lc);
  if (exact) return exact.country_code;
  const partial = REGISTRY.find((c) => c.country.toLowerCase().includes(lc));
  return partial ? partial.country_code : null;
}

/**
 * May this request read the price bundle straight out of KV instead of calling
 * `/api/v1/prices`?
 *
 * Only for OAuth callers, and the reason is billing, not taste. `authenticateRequest`
 * meters every `pp_live_…` request into `apiusage:<customer>:<month>` and 429s the account
 * over its allowance (api-auth.js:333, :353). Short-circuiting a keyed call would spend a
 * customer's quota without counting it and let them past their cap — a revenue bug wearing
 * a performance costume. The OAuth branch returns at api-auth.js:297 *before* that counter,
 * and every check it makes (token valid, tier includes MCP) `authenticateMcp` has already
 * made, so for those callers the v1 round trip is provably pure overhead.
 */
function canReadBundleDirect(ctx) {
  return Boolean(ctx && ctx.oauthToken && !ctx.apiKey && kvReady());
}

/**
 * Warm-lambda cache for the price bundle. Deliberately short: `prices:all` is written with
 * a 3h TTL and refreshed intraday, so a long-lived copy would re-introduce exactly the
 * staleness the old registry cache suffered. 60s is enough to serve a burst of tool calls
 * in one conversation from a single KV read.
 */
const BUNDLE_TTL_MS = 60_000;
let _bundle = null;

async function loadPriceBundle() {
  if (_bundle && Date.now() - _bundle.at < BUNDLE_TTL_MS) return _bundle.value;
  let value = null;
  try {
    const fresh = await kvGetBundle('prices:all');
    if (fresh && fresh.sheets) value = fresh;
    else {
      const last = await kvGetBundle('prices:all:last');
      if (last && last.sheets) value = last;
    }
  } catch (_) {
    value = null;
  }
  _bundle = { at: Date.now(), value };
  return value;
}

/**
 * Build the same public record `/api/v1/prices?country=XX` would return, from the bundle.
 * Mirrors `snapshotFromBundle` in api/v1/prices.js. Returns null whenever the bundle can't
 * answer, which puts the caller back on the HTTP path rather than inventing a result.
 */
async function recordFromBundle(country) {
  const bundle = await loadPriceBundle();
  if (!bundle) return null;
  try {
    let snap = null;
    if (country.source === 'my-fuel') {
      if (typeof bundle.my !== 'string' || bundle.my.trim().length < 20) return null;
      snap = snapshotFromMyJson(country, JSON.parse(bundle.my));
    } else if (country.source === 'sheet') {
      const csv = bundle.sheets[country.sheet];
      if (!isUsableSheetCsv(csv)) return null;
      snap = snapshotFromSheetCsv(country, csv);
    }
    if (!snap || !snap.prices) return null;
    return publicCountryRecord(country, snap);
  } catch (_) {
    return null;
  }
}

function formatPricesLine(rec) {
  const prices = rec.prices || {};
  const parts = Object.keys(prices).map((code) => {
    const label = GRADE_LABELS[code] || code;
    return `${label}: ${prices[code]} ${rec.currency}/L`;
  });
  return parts.join(', ');
}

/** Narrate one public price record — shared by the KV fast path and the HTTP fallback. */
function renderPriceRecord(rec) {
  if (rec.error || !rec.prices) {
    return textResult(
      `Prices for ${rec.country} are temporarily unavailable (${rec.error || 'no data'}).`,
      rec,
    );
  }
  const text =
    `${rec.country} (${rec.currency}), published ${rec.updated_at}: ${formatPricesLine(rec)}. ` +
    'Prices are per litre in the local currency.';
  return textResult(text, rec);
}

/* ------------------------------- Tools --------------------------------- */

const getFuelPrices = {
  name: 'get_fuel_prices',
  title: 'Get fuel prices for a market',
  description:
    'Current retail petrol and diesel prices for one market, per litre in that ' +
    "market's own currency, with the date the prices were published. Accepts an " +
    'ISO 3166-1 alpha-2 country code (e.g. "GB") or a country name (e.g. "United Kingdom").',
  inputSchema: {
    type: 'object',
    properties: {
      market: {
        type: 'string',
        description: 'ISO 3166-1 alpha-2 code or country name, e.g. "GB" or "United Kingdom".',
      },
    },
    required: ['market'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const code = resolveMarketCode(args && args.market);
    if (!code) {
      return errorResult(
        `Could not recognise the market "${args && args.market}". ` +
          'Use list_fuel_markets to see supported markets and their codes.',
      );
    }
    // The registry is the same one `/api/v1/prices` 404s against, so an unknown code can be
    // refused here instead of buying a round trip to be told the same thing.
    const country = COUNTRIES_BY_ISO2[code];
    if (!country) {
      return errorResult(
        `"${code}" is not a market this API serves. Use list_fuel_markets for the supported list.`,
      );
    }

    if (canReadBundleDirect(ctx)) {
      const direct = await recordFromBundle(country);
      if (direct) return renderPriceRecord(direct);
      // Bundle missing this market (or KV had nothing): fall through to the fan-out the
      // v1 route does for exactly this case, rather than reporting a market as dead.
    }

    const { data, notFound } = await apiGet(`/api/v1/prices?country=${encodeURIComponent(code)}`, ctx);
    if (notFound) {
      return errorResult(
        `"${code}" is not a market this API serves. Use list_fuel_markets for the supported list.`,
      );
    }
    const rec = data && data.data && data.data[0];
    if (!rec) return errorResult(`No data returned for ${code}.`);
    return renderPriceRecord(rec);
  },
};

const listFuelMarkets = {
  name: 'list_fuel_markets',
  title: 'List supported markets',
  description:
    'The full registry of markets the API serves, each with its display name, ISO ' +
    '3166-1 alpha-2 code, and the ISO 4217 currency its prices are reported in. Use this ' +
    'to resolve a country name to a code before calling get_fuel_prices.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, openWorldHint: true },
  async handler() {
    const sample = REGISTRY.slice(0, 8).map((c) => `${c.country} (${c.country_code})`).join(', ');
    return textResult(
      `${REGISTRY.length} markets supported. For example: ${sample}…`,
      { count: REGISTRY.length, markets: REGISTRY },
    );
  },
};

const getBrentCrude = {
  name: 'get_brent_crude',
  title: 'Get Brent crude oil price',
  description:
    'Latest Brent crude oil price (USD per barrel) and its recent trend. Useful ' +
    'context for why pump prices are moving.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, openWorldHint: true },
  async handler(_args, ctx) {
    const { data } = await apiGet('/api/v1/brent', ctx);
    const series = (data && data.series) || [];
    const latest = series[series.length - 1];
    const recent = series.slice(-30);
    const latestUsd = latest ? latest[1] : null;
    const text = latest
      ? `Brent crude is $${latestUsd}/bbl as of ${latest[0]} (source: ${data.source}${data.stale ? ', cached' : ''}).`
      : 'Brent crude price is temporarily unavailable.';
    return textResult(text, {
      updated_at: data && data.updated_at,
      source: data && data.source,
      stale: !!(data && data.stale),
      latest_usd_per_bbl: latestUsd,
      latest_date: latest ? latest[0] : null,
      series_recent: recent,
    });
  },
};

/**
 * The depth lever. Starter reaches back 3 years, Pro the full archive (~10).
 *
 * We do not gate here — the key is forwarded and `/api/v1/history` clips the window to
 * the tier's entitlement, returning `history_days_granted` so we can tell the model what
 * it actually got. An empty series with a `notice` is the "no entitlement" shape, not an
 * error: the agent should relay the upgrade path rather than report a failure.
 */
const getPriceHistory = {
  name: 'get_price_history',
  title: 'Get historical fuel prices for a market',
  description:
    'Historical retail petrol and diesel price series for one market, per litre in that ' +
    "market's own currency. Returns [date, price] pairs per grade. Depth depends on the " +
    'plan on your credential: Starter reaches back 3 years, Pro reaches the full archive ' +
    '(most markets begin 2016). Use this for trends, seasonality, and before/after ' +
    'comparisons — get_fuel_prices only returns today.',
  inputSchema: {
    type: 'object',
    properties: {
      market: {
        type: 'string',
        description: 'ISO 3166-1 alpha-2 code or country name, e.g. "GB" or "United Kingdom".',
      },
      grade: {
        type: 'string',
        enum: GRADE_CODES,
        description: 'Fuel grade code. Omit to return every grade this market publishes.',
      },
      from: { type: 'string', description: 'Start date, YYYY-MM-DD. Clipped to your plan depth.' },
      to: { type: 'string', description: 'End date, YYYY-MM-DD. Defaults to today.' },
    },
    required: ['market'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const code = resolveMarketCode(args && args.market);
    if (!code) {
      return errorResult(
        `Could not recognise the market "${args && args.market}". ` +
          'Use list_fuel_markets to see supported markets and their codes.',
      );
    }
    if (!COUNTRIES_BY_ISO2[code]) {
      return errorResult(
        `"${code}" is not a market this API serves. Use list_fuel_markets for the supported list.`,
      );
    }
    // Depth entitlement stays in `/api/v1/history` — see the header note. Only the market
    // lookup is short-circuited here; the credential still decides what comes back.
    const qs = new URLSearchParams({ country: code });
    if (args && args.grade) qs.set('grade', args.grade);
    if (args && args.from) qs.set('from', args.from);
    if (args && args.to) qs.set('to', args.to);

    const { data, notFound } = await apiGet(`/api/v1/history?${qs}`, ctx);
    if (notFound) {
      return errorResult(
        `"${code}" is not a market this API serves. Use list_fuel_markets for the supported list.`,
      );
    }
    if (!data) return errorResult(`No history returned for ${code}.`);

    const series = data.series || {};
    const counts = Object.keys(series).map((g) => [g, series[g].length]);
    const total = counts.reduce((n, [, c]) => n + c, 0);

    if (total === 0) {
      // Either no entitlement, or the market genuinely has no series via the API.
      return textResult(data.notice || `No historical series is available for ${data.country}.`, data);
    }

    const granted = data.history_days_granted;
    const depth =
      granted == null ? 'the full archive' : `${Math.round(granted / 365)} years (your plan's depth)`;
    const perGrade = counts
      .filter(([, c]) => c > 0)
      .map(([g, c]) => `${GRADE_LABELS[g] || g}: ${c} readings`)
      .join(', ');
    const text =
      `${data.country} (${data.currency}) — ${data.from} to ${data.to}, covering ${depth}. ` +
      `${perGrade}. Prices are per litre in the local currency.`;
    return textResult(text, data);
  },
};

export const TOOLS = [getFuelPrices, listFuelMarkets, getPriceHistory, getBrentCrude];

/** For tests: drop the warm-lambda price-bundle cache. The registry is a constant now. */
export function _resetCaches() {
  _bundle = null;
}
