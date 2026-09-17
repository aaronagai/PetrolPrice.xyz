/**
 * Fixtures only — no network, no env. Runs inside `npm run build`.
 */
import assert from 'node:assert/strict';
import {
  BASKET,
  blendedPerMillion,
  rowsFromBundle,
  rankRows,
  filterByGrade,
  pctChange,
  formatPrice,
  bookCost,
  formatBookCost,
} from './lib/ai-prices.mjs';
import {
  intelligenceBundleReadable,
  intelligenceBundleMayReplace,
  intelligenceBundleTabs,
  isIntelligencePriceCsv,
  isIntelligenceModelsCsv,
  mergeIntelligenceBundles,
} from '../api/_lib/intelligence-sheet.js';

/* A workbook the way the pipeline writes it: an Overview of providers, the
   Models registry, one tab per provider with change-point rows per model. */
const OVERVIEW = [
  'group,market,currency,fx_rate,live,notes,name',
  'north_america,acme,USD,1,Yes,,Acme',
  'e_asia,byte,USD,1,Yes,,Byte',
  'europe,dead,USD,1,No,,Dead Co',
].join('\n');
const MODELS = [
  'provider,model_id,model,grade,feed_id,source,status,reasoning,notes',
  'acme,acme-big,Big,advanced,acme/big,https://acme.example/pricing,live,yes,',
  'acme,acme-small,Small,entry,acme/small,,live,,',
  'byte,byte-mid,Mid,regular,byte/mid,,live,,',
  'byte,byte-gone,Gone,regular,byte/gone,,live,,',
  'byte,byte-old,Old,regular,byte/old,,retired,,',
  'dead,dead-one,One,regular,dead/one,,live,,',
].join('\n');
const ACME = [
  'date,model_id,input,output,blended,cache_read,context,verified',
  '2026-08-03,acme-big,5,25,10,0.5,1000000,2026-08-26',
  '2026-09-01,acme-big,3,15,6,0.3,1000000,2026-09-17',
  '2026-08-03,acme-small,0.1,0.4,0.175,-,128000,2026-09-17',
  '2027-01-01,acme-small,0.05,0.2,0.0875,-,128000,',
].join('\n');
const BYTE = [
  'date,model_id,input,output,blended,cache_read,context,verified',
  '2026-08-03,byte-mid,2,10,4,-,200000,2026-09-17',
  '2026-08-03,byte-old,1,5,2,-,200000,2026-08-03',
].join('\n');
const DEAD = ['date,model_id,input,output,blended,cache_read,context,verified', '2026-08-03,dead-one,1,1,1,-,1,'].join('\n');
const bundle = { sheets: { Overview: OVERVIEW, Models: MODELS, acme: ACME, byte: BYTE, dead: DEAD }, fetchedAt: '2026-09-17T10:00:00Z', source: 'test' };
const TODAY = '2026-09-17';

/* 1. The basket is 3:1 and the blend is arithmetic, not a surprise. */
{
  assert.deepEqual({ ...BASKET }, { input: 3, output: 1 });
  assert.equal(blendedPerMillion(5, 25), 10, '3×5 + 25 over 4 = 10');
  assert.equal(blendedPerMillion(2, 10), 4);
  assert.equal(blendedPerMillion(null, 10), null);
}

/* 2. Workbook → rows: the row in force today per model, retired models out,
      a dead provider out, a future (announced) row not yet in force, and a
      tracked model with no row flagged rather than silently disappearing. */
{
  const { registry, rows, history } = rowsFromBundle(bundle, { today: TODAY });
  assert.equal(rows.length, 4, 'retired model and dead provider excluded');
  const big = rows.find((r) => r.id === 'acme-big');
  assert.equal(big.blended, 6, 'the September row is in force, not August');
  assert.equal(big.input, 3);
  assert.equal(big.cacheRead, 0.3);
  assert.equal(big.since, '2026-09-01');
  assert.equal(big.providerName, 'Acme', 'display name from the Overview');
  assert.equal(big.reasoning, true);
  const small = rows.find((r) => r.id === 'acme-small');
  assert.equal(small.blended, 0.175, 'the 2027 row is announced, not in force');
  const gone = rows.find((r) => r.id === 'byte-gone');
  assert.equal(gone.missing, true, 'tracked, never priced: flagged');
  assert.equal(history.filter((h) => h.model_id === 'acme-big').length, 2);
  assert.ok(!history.some((h) => h.date > TODAY), 'future rows are not history yet');
  assert.equal(registry.grades.map((g) => g.id).join(','), 'entry,regular,advanced');
  assert.equal(registry.providers.byte.name, 'Byte');
}

/* 3. Cheapest first, unpriced rows out of the ranking. */
{
  const ranked = rankRows(rowsFromBundle(bundle, { today: TODAY }).rows);
  assert.deepEqual(
    ranked.map((r) => r.id),
    ['acme-small', 'byte-mid', 'acme-big'],
  );
}

/* 4. Grade tabs narrow, "all" does not. */
{
  const rows = rankRows(rowsFromBundle(bundle, { today: TODAY }).rows);
  assert.equal(filterByGrade(rows, 'all').length, 3);
  assert.equal(filterByGrade(rows, 'entry').length, 1);
  assert.equal(filterByGrade(rows, 'advanced')[0].id, 'acme-big');
}

/* 5. Change is the step function: the price in force N days ago, from the
      change points. Down is negative — a price cut reads as good news. */
{
  const { history } = rowsFromBundle(bundle, { today: TODAY });
  assert.equal(pctChange(history, 'acme-big', 6, 30, TODAY), -40, '30 days back is August: 10 → 6');
  assert.equal(pctChange(history, 'acme-big', 6, 7, TODAY), 0, 'a week back is already 6');
  assert.equal(pctChange(history, 'acme-big', 6, 90, TODAY), null, 'nothing that old');
  assert.equal(pctChange(history, 'nobody', 10, 30, TODAY), null, 'unknown model');
  assert.equal(pctChange([], 'acme-big', 10, 30, TODAY), null, 'empty history');
}

/* 6. Prices format readably across four orders of magnitude, with a fixed
      number of decimals per band so a right-aligned column lines up. */
{
  assert.equal(formatPrice(10), '$10.00');
  assert.equal(formatPrice(4), '$4.00');
  assert.equal(formatPrice(0.05), '$0.050', 'trailing zero kept: $0.050 lines up under $0.035');
  assert.equal(formatPrice(0.015), '$0.015');
  assert.equal(formatPrice(262.5), '$263');
  assert.equal(formatPrice(null), '—');
  const col = [0.03, 0.035, 0.4, 0.075].map(formatPrice);
  assert.ok(col.every((v) => v.length === col[0].length), 'same width within a band: ' + col.join(' '));
}

/* 7. The human anchor: a 300-page book at Opus-5-like rates. */
{
  const { read, write } = bookCost(5, 25);
  assert.ok(Math.abs(read - 0.55) < 0.001, 'about 55 cents to read');
  assert.ok(Math.abs(write - 2.75) < 0.001, 'about $2.75 to write');
  assert.equal(formatBookCost(0.55), '55¢');
  assert.equal(formatBookCost(2.75), '$2.75');
  assert.equal(formatBookCost(0.004), '<1¢');
}

/* 8. The bundle gates: the tab predicates tell the three shapes apart, a
      readable book needs Overview + Models + a priced provider, and a thinner
      fetch never replaces a fuller last-known-good. */
{
  assert.ok(isIntelligencePriceCsv(ACME));
  assert.ok(!isIntelligencePriceCsv(MODELS));
  assert.ok(isIntelligenceModelsCsv(MODELS));
  assert.ok(!isIntelligenceModelsCsv(ACME));
  assert.deepEqual(intelligenceBundleTabs(bundle), ['Overview', 'Models', 'acme', 'byte'], 'declared live providers only');
  assert.ok(intelligenceBundleReadable(bundle));
  assert.ok(!intelligenceBundleReadable({ sheets: { Overview: OVERVIEW, acme: ACME } }), 'no Models: not readable');
  const thin = { sheets: { Overview: OVERVIEW, Models: MODELS, acme: ACME }, fetchedAt: '2026-09-18T10:00:00Z' };
  assert.ok(!intelligenceBundleMayReplace(thin, bundle), 'a book missing a live provider must not overwrite a full one');
  const merged = mergeIntelligenceBundles(thin, bundle);
  assert.equal(merged.sheets.byte, BYTE, 'merge keeps the tab the fetch dropped');
  assert.ok(intelligenceBundleMayReplace(merged, bundle));
}

console.log('ai-prices: all checks passed');
