/**
 * Natural gas: the builder's bounds, and the page.
 *
 *   node scripts/gas.test.mjs
 */
import assert from 'node:assert/strict';

import { fetchGasBundlePayload, GAS_KV_KEY, GAS_SHEET_ID, gasBundleReadable } from '../api/_lib/gas-sheet.js';
import { buildGasMarkets } from './lib/gas-data.mjs';
import { renderIndex, UTILITIES } from './lib/ev-page.mjs';

const HEAD = 'date,provider,household,business,industrial,basis,url,verified\n';
const BUNDLE = {
  fetchedAt: '2026-09-24T10:00:00.000Z',
  source: 'test',
  sheets: {
    Overview:
      'group,market,currency,fx_rate,live,notes\n' +
      'europe,germany,EUR,1.1538,Yes,feed: eurostat\n' +
      'europe,hungary,HUF,0.0030,Yes,feed: eurostat\n' +
      'north america,usa,USD,1,Yes,feed: usa\n' +
      'europe,sweden,SEK,0.1050,Yes,feed: eurostat\n' +
      'europe,poland,PLN,0.27,No,no data yet\n',
    germany:
      HEAD +
      '2025-01-01,National average,0.1190,-,-,"Eurostat nrg_pc_202, 2025-S1: band D2",https://ec.europa.eu,\n' +
      '2025-07-01,National average,0.1223,-,-,"Eurostat nrg_pc_202, 2025-S2: band D2",https://ec.europa.eu,2026-09-24\n',
    hungary: HEAD + '2025-07-01,National average,13.0889,-,-,Eurostat D2,https://ec.europa.eu,2026-09-24\n',
    usa: HEAD + '2026-01-01,National average,0.0523,-,-,EIA residential H1,https://www.eia.gov,2026-09-24\n',
    /* Per GJ typed where per kWh belongs: refused, never ranked. */
    sweden: HEAD + '2025-07-01,National average,641.3,-,-,typed per GJ by mistake,,2026-09-24\n',
  },
};
const CATALOG = [
  { iso2: 'DE', name: 'Germany', slug: 'germany', currency: 'EUR', fx: null },
  { iso2: 'HU', name: 'Hungary', slug: 'hungary', currency: 'HUF', fx: null },
  { iso2: 'US', name: 'United States', slug: 'united-states', currency: 'USD', fx: null },
  { iso2: 'SE', name: 'Sweden', slug: 'sweden', currency: 'SEK', fx: null },
  { iso2: 'PL', name: 'Poland', slug: 'poland', currency: 'PLN', fx: null },
];

/* ---------- the builder ---------- */
{
  assert.equal(gasBundleReadable(BUNDLE), true);
  const { markets, warnings, skipped } = buildGasMarkets(BUNDLE, { catalog: CATALOG });
  assert.deepEqual(markets.map((m) => m.iso2), ['DE', 'HU', 'US'], 'live markets with a believable row, A–Z');
  const de = markets.find((m) => m.iso2 === 'DE');
  assert.equal(de.homeRates[0].amount, 0.1223, 'the newest half-year is the price');
  assert.equal(de.homeRates[0].period, '2025-07-01', 'dated to the period it describes');
  assert.equal(de.series[0].points.length, 2, 'history comes with it');
  assert.equal(markets.find((m) => m.iso2 === 'HU').homeRates[0].amount, 13.0889, 'forint per kWh is plausible');
  assert.ok(skipped.some((s) => s.market === 'sweden' && s.reason === 'implausible price'));
  assert.ok(warnings.some((w) => /sweden/.test(w) && /SEK\/kWh/.test(w)));
  assert.ok(!markets.some((m) => m.key === 'poland'), 'live is opt-in');
}

/* ---------- a zero is not a gas price ---------- */
{
  const zero = {
    ...BUNDLE,
    sheets: { ...BUNDLE.sheets, germany: HEAD + '2025-07-01,National average,0,-,-,Eurostat,,\n' },
  };
  const { markets } = buildGasMarkets(zero, { catalog: CATALOG });
  assert.ok(!markets.some((m) => m.iso2 === 'DE'), 'Albania-style zeros in the source never rank as free gas');
}

/* ---------- the page is the utility index in kWh, at /natural-gas ---------- */
{
  const { markets } = buildGasMarkets(BUNDLE, { catalog: CATALOG });
  const html = renderIndex(markets, {
    utility: UTILITIES.gas,
    today: '2026-09-24',
    usdRates: { USD: 1, EUR: 1.1538, HUF: 0.003 },
  });
  assert.match(html, /<title>Natural gas prices by country/);
  assert.match(html, /<link rel="canonical" href="https:\/\/app\.petrolprice\.xyz\/natural-gas" \/>/);
  assert.match(html, /aria-label="Natural gas prices by market"/);
  assert.match(html, />\/kWh</, 'the price column is per kilowatt-hour');
  assert.doesNotMatch(html, />\/m³</);
  assert.match(html, /heats with gas/, 'the footnote states the basis');
  assert.match(html, /data-app-path="\/natural-gas"/, 'the nav links to itself, on the app host');
}

/* ---------- policy wiring ---------- */
{
  assert.equal(GAS_KV_KEY, 'gas:all');
  assert.match(GAS_SHEET_ID, /^[A-Za-z0-9_-]{30,}$/);
  assert.equal(typeof fetchGasBundlePayload, 'function');
}

console.log('gas: all checks passed');
