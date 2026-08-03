/**
 * Fixtures only — no network, no env. Runs inside `npm run build`.
 */
import assert from 'node:assert/strict';
import {
  BASKET,
  blendedPerMillion,
  rowsFromFeed,
  rankRows,
  filterByGrade,
  pctChange,
  formatPrice,
  bookCost,
  formatBookCost,
  historyRows,
  parseHistoryCsv,
  toCsvLine,
  HISTORY_HEADER,
} from './lib/ai-prices.mjs';

const registry = {
  grades: [
    { id: 'entry', label: 'Entry' },
    { id: 'regular', label: 'Regular' },
    { id: 'advanced', label: 'Advanced' },
  ],
  providers: { acme: { name: 'Acme' }, byte: { name: 'Byte' } },
  models: [
    { id: 'acme-big', provider: 'acme', model: 'Big', grade: 'advanced', feed_id: 'acme/big', status: 'live' },
    { id: 'acme-small', provider: 'acme', model: 'Small', grade: 'entry', feed_id: 'acme/small', status: 'live' },
    { id: 'byte-mid', provider: 'byte', model: 'Mid', grade: 'regular', feed_id: 'byte/mid', status: 'live' },
    { id: 'byte-gone', provider: 'byte', model: 'Gone', grade: 'regular', feed_id: 'byte/gone', status: 'live' },
    { id: 'byte-old', provider: 'byte', model: 'Old', grade: 'regular', feed_id: 'byte/old', status: 'retired' },
  ],
};

const feed = {
  data: [
    { id: 'acme/big', pricing: { prompt: '0.000005', completion: '0.000025', input_cache_read: '0.0000005' }, context_length: 1000000 },
    { id: 'acme/small', pricing: { prompt: '0.0000001', completion: '0.0000004' }, context_length: 128000 },
    { id: 'byte/mid', pricing: { prompt: '0.000002', completion: '0.00001' }, context_length: 200000 },
  ],
};

/* 1. The basket is 3:1 and the blend is arithmetic, not a surprise. */
{
  assert.deepEqual({ ...BASKET }, { input: 3, output: 1 });
  assert.equal(blendedPerMillion(5, 25), 10, '3×5 + 25 over 4 = 10');
  assert.equal(blendedPerMillion(2, 10), 4);
  assert.equal(blendedPerMillion(null, 10), null);
}

/* 2. Feed → rows: prices land per million, retired models are out, and a model
      the feed dropped is flagged rather than silently disappearing. */
{
  const rows = rowsFromFeed(registry, feed);
  assert.equal(rows.length, 4, 'retired model excluded');
  const big = rows.find((r) => r.id === 'acme-big');
  assert.equal(big.input, 5);
  assert.equal(big.output, 25);
  assert.equal(big.blended, 10);
  assert.equal(big.cacheRead, 0.5);
  assert.equal(big.providerName, 'Acme');
  assert.equal(big.context, 1000000);
  const gone = rows.find((r) => r.id === 'byte-gone');
  assert.equal(gone.missing, true, 'model absent from feed is flagged');
  assert.equal(gone.blended, null);
}

/* 3. Ranking is cheapest first and drops rows with no price. */
{
  const ranked = rankRows(rowsFromFeed(registry, feed));
  assert.deepEqual(ranked.map((r) => r.id), ['acme-small', 'byte-mid', 'acme-big']);
  assert.ok(!ranked.some((r) => r.missing), 'missing rows never rank');
}

/* 4. Grade tabs filter, and "all" is everything. */
{
  const rows = rankRows(rowsFromFeed(registry, feed));
  assert.equal(filterByGrade(rows, 'entry').length, 1);
  assert.equal(filterByGrade(rows, 'regular')[0].id, 'byte-mid');
  assert.equal(filterByGrade(rows, 'all').length, 3);
  assert.equal(filterByGrade(rows, null).length, 3);
}

/* 5. Change is measured against the newest row at or before the target, and is
      null — never 0 — when nothing is old enough. Day one must not claim 0%. */
{
  const day = 86400000;
  const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString().slice(0, 10);
  const history = [
    { date: iso(60 * day), model_id: 'acme-big', blended: 20 },
    { date: iso(40 * day), model_id: 'acme-big', blended: 15 },
    { date: iso(2 * day), model_id: 'acme-big', blended: 10 },
  ];
  assert.equal(pctChange(history, 'acme-big', 10, 30), -33.33333333333333, '30d back finds the 15');
  assert.equal(pctChange(history, 'acme-big', 10, 90), null, 'nothing that old');
  assert.equal(pctChange(history, 'nobody', 10, 30), null, 'unknown model');
  assert.equal(pctChange([], 'acme-big', 10, 30), null, 'empty history');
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

/* 8. History rows round-trip through CSV. */
{
  const rows = rowsFromFeed(registry, feed);
  const hist = historyRows(rows, '2026-08-03');
  assert.equal(hist.length, 3, 'one row per priced model');
  const csv = [HISTORY_HEADER, ...hist.map(toCsvLine)].join('\n');
  const back = parseHistoryCsv(csv);
  assert.equal(back.length, 3);
  assert.equal(back[0].date, '2026-08-03');
  assert.equal(back.find((r) => r.model_id === 'acme-big').blended, 10);
}

console.log('ai-prices: all checks passed');
