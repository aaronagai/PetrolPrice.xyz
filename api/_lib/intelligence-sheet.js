/**
 * The intelligence workbook — the fourth utility, after fuel, electricity and water.
 *
 * Same model as the other three: the Google Sheet is the record. What a
 * "market" is here is a PROVIDER (anthropic, openai, google…), one tab each,
 * and the rows inside a tab are priced per MODEL the way an electricity tab's
 * rows are priced per utility. A `Models` tab is the registry — which models
 * we track, under which provider, at which grade (entry / regular / advanced:
 * the vendor's own tier ladder, mapped, never benchmarked), read off which
 * feed id. The pipeline that writes it all is
 * `~/Library/Application Support/PetrolPrice/intelligence/` (daily launchd).
 *
 *   Overview:   group | market | currency | fx_rate | live | notes | name
 *   Models:     provider | model_id | model | grade | feed_id | source | status | reasoning | notes
 *   <provider>: date | model_id | input | output | blended | cache_read | context | verified
 *
 * Values are USD PER MILLION TOKENS, list price, no caching, no batch; `blended`
 * is 3 input : 1 output, the locked headline basket. Rows are change points,
 * oldest → latest: what a million tokens cost on a date is the row in force.
 *
 * The Overview shares the electricity registry's shape exactly, so its parser
 * and tab list are reused; the data tabs have their own header and get their
 * own predicates. Everything else — fetch fan-out, quality gate, merge with
 * last-known-good, KV envelope — is the generic machinery the other bundles use.
 */

import { splitCSVLine } from './csv-line.js';
import { bundleSheetQuality, isTabPopulated, isUsableSheetCsv } from './bundle-quality.js';
import { fetchSheetTabs, fetchText, gvizUrl, sheetFetchInit } from './bundle-fetch.js';
import {
  ELECTRICITY_OVERVIEW_TAB,
  electricityMarketTabs,
  isElectricityOverviewCsv,
  parseElectricityOverview,
} from './electricity-sheet.js';

/** Workbook id; the same value lives in the pipeline's `intelligence-config.json`. */
export const INTELLIGENCE_SHEET_ID = '1S8U5qH4-mw4rgQ1O6cUP15v_hckdeXcUjfT_NYHQlto';

/** KV keys. `:last` is the last-known-good that outlives the fresh key's TTL. */
export const INTELLIGENCE_KV_KEY = 'ai:all';
export const INTELLIGENCE_KV_LAST_KEY = 'ai:all:last';

export const INTELLIGENCE_OVERVIEW_TAB = ELECTRICITY_OVERVIEW_TAB;
export const INTELLIGENCE_MODELS_TAB = 'Models';

/** Locked basket — see scripts/lib/ai-prices.mjs; a change here versions the whole series. */
export const BASKET = Object.freeze({ input: 3, output: 1 });

function headerOf(text) {
  if (!isUsableSheetCsv(text)) return null;
  return (String(text).trim().split(/\r?\n/)[0] || '').toLowerCase();
}

export const isIntelligenceOverviewCsv = isElectricityOverviewCsv;

/** The registry of tracked models. */
export function isIntelligenceModelsCsv(text) {
  const head = headerOf(text);
  if (!head) return false;
  return head.includes('model_id') && head.includes('feed_id') && head.includes('grade');
}

/** A provider tab: dated rows priced per model. */
export function isIntelligencePriceCsv(text) {
  const head = headerOf(text);
  if (!head) return false;
  if (isIntelligenceOverviewCsv(text) || isIntelligenceModelsCsv(text)) return false;
  return head.includes('date') && head.includes('model_id') && head.includes('blended');
}

/** Either kind of data tab counts as populated for the quality gate. */
function isIntelligenceDataCsv(text) {
  return isIntelligencePriceCsv(text) || isIntelligenceModelsCsv(text);
}

const isRegistryTab = (tab) => String(tab || '').trim().toLowerCase() === 'overview';

export const INTELLIGENCE_FETCH_POLICY = {
  isDataCsv: isIntelligenceDataCsv,
  isRegistryCsv: isIntelligenceOverviewCsv,
  isRegistryTab,
  candidatesFor: (tab) => [String(tab || '').trim()],
};

export const INTELLIGENCE_QUALITY_POLICY = {
  isDataCsv: isIntelligenceDataCsv,
  isRegistryCsv: isIntelligenceOverviewCsv,
  isRegistryTab,
  registryKeys: [INTELLIGENCE_OVERVIEW_TAB, 'overview'],
  requireMy: false,
  lenientRegistry: false,
};

/** A dozen tabs, not 138: one dropped provider is a real loss, so the gate is high. */
export const INTELLIGENCE_MIN_RATIO = 0.9;

/* --------------------------------------------------------------------------
   Parsing
-------------------------------------------------------------------------- */

function parseCsvRows(text) {
  const lines = String(text || '')
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (lines.length < 2) return [];
  const header = splitCSVLine(lines[0]).map((h) => h.trim().toLowerCase());
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCSVLine(lines[i]);
    if (!cells.some((c) => String(c).trim())) continue;
    const row = {};
    header.forEach((h, j) => {
      if (h) row[h] = (cells[j] ?? '').trim();
    });
    out.push(row);
  }
  return out;
}

const num = (s) => {
  if (s == null) return null;
  const t = String(s).trim();
  if (!t || t === '-') return null;
  const n = Number(t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** provider slug → { name, group, live, note } from the Overview. */
export function parseIntelligenceOverview(csv) {
  const base = parseElectricityOverview(csv);
  const names = {};
  for (const r of parseCsvRows(csv)) {
    if (r.market) names[r.market] = r.name || '';
  }
  const out = {};
  for (const [key, m] of Object.entries(base)) {
    out[key] = { ...m, name: names[key] || key };
  }
  return out;
}

/** The registry: one entry per tracked model, `live` unless status says otherwise. */
export function parseIntelligenceModels(csv) {
  return parseCsvRows(csv)
    .filter((r) => r.model_id && r.provider)
    .map((r) => ({
      id: r.model_id,
      provider: r.provider,
      model: r.model || r.model_id,
      grade: (r.grade || '').toLowerCase(),
      feed_id: r.feed_id || '',
      source: r.source || '',
      status: (r.status || 'live').toLowerCase(),
      reasoning: /^(yes|true|1)$/i.test(r.reasoning || ''),
      note: r.notes || '',
    }));
}

/**
 * A provider tab → dated change points per model, oldest → latest. A row
 * dated after `today` is an announced price and is not in force yet.
 */
export function parseIntelligencePriceCsv(csv, { today } = {}) {
  const cap = today || new Date().toISOString().slice(0, 10);
  const rows = [];
  for (const r of parseCsvRows(csv)) {
    const date = (r.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > cap || !r.model_id) continue;
    const input = num(r.input);
    const output = num(r.output);
    let blended = num(r.blended);
    if (blended == null && input != null && output != null) {
      blended = (input * BASKET.input + output * BASKET.output) / (BASKET.input + BASKET.output);
    }
    if (blended == null) continue;
    rows.push({
      date,
      model_id: r.model_id,
      input,
      output,
      blended,
      cache_read: num(r.cache_read),
      context: num(r.context),
      verified: (r.verified || '').slice(0, 10) || null,
    });
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return rows;
}

/* --------------------------------------------------------------------------
   Bundle envelope, quality, merge
-------------------------------------------------------------------------- */

export function intelligenceBundle(sheets, source) {
  return { sheets, fetchedAt: new Date().toISOString(), source: source || 'sheets' };
}

export function looksLikeIntelligenceBundle(bundle) {
  return Boolean(bundle && typeof bundle === 'object' && bundle.sheets && typeof bundle.sheets === 'object');
}

/** Overview, Models, then every live provider the Overview declares. */
export function intelligenceBundleTabs(bundle) {
  if (!looksLikeIntelligenceBundle(bundle)) return [];
  const overview = bundle.sheets[INTELLIGENCE_OVERVIEW_TAB] || bundle.sheets.overview || '';
  const declared = isIntelligenceOverviewCsv(overview) ? electricityMarketTabs(overview) : [];
  const tabs = declared.length
    ? declared
    : Object.keys(bundle.sheets).filter((k) => !/^(overview|models)$/i.test(k));
  return [INTELLIGENCE_OVERVIEW_TAB, INTELLIGENCE_MODELS_TAB, ...tabs];
}

export function mergeIntelligenceBundles(incoming, previous) {
  if (!looksLikeIntelligenceBundle(incoming)) return previous || incoming;
  if (!looksLikeIntelligenceBundle(previous)) return incoming;
  const sheets = { ...(previous.sheets || {}) };
  for (const [tab, csv] of Object.entries(incoming.sheets || {})) {
    if (
      isTabPopulated(tab, csv, INTELLIGENCE_QUALITY_POLICY) ||
      !isTabPopulated(tab, sheets[tab], INTELLIGENCE_QUALITY_POLICY)
    ) {
      sheets[tab] = csv;
    }
  }
  const incomingOverview = incoming.sheets[INTELLIGENCE_OVERVIEW_TAB] || incoming.sheets.overview || '';
  if (isIntelligenceOverviewCsv(incomingOverview)) sheets[INTELLIGENCE_OVERVIEW_TAB] = incomingOverview;
  return {
    ...intelligenceBundle(sheets, incoming.source || previous.source || 'sheets'),
    fetchedAt: incoming.fetchedAt || previous.fetchedAt || new Date().toISOString(),
  };
}

function intelligenceQuality(bundle) {
  return bundleSheetQuality(bundle, intelligenceBundleTabs(bundle), INTELLIGENCE_QUALITY_POLICY);
}

/** Safe to *serve*: an Overview, a Models registry, and at least one priced provider. */
export function intelligenceBundleReadable(bundle) {
  if (!looksLikeIntelligenceBundle(bundle)) return false;
  const overview = bundle.sheets[INTELLIGENCE_OVERVIEW_TAB] || bundle.sheets.overview || '';
  if (!isIntelligenceOverviewCsv(overview)) return false;
  if (!isIntelligenceModelsCsv(bundle.sheets[INTELLIGENCE_MODELS_TAB] || '')) return false;
  const q = intelligenceQuality(bundle);
  // Overview and Models both count as filled; one priced provider on top.
  return q.filled >= 3;
}

/** Safe to *overwrite KV*: never a thinner book over a fuller one. */
export function intelligenceBundleMayReplace(incoming, previous) {
  if (!intelligenceBundleReadable(incoming)) return false;
  const q = intelligenceQuality(incoming);
  if (q.ratio >= INTELLIGENCE_MIN_RATIO) return true;
  if (!previous || !intelligenceBundleReadable(previous)) return true;
  return q.filled > intelligenceQuality(previous).filled;
}

/* --------------------------------------------------------------------------
   Fetch
-------------------------------------------------------------------------- */

/** Read the whole workbook: Overview first, then Models and every provider it declares. */
export async function fetchIntelligenceBundlePayload(opts = {}) {
  const sheetId = opts.sheetId || INTELLIGENCE_SHEET_ID;
  const fetchInit = sheetFetchInit();

  const overview = await fetchText(gvizUrl(INTELLIGENCE_OVERVIEW_TAB, sheetId), fetchInit);
  const overviewOk = isIntelligenceOverviewCsv(overview);
  if (!overviewOk && !opts.tabs) {
    return intelligenceBundle({ [INTELLIGENCE_OVERVIEW_TAB]: '' }, opts.source || 'sheets');
  }

  const tabs = opts.tabs || [INTELLIGENCE_MODELS_TAB, ...electricityMarketTabs(overview)];
  const sheets = await fetchSheetTabs(tabs, {
    sheetId,
    fetchInit,
    policy: INTELLIGENCE_FETCH_POLICY,
  });
  sheets[INTELLIGENCE_OVERVIEW_TAB] = overviewOk ? overview : '';
  return intelligenceBundle(sheets, opts.source || 'sheets');
}
