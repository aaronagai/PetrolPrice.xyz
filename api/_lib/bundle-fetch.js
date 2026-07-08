/**
 * Fan-out fetch for home bundle (Sheets + Malaysia API).
 * Batched requests + retry reduce Google gviz rate-limit empty responses.
 */

import {
  isMarketFuelSheetCsv,
  isRegistryMarketCsv,
  sheetTabFetchCandidates,
} from './sheet-tab-resolve.js';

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

async function fetchSheetTabWithFallback(tab, sheetId, fetchInit) {
  if (isOverviewRegistryTab(tab)) {
    const text = await fetchText(gvizUrl(tab, sheetId), fetchInit);
    return isRegistryMarketCsv(text) ? text : '';
  }
  const candidates = sheetTabFetchCandidates(tab);
  for (const name of candidates) {
    const text = await fetchText(gvizUrl(name, sheetId), fetchInit);
    if (isMarketFuelSheetCsv(text)) return text;
  }
  return '';
}

async function fetchSheetTabsBatched(sheetTabs, sheetId, fetchInit) {
  const sheets = {};
  for (let i = 0; i < sheetTabs.length; i += SHEET_FETCH_CONCURRENCY) {
    const chunk = sheetTabs.slice(i, i + SHEET_FETCH_CONCURRENCY);
    const texts = await Promise.all(
      chunk.map((tab) => fetchSheetTabWithFallback(tab, sheetId, fetchInit)),
    );
    for (let j = 0; j < chunk.length; j++) {
      sheets[chunk[j]] = texts[j] || '';
    }
  }

  const emptyTabs = sheetTabs.filter((tab) => !isMarketFuelSheetCsv(sheets[tab]));
  if (emptyTabs.length) {
    await new Promise((r) => setTimeout(r, SHEET_RETRY_DELAY_MS));
    const retried = await Promise.all(
      emptyTabs.map((tab) => fetchSheetTabWithFallback(tab, sheetId, fetchInit)),
    );
    for (let i = 0; i < emptyTabs.length; i++) {
      const text = retried[i] || '';
      if (isMarketFuelSheetCsv(text)) sheets[emptyTabs[i]] = text;
    }
  }

  return sheets;
}

/**
 * @param {string[]} sheetTabs
 * @param {{ sheetId?: string, myApiUrl?: string }} [opts]
 */
export async function fetchDashboardBundlePayload(sheetTabs, opts = {}) {
  const sheetId = opts.sheetId || DEFAULT_SHEET_ID;
  const myApiUrl = opts.myApiUrl || DEFAULT_MY_API_URL;
  const fetchInit = {
    headers: {
      accept: 'text/csv, text/plain, application/json, */*;q=0.8',
      'user-agent': 'petrolprice.xyz/1.0 (+https://petrolprice.xyz)',
    },
  };

  const [myText, sheets] = await Promise.all([
    fetchText(myApiUrl, fetchInit),
    fetchSheetTabsBatched(sheetTabs, sheetId, fetchInit),
  ]);

  return {
    v: 1,
    t: Date.now(),
    my: myText || '',
    sheets,
  };
}
