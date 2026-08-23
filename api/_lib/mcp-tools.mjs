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
 * - `ctx.apiKey` is the **caller's own** key, forwarded verbatim on every upstream call.
 *   Entitlement therefore lives in exactly one place — `/api/v1/history` decides depth
 *   from the tier on that key. This server is a thin proxy and never decides for itself
 *   what a customer is allowed to see; duplicating that logic here would be a second
 *   source of truth to drift out of sync with the first.
 * - Prices are **per litre in each market's own currency**. There is no global FX in
 *   the API, so we never rank prices across different currencies (that would be wrong).
 *   A USD-normalized "cheapest markets worldwide" tool is deliberately deferred until a
 *   normalization endpoint exists.
 * - Every price result surfaces `updated_at`; readings are irregular, so the model must
 *   be able to tell the user how fresh a number is.
 */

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

/** Cache the registry within a single invocation to avoid re-fetching. */
let _registry = null;
async function loadRegistry(ctx) {
  if (_registry) return _registry;
  const { data } = await apiGet('/api/v1/countries', ctx);
  _registry = (data && data.data) || [];
  return _registry;
}

/** Resolve a user-supplied market (ISO alpha-2 code or country name) to a code. */
async function resolveMarketCode(input, ctx) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
  const registry = await loadRegistry(ctx);
  const lc = raw.toLowerCase();
  const exact = registry.find((c) => c.country.toLowerCase() === lc);
  if (exact) return exact.country_code;
  const partial = registry.find((c) => c.country.toLowerCase().includes(lc));
  return partial ? partial.country_code : null;
}

function formatPricesLine(rec) {
  const prices = rec.prices || {};
  const parts = Object.keys(prices).map((code) => {
    const label = GRADE_LABELS[code] || code;
    return `${label}: ${prices[code]} ${rec.currency}/L`;
  });
  return parts.join(', ');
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
    const code = await resolveMarketCode(args && args.market, ctx);
    if (!code) {
      return errorResult(
        `Could not recognise the market "${args && args.market}". ` +
          'Use list_fuel_markets to see supported markets and their codes.',
      );
    }
    const { data, notFound } = await apiGet(`/api/v1/prices?country=${encodeURIComponent(code)}`, ctx);
    if (notFound) {
      return errorResult(
        `"${code}" is not a market this API serves. Use list_fuel_markets for the supported list.`,
      );
    }
    const rec = data && data.data && data.data[0];
    if (!rec) return errorResult(`No data returned for ${code}.`);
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
  async handler(_args, ctx) {
    const registry = await loadRegistry(ctx);
    const sample = registry.slice(0, 8).map((c) => `${c.country} (${c.country_code})`).join(', ');
    return textResult(
      `${registry.length} markets supported. For example: ${sample}…`,
      { count: registry.length, markets: registry },
    );
  },
};

const compareFuelPrices = {
  name: 'compare_fuel_prices',
  title: 'Compare a fuel grade across markets',
  description:
    'Compare one fuel grade across several markets. IMPORTANT: each price is in that ' +
    "market's own currency and prices are NOT converted to a common currency, so only " +
    'rank or subtract values that share a currency. Grades: RON95 (regular), RON97 ' +
    '(premium), diesel, diesel_plus, diesel_budi.',
  inputSchema: {
    type: 'object',
    properties: {
      markets: {
        type: 'array',
        items: { type: 'string' },
        minItems: 2,
        description: 'Markets to compare, as ISO alpha-2 codes or country names.',
      },
      grade: {
        type: 'string',
        enum: GRADE_CODES,
        description: 'Fuel grade code. Defaults to RON95 (regular unleaded).',
      },
    },
    required: ['markets'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const grade = (args && args.grade) || 'RON95';
    const wanted = Array.isArray(args && args.markets) ? args.markets : [];
    if (wanted.length < 2) return errorResult('Provide at least two markets to compare.');

    const { data } = await apiGet('/api/v1/prices', ctx);
    const byCode = new Map();
    for (const rec of (data && data.data) || []) byCode.set(rec.country_code, rec);

    const results = [];
    for (const m of wanted) {
      const code = await resolveMarketCode(m, ctx);
      const rec = code && byCode.get(code);
      if (!rec) {
        results.push({ input: m, error: 'unknown market' });
        continue;
      }
      const price = rec.prices ? rec.prices[grade] : undefined;
      results.push({
        country: rec.country,
        country_code: rec.country_code,
        currency: rec.currency,
        grade,
        price: price === undefined ? null : price,
        updated_at: rec.updated_at || null,
        ...(price === undefined ? { note: `no ${grade} price for this market` } : {}),
      });
    }

    const lines = results.map((r) =>
      r.error
        ? `- ${r.input}: ${r.error}`
        : `- ${r.country}: ${r.price == null ? 'n/a' : r.price + ' ' + r.currency + '/L'}${r.updated_at ? ` (${r.updated_at})` : ''}`,
    );
    const text =
      `${GRADE_LABELS[grade] || grade} by market — each in its own currency, not ` +
      `converted, so do not rank across different currencies:\n${lines.join('\n')}`;
    return textResult(text, { grade, results });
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
 * The paid depth lever. Starter reaches back 3 years, Pro the full archive (~10).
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
    'plan on your API key: Starter reaches back 3 years, Pro reaches the full archive ' +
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
    const code = await resolveMarketCode(args && args.market, ctx);
    if (!code) {
      return errorResult(
        `Could not recognise the market "${args && args.market}". ` +
          'Use list_fuel_markets to see supported markets and their codes.',
      );
    }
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

export const TOOLS = [getFuelPrices, listFuelMarkets, compareFuelPrices, getPriceHistory, getBrentCrude];

/** For tests: reset the per-invocation registry cache. */
export function _resetRegistryCache() {
  _registry = null;
}
