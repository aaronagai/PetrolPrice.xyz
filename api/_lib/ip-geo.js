/**
 * Resolve client ISO 3166-1 alpha-2 from Vercel / Cloudflare geo headers.
 * Corrects common MY↔SG mislabels (Malaysian IPs often geolocate to Singapore).
 */

function normalizeIso2(raw) {
  const u = String(raw || '')
    .trim()
    .toUpperCase();
  return /^[A-Z]{2}$/.test(u) ? u : null;
}

/** @param {Request} req */
export function readGeoHeaders(req) {
  const vercelCountry = normalizeIso2(req.headers.get('x-vercel-ip-country'));
  const cfCountry = normalizeIso2(req.headers.get('cf-ipcountry'));
  const region = String(req.headers.get('x-vercel-ip-country-region') || '').trim();
  const city = String(req.headers.get('x-vercel-ip-city') || '').trim();
  const lat = parseFloat(req.headers.get('x-vercel-ip-latitude'));
  const lon = parseFloat(req.headers.get('x-vercel-ip-longitude'));
  return { vercelCountry, cfCountry, region, city, lat, lon };
}

/** Singapore island (tight bbox — excludes Johor Bahru across the strait). */
export function isLatLonInSingapore(lat, lon) {
  return lat >= 1.22 && lat <= 1.45 && lon >= 103.62 && lon <= 104.05;
}

/** Peninsular Malaysia + East Malaysia (excludes Singapore island when coords known). */
export function isLatLonInMalaysia(lat, lon) {
  if (!(lat >= 0.85 && lat <= 7.5 && lon >= 99.2 && lon <= 119.5)) return false;
  if (isLatLonInSingapore(lat, lon)) return false;
  return true;
}

const MALAYSIAN_CITY_RE =
  /kuala lumpur|george town|ipoh|shah alam|petaling jaya|johor bahru|kuching|kota kinabalu|malacca|melaka|seremban|alor setar|kuantan|miri|sibu|sandakan|putrajaya|cyberjaya|kulim|kangar|kota bharu|kota kinabalu|labuan/i;

/**
 * @param {{ vercelCountry: string|null, cfCountry: string|null, region: string, city: string, lat: number, lon: number }} geo
 * @returns {string|null} ISO2 country code
 */
export function resolveCountryCode(geo) {
  const { vercelCountry, cfCountry, region, city, lat, lon } = geo;
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

  if (/^MY-/i.test(region)) return 'MY';
  if (/^SG-/i.test(region)) return 'SG';

  if (hasCoords) {
    if (isLatLonInSingapore(lat, lon)) return 'SG';
    if (isLatLonInMalaysia(lat, lon)) return 'MY';
  }

  /* Cloudflare country is often correct when Vercel says SG for Malaysian ISPs. */
  if (vercelCountry === 'SG' && cfCountry === 'MY') return 'MY';
  if (vercelCountry === 'MY' && cfCountry === 'SG') return 'MY';

  if (vercelCountry === 'SG' && MALAYSIAN_CITY_RE.test(city)) return 'MY';

  if (vercelCountry) return vercelCountry;
  if (cfCountry) return cfCountry;
  return null;
}

/** @param {Request} req */
export function resolveCountryCodeFromRequest(req) {
  return resolveCountryCode(readGeoHeaders(req));
}
