/**
 * GET /api/v1/geo — ISO 3166-1 alpha-2 country for the requesting client IP.
 *
 * Uses Vercel geo headers (and Cloudflare `cf-ipcountry` when present), with
 * corrections for Malaysia/Singapore mislabels. When the client is in Malaysia
 * and IP geo clearly maps to Peninsular vs Sabah/Sarawak/Labuan, also returns
 * `my_region` (`Semenanjung` | `SabahSarawak`) for fuel Near You filtering.
 * Electricity Near You uses the stricter `my_electricity`
 * (`Semenanjung` | `Sabah` | `Sarawak`) because the three utilities do not
 * share a grid.
 *
 * Local dev without headers returns `country_code: null`; the dashboard may
 * fall back to ipapi.co.
 */
import { jsonResponse, preflightResponse } from '../_lib/v1-common.js';
import { resolveGeoFromRequest } from '../_lib/ip-geo.js';

export const config = { runtime: 'edge' };

const CACHE = 'private, no-store';

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' }, { 'Cache-Control': CACHE });
  }

  const geo = resolveGeoFromRequest(req);

  return jsonResponse(
    200,
    geo,
    {
      'Cache-Control': CACHE,
      Vary: 'X-Vercel-IP-Country, CF-IPCountry, X-Vercel-IP-Latitude, X-Vercel-IP-Longitude, X-Vercel-IP-City, X-Vercel-IP-Country-Region',
      'X-PetrolPrice-Api': 'v1',
    },
  );
}
