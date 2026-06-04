/**
 * Shared checks for dashboard price bundles (KV + live fetch).
 * A bundle with mostly empty `sheets.*` CSV strings must never be served or preloaded.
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
 * @param {{ sheets?: Record<string, string>, my?: string }} bundle
 * @param {string[]} sheetTabs
 */
export function bundleSheetQuality(bundle, sheetTabs) {
  const sheets = bundle && bundle.sheets ? bundle.sheets : {};
  let filled = 0;
  const emptyTabs = [];
  for (const tab of sheetTabs) {
    const csv = sheets[tab];
    const ok =
      tab === 'overview' || tab === 'Overview'
        ? isRegistryMarketCsv(csv) || isUsableSheetCsv(csv)
        : isMarketFuelSheetCsv(csv);
    if (ok) filled += 1;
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

/** CSV for central overview registry (FX + planning); accepts legacy bundle keys. */
export function isRegistrySheetCsv(sheets) {
  if (!sheets || typeof sheets !== 'object') return false;
  const csv =
    sheets.overview ||
    sheets.Overview ||
    sheets.Overviews ||
    sheets.Currency ||
    sheets.Planning;
  return isRegistryMarketCsv(csv) || isUsableSheetCsv(csv);
}

/**
 * Whether a bundle is safe to serve from KV / localStorage / preload.
 * Requires overview registry tab (USD rates) and most country tabs populated.
 */
export function isBundleServeable(bundle, sheetTabs, opts = {}) {
  if (!bundle || typeof bundle !== 'object') return false;
  const minRatio = opts.minRatio ?? 0.85;
  const q = bundleSheetQuality(bundle, sheetTabs);
  const currencyOk = isRegistrySheetCsv(bundle.sheets);
  const myOk = typeof bundle.my === 'string' && bundle.my.trim().length > 20;
  if (!currencyOk) return false;
  if (!myOk) return false;
  if (q.ratio < minRatio) return false;
  return true;
}
