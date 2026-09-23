/**
 * The jet fuel workbook — the fifth, after fuel, electricity, water and
 * intelligence.
 *
 * A policy over the electricity modules, as water is: dated provider rows, the
 * same Overview registry, the same bundle envelope, so every parser, quality
 * gate, merge rule and fetch fan-out in `electricity-sheet.js` applies. The one
 * difference is the column names. A jet fuel tab says what its prices are —
 *
 *   date | provider | domestic | international | basis | url | verified
 *
 * — and those map onto the class shape (`household` / `business`) as each tab
 * is fetched, so KV, the snapshot and the build all hold tabs the electricity
 * readers already understand. The page relabels the classes back.
 *
 * Values are LOCAL CURRENCY PER LITRE. A market's `basis` says what its figure
 * is — the US row is a wholesale benchmark, the others posted airport prices —
 * and the pipeline that writes it is
 * `~/Library/Application Support/PetrolPrice/jetfuel/`.
 */

import { fetchSheetTabs, fetchText, gvizUrl, sheetFetchInit } from './bundle-fetch.js';
import {
  ELECTRICITY_FETCH_POLICY,
  ELECTRICITY_QUALITY_POLICY,
  electricityBundleMayReplace,
  electricityBundleReadable,
  electricityBundleTabs,
  fetchElectricityBundlePayload,
  isElectricityMarketCsv,
  looksLikeElectricityBundle,
  mergeElectricityBundles,
  parseCsvRows,
} from './electricity-sheet.js';

/** Workbook id; the same value lives in the pipeline's `jetfuel-config.json`. */
export const JETFUEL_SHEET_ID = '1jpaSNnvhlv4FS3y5aMva0_U2jbeQkMaMiSAenlGiIFQ';

/** KV keys. `:last` is the last-known-good that outlives the fresh key's TTL. */
export const JETFUEL_KV_KEY = 'jetfuel:all';
export const JETFUEL_KV_LAST_KEY = 'jetfuel:all:last';

/** Sheet column → the class it is read as. */
export const JETFUEL_COLUMNS = { domestic: 'household', international: 'business' };

/**
 * Rename a tab's header cells from the jet fuel names to the class names.
 * Only the header line is touched, only whole cells match, and a tab that is
 * already in the class shape (the snapshot, KV) passes through unchanged.
 */
export function mapJetFuelCsv(csv) {
  const text = String(csv || '');
  const nl = text.indexOf('\n');
  const head = nl === -1 ? text : text.slice(0, nl);
  const rest = nl === -1 ? '' : text.slice(nl);
  const mapped = head
    .split(',')
    .map((cell) => {
      const m = cell.match(/^(\s*"?)([^"]*?)("?\s*\r?)$/);
      if (!m) return cell;
      const to = JETFUEL_COLUMNS[m[2].trim().toLowerCase()];
      return to ? m[1] + to + m[3] : cell;
    })
    .join(',');
  return mapped + rest;
}

const JETFUEL_FETCH_POLICY = {
  ...ELECTRICITY_FETCH_POLICY,
  isDataCsv: (text) => isElectricityMarketCsv(mapJetFuelCsv(text)),
};

export const JETFUEL_QUALITY_POLICY = ELECTRICITY_QUALITY_POLICY;

export const jetfuelBundleTabs = electricityBundleTabs;
export const mergeJetFuelBundles = mergeElectricityBundles;
export const jetfuelBundleReadable = electricityBundleReadable;
export const jetfuelBundleMayReplace = electricityBundleMayReplace;
export const looksLikeJetFuelBundle = looksLikeElectricityBundle;

/* --------------------------------------------------------------------------
   Airline fuel surcharges — the passenger side, in the same workbook.

     Airlines:   key | airline | origin | currency | live | how | url | notes
     sc_<key>:   date | route | amount | currency | reference | url | verified

   They ride in the same bundle as extra tabs. The quality gate only judges the
   Overview's markets, and the merge keeps any tab it does not recognise, so a
   surcharge tab can neither pass nor fail the airport-price bundle.
-------------------------------------------------------------------------- */

export const JETFUEL_AIRLINES_TAB = 'Airlines';

function headOf(text) {
  const t = String(text || '').trim();
  if (!t || /^<|<html/i.test(t.slice(0, 200))) return '';
  return (t.split(/\r?\n/)[0] || '').toLowerCase();
}

export function isAirlinesRegistryCsv(text) {
  const h = headOf(text);
  return h.includes('key') && h.includes('airline') && h.includes('origin') && h.includes('live');
}

export function isSurchargeCsv(text) {
  const h = headOf(text);
  return h.includes('date') && h.includes('route') && h.includes('amount') && h.includes('currency');
}

/** Registry rows marked live, as `{ key, airline, origin, currency, how, url, notes }`. */
export function parseAirlinesRegistry(csv) {
  return parseCsvRows(csv || '')
    .filter((r) => String(r.key || '').trim() && /^(yes|y|true|1)$/i.test(String(r.live || '').trim()))
    .map((r) => ({
      key: String(r.key).trim(),
      airline: String(r.airline || '').trim(),
      origin: String(r.origin || '').trim(),
      currency: String(r.currency || '').trim().toUpperCase(),
      how: String(r.how || '').trim().toLowerCase(),
      url: String(r.url || '').trim(),
      notes: String(r.notes || '').trim(),
    }));
}

const SURCHARGE_FETCH_POLICY = {
  ...ELECTRICITY_FETCH_POLICY,
  isDataCsv: isSurchargeCsv,
  isRegistryTab: () => false,
};

async function fetchSurchargeTabs(fetchInit) {
  const reg = await fetchText(gvizUrl(JETFUEL_AIRLINES_TAB, JETFUEL_SHEET_ID), fetchInit);
  if (!isAirlinesRegistryCsv(reg)) return {};
  const tabs = parseAirlinesRegistry(reg).map((a) => `sc_${a.key}`);
  const sheets = tabs.length
    ? await fetchSheetTabs(tabs, { sheetId: JETFUEL_SHEET_ID, fetchInit, policy: SURCHARGE_FETCH_POLICY })
    : {};
  return { [JETFUEL_AIRLINES_TAB]: reg, ...sheets };
}

/** Read the whole jet fuel workbook: Overview first, then every market it
    declares, then the surcharge registry and its schedules. A surcharge fetch
    that fails costs the surcharge section, never the airport prices. */
export async function fetchJetFuelBundlePayload(opts = {}) {
  const [bundle, surcharges] = await Promise.all([
    fetchElectricityBundlePayload({
      ...opts,
      sheetId: JETFUEL_SHEET_ID,
      fetchPolicy: JETFUEL_FETCH_POLICY,
      mapCsv: mapJetFuelCsv,
    }),
    fetchSurchargeTabs(sheetFetchInit()).catch(() => ({})),
  ]);
  return { ...bundle, sheets: { ...bundle.sheets, ...surcharges } };
}
