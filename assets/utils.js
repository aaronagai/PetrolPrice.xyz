/* Shared utility functions — loaded by app.html */

/**
 * Yield to the main thread so the browser can paint, run input handlers, etc.
 * Prefers `scheduler.yield()` (Chrome 115+) → MessageChannel macrotask →
 * `setTimeout(0)` fallback. Critical for breaking up long sync work like
 * back-to-back CSV parses chained off `Promise.all([fetch1, fetch2, …])`,
 * which otherwise execute as one giant task and spike TBT on slow phones.
 */
var _ppxYieldChannel = null;
var _ppxYieldQueue = [];

function _ppxYieldEnsureChannel() {
  if (_ppxYieldChannel) return _ppxYieldChannel;
  if (typeof MessageChannel === 'undefined') return null;
  var ch = new MessageChannel();
  ch.port1.onmessage = function () {
    var resolve = _ppxYieldQueue.shift();
    if (resolve) resolve();
  };
  _ppxYieldChannel = ch;
  return ch;
}

function ppxYieldToMain() {
  if (
    typeof scheduler !== 'undefined' &&
    scheduler &&
    typeof scheduler.yield === 'function'
  ) {
    try {
      return scheduler.yield();
    } catch (_) {}
  }
  var ch = _ppxYieldEnsureChannel();
  if (ch) {
    return new Promise(function (resolve) {
      _ppxYieldQueue.push(resolve);
      ch.port2.postMessage(null);
    });
  }
  return new Promise(function (resolve) {
    setTimeout(resolve, 0);
  });
}

/** Split one CSV line respecting quoted fields and "" escapes. */
function splitCSVLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
          continue;
        }
        inQ = false;
        continue;
      }
      cur += c;
      continue;
    }
    if (c === '"') {
      inQ = true;
      continue;
    }
    if (c === ',') {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  out.push(cur.trim());
  return out.map((c) => c.replace(/^"|"$/g, '').trim());
}

/** Map Google Sheet column titles to stable keys used by the app. */
function canonicalFuelHeader(h) {
  const raw = String(h).replace(/^\ufeff/g, '').trim();
  if (!raw) return '';
  const low = raw.toLowerCase();
  if (/^area$/i.test(raw)) return 'area';
  if (/pricing\s*area/i.test(raw)) return 'area';
  if (/country varies|changes date|\bdate\b/i.test(raw) && !/update/i.test(raw)) return 'date';
  if (/indonesia.*city|region.*city/i.test(raw)) return 'city';
  if (/^province$/i.test(raw)) return 'province';
  if (/^state_region$/i.test(raw)) return 'region';
  if (/^estado$/i.test(raw)) return 'state';
  if (/^state$/i.test(raw)) return 'state';
  if (/^magna$/i.test(low)) return 'ron92';
  if (/provider$/i.test(raw) || /daily provider/i.test(raw)) return 'provider';
  if (/brunei.*seasonally gasoline/i.test(raw) && !/premium/i.test(raw)) return 'gasoline';
  /* Indonesia: headers may include RON (e.g. "Pertalite 90") — map to stable row keys. */
  if (/^pertamax\s+turbo\b/i.test(raw)) return 'pertamax_turbo';
  if (/^pertamax\b/i.test(raw)) return 'pertamax';
  if (/^pertalite\b/i.test(raw)) return 'pertalite';
  if (/^dexlite\b/i.test(raw)) return 'dexlite';
  if (/^pertamina\s*dex\b/i.test(raw)) return 'pertamina_dex';
  /* Mongolia / Central Asia tabs sometimes label petrol `A80` / `A92` / `AI92` instead of `ron92`. */
  if (/^a80$/i.test(raw)) return 'ron91';
  if (/^a92$/i.test(raw) || /^ai92$/i.test(raw)) return 'ron92';
  if (/^a95$/i.test(raw) || /^ai95$/i.test(raw)) return 'ron95';
  /* Gulf tabs: brand-specific petrol column titles → standard RON keys. */
  if (/^eplus_91$|^regular_91$|^premium_91$|^gasoline_m91$/i.test(low)) return 'ron91';
  if (/^special_95$|^premium_95$|^super_95$|^gasoline_m95$/i.test(low)) return 'ron95';
  if (/^super_98$|^ultra_98$|^ultimax_98$/i.test(low)) return 'ron98';
  /* Jordan / Lebanon: explicit grades before the generic `gasoline` → ron92 rule. */
  if (/^gasoline_90$/i.test(low)) return 'ron90';
  if (/^gasoline_95$/i.test(low)) return 'ron95';
  if (/^gasoline_98$/i.test(low)) return 'ron98';
  /* Standardized national tabs: Entry / Regular / Premium / Diesel (remapped below). */
  if (/^entry$/i.test(low)) return 'entry';
  if (/^regular$/i.test(low)) return 'regular';
  if (/^premium$/i.test(low) && !/\bpetrol\b/i.test(raw) && !/\bdiesel\b/i.test(low)) return 'premium';
  if (/^premium_plus$/i.test(low)) return 'premium_plus';
  if (/^diesel_plus$/i.test(low)) return 'diesel_plus';
  /* Iraq legacy tab (`regular`, `premium_95`, `super_98` without an `entry` column). */
  if (/^premium_95$/i.test(low)) return 'ron95';
  if (/^super_98$/i.test(low)) return 'ron98';
  /* Iran tiered pricing tab. */
  if (/^gasoline_tier1$/i.test(low)) return 'ron92';
  if (/^gasoline_tier2$/i.test(low)) return 'ron95';
  if (/^gasoline_tier3$/i.test(low)) return 'ron98';
  /* Bangladesh / Sri Lanka / Nepal: `Petrol (BDT/L)`, `Auto Diesel (LKR/L)`, etc. */
  if (/\bdiesel\b/i.test(low)) return 'diesel';
  if (/\bpetrol\b/i.test(low) || /\bgasoline\b/i.test(low)) return 'ron92';
  const slug = low.replace(/\s+/g, '_');
  const known = new Set([
    'ron91', 'ron92', 'ron95', 'ron98', 'diesel', 'gasoline', 'premium', 'gasoline_premium',
    'vpower_gasoline', 'vpower_diesel',
    'pertalite', 'pertamax', 'pertamax_turbo', 'dexlite', 'pertamina_dex',
    'gasohol_91', 'gasohol_95', 'e20', 'e85',
    'kerosene',
    'gasoline_91', 'gasoline_95', 'gasoline_98', 'gasoline_90',
    'ron91', 'ron90', 'midgrade',
  ]);
  if (known.has(slug)) return slug;
  if (low === 'premium') return 'premium';
  return slug.replace(/[^a-z0-9_]/gi, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || slug;
}

/** Canonical column keys that hold numeric fuel prices (not date/city/provider). */
const FUEL_PRICE_HEADER_KEYS = new Set([
  'entry', 'regular',
  'ron91', 'ron90', 'ron92', 'ron95', 'ron96', 'ron97', 'ron98', 'diesel', 'gasoline', 'premium', 'gasoline_premium',
  'premium_plus', 'diesel_plus',
  'standard_petrol', 'premium_petrol',
  'vpower_gasoline', 'vpower_diesel',
  'pertalite', 'pertamax', 'pertamax_turbo', 'dexlite', 'pertamina_dex',
  'gasohol_91', 'gasohol_95', 'e20', 'e85',
  'kerosene',
  'gasoline_91', 'gasoline_95', 'gasoline_98', 'gasoline_90',
  'midgrade',
  'ron95_v', 'ron95_iii', 'ron92_ii', 'diesel_euro5', 'diesel_euro2', 'premium_diesel',
]);

/**
 * Find header row when the sheet has title rows above the real columns.
 * Indonesia tabs often omit the word "diesel" (Dexlite / Pertamina Dex only), so we
 * score rows by canonical fuel columns instead of requiring a diesel substring match.
 */
/** Central registry tab (`overview` / legacy `Currency` / `Overviews`) — not a fuel price sheet. */
function sheetUrlIsMetaRegistry(url) {
  if (!url) return false;
  return /sheet=(?:Currency|Overviews?|overview|Planning)/i.test(String(url));
}

/**
 * Registry tab may have a title row above the real header. Prefer `market` + `fx_rate` or `country_name` + `fx_rate`.
 */
function detectCurrencyHeaderRowIndex(lineArrays) {
  for (let i = 0; i < Math.min(20, lineArrays.length); i++) {
    const cells = lineArrays[i];
    if (!cells || cells.length < 2) continue;
    const canon = cells.map(canonicalFuelHeader);
    const hasCountry = canon.some(
      (k) => k === 'market' || k === 'country_name' || k === 'country',
    );
    const hasRate = canon.some(
      (k) =>
        k === 'fx_rate' ||
        k === 'to_usd' ||
        (k && (/^fx_?rate$/i.test(k) || /^rate$/i.test(k))),
    );
    if (hasCountry && hasRate) return i;
  }
  return 0;
}

function detectHeaderRowIndex(lineArrays) {
  let bestIdx = 0;
  let bestFuelCols = -1;
  for (let i = 0; i < Math.min(25, lineArrays.length); i++) {
    const cells = lineArrays[i];
    if (!cells || cells.length < 4) continue;
    const canon = cells.map(canonicalFuelHeader);
    const hasDate = canon.includes('date');
    let fuelCols = 0;
    for (const k of canon) {
      if (k && FUEL_PRICE_HEADER_KEYS.has(k)) fuelCols++;
    }
    if (hasDate && fuelCols >= 2 && fuelCols > bestFuelCols) {
      bestFuelCols = fuelCols;
      bestIdx = i;
    }
  }
  if (bestFuelCols >= 0) return bestIdx;
  return 0;
}

/** Normalize sheet text for comparisons (BOM, NBSP, repeated spaces). */
function normalizeSheetString(s) {
  return String(s == null ? '' : s)
    .replace(/^\ufeff/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Copy standardized sheet columns (`entry` / `regular` / `premium` / extras) into the
 * row keys the dashboard and API expect. `_remove` lists source columns to drop after copy.
 * @param {Record<string, unknown>} row
 * @param {Record<string, string|string[]>} map
 */
function remapFuelColumns(row, map) {
  if (!row || typeof row !== 'object' || !map) return row;
  const out = { ...row };
  for (const [from, to] of Object.entries(map)) {
    if (from === '_remove') continue;
    if (!to) continue;
    const targets = Array.isArray(to) ? to : [to];
    const raw = out[from];
    const num = asNumSheetCell(raw);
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

/** Default Entry → RON92-class, Regular → RON95-class, Premium → RON98-class. */
const STANDARD_FUEL_COLUMN_MAP = Object.freeze({
  entry: 'ron92',
  regular: 'ron95',
  premium: 'ron98',
  _remove: ['entry', 'regular', 'premium'],
});

/** Gulf tabs: entry band maps to RON91, not RON92. */
const GULF_FUEL_COLUMN_MAP = Object.freeze({
  entry: 'ron91',
  regular: 'ron95',
  premium: 'ron98',
  _remove: ['entry', 'regular', 'premium'],
});

/** Europe tabs: `regular`/`premium`/`diesel` without an `entry` column. */
const EU_REGULAR_PREMIUM_DIESEL_MAP = Object.freeze({
  regular: 'ron95',
  premium: 'ron98',
  _remove: ['regular', 'premium'],
});

/** Ireland / Pacific tabs: `regular` + `diesel` only. */
const REGULAR_DIESEL_ONLY_MAP = Object.freeze({
  regular: 'ron95',
  _remove: ['regular'],
});

/**
 * Match a sheet URL against allowlists written in both encoded and raw-space form.
 * @param {string} url
 * @returns {string}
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

/**
 * Per-tab mapping from standardized Google Sheet headings to internal price keys.
 * @param {string} url
 * @returns {Record<string, string|string[]>|null}
 */
function fuelColumnMapForSheetUrl(rawUrl) {
  // Allowlists below mix raw spaces (`sheet=Burkina Faso`) with percent-encoding
  // (`sheet=Hong%20Kong`). Callers pass an encoded URL, so raw-space entries never matched and
  // those sheets lost their `regular`/`premium` columns. Match both forms.
  // Keep in sync with `api/_lib/fuel-column-remap.js`.
  const url = sheetUrlMatchHaystack(rawUrl);
  if (sheetUrlIsMetaRegistry(rawUrl)) return null;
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
  if (url.includes('Hong%20Kong') || url.includes('sheet=Hong%20Kong') || url.includes('sheet=Hong Kong')) {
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

function applySheetFuelColumnRemap(rows, url) {
  if (!rows || !rows.length) return rows;
  if (url && url.includes('sheet=Iraq')) {
    const hasEntry = rows.some((r) => r && r.entry !== undefined);
    const iraqMap = hasEntry
      ? STANDARD_FUEL_COLUMN_MAP
      : { regular: 'ron92', _remove: ['regular'] };
    return rows.map((r) => remapFuelColumns(r, iraqMap));
  }
  const map = fuelColumnMapForSheetUrl(url);
  if (!map) return rows;
  if (map === STANDARD_FUEL_COLUMN_MAP) {
    const hasEntry = rows.some((r) => r && r.entry !== undefined);
    if (!hasEntry) return rows;
  }
  return rows.map((r) => remapFuelColumns(r, map));
}

/** @deprecated Use {@link applySheetFuelColumnRemap}; kept as alias for tests. */
function remapSingaporeHongKongFuelGrades(row) {
  return remapFuelColumns(row, STANDARD_FUEL_COLUMN_MAP);
}

/**
 * Singapore sheet: one date row then provider rows with blank date (and sometimes blank provider).
 * Forward-fill date and provider so each row is keyed for filtering by provider.
 */
function normalizeSingaporeSheetRows(rows) {
  if (!rows || !rows.length) return [];
  let curDate = '';
  let curProvider = '';
  const filled = rows.map((r) => {
    /* Singapore (and HK) sheets sometimes export with a blank header in column A.
       In that case `parseCSV` will name it `col_0` even though it holds the date. */
    const rawDate =
      r.date != null
        ? r.date
        : r.col_0 != null
          ? r.col_0
          : r.p != null
            ? r.p
            : '';
    const d = rawDate != null ? String(rawDate).trim() : '';
    if (d) curDate = d;
    const p = r.provider != null ? String(r.provider).trim() : '';
    if (p) curProvider = p;
    return { ...r, date: curDate, provider: curProvider };
  });
  return filled
    .filter((r) => normalizeSheetString(r.date) && normalizeSheetString(r.provider))
    .map((r) => remapSingaporeHongKongFuelGrades(r));
}

/**
 * Myanmar sheet: one `date` cell per update block, then many `region` rows with a blank date.
 * Forward-fill `date` so rows can be filtered by region and sorted for charts / pager.
 */
/**
 * USA tab: `date`, `state`, `regular`, `midgrade`, `premium`, `diesel` (USD per gallon in the sheet).
 * `regular` is canonicalized to `ron92` (shared with Iraq); prices are stored as USD/L for charts/sort, displayed as USD/gal.
 */
/**
 * Canada tab: `date`, `province`, `entry`, `premium`, `diesel` (CAD/L).
 * `entry` → `ron92` for shared fuel keys; `caProvince` mirrors `usState` wiring.
 */
function normalizeCanadaSheetRows(rows) {
  if (!rows || !rows.length) return [];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const d = normalizeSheetString(r.date);
    const prov = normalizeSheetString(r.province);
    if (!d || !prov) continue;
    const reg = asNumSheetCell(r.entry ?? r.regular);
    const prem = asNumSheetCell(r.premium);
    const die = asNumSheetCell(r.diesel);
    if (reg == null && prem == null && die == null) continue;
    /** @type {Record<string, unknown>} */
    const row = { ...r, date: d, caProvince: prov };
    if (reg != null) row.ron92 = reg;
    if (prem != null) row.premium = prem;
    if (die != null) row.diesel = die;
    out.push(row);
  }
  return out.length ? out : rows;
}

/**
 * Mexico tab: `date`, `state` (or `estado`), `regular`/`magna`, `premium`, `diesel` (MXN/L).
 * `regular`/`magna` → `ron92`; `mxState` mirrors `caProvince` wiring.
 */
function normalizeMexicoSheetRows(rows) {
  if (!rows || !rows.length) return [];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const d = normalizeSheetString(r.date);
    const st = normalizeSheetString(r.state || r.estado || r.province);
    if (!d || !st) continue;
    const reg = asNumSheetCell(r.regular ?? r.magna ?? r.ron92);
    const prem = asNumSheetCell(r.premium);
    const die = asNumSheetCell(r.diesel);
    if (reg == null && prem == null && die == null) continue;
    /** @type {Record<string, unknown>} */
    const row = { ...r, date: d, mxState: st };
    if (reg != null) row.ron92 = reg;
    if (prem != null) row.premium = prem;
    if (die != null) row.diesel = die;
    out.push(row);
  }
  return out.length ? out : rows;
}

/**
 * Australia tab: `date`, `state`, `regular`, `premium`, `diesel` (AUD/L).
 * `regular` → `ron95`; `premium` → `ron98`; `auState` mirrors `caProvince` wiring.
 */
function normalizeAustraliaSheetRows(rows) {
  if (!rows || !rows.length) return [];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const d = normalizeSheetString(r.date);
    const st = normalizeSheetString(r.state);
    if (!d || !st) continue;
    const reg = asNumSheetCell(r.regular);
    const prem = asNumSheetCell(r.premium);
    const die = asNumSheetCell(r.diesel);
    if (reg == null && prem == null && die == null) continue;
    /** @type {Record<string, unknown>} */
    const row = { ...r, date: d, auState: st };
    if (reg != null) row.ron95 = reg;
    if (prem != null) row.ron98 = prem;
    if (die != null) row.diesel = die;
    out.push(row);
  }
  return out.length ? out : rows;
}

/**
 * New Zealand tab: `date`, `region`, `regular`, `premium`, `diesel` (NZD/L).
 * `regular` → `ron95`; `premium` → `ron98`; `nzRegion` mirrors `auState` wiring.
 */
function normalizeNewZealandSheetRows(rows) {
  if (!rows || !rows.length) return [];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const d = normalizeSheetString(r.date);
    const regName = normalizeSheetString(r.region);
    if (!d || !regName) continue;
    const reg = asNumSheetCell(r.regular);
    const prem = asNumSheetCell(r.premium);
    const die = asNumSheetCell(r.diesel);
    if (reg == null && prem == null && die == null) continue;
    /** @type {Record<string, unknown>} */
    const row = { ...r, date: d, nzRegion: regName };
    if (reg != null) row.ron95 = reg;
    if (prem != null) row.ron98 = prem;
    if (die != null) row.diesel = die;
    out.push(row);
  }
  return out.length ? out : rows;
}

/** Poland tab still publishes EUR/L (~1.5); convert to PLN/L using config USD_RATES cross-rate. */
function polandSheetEurToPlnMultiplier() {
  const eur =
    typeof USD_RATES !== 'undefined' && Number.isFinite(USD_RATES.EUR) && USD_RATES.EUR > 0
      ? USD_RATES.EUR
      : 0.86;
  const pln =
    typeof USD_RATES !== 'undefined' && Number.isFinite(USD_RATES.PLN) && USD_RATES.PLN > 0
      ? USD_RATES.PLN
      : 0.2745761;
  return eur / pln;
}

function normalizePolandSheetRows(rows) {
  if (!rows || !rows.length) return rows;
  const mult = polandSheetEurToPlnMultiplier();
  const keys = ['regular', 'premium', 'diesel', 'ron92', 'ron95', 'ron98', 'midgrade'];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    /** @type {Record<string, unknown>} */
    const row = { ...r };
    let hit = false;
    for (const k of keys) {
      const v = asNumSheetCell(row[k]);
      if (v == null || !Number.isFinite(v)) continue;
      row[k] = v * mult;
      hit = true;
    }
    if (hit) out.push(row);
  }
  return out.length ? out : rows;
}

function normalizeUsaSheetRows(rows) {
  if (!rows || !rows.length) return [];
  const gal =
    typeof US_GALLON_LITERS === 'number' && US_GALLON_LITERS > 0 ? US_GALLON_LITERS : 3.785411784;
  const keys = ['ron92', 'midgrade', 'premium', 'diesel'];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const d = normalizeSheetString(r.date);
    const st = normalizeSheetString(r.state);
    if (!d || !st) continue;
    const mapped = remapFuelColumns(r, {
      entry: 'ron92',
      regular: 'midgrade',
      premium: 'premium',
      _remove: ['entry', 'regular'],
    });
    /** @type {Record<string, unknown>} */
    const row = { ...mapped, date: d, state: st };
    let hasPrice = false;
    for (const k of keys) {
      const rawVal = asNumSheetCell(row[k]);
      if (rawVal == null) continue;
      row[k] = rawVal / gal;
      hasPrice = true;
    }
    if (hasPrice) out.push(row);
  }
  return out.length ? out : rows;
}

function normalizeMyanmarSheetRows(rows) {
  if (!rows || !rows.length) return [];
  let curDate = '';
  const filled = rows.map((r) => {
    /* Sheet header may be `p` or `date` depending on how the tab was last edited. */
    const raw = r.date != null ? r.date : r.p;
    const d = raw != null ? String(raw).trim() : '';
    if (d) curDate = d;
    return { ...r, date: curDate };
  });
  return filled
    .map((r) => {
      const reg = normalizeSheetString(r.region || r.state_region || '');
      return reg ? { ...r, region: reg } : r;
    })
    .filter((r) => normalizeSheetString(r.date) && normalizeSheetString(r.region || r.state_region || ''));
}

/** City/region label from India tab (`region` or `city` column). */
function indiaSheetRegionName(r) {
  if (!r || typeof r !== 'object') return '';
  let reg = normalizeSheetString(r.region || r.city || '');
  if (/^kalkota$/i.test(reg)) reg = 'Kolkata';
  return reg;
}

/**
 * India tab: regional `date`+`city`/`region`+`ron92`+`diesel` (metros), or `ron91` regional, or
 * China-style national `ron92`+`ron95`. Metro rows copy `city`→`region` and mirror `ron92` into `ron95`/`ron98`.
 */
function normalizeIndiaSheetRows(rows) {
  if (!rows || !rows.length) return rows;
  const hasChinaStyle = rows.some(
    (r) => asNumSheetCell(r?.ron92) != null && asNumSheetCell(r?.ron95) != null,
  );
  if (hasChinaStyle) return rows;

  const hasMetroRon92 = rows.some((r) => {
    const reg = indiaSheetRegionName(r);
    return reg && asNumSheetCell(r?.ron92) != null;
  });
  const hasRon91Regional = rows.some((r) => {
    const reg = indiaSheetRegionName(r);
    return reg && asNumSheetCell(r?.ron91) != null;
  });

  if (hasMetroRon92 && !hasRon91Regional) {
    const out = [];
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      const d = normalizeSheetString(r.date);
      if (!d) continue;
      const reg = indiaSheetRegionName(r);
      const ron92 = asNumSheetCell(r.ron92 ?? r.entry);
      const diesel = asNumSheetCell(r.diesel);
      const ron = ron92 != null && Number.isFinite(ron92) ? ron92 : null;
      const die = diesel != null && Number.isFinite(diesel) ? diesel : null;
      if (!reg || (ron == null && die == null)) continue;
      /** @type {Record<string, unknown>} */
      const row = { ...r, date: d, region: reg };
      if (ron != null) {
        row.ron95 = ron;
        row.ron98 = ron;
      }
      if (die != null) row.diesel = die;
      mirrorNationalFuelGradeAliasesOnRow(row);
      out.push(row);
    }
    return out.length ? out : rows;
  }

  const hasRon91 = rows.some((r) => asNumSheetCell(r?.ron91) != null);
  if (!hasRon91) return rows;

  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const d = normalizeSheetString(r.date);
    if (!d) continue;
    const reg = indiaSheetRegionName(r);
    const g = asNumSheetCell(r.ron91);
    const diesel = asNumSheetCell(r.diesel);
    const ron = g != null && Number.isFinite(g) ? g : null;
    const die = diesel != null && Number.isFinite(diesel) ? diesel : null;
    if (ron == null && die == null) continue;
    /** @type {Record<string, unknown>} */
    const row = { ...r, date: d };
    if (reg) row.region = reg;
    if (ron != null) {
      row.ron92 = ron;
      row.ron95 = ron;
      row.ron98 = ron;
    }
    if (die != null) row.diesel = die;
    mirrorNationalFuelGradeAliasesOnRow(row);
    out.push(row);
  }
  return out.length ? out : rows;
}

/**
 * Mongolia tab: often `date`, `a92` (mapped to `ron92` in headers), `diesel` — no separate RON95/98 columns.
 * Duplicate the single petrol price into `ron95` / `ron98` so highlights and charts match the China-style UI.
 */
function normalizeMongoliaSheetRows(rows) {
  if (!rows || !rows.length) return rows;
  return rows.map((r) => {
    if (!r || typeof r !== 'object') return r;
    const out = { ...r };
    mirrorNationalFuelGradeAliasesOnRow(out);
    const base = asNumSheetCell(out.ron92);
    if (base == null) return r;
    if (asNumSheetCell(out.ron95) == null) out.ron95 = base;
    if (asNumSheetCell(out.ron98) == null) out.ron98 = base;
    return out;
  });
}

/**
 * Copy alternate petrol column keys into the grades the dashboard expects (`ron92` / `ron95`),
 * without overwriting when the sheet already has distinct grades (e.g. Gulf RON91+95+98).
 */
function mirrorNationalFuelGradeAliasesOnRow(row) {
  if (!row || typeof row !== 'object') return;
  const has = (k) => asNumSheetCell(row[k]) != null;
  const copy = (from, to) => {
    if (!has(to) && has(from)) row[to] = row[from];
  };
  copy('ron91', 'ron92');
  copy('ron95', 'ron92');
  copy('ron91', 'ron95');
  copy('gasoline', 'ron92');
  copy('gasoline', 'ron95');
  copy('ron92', 'ron95');
  copy('ron92', 'ron98');
}

/** Run {@link mirrorNationalFuelGradeAliasesOnRow} on every row after country-specific parsers. */
function normalizeNationalFuelGradeAliases(rows) {
  if (!rows || !rows.length) return rows;
  return rows.map((r) => {
    if (!r || typeof r !== 'object') return r;
    /* Singapore / Hong Kong brand rows: each provider sells different grades; never invent ron92/ron98 from other columns. */
    if (normalizeSheetString(r.provider)) {
      return { ...r };
    }
    const out = { ...r };
    mirrorNationalFuelGradeAliasesOnRow(out);
    return out;
  });
}

/**
 * Bangladesh / Sri Lanka / Nepal tabs: friendly petrol + diesel column titles → `ron92` + `diesel`; drop undated rows.
 */
/** Drop rows with no parseable `date` (notes-only or spacer rows on national tabs). */
function normalizeDatedNationalFuelRows(rows) {
  if (!rows || !rows.length) return rows;
  return rows.filter((r) => r && normalizeSheetString(r.date));
}

function normalizePetrolDieselSheetRows(rows) {
  if (!rows || !rows.length) return rows;
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const d = normalizeSheetString(r.date);
    if (!d) continue;
    /** @type {Record<string, unknown>} */
    const row = { ...r, date: d };
    for (const k of Object.keys(r)) {
      if (k === 'date' || k === 'region') continue;
      const lk = String(k).toLowerCase();
      const v = r[k];
      if (/\bdiesel\b/i.test(lk)) row.diesel = v;
      else if (/\bpetrol\b/i.test(lk) || /\bgasoline\b/i.test(lk)) row.ron92 = v;
    }
    mirrorNationalFuelGradeAliasesOnRow(row);
    if (asNumSheetCell(row.ron92) != null || asNumSheetCell(row.diesel) != null) out.push(row);
  }
  return out.length ? out : rows;
}

/**
 * Pakistan tab: sometimes only `ron92` + `diesel`. Fill missing higher grades from RON92 for chart keys.
 */
function normalizePakistanSheetRows(rows) {
  if (!rows || !rows.length) return rows;
  return rows.map((r) => {
    if (!r || typeof r !== 'object') return r;
    const r92 = asNumSheetCell(r.ron92);
    const r91 = asNumSheetCell(r.ron91);
    const src = r92 != null ? r92 : r91;
    if (src == null) return r;
    const out = { ...r };
    if (asNumSheetCell(out.ron95) == null) out.ron95 = src;
    if (asNumSheetCell(out.ron98) == null) out.ron98 = src;
    return out;
  });
}

/** Area / subnational key from a Vietnam sheet row (header aliases + `area_2` duplicate keys). */
function rowVietnamAreaKey(row) {
  if (!row || typeof row !== 'object') return '';
  const keys = Object.keys(row).sort((a, b) => a.localeCompare(b));
  for (const k of keys) {
    if (!/^(area(_[0-9]+)?|pricing_area|zone|location)$/i.test(k)) continue;
    const s = normalizeSheetString(row[k]);
    if (s) return s;
  }
  return '';
}

/**
 * Canonical sheet key for Vietnam `area` (e.g. `Area 1`, `AREA-2`, `area_1` → `area_1`).
 * Non-matching names (custom region labels) pass through `normalizeSheetString`.
 */
function canonVietnamAreaKey(raw) {
  const s = normalizeSheetString(raw).toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const m = /^area\s*[_-]?\s*(\d+)$/.exec(s);
  if (m) return `area_${m[1]}`;
  return normalizeSheetString(raw);
}

/** Copy rows with a single stable `area` field for filtering, charts, and search. */
function normalizeVietnamSheetRows(rows) {
  if (!rows || !rows.length) return [];
  return rows.map((r) => {
    const merged = rowVietnamAreaKey(r) || normalizeSheetString(r.area);
    const canon = canonVietnamAreaKey(merged);
    const a = canon || merged;
    return { ...r, area: a };
  });
}

/** Unique provider names from normalized Singapore rows, sorted for stable cycling. */
function sortedSingaporeProviders(rows) {
  const set = new Set();
  for (const r of rows || []) {
    const p = normalizeSheetString(r.provider);
    if (p) set.add(p);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Pick stored provider from localStorage if it exists in the sheet; else first sorted name. */
function resolveSingaporeProviderSelection(rows) {
  const list = sortedSingaporeProviders(rows);
  if (!list.length) return '';
  let stored = '';
  try {
    stored = typeof localStorage !== 'undefined' ? (localStorage.getItem('terminal_sg_provider') || '') : '';
  } catch (_) {
    stored = '';
  }
  const w = normalizeSheetString(stored);
  const hit = list.find((p) => normalizeSheetString(p) === w);
  return hit || list[0];
}

/** Hong Kong sheet uses the same `provider` column pattern as Singapore; storage key is separate. */
function resolveHongKongProviderSelection(rows) {
  const list = sortedSingaporeProviders(rows);
  if (!list.length) return '';
  let stored = '';
  try {
    stored = typeof localStorage !== 'undefined' ? (localStorage.getItem('terminal_hk_provider') || '') : '';
  } catch (_) {
    stored = '';
  }
  const w = normalizeSheetString(stored);
  const hit = list.find((p) => normalizeSheetString(p) === w);
  return hit || list[0];
}

/**
 * Legacy: one row per date with mean prices across providers (when the sheet has no provider column).
 */
function aggregateSingaporeProviderRows(rows) {
  if (!rows || !rows.length) return [];
  let curDate = '';
  const filled = rows.map((r) => {
    const cell = r.date != null ? String(r.date).trim() : '';
    if (cell) curDate = cell;
    return { ...r, date: curDate };
  });
  const byDate = new Map();
  for (const r of filled) {
    const d = r.date && String(r.date).trim();
    if (!d) continue;
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d).push(r);
  }
  function avg(group, key) {
    const nums = group.map((x) => parseFloat(x[key])).filter((n) => Number.isFinite(n));
    if (!nums.length) return '';
    const v = nums.reduce((a, b) => a + b, 0) / nums.length;
    return (Math.round(v * 1000) / 1000).toString();
  }
  const keys = ['ron92', 'ron95', 'ron98', 'diesel'];
  const out = [];
  for (const [date, group] of byDate) {
    const row = { date };
    for (const k of keys) row[k] = avg(group, k);
    out.push(row);
  }
  out.sort((a, b) => parseRowDateMs(a.date) - parseRowDateMs(b.date));
  return rowsWithinSheetPublishWindow(out);
}

/**
 * Parse a CSV string into an array of row objects keyed by canonical header names.
 * @param {string} text
 * @param {{ headerRowIndex?: number }} [options] - optional fixed header line index; omit to auto-detect.
 */
function parseCSV(text, options = {}) {
  const rawLines = text.trim().split(/\r?\n/).filter((ln) => ln.length > 0);
  const lineArrays = rawLines.map(splitCSVLine);
  if (!lineArrays.length) return [];

  let headerRowIndex = options.headerRowIndex;
  if (!Number.isInteger(headerRowIndex) || headerRowIndex < 0) {
    headerRowIndex = detectHeaderRowIndex(lineArrays);
  }
  if (lineArrays.length <= headerRowIndex) return [];

  const rawHeaders = lineArrays[headerRowIndex];
  const headers = rawHeaders.map(canonicalFuelHeader);
  const used = Object.create(null);
  const uniqueHeaders = headers.map((h, i) => {
    let key = h || `col_${i}`;
    if (used[key]) {
      let n = 2;
      while (used[`${key}_${n}`]) n++;
      key = `${key}_${n}`;
    }
    used[key] = true;
    return key;
  });

  return lineArrays.slice(headerRowIndex + 1)
    .map((cells) => {
      const obj = {};
      uniqueHeaders.forEach((key, i) => {
        if (!key) return;
        obj[key] = cells[i];
      });
      return obj;
    })
    .filter((obj) => Object.values(obj).some((v) => v != null && String(v).trim() !== ''));
}

/** Parse a date cell to UTC milliseconds. Handles ISO YYYY-MM-DD, D/M/Y, Sheets serial days, and Date.parse fallback. */
function parseRowDateMs(v) {
  if (v == null || v === '') return NaN;
  const s = String(v).trim();
  // Google Sheets CSV often exports dates as serial day counts from 1899-12-30 (UTC).
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    if (n >= 35000 && n <= 65000) {
      return Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000;
    }
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3]);
  /* Slash dates are month-first (M/D/Y), the way Google Sheets writes them in
     an en-US workbook; Myanmar's tab is written that way. A first number over
     12 can only be a day, so D/M/Y still reads. Reading "05/11/2026" day-first
     put May's prices on 5 November and shuffled Myanmar's whole history. */
  const sl = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s|$)/);
  if (sl) {
    const a = +sl[1], b = +sl[2], y = +sl[3];
    const [m, d] = a > 12 ? [b, a] : [a, b];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return Date.UTC(y, m - 1, d);
  }
  const t = new Date(s).getTime();
  return Number.isFinite(t) ? t : NaN;
}

/**
 * Latest row date we treat as published. Rows beyond this are ignored for “as of” / spot / charts
 * (guards against sheet typos e.g. `2026-12-04` instead of `2026-05-04`). Grace covers TZ + early sheet rows.
 * @param {number} [graceDays=14]
 */
function sheetLatestCutoffMs(graceDays) {
  const defaultGrace =
    typeof SHEET_FUTURE_DATE_GRACE_DAYS === 'number' && SHEET_FUTURE_DATE_GRACE_DAYS >= 0
      ? SHEET_FUTURE_DATE_GRACE_DAYS
      : 14;
  const g = graceDays != null ? Number(graceDays) : defaultGrace;
  const days = Number.isFinite(g) && g >= 0 ? g : defaultGrace;
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days);
}

/** True when a sheet date is not unreasonably far in the future. */
function isRowDateWithinSheetCutoff(dateVal, graceDays = 14) {
  const t = parseRowDateMs(dateVal);
  return Number.isFinite(t) && t <= sheetLatestCutoffMs(graceDays);
}

/** Drop far-future dated rows; if that would remove everything, return the input unchanged. */
function rowsWithinSheetPublishWindow(rows, graceDays = 14) {
  const src = rows || [];
  const kept = src.filter((r) => isRowDateWithinSheetCutoff(r?.date, graceDays));
  return kept.length ? kept : src;
}

function sortRowsByDate(rows) {
  const withDate = (rows || []).slice().filter((r) => r?.date);
  const eligible = withDate.filter((r) => isRowDateWithinSheetCutoff(r.date));
  const pool = eligible.length ? eligible : withDate;
  return pool.sort((a, b) => {
    const ta = parseRowDateMs(a.date);
    const tb = parseRowDateMs(b.date);
    if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb;
    if (Number.isFinite(ta)) return -1;
    if (Number.isFinite(tb)) return 1;
    return String(a.date).localeCompare(String(b.date));
  });
}

/**
 * Pick the highlight row with the latest parseable date (tie: last in array).
 * Prev is the nearest row with a strictly older date for week-on-week deltas.
 */
function selectLatestHighlightRow(sortedAsc) {
  const rows = rowsWithinSheetPublishWindow(sortedAsc || []);
  if (!rows.length) return { row: {}, prev: null };

  let bestMs = -Infinity;
  let bestI = -1;
  for (let i = 0; i < rows.length; i++) {
    const t = parseRowDateMs(rows[i].date);
    if (Number.isFinite(t) && t >= bestMs) {
      bestMs = t;
      bestI = i;
    }
  }
  if (bestI < 0) {
    const row = rows[rows.length - 1] || {};
    return { row, prev: rows.length >= 2 ? rows[rows.length - 2] : null };
  }

  const row = rows[bestI];
  let prev = null;
  for (let j = bestI - 1; j >= 0; j--) {
    const t = parseRowDateMs(rows[j].date);
    if (Number.isFinite(t) && t < bestMs) {
      prev = rows[j];
      break;
    }
  }
  return { row, prev };
}

/** Format a row's date for UI; uses parsed instant so Sheets serials match the sheet. */
function fmtDateFromRow(r) {
  if (!r || r.date == null || String(r.date).trim() === '') return '—';
  const t = parseRowDateMs(r.date);
  if (Number.isFinite(t)) {
    return new Date(t).toLocaleDateString(ppxIntlLocale(), { year: 'numeric', month: 'short', day: 'numeric' });
  }
  return fmtDate(r.date);
}

function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString(ppxIntlLocale(), { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * en-US style with comma thousands (e.g. 1,234,567.89).
 * Sanitizes fraction-digit args: NaN would reach toLocaleString and throw RangeError.
 * @param {number} n
 * @param {number} [minFractionDigits=0]
 * @param {number} [maxFractionDigits] defaults to minFractionDigits
 */
/**
 * The active Intl locale, with Latin digits pinned. Falls back to en-US before
 * i18n boots (or on pages that don't load it).
 *
 * `-u-nu-latn` matters: several locales (notably Arabic) otherwise render
 * Arabic-Indic digits, and a price should always read "3.37", never "٣٫٣٧".
 */
function ppxIntlLocale() {
  try {
    if (window.ppxI18n && typeof window.ppxI18n.intlLocale === 'function') {
      return window.ppxI18n.intlLocale();
    }
  } catch (_) {}
  return 'en-US-u-nu-latn';
}

/**
 * Decimal separator is a user choice, not a locale or currency one.
 *
 * Default is a dot ("3.37"). Users who want the continental convention flip
 * "Use comma decimals" in Settings → Currency, which switches every number to
 * "3,37" (and grouping to "1.234,56"). Deliberately NOT keyed off the UI
 * language: a French speaker reading Malaysian prices may well still want dots.
 */
const PPX_DECIMALS_KEY = 'ppx:decimals';

function ppxCommaDecimals() {
  try {
    return localStorage.getItem(PPX_DECIMALS_KEY) === 'comma';
  } catch (_) {
    return false;
  }
}

function ppxSetCommaDecimals(on) {
  try {
    if (on) localStorage.setItem(PPX_DECIMALS_KEY, 'comma');
    else localStorage.removeItem(PPX_DECIMALS_KEY);
  } catch (_) {}
}

/**
 * Appearance preference: light | dark | system (Device / prefers-color-scheme).
 * Storage key `ppx:theme`. Also accepts legacy keys/values if already set.
 */
const PPX_THEME_KEY = 'ppx:theme';
const PPX_THEME_LEGACY_KEYS = ['ppx_theme', 'app_theme', 'theme'];

function ppxNormalizeThemePref(raw) {
  if (!raw) return null;
  var v = String(raw).trim().toLowerCase();
  if (v === 'device' || v === 'auto' || v === 'os') v = 'system';
  if (v === 'light' || v === 'dark' || v === 'system') return v;
  return null;
}

function ppxThemePref() {
  try {
    var n = ppxNormalizeThemePref(localStorage.getItem(PPX_THEME_KEY));
    if (n) return n;
    for (var i = 0; i < PPX_THEME_LEGACY_KEYS.length; i++) {
      n = ppxNormalizeThemePref(localStorage.getItem(PPX_THEME_LEGACY_KEYS[i]));
      if (n) return n;
    }
  } catch (_) {}
  return 'system';
}

function ppxResolvedTheme(pref) {
  var p = pref || ppxThemePref();
  if (p === 'light' || p === 'dark') return p;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch (_) {}
  return 'light';
}

function ppxApplyTheme(pref) {
  var p = pref || ppxThemePref();
  var resolved = ppxResolvedTheme(p);
  try {
    var root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.style.colorScheme = resolved;
  } catch (_) {}
  try {
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length) {
      var color = resolved === 'dark' ? '#0c0c0c' : '#ffffff';
      metas.forEach(function (m) {
        m.removeAttribute('media');
        m.setAttribute('content', color);
      });
    }
  } catch (_) {}
  return resolved;
}

function ppxSetThemePref(pref) {
  var n = ppxNormalizeThemePref(pref) || 'system';
  try {
    localStorage.setItem(PPX_THEME_KEY, n);
  } catch (_) {}
  ppxApplyTheme(n);
  try {
    if (typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('ppx:theme', { detail: { pref: n } }));
    }
  } catch (_) {}
  return n;
}

if (typeof window !== 'undefined') {
  window.ppxThemePref = ppxThemePref;
  window.ppxResolvedTheme = ppxResolvedTheme;
  window.ppxApplyTheme = ppxApplyTheme;
  window.ppxSetThemePref = ppxSetThemePref;
  window.ppxCommaDecimals = ppxCommaDecimals;
  window.ppxSetCommaDecimals = ppxSetCommaDecimals;
  try {
    if (window.matchMedia) {
      var _ppxThemeMq = window.matchMedia('(prefers-color-scheme: dark)');
      var _ppxThemeOnScheme = function () {
        if (ppxThemePref() === 'system') ppxApplyTheme('system');
      };
      if (typeof _ppxThemeMq.addEventListener === 'function') {
        _ppxThemeMq.addEventListener('change', _ppxThemeOnScheme);
      } else if (typeof _ppxThemeMq.addListener === 'function') {
        _ppxThemeMq.addListener(_ppxThemeOnScheme);
      }
    }
    ppxApplyTheme();
  } catch (_) {}
}

/** de-DE → "1.234,56"; en-US → "1,234.56". Latin digits pinned in both. */
function ppxNumberLocale() {
  return ppxCommaDecimals() ? 'de-DE-u-nu-latn' : 'en-US-u-nu-latn';
}

/** Kept for the price call sites; the currency no longer decides the separator. */
function formatCurrencyNumber(n, _ccy, minFractionDigits = 0, maxFractionDigits) {
  return formatNumberCommas(n, minFractionDigits, maxFractionDigits);
}

/**
 * Every number in the app — prices, deltas, percentages, counts — so the
 * separator is consistent everywhere and never shifts with the UI language.
 */
function formatNumberCommas(n, minFractionDigits = 0, maxFractionDigits, localeOverride) {
  try {
    if (!Number.isFinite(n)) return '';
    let min = Number(minFractionDigits);
    let max = maxFractionDigits != null ? Number(maxFractionDigits) : min;
    if (!Number.isFinite(min) || min < 0) min = 0;
    if (!Number.isFinite(max) || max < 0) max = 0;
    if (min > max) max = min;
    min = Math.min(20, Math.floor(min));
    max = Math.min(20, Math.floor(max));
    return n.toLocaleString(localeOverride || ppxNumberLocale(), {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    });
  } catch (_) {
    try {
      const x = Number(n);
      if (!Number.isFinite(x)) return '';
      return String(x);
    } catch (__) {
      return '';
    }
  }
}

function fmtPerL(sym, n, decimals = 2, countryId, unitOverride) {
  const x = parseFloat(String(n == null ? '' : n).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) return '—';
  const dec =
    Number.isFinite(decimals) && decimals >= 0 ? Math.min(20, Math.floor(decimals)) : 2;
  const v = x * ppxUnitMult(countryId, unitOverride);
  return `${sym} ${formatCurrencyNumber(v, sym, dec, dec)}${ppxUnitSuffix(countryId, unitOverride)}`;
}

/** US retail prices are shown per gallon (sheet is USD/gal; app stores USD/L internally). */
function ppxUsGallonLiters() {
  return typeof US_GALLON_LITERS === 'number' && US_GALLON_LITERS > 0 ? US_GALLON_LITERS : 3.785411784;
}

/**
 * Volume unit for DISPLAY. Storage is always per litre; this decides what the
 * user sees.
 *
 *   'auto' (default) — each market's own convention: the US quotes per gallon,
 *                      everyone else per litre. This is the behaviour that
 *                      shipped before the setting existed.
 *   'L' / 'gal'      — force one unit everywhere, including the US.
 *
 * Every price path already asks ppxCountryUsesUsdPerGallon(countryId), so this
 * single function flips the whole app.
 */
const PPX_UNIT_KEY = 'ppx:unit';

/**
 * `?unit=l|gal` from the link that opened this view, read once (this is on the
 * hot path for every price). Cleared as soon as the user picks a unit — their own
 * choice beats the link they arrived on.
 */
let _ppxUrlUnit;
function ppxUrlUnitOverride() {
  if (_ppxUrlUnit === undefined) {
    let v = null;
    try {
      const raw = new URLSearchParams(window.location.search || '').get('unit');
      const t = raw == null ? '' : String(raw).trim().toLowerCase();
      if (t === 'l' || t === 'litre' || t === 'liter') v = 'L';
      else if (t === 'gal' || t === 'gallon') v = 'gal';
    } catch (_) {}
    _ppxUrlUnit = v;
  }
  return _ppxUrlUnit;
}

function ppxUnitPref() {
  const fromUrl = ppxUrlUnitOverride();
  if (fromUrl) return fromUrl;
  try {
    const v = localStorage.getItem(PPX_UNIT_KEY);
    return v === 'L' || v === 'gal' ? v : 'auto';
  } catch (_) {
    return 'auto';
  }
}

function ppxSetUnitPref(v) {
  _ppxUrlUnit = null;
  try {
    if (v === 'L' || v === 'gal') localStorage.setItem(PPX_UNIT_KEY, v);
    else localStorage.removeItem(PPX_UNIT_KEY);
  } catch (_) {}
  try {
    if (typeof window !== 'undefined' && typeof window.ppxSyncUrlState === 'function') {
      window.ppxSyncUrlState();
    }
  } catch (_) {}
}

/** True when prices for this market should be shown per US gallon. */
function ppxCountryUsesUsdPerGallon(countryId) {
  const pref = ppxUnitPref();
  if (pref === 'gal') return true;
  if (pref === 'L') return false;
  return +countryId === 840;
}

/**
 * Same question, but a caller may force the answer. Ranked tables pass 'L' so a
 * sorted column can't interleave /L and /gal figures — the order looks wrong
 * even when it isn't. `unitOverride` unset ⇒ the market's own convention.
 */
function ppxUsesGallon(countryId, unitOverride) {
  if (unitOverride === 'gal') return true;
  if (unitOverride === 'L') return false;
  return ppxCountryUsesUsdPerGallon(countryId);
}

/** Multiplier from a per-litre value to the displayed unit, and its suffix. */
function ppxUnitMult(countryId, unitOverride) {
  return ppxUsesGallon(countryId, unitOverride) ? ppxUsGallonLiters() : 1;
}

function ppxUnitSuffix(countryId, unitOverride) {
  return ppxUsesGallon(countryId, unitOverride) ? '/gal' : '/L';
}

/**
 * Format a USD price stored per litre for display (USA → USD/gal).
 * @param {number|string} usdPerLiter
 * @param {number|null|undefined} countryId
 */
function formatUsdSpotDisplay(usdPerLiter, countryId, minDec = 2, maxDec = 2, unitOverride) {
  const x = parseFloat(String(usdPerLiter == null ? '' : usdPerLiter).replace(/,/g, '').trim());
  if (!Number.isFinite(x)) return '—';
  const min = Number.isFinite(minDec) ? Math.min(20, Math.floor(minDec)) : 2;
  const max = Number.isFinite(maxDec) ? Math.min(20, Math.floor(maxDec)) : min;
  if (ppxUsesGallon(countryId, unitOverride)) {
    return `$${formatNumberCommas(x * ppxUsGallonLiters(), min, max)}/gal`;
  }
  return `$${formatNumberCommas(x, min, max)}/L`;
}

/**
 * Format USD absolute change between two per-litre values (USA → per gallon).
 */
function formatUsdDeltaDisplay(curPerLiter, prevPerLiter, countryId, minDec = 2, maxDec = 2) {
  const cur = parseFloat(String(curPerLiter).replace(/,/g, ''));
  const prev = parseFloat(String(prevPerLiter).replace(/,/g, ''));
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return '-';
  const gal = ppxCountryUsesUsdPerGallon(countryId) ? ppxUsGallonLiters() : 1;
  const diff = (cur - prev) * gal;
  if (Math.abs(diff) < 1e-9) return '-';
  const min = Number.isFinite(minDec) ? Math.min(20, Math.floor(minDec)) : 2;
  const max = Number.isFinite(maxDec) ? Math.min(20, Math.floor(maxDec)) : min;
  const mag = formatNumberCommas(Math.abs(diff), min, max);
  if (diff > 0) return `+$${mag}`;
  return `-$${mag}`;
}

// ── Geography helpers ────────────────────────────────────────────────────────

/**
 * Returns MY region key 'Semenanjung' (West Malaysia) or 'SabahSarawak' (East Malaysia) from click coordinates.
 * Uses rough bounding boxes; good enough for map-click UX.
 * Always picks one side (lon tiebreaker) — for IP Near You prefer
 * {@link malaysiaRegionFromLngLatStrict} which returns null when ambiguous.
 */
function malaysiaRegionFromLngLat(lon, lat) {
  const strict = malaysiaRegionFromLngLatStrict(lon, lat);
  if (strict) return strict;
  // Overlap or neither: use longitude as tiebreaker (map-click UX)
  return lon >= 106.5 ? 'SabahSarawak' : 'Semenanjung';
}

/**
 * Clear West vs East only — null when ambiguous (South China Sea gap / outside).
 * Used by Near You so unclear IP geo keeps both Malaysia sub-markets.
 * @returns {'Semenanjung'|'SabahSarawak'|null}
 */
function malaysiaRegionFromLngLatStrict(lon, lat) {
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
 * Returns the nearest Indonesian city name to given coordinates.
 * Falls back to 'Jakarta'. Requires ID_CITY_LONLAT from config.js.
 */
function indonesiaCityFromLngLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return 'Jakarta';
  let best = 'Jakarta';
  let bestD = Infinity;
  for (const [city, ll] of Object.entries(ID_CITY_LONLAT)) {
    const dx = lon - ll[0];
    const dy = lat - ll[1];
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = city; }
  }
  return best;
}

/**
 * Nearest Lao province name for map clicks. Requires LA_PROVINCE_LONLAT from config.js.
 */
function laosProvinceFromLngLat(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return 'Vientiane Capital';
  let best = 'Vientiane Capital';
  let bestD = Infinity;
  for (const [prov, ll] of Object.entries(LA_PROVINCE_LONLAT)) {
    const dx = lon - ll[0];
    const dy = lat - ll[1];
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = prov;
    }
  }
  return best;
}

// ── CSS helpers ──────────────────────────────────────────────────────────────

/** Read a CSS custom property value from :root, with a fallback. */
function cssVar(name, fallback = '') {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch (_) {
    return fallback;
  }
}

// ── Color helpers ────────────────────────────────────────────────────────────

/**
 * Returns a color string with its alpha replaced by `a` (0–1).
 * Accepts #RGB, #RRGGBB, rgb(), rgba().
 */
function withAlpha(color, a) {
  if (!color) return color;
  const s = String(color).trim();
  if (/^rgba?\(/i.test(s)) {
    return s.replace(/^rgba?\(([^)]+)\)/i, (_, inner) => {
      const parts = inner.split(',').map(p => p.trim());
      if (parts.length < 3) return s;
      return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${a})`;
    });
  }
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) {
    const hex = s.slice(1);
    const full = hex.length === 3 ? hex.split('').map(ch => ch + ch).join('') : hex;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return s;
}

// ── Array helpers ────────────────────────────────────────────────────────────

/** Return the last `n` elements of `arr`. */
function takeLastN(arr, n) {
  return arr.slice(Math.max(0, arr.length - n));
}

/**
 * From date-sorted ascending rows, keep rows whose date falls within the lookback window
 * ending at the newest row (see CHART_HISTORY_LOOKBACK_DAYS in config.js, default 90 days).
 * @param {number} [lookbackDays] optional override (e.g. DASHBOARD_DETAIL_CHART_LOOKBACK_DAYS).
 */
function rowsForPriceChart(sortedAsc, lookbackDays) {
  const rows = rowsWithinSheetPublishWindow(sortedAsc || []);
  if (!rows.length) return [];
  const days =
    typeof lookbackDays === 'number' && lookbackDays > 0
      ? lookbackDays
      : typeof CHART_HISTORY_LOOKBACK_DAYS === 'number' && CHART_HISTORY_LOOKBACK_DAYS > 0
        ? CHART_HISTORY_LOOKBACK_DAYS
        : 90;
  const cutoff = sheetLatestCutoffMs();
  let endMs = NaN;
  for (let i = rows.length - 1; i >= 0; i--) {
    const t = parseRowDateMs(rows[i].date);
    if (Number.isFinite(t) && t <= cutoff) {
      endMs = t;
      break;
    }
  }
  if (!Number.isFinite(endMs)) return rows;
  const startMs = endMs - days * 86400000;
  return rows.filter((r) => {
    const t = parseRowDateMs(r.date);
    return Number.isFinite(t) && t >= startMs && t <= cutoff;
  });
}

/** Parse a value as a finite number, or return null. */
function asNum(v) {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Parse sheet/CSV numbers that may include commas, NBSP, or a leading currency symbol.
 */
function asNumSheetCell(v) {
  if (v == null || v === '') return null;
  let s = String(v)
    .replace(/^\ufeff/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/,/g, '')
    .trim();
  s = s
    .replace(/^\s*RM\s*/i, '')
    .replace(/^\s*S\$\s*/i, '')
    .replace(/^\s*[$€£¥]\s*/, '')
    .replace(/\s*USD\s*$/i, '')
    .trim();
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Currency tab `fx_rate` must be the **multiplier** such that: `local_price_per_L × rate = USD_per_L`
 * (i.e. **USD per 1 unit of local currency**).
 *
 * People often paste **local currency per 1 USD** (e.g. 4.2 MYR/$, 17000 IDR/$, 3550 MNT/$). For these
 * markets the correct multiplier is **strictly below 1** (weak units are tiny positives). Any value **≥ 1**
 * is treated as “per USD” and inverted. (Same rule as former “SEA-only” set; extended to INR/MNT/PKR
 * and other sheet-backed codes that were missing and stayed wrong when ≥ 1.)
 */
function normalizeCurrencySheetMultiplier(ccy, v) {
  if (v == null || !Number.isFinite(v) || v <= 0) return v;
  const invertIfPerUsd = new Set([
    'MYR',
    'SGD',
    'BND',
    'IDR',
    'THB',
    'PHP',
    'KHR',
    'LAK',
    'MMK',
    'VND',
    'CNY',
    'TWD',
    'JPY',
    'KRW',
    'HKD',
    'INR',
    'MNT',
    'PKR',
    'BDT',
    'LKR',
    'NPR',
    'BTN',
    'MVR',
    'AFN',
    'KZT',
    'UZS',
    'KGS',
    'TJS',
    'TMT',
    'AUD',
    /* Nordic / CEE: sheets often quote local currency per 1 USD (e.g. ~400 HUF/$, ~26 CZK/$). */
    'DKK',
    'SEK',
    'NOK',
    'CZK',
    'HUF',
    'PLN',
    'RON',
    'BGN',
    'HRK',
    'ISK',
  ]);
  if (!invertIfPerUsd.has(ccy)) return v;
  if (v >= 1) v = 1 / v;
  /**
   * Ultra-weak units: USD per **1** IDR/MNT/VND/… is normally well **below 0.01**.
   * A live sheet had Mongolia `fx_rate` **0.6871** (≈ USD per **1000** MNT, or a ×1000 slip), which made
   * `MNT/L × rate` ~1000× too high. If the value is still in **[0.01, 1)** after the ≥1 inversion rule,
   * treat it as **per-1000 local** once (÷1000).
   */
  const ultraWeakUsdPerOne = new Set(['MNT', 'IDR', 'VND', 'KHR', 'LAK', 'MMK', 'KRW', 'UZS']);
  if (ultraWeakUsdPerOne.has(ccy) && v >= 0.01 && v < 1) v /= 1000;
  return v;
}

// ── Chart helpers ────────────────────────────────────────────────────────────

/**
 * Build chart dataset descriptors from sorted, labelled rows.
 * @param {object[]} rows      - Rows with a `__label` string field.
 * @param {{key:string, label:string, color?:string}[]} keys
 * @param {string[]} labels    - Ordered label strings (matches row.__label).
 * @param {number}   [colorOffset=0] - Starting index into CHART_COLORS.
 */
function buildChartSeries(rows, keys, labels, colorOffset = 0) {
  return keys.map((k, i) => ({
    label: k.label,
    color: k.color || CHART_COLORS[(colorOffset + i) % CHART_COLORS.length],
    data: labels.map(lab => {
      const r = rows.find(x => x.__label === lab);
      return r ? asNum(r[k.key]) : null;
    }),
  }));
}

/**
 * Forecast the next expected published price for one market/fuel series.
 * Cadence comes from the median spacing of recent rows; value is either the last
 * price held flat (subsidised/regulated fuels) or a damped weighted linear trend
 * (market fuels). Returns null whenever the series is too sparse, irregular, or
 * stale to call a next update honestly — callers render no forecast in that case.
 *
 * @param {object[]} seriesAsc - Ascending rows {date, <priceKey>: value} in storage units.
 * @param {string}   priceKey
 * @param {{flat?: boolean, nowMs?: number, steps?: number}} [opts] - flat=true → carry last
 *   price forward; steps = how many future updates to project (default 1, max 6).
 * @returns {{dateMs:number, dateIso:string, value:number, intervalDays:number,
 *   method:'flat'|'trend', points:{dateMs:number, dateIso:string, value:number}[]}|null}
 */
function forecastNextPricePoint(seriesAsc, priceKey, opts) {
  const key = String(priceKey || '').trim();
  if (!key) return null;
  const dayMs = 86400000;
  const nowRaw = opts && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const nowD = new Date(nowRaw);
  const nowMs = Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth(), nowD.getUTCDate());

  // Finite-dated, finite-priced observations, one per day (latest row wins).
  const byDay = new Map();
  for (const r of rowsWithinSheetPublishWindow(seriesAsc || [])) {
    const t = parseRowDateMs(r?.date);
    const v = asNum(r?.[key]);
    if (!Number.isFinite(t) || v == null || !Number.isFinite(v) || v <= 0) continue;
    byDay.set(t, v);
  }
  const obs = [...byDay.entries()].sort((a, b) => a[0] - b[0]).slice(-9);
  if (obs.length < 3) return null;

  const intervals = [];
  for (let i = 1; i < obs.length; i++) {
    const d = (obs[i][0] - obs[i - 1][0]) / dayMs;
    if (d > 0) intervals.push(d);
  }
  if (intervals.length < 2) return null;
  // Cadence from the most recent intervals only: markets often carry sparse
  // seed/backfill rows (yearly) before switching to a real publish rhythm.
  const recent = intervals.slice(-4);
  const sorted = recent.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const median = Math.max(1, sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
  if (median > 45) return null;
  const regular = recent.filter((d) => d >= 0.4 * median && d <= 2.5 * median).length;
  if (regular < recent.length / 2) return null;

  const lastMs = obs[obs.length - 1][0];
  const lastVal = obs[obs.length - 1][1];
  if (nowMs - lastMs > 3 * median * dayMs) return null; // feed overdue by 3+ cycles

  const step = Math.max(1, Math.round(median));
  let nextMs = lastMs + step * dayMs;
  while (nextMs < nowMs) nextMs += step * dayMs;
  const isoOf = (ms) => {
    const d = new Date(ms);
    return (
      d.getUTCFullYear() +
      '-' + String(d.getUTCMonth() + 1).padStart(2, '0') +
      '-' + String(d.getUTCDate()).padStart(2, '0')
    );
  };

  let method = 'flat';
  let slope = 0;
  if (!(opts && opts.flat)) {
    method = 'trend';
    // Only fit the trend on points inside the current publish rhythm — old
    // seed/backfill rows hundreds of days back would dominate the slope.
    const trendWindowMs = 8 * median * dayMs;
    const pts = obs.slice(-6).filter((o) => lastMs - o[0] <= trendWindowMs);
    let sw = 0, sx = 0, sy = 0;
    pts.forEach(([t, v], j) => {
      const w = j + 1;
      sw += w;
      sx += w * ((t - lastMs) / dayMs);
      sy += w * v;
    });
    const mx = sx / sw;
    const my = sy / sw;
    let num = 0, den = 0;
    pts.forEach(([t, v], j) => {
      const w = j + 1;
      const dx = (t - lastMs) / dayMs - mx;
      num += w * dx * (v - my);
      den += w * dx * dx;
    });
    slope = den > 1e-9 ? num / den : 0;
  }

  const steps =
    opts && Number.isFinite(opts.steps) && opts.steps > 0
      ? Math.min(6, Math.floor(opts.steps))
      : 1;
  const cap = 0.08 * Math.abs(lastVal);

  /* Crude-led pass-through (opts.crude = {beta, lagDays, brent:[[ms,usd],…]}).
     Fitted per market by scripts/backtest-forecast.mjs and shipped only where
     it beat naive persistence in a walk-forward backtest. The Brent signal
     informs the NEXT publish; steps after it hold that level (no compounding a
     one-window signal). Any lookup gap falls back to the trend maths. */
  let crudeStepValue = null;
  if (method === 'trend' && opts && opts.crude && Array.isArray(opts.crude.brent)) {
    const spec = opts.crude; /* {model, beta|betaUp/betaDn|theta/size, lagDays, brent} */
    const brent = spec.brent; /* Brent × FX in the market's own currency */
    /* Latest point at-or-before t. Tolerance is generous (16d): the upstream
       series publish about a week behind, and the window anchors at the newest
       AVAILABLE point so a lagging feed shifts the window back rather than
       killing the signal. Mirrors the backtester exactly. */
    const at = function (t, tolDays) {
      let lo = 0, hi = brent.length - 1, ans = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (brent[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
      }
      if (ans === -1 || t - brent[ans][0] > tolDays * dayMs) return null;
      return brent[ans];
    };
    const lag = Number.isFinite(spec.lagDays) ? spec.lagDays : 0;
    const saneB = function (b) { return Number.isFinite(b) && b > 0 && b <= 1.5; };
    let raw = null;

    if (spec.model === 'step' && Number.isFinite(spec.theta) && Number.isFinite(spec.size)) {
      /* Administered prices: fire only when crude has drifted more than θ since
         the last real pump change; direction follows the drift. */
      let lastChangeMs = obs[0][0];
      for (let j = obs.length - 1; j >= 1; j--) {
        const tol = Math.max(0.005, 0.001 * Math.abs(obs[j - 1][1]));
        if (Math.abs(obs[j][1] - obs[j - 1][1]) > tol) { lastChangeMs = obs[j][0]; break; }
      }
      const endPt = at(nextMs - lag * dayMs, 16);
      const startPt = at(lastChangeMs - lag * dayMs, 16 + 45);
      if (endPt && startPt && startPt[1] > 0) {
        const drift = Math.log(endPt[1] / startPt[1]);
        raw = Math.abs(drift) > spec.theta
          ? lastVal * (1 + Math.sign(drift) * spec.size)
          : lastVal;
      }
    } else {
      const endPt = at(nextMs - lag * dayMs, 16);
      const startPt = endPt ? at(endPt[0] - median * dayMs, 16) : null;
      if (endPt && startPt && startPt[1] > 0) {
        const x = Math.log(endPt[1] / startPt[1]);
        let beta = null;
        if (spec.model === 'crudeAsym') {
          beta = x >= 0 ? Number(spec.betaUp) : Number(spec.betaDn);
        } else {
          beta = Number(spec.beta);
        }
        if (saneB(beta)) raw = lastVal * Math.exp(beta * x);
      }
    }

    if (raw != null) {
      const v = Math.max(lastVal - cap, Math.min(lastVal + cap, raw));
      if (Number.isFinite(v) && v > 0) {
        crudeStepValue = v;
        method = spec.model === 'step' ? 'step' : 'crude';
      }
    }
  }

  const points = [];
  for (let k = 0; k < steps; k++) {
    const ms = nextMs + k * step * dayMs;
    let value = lastVal;
    if (method === 'crude' || method === 'step') {
      value = crudeStepValue;
    } else if (method === 'trend') {
      const raw = lastVal + 0.6 * slope * ((ms - lastMs) / dayMs);
      value = Math.max(lastVal - cap, Math.min(lastVal + cap, raw));
      if (!Number.isFinite(value) || value <= 0) value = lastVal;
    }
    points.push({ dateMs: ms, dateIso: isoOf(ms), value: value });
  }
  return {
    dateMs: points[0].dateMs,
    dateIso: points[0].dateIso,
    value: points[0].value,
    intervalDays: median,
    method: method,
    points: points,
  };
}

/**
 * Chart.js y-axis tick for price/L series. Matches highlight conventions: `$` + 2dp in USD highlight mode;
 * `ISO value` in local mode for BND/MYR/SGD/etc.; compact `IDR …k` / `IDR …M` for Indonesia.
 *
 * @param {unknown} tickValue
 * @param {{ usdMode?: boolean, countryId?: number|null, isoCurrency?: string|null }} [opts]
 * @returns {string|unknown}
 */
function formatPriceChartYTick(tickValue, opts) {
  const n = Number(tickValue);
  if (!Number.isFinite(n)) return tickValue;

  const usdMode = !!opts?.usdMode;
  const countryId = opts?.countryId ?? null;
  const rawIso = opts?.isoCurrency;
  const iso =
    rawIso != null && String(rawIso).trim() ? String(rawIso).trim().toUpperCase() : null;

  if (usdMode) {
    const v = ppxCountryUsesUsdPerGallon(countryId) ? n * ppxUsGallonLiters() : n;
    return `$${formatNumberCommas(v, 2, 2)}`;
  }

  if (countryId === 360) {
    if (n >= 1e6) return `IDR ${formatNumberCommas(n / 1e6, 1, 1)}M`;
    return `IDR ${formatNumberCommas(Math.round(n / 1000), 0, 0)}k`;
  }

  if (countryId === 116 || countryId === 418 || countryId === 104 || countryId === 704 || countryId === 860 || countryId === 398) {
    let core;
    if (Math.abs(n) >= 1e6) core = `${formatNumberCommas(n / 1e6, 1, 1)}M`;
    else if (Math.abs(n) >= 1000) core = `${formatNumberCommas(Math.round(n / 1000), 0, 0)}k`;
    else core = formatNumberCommas(Math.round(n), 0, 0);
    return iso ? `${iso} ${core}` : core;
  }

  if (countryId === 344 || countryId === 801) {
    const core = formatNumberCommas(parseFloat(n.toFixed(2)), 2, 2);
    return iso ? `${iso} ${core}` : core;
  }

  if (countryId == null) {
    return formatNumberCommas(parseFloat(n.toFixed(2)), 2, 2);
  }

  const core = formatNumberCommas(parseFloat(n.toFixed(2)), 2, 2);
  return iso ? `${iso} ${core}` : core;
}

// ── Data fetching ────────────────────────────────────────────────────────────

let _myRows = null;
/** v2: longer MY history (limit 1000) for detail 5Y charts; busts short v1 session caches. */
const MY_ROWS_SESSION_KEY = 'ppx_my_fuel_rows_v2';
const MY_ROWS_SESSION_TTL_MS = 5 * 60 * 1000;

function tryLoadMyRowsFromSession() {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(MY_ROWS_SESSION_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (!cached || typeof cached.t !== 'number') return null;
    if (Date.now() - cached.t > MY_ROWS_SESSION_TTL_MS) return null;
    const rows = cached.rows;
    if (!Array.isArray(rows) || !rows.length) return null;
    return rows;
  } catch (_) {
    return null;
  }
}

function saveMyRowsToSession(rows) {
  try {
    if (typeof sessionStorage === 'undefined' || !Array.isArray(rows) || !rows.length) return;
    sessionStorage.setItem(MY_ROWS_SESSION_KEY, JSON.stringify({ t: Date.now(), rows }));
  } catch (_) {}
}

/**
 * Fetch Malaysia fuel price rows from data.gov.my (`series_type` === level).
 * Does not cache an empty array — `[]` is truthy in JS and would otherwise block retries forever.
 */
/**
 * Pre-fetched payloads from `/api/home-bundle` so the per-sheet ensure*
 * helpers can skip the network round-trip during dashboard cold start.
 * Populated once by `dashboardBundlePopulate*` below.
 */
const _sheetTextPreload = new Map();
let _myJsonPreload = null;

/** Mirrors api/_lib/bundle-quality.js — reject empty KV/bundle placeholders. */
function isUsableSheetCsvText(text) {
  if (typeof text !== 'string') return false;
  const t = text.trim();
  if (t.length < 40) return false;
  if (!t.includes(',')) return false;
  const lines = t.split(/\r?\n/).filter((ln) => ln.trim().length > 0);
  return lines.length >= 2;
}

/** True when a home-bundle JSON is safe to preload / persist locally. */
function isHomeBundleServeable(json) {
  if (!json || typeof json !== 'object') return false;
  if (typeof json.my !== 'string' || json.my.trim().length <= 20) return false;
  const sheets = json.sheets || {};
  const registryCsv =
    sheets.overview || sheets.Overview || sheets.Overviews || sheets.Currency || sheets.Planning;
  if (!isUsableSheetCsvText(registryCsv)) return false;
  const tabs = Object.keys(sheets);
  if (!tabs.length) return false;
  let filled = 0;
  for (let i = 0; i < tabs.length; i++) {
    if (isUsableSheetCsvText(sheets[tabs[i]])) filled += 1;
  }
  return filled / tabs.length >= 0.85;
}

/** Mirror `api/_lib/sheet-tab-resolve.js` for bundle tab alias preload keys. */
var _PPX_LEGACY_DISPLAY_TAB = {
  "côte d'ivoire": 'ivory_coast',
  'democratic republic of the congo': 'drc',
  'republic of the congo': 'republic_of_congo',
};

function ppxUnderscoreSheetTabName(tab) {
  return String(tab || '')
    .trim()
    .toLowerCase()
    .replace(/-/g, '_')
    .replace(/\s+/g, '_');
}

function ppxSheetTabFetchCandidates(tab) {
  const primary = String(tab || '').trim();
  const slug = ppxUnderscoreSheetTabName(primary);
  const legacyKey = primary.toLowerCase();
  const legacyTab = _PPX_LEGACY_DISPLAY_TAB[legacyKey];
  const out = [];
  const seen = new Set();
  for (const c of [legacyTab, primary, slug]) {
    if (c && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}

function preloadSheetText(url, text) {
  if (typeof url !== 'string' || !url) return;
  if (typeof text !== 'string') return;
  if (!isUsableSheetCsvText(text)) return;
  _sheetTextPreload.set(url, text);
}

function preloadSheetTextWithTabAliases(sheetId, tab, text) {
  if (typeof sheetId !== 'string' || !sheetId || typeof tab !== 'string' || !tab) return;
  ppxSheetTabFetchCandidates(tab).forEach(function (alias) {
    const url =
      'https://docs.google.com/spreadsheets/d/' +
      sheetId +
      '/gviz/tq?tqx=out:csv&sheet=' +
      encodeURIComponent(alias);
    preloadSheetText(url, text);
  });
}

/** Read preloaded CSV without consuming the entry (for worker handoff). */
function peekSheetPreloadText(url) {
  if (typeof url !== 'string' || !url) return '';
  const t = _sheetTextPreload.get(url);
  return typeof t === 'string' ? t : '';
}

/** Seed RAM sheet cache after worker parse so detail views reuse rows. */
function seedSheetCacheEntry(url, rows) {
  if (typeof url !== 'string' || !url || !Array.isArray(rows)) return;
  _sheetCache.set(url, { rows: rows, t: Date.now() });
}

function seedMalaysiaRowsCache(rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  /* Do not lock in short (~1y / limit=120) histories — ensureMalaysiaRows will refetch. */
  if (typeof malaysiaHistoryDeepEnough === 'function' && !malaysiaHistoryDeepEnough(rows)) return;
  _myRows = rows;
  saveMyRowsToSession(rows);
}

function preloadMyFuelJson(text) {
  if (typeof text !== 'string' || text.trim().length <= 20) return;
  _myJsonPreload = text;
}

/**
 * Hydrate RAM preload caches from a `/api/home-bundle` JSON payload.
 * Called from the head inline fetch (as soon as utils.js loads) so CSV text is
 * ready before app-home-core.min.js finishes downloading/parsing.
 */
function ppxHydrateHomeBundleFromJson(json) {
  if (!json || typeof json !== 'object') return false;
  var preloadedTabs = 0;
  try {
    if (typeof json.my === 'string' && json.my) preloadMyFuelJson(json.my);
    var sheets = json.sheets || {};
    var sheetId = typeof SHEET_ID === 'string' ? SHEET_ID : '';
    if (sheetId) {
      Object.keys(sheets).forEach(function (tab) {
        var text = sheets[tab];
        if (typeof text !== 'string') return;
        preloadSheetTextWithTabAliases(sheetId, tab, text);
        if (isUsableSheetCsvText(text)) preloadedTabs += 1;
      });
    }
    if (typeof window !== 'undefined') {
      window.__ppxHomeBundlePrehydrated = preloadedTabs >= 12;
    }
    return preloadedTabs >= 12;
  } catch (_) {
    return false;
  }
}

if (typeof window !== 'undefined') {
  window.ppxHydrateHomeBundleFromJson = ppxHydrateHomeBundleFromJson;
  try {
    if (window.__ppxHomeBundleJson) ppxHydrateHomeBundleFromJson(window.__ppxHomeBundleJson);
  } catch (_) {}
}

/**
 * True when MY level history is deep enough for the Malaysia 5Y detail chart.
 * limit=120 (~60 weekly levels) only spans ~1y from May 2025; limit=1000 reaches 2017.
 */
function malaysiaHistoryDeepEnough(rows) {
  if (!Array.isArray(rows) || rows.length < 150) return false;
  let minMs = Infinity;
  let maxMs = -Infinity;
  for (let i = 0; i < rows.length; i++) {
    const t = parseRowDateMs(rows[i] && rows[i].date);
    if (!Number.isFinite(t)) continue;
    if (t < minMs) minMs = t;
    if (t > maxMs) maxMs = t;
  }
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) return false;
  /* ~4y span → 5Y toolbar is meaningful; short CDN/KV caches stay ~1y. */
  return maxMs - minMs >= 4 * 365 * 86400000;
}

async function fetchMalaysiaFuelJson() {
  /**
   * Prefer the same-origin Edge proxy: it sets `s-maxage=300, stale-while-revalidate=600`
   * so Vercel + Cloudflare serve from the edge globally, and it sidesteps occasional
   * CORS errors from `api.data.gov.my`. Direct upstream is kept as a fallback so the
   * Malaysia view still works if the proxy is unavailable.
   */
  try {
    const res = await fetch('/api/my-fuel');
    if (!res.ok) throw new Error(`Malaysia proxy ${res.status}`);
    return await res.json();
  } catch (e) {
    const res2 = await fetch(MY_API_URL);
    if (!res2.ok) throw new Error(`Malaysia API ${res2.status}`);
    return await res2.json();
  }
}

async function ensureMalaysiaRows() {
  if (_myRows && _myRows.length && malaysiaHistoryDeepEnough(_myRows)) return _myRows;
  if (_myRows && _myRows.length && !malaysiaHistoryDeepEnough(_myRows)) _myRows = null;

  const sessionRows = tryLoadMyRowsFromSession();
  if (sessionRows && sessionRows.length && malaysiaHistoryDeepEnough(sessionRows)) {
    _myRows = sessionRows;
    return sessionRows;
  }

  let json = null;
  /* Bundle preload path: home-bundle already fetched data.gov.my for us. */
  if (_myJsonPreload) {
    try {
      json = JSON.parse(_myJsonPreload);
    } catch (_) {
      json = null;
    }
    _myJsonPreload = null;
  }
  let rows = json != null ? parseMalaysiaFuelJsonToRows(json) : [];
  /* KV/CDN may still hold a limit=120 (~1y) payload after we raised the default to 1000. */
  if (!malaysiaHistoryDeepEnough(rows)) {
    try {
      json = await fetchMalaysiaFuelJson();
      rows = parseMalaysiaFuelJsonToRows(json);
    } catch (e) {
      if (!rows.length) throw e;
    }
  }
  if (rows.length) {
    _myRows = rows;
    saveMyRowsToSession(rows);
  }
  return rows;
}

/** Euro 5 B7 is priced RM0.20/L above market B10/B15 diesel (Peninsular + East). */
const MY_DIESEL_B7_PREMIUM_RM = 0.2;

/** Add derived B7 columns; data.gov.my publishes market diesel only. */
function enrichMalaysiaFuelRow(r) {
  if (!r || typeof r !== 'object') return r;
  const pen = asNumSheetCell(r.diesel);
  if (pen != null) {
    r.diesel_b7 = Math.round((pen + MY_DIESEL_B7_PREMIUM_RM) * 100) / 100;
  }
  const east = asNumSheetCell(r.diesel_eastmsia);
  if (east != null) {
    r.diesel_eastmsia_b7 = Math.round((east + MY_DIESEL_B7_PREMIUM_RM) * 100) / 100;
  }
  return r;
}

/** Parse data.gov.my fuel JSON (bundle or API) into Malaysia sheet rows. */
function parseMalaysiaFuelJsonToRows(json) {
  const raw = Array.isArray(json)
    ? json
    : json && Array.isArray(json.data)
      ? json.data
      : json && Array.isArray(json.results)
        ? json.results
        : [];
  return rowsWithinSheetPublishWindow(
    raw
      .filter((r) => r && String(r.series_type || '').toLowerCase() === 'level')
      .map(enrichMalaysiaFuelRow),
  );
}

const _sheetCache = new Map();
/** In-memory sheet cache TTL so highlights can pick up newer Google Sheet rows without a full reload. */
const SHEET_CACHE_TTL_MS = 15 * 1000;
/** FX tab should refresh quickly after you edit rates in the sheet. */
const CURRENCY_SHEET_CACHE_TTL_MS = 5 * 1000;

/**
 * Route Google `gviz/tq` CSV fetches through the same-origin Vercel Edge proxy at `/api/sheet`.
 *
 * Why: client-side fetches to `docs.google.com` cannot be CDN-cached by us, occasionally fail
 * CORS, and leak the spreadsheet id. The proxy returns CSV with `Cache-Control:
 * s-maxage=300, stale-while-revalidate=600`, so Vercel + Cloudflare can serve it from the edge.
 *
 * If the input is not a gviz URL, it's returned untouched.
 * @param {string} url
 * @returns {string}
 */
function googleSheetCsvFetchUrl(url) {
  const u = String(url || '').trim();
  if (!u) return u;
  if (/^\/api\//.test(u)) return u;
  if (!/\/spreadsheets\/d\//.test(u) || !/\/gviz\/tq/i.test(u)) return u;
  try {
    const parsed = new URL(u);
    const sheet = parsed.searchParams.get('sheet') || '';
    if (!sheet) return u;
    return `/api/sheet?sheet=${encodeURIComponent(sheet)}`;
  } catch (_) {
    return u;
  }
}

let _overviewByIdCache = null;
let _overviewByIdCacheT = 0;

function overviewCell(row, key) {
  if (!row || !key) return '';
  const v = row[key];
  if (v == null) return '';
  return String(v).replace(/^\ufeff/g, '').trim();
}

function overviewPairFromRow(row, kKey, vKey) {
  const k = overviewCell(row, kKey);
  const v = overviewCell(row, vKey);
  if (!k && !v) return null;
  return [k || '—', v || '—'];
}

function normOverviewMarketSlug(s) {
  return normalizeSheetString(s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Overview `market` slugs that do not match `COUNTRIES[].name` after normOverviewMarketSlug. */
const OVERVIEW_MARKET_SLUG_ALIASES = {
  usa: 'unitedstates',
  uk: 'unitedkingdom',
  uae: 'unitedarabemirates',
  hongkong: 'hongkong',
  drc: 'democraticrepublicofthecongo',
  ivorycoast: 'cotedivoire',
};

/**
 * Resolve numeric `COUNTRIES` id from an overview registry row: `country_id`, else `market` / `country_name`.
 */
function resolveOverviewCountryId(row) {
  const rawId = overviewCell(row, 'country_id') || overviewCell(row, 'id');
  if (rawId) {
    const id = parseInt(rawId, 10);
    if (Number.isFinite(id) && id > 0 && typeof COUNTRIES !== 'undefined' && COUNTRIES[id]) return id;
  }
  const nameRaw =
    overviewCell(row, 'market') ||
    overviewCell(row, 'country_name') ||
    overviewCell(row, 'country') ||
    overviewCell(row, 'name');
  if (!nameRaw || typeof COUNTRIES === 'undefined') return null;
  let want = normOverviewMarketSlug(nameRaw);
  if (OVERVIEW_MARKET_SLUG_ALIASES[want]) want = OVERVIEW_MARKET_SLUG_ALIASES[want];
  if (!want) return null;
  for (const [idStr, meta] of Object.entries(COUNTRIES)) {
    const id = +idStr;
    if (!Number.isFinite(id) || !meta?.name || meta.searchGroupOnly) continue;
    if (normOverviewMarketSlug(meta.name) === want) return id;
  }
  return null;
}

/** True when the row uses the flat `bopd` / `1p_reserves` / … sheet shape (vs legacy `row1_left_k`). */
function hasFlatOverviewShape(row) {
  const keys = ['bopd', '1p_reserves', 'ref_intake', 'export_value', 'import_value', 'status'];
  return keys.some((k) => !!overviewCell(row, k));
}

/** Central registry tab: `market` + planning/FX columns (no oil_context). */
function hasRegistryOverviewShape(row) {
  if (!overviewCell(row, 'market')) return false;
  return ['fx_rate', 'live', 'target', 'group'].some((k) => !!overviewCell(row, k));
}

function metricRowsFromRegistryOverviewRow(row) {
  const out = [];
  const live = overviewCell(row, 'live');
  if (live) out.push([['Live', live], null]);
  const target = overviewCell(row, 'target');
  if (target) out.push([['Target', target], null]);
  const grp = overviewCell(row, 'group');
  if (grp) out.push([['Group', grp], null]);
  const fx = overviewCell(row, 'fx_rate');
  if (fx) out.push([['FX rate', fx], null]);
  return out;
}

/**
 * Map flat sheet columns to the same `metricRows` grid as `COUNTRY_OVERVIEW_FALLBACK` (two columns × up to four bands).
 */
function metricRowsFromFlatOverviewRow(row) {
  const pair = (keys, label) => {
    for (let i = 0; i < keys.length; i++) {
      const v = overviewCell(row, keys[i]);
      if (v) return [label, v];
    }
    return null;
  };

  const refineryMiddle = () => {
    const cap = overviewCell(row, 'refinery_capacity');
    if (cap) return ['Refinery Capacity', cap];
    const v =
      overviewCell(row, 'ref_intake') ||
      overviewCell(row, 'refinery_intake');
    if (v) return ['Refinery Intake', v];
    return null;
  };

  const out = [];
  // Match the Overviews sheet convention (ASCII hyphen) when padding an empty BOPD / 1P cell.
  const emptyMetric = '-';
  let r1l = pair(['bopd'], 'BOPD');
  let r1r = pair(['1p_reserves'], '1P Reserves');
  // Stable two-up grid: blank sheet cell → same placeholder editors use in the sheet.
  if (r1r && !r1l) r1l = ['BOPD', emptyMetric];
  if (r1l && !r1r) r1r = ['1P Reserves', emptyMetric];
  if (r1l || r1r) out.push([r1l, r1r]);

  const r2l = refineryMiddle();
  if (r2l) out.push([r2l, null]);

  const r3l = pair(['export_value'], 'Export Value');
  const r3r = pair(['import_value'], 'Import Value');
  if (r3l || r3r) out.push([r3l, r3r]);

  const r4l = pair(['status'], 'Status');
  if (r4l) out.push([r4l, null]);

  return out;
}

/**
 * Build `Map<countryId, { oilContext, metricRows }>` from `Overviews` tab rows (see OVERVIEW_SHEET_URL in config).
 * Supports flat columns (`bopd`, …) or legacy `row1_left_k` / `row1_left_v` / …
 */
function parseCountryOverviewSheetRows(rows) {
  const byId = new Map();
  for (const r of rows || []) {
    const id = resolveOverviewCountryId(r);
    if (id == null) continue;
    const oilContext = overviewCell(r, 'oil_context');
    let metricRows;
    if (hasFlatOverviewShape(r)) {
      metricRows = metricRowsFromFlatOverviewRow(r);
    } else if (hasRegistryOverviewShape(r)) {
      metricRows = metricRowsFromRegistryOverviewRow(r);
    } else {
      metricRows = [];
      for (let i = 1; i <= 4; i++) {
        const left = overviewPairFromRow(r, `row${i}_left_k`, `row${i}_left_v`);
        const right = overviewPairFromRow(r, `row${i}_right_k`, `row${i}_right_v`);
        if (!left && !right) continue;
        metricRows.push([left, right]);
      }
    }
    byId.set(id, { oilContext, metricRows });
  }
  return byId;
}

function mergeCountryOverview(fallback, sheet) {
  const fb = fallback || { oilContext: '—', metricRows: [] };
  if (!sheet) return fb;
  const oilFromSheet = sheet.oilContext != null && String(sheet.oilContext).trim() !== ''
    ? String(sheet.oilContext).trim()
    : '';
  const oilContext = oilFromSheet || fb.oilContext;
  const sheetRows = Array.isArray(sheet.metricRows) ? sheet.metricRows : [];
  const hasAnyMetric = sheetRows.some((row) => {
    if (!Array.isArray(row)) return false;
    const hasCell = (cell) => {
      if (!cell) return false;
      const a = cell[0] != null && String(cell[0]).trim() !== '';
      const b = cell[1] != null && String(cell[1]).trim() !== '';
      return a || b;
    };
    return hasCell(row[0]) || hasCell(row[1]);
  });
  const metricRows = hasAnyMetric ? sheetRows : (fb.metricRows || []);
  return { oilContext, metricRows };
}

/** Fetch + parse the `Overviews` sheet; row 0 must be headers. Cached with same TTL as price sheets. */
async function ensureCountryOverviewMapFromSheet() {
  const now = Date.now();
  if (_overviewByIdCache && now - _overviewByIdCacheT < SHEET_CACHE_TTL_MS) {
    return _overviewByIdCache;
  }
  const url = typeof OVERVIEW_SHEET_URL === 'string' ? OVERVIEW_SHEET_URL.trim() : '';
  if (!url) {
    _overviewByIdCache = new Map();
    _overviewByIdCacheT = now;
    return _overviewByIdCache;
  }
  // No `cache: 'no-store'` — proxy sets `s-maxage=300, stale-while-revalidate=600` so
  // the browser, Vercel edge, and Cloudflare can all serve a warm copy.
  const res = await fetch(googleSheetCsvFetchUrl(url));
  if (!res.ok) throw new Error(`Overview sheet ${res.status}`);
  const rows = parseCSV(await res.text(), { headerRowIndex: 0 });
  const map = parseCountryOverviewSheetRows(rows);
  _overviewByIdCache = map;
  _overviewByIdCacheT = now;
  return map;
}

/**
 * Overview for one country: merges sheet + `COUNTRY_OVERVIEW_FALLBACK` when the sheet has data;
 * if the sheet loads but the row has no copy/metrics, falls back to `COUNTRY_OVERVIEW_FALLBACK` when defined.
 * `COUNTRY_OVERVIEW_UNAVAILABLE` only when the sheet cannot be fetched or there is no in-code fallback.
 */
async function getCountryOverview(countryId) {
  const id = +countryId;
  const unav =
    typeof COUNTRY_OVERVIEW_UNAVAILABLE !== 'undefined'
      ? COUNTRY_OVERVIEW_UNAVAILABLE
      : { oilContext: 'Unavailable', metricRows: [[['Metrics', 'Unavailable'], null]] };

  function sheetHasUsableContent(sheet) {
    if (!sheet) return false;
    const hasOil = sheet.oilContext != null && String(sheet.oilContext).trim() !== '';
    const rows = sheet.metricRows;
    const hasMetrics =
      Array.isArray(rows) &&
      rows.some((row) => {
        if (!Array.isArray(row)) return false;
        const hasCell = (cell) => {
          if (!cell) return false;
          const a = cell[0] != null && String(cell[0]).trim() !== '';
          const b = cell[1] != null && String(cell[1]).trim() !== '';
          return a || b;
        };
        return hasCell(row[0]) || hasCell(row[1]);
      });
    return hasOil || hasMetrics;
  }

  try {
    const m = await ensureCountryOverviewMapFromSheet();
    const sheet = m.get(id);
    const fallbackEntry =
      typeof COUNTRY_OVERVIEW_FALLBACK !== 'undefined' ? COUNTRY_OVERVIEW_FALLBACK[id] : undefined;
    const fb = fallbackEntry || { oilContext: '—', metricRows: [] };
    if (sheetHasUsableContent(sheet)) return mergeCountryOverview(fb, sheet);
    if (fallbackEntry) return fallbackEntry;
    return unav;
  } catch (_) {
    return unav;
  }
}

/**
 * Country / state (region) label layers to keep visible when suppressing other map text.
 * Positron (remote): label_country_*, label_state. Dark fork: place_country_*, place_state.
 */
function openFreeMapKeepCountryRegionLabelLayer(layerId) {
  if (!layerId || typeof layerId !== 'string') return false;
  if (/^label_country_[123]$/.test(layerId)) return true;
  if (layerId === 'label_state') return true;
  if (layerId === 'place_state') return true;
  if (/^place_country_/.test(layerId)) return true;
  return false;
}

/**
 * Turn off basemap text (roads, water labels, cities, route shields).
 * By default keeps country + admin-region names; set `hideCountryRegionLabels: true` to hide those too
 * (e.g. index hero map).
 * Symbol layers without text-field (e.g. one-way arrows) stay visible.
 * Works with OpenFreeMap Positron, Dark fork, and similar OpenMapTiles styles.
 */
function suppressOpenFreeMapTextLabels(map, options) {
  if (!map || typeof map.getStyle !== 'function') return;
  const hideCountryRegion =
    options && typeof options === 'object' && options.hideCountryRegionLabels === true;
  let layers;
  try {
    layers = map.getStyle().layers;
  } catch (_) {
    return;
  }
  if (!layers || !layers.length) return;
  for (let i = 0; i < layers.length; i++) {
    const def = layers[i];
    if (!def || def.type !== 'symbol') continue;
    const tf = def.layout && def.layout['text-field'];
    if (tf == null || tf === '') continue;
    if (!hideCountryRegion && openFreeMapKeepCountryRegionLabelLayer(def.id)) continue;
    try {
      if (map.getLayer(def.id)) map.setLayoutProperty(def.id, 'visibility', 'none');
    } catch (_) {}
  }
}

/**
 * OpenFreeMap Positron filters out maritime boundary segments (`maritime == 1`), so shelf/EEZ-style
 * lines in the ocean only appear in styles that omit that filter (e.g. our dark fork). Relax the
 * filter on Positron’s boundary layers so light mode matches.
 */
function includeOpenFreeMapMaritimeBoundaries(map) {
  if (!map || typeof map.getLayer !== 'function' || typeof map.setFilter !== 'function') return;
  const patches = [
    {
      id: 'boundary_2',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'disputed'], 1], ['!', ['has', 'claimed_by']]],
    },
    {
      id: 'boundary_3',
      filter: [
        'all',
        ['>=', ['get', 'admin_level'], 3],
        ['<=', ['get', 'admin_level'], 6],
        ['!=', ['get', 'disputed'], 1],
        ['!', ['has', 'claimed_by']],
      ],
    },
    {
      id: 'boundary_disputed',
      filter: ['==', ['get', 'disputed'], 1],
    },
  ];
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i];
    try {
      if (!map.getLayer(p.id)) continue;
      map.setFilter(p.id, p.filter);
    } catch (_) {}
  }
}

/**
 * Warm orange-tinted land for OpenFreeMap Positron / dark fork (OpenMapTiles).
 * Skips water fills and layers that use fill-pattern (e.g. wood). Safe to call after style load.
 */
function applyOpenFreeMapOrangeLand(map) {
  if (!map || typeof map.getStyle !== 'function') return;
  let layers;
  try {
    layers = map.getStyle().layers;
  } catch (_) {
    return;
  }
  if (!layers || !layers.length) return;

  let dark = false;
  try {
    if (typeof window !== 'undefined' && typeof window.ppxResolvedTheme === 'function') {
      dark = window.ppxResolvedTheme() === 'dark';
    } else {
      dark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
  } catch (_) {}

  const C = dark
    ? {
        bg: '#5c280e',
        land: '#d47a1a',
        building: '#9a5010',
        pier: '#5c280e',
        ice: '#6a5248',
        outlineBuilding: '#ff9f40',
      }
    : {
        /* Red-orange (hue ~14–20°), not golden/yellow (~40°) */
        bg: '#f47e4f',
        land: '#e66321',
        building: '#e8662e',
        pier: '#f47e4f',
        ice: '#fff0ea',
        outlineBuilding: '#c24100',
      };

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (!layer || !layer.id) continue;
    try {
      if (!map.getLayer(layer.id)) continue;
    } catch (_) {
      continue;
    }

    if (layer.type === 'background') {
      try {
        map.setPaintProperty(layer.id, 'background-color', C.bg);
      } catch (_) {}
      continue;
    }

    if (layer.type === 'raster' && layer.id === 'ne2_shaded') {
      try {
        map.setPaintProperty(layer.id, 'raster-hue-rotate', dark ? 42 : 28);
        map.setPaintProperty(layer.id, 'raster-saturation', dark ? 0 : 0.02);
      } catch (_) {}
      continue;
    }

    if (layer.type !== 'fill') continue;

    const sl = layer['source-layer'];
    if (sl === 'water') continue;

    const paint = layer.paint || {};
    if (paint['fill-pattern']) continue;

    let color = C.land;
    const id = layer.id;
    if (id === 'landcover_ice_shelf' || id === 'landcover_glacier') color = C.ice;
    else if (sl === 'building') color = C.building;
    else if (id === 'road_area_pier' || (typeof id === 'string' && id.indexOf('pier') !== -1)) color = C.pier;

    try {
      map.setPaintProperty(layer.id, 'fill-color', color);
    } catch (_) {}

    if (sl === 'building') {
      try {
        map.setPaintProperty(layer.id, 'fill-outline-color', C.outlineBuilding);
      } catch (_) {}
    }
  }

  /* Admin boundaries: higher contrast on orange-tinted land (line layers, not affected by label suppression). */
  const boundaryLineColor = dark ? 'rgba(255, 212, 180, 0.78)' : '#6b6b6b';
  for (let j = 0; j < layers.length; j++) {
    const layer = layers[j];
    if (!layer || layer.type !== 'line' || !layer.id) continue;
    if (typeof layer.id !== 'string' || layer.id.indexOf('boundary') === -1) continue;
    try {
      if (!map.getLayer(layer.id)) continue;
      map.setPaintProperty(layer.id, 'line-color', boundaryLineColor);
    } catch (_) {}
  }
}

/**
 * Apply FX multipliers from the `Currency` sheet into `USD_RATES` (mutates in place).
 * Supported layout: rows with `country_name` (or `country` / `name`) and `fx_rate` (local × rate → USD).
 * Also accepts a wide row whose column headers are ISO codes (MYR, SGD, …).
 * @returns {number} number of currency codes updated
 */
function mergeCurrencySheetRowsIntoUsdRates(rows, usdRates) {
  if (!usdRates || typeof usdRates !== 'object') return 0;
  const NAME_TO_CCY = new Map([
    ['malaysia', 'MYR'],
    ['singapore', 'SGD'],
    ['brunei', 'BND'],
    ['indonesia', 'IDR'],
    ['thailand', 'THB'],
    ['philippines', 'PHP'],
    ['vietnam', 'VND'],
    ['myanmar', 'MMK'],
    ['cambodia', 'KHR'],
    ['laos', 'LAK'],
    ['victoria', 'AUD'],
    ['australia', 'AUD'],
    ['newsouthwales', 'AUD'],
    ['hongkong', 'HKD'],
    ['china', 'CNY'],
    ['taiwan', 'TWD'],
    ['japan', 'JPY'],
    ['southkorea', 'KRW'],
    ['korea', 'KRW'],
    ['india', 'INR'],
    ['mongolia', 'MNT'],
    ['pakistan', 'PKR'],
    ['bangladesh', 'BDT'],
    ['srilanka', 'LKR'],
    ['nepal', 'NPR'],
    ['bhutan', 'BTN'],
    ['maldives', 'MVR'],
    ['afghanistan', 'AFN'],
    ['kazakhstan', 'KZT'],
    ['uzbekistan', 'UZS'],
    ['kyrgyzstan', 'KGS'],
    ['tajikistan', 'TJS'],
    ['turkmenistan', 'TMT'],
    ['unitedkingdom', 'GBP'],
    ['uk', 'GBP'],
    ['ireland', 'EUR'],
    ['france', 'EUR'],
    ['germany', 'EUR'],
    ['netherlands', 'EUR'],
    ['belgium', 'EUR'],
    ['switzerland', 'CHF'],
    ['austria', 'EUR'],
    ['italy', 'EUR'],
    ['spain', 'EUR'],
    ['portugal', 'EUR'],
    ['denmark', 'DKK'],
    ['norway', 'NOK'],
    ['sweden', 'SEK'],
    ['finland', 'EUR'],
    ['poland', 'PLN'],
    ['czechia', 'CZK'],
    ['hungary', 'HUF'],
    ['newzealand', 'NZD'],
    ['fiji', 'FJD'],
    ['samoa', 'WST'],
    ['tonga', 'TOP'],
  ]);
  const CCY_CODES = [
    'MYR',
    'SGD',
    'HKD',
    'BND',
    'IDR',
    'THB',
    'PHP',
    'KHR',
    'LAK',
    'MMK',
    'VND',
    'AUD',
    'CNY',
    'TWD',
    'JPY',
    'KRW',
    'INR',
    'MNT',
    'PKR',
    'BDT',
    'LKR',
    'NPR',
    'BTN',
    'MVR',
    'AFN',
    'KZT',
    'UZS',
    'KGS',
    'TJS',
    'TMT',
    'GBP',
    'EUR',
    'CHF',
    'NZD',
    'FJD',
    'WST',
    'TOP',
    'DKK',
    'NOK',
    'SEK',
    'PLN',
    'CZK',
    'HUF',
  ];

  function normName(s) {
    return normalizeSheetString(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  /** Labels like "Peninsular Malaysia" → `peninsularmalaysia`; still map to MYR. */
  function resolveCcyFromCountryName(nk) {
    if (!nk) return null;
    let c = NAME_TO_CCY.get(nk);
    if (c) return c;
    if (nk === 'my' || nk.endsWith('malaysia')) return 'MYR';
    if (nk === 'sg' || nk.endsWith('singapore')) return 'SGD';
    if (nk.endsWith('brunei')) return 'BND';
    if (nk.endsWith('indonesia')) return 'IDR';
    if (nk.endsWith('thailand')) return 'THB';
    if (nk.endsWith('philippines')) return 'PHP';
    if (nk.endsWith('vietnam')) return 'VND';
    if (nk.endsWith('myanmar')) return 'MMK';
    if (nk.endsWith('cambodia')) return 'KHR';
    if (nk.endsWith('laos')) return 'LAK';
    if (nk === 'au' || nk.endsWith('australia') || nk === 'victoria' || nk.endsWith('victoriaau')) {
      return 'AUD';
    }
    if (nk === 'hk' || nk.includes('hongkong')) {
      return 'HKD';
    }
    if (nk === 'cn' || nk.endsWith('china')) {
      return 'CNY';
    }
    if (nk === 'tw' || nk.endsWith('taiwan')) {
      return 'TWD';
    }
    if (nk === 'jp' || nk.endsWith('japan')) {
      return 'JPY';
    }
    if (nk === 'kr' || nk.endsWith('korea') || nk.includes('southkorea')) {
      return 'KRW';
    }
    if (nk === 'in' || nk.endsWith('india')) {
      return 'INR';
    }
    if (nk === 'mn' || nk.endsWith('mongolia')) {
      return 'MNT';
    }
    if (nk === 'pk' || nk.endsWith('pakistan')) {
      return 'PKR';
    }
    if (nk === 'bd' || nk.endsWith('bangladesh')) {
      return 'BDT';
    }
    if (nk.endsWith('srilanka')) {
      return 'LKR';
    }
    if (nk === 'np' || nk.endsWith('nepal')) {
      return 'NPR';
    }
    if (nk.endsWith('bhutan')) {
      return 'BTN';
    }
    if (nk.endsWith('maldives')) {
      return 'MVR';
    }
    if (nk.endsWith('afghanistan')) {
      return 'AFN';
    }
    if (nk.endsWith('kazakhstan')) {
      return 'KZT';
    }
    if (nk.endsWith('uzbekistan')) {
      return 'UZS';
    }
    if (nk.endsWith('kyrgyzstan')) {
      return 'KGS';
    }
    if (nk.endsWith('tajikistan')) {
      return 'TJS';
    }
    if (nk.endsWith('turkmenistan')) {
      return 'TMT';
    }
    if (nk === 'gb' || nk.endsWith('unitedkingdom') || nk === 'uk') return 'GBP';
    if (nk.endsWith('ireland')) return 'EUR';
    if (nk.endsWith('france')) return 'EUR';
    if (nk.endsWith('germany')) return 'EUR';
    if (nk.endsWith('netherlands')) return 'EUR';
    if (nk.endsWith('belgium')) return 'EUR';
    if (nk.endsWith('switzerland')) return 'CHF';
    if (nk.endsWith('austria')) return 'EUR';
    if (nk.endsWith('italy')) return 'EUR';
    if (nk.endsWith('spain')) return 'EUR';
    if (nk.endsWith('portugal')) return 'EUR';
    if (nk === 'nz' || nk.endsWith('newzealand')) return 'NZD';
    if (nk.endsWith('fiji')) return 'FJD';
    if (nk.endsWith('samoa')) return 'WST';
    if (nk.endsWith('tonga')) return 'TOP';
    return null;
  }
  function rateFromRow(r) {
    if (!r || typeof r !== 'object') return null;
    /* Prefer real FX columns; avoid generic `usd` / `usd_per_l` (easy to confuse with other sheet data). */
    const keys = ['fx_rate', 'rate', 'to_usd'];
    for (const k of keys) {
      if (r[k] != null) {
        const v = asNumSheetCell(r[k]);
        if (v != null && v > 0) return v;
      }
    }
    for (const key of Object.keys(r)) {
      const kl = key.toLowerCase();
      if (/^(fx_)?rate$|^to_usd$/i.test(kl)) {
        const v = asNumSheetCell(r[key]);
        if (v != null && v > 0) return v;
      }
    }
    return null;
  }

  /**
   * Registry fallback: the hardcoded `NAME_TO_CCY` only knows ~40 markets. The
   * overview tab carries an `fx_rate` for the full global market list, so resolve
   * each row to its config country id → ISO currency. Without this, every market
   * whose currency is not in `NAME_TO_CCY` (Nigeria, Egypt, Argentina, …) gets no
   * USD multiplier and is dropped from the home table entirely.
   */
  function resolveCcyFromRegistry(r) {
    if (typeof resolveOverviewCountryId !== 'function') return null;
    const cid = resolveOverviewCountryId(r);
    if (cid == null) return null;
    if (typeof COUNTRY_SHEET_PRICE_CCY !== 'undefined' && COUNTRY_SHEET_PRICE_CCY[cid]) {
      return COUNTRY_SHEET_PRICE_CCY[cid];
    }
    if (typeof COUNTRY_CURRENCY_BY_ID !== 'undefined' && COUNTRY_CURRENCY_BY_ID[cid]) {
      return COUNTRY_CURRENCY_BY_ID[cid];
    }
    return null;
  }

  /**
   * Prefer a primary row (`malaysia`, `singapore`, …) over regional labels (`peninsularmalaysia`, …)
   * so a second row with MYR/USD quoted as ~4.5 does not overwrite USD-per-MYR ~0.25 from the main row.
   * Tiers: 0 = named primary, 1 = name-heuristic, 2 = registry fallback (never overrides a major).
   */
  const byCcy = new Map();
  for (const r of rows || []) {
    const nameRaw = r.market ?? r.country_name ?? r.country ?? r.name;
    const nk = normName(nameRaw);
    let ccy = resolveCcyFromCountryName(nk);
    let tier = NAME_TO_CCY.has(nk) ? 0 : 1;
    if (!ccy) {
      ccy = resolveCcyFromRegistry(r);
      tier = 2;
    }
    if (!ccy) continue;
    const rateRaw = rateFromRow(r);
    if (rateRaw == null || rateRaw <= 0 || rateRaw >= 1e9) continue;
    const v = normalizeCurrencySheetMultiplier(ccy, rateRaw);
    if (v == null || !Number.isFinite(v) || v <= 0 || v >= 1e9) continue;
    const prev = byCcy.get(ccy);
    if (prev) {
      if (tier > prev.tier) continue;
      if (tier < prev.tier) {
        byCcy.set(ccy, { v, tier });
        continue;
      }
    }
    byCcy.set(ccy, { v, tier });
  }
  let n = 0;
  if (byCcy.size) {
    for (const [ccy, ent] of byCcy) {
      usdRates[ccy] = ent.v;
      n++;
    }
    return n;
  }

  for (const r of rows || []) {
    if (!r || typeof r !== 'object') continue;
    let hit = 0;
    for (const code of CCY_CODES) {
      let cell = r[code];
      if (cell == null) {
        const lk = Object.keys(r).find((k) => k.toUpperCase() === code);
        if (lk) cell = r[lk];
      }
      const raw = asNumSheetCell(cell);
      if (raw == null || raw <= 0 || raw >= 1e9) continue;
      const v = normalizeCurrencySheetMultiplier(code, raw);
      if (v != null && Number.isFinite(v) && v > 0 && v < 1e9) {
        usdRates[code] = v;
        hit++;
      }
    }
    if (hit >= 3) return hit;
  }
  return 0;
}

/**
 * Parse one Google Sheet CSV string into normalized row objects (sync).
 * Shared by ensureSheetRows and the home-parse Web Worker.
 */
function parseSheetCsvFromText(url, text) {
  const headerIdx =
    typeof SHEET_CSV_HEADER_ROW_INDEX === 'number' && SHEET_CSV_HEADER_ROW_INDEX >= 0
      ? SHEET_CSV_HEADER_ROW_INDEX
      : undefined;

  let rows = [];
  try {
    if (sheetUrlIsMetaRegistry(url)) {
      const rawLines = String(text || '')
        .trim()
        .split(/\r?\n/)
        .filter((ln) => ln.length > 0);
      const lineArrays = rawLines.map(splitCSVLine);
      const hi = detectCurrencyHeaderRowIndex(lineArrays);
      rows = parseCSV(text, { headerRowIndex: hi });
    } else if (url.includes('sheet=Vietnam')) {
      const vnHeader = typeof headerIdx === 'number' ? headerIdx : 0;
      rows = normalizeVietnamSheetRows(parseCSV(text, { headerRowIndex: vnHeader }));
      function vnRowHasPrices(r) {
        if (!r) return false;
        const keys = ['ron95_v', 'ron95_iii', 'ron92_ii', 'diesel_euro5', 'diesel_euro2', 'kerosene'];
        return keys.some((k) => asNum(r[k]) != null);
      }
      const vnOk = (list) =>
        (list || []).some((r) => normalizeSheetString(r.area) && vnRowHasPrices(r));
      if (typeof headerIdx !== 'number' && (!rows.length || !vnOk(rows))) {
        const alt = normalizeVietnamSheetRows(parseCSV(text, {}));
        if (alt.length && vnOk(alt)) rows = alt;
      }
    } else {
      rows = parseCSV(text, { headerRowIndex: headerIdx });
    }

    if (
      !sheetUrlIsMetaRegistry(url) &&
      !url.includes('sheet=USA') &&
      !url.includes('sheet=Canada') &&
      !url.includes('sheet=Mexico') &&
      !url.includes('sheet=Australia') &&
      !url.includes('sheet=New%20Zealand') &&
      !url.includes('sheet=New Zealand')
    ) {
      rows = applySheetFuelColumnRemap(rows, url);
    }

    if (url.includes('sheet=Singapore') || url.includes('Hong%20Kong')) {
      const norm = normalizeSingaporeSheetRows(rows);
      rows = sortedSingaporeProviders(norm).length ? norm : aggregateSingaporeProviderRows(rows);
    }
    if (url.includes('sheet=USA')) {
      rows = normalizeUsaSheetRows(rows);
    }
    if (url.includes('sheet=Canada')) {
      rows = normalizeCanadaSheetRows(rows);
    }
    if (url.includes('sheet=Mexico')) {
      rows = normalizeMexicoSheetRows(rows);
    }
    if (url.includes('sheet=Australia')) {
      rows = normalizeAustraliaSheetRows(rows);
    }
    if (url.includes('sheet=New%20Zealand') || url.includes('sheet=New Zealand')) {
      rows = normalizeNewZealandSheetRows(rows);
    }
    if (url.includes('sheet=Myanmar')) {
      rows = normalizeMyanmarSheetRows(rows);
    }
    if (url.includes('sheet=India')) {
      rows = normalizeIndiaSheetRows(rows);
    }
    if (url.includes('sheet=Mongolia')) {
      rows = normalizeMongoliaSheetRows(rows);
    }
    if (url.includes('sheet=Pakistan')) {
      rows = normalizePakistanSheetRows(rows);
    }
    if (
      url.includes('sheet=Bangladesh') ||
      url.includes('sheet=Sri%20Lanka') ||
      url.includes('sheet=Nepal') ||
      url.includes('sheet=Timor-Leste')
    ) {
      rows = normalizePetrolDieselSheetRows(rows);
    }
    if (url.includes('sheet=Bhutan')) {
      rows = normalizeIndiaSheetRows(rows);
    }
    if (
      url.includes('sheet=Maldives') ||
      url.includes('sheet=Afghanistan') ||
      url.includes('sheet=Kazakhstan') ||
      url.includes('sheet=Uzbekistan') ||
      url.includes('sheet=Kyrgyzstan') ||
      url.includes('sheet=Tajikistan') ||
      url.includes('sheet=Turkmenistan')
    ) {
      rows = normalizeMongoliaSheetRows(normalizeDatedNationalFuelRows(rows));
    }
    if (
      url.includes('sheet=UAE') ||
      url.includes('sheet=Saudi%20Arabia') ||
      url.includes('sheet=Qatar') ||
      url.includes('sheet=Kuwait') ||
      url.includes('sheet=Bahrain') ||
      url.includes('sheet=Oman') ||
      url.includes('sheet=Israel') ||
      url.includes('sheet=Jordan') ||
      url.includes('sheet=Lebanon') ||
      url.includes('sheet=Iraq') ||
      url.includes('sheet=Iran') ||
      url.includes('sheet=Yemen')
    ) {
      rows = normalizeDatedNationalFuelRows(rows);
    }
  } catch (err) {
    if (typeof console !== 'undefined' && console.error) {
      console.error('parseSheetCsvFromText failed', url, err);
    }
    rows = [];
  }

  if (!sheetUrlIsMetaRegistry(url)) {
    rows = normalizeNationalFuelGradeAliases(rows);
    rows = rowsWithinSheetPublishWindow(rows);
  }
  return rows;
}

/** Fetch and cache a CSV Google Sheet by URL. */
async function ensureSheetRows(url) {
  const now = Date.now();
  const hit = _sheetCache.get(url);
  const ttl = sheetUrlIsMetaRegistry(url) ? CURRENCY_SHEET_CACHE_TTL_MS : SHEET_CACHE_TTL_MS;
  if (hit && now - hit.t < ttl) return hit.rows;
  /* Bundle preload path: the `/api/home-bundle` payload already shipped
     the CSV text for this tab, so skip the per-sheet fetch entirely. */
  let text;
  const preloaded = _sheetTextPreload.get(url);
  if (preloaded != null) {
    _sheetTextPreload.delete(url);
    if (isUsableSheetCsvText(preloaded)) {
      text = preloaded;
    }
  }
  const fromBundlePreload = text !== undefined;
  if (text === undefined) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 15_000);
    let res;
    try {
      res = await fetch(googleSheetCsvFetchUrl(url), { signal: ac.signal });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`Sheet fetch ${res.status}`);
    text = await res.text();
  }
  if (!fromBundlePreload) {
    await ppxYieldToMain();
  }
  const rows = parseSheetCsvFromText(url, text);
  _sheetCache.set(url, { rows, t: now });
  return rows;
}

/** Stable names for home-parse-worker (utils.min.js mangles function identifiers). */
(function ppxExportHomeParseWorkerApi() {
  var g =
    typeof self !== 'undefined'
      ? self
      : typeof globalThis !== 'undefined'
        ? globalThis
        : null;
  if (!g) return;
  try {
    g.__ppxParseSheetCsvFromText = parseSheetCsvFromText;
    g.__ppxParseMalaysiaFuelJsonToRows = parseMalaysiaFuelJsonToRows;
  } catch (_) {}
})();

