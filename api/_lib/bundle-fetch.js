/**
 * Fan-out fetch for a Google Sheets workbook (plus, for fuel, the Malaysia API).
 * Batched requests + retry reduce Google gviz rate-limit empty responses.
 *
 * The fan-out itself — batching, timeouts, the one retry pass, the tab-name
 * fallbacks — is workbook-agnostic. What is *not* agnostic is "does this CSV
 * look like real data": a fuel tab and an EV tariff tab have nothing in common
 * but the comma. That judgement is therefore a policy object the caller passes,
 * defaulting to the fuel workbook so every existing call site is unchanged.
 */

import {
  isMarketFuelSheetCsv,
  isRegistryMarketCsv,
  sheetTabFetchCandidates,
} from './sheet-tab-resolve.js';
import { isTabPopulated } from './bundle-quality.js';

const DEFAULT_SHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';
/** 192 tabs ≈ 6 waves @32 vs 8 @24; keeps cold fan-out under typical edge limits. */
const SHEET_FETCH_CONCURRENCY = 32;
const SHEET_FETCH_TIMEOUT_MS = 12_000;
const SHEET_RETRY_DELAY_MS = 200;
const DEFAULT_MY_API_URL =
  'https://api.data.gov.my/data-catalogue/?id=fuelprice&sort=-date&limit=1000';

export function gvizUrl(sheet, sheetId = DEFAULT_SHEET_ID) {
  return (
    `https://docs.google.com/spreadsheets/d/${sheetId}` +
    `/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheet)}`
  );
}

export async function fetchText(url, init) {
  try {
    const merged = Object.assign({ cache: 'no-store' }, init || {});
    if (!merged.signal) {
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        merged.signal = AbortSignal.timeout(SHEET_FETCH_TIMEOUT_MS);
      } else {
        const ac = new AbortController();
        setTimeout(function () {
          ac.abort();
        }, SHEET_FETCH_TIMEOUT_MS);
        merged.signal = ac.signal;
      }
    }
    const res = await fetch(url, merged);
    if (!res.ok) return '';
    return await res.text();
  } catch (_) {
    return '';
  }
}

function isOverviewRegistryTab(tab) {
  const t = String(tab || '').trim().toLowerCase();
  return t === 'overview' || t === 'overviews' || t === 'currency' || t === 'planning';
}

/**
 * What "a real tab" means in the fuel workbook. A second workbook (see
 * `electricity-sheet.js`) supplies its own; nothing else about the fan-out changes.
 *
 * @typedef {{
 *   isDataCsv: (text: string) => boolean,
 *   isRegistryCsv: (text: string) => boolean,
 *   isRegistryTab: (tab: string) => boolean,
 *   candidatesFor: (tab: string) => string[],
 * }} SheetFetchPolicy
 */
export const FUEL_FETCH_POLICY = {
  isDataCsv: isMarketFuelSheetCsv,
  isRegistryCsv: isRegistryMarketCsv,
  isRegistryTab: isOverviewRegistryTab,
  candidatesFor: sheetTabFetchCandidates,
};

async function fetchSheetTabWithFallback(tab, sheetId, fetchInit, policy) {
  if (policy.isRegistryTab(tab)) {
    const text = await fetchText(gvizUrl(tab, sheetId), fetchInit);
    return policy.isRegistryCsv(text) ? text : '';
  }
  const candidates = policy.candidatesFor(tab);
  for (const name of candidates) {
    const text = await fetchText(gvizUrl(name, sheetId), fetchInit);
    if (policy.isDataCsv(text)) return text;
  }
  return '';
}

async function fetchSheetTabsBatched(sheetTabs, sheetId, fetchInit, policy) {
  const sheets = {};
  for (let i = 0; i < sheetTabs.length; i += SHEET_FETCH_CONCURRENCY) {
    const chunk = sheetTabs.slice(i, i + SHEET_FETCH_CONCURRENCY);
    const texts = await Promise.all(
      chunk.map((tab) => fetchSheetTabWithFallback(tab, sheetId, fetchInit, policy)),
    );
    for (let j = 0; j < chunk.length; j++) {
      sheets[chunk[j]] = texts[j] || '';
    }
  }

  /* Retry only what is genuinely missing. `isTabPopulated` is shared with the
     quality gate so the two can never disagree about what "missing" means —
     which they did: the registry tab failed the market predicate by definition
     and was re-fetched on every refresh, for nothing. */
  const emptyTabs = sheetTabs.filter((tab) => !isTabPopulated(tab, sheets[tab], policy));
  if (emptyTabs.length) {
    await new Promise((r) => setTimeout(r, SHEET_RETRY_DELAY_MS));
    const retried = await Promise.all(
      emptyTabs.map((tab) => fetchSheetTabWithFallback(tab, sheetId, fetchInit, policy)),
    );
    for (let i = 0; i < emptyTabs.length; i++) {
      const text = retried[i] || '';
      if (isTabPopulated(emptyTabs[i], text, policy)) sheets[emptyTabs[i]] = text;
    }
  }

  return sheets;
}

/** The headers every gviz fan-out sends, whichever workbook it is reading. */
export function sheetFetchInit() {
  return {
    headers: {
      accept: 'text/csv, text/plain, application/json, */*;q=0.8',
      'user-agent': 'petrolprice.xyz/1.0 (+https://petrolprice.xyz)',
    },
  };
}

/**
 * Tab CSVs for any workbook: `{ [tab]: csv }`, empty string where a tab failed.
 *
 * @param {string[]} sheetTabs
 * @param {{ sheetId?: string, policy?: SheetFetchPolicy, fetchInit?: object }} [opts]
 */
export async function fetchSheetTabs(sheetTabs, opts = {}) {
  return fetchSheetTabsBatched(
    sheetTabs,
    opts.sheetId || DEFAULT_SHEET_ID,
    opts.fetchInit || sheetFetchInit(),
    { ...FUEL_FETCH_POLICY, ...(opts.policy || {}) },
  );
}

/**
 * @param {string[]} sheetTabs
 * @param {{ sheetId?: string, myApiUrl?: string }} [opts]
 */
export async function fetchDashboardBundlePayload(sheetTabs, opts = {}) {
  const sheetId = opts.sheetId || DEFAULT_SHEET_ID;
  const myApiUrl = opts.myApiUrl || DEFAULT_MY_API_URL;
  const fetchInit = sheetFetchInit();

  const [myText, sheets] = await Promise.all([
    fetchText(myApiUrl, fetchInit),
    fetchSheetTabs(sheetTabs, { sheetId, fetchInit }),
  ]);

  return {
    v: 1,
    t: Date.now(),
    my: myText || '',
    sheets,
  };
}
