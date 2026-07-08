/**
 * Vercel Edge serverless proxy: Malaysia fuel prices from data.gov.my.
 *
 * Why a proxy:
 * - `api.data.gov.my` periodically rejects browser CORS, so this same-origin proxy keeps the
 *   Malaysia row fetch from breaking the dashboard.
 * - Edge runtime + shared cache (`s-maxage=300, stale-while-revalidate=600`) means Vercel /
 *   Cloudflare serve from the edge between revalidations.
 *
 * Optional query params (forwarded): id, sort, limit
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

  const incoming = new URL(req.url);
  const upstream = new URL('https://api.data.gov.my/data-catalogue/');
  upstream.searchParams.set('id', incoming.searchParams.get('id') || 'fuelprice');
  upstream.searchParams.set('sort', incoming.searchParams.get('sort') || '-date');
  // Default 1000: data.gov.my weekly levels go back to 2017 (~9y); 120 only covered ~1y.
  upstream.searchParams.set('limit', incoming.searchParams.get('limit') || '1000');

  let ures;
  try {
    ures = await fetch(upstream.toString(), {
      method: req.method,
      headers: {
        accept: 'application/json, */*;q=0.8',
        'user-agent': 'petrolprice.xyz/1.0 (+https://petrolprice.xyz)',
      },
      cache: 'no-store',
    });
  } catch (e) {
    return jsonError(502, {
      error: 'Upstream fetch failed',
      detail: e && e.message ? String(e.message) : String(e),
    });
  }

  const body = req.method === 'HEAD' ? null : await ures.text();
  const cacheControl = ures.ok
    ? 'public, s-maxage=300, stale-while-revalidate=600'
    : 'public, max-age=0, s-maxage=30, must-revalidate';

  return new Response(body, {
    status: ures.status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'Vary': 'Accept-Encoding',
      'X-PetrolPrice-Proxy': 'my-fuel',
      ...corsHeaders(),
    },
  });
}
