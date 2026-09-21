/**
 * Water: the parser's one exception, the builder, and the page.
 *
 *   node scripts/water.test.mjs
 */
import assert from 'node:assert/strict';

import { parseElectricityMarketCsv } from '../api/_lib/electricity-sheet.js';
import { fetchWaterBundlePayload, WATER_KV_KEY, WATER_SHEET_ID, waterBundleReadable } from '../api/_lib/water-sheet.js';
import { buildWaterMarkets, plausiblePerM3 } from './lib/water-data.mjs';
import { renderIndex, UTILITIES } from './lib/ev-page.mjs';

/* ---------- a zero is a price here, and only here ---------- */
{
  const CSV =
    'date,provider,household,business,industrial,basis,url,verified\n' +
    '2017-11-17,Uisce Éireann,0,-,-,No domestic charge since the Water Services Act 2017,https://www.water.ie/,2026-09-16\n';
  assert.equal(parseElectricityMarketCsv(CSV).length, 0, 'electricity still refuses a bare zero');
  const rows = parseElectricityMarketCsv(CSV, { allowZero: true });
  assert.equal(rows.length, 1, 'water reads it');
  assert.equal(rows[0].rates.household, 0);
  assert.equal(rows[0].basis, 'No domestic charge since the Water Services Act 2017');
  assert.equal(rows[0].verified, '2026-09-16');
}

/* ---------- plausibility is a units check, not a taste ---------- */
{
  assert.equal(plausiblePerM3(0, 1.15), true, 'zero is allowed');
  assert.equal(plausiblePerM3(4.23, 1.15), true, 'Paris');
  assert.equal(plausiblePerM3(1302, 0.000735), true, 'Seoul in won');
  assert.equal(plausiblePerM3(1302, 1), false, '1,302 dollars a cubic metre is a units mistake');
  assert.equal(plausiblePerM3(0.005, 1), false, 'half a cent is too');
  assert.equal(plausiblePerM3(0.97, 0.0207), true, 'Egypt is cheap, not wrong');
}

/* ---------- the builder ---------- */
const BUNDLE = {
  fetchedAt: '2026-09-16T10:00:00.000Z',
  source: 'test',
  sheets: {
    Overview:
      'group,market,currency,fx_rate,live,notes\n' +
      'sea,singapore,SGD,0.7857,Yes,\n' +
      'europe,ireland,EUR,1.1538,Yes,\n' +
      'europe,ruritania,RUR,,No,\n' +
      'europe,germany,EUR,1.1538,Yes,\n',
    singapore:
      'date,provider,household,business,industrial,basis,url,verified\n' +
      '2024-04-01,PUB,3.20,3.20,3.20,15 m3 first block + GST,https://pub.gov.sg,2026-09-16\n' +
      '2025-04-01,PUB,3.53,3.53,3.53,15 m3 first block + GST,https://pub.gov.sg,2026-09-16\n',
    ireland:
      'date,provider,household,business,industrial,basis,url,verified\n' +
      '2017-11-17,Uisce Éireann,0,-,-,No domestic charge,https://www.water.ie/,2026-09-16\n',
    /* An inverted fx_rate or a per-litre figure: refused, never ranked. */
    germany:
      'date,provider,household,business,industrial,basis,url,verified\n' +
      '2024-01-01,Berliner Wasserbetriebe,4220,-,-,typed in tenths of a cent by mistake,,2026-09-16\n',
  },
};
const CATALOG = [
  { iso2: 'SG', name: 'Singapore', slug: 'singapore', currency: 'SGD', fx: null },
  { iso2: 'IE', name: 'Ireland', slug: 'ireland', currency: 'EUR', fx: null },
  { iso2: 'DE', name: 'Germany', slug: 'germany', currency: 'EUR', fx: null },
];
{
  assert.equal(waterBundleReadable(BUNDLE), true);
  const { markets, warnings, skipped } = buildWaterMarkets(BUNDLE, { catalog: CATALOG });
  assert.deepEqual(markets.map((m) => m.iso2), ['IE', 'SG'], 'live markets with a believable household row, A–Z');
  const sg = markets.find((m) => m.iso2 === 'SG');
  assert.equal(sg.homeRates[0].amount, 3.53, 'the newest row is the price');
  assert.equal(sg.homeRates[0].period, '2025-04-01');
  assert.deepEqual(sg.homeRates[0].classes, { household: 3.53, business: 3.53, industrial: 3.53 });
  assert.equal(sg.homeRates[0].basis, '15 m³ first block + GST', 'the basis rides along for the detail sheet, typeset');
  assert.equal(sg.fx, 0.7857, 'USD per SGD, from the Overview');
  assert.equal(sg.series[0].points.length, 2, 'history comes with it');
  const ie = markets.find((m) => m.iso2 === 'IE');
  assert.equal(ie.homeRates[0].amount, 0, 'Ireland is a real zero');
  assert.ok(skipped.some((s) => s.market === 'germany' && s.reason === 'implausible price'));
  assert.ok(warnings.some((w) => /germany/.test(w) && /units/.test(w)));
  assert.ok(!markets.some((m) => m.key === 'ruritania'), 'live is opt-in');
}

/* ---------- the page is the electricity page in cubic metres ---------- */
{
  const { markets } = buildWaterMarkets(BUNDLE, { catalog: CATALOG });
  const html = renderIndex(markets, { utility: UTILITIES.water, today: '2026-09-16', usdRates: { USD: 1, SGD: 0.7857, EUR: 1.1538 } });
  assert.match(html, /<title>Water prices by country/);
  assert.match(html, /<link rel="canonical" href="https:\/\/app\.petrolprice\.xyz\/water" \/>/);
  assert.match(html, /aria-label="Water prices by market"/);
  assert.match(html, />\/m³</, 'the price column is per cubic metre');
  assert.doesNotMatch(html, />\/kWh</, 'and never per kilowatt-hour');
  assert.match(html, /data-country="Ireland"[^>]*data-local="0"/, 'the zero row renders');
  assert.match(html, /15 m³/, 'the footnote states the basis');
  assert.match(html, /data-app-path="\/water"/, 'the nav links to itself, on the app host');
  assert.doesNotMatch(html, /\/electricity\/' \+ d\.slug/, 'no links to market pages that do not exist');

  /* Electricity is byte-for-byte what it was: the default utility. */
  const e = renderIndex([], { today: '2026-09-16' });
  assert.match(e, /<title>Electricity prices by country/);
  assert.match(e, />\/kWh</);
}

/* ---------- policy wiring ---------- */
{
  assert.equal(WATER_KV_KEY, 'water:all');
  assert.match(WATER_SHEET_ID, /^[A-Za-z0-9_-]{30,}$/);
  assert.equal(typeof fetchWaterBundlePayload, 'function');
}

console.log('water: all checks passed');
