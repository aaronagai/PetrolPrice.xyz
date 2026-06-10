/**
 * Google Sheet tab names: workbook uses overview `market` slugs with underscores
 * (e.g. `costa_rica`, `hong_kong`). The app still keys bundle data by legacy Title Case
 * names in config — fetch tries legacy first, then underscore slug.
 */

import { isUsableSheetCsv } from './bundle-quality.js';

/** True when CSV is the central overview registry, not a country fuel tab. */
export function isRegistryMarketCsv(text) {
  if (!isUsableSheetCsv(text)) return false;
  const head = (text.trim().split(/\r?\n/)[0] || '').toLowerCase();
  return head.includes('group') && head.includes('market') && head.includes('fx_rate');
}

/** Country fuel tab CSV (excludes overview registry mistaken for a market sheet). */
export function isMarketFuelSheetCsv(text) {
  if (!isUsableSheetCsv(text)) return false;
  return !isRegistryMarketCsv(text);
}

/** `Costa Rica` → `costa_rica`, `Hong Kong` → `hong_kong`. */
export function underscoreSheetTabName(tab) {
  return String(tab || '')
    .trim()
    .toLowerCase()
    .replace(/-/g, '_')
    .replace(/\s+/g, '_');
}

/**
 * Tab names to try in order when fetching gviz (legacy config name first).
 * @param {string} tab
 * @returns {string[]}
 */
export function sheetTabFetchCandidates(tab) {
  const primary = String(tab || '').trim();
  const slug = underscoreSheetTabName(primary);
  const legacyKey = primary.toLowerCase();
  const legacyTab = LEGACY_DISPLAY_TAB[legacyKey];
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

/** Overview `market` slug when the tab name is not `slug` with underscores only. */
const OVERVIEW_SLUG_TAB = {
  hongkong: 'hong_kong',
};

/** Legacy `SHEETS` display names → workbook tab when underscore slug does not match. */
const LEGACY_DISPLAY_TAB = {
  "côte d'ivoire": 'ivory_coast',
  'democratic republic of the congo': 'drc',
  'republic of the congo': 'republic_of_congo',
};

/**
 * Preferred workbook tab for a new overview `market` slug (underscore form).
 * @param {string} marketSlug
 */
export function sheetTabFromOverviewMarket(marketSlug) {
  const s = String(marketSlug || '').trim().toLowerCase();
  if (!s || s === 'malaysia') return null;
  if (OVERVIEW_SLUG_TAB[s]) return OVERVIEW_SLUG_TAB[s];
  return underscoreSheetTabName(s);
}
