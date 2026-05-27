/**
 * Fan-out fetch for dashboard bundle (Sheets + Malaysia API).
 */

const DEFAULT_SHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';
const DEFAULT_MY_API_URL =
  'https://api.data.gov.my/data-catalogue/?id=fuelprice&sort=-date&limit=120';

export function gvizUrl(sheet, sheetId = DEFAULT_SHEET_ID) {
  return (
    `https://docs.google.com/spreadsheets/d/${sheetId}` +
    `/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheet)}`
  );
}

export async function fetchText(url, init) {
  try {
    const res = await fetch(url, Object.assign({ cache: 'no-store' }, init || {}));
    if (!res.ok) return '';
    return await res.text();
  } catch (_) {
    return '';
  }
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

  const myPromise = fetchText(myApiUrl, fetchInit);
  const sheetPromises = sheetTabs.map((tab) => fetchText(gvizUrl(tab, sheetId), fetchInit));
  const [myText, ...csvTexts] = await Promise.all([myPromise, ...sheetPromises]);

  const sheets = {};
  for (let i = 0; i < sheetTabs.length; i++) {
    sheets[sheetTabs[i]] = csvTexts[i] || '';
  }

  return {
    v: 1,
    t: Date.now(),
    my: myText || '',
    sheets,
  };
}
