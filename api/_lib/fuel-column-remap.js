/**
 * Maps standardized Google Sheet columns (Entry / Regular / Premium / Diesel + extras)
 * to internal price keys used by the dashboard and v1 API.
 * Browser copy lives in `assets/utils.js` — keep both in sync when editing maps.
 */

export function asNumFuelCell(v) {
  if (v == null) return null;
  const s = String(v).replace(/[, ]/g, '').replace(/^[A-Z$]+\s?/i, '').trim();
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

export function remapFuelColumns(row, map, asNum = asNumFuelCell) {
  if (!row || typeof row !== 'object' || !map) return row;
  const out = { ...row };
  for (const [from, to] of Object.entries(map)) {
    if (from === '_remove') continue;
    if (!to) continue;
    const targets = Array.isArray(to) ? to : [to];
    const raw = out[from];
    const num = asNum(raw);
    if (num == null && (raw == null || String(raw).trim() === '')) continue;
    for (const t of targets) {
      out[t] = num != null ? num : raw;
    }
  }
  const remove = map._remove;
  if (Array.isArray(remove)) {
    for (const k of remove) delete out[k];
  }
  return out;
}

export const STANDARD_FUEL_COLUMN_MAP = Object.freeze({
  entry: 'ron92',
  regular: 'ron95',
  premium: 'ron98',
  _remove: ['entry', 'regular', 'premium'],
});

export const GULF_FUEL_COLUMN_MAP = Object.freeze({
  entry: 'ron91',
  regular: 'ron95',
  premium: 'ron98',
  _remove: ['entry', 'regular', 'premium'],
});

/** Europe tabs: `regular`/`premium`/`diesel` without an `entry` column. */
export const EU_REGULAR_PREMIUM_DIESEL_MAP = Object.freeze({
  regular: 'ron95',
  premium: 'ron98',
  _remove: ['regular', 'premium'],
});

/** Ireland / Pacific tabs: `regular` + `diesel` only. */
export const REGULAR_DIESEL_ONLY_MAP = Object.freeze({
  regular: 'ron95',
  _remove: ['regular'],
});

export function fuelColumnMapForSheetUrl(url) {
  if (
    !url ||
    /sheet=(?:Currency|Overviews?|overview|Planning)/i.test(String(url))
  ) {
    return null;
  }
  if (
    url.includes('sheet=USA') ||
    url.includes('sheet=Canada') ||
    url.includes('sheet=Mexico') ||
    url.includes('sheet=Australia') ||
    url.includes('sheet=New%20Zealand') ||
    url.includes('sheet=New Zealand')
  ) {
    return null;
  }
  if (
    url.includes('Hong%20Kong') ||
    url.includes('sheet=Hong%20Kong') ||
    url.includes('sheet=Hong Kong')
  ) {
    return {
      regular: 'standard_petrol',
      premium: 'premium_petrol',
      _remove: ['regular', 'premium'],
    };
  }
  if (url.includes('sheet=Japan')) {
    return { entry: 'ron90', premium: 'ron96', _remove: ['entry', 'premium'] };
  }
  if (url.includes('sheet=South%20Korea')) {
    return { entry: 'ron92', _remove: ['entry'] };
  }
  if (url.includes('sheet=Indonesia')) {
    return {
      entry: 'ron92',
      regular: 'ron95',
      premium: 'ron98',
      diesel_plus: 'premium_diesel',
      _remove: ['entry', 'regular', 'premium', 'diesel_plus'],
    };
  }
  if (url.includes('sheet=Thailand')) {
    return {
      entry: 'gasohol_91',
      regular: 'gasohol_95',
      premium: 'e85',
      _remove: ['entry', 'regular', 'premium'],
    };
  }
  if (url.includes('sheet=Vietnam')) {
    return {
      entry: 'ron92_ii',
      regular: 'ron95_v',
      premium: 'ron95_iii',
      diesel: 'diesel_euro5',
      diesel_plus: 'diesel_euro2',
      _remove: ['entry', 'regular', 'premium'],
    };
  }
  if (url.includes('sheet=Brunei')) {
    return {
      regular: 'gasoline',
      premium: 'gasoline_premium',
      premium_plus: 'vpower_gasoline',
      diesel: 'diesel',
      diesel_plus: 'vpower_diesel',
      _remove: ['regular', 'premium', 'premium_plus'],
    };
  }
  if (url.includes('sheet=Philippines')) {
    return { entry: 'ron91', regular: 'ron95', _remove: ['entry', 'regular'] };
  }
  if (url.includes('sheet=Laos')) {
    return { entry: 'gasoline_91', regular: 'gasoline_95', _remove: ['entry', 'regular'] };
  }
  if (url.includes('sheet=Myanmar')) {
    return {
      entry: 'ron92',
      regular: 'ron95',
      diesel_plus: 'premium_diesel',
      _remove: ['entry', 'regular'],
    };
  }
  if (url.includes('sheet=Israel')) {
    return { regular: 'ron95', _remove: ['regular'] };
  }
  if (url.includes('sheet=Lebanon')) {
    return { regular: 'ron95', premium: 'ron98', _remove: ['regular', 'premium'] };
  }
  if (url.includes('sheet=Bangladesh')) {
    return { regular: 'ron95', _remove: ['regular'] };
  }
  if (
    url.includes('sheet=UK') ||
    url.includes('sheet=France') ||
    url.includes('sheet=Germany') ||
    url.includes('sheet=Netherlands') ||
    url.includes('sheet=Belgium') ||
    url.includes('sheet=Switzerland') ||
    url.includes('sheet=Austria') ||
    url.includes('sheet=Italy') ||
    url.includes('sheet=Spain') ||
    url.includes('sheet=Portugal') ||
    url.includes('sheet=Denmark') ||
    url.includes('sheet=Norway') ||
    url.includes('sheet=Sweden') ||
    url.includes('sheet=Finland') ||
    url.includes('sheet=Poland') ||
    url.includes('sheet=Czechia') ||
    url.includes('sheet=Hungary')
  ) {
    return EU_REGULAR_PREMIUM_DIESEL_MAP;
  }
  if (
    url.includes('sheet=Ireland') ||
    url.includes('sheet=Fiji') ||
    url.includes('sheet=Samoa') ||
    url.includes('sheet=Tonga')
  ) {
    return REGULAR_DIESEL_ONLY_MAP;
  }
  if (
    url.includes('sheet=UAE') ||
    url.includes('sheet=Saudi%20Arabia') ||
    url.includes('sheet=Kuwait') ||
    url.includes('sheet=Bahrain') ||
    url.includes('sheet=Oman') ||
    url.includes('sheet=Qatar')
  ) {
    return GULF_FUEL_COLUMN_MAP;
  }
  if (
    url.includes('sheet=Pakistan') ||
    url.includes('sheet=Sri%20Lanka') ||
    url.includes('sheet=Nepal') ||
    url.includes('sheet=Timor-Leste') ||
    url.includes('sheet=Bhutan') ||
    url.includes('sheet=Maldives') ||
    url.includes('sheet=Afghanistan') ||
    url.includes('sheet=Kazakhstan') ||
    url.includes('sheet=Uzbekistan') ||
    url.includes('sheet=Kyrgyzstan') ||
    url.includes('sheet=Tajikistan') ||
    url.includes('sheet=Yemen') ||
    url.includes('sheet=Cambodia')
  ) {
    return { entry: 'ron92', _remove: ['entry'] };
  }
  return STANDARD_FUEL_COLUMN_MAP;
}

export function applySheetFuelColumnRemap(rows, url, asNum = asNumFuelCell) {
  if (!rows || !rows.length) return rows;
  if (url && url.includes('sheet=Iraq')) {
    const hasEntry = rows.some((r) => r && r.entry !== undefined);
    const iraqMap = hasEntry
      ? STANDARD_FUEL_COLUMN_MAP
      : { regular: 'ron92', _remove: ['regular'] };
    return rows.map((r) => remapFuelColumns(r, iraqMap, asNum));
  }
  const map = fuelColumnMapForSheetUrl(url);
  if (!map) return rows;
  if (map === STANDARD_FUEL_COLUMN_MAP) {
    const hasEntry = rows.some((r) => r && r.entry !== undefined);
    if (!hasEntry) return rows;
  }
  return rows.map((r) => remapFuelColumns(r, map, asNum));
}
