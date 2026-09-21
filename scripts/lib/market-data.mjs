/**
 * Market data layer for the static page builder.
 *
 * Reads the same home-bundle payload the cron writes to KV, and turns it into one
 * record per market: full price history, headline changes, freshness, and the
 * index/noindex decision.
 *
 * Prices are read through `normalizedSheetRows` / `normalizedMyRows` so this file
 * and `/api/v1/prices` share exactly one parsing path — including the fuel-column
 * remap, the USA gallon conversion, and the Singapore/Hong Kong provider rows.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COUNTRIES,
  PER_REGION_KEY_BY_COUNTRY,
  normalizedSheetRows,
  normalizedMyRows,
  parseRowDateMs,
  isRowDateWithinCutoff,
} from '../../api/_lib/v1-common.js';
import FX_SNAPSHOT from '../../api/_lib/fx-snapshot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

export const US_GALLON_LITERS = 3.785411784;
export const ORIGIN = 'https://petrolprice.xyz';

/* ---------------------------------------------------------------------------
   Freshness gate
--------------------------------------------------------------------------- */

/**
 * A market is publishable when its data is recent *relative to how often that
 * market actually publishes*. Samoa moves roughly twice a year; a flat 14-day
 * rule would permanently hide it despite the data being perfectly current.
 *
 * `HARD_STALE_DAYS` is the backstop: past it, no publication cadence excuses the
 * number, so the page is built but kept out of the index.
 */
export const GATE = {
  minFreshDays: 14,
  cadenceMultiplier: 2,
  hardStaleDays: 120,
  minGrades: 1,
  minHistoryPoints: 8,
  /* How long a recorded source check stays good. The refresh batches run
     weekly to monthly, so 45 days is a missed cycle plus slack — past it we no
     longer know the price is current, whether or not it ever moves. */
  maxVerifiedDays: 45,
};

/* ---------------------------------------------------------------------------
   Naming: registry name → Currency-tab slug, and → public URL slug
--------------------------------------------------------------------------- */

/** Registry name → `Currency` tab market key, where plain slugification misses. */
const CURRENCY_TAB_ALIASES = {
  'United Kingdom': 'uk',
  'United States': 'usa',
  'United Arab Emirates': 'uae',
  'Democratic Republic of the Congo': 'drc',
  'Republic of the Congo': 'republic_of_congo',
  "Côte d'Ivoire": 'ivory_coast',
};

/**
 * Registry name → public URL slug, where plain slugification is wrong or where a
 * more-searched exonym wins. `Côte d'Ivoire` publishes as `ivory-coast`; the
 * diacritic form 301s to it (see vercel.json).
 */
const URL_SLUG_OVERRIDES = {
  "Côte d'Ivoire": 'ivory-coast',
};

/** Lowercase, strip diacritics, collapse to a separator. */
function slugifyWith(name, sep) {
  return String(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, sep)
    .replace(new RegExp(`^${sep}+|${sep}+$`, 'g'), '');
}

export function urlSlug(name) {
  return URL_SLUG_OVERRIDES[name] || slugifyWith(name, '-');
}

/**
 * Registry name → workbook market key (`United Kingdom` → `uk`). Exported
 * because the EV workbook keys its tabs by exactly this slug — the dashboard
 * copies the fuel Overview's `market` column when it creates them — so the two
 * sheets can be joined without a second, drifting copy of these aliases.
 */
export function currencyTabKey(name) {
  return CURRENCY_TAB_ALIASES[name] || slugifyWith(name, '_');
}

/* ---------------------------------------------------------------------------
   Regions — taken from the `Currency` tab's own `group` column, not invented here
--------------------------------------------------------------------------- */

export const REGIONS = {
  sea: { slug: 'southeast-asia', name: 'Southeast Asia' },
  'east asia': { slug: 'east-asia', name: 'East Asia' },
  'south asia': { slug: 'south-asia', name: 'South Asia' },
  'central asia': { slug: 'central-asia', name: 'Central Asia' },
  'middle east': { slug: 'middle-east', name: 'the Middle East' },
  'north america': { slug: 'north-america', name: 'North America' },
  'central america & caribbean': {
    slug: 'central-america-caribbean',
    name: 'Central America & the Caribbean',
  },
  europe: { slug: 'europe', name: 'Europe' },
  'south america': { slug: 'south-america', name: 'South America' },
  africa: { slug: 'africa', name: 'Africa' },
  oceania: { slug: 'oceania', name: 'Oceania' },
};

/* ---------------------------------------------------------------------------
   Fuel grades
--------------------------------------------------------------------------- */

/** Broad category, used where a market-specific name would read oddly. */
export const GRADE_LABELS = {
  RON95: 'Petrol',
  RON97: 'Premium petrol',
  diesel: 'Diesel',
  diesel_plus: 'Premium diesel',
  diesel_budi: 'Subsidised diesel',
};

export const GRADE_ORDER = ['RON95', 'RON97', 'diesel', 'diesel_plus', 'diesel_budi'];

/**
 * The registry's `RON95` slot is filled from a different column in every market —
 * `ron95` in Malaysia, `gasohol_95` in Thailand, `ron92` in Cambodia, `regular` in
 * the USA. Naming the grade after the column it actually came from is both more
 * honest and the term people search ("ron95 price malaysia").
 */
export const COLUMN_LABELS = {
  ron91: 'RON 91',
  ron92: 'RON 92',
  ron95: 'RON 95',
  ron95_v: 'RON 95-V',
  ron95_iii: 'RON 95-III',
  ron95_skps: 'RON 95 SKPS',
  ron95_budi95: 'RON 95 BUDI95',
  ron97: 'RON 97',
  ron98: 'RON 98',
  gasohol_95: 'Gasohol 95',
  gasohol_91: 'Gasohol 91',
  e85: 'E85',
  e20: 'E20',
  gasoline: 'Gasoline',
  gasoline_95: 'Gasoline 95',
  gasoline_98: 'Gasoline 98',
  gasoline_premium: 'Premium gasoline',
  vpower_gasoline: 'V-Power',
  premium_2: 'Premium',
  regular: 'Regular',
  midgrade: 'Mid-grade',
  premium: 'Premium',
  entry: 'Entry grade',
  diesel: 'Diesel',
  diesel_b7: 'Diesel B7',
  // Malaysia's diesel subsidy (BUDI MADANI). Not BUDI95, which is a petrol scheme.
  diesel_budi: 'Subsidised diesel',
  diesel_euro5: 'Diesel Euro 5',
  diesel_euro2: 'Diesel Euro 2',
  diesel_eastmsia: 'Diesel (East Malaysia)',
  premium_diesel: 'Premium diesel',
  vpower_diesel: 'V-Power diesel',
  kerosene: 'Kerosene',
};

/**
 * Where a column name means something different locally. `normalizeUsaV1Rows` maps the
 * USA sheet's `regular` column onto `ron92`; calling that "RON 92" on a US page would
 * be nonsense — nobody in America buys RON. Mexico sells Magna, not "entry grade".
 */
const COUNTRY_COLUMN_LABELS = {
  US: { ron92: 'Regular' },
  CA: { ron92: 'Regular' },
  MX: { entry: 'Magna (regular)' },
};

/**
 * Prefer the market's own name for the grade — "RON 95" in Malaysia, "Gasohol 95"
 * in Thailand, "Regular" in the USA. Falling back to the broad category would
 * mislabel markets whose slot is filled from an unusual column, so we only do it
 * when the column is unknown. Prose (H1, FAQ, meta) still says "petrol"/"diesel".
 */
export function gradeLabel(grade, sourceColumn, iso2) {
  const local = iso2 && COUNTRY_COLUMN_LABELS[iso2] && COUNTRY_COLUMN_LABELS[iso2][sourceColumn];
  const specific = local || (sourceColumn ? COLUMN_LABELS[sourceColumn] : null);
  return specific || GRADE_LABELS[grade] || grade;
}

/** Petrol grades before diesel grades; cheapest first inside each family. */
export function familyOf(column) {
  return /diesel/.test(column) ? 'diesel' : 'petrol';
}

/**
 * The grade a page leads with. Normally the registry's `RON95` slot, which every
 * other surface treats as "petrol". The USA is the exception: its `RON95` resolves to
 * `midgrade` (the closest octane equivalent, RON 95 ≈ 90 AKI), but the number
 * Americans search for — and that AAA and GasBuddy quote — is `regular`.
 */
const HEADLINE_PETROL = { US: 'x_ron92' };

/* ---------------------------------------------------------------------------
   Small helpers
--------------------------------------------------------------------------- */

function asNum(v) {
  if (v == null) return null;
  const s = String(v).replace(/[, ]/g, '').replace(/^[A-Z$]+\s?/i, '').trim();
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function pickCell(row, selectors) {
  for (const k of selectors) {
    const v = asNum(row[k]);
    if (v != null) return v;
  }
  return null;
}

/** Which selector actually supplied the value — used to name the grade. */
function pickColumn(row, selectors) {
  for (const k of selectors) {
    if (asNum(row[k]) != null) return k;
  }
  return null;
}

function isoDate(ms) {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}` +
    `-${String(d.getUTCDate()).padStart(2, '0')}`
  );
}

export function daysBetween(aIso, bIso) {
  return Math.round((Date.parse(bIso) - Date.parse(aIso)) / 86400000);
}

/** Median of a numeric array (upper median for even lengths). */
function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/* ---------------------------------------------------------------------------
   Parsing
--------------------------------------------------------------------------- */

/** Minimal CSV row splitter for the quoted `Currency` tab. */
function splitQuoted(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/* --------------------------------------------------------------------------
   FX orientation

   The `Currency` tab is meant to hold USD-per-unit (MYR 0.244, TRY 0.021) and
   mostly does — but four rows hold the reciprocal, units-per-USD (HUF 311,
   CZK 21.2, SEK 9.6, DKK 6.5). Multiplied blindly that put Hungary at
   $785,154 a litre on its own live market page.

   Direction is settled against the ECB snapshot already kept for
   /api/v1/brent, not guessed from the petrol price. The guess is unsafe at
   both ends and would have made things worse: Libya's pump price really is
   about $0.03 a litre, so "too low to be real" flips a correct rate, and
   Hong Kong's $4.06 really is the world's dearest, so "too high" flags one.
   Arithmetic against a known rate has no such edges — and it happens to cover
   all four bad rows, none of the awkward ones.

   Only the *direction* is corrected, never the value: an inverted row is
   flipped to its own reciprocal rather than replaced with the ECB figure,
   which may be days older than the sheet's. Currencies the ECB does not
   publish are left exactly as the sheet has them — an unprovable flip is
   worse than a reported one.
-------------------------------------------------------------------------- */

/** The sheet reading must be this much closer, as a ratio, before we flip. */
const FX_ORIENT_MARGIN = Math.log(1.5);

function ecbUnitsPerUsd(currency) {
  const series = FX_SNAPSHOT && FX_SNAPSHOT.fx ? FX_SNAPSHOT.fx[currency] : null;
  if (!Array.isArray(series) || !series.length) return null;
  const last = series[series.length - 1];
  const v = Array.isArray(last) ? Number(last[1]) : NaN;
  return Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * @param {number|null} sheetRate value as the Currency tab has it
 * @param {string} currency ISO 4217
 * @returns {{ rate: number|null, inverted: boolean }} rate is USD-per-unit
 */
export function orientFxRate(sheetRate, currency) {
  if (!(sheetRate > 0)) return { rate: sheetRate, inverted: false };
  const perUsd = ecbUnitsPerUsd(currency);
  if (!perUsd) return { rate: sheetRate, inverted: false };
  const usdPerUnit = 1 / perUsd;
  /* Log space, so "ten times out" reads the same size whichever way it is out
     — a plain difference would let big-number currencies dominate. */
  const asUsdPerUnit = Math.abs(Math.log(sheetRate / usdPerUnit));
  const asUnitsPerUsd = Math.abs(Math.log(sheetRate / perUsd));
  if (asUnitsPerUsd + FX_ORIENT_MARGIN < asUsdPerUnit) {
    return { rate: 1 / sheetRate, inverted: true };
  }
  return { rate: sheetRate, inverted: false };
}

/**
 * Name the Currency rows that were upside down. Correcting them in code keeps
 * the site right; only editing the sheet stops them coming back.
 */
export function reportInvertedFx(markets, log = console.log) {
  const bad = (markets || []).filter((m) => m.fxSheetRate);
  if (!bad.length) return bad;
  log(
    `\n  ⚠ Currency tab holds units-per-USD, not USD-per-unit, for ${bad.length} market(s).\n` +
      '    Oriented against the ECB snapshot for this build; fix the sheet rows so it stops:\n' +
      bad
        .map((m) => `      ${m.iso2}  ${m.currency}  sheet ${m.fxSheetRate}  →  should be ${m.fx.toPrecision(6)}`)
        .join('\n'),
  );
  return bad;
}

/**
 * The `Currency` tab carries both the USD rate and the region grouping. `group`
 * is only written on the first row of each block, so it carries downward.
 */
export function parseCurrencyTab(csv) {
  const fx = {};
  const region = {};
  /** market -> ISO date the refresh last confirmed the price against its source. */
  const verified = {};
  const lines = String(csv || '').trim().split('\n');
  /* Read by header name, not position: `last_verified` was appended to the tab
     after this parser was written, and a positional read would either miss it
     or shift if the columns are ever reordered. */
  const header = splitQuoted(lines[0] || '').map((c) => c.trim().toLowerCase());
  const col = (name, fallback) => {
    const i = header.indexOf(name);
    return i === -1 ? fallback : i;
  };
  const iGroup = col('group', 0);
  const iMarket = col('market', 1);
  const iRate = col('fx_rate', 2);
  const iVerified = col('last_verified', -1);
  let group = '';
  for (const line of lines.slice(1)) {
    const cells = splitQuoted(line);
    if (cells[iGroup]) group = cells[iGroup].trim().toLowerCase();
    const market = (cells[iMarket] || '').trim();
    if (!market) continue;
    const rate = asNum(cells[iRate]);
    if (rate != null && rate > 0) fx[market] = rate;
    if (group) region[market] = group;
    if (iVerified !== -1) {
      const v = (cells[iVerified] || '').trim().slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) verified[market] = v;
    }
  }
  return { fx, region, verified };
}

/** Subsidised grade names, keyed by registry country name. */
export function loadSubsidies() {
  const syncSrc = fs.readFileSync(path.join(ROOT, 'scripts/sync-fuel-subsidies.mjs'), 'utf8');
  const start = syncSrc.indexOf('const COUNTRY_NAMES');
  const block = syncSrc.slice(start, syncSrc.indexOf('};', start));
  const names = {};
  for (const m of block.matchAll(/(\d+):\s*'([^']+)'/g)) names[m[1]] = m[2];

  const rules = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'assets/fuel-subsidies.json'), 'utf8'),
  ).rules;

  const byName = {};
  for (const [num, name] of Object.entries(names)) {
    if (rules[num] && rules[num].length) byName[name] = rules[num];
  }
  return byName;
}

/* ---------------------------------------------------------------------------
   Series
--------------------------------------------------------------------------- */

function rowsForCountry(country, bundle) {
  if (country.source === 'my-fuel') {
    if (!bundle.my) return [];
    let json;
    try { json = JSON.parse(bundle.my); } catch (_) { return []; }
    return normalizedMyRows(country, json) || [];
  }
  const csv = bundle.sheets ? bundle.sheets[country.sheet] : '';
  if (!csv) return [];
  return normalizedSheetRows(country, csv) || [];
}

/**
 * Which column the registry actually reads for each mapped grade, at the latest date.
 * The map lists fallbacks; only the first one present is the one in use.
 */
function chosenColumns(country, latestRows) {
  const chosen = {};
  for (const grade of GRADE_ORDER) {
    const selectors = (country.map || {})[grade];
    if (!selectors) continue;
    for (const r of latestRows) {
      const col = pickColumn(r, selectors);
      if (col) { chosen[grade] = col; break; }
    }
  }
  return chosen;
}

/**
 * What to publish for a market: the registry's mapped grades, plus any fuel column
 * the map never reads.
 *
 * That second half matters. `/api/v1/prices` exposes three slots (RON95/RON97/diesel),
 * so the USA's `regular` — the single most-searched US fuel price — is invisible,
 * because its RON95 slot resolves to `midgrade` (the nearest octane equivalent). The
 * page is not the API, and can show both. This is also what surfaces Thailand's E20,
 * Vietnam's Euro-2 diesel and Brunei's V-Power.
 *
 * Mapped grades keep their whole fallback chain, so history stays continuous when a
 * market renames a column. Extras are pinned to the one column they came from.
 */
function gradeSpecs(country, latestRows) {
  const chosen = chosenColumns(country, latestRows);
  const specs = [];

  for (const grade of GRADE_ORDER) {
    if (!chosen[grade]) continue;
    specs.push({
      key: grade,
      column: chosen[grade],
      selectors: country.map[grade],
      extra: false,
    });
  }

  const used = new Set(Object.values(chosen));
  for (const col of Object.keys(COLUMN_LABELS)) {
    if (used.has(col)) continue;
    if (!latestRows.some((r) => asNum(r[col]) != null)) continue;
    specs.push({ key: `x_${col}`, column: col, selectors: [col], extra: true });
  }

  return specs;
}

/** Average each grade across the rows sharing one date (sub-national or per-provider). */
function aggregateGrades(country, rows, specs) {
  const prices = {};
  for (const spec of specs) {
    const nums = rows.map((r) => pickCell(r, spec.selectors)).filter((n) => n != null);
    if (!nums.length) continue;
    let v = nums.reduce((a, b) => a + b, 0) / nums.length;
    if (country.unit === 'gal') v = v / US_GALLON_LITERS;
    prices[spec.key] = Math.round(v * 10000) / 10000;
  }
  return prices;
}

/** Group rows by publication date, chronologically. */
function rowsByDate(rows) {
  const valid = rows.filter((r) => r && r.date && isRowDateWithinCutoff(r.date));
  const byDate = new Map();
  for (const r of valid) {
    const t = parseRowDateMs(r.date);
    if (!Number.isFinite(t)) continue;
    if (!byDate.has(t)) byDate.set(t, []);
    byDate.get(t).push(r);
  }
  return byDate;
}

/** Chronological `[{ date, prices }]`, one entry per publication date. */
function buildSeries(country, byDate, specs) {
  const series = [];
  for (const t of [...byDate.keys()].sort((a, b) => a - b)) {
    const prices = aggregateGrades(country, byDate.get(t), specs);
    if (Object.keys(prices).length) series.push({ date: isoDate(t), prices });
  }
  return series;
}

/**
 * Typical gap between publications, measured over the most recent window so that
 * a market which used to publish annually and now publishes weekly reads as weekly.
 */
function publishCadenceDays(series, window = 8) {
  if (series.length < 2) return null;
  const recent = series.slice(-(window + 1));
  const gaps = [];
  for (let i = 1; i < recent.length; i++) gaps.push(daysBetween(recent[i - 1].date, recent[i].date));
  const m = median(gaps.filter((g) => g > 0));
  return m || null;
}

/**
 * Price DNA per grade: where today sits against everything we hold. Powers the
 * "Price records" section on the market pages.
 *
 * Honesty rules: percentile only with ≥30 readings; typical step only with ≥5
 * real changes; 52-week range only with ≥4 readings inside the window. Grades
 * with <8 readings are omitted entirely.
 */
function priceRecords(series, grades) {
  const out = {};
  const nowMs = Date.now();
  for (const g of grades) {
    const pts = [];
    for (const p of series) {
      const v = p.prices[g];
      if (v != null && Number.isFinite(v) && v > 0) pts.push({ date: p.date, v });
    }
    if (pts.length < 8) continue;

    const today = pts[pts.length - 1].v;
    let hi = pts[0], lo = pts[0];
    for (const p of pts) {
      if (p.v > hi.v) hi = p;
      if (p.v < lo.v) lo = p;
    }

    let percentile = null;
    if (pts.length >= 30) {
      const above = pts.filter((p) => p.v > today).length;
      percentile = Math.round((above / pts.length) * 100);
    }

    const steps = [];
    for (let i = 1; i < pts.length; i++) {
      const d = Math.abs(pts[i].v - pts[i - 1].v);
      if (d > 1e-9) steps.push(d);
    }
    steps.sort((a, b) => a - b);
    const typicalStep = steps.length >= 5 ? steps[steps.length >> 1] : null;

    const yearPts = pts.filter((p) => nowMs - Date.parse(p.date) <= 365 * 86400000);
    const yearRange =
      yearPts.length >= 4
        ? {
            min: Math.min(...yearPts.map((p) => p.v)),
            max: Math.max(...yearPts.map((p) => p.v)),
          }
        : null;

    out[g] = {
      n: pts.length,
      since: pts[0].date,
      today,
      percentile,
      high: { v: hi.v, date: hi.date },
      low: { v: lo.v, date: lo.date },
      typicalStep,
      yearRange,
    };
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Soft "next update expected around" date: last publication + one cadence.
 * Only when the cadence is regular enough to say anything (≤45d) and the feed
 * isn't already overdue by more than one full cycle.
 */
function nextExpectedDate(series, cadence) {
  if (!cadence || cadence > 45 || !series.length) return null;
  const lastMs = Date.parse(series[series.length - 1].date);
  if (!Number.isFinite(lastMs)) return null;
  let next = lastMs + Math.round(cadence) * 86400000;
  const now = Date.now();
  if (next < now) next += Math.round(cadence) * 86400000; // roll one cycle forward
  if (next < now || next - now > 2 * cadence * 86400000) return null;
  return isoDate(next);
}

/** Percentage change for one grade over `days`, against the nearest earlier reading. */
function changeOver(series, grade, days) {
  if (series.length < 2) return null;
  const latest = series[series.length - 1];
  const now = latest.prices[grade];
  if (now == null) return null;

  const targetMs = Date.parse(latest.date) - days * 86400000;
  // Nearest reading at or before the target; tolerate half a window of drift.
  let best = null;
  for (const point of series) {
    if (point.prices[grade] == null) continue;
    const t = Date.parse(point.date);
    if (t > targetMs) break;
    best = point;
  }
  if (!best || best.date === latest.date) return null;
  const spanDays = daysBetween(best.date, latest.date);
  if (spanDays < days * 0.5 || spanDays > days * 2.5) return null;

  const then = best.prices[grade];
  if (!then) return null;
  return {
    pct: ((now - then) / then) * 100,
    from: then,
    fromDate: best.date,
    spanDays,
  };
}

/** Latest-date breakdown by state / province / city / provider, where we have one. */
function subnationalBreakdown(country, rows, specs) {
  const key = PER_REGION_KEY_BY_COUNTRY[country.iso2];
  if (!key) return null;

  const valid = rows.filter((r) => r && r.date && isRowDateWithinCutoff(r.date) && r[key]);
  if (!valid.length) return null;

  let latestMs = -Infinity;
  for (const r of valid) {
    const t = parseRowDateMs(r.date);
    if (Number.isFinite(t) && t > latestMs) latestMs = t;
  }
  const latestRows = valid.filter((r) => parseRowDateMs(r.date) === latestMs);

  const byArea = new Map();
  for (const r of latestRows) {
    const area = String(r[key]).trim();
    if (!area) continue;
    if (!byArea.has(area)) byArea.set(area, []);
    byArea.get(area).push(r);
  }
  if (byArea.size < 2) return null;

  const areas = [...byArea.entries()]
    .map(([name, rs]) => ({ name, prices: aggregateGrades(country, rs, specs) }))
    .filter((a) => Object.keys(a.prices).length)
    .sort((a, b) => a.name.localeCompare(b.name));
  if (areas.length < 2) return null;

  return { key, label: key === 'provider' ? 'Provider' : titleCase(key), areas };
}

function titleCase(s) {
  return String(s).charAt(0).toUpperCase() + String(s).slice(1);
}

/* ---------------------------------------------------------------------------
   Build
--------------------------------------------------------------------------- */

/**
 * @param {{ my?: string, sheets?: Record<string,string> }} bundle
 * @param {{ today?: string }} [opts]
 * @returns {{ markets: any[], skipped: any[] }}
 */
export function buildMarkets(bundle, opts = {}) {
  const today = opts.today || isoDate(Date.now());
  const { fx, region, verified } = parseCurrencyTab(
    (bundle.sheets && (bundle.sheets.Currency || bundle.sheets.overview)) || '',
  );
  const subsidies = loadSubsidies();

  const markets = [];
  const skipped = [];

  for (const country of COUNTRIES) {
    const rows = rowsForCountry(country, bundle);
    const byDate = rowsByDate(rows);
    if (!byDate.size) {
      skipped.push({ iso2: country.iso2, name: country.name, reason: 'no price rows' });
      continue;
    }

    const latestMs = Math.max(...byDate.keys());
    const specs = gradeSpecs(country, byDate.get(latestMs));
    const series = buildSeries(country, byDate, specs);
    if (!series.length) {
      skipped.push({ iso2: country.iso2, name: country.name, reason: 'no price rows' });
      continue;
    }

    const latest = series[series.length - 1];
    const ageDays = daysBetween(latest.date, today);
    const cadence = publishCadenceDays(series);

    const columnOf = Object.fromEntries(specs.map((s) => [s.key, s.column]));
    const grades = specs
      .map((s) => s.key)
      .filter((k) => latest.prices[k] != null)
      .sort((a, b) => {
        const fa = familyOf(columnOf[a]);
        const fb = familyOf(columnOf[b]);
        if (fa !== fb) return fa === 'petrol' ? -1 : 1;
        return latest.prices[a] - latest.prices[b];
      });

    const headline = HEADLINE_PETROL[country.iso2];
    const headlineGrade =
      headline && latest.prices[headline] != null
        ? headline
        : latest.prices.RON95 != null
          ? 'RON95'
          : grades.find((g) => familyOf(columnOf[g]) === 'petrol') || grades[0];

    const tabKey = currencyTabKey(country.name);
    const sheetFx = fx[tabKey] || null;
    const { rate: fxRate, inverted: fxInverted } = orientFxRate(sheetFx, country.currency);
    const regionKey = region[tabKey] || null;
    const regionInfo = regionKey ? REGIONS[regionKey] : null;
    const verifiedOn = verified[tabKey] || null;
    const verifiedDays = verifiedOn ? daysBetween(verifiedOn, today) : null;

    const changes = {};
    for (const g of grades) {
      changes[g] = {
        d30: changeOver(series, g, 30),
        d90: changeOver(series, g, 90),
        d365: changeOver(series, g, 365),
      };
    }

    // Cadence-aware freshness: a market publishing every ~150 days is not "stale"
    // at 39 days. The hard cap still applies.
    const allowedAge = Math.max(
      GATE.minFreshDays,
      cadence ? Math.round(cadence * GATE.cadenceMultiplier) : GATE.minFreshDays,
    );
    const blockReasons = [];
    /* Two different facts, and until now the gate only had one of them.
       `ageDays` is how old the newest price is; `verifiedDays` is how long since
       the refresh last confirmed that price against its source. A market whose
       price genuinely does not move — Brunei has sat at 0.31 for years — was
       noindexed for being correct, while a market whose feed had quietly died
       looked no different. Where a check is recorded, gate on the check. Where
       none is, fall back to the old age rule so nothing regresses. */
    if (verifiedDays != null) {
      if (verifiedDays > GATE.maxVerifiedDays) {
        blockReasons.push(
          `source last confirmed ${verifiedDays} days ago (expected ≤${GATE.maxVerifiedDays})`,
        );
      }
    } else if (ageDays > GATE.hardStaleDays) {
      blockReasons.push(`data ${ageDays} days old (hard cap ${GATE.hardStaleDays})`);
    } else if (ageDays > allowedAge) {
      blockReasons.push(`data ${ageDays} days old (expected ≤${allowedAge} for this market)`);
    }
    if (grades.length < GATE.minGrades) blockReasons.push('no fuel grades');
    if (series.length < GATE.minHistoryPoints) blockReasons.push(`only ${series.length} history points`);

    markets.push({
      iso2: country.iso2,
      name: country.name,
      slug: urlSlug(country.name),
      currency: country.currency,
      unit: country.unit || 'L',
      fx: fxRate,
      /* Set only when the sheet row was upside down, so a build can name the
         rows that need fixing at source instead of quietly carrying them. */
      fxSheetRate: fxInverted ? sheetFx : null,
      region: regionInfo,
      series,
      latest,
      ageDays,
      cadenceDays: cadence,
      verifiedOn,
      verifiedDays,
      allowedAgeDays: allowedAge,
      historyPoints: series.length,
      records: priceRecords(series, grades),
      nextExpected: nextExpectedDate(series, cadence),
      grades,
      headlineGrade,
      // Market-specific grade names: { RON95: 'RON 95' } for Malaysia,
      // { RON95: 'Gasohol 95' } for Thailand, { x_ron92: 'Regular' } for the USA.
      gradeNames: Object.fromEntries(
        specs
          .filter((s) => grades.includes(s.key))
          .map((s) => [s.key, gradeLabel(s.key, s.column, country.iso2)]),
      ),
      changes,
      subnational: subnationalBreakdown(country, rows, specs),
      subsidised: subsidies[country.name] || null,
      indexable: blockReasons.length === 0,
      blockReasons,
    });
  }

  flagDuplicateSeries(markets);

  for (const m of markets) m.indexable = m.blockReasons.length === 0;

  return { markets, skipped };
}

/**
 * Two markets whose entire price history is identical, to the cent, are not two
 * markets — they are a seeding bug. Publishing both is the clearest "scaled content"
 * signal we could hand Google, so neither is indexed until a human confirms the
 * source. The pages still build and still pass link equity (`noindex,follow`).
 */
function flagDuplicateSeries(markets) {
  const bySignature = new Map();
  for (const m of markets) {
    const sig = m.series
      .map((p) => `${p.date}:${Object.entries(p.prices).sort().map(([k, v]) => `${k}=${v}`).join(',')}`)
      .join('|');
    if (!bySignature.has(sig)) bySignature.set(sig, []);
    bySignature.get(sig).push(m);
  }
  for (const group of bySignature.values()) {
    if (group.length < 2) continue;
    for (const m of group) {
      const others = group.filter((o) => o !== m).map((o) => o.name);
      m.blockReasons.push(`price history identical to ${others.join(', ')}`);
    }
  }
}

/* ---------------------------------------------------------------------------
   Formatting (shared by the page renderer)
--------------------------------------------------------------------------- */

export function formatLocal(v) {
  if (v == null) return '—';
  if (v >= 1000) return Math.round(v).toLocaleString('en-US');
  if (v >= 1) return v.toFixed(2);
  return v.toFixed(3);
}

export function formatUsd(v) {
  if (v == null) return '—';
  return v >= 1 ? `$${v.toFixed(2)}` : `$${v.toFixed(3)}`;
}

export function toUsd(v, fx) {
  if (v == null || !fx) return null;
  return v * fx;
}

export function formatDateLong(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}
