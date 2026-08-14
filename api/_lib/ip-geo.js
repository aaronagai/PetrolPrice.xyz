/**
 * Resolve client ISO 3166-1 alpha-2 from Vercel / Cloudflare geo headers.
 * Corrects common MY↔SG mislabels (Malaysian IPs often geolocate to Singapore).
 * Also resolves West vs East Malaysia when IP geo is clearly in one region.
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

/** East Malaysia cities (Sabah / Sarawak / Labuan). Fuel treats these as one region. */
const EAST_MY_CITY_RE =
  /kuching|kota kinabalu|miri|sibu|sandakan|labuan|tawau|bintulu|kk|semporna|lahad datu|keningau|beaufort|kapit|mukah|limbang|sri aman/i;

/** Sabah Electricity (SESB) covers Sabah and Labuan. */
const SABAH_MY_CITY_RE =
  /kota kinabalu|\bkk\b|sandakan|tawau|semporna|lahad datu|keningau|beaufort|kudat|ranau|papar|tuaran|kota belud|sipitang|labuan/i;

/** Sarawak Energy covers Sarawak. */
const SARAWAK_MY_CITY_RE =
  /kuching|miri|sibu|bintulu|kapit|mukah|limbang|sri aman|sarikei|samarahan|betong|lawas/i;

/** West / Peninsular Malaysia cities. */
const WEST_MY_CITY_RE =
  /kuala lumpur|george town|ipoh|shah alam|petaling jaya|johor bahru|malacca|melaka|seremban|alor setar|kuantan|putrajaya|cyberjaya|kulim|kangar|kota bharu|penang|pulau pinang|klang|subang|cheras|ampang|bangi|nilai|muar|batu pahat|klang valley|pj\b/i;

/**
 * Clear West (Peninsular) vs East (Sabah/Sarawak/Labuan) from lat/lon.
 * Returns null when ambiguous (South China Sea gap, overlap, or outside both boxes)
 * so Near You can fall back to showing both sub-markets.
 *
 * @param {number} lon
 * @param {number} lat
 * @returns {'Semenanjung'|'SabahSarawak'|null}
 */
export function malaysiaRegionFromLngLatStrict(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  const PEN = { minLon: 99.5, maxLon: 104.95, minLat: 0.75, maxLat: 6.95 };
  const EAST = { minLon: 108.8, maxLon: 119.6, minLat: 0.45, maxLat: 7.55 };
  const inPen =
    lon >= PEN.minLon && lon <= PEN.maxLon && lat >= PEN.minLat && lat <= PEN.maxLat;
  const inEast =
    lon >= EAST.minLon && lon <= EAST.maxLon && lat >= EAST.minLat && lat <= EAST.maxLat;
  if (inEast && !inPen) return 'SabahSarawak';
  if (inPen && !inEast) return 'Semenanjung';
  return null;
}

/**
 * ISO 3166-2:MY subdivision → West/East.
 * East: 12 Sabah, 13 Sarawak, 15 WP Labuan. All other MY states/FTs are West.
 *
 * @param {string} regionRaw e.g. "14", "MY-14", "SBH"
 * @returns {'Semenanjung'|'SabahSarawak'|null}
 */
export function malaysiaRegionFromAdminRegion(regionRaw) {
  const r = String(regionRaw || '').trim().toUpperCase();
  if (!r) return null;
  const code = r.replace(/^MY-?/, '');
  if (/^(12|13|15|SBH|SWK|LBN|SABAH|SARAWAK|LABUAN)$/.test(code)) return 'SabahSarawak';
  if (/^\d{1,2}$/.test(code)) {
    const n = parseInt(code, 10);
    if (n === 12 || n === 13 || n === 15) return 'SabahSarawak';
    if ((n >= 1 && n <= 11) || n === 14 || n === 16) return 'Semenanjung';
    return null;
  }
  if (
    /^(JHR|KDH|KTN|MLK|NSN|PHG|PNG|PRK|PLS|SGR|TRG|KUL|PJY|JOHOR|KEDAH|KELANTAN|MELAKA|MALACCA|NEGERI SEMBILAN|PAHANG|PENANG|PULAU PINANG|PERAK|PERLIS|SELANGOR|TERENGGANU|KUALA LUMPUR|PUTRAJAYA)$/.test(
      code,
    )
  ) {
    return 'Semenanjung';
  }
  return null;
}

/**
 * @param {string} city
 * @returns {'Semenanjung'|'SabahSarawak'|null}
 */
export function malaysiaRegionFromCity(city) {
  const c = String(city || '').trim();
  if (!c) return null;
  if (EAST_MY_CITY_RE.test(c)) return 'SabahSarawak';
  if (WEST_MY_CITY_RE.test(c)) return 'Semenanjung';
  return null;
}

/**
 * Prefer clear lat/lon bboxes; else admin region; else city name.
 * Null = ambiguous → callers keep both West + East in Near You.
 *
 * @param {{ region?: string, city?: string, lat?: number, lon?: number }} geo
 * @returns {'Semenanjung'|'SabahSarawak'|null}
 */
export function resolveMalaysiaRegion(geo) {
  const g = geo || {};
  const lat = +g.lat;
  const lon = +g.lon;
  const fromCoords = malaysiaRegionFromLngLatStrict(lon, lat);
  if (fromCoords) return fromCoords;
  const fromAdmin = malaysiaRegionFromAdminRegion(g.region);
  if (fromAdmin) return fromAdmin;
  return malaysiaRegionFromCity(g.city);
}

/**
 * Electricity utility territory, stricter than fuel's West/East split.
 * Tenaga Nasional / SESB / Sarawak Energy do not share a grid, so Near You
 * has to name which one. Null = ambiguous → show every Malaysian utility.
 *
 * @param {number} lon
 * @param {number} lat
 * @returns {'Semenanjung'|'Sabah'|'Sarawak'|null}
 */
export function malaysiaElectricityRegionFromLngLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  /* Labuan is SESB, but sits west of the Sabah/Sarawak longitude cut. */
  if (lon >= 115.12 && lon <= 115.32 && lat >= 5.22 && lat <= 5.4) return 'Sabah';
  const PEN = { minLon: 99.5, maxLon: 104.95, minLat: 0.75, maxLat: 6.95 };
  if (lon >= PEN.minLon && lon <= PEN.maxLon && lat >= PEN.minLat && lat <= PEN.maxLat) {
    return 'Semenanjung';
  }
  /* East of Brunei → Sabah. West of that, on Borneo → Sarawak. */
  if (lon >= 115.5 && lon <= 119.6 && lat >= 4.0 && lat <= 7.55) return 'Sabah';
  if (lon >= 109.4 && lon < 115.5 && lat >= 0.45 && lat <= 5.2) return 'Sarawak';
  return null;
}

/**
 * @param {string} regionRaw
 * @returns {'Semenanjung'|'Sabah'|'Sarawak'|null}
 */
export function malaysiaElectricityRegionFromAdminRegion(regionRaw) {
  const r = String(regionRaw || '').trim().toUpperCase();
  if (!r) return null;
  const code = r.replace(/^MY-?/, '');
  if (/^(12|15|SBH|LBN|SABAH|LABUAN)$/.test(code)) return 'Sabah';
  if (/^(13|SWK|SARAWAK)$/.test(code)) return 'Sarawak';
  const west = malaysiaRegionFromAdminRegion(regionRaw);
  return west === 'Semenanjung' ? 'Semenanjung' : null;
}

/**
 * @param {string} city
 * @returns {'Semenanjung'|'Sabah'|'Sarawak'|null}
 */
export function malaysiaElectricityRegionFromCity(city) {
  const c = String(city || '').trim();
  if (!c) return null;
  if (SABAH_MY_CITY_RE.test(c)) return 'Sabah';
  if (SARAWAK_MY_CITY_RE.test(c)) return 'Sarawak';
  if (WEST_MY_CITY_RE.test(c)) return 'Semenanjung';
  return null;
}

/**
 * @param {{ region?: string, city?: string, lat?: number, lon?: number }} geo
 * @returns {'Semenanjung'|'Sabah'|'Sarawak'|null}
 */
export function resolveMalaysiaElectricityRegion(geo) {
  const g = geo || {};
  const fromCoords = malaysiaElectricityRegionFromLngLat(+g.lon, +g.lat);
  if (fromCoords) return fromCoords;
  const fromAdmin = malaysiaElectricityRegionFromAdminRegion(g.region);
  if (fromAdmin) return fromAdmin;
  return malaysiaElectricityRegionFromCity(g.city);
}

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

/**
 * Full geo payload for `/api/v1/geo` (country + optional coords + MY sub-region).
 * @param {Request} req
 */
export function resolveGeoFromRequest(req) {
  const headers = readGeoHeaders(req);
  const country_code = resolveCountryCode(headers);
  const hasCoords = Number.isFinite(headers.lat) && Number.isFinite(headers.lon);
  const out = {
    country_code,
    latitude: hasCoords ? headers.lat : null,
    longitude: hasCoords ? headers.lon : null,
    my_region: null,
    my_electricity: null,
  };
  if (country_code === 'MY') {
    out.my_region = resolveMalaysiaRegion(headers);
    out.my_electricity = resolveMalaysiaElectricityRegion(headers);
  }
  return out;
}
