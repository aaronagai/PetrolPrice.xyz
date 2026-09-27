/**
 * Jet fuel: the column mapping, the builder, the page and the benchmark card.
 *
 *   node scripts/jetfuel.test.mjs
 */
import assert from 'node:assert/strict';

import {
  JETFUEL_KV_KEY,
  JETFUEL_SHEET_ID,
  fetchJetFuelBundlePayload,
  jetfuelBundleReadable,
  mapJetFuelCsv,
} from '../api/_lib/jetfuel-sheet.js';
import { isElectricityMarketCsv, parseElectricityMarketCsv } from '../api/_lib/electricity-sheet.js';
import { buildJetFuelMarkets, plausiblePerLitre } from './lib/jetfuel-data.mjs';
import { monthlyFromDaily, parseFredCsv, renderBenchmarkCard } from './lib/jetfuel-chart.mjs';
import { renderIndex, UTILITIES } from './lib/ev-page.mjs';
import { buildSurcharges, renderSurchargeSection } from './lib/jetfuel-surcharges.mjs';
import { isAirlinesRegistryCsv, isSurchargeCsv, parseAirlinesRegistry } from '../api/_lib/jetfuel-sheet.js';

/* ---------- the sheet's own column names map onto the class shape ---------- */
{
  const GVIZ = '"date","provider","domestic","international","basis","url","verified"\n' +
    '"2026-09-01","Delhi (IndianOil)","121.28","-","per litre","https://iocl.com/","2026-09-23"';
  assert.equal(isElectricityMarketCsv(GVIZ), false, 'unmapped, the electricity reader does not know it');
  const mapped = mapJetFuelCsv(GVIZ);
  assert.equal(mapped.split('\n')[0], '"date","provider","household","business","basis","url","verified"');
  assert.equal(mapped.split('\n')[1], GVIZ.split('\n')[1], 'only the header line changes');
  assert.equal(isElectricityMarketCsv(mapped), true);
  assert.equal(parseElectricityMarketCsv(mapped)[0].rates.household, 121.28);
  assert.equal(mapJetFuelCsv(mapped), mapped, 'mapping is idempotent (KV and the snapshot are already mapped)');
  assert.equal(mapJetFuelCsv('date,provider,domestic\r\n2026-01-01,X,1'), 'date,provider,household\r\n2026-01-01,X,1', 'bare CRLF CSV');
  assert.equal(
    mapJetFuelCsv('date,provider,domestic,basis\n2026-01-01,X,1,domestic flights only'),
    'date,provider,household,basis\n2026-01-01,X,1,domestic flights only',
    'a data cell that says "domestic" is left alone',
  );
}

/* ---------- plausibility is a units check ---------- */
{
  assert.equal(plausiblePerLitre(1.24, 1), true, 'Gulf Coast spot');
  assert.equal(plausiblePerLitre(121.28, 0.0105), true, 'Delhi in rupees');
  assert.equal(plausiblePerLitre(121280, 0.0105), false, 'the same price per kilolitre is a units mistake');
  assert.equal(plausiblePerLitre(4.7, 1), false, 'so is the Gulf Coast per gallon');
  assert.equal(plausiblePerLitre(197, 1), false, 'and per barrel');
  assert.equal(plausiblePerLitre(0, 1), false, 'nobody gives jet fuel away');
}

/* ---------- the builder ---------- */
const BUNDLE = {
  fetchedAt: '2026-09-23T10:00:00.000Z',
  source: 'test',
  sheets: {
    Overview:
      'group,market,currency,fx_rate,live,notes\n' +
      'north america,usa,USD,1,Yes,\n' +
      'south asia,india,INR,0.0105,Yes,\n' +
      'africa,zambia,ZMW,0.0507,No,no data yet\n' +
      'sea,indonesia,IDR,0.0000561,Yes,\n',
    usa: mapJetFuelCsv(
      'date,provider,domestic,international,basis,url,verified\n' +
        '2026-08-17,US Gulf Coast spot,1.0334,-,spot,https://fred.stlouisfed.org/series/DJFUELUSGULF,\n' +
        '2026-09-15,US Gulf Coast spot,1.2429,-,spot,https://fred.stlouisfed.org/series/DJFUELUSGULF,2026-09-23\n',
    ),
    india: mapJetFuelCsv(
      'date,provider,domestic,international,basis,url,verified\n' +
        '2026-09-01,Delhi (IndianOil),121.28,-,per litre,https://iocl.com/,2026-09-23\n',
    ),
    /* Typed per kilolitre: refused, never ranked. */
    indonesia: mapJetFuelCsv(
      'date,provider,domestic,international,basis,url,verified\n' +
        '2026-09-01,Soekarno-Hatta,22471000,-,typed per kL by mistake,,2026-09-23\n',
    ),
  },
};
const CATALOG = [
  { iso2: 'US', name: 'United States', slug: 'united-states', currency: 'USD', fx: null },
  { iso2: 'IN', name: 'India', slug: 'india', currency: 'INR', fx: null },
  { iso2: 'ID', name: 'Indonesia', slug: 'indonesia', currency: 'IDR', fx: null },
  { iso2: 'ZM', name: 'Zambia', slug: 'zambia', currency: 'ZMW', fx: null },
];
{
  assert.equal(jetfuelBundleReadable(BUNDLE), true);
  const { markets, warnings, skipped } = buildJetFuelMarkets(BUNDLE, { catalog: CATALOG });
  assert.deepEqual(markets.map((m) => m.iso2), ['IN', 'US'], 'live markets with a believable price, A–Z');
  const us = markets.find((m) => m.iso2 === 'US');
  assert.equal(us.homeRates[0].amount, 1.2429, 'the newest row is the price');
  assert.equal(us.homeRates[0].period, '2026-09-15');
  assert.equal(us.series[0].points.length, 2, 'history comes with it');
  assert.ok(skipped.some((s) => s.market === 'indonesia' && s.reason === 'implausible price'));
  assert.ok(warnings.some((w) => /indonesia/.test(w) && /units/.test(w)));
  assert.ok(!markets.some((m) => m.key === 'zambia'), 'live is opt-in');
}

/* ---------- the page: litres, relabelled classes, the units hook ---------- */
{
  const { markets } = buildJetFuelMarkets(BUNDLE, { catalog: CATALOG });
  const html = renderIndex(markets, {
    utility: UTILITIES.jetfuel,
    today: '2026-09-23',
    usdRates: { USD: 1, INR: 0.0105 },
    introHtml: '<section id="intro-probe"></section>',
  });
  assert.match(html, /<title>Jet fuel prices by country/);
  assert.match(html, /<link rel="canonical" href="https:\/\/app\.petrolprice\.xyz\/jet-fuel" \/>/);
  assert.match(html, /<span class="ev-unit">\/L<\/span>/, 'the price column is per litre, and Settings can relabel it');
  assert.doesNotMatch(html, />\/m³</);
  assert.match(html, /United States · Domestic/, 'classes read as flights, not households');
  assert.doesNotMatch(html, /· Household/);
  assert.match(html, /class="ppx-freshness ev-native-gal"[^>]*data-local="1.2429"/, 'the US keeps its per-gallon quote as a subline');
  assert.equal((html.match(/ev-native-gal"/g) || []).length, 1, 'and only the US');
  assert.match(html, /localStorage\.getItem\('ppx:unit'\)/, 'the page reads Settings → Units');
  assert.match(html, /var VOLUME = true/);
  assert.match(html, /id="intro-probe"/, 'the benchmark slot renders under the hero');
  assert.match(html, /not all on one basis/, 'the footnote says the figures differ in kind');
  assert.match(html, /data-app-path="\/jet-fuel"/, 'the nav links to itself');

  /* Water and electricity do not gain a units switch. */
  const w = renderIndex([], { utility: UTILITIES.water, today: '2026-09-23' });
  assert.match(w, /var VOLUME = false/);
  assert.match(w, />\/m³</);
}

/* ---------- the benchmark card ---------- */
{
  const jetCsv = 'observation_date,DJFUELUSGULF\n' +
    Array.from({ length: 30 }, (_, i) => {
      const m = String((i % 12) + 1).padStart(2, '0');
      const y = 2024 + Math.floor(i / 12);
      return `${y}-${m}-15,${(2 + i * 0.01).toFixed(3)}`;
    }).join('\n') + '\n2026-06-16,.';
  const brentCsv = 'observation_date,DCOILBRENTEU\n' +
    Array.from({ length: 30 }, (_, i) => {
      const m = String((i % 12) + 1).padStart(2, '0');
      const y = 2024 + Math.floor(i / 12);
      return `${y}-${m}-15,70`;
    }).join('\n');
  const jet = parseFredCsv(jetCsv);
  assert.equal(jet.length, 30, "FRED's '.' gaps are skipped");
  const rows = monthlyFromDaily(jet, parseFredCsv(brentCsv));
  assert.equal(rows.length, 30);
  assert.equal(rows[0].jet, 84, 'USD/gal × 42 = USD/bbl');
  assert.equal(rows[0].brent, 70);
  const card = renderBenchmarkCard(rows, { today: '2026-06-20' });
  assert.match(card, /Jet fuel vs Brent crude/);
  assert.match(card, /Jun 2026 to date/, 'the current month says it is partial');
  assert.match(card, /role="img" aria-label="Line chart/);
  assert.equal(renderBenchmarkCard(rows.slice(0, 5)), '', 'too little history draws nothing');
}

/* ---------- airline fuel surcharges ---------- */
{
  const REG = 'key,airline,origin,currency,live,how,url,notes\n' +
    'kal,Korean Air,South Korea,KRW,Yes,typed,https://example.test/kal,Monthly\n' +
    'cn,All Chinese airlines,China (domestic flights),CNY,Yes,typed,,\n' +
    'off,Retired,Nowhere,USD,No,typed,,\n' +
    'ana_ow,ANA,Any country except Japan,USD,Yes,feed,,\n' +
    'ana_jp,ANA,Japan,JPY,Yes,feed,,\n';
  assert.equal(isAirlinesRegistryCsv(REG), true);
  assert.equal(isSurchargeCsv(REG), false);
  assert.deepEqual(parseAirlinesRegistry(REG).map((a) => a.key), ['kal', 'cn', 'ana_ow', 'ana_jp'], 'live is opt-in');
  const H = 'date,route,amount,currency,reference,url,verified\n';
  const bundle = { sheets: {
    Airlines: REG,
    sc_kal: H +
      '2026-09-01,Korea–US East (longest band),259200,KRW,Level 21,,\n' +
      '2026-10-01,Korea–US East (longest band),362600,KRW,Level 23,,2026-09-23\n' +
      '2026-10-01,Korea–Fukuoka (shortest band),49000,KRW,Level 23,,\n',
    sc_cn: H +
      '2026-01-05,Domestic up to 800 km,10,CNY,,,\n' +
      '2026-08-05,Domestic up to 800 km,40,CNY,,,\n' +
      '2026-07-05,Domestic over 800 km,100,CNY,,,\n' +
      '2026-08-05,Domestic over 800 km,70,CNY,,,\n',
    sc_ana_ow: H + '2026-09-01,Japan-Europe,352,USD,,,\n',
    sc_ana_jp: H + '2026-09-01,Japan-Europe,55000,JPY,,,\n',
  } };
  assert.equal(isSurchargeCsv(bundle.sheets.sc_kal), true);
  const s = buildSurcharges(bundle, { today: '2026-09-23' });
  assert.deepEqual(s.map((x) => x.key), ['cn', 'ana_jp', 'ana_ow', 'kal'], 'by origin, "any country except Japan" beside Japan');
  const kal = s.find((x) => x.key === 'kal');
  const east = kal.routes.find((r) => /East/.test(r.route));
  assert.equal(east.current.amount, 259200, 'in force today is September');
  assert.equal(east.upcoming.amount, 362600, 'October is announced, not current');
  const fuk = kal.routes.find((r) => /Fukuoka/.test(r.route));
  assert.equal(fuk.current, null, 'a route with only an announced amount has no current one');
  assert.equal(fuk.upcoming.amount, 49000);

  const html = renderSurchargeSection(s, { usdRates: { USD: 1, KRW: 0.00072, CNY: 0.14, JPY: 0.0062 }, today: '2026-09-23' });
  assert.match(html, /Airline fuel surcharges/);
  assert.match(html, /data-novol="1" data-local="259200" data-ccy="KRW" data-fx="0.00072"/, 'painted like a price, but never per gallon');
  assert.match(html, /→ <span class="ppx-price-val"[^>]*data-local="362600"/, 'the announced amount rides along');
  assert.match(html, /from 1 Oct 2026/);
  assert.match(html, /▼ 30%/, 'China over 800 km: 100 → 70 a month apart is a real change, down is good news');
  assert.doesNotMatch(html, /▲ 300%/, 'Jan → Aug with the months between missing is not shown as one jump');
  assert.match(html, /Japan–Europe/, 'ANA hyphens typeset as dashes');
  assert.match(html, /Japan–Europe · <span data-i18n="jf.fromPlace">from<\/span> Outside Japan/);
  assert.match(
    html,
    /data-sc-origin="china"[^]*data-sc-origin="japan"[^]*data-sc-origin="outside-japan"[^]*data-sc-origin="south-korea"/,
    "origin tabs keep the schedules' order",
  );
  assert.match(
    html,
    /data-origin="outside-japan">\s*<td class="app-home-td app-home-td--rank">1</,
    'one table, biggest surcharge first (in USD)',
  );
  assert.equal(renderSurchargeSection([]), '', 'no schedules, no section');

  /* The page paints 'novol' amounts without the gallon multiplier. */
  const page = renderIndex([], { utility: UTILITIES.jetfuel, today: '2026-09-23', outroHtml: html });
  assert.match(page, /el\.hasAttribute\('data-novol'\)/);
  assert.match(page, /id="surcharges"/, 'the section renders below the airport table');
}

/* ---------- policy wiring ---------- */
{
  assert.equal(JETFUEL_KV_KEY, 'jetfuel:all');
  assert.match(JETFUEL_SHEET_ID, /^[A-Za-z0-9_-]{30,}$/);
  assert.equal(typeof fetchJetFuelBundlePayload, 'function');
}

console.log('jetfuel: all checks passed');
