#!/usr/bin/env node
/**
 * Build COUNTRY_CURRENCY_BY_ID + COUNTRY_SHEET_PRICE_CCY from config + v1 registry.
 * Display currency = ISO 4217 local unit. Sheet storage may differ (EUR tabs for Nordics/CEE).
 * Run: node scripts/generate-country-currency-map.mjs [--check]
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const config = fs.readFileSync(path.join(ROOT, 'assets/config.js'), 'utf8');
const v1 = fs.readFileSync(path.join(ROOT, 'api/_lib/v1-common.js'), 'utf8');

const v1ByIso2 = new Map();
for (const m of v1.matchAll(/\{\s*iso2:\s*'([A-Z]{2})'[^}]*currency:\s*'([A-Z]{3})'/g)) {
  v1ByIso2.set(m[1], m[2]);
}

const iso2ById = {};
const isoBlock = config.match(/const COUNTRY_ISO2_BY_ID = Object\.freeze\(\{([\s\S]*?)\}\);/);
if (isoBlock) {
  for (const m of isoBlock[1].matchAll(/(\d+):\s*'([a-z]{2})'/g)) {
    iso2ById[+m[1]] = m[2].toUpperCase();
  }
}

/** National unit for UI labels (overrides v1 when sheet metadata still says EUR). */
const DISPLAY_CCY_OVERRIDE_BY_ISO2 = {
  DK: 'DKK',
  SE: 'SEK',
  PL: 'PLN',
  CZ: 'CZK',
  HU: 'HUF',
};

/** Google Sheet tabs store prices in EUR/L (numeric ids — not all are in COUNTRY_ISO2_BY_ID). */
const SHEET_PRICE_STORED_AS_EUR_BY_ID = {
  208: 'EUR', // Denmark
  752: 'EUR', // Sweden
  616: 'EUR', // Poland
  203: 'EUR', // Czechia
  348: 'EUR', // Hungary
};

/** Legacy display currencies for markets predating COUNTRY_ISO2_BY_ID (eurozone EUR kept). */
const LEGACY_CURRENCY_BY_ID = {
  36: 'AUD',
  458: 'MYR',
  702: 'SGD',
  156: 'CNY',
  158: 'TWD',
  392: 'JPY',
  410: 'KRW',
  344: 'HKD',
  96: 'BND',
  360: 'IDR',
  764: 'THB',
  608: 'PHP',
  704: 'VND',
  626: 'USD',
  376: 'ILS',
  400: 'JOD',
  422: 'LBP',
  368: 'IQD',
  364: 'IRR',
  887: 'YER',
  840: 'USD',
  124: 'CAD',
  484: 'MXN',
  320: 'GTQ',
  188: 'CRC',
  591: 'PAB',
  801: 'AUD',
  826: 'GBP',
  372: 'EUR',
  250: 'EUR',
  276: 'EUR',
  528: 'EUR',
  56: 'EUR',
  756: 'CHF',
  40: 'EUR',
  380: 'EUR',
  724: 'EUR',
  620: 'EUR',
  554: 'NZD',
  242: 'FJD',
  882: 'WST',
  776: 'TOP',
  578: 'NOK',
  246: 'EUR',
  208: 'DKK',
  752: 'SEK',
  616: 'PLN',
  203: 'CZK',
  348: 'HUF',
  116: 'KHR',
  418: 'LAK',
  104: 'MMK',
  356: 'INR',
  496: 'MNT',
  586: 'PKR',
  50: 'BDT',
  144: 'LKR',
  524: 'NPR',
  64: 'BTN',
  462: 'MVR',
  4: 'AFN',
  398: 'KZT',
  860: 'UZS',
  417: 'KGS',
  762: 'TJS',
  795: 'TMT',
  784: 'AED',
  682: 'SAR',
  634: 'QAR',
  414: 'KWD',
  48: 'BHD',
  512: 'OMR',
};

/** Markets in config without v1 row yet. */
const MANUAL_CURRENCY_BY_ID = {
  132: 'CVE',
  384: 'XOF',
  180: 'CDF',
  178: 'XAF',
};

const ids = new Set();
for (const m of config.matchAll(/\n  (\d+): \{ name:/g)) ids.add(+m[1]);

const map = {};
const sheetCcy = {};
for (const id of [...ids].sort((a, b) => a - b)) {
  const iso2 = iso2ById[id];
  map[id] =
    MANUAL_CURRENCY_BY_ID[id] ||
    (iso2 && DISPLAY_CCY_OVERRIDE_BY_ISO2[iso2]) ||
    LEGACY_CURRENCY_BY_ID[id] ||
    (iso2 && v1ByIso2.get(iso2)) ||
    null;
  if (SHEET_PRICE_STORED_AS_EUR_BY_ID[id]) {
    sheetCcy[id] = SHEET_PRICE_STORED_AS_EUR_BY_ID[id];
  }
}

const missing = Object.entries(map).filter(([, c]) => !c);
if (missing.length) {
  console.error('Missing currency for country ids:', missing);
  process.exit(1);
}

const displayLines = Object.entries(map).map(([id, ccy]) => `  ${id}: '${ccy}',`);
const sheetLines = Object.entries(sheetCcy).map(([id, ccy]) => `  ${id}: '${ccy}',`);
const block =
  `/** ISO 4217 local fuel-price currency per numeric country id (display unit). */\n` +
  `const COUNTRY_CURRENCY_BY_ID = Object.freeze({\n${displayLines.join('\n')}\n});\n\n` +
  `/** Sheet tab stores EUR/L; dashboard converts to local currency for display. */\n` +
  `const COUNTRY_SHEET_PRICE_CCY = Object.freeze({\n${sheetLines.join('\n')}\n});`;

if (process.argv.includes('--check')) {
  const existing = config.match(
    /\/\*\* ISO 4217[\s\S]*?const COUNTRY_SHEET_PRICE_CCY = Object\.freeze\(\{[\s\S]*?\}\);/,
  );
  if (!existing) {
    console.error('COUNTRY_CURRENCY_BY_ID / COUNTRY_SHEET_PRICE_CCY not in config.js');
    process.exit(1);
  }
  if (existing[0] !== block) {
    console.error(
      'Currency blocks out of date — run: node scripts/generate-country-currency-map.mjs | node scripts/apply-currency-blocks.mjs',
    );
    process.exit(1);
  }
  console.log(
    'COUNTRY_CURRENCY_BY_ID OK (' +
      ids.size +
      ' markets, ' +
      Object.keys(sheetCcy).length +
      ' EUR-sheet)',
  );
  process.exit(0);
}

console.log(block);
