/**
 * The household natural-gas workbook — `GasPrice.xyz`.
 *
 * A policy over the electricity modules, exactly as water is: the gas tabs use
 * the same `date | provider | household | business | industrial` shape (plus
 * `basis | url | verified` provenance), the same Overview registry and the same
 * bundle envelope, so every parser, quality gate, merge rule and fetch fan-out
 * in `electricity-sheet.js` applies unchanged. What differs is the workbook id
 * and the KV keys.
 *
 * Values are LOCAL CURRENCY PER kWh, all taxes and fixed charges in, for a home
 * heated with gas (Eurostat band D2, 20–199 GJ a year, and its nearest national
 * equivalent). Rows are dated to the period they describe. The pipeline that
 * writes the workbook is `~/Library/Application Support/PetrolPrice/gas/`.
 */

import {
  ELECTRICITY_QUALITY_POLICY,
  electricityBundleMayReplace,
  electricityBundleReadable,
  electricityBundleTabs,
  fetchElectricityBundlePayload,
  looksLikeElectricityBundle,
  mergeElectricityBundles,
} from './electricity-sheet.js';

/** Workbook id; the same value lives in the pipeline's `gas-config.json`. */
export const GAS_SHEET_ID = '14V7SZ1SwR4bbrfjf6YzoyLdL9lZIyYQ7KPz-lHAyU7s';

/** KV keys. `:last` is the last-known-good that outlives the fresh key's TTL. */
export const GAS_KV_KEY = 'gas:all';
export const GAS_KV_LAST_KEY = 'gas:all:last';

export const GAS_QUALITY_POLICY = ELECTRICITY_QUALITY_POLICY;

export const gasBundleTabs = electricityBundleTabs;
export const mergeGasBundles = mergeElectricityBundles;
export const gasBundleReadable = electricityBundleReadable;
export const gasBundleMayReplace = electricityBundleMayReplace;
export const looksLikeGasBundle = looksLikeElectricityBundle;

/** Read the whole gas workbook: Overview first, then every market it declares. */
export function fetchGasBundlePayload(opts = {}) {
  return fetchElectricityBundlePayload({ ...opts, sheetId: GAS_SHEET_ID });
}
