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

/** Read the whole jet fuel workbook: Overview first, then every market it declares. */
export function fetchJetFuelBundlePayload(opts = {}) {
  return fetchElectricityBundlePayload({
    ...opts,
    sheetId: JETFUEL_SHEET_ID,
    fetchPolicy: JETFUEL_FETCH_POLICY,
    mapCsv: mapJetFuelCsv,
  });
}
