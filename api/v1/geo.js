/**
 * GET /api/v1/geo — ISO 3166-1 alpha-2 country for the requesting client IP.
 *
 * Uses Vercel geo headers (and Cloudflare `cf-ipcountry` when present), with
 * corrections for Malaysia/Singapore mislabels. Local dev without headers
 * returns `country_code: null`; the dashboard may fall back to ipapi.co.
 */
import { jsonResponse, preflightResponse } from '../_lib/v1-common.js';
import { resolveCountryCodeFromRequest } from '../_lib/ip-geo.js';

export const config = { runtime: 'edge' };

const CACHE = 'private, no-store';

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' }, { 'Cache-Control': CACHE });
  }

  const country_code = resolveCountryCodeFromRequest(req);

  return jsonResponse(
    200,
    { country_code },
    {
      'Cache-Control': CACHE,
      Vary: 'X-Vercel-IP-Country, CF-IPCountry, X-Vercel-IP-Latitude, X-Vercel-IP-Longitude, X-Vercel-IP-City',
      'X-PetrolPrice-Api': 'v1',
    },
  );
}
