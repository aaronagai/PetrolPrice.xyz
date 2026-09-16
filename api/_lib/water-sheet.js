/**
 * The household-water workbook — the third utility, after fuel and electricity.
 *
 * Deliberately a policy over the electricity modules rather than a copy: the
 * water tabs use the same `date | provider | household | business | industrial`
 * shape (plus `basis | url | verified` provenance), the same Overview registry
 * and the same bundle envelope, so every parser, quality gate, merge rule and
 * fetch fan-out in `electricity-sheet.js` applies unchanged. What differs is
 * the workbook id, the KV keys, and one parsing rule: a `0` is a real price.
 *
 * Values are LOCAL CURRENCY PER m³, VAT included, at 15 m³/month — the bill
 * at 15 m³ divided by 15, covering water, sewerage where it is billed, fixed
 * charges and tax (the IBNET / GWI convention). Each tab's `basis` column says
 * what its figure includes; the pipeline that writes it is
 * `~/Library/Application Support/PetrolPrice/water/`.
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

/** Workbook id; the same value lives in the pipeline's `water-config.json`. */
export const WATER_SHEET_ID = '1D66DC-9XFXcC3A6S3zRmDIPk_6KCEePwBi7A26_n2lQ';

/** KV keys. `:last` is the last-known-good that outlives the fresh key's TTL. */
export const WATER_KV_KEY = 'water:all';
export const WATER_KV_LAST_KEY = 'water:all:last';

export const WATER_QUALITY_POLICY = ELECTRICITY_QUALITY_POLICY;

export const waterBundleTabs = electricityBundleTabs;
export const mergeWaterBundles = mergeElectricityBundles;
export const waterBundleReadable = electricityBundleReadable;
export const waterBundleMayReplace = electricityBundleMayReplace;
export const looksLikeWaterBundle = looksLikeElectricityBundle;

/** Read the whole water workbook: Overview first, then every market it declares. */
export function fetchWaterBundlePayload(opts = {}) {
  return fetchElectricityBundlePayload({ ...opts, sheetId: WATER_SHEET_ID });
}
