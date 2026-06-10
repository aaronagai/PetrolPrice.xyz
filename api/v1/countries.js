/**
 * GET /api/v1/countries — registry of every country the public API can serve, with
 * its display name, ISO 3166-1 alpha-2 code, and ISO 4217 currency code that the
 * `prices` endpoint reports values in. No network calls; the registry is static.
 *
 * Response cache: long-ish at the edge because adding a new country requires a code
 * change (and a redeploy). `stale-while-revalidate` keeps responses warm in between.
 */
import {
  COUNTRIES,
  jsonResponse,
  preflightResponse,
} from '../_lib/v1-common.js';

export const config = { runtime: 'edge' };

const SUCCESS_CACHE = 'public, s-maxage=3600, stale-while-revalidate=86400';
const ERROR_CACHE = 'public, max-age=0, must-revalidate';

export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflightResponse();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { error: 'method not allowed' }, { 'Cache-Control': ERROR_CACHE });
  }

  const data = COUNTRIES.map((c) => ({
    country: c.name,
    country_code: c.iso2,
    currency: c.currency,
  }));

  return jsonResponse(200, { data }, {
    'Cache-Control': SUCCESS_CACHE,
    'Vary': 'Accept-Encoding',
    'X-PetrolPrice-Api': 'v1',
  });
}
