#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const enginePath = path.join(__dirname, '../assets/compare-engine.js');
const code = fs.readFileSync(enginePath, 'utf8');

function loadEngine() {
  const sandbox = { module: { exports: {} }, URLSearchParams };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.PpxCompareEngine || sandbox.module.exports;
}

const engine = loadEngine();
const {
  encodePriceLocationId,
  parsePriceLocationId,
  parseMarketToken,
  formatMarketToken,
  normalizeMarketEntries,
  freshnessBand,
  compareEngine,
  parseCompareQuery,
  buildCompareQuery,
  MS_PER_DAY,
} = engine;

test('encodePriceLocationId national and region', () => {
  assert.equal(encodePriceLocationId(458, ''), '458|national');
  assert.equal(encodePriceLocationId(840, 'TX'), '840|TX');
});

test('parsePriceLocationId round-trip', () => {
  const nat = parsePriceLocationId('458|national');
  assert.ok(nat);
  assert.equal(nat.countryId, 458);
  assert.equal(nat.regionTag, '');
  const tx = parsePriceLocationId('840|TX');
  assert.ok(tx);
  assert.equal(tx.countryId, 840);
  assert.equal(tx.regionTag, 'TX');
  assert.equal(parsePriceLocationId('bad'), null);
  assert.equal(parsePriceLocationId(''), null);
});

test('freshnessBand edges', () => {
  const now = Date.now();
  assert.equal(freshnessBand(now - 3 * MS_PER_DAY, now), 'fresh');
  assert.equal(freshnessBand(now - 10 * MS_PER_DAY, now), 'warn');
  assert.equal(freshnessBand(now - 20 * MS_PER_DAY, now), 'stale');
  assert.equal(freshnessBand(NaN, now), 'dead');
});

test('compareEngine savings when A cheaper', () => {
  const result = compareEngine({
    tankLiters: 45,
    sideA: {
      comparable: true,
      pricePerLUsd: 0.5,
      pricePerLNative: 2.15,
      countryName: 'Malaysia',
      label: 'Malaysia',
      updatedMs: Date.now() - 2 * MS_PER_DAY,
    },
    sideB: {
      comparable: true,
      pricePerLUsd: 1.9,
      pricePerLNative: 2.64,
      countryName: 'Singapore',
      label: 'Singapore',
      updatedMs: Date.now() - 2 * MS_PER_DAY,
    },
  });
  assert.equal(result.comparable, true);
  assert.equal(result.cheaperSide, 'A');
  assert.ok(result.savingsUsd > 0);
  assert.ok(result.savingsNative > 0);
  assert.match(result.headline, /Malaysia/);
});

test('compareEngine savings when B cheaper', () => {
  const result = compareEngine({
    tankLiters: 40,
    sideA: {
      comparable: true,
      pricePerLUsd: 2,
      pricePerLNative: 2,
      countryName: 'A',
    },
    sideB: {
      comparable: true,
      pricePerLUsd: 1,
      pricePerLNative: 1,
      countryName: 'B',
    },
  });
  assert.equal(result.cheaperSide, 'B');
});

test('compareEngine not comparable missing grade', () => {
  const result = compareEngine({
    tankLiters: 45,
    sideA: { comparable: true, pricePerLUsd: 1, pricePerLNative: 1, countryName: 'A' },
    sideB: { comparable: false, reason: 'Diesel not available for Texas.' },
  });
  assert.equal(result.comparable, false);
  assert.match(result.subheadline, /Diesel/);
});

test('compareEngine tankLiters zero guard', () => {
  const result = compareEngine({
    tankLiters: 0,
    sideA: { comparable: true, pricePerLUsd: 1, pricePerLNative: 1 },
    sideB: { comparable: true, pricePerLUsd: 2, pricePerLNative: 2 },
  });
  assert.equal(result.comparable, false);
});

test('parseMarketToken and formatMarketToken round-trip', () => {
  const diesel = parseMarketToken('458|national~diesel');
  assert.equal(diesel.locationId, '458|national');
  assert.equal(diesel.fuel, 'diesel');
  const plain = parseMarketToken('458|national');
  assert.equal(plain.locationId, '458|national');
  assert.equal(plain.fuel, null);
  assert.equal(formatMarketToken({ locationId: '458|national', fuel: 'diesel' }), '458|national~diesel');
  assert.equal(formatMarketToken({ locationId: '458|national', fuel: 'regular' }, 'regular'), '458|national');
});

test('parseCompareQuery and buildCompareQuery round-trip', () => {
  const parsed = parseCompareQuery({
    compare: '458|national',
    B: '702|national',
    fuel: 'mid',
    liters: '45',
  });
  assert.equal(parsed.sideA, '458|national');
  assert.equal(parsed.sideB, '702|national');
  assert.equal(parsed.markets.length, 2);
  assert.equal(parsed.markets[0].locationId, '458|national');
  assert.equal(parsed.markets[0].fuel, 'mid');
  assert.equal(parsed.markets[1].locationId, '702|national');
  assert.equal(parsed.markets[1].fuel, 'mid');
  assert.equal(parsed.fuel, 'mid');
  assert.equal(parsed.liters, 45);
  const qs = buildCompareQuery(parsed);
  assert.match(qs, /compare=458/);
  assert.match(qs, /B=702/);
  assert.match(qs, /fuel=mid/);
});

test('parseCompareQuery per-market fuel tokens', () => {
  const parsed = parseCompareQuery({
    m: '458|national~regular,702|national~diesel',
  });
  assert.equal(parsed.markets.length, 2);
  assert.equal(parsed.markets[0].locationId, '458|national');
  assert.equal(parsed.markets[0].fuel, 'regular');
  assert.equal(parsed.markets[1].locationId, '702|national');
  assert.equal(parsed.markets[1].fuel, 'diesel');
  const qs = buildCompareQuery({ markets: parsed.markets });
  assert.match(qs, /458%7Cnational%7Eregular/);
  assert.match(qs, /702%7Cnational%7Ediesel/);
  assert.ok(!/fuel=/.test(qs));
});

test('parseCompareQuery rejects invalid ids', () => {
  const parsed = parseCompareQuery({ compare: 'not-valid', B: '702|national' });
  assert.equal(parsed.markets.length, 1);
  assert.equal(parsed.markets[0].locationId, '702|national');
  assert.equal(parsed.sideA, '702|national');
  assert.equal(parsed.sideB, null);
});

test('parseCompareQuery supports m= up to 20 markets (dedupe + cap)', () => {
  const ids = Array.from({ length: 25 }).map((_, i) => `${100 + i}|national`);
  const m = ids.concat([ids[0], 'bad', '']).join(',');
  const parsed = parseCompareQuery({ m, fuel: 'regular' });
  assert.equal(parsed.markets.length, 20);
  assert.equal(parsed.markets[0].locationId, '100|national');
  assert.equal(parsed.markets[0].fuel, 'regular');
  assert.equal(parsed.sideA, '100|national');
  assert.equal(parsed.sideB, '101|national');
  assert.equal(parsed.sideC, '102|national');
});

test('buildCompareQuery uses legacy keys for <=3 and m for >=4', () => {
  const qs2 = buildCompareQuery({
    markets: [
      { locationId: '458|national', fuel: 'regular' },
      { locationId: '702|national', fuel: 'regular' },
    ],
    fuel: 'regular',
  });
  assert.match(qs2, /compare=458/);
  assert.match(qs2, /B=702/);
  assert.match(qs2, /fuel=regular/);
  assert.ok(!/m=/.test(qs2));
  assert.ok(!/~/.test(qs2));

  const qs4 = buildCompareQuery({
    markets: [
      { locationId: '458|national', fuel: 'regular' },
      { locationId: '702|national', fuel: 'regular' },
      { locationId: '840|TX', fuel: 'regular' },
      { locationId: '124|national', fuel: 'regular' },
    ],
    fuel: 'regular',
  });
  assert.match(qs4, /m=458%7Cnational%2C702%7Cnational%2C840%7CTX%2C124%7Cnational/);
  assert.ok(!/compare=/.test(qs4));
});

test('normalizeMarketEntries dedupes by locationId keeping first fuel', () => {
  const entries = normalizeMarketEntries(
    ['458|national~regular', '458|national~diesel', '702|national'],
    'premium',
  );
  assert.equal(entries.length, 2);
  assert.equal(entries[0].locationId, '458|national');
  assert.equal(entries[0].fuel, 'regular');
  assert.equal(entries[1].locationId, '702|national');
  assert.equal(entries[1].fuel, 'premium');
});
