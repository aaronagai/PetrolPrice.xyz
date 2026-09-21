/**
 * Unit checks for the market data layer.
 * Run: node scripts/market-data.test.mjs
 *
 * FX orientation is the reason this file exists. A wrong answer here is not a
 * visible crash — it is Hungary quietly priced at $785,154 a litre on a live
 * page, which is exactly what shipped before `orientFxRate` existed.
 */
import assert from 'node:assert/strict';

import { orientFxRate, parseCurrencyTab } from './lib/market-data.mjs';

/* ---------- the four rows the Currency tab actually has upside down ---------- */

/* Values as the sheet holds them: units-per-USD where USD-per-unit was meant.
   Each must come back flipped, and land somewhere a currency can plausibly be. */
for (const [currency, sheetRate] of [
  ['HUF', 311.39959169],
  ['CZK', 21.19676961],
  ['SEK', 9.64515476],
  ['DKK', 6.53399179],
]) {
  const got = orientFxRate(sheetRate, currency);
  assert.equal(got.inverted, true, `${currency} should be detected as inverted`);
  assert.equal(got.rate, 1 / sheetRate, `${currency} flips to its own reciprocal, not the ECB figure`);
  assert.ok(got.rate < 1, `${currency} USD-per-unit must be under a dollar`);
}

/* ---------- rows that are already the right way up ---------- */

for (const [currency, sheetRate] of [
  ['MYR', 0.2458453],
  ['EUR', 1.144005],
  ['PLN', 0.2685],
  ['THB', 0.0307],
]) {
  const got = orientFxRate(sheetRate, currency);
  assert.equal(got.inverted, false, `${currency} is already USD-per-unit and must be left alone`);
  assert.equal(got.rate, sheetRate);
}

/* ---------- currencies the ECB does not publish ---------- */

/* Libya is the case that makes a price-plausibility heuristic unsafe: petrol
   really is about $0.03 a litre there, so "too cheap to be real" would flip a
   correct rate. With no reference rate we must not touch it either way. */
for (const [currency, sheetRate] of [
  ['LYD', 0.156],
  ['IRR', 0.0000238],
  ['HKD', 0.1282],
  ['GBP', 1.343],
]) {
  const got = orientFxRate(sheetRate, currency);
  assert.equal(got.inverted, false, `${currency} is not in the ECB set — leave it as the sheet has it`);
  assert.equal(got.rate, sheetRate);
}

/* ---------- degenerate input ---------- */

assert.deepEqual(orientFxRate(null, 'HUF'), { rate: null, inverted: false });
assert.deepEqual(orientFxRate(0, 'HUF'), { rate: 0, inverted: false });
assert.deepEqual(orientFxRate(-3, 'HUF'), { rate: -3, inverted: false });
assert.equal(orientFxRate(0.25, 'ZZZ').inverted, false, 'unknown currency is never flipped');

/* ---------- the margin ---------- */

/* Currencies near parity are where a flip is least decidable and most damaging,
   because both readings look reasonable. EUR at 1.144 sits close enough to
   USD-per-unit (~1.15) that it must never trip, even though units-per-USD
   (~0.87) is the same order of magnitude. */
assert.equal(orientFxRate(1.144005, 'EUR').inverted, false);
assert.equal(orientFxRate(0.87, 'EUR').inverted, false, 'ambiguous readings resolve to leaving it alone');

/* ---------- the Currency tab, read by header ---------- */

/* `last_verified` was appended to the tab long after this parser was written.
   Reading by position would have missed it, and would silently mis-read every
   column if the tab is ever reordered — so the parser locates by name. */
{
  const csv = [
    'group,market,fx_rate,live,last_verified',
    'sea,malaysia,0.2452,Yes,2026-09-21',
    ',singapore,0.7842,Yes,',
    'europe,germany,1.1538,Yes,2026-08-01',
  ].join('\n');
  const { fx, region, verified } = parseCurrencyTab(csv);
  assert.equal(fx.malaysia, 0.2452);
  assert.equal(region.singapore, 'sea', 'group carries down the block');
  assert.equal(verified.malaysia, '2026-09-21');
  assert.equal(verified.germany, '2026-08-01');
  assert.equal(verified.singapore, undefined, 'a blank stamp is absent, not today');
}

/* Reordered columns must still read correctly — the whole point of by-name. */
{
  const { fx, verified } = parseCurrencyTab(
    ['last_verified,market,live,group,fx_rate', '2026-09-21,malaysia,Yes,sea,0.2452'].join('\n'),
  );
  assert.equal(fx.malaysia, 0.2452);
  assert.equal(verified.malaysia, '2026-09-21');
}

/* A tab with no such column is the pre-existing shape: parse it, report no
   checks, and let the caller fall back to the age rule. */
{
  const { fx, verified } = parseCurrencyTab(
    ['group,market,fx_rate,live', 'sea,malaysia,0.2452,Yes'].join('\n'),
  );
  assert.equal(fx.malaysia, 0.2452);
  assert.deepEqual(verified, {}, 'no column means no claim, not a stale claim');
}

/* Junk in the column must not be mistaken for a date. */
{
  const { verified } = parseCurrencyTab(
    ['group,market,fx_rate,live,last_verified', 'sea,malaysia,0.2452,Yes,soon'].join('\n'),
  );
  assert.deepEqual(verified, {});
}

console.log('market-data: all checks passed');
