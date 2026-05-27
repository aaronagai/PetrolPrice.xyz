/**
 * GET /api/v1/geo — ISO 3166-1 alpha-2 country for the requesting client IP.
 *
 * On Vercel, uses the platform `x-vercel-ip-country` header (no third-party call).
 * Local/preview without that header returns `country_code: null`; the dashboard
 * falls back to a client-side geo provider.
 */
import { jsonResponse, preflightResponse } from '../_lib/v1-common.js';

export const config = { runtime: 'edge' };

const CACHE = 'private, no-store';

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' }, { 'Cache-Control': CACHE });
  }

  const raw = String(
    req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry') || ''
  )
    .trim()
    .toUpperCase();
  const country_code = /^[A-Z]{2}$/.test(raw) ? raw : null;

  return jsonResponse(
    200,
    { country_code },
    {
      'Cache-Control': CACHE,
      Vary: 'X-Vercel-IP-Country, CF-IPCountry',
      'X-PetrolPrice-Api': 'v1',
    }
  );
}
