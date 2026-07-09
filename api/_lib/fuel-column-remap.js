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

/**
 * The allowlists below were written with a mix of raw spaces (`sheet=Burkina Faso`) and
 * percent-encoding (`sheet=Hong%20Kong`). Callers build the URL with `encodeURIComponent`, so the
 * raw-space entries could never match and those sheets silently fell through to the standard map —
 * which is skipped when a sheet has no `entry` column, leaving `regular`/`premium` unmapped and
 * dropping petrol prices entirely. Match against both the encoded and decoded forms.
 */
function sheetUrlMatchHaystack(url) {
  const s = String(url || '');
  let decoded = s;
  try {
    decoded = decodeURIComponent(s);
  } catch (_) {
    decoded = s;
  }
  return decoded === s ? s : `${s}\n${decoded}`;
}

export function fuelColumnMapForSheetUrl(rawUrl) {
  const url = sheetUrlMatchHaystack(rawUrl);
  if (
    !rawUrl ||
    /sheet=(?:Currency|Overviews?|overview|Planning)/i.test(url)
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
    url.includes('sheet=Albania') ||
    url.includes('sheet=Algeria') ||
    url.includes('sheet=Andorra') ||
    url.includes('sheet=Angola') ||
    url.includes('sheet=Antigua and Barbuda') ||
    url.includes('sheet=Argentina') ||
    url.includes('sheet=Armenia') ||
    url.includes('sheet=Azerbaijan') ||
    url.includes('sheet=Bahamas') ||
    url.includes('sheet=Barbados') ||
    url.includes('sheet=Belarus') ||
    url.includes('sheet=Belize') ||
    url.includes('sheet=Benin') ||
    url.includes('sheet=Bolivia') ||
    url.includes('sheet=Bosnia and Herzegovina') ||
    url.includes('sheet=Botswana') ||
    url.includes('sheet=Brazil') ||
    url.includes('sheet=Bulgaria') ||
    url.includes('sheet=Burkina Faso') ||
    url.includes('sheet=Burundi') ||
    url.includes('sheet=Cabo Verde') ||
    url.includes('sheet=Cameroon') ||
    url.includes('sheet=Central African Republic') ||
    url.includes('sheet=Chad') ||
    url.includes("sheet=Côte d'Ivoire") ||
    url.includes('sheet=Democratic Republic of the Congo') ||
    url.includes('sheet=Republic of the Congo') ||
    url.includes('sheet=South Africa') ||
    url.includes('sheet=Chile') ||
    url.includes('sheet=Colombia') ||
    url.includes('sheet=Comoros') ||
    url.includes('sheet=Croatia') ||
    url.includes('sheet=Cuba') ||
    url.includes('sheet=Cyprus') ||
    url.includes('sheet=Djibouti') ||
    url.includes('sheet=Dominica') ||
    url.includes('sheet=Dominican Republic') ||
    url.includes('sheet=Ecuador') ||
    url.includes('sheet=Egypt') ||
    url.includes('sheet=El Salvador') ||
    url.includes('sheet=Equatorial Guinea') ||
    url.includes('sheet=Eritrea') ||
    url.includes('sheet=Estonia') ||
    url.includes('sheet=Eswatini') ||
    url.includes('sheet=Ethiopia') ||
    url.includes('sheet=Gabon') ||
    url.includes('sheet=Gambia') ||
    url.includes('sheet=Georgia') ||
    url.includes('sheet=Ghana') ||
    url.includes('sheet=Greece') ||
    url.includes('sheet=Grenada') ||
    url.includes('sheet=Guinea') ||
    url.includes('sheet=Guinea-Bissau') ||
    url.includes('sheet=Guyana') ||
    url.includes('sheet=Haiti') ||
    url.includes('sheet=Honduras') ||
    url.includes('sheet=Iceland') ||
    url.includes('sheet=Jamaica') ||
    url.includes('sheet=Kenya') ||
    url.includes('sheet=Kiribati') ||
    url.includes('sheet=Latvia') ||
    url.includes('sheet=Lesotho') ||
    url.includes('sheet=Liberia') ||
    url.includes('sheet=Libya') ||
    url.includes('sheet=Liechtenstein') ||
    url.includes('sheet=Lithuania') ||
    url.includes('sheet=Luxembourg') ||
    url.includes('sheet=Macau') ||
    url.includes('sheet=Madagascar') ||
    url.includes('sheet=Malawi') ||
    url.includes('sheet=Mali') ||
    url.includes('sheet=Malta') ||
    url.includes('sheet=Marshall Islands') ||
    url.includes('sheet=Mauritania') ||
    url.includes('sheet=Mauritius') ||
    url.includes('sheet=Micronesia') ||
    url.includes('sheet=Moldova') ||
    url.includes('sheet=Monaco') ||
    url.includes('sheet=Montenegro') ||
    url.includes('sheet=Morocco') ||
    url.includes('sheet=Mozambique') ||
    url.includes('sheet=Namibia') ||
    url.includes('sheet=Nauru') ||
    url.includes('sheet=Nicaragua') ||
    url.includes('sheet=Niger') ||
    url.includes('sheet=Nigeria') ||
    url.includes('sheet=North Macedonia') ||
    url.includes('sheet=Palau') ||
    url.includes('sheet=Papua New Guinea') ||
    url.includes('sheet=Paraguay') ||
    url.includes('sheet=Peru') ||
    url.includes('sheet=Romania') ||
    url.includes('sheet=Russia') ||
    url.includes('sheet=Rwanda') ||
    url.includes('sheet=Saint Kitts and Nevis') ||
    url.includes('sheet=Saint Lucia') ||
    url.includes('sheet=Saint Vincent and the Grenadines') ||
    url.includes('sheet=San Marino') ||
    url.includes('sheet=Sao Tome and Principe') ||
    url.includes('sheet=Senegal') ||
    url.includes('sheet=Serbia') ||
    url.includes('sheet=Seychelles') ||
    url.includes('sheet=Sierra Leone') ||
    url.includes('sheet=Slovakia') ||
    url.includes('sheet=Slovenia') ||
    url.includes('sheet=Solomon Islands') ||
    url.includes('sheet=Somalia') ||
    url.includes('sheet=South Sudan') ||
    url.includes('sheet=Sudan') ||
    url.includes('sheet=Suriname') ||
    url.includes('sheet=Syria') ||
    url.includes('sheet=Tanzania') ||
    url.includes('sheet=Togo') ||
    url.includes('sheet=Trinidad and Tobago') ||
    url.includes('sheet=Tunisia') ||
    url.includes('sheet=Turkey') ||
    url.includes('sheet=Tuvalu') ||
    url.includes('sheet=Uganda') ||
    url.includes('sheet=Ukraine') ||
    url.includes('sheet=Uruguay') ||
    url.includes('sheet=Vanuatu') ||
    url.includes('sheet=Vatican') ||
    url.includes('sheet=Venezuela') ||
    url.includes('sheet=Zambia') ||
    url.includes('sheet=Zimbabwe') ||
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
