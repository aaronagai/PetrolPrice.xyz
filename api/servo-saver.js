/**
 * Vercel Edge serverless proxy for the Victorian Fair Fuel Open Data API
 * (Fair Fuel Open Data API Documentation — Service Victoria, Oct 2025).
 *
 * Edge runtime: uses Web Crypto (`crypto.randomUUID()`) — no Node APIs.
 *
 * Set in the project's environment (never commit secrets):
 * - `SERVO_SAVER_CONSUMER_ID` (or `SERVO_SAVER_API_KEY`) — API Consumer ID (header `x-consumer-id`)
 * - `SERVO_SAVER_PATH` (optional) — must start with `/`, default `/open-data/v1/fuel/prices`
 * - `SERVO_SAVER_BASE` (optional) — origin only, default `https://api.fuel.service.vic.gov.au`
 * - `SERVO_SAVER_USER_AGENT` (optional) — default `petrolprice.xyz/1.0`
 *
 * The Open Data API requires a unique `x-transactionid` (UUID) per request; the proxy generates
 * one for each upstream call. Responses are cached on shared caches with
 * `s-maxage=300, stale-while-revalidate=600` to keep the edge warm.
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

function jsonError(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      ...corsHeaders(),
    },
  });
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonError(405, { error: 'Method not allowed' });
  }

  // Env vars are accessed via process.env on Vercel Edge runtime as well.
  const env =
    (typeof process !== 'undefined' && process && process.env) || /** @type {any} */ ({});

  const key = env.SERVO_SAVER_CONSUMER_ID || env.SERVO_SAVER_API_KEY;
  let base = String(
    env.SERVO_SAVER_BASE || 'https://api.fuel.service.vic.gov.au',
  ).replace(/\/+$/, '');
  try {
    const u = new URL(base);
    base = u.origin;
  } catch (_) {
    /* keep as-is */
  }
  const pathStr = String(env.SERVO_SAVER_PATH || '/open-data/v1/fuel/prices').trim();
  const userAgent = String(env.SERVO_SAVER_USER_AGENT || 'petrolprice.xyz/1.0').trim();

  if (!key) {
    return jsonError(503, {
      error:
        'Server missing SERVO_SAVER_CONSUMER_ID. Add it in Vercel project environment variables.',
    });
  }

  if (!pathStr.startsWith('/') || pathStr.includes('..')) {
    return jsonError(503, {
      error:
        'Set SERVO_SAVER_PATH to a path from the Fair Fuel Open Data API PDF. It must start with / (e.g. /open-data/v1/fuel/prices).',
    });
  }

  const incoming = new URL(req.url);
  const target = new URL(pathStr, `${base}/`);
  for (const [k, v] of incoming.searchParams) {
    if (k === 'path' || k === 'url') continue;
    target.searchParams.set(k, v);
  }

  const upstream = target.toString();

  let ures;
  try {
    ures = await fetch(upstream, {
      method: req.method,
      headers: {
        'user-agent': userAgent,
        'x-consumer-id': String(key).trim(),
        // Web Crypto is globally available in Vercel Edge runtime.
        'x-transactionid': crypto.randomUUID(),
        accept: 'application/json, */*;q=0.8',
      },
      cache: 'no-store',
    });
  } catch (err) {
    return jsonError(502, {
      error: 'Upstream request failed',
      message: err && err.message ? String(err.message) : 'unknown',
    });
  }

  const body = req.method === 'HEAD' ? null : await ures.text();

  if (ures.status === 204) {
    return new Response(null, {
      status: 204,
      headers: {
        'Cache-Control': 'public, max-age=0, s-maxage=30, must-revalidate',
        'X-PetrolPrice-Proxy': 'fair-fuel',
        ...corsHeaders(),
      },
    });
  }

  if (ures.status === 404 && !String(body || '').trim()) {
    return new Response(
      JSON.stringify({
        error:
          'Fair Fuel API returned 404 (no route). In Vercel, set SERVO_SAVER_PATH to /open-data/v1/fuel/prices or remove it to use the default. Only set SERVO_SAVER_BASE to the origin, e.g. https://api.fuel.service.vic.gov.au',
        resolvedUrl: upstream,
        source: 'petrolprice-proxy',
      }),
      {
        status: 404,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=0, s-maxage=30, must-revalidate',
          'X-PetrolPrice-Proxy': 'fair-fuel',
          ...corsHeaders(),
        },
      },
    );
  }

  const upstreamCT = ures.headers.get('content-type') || 'application/json; charset=utf-8';
  const cacheControl = ures.ok
    ? 'public, s-maxage=300, stale-while-revalidate=600'
    : 'public, max-age=0, s-maxage=30, must-revalidate';

  return new Response(body, {
    status: ures.status,
    headers: {
      'Content-Type': upstreamCT,
      'Cache-Control': cacheControl,
      'Vary': 'Accept-Encoding',
      'X-PetrolPrice-Proxy': 'fair-fuel',
      ...corsHeaders(),
    },
  });
}
