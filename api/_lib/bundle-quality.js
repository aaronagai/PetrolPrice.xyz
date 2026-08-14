/**
 * Shared checks for sheet-backed price bundles (KV + live fetch).
 * A bundle with mostly empty `sheets.*` CSV strings must never be served or preloaded.
 *
 * The *rule* — a registry tab plus most market tabs populated, or the bundle is
 * not servable — is the same for every workbook we read. Only the predicates
 * differ, so they arrive as a policy object. `FUEL_QUALITY_POLICY` is the
 * default, which keeps every existing call site byte-for-byte unchanged.
 */

import { isMarketFuelSheetCsv, isRegistryMarketCsv } from './sheet-tab-resolve.js';

const MIN_CSV_CHARS = 40;

/** True when text looks like a real gviz CSV export (header + at least one data row). */
export function isUsableSheetCsv(text) {
  if (typeof text !== 'string') return false;
  const t = text.trim();
  if (t.length < MIN_CSV_CHARS) return false;
  if (!t.includes(',')) return false;
  const lines = t.split(/\r?\n/).filter((ln) => ln.trim().length > 0);
  return lines.length >= 2;
}

/**
 * How a workbook's tabs are judged.
 *
 * @typedef {{
 *   isDataCsv: (text: string) => boolean,
 *   isRegistryCsv: (text: string) => boolean,
 *   isRegistryTab: (tab: string) => boolean,
 *   registryKeys: string[],
 *   requireMy?: boolean,
 * }} BundleQualityPolicy
 */
export const FUEL_QUALITY_POLICY = {
  isDataCsv: isMarketFuelSheetCsv,
  isRegistryCsv: isRegistryMarketCsv,
  isRegistryTab: (tab) => tab === 'overview' || tab === 'Overview',
  /* Legacy bundle consumers still read `sheets.Currency`. */
  registryKeys: ['overview', 'Overview', 'Overviews', 'Currency', 'Planning'],
  /* The dashboard bundle is not complete without the Malaysia API payload. */
  requireMy: true,
  /**
   * Accept a registry tab that merely looks like a CSV, even if its header does
   * not match. Long-standing fuel behaviour and worth keeping there: that
   * workbook's registry has had four names over its life (`overview`,
   * `Overviews`, `Currency`, `Planning`) and a header drift should not take the
   * site down. The electricity workbook has one registry tab of known shape, so
   * it turns this off — there, an Overview we cannot parse is a broken bundle,
   * and pretending otherwise would let one through the gate to produce a page
   * with no markets on it.
   */
  lenientRegistry: true,
};

function withPolicy(policy) {
  return policy && policy !== FUEL_QUALITY_POLICY ? { ...FUEL_QUALITY_POLICY, ...policy } : FUEL_QUALITY_POLICY;
}

/**
 * Did this tab arrive? The single answer, shared by the fan-out's retry pass
 * and the quality gate.
 *
 * It has to be one function because the two predicates disagree by design:
 * `isMarketFuelSheetCsv` is explicitly "usable AND NOT the registry", so a
 * perfectly good `overview` CSV fails it. The fan-out used to judge every tab
 * with the market predicate, which put `overview` in the retry set on every
 * single refresh and then discarded the retry's result for failing the same
 * check — a guaranteed wasted request that could never succeed. Registry tabs
 * are judged by the registry predicate here, and both callers use this.
 */
export function isTabPopulated(tab, csv, policy) {
  const p = withPolicy(policy);
  if (!p.isRegistryTab(tab)) return p.isDataCsv(csv);
  return p.isRegistryCsv(csv) || (p.lenientRegistry !== false && isUsableSheetCsv(csv));
}

/**
 * @param {{ sheets?: Record<string, string>, my?: string }} bundle
 * @param {string[]} sheetTabs
 * @param {BundleQualityPolicy} [policy]
 */
export function bundleSheetQuality(bundle, sheetTabs, policy) {
  const p = withPolicy(policy);
  const sheets = bundle && bundle.sheets ? bundle.sheets : {};
  let filled = 0;
  const emptyTabs = [];
  for (const tab of sheetTabs) {
    if (isTabPopulated(tab, sheets[tab], p)) filled += 1;
    else emptyTabs.push(tab);
  }
  const total = sheetTabs.length;
  return {
    filled,
    total,
    emptyTabs,
    ratio: total ? filled / total : 0,
  };
}

/** CSV for the central overview registry (FX + planning); accepts legacy bundle keys. */
export function isRegistrySheetCsv(sheets, policy) {
  if (!sheets || typeof sheets !== 'object') return false;
  const p = withPolicy(policy);
  let csv;
  for (const key of p.registryKeys) {
    if (sheets[key]) {
      csv = sheets[key];
      break;
    }
  }
  return p.isRegistryCsv(csv) || (p.lenientRegistry !== false && isUsableSheetCsv(csv));
}

/**
 * Whether a bundle is safe to serve from KV / localStorage / preload.
 * Requires the overview registry tab (USD rates) and most market tabs populated.
 *
 * @param {object} bundle
 * @param {string[]} sheetTabs
 * @param {{ minRatio?: number, policy?: BundleQualityPolicy }} [opts]
 */
export function isBundleServeable(bundle, sheetTabs, opts = {}) {
  if (!bundle || typeof bundle !== 'object') return false;
  const p = withPolicy(opts.policy);
  const minRatio = opts.minRatio ?? 0.85;
  const q = bundleSheetQuality(bundle, sheetTabs, p);
  const currencyOk = isRegistrySheetCsv(bundle.sheets, p);
  const myOk = !p.requireMy || (typeof bundle.my === 'string' && bundle.my.trim().length > 20);
  if (!currencyOk) return false;
  if (!myOk) return false;
  if (q.ratio < minRatio) return false;
  return true;
}
