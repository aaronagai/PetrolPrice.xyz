import { kvReady } from './_lib/kv-rest.js';
import { kvGetBundle, kvSetBundle } from './_lib/bundle-kv.js';
import { bundleSheetQuality } from './_lib/bundle-quality.js';
import {
  ELECTRICITY_KV_KEY,
  ELECTRICITY_KV_LAST_KEY,
  ELECTRICITY_QUALITY_POLICY,
  electricityBundleMayReplace,
  electricityBundleReadable,
  electricityBundleTabs,
  fetchElectricityBundlePayload,
  mergeElectricityBundles,
} from './_lib/electricity-sheet.js';

/**
 * The electricity bundle: every tab of the EV workbook as raw CSV, in one JSON
 * blob. Served at `/api/electricity-bundle`; the electric twin of
 * `/api/home-bundle`, and structured the same way for the same reasons.
 *
 *   { sheets: { Overview: "<csv>", malaysia: "<csv>", … },
 *     fetchedAt: "<iso8601>", source: "…" }
 *
 * Consumers: `scripts/build-ev-charging.mjs` (which keeps a committed snapshot
 * as its own fallback, so a build never depends on this being up).
 */
export const config = {
  runtime: 'edge',
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

/**
 * Longer than the fuel bundle's 3h edge freshness, because the underlying data
 * moves on a different clock: Eurostat publishes twice a year, GPP quarterly,
 * an operator when it announces. A six-hour `s-maxage` still surfaces a sheet
 * edit the same day, and the week-long SWR means no reader ever waits on the
 * fan-out. `max-age` is stated for the browser because Vercel consumes
 * `s-maxage` and forwards a bare `public` (see home-bundle.js).
 */
const SUCCESS_CACHE = 'public, max-age=900, s-maxage=21600, stale-while-revalidate=604800';

function quality(bundle) {
  return bundleSheetQuality(bundle, electricityBundleTabs(bundle), ELECTRICITY_QUALITY_POLICY);
}

function serveable(bundle) {
  return electricityBundleReadable(bundle);
}

function jsonBundleResponse(bundle, extraHeaders) {
  return new Response(JSON.stringify(bundle), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': SUCCESS_CACHE,
      'Vary': 'Accept-Encoding',
      'X-PetrolPrice-Proxy': 'electricity-bundle',
      'X-PetrolPrice-KV': kvReady() ? 'configured' : 'unconfigured',
      ...extraHeaders,
      ...corsHeaders(),
    },
  });
}

function serveBundle(req, bundle, proxyTag) {
  const q = quality(bundle);
  const headers = {
    'X-PetrolPrice-Proxy': proxyTag,
    'X-PetrolPrice-Bundle-Filled': `${q.filled}/${q.total}`,
    'X-PetrolPrice-Fetched-At': String(bundle.fetchedAt || ''),
  };
  if (req.method === 'HEAD') {
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': SUCCESS_CACHE,
        'Vary': 'Accept-Encoding',
        ...headers,
        ...corsHeaders(),
      },
    });
  }
  return jsonBundleResponse(bundle, headers);
}

async function loadServeableKvBundle(key) {
  try {
    const cached = await kvGetBundle(key);
    if (!cached || !serveable(cached)) return null;
    return cached;
  } catch (_) {
    return null;
  }
}

async function storeBundleIfImproved(bundle) {
  try {
    const last = await kvGetBundle(ELECTRICITY_KV_LAST_KEY);
    const merged = mergeElectricityBundles(bundle, last);
    if (!electricityBundleMayReplace(merged, last)) return false;
    await kvSetBundle(ELECTRICITY_KV_KEY, merged, { ex: 3 * 60 * 60 });
    await kvSetBundle(ELECTRICITY_KV_LAST_KEY, merged);
    return true;
  } catch (_) {
    return false;
  }
}

async function refreshKvBundleInBackground() {
  try {
    await storeBundleIfImproved(
      await fetchElectricityBundlePayload({ source: 'electricity-bundle/background' }),
    );
  } catch (_) {
    // Best-effort; the cron remains the primary refresher.
  }
}

function errorResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      ...corsHeaders(),
    },
  });
}

export default async function handler(req, ctx) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return errorResponse(405, { error: 'Method not allowed' });
  }

  const fresh = await loadServeableKvBundle(ELECTRICITY_KV_KEY);
  if (fresh) return serveBundle(req, fresh, 'electricity-bundle-kv');

  /* Fresh key lapsed (or the cron missed a beat): serve last-known-good at once
     and rebuild behind the response rather than making the caller wait on a
     ~138-tab fan-out. */
  const last = await loadServeableKvBundle(ELECTRICITY_KV_LAST_KEY);
  if (last) {
    const refresh = refreshKvBundleInBackground();
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(refresh);
    return serveBundle(req, last, 'electricity-bundle-kv-last');
  }

  let bundle;
  try {
    bundle = await fetchElectricityBundlePayload({ source: 'electricity-bundle' });
    await storeBundleIfImproved(bundle);
  } catch (_) {
    return errorResponse(502, { error: 'Upstream electricity bundle fetch failed' });
  }

  /* The gate that stops this feature from ever blanking the page: a bundle we
     would not store is a bundle we will not serve. A caller that gets a 502
     here falls back to its own snapshot, which is a stale page — a served
     empty bundle would be a page of dashes presented as current prices. */
  if (!serveable(bundle)) {
    const q = quality(bundle);
    return errorResponse(502, {
      error: 'Incomplete bundle from upstream',
      filled: q.filled,
      total: q.total,
      emptyTabs: q.emptyTabs.slice(0, 12),
    });
  }

  return serveBundle(req, bundle, 'electricity-bundle-live');
}
