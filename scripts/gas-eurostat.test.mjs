/**
 * Unit checks for the Eurostat gas reader.
 * Run: node scripts/gas-eurostat.test.mjs
 *
 * The band and the row-major key are the two things that fail quietly here. A
 * wrong band shifts every market by one consumption class and still looks
 * plausible; a multi-period response mis-keys every value and also still looks
 * plausible. Both are asserted rather than trusted.
 */
import assert from 'node:assert/strict';

import {
  EUROSTAT_GAS,
  gasPriceUrl,
  parseEurostatGas,
  periodToDate,
} from './lib/gas-eurostat.mjs';

/* ---------- the band is the whole ballgame ---------- */

assert.equal(EUROSTAT_GAS.band, 'GJ20-199', 'band D2 — the household-with-gas-heating band');
assert.equal(EUROSTAT_GAS.tax, 'I_TAX', 'all taxes in, as electricity and water are');
assert.equal(EUROSTAT_GAS.unit, 'KWH', 'Eurostat serves kWh; never hand-convert from GJ');

const url = gasPriceUrl({ currency: 'EUR' });
assert.match(url, /nrg_pc_202/);
assert.match(url, /nrg_cons=GJ20-199/);
assert.match(url, /unit=KWH/);
assert.match(url, /tax=I_TAX/);
assert.match(url, /currency=EUR/);
assert.match(url, /lastTimePeriod=1/, 'one period, or the value keys stop meaning geo');
assert.match(gasPriceUrl().toString(), /currency=NAC/, 'national currency by default');

/* ---------- parsing ---------- */

const fixture = {
  dimension: {
    time: { category: { index: { '2025-S2': 0 } } },
    geo: {
      category: {
        index: { EU27_2020: 0, DE: 1, EL: 2, UK: 3, PL: 4, SE: 5 },
        label: {
          EU27_2020: 'European Union',
          DE: 'Germany',
          EL: 'Greece',
          UK: 'United Kingdom',
          PL: 'Poland',
          SE: 'Sweden',
        },
      },
    },
  },
  // Index 4 (Poland) absent entirely: Eurostat omits a market it has no price for.
  value: { 0: 0.11, 1: 0.1223, 2: 0.0918, 3: 0.1, 5: 0.2092 },
};

const { period, markets } = parseEurostatGas(fixture);
assert.equal(period, '2025-S2');
assert.equal(markets.DE, 0.1223);
assert.equal(markets.GR, 0.0918, 'Eurostat says EL, the rest of the world says GR');
assert.equal(markets.GB, 0.1, 'Eurostat says UK, ISO says GB');
assert.equal(markets.EU27_2020, undefined, 'aggregates are not markets');
assert.equal(markets.EL, undefined, 'the source code never survives the mapping');
assert.equal(markets.PL, undefined, 'a missing market is missing, not zero');
assert.equal(Object.keys(markets).length, 4);

/* A zero or negative price is a data error, not a free utility. */
{
  const { markets: m } = parseEurostatGas({
    dimension: { time: { category: { index: { '2025-S2': 0 } } },
      geo: { category: { index: { DE: 0, FR: 1 }, label: {} } } },
    value: { 0: 0, 1: -0.2 },
  });
  assert.deepEqual(m, {});
}

/* Several periods in one response would silently mis-key every value, because
   time varies fastest in JSON-stat. Refuse loudly instead. */
assert.throws(
  () =>
    parseEurostatGas({
      dimension: { time: { category: { index: { '2025-S1': 0, '2025-S2': 1 } } },
        geo: { category: { index: { DE: 0 }, label: {} } } },
      value: { 0: 0.12, 1: 0.13 },
    }),
  /pin lastTimePeriod=1/,
);

/* Degenerate input returns empty rather than throwing: a fetch that came back
   as an error page should leave the build to its snapshot, not crash it. */
assert.deepEqual(parseEurostatGas({}), { period: null, markets: {} });
assert.deepEqual(parseEurostatGas(null), { period: null, markets: {} });

/* ---------- period → date ---------- */

assert.equal(periodToDate('2025-S2'), '2025-07-01', 'S2 starts in July');
assert.equal(periodToDate('2025-S1'), '2025-01-01', 'S1 starts in January');
assert.equal(periodToDate('2025-Q1'), null);
assert.equal(periodToDate(''), null);
assert.equal(periodToDate(null), null);

console.log('gas-eurostat: all checks passed');
