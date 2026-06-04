#!/usr/bin/env node
/**
 * Apply discovered sheet markets from /tmp/discovered.json into repo config.
 * Run: node scripts/discover-new-sheets.mjs /tmp/overview.csv > /tmp/discovered.json
 *      node scripts/apply-new-sheet-markets.mjs
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const discovered = JSON.parse(fs.readFileSync('/tmp/discovered.json', 'utf8'));
const add = discovered.add;

/** ISO 3166-1 numeric → alpha-2 (new markets only). */
const ISO2 = {
  446: 'mo', 760: 'sy', 792: 'tr', 196: 'cy', 51: 'am', 31: 'az', 268: 'ge',
  84: 'bz', 222: 'sv', 340: 'hn', 558: 'ni', 192: 'cu', 388: 'jm', 332: 'ht',
  214: 'do', 780: 'tt', 52: 'bb', 44: 'bs', 662: 'lc', 308: 'gd', 670: 'vc',
  28: 'ag', 212: 'dm', 659: 'kn', 352: 'is', 642: 'ro', 300: 'gr', 804: 'ua',
  643: 'ru', 442: 'lu', 470: 'mt', 703: 'sk', 705: 'si', 191: 'hr', 70: 'ba',
  688: 'rs', 499: 'me', 807: 'mk', 8: 'al', 100: 'bg', 233: 'ee', 428: 'lv',
  440: 'lt', 498: 'md', 112: 'by', 492: 'mc', 438: 'li', 20: 'ad', 674: 'sm',
  336: 'va', 76: 'br', 32: 'ar', 152: 'cl', 170: 'co', 604: 'pe', 858: 'uy',
  600: 'py', 862: 've', 218: 'ec', 68: 'bo', 328: 'gy', 740: 'sr', 710: 'za',
  566: 'ng', 404: 'ke', 818: 'eg', 504: 'ma', 788: 'tn', 288: 'gh', 231: 'et',
  834: 'tz', 12: 'dz', 24: 'ao', 204: 'bj', 72: 'bw', 854: 'bf', 108: 'bi',
  120: 'cm', 140: 'cf', 148: 'td', 174: 'km', 262: 'dj', 226: 'gq', 232: 'er',
  748: 'sz', 266: 'ga', 270: 'gm', 324: 'gn', 624: 'gw', 426: 'ls', 430: 'lr',
  434: 'ly', 450: 'mg', 454: 'mw', 466: 'ml', 478: 'mr', 480: 'mu', 508: 'mz',
  516: 'na', 562: 'ne', 646: 'rw', 678: 'st', 686: 'sn', 690: 'sc', 694: 'sl',
  706: 'so', 728: 'ss', 729: 'sd', 768: 'tg', 800: 'ug', 894: 'zm', 716: 'zw',
  598: 'pg', 548: 'vu', 90: 'sb', 296: 'ki', 583: 'fm', 584: 'mh', 585: 'pw',
  520: 'nr', 798: 'tv',
};

/** ISO 4217 currency for v1 API (approximate local fuel price currency). */
const CURRENCY = {
  446: 'MOP', 760: 'SYP', 792: 'TRY', 196: 'EUR', 51: 'AMD', 31: 'AZN', 268: 'GEL',
  84: 'BZD', 222: 'USD', 340: 'HNL', 558: 'NIO', 192: 'CUP', 388: 'JMD', 332: 'HTG',
  214: 'DOP', 780: 'TTD', 52: 'BBD', 44: 'BSD', 662: 'XCD', 308: 'XCD', 670: 'XCD',
  28: 'XCD', 212: 'XCD', 659: 'XCD', 352: 'ISK', 642: 'RON', 300: 'EUR', 804: 'UAH',
  643: 'RUB', 442: 'EUR', 470: 'EUR', 703: 'EUR', 705: 'EUR', 191: 'EUR', 70: 'BAM',
  688: 'RSD', 499: 'EUR', 807: 'MKD', 8: 'ALL', 100: 'BGN', 233: 'EUR', 428: 'EUR',
  440: 'EUR', 498: 'MDL', 112: 'BYN', 492: 'EUR', 438: 'CHF', 20: 'EUR', 674: 'EUR',
  336: 'EUR', 76: 'BRL', 32: 'ARS', 152: 'CLP', 170: 'COP', 604: 'PEN', 858: 'UYU',
  600: 'PYG', 862: 'VES', 218: 'USD', 68: 'BOB', 328: 'GYD', 740: 'SRD', 710: 'ZAR',
  566: 'NGN', 404: 'KES', 818: 'EGP', 504: 'MAD', 788: 'TND', 288: 'GHS', 231: 'ETB',
  834: 'TZS', 12: 'DZD', 24: 'AOA', 204: 'XOF', 72: 'BWP', 854: 'XOF', 108: 'BIF',
  120: 'XAF', 140: 'XAF', 148: 'XAF', 174: 'KMF', 262: 'DJF', 226: 'XAF', 232: 'ERN',
  748: 'SZL', 266: 'XAF', 270: 'GMD', 324: 'GNF', 624: 'XOF', 426: 'LSL', 430: 'LRD',
  434: 'LYD', 450: 'MGA', 454: 'MWK', 466: 'XOF', 478: 'MRU', 480: 'MUR', 508: 'MZN',
  516: 'NAD', 562: 'XOF', 646: 'RWF', 678: 'STN', 686: 'XOF', 690: 'SCR', 694: 'SLE',
  706: 'SOS', 728: 'SSP', 729: 'SDG', 768: 'XOF', 800: 'UGX', 894: 'ZMW', 716: 'ZWL',
  598: 'PGK', 548: 'VUV', 90: 'SBD', 296: 'AUD', 583: 'USD', 584: 'USD', 585: 'USD',
  520: 'AUD', 798: 'AUD',
};

const EU_REG_PREM_DIESEL_IDS = add.filter((x) => x.format === 'eu_reg').map((x) => x.iso);
const ZONED_IDS = add.filter((x) => x.format === 'zoned_reg').map((x) => x.iso);

function patchSheetsArray(filePath, marker) {
  let text = fs.readFileSync(filePath, 'utf8');
  const tabs = add.map((x) => `'${x.tab.replace(/'/g, "\\'")}'`);
  const insert = `  ${tabs.join(', ')},\n  `;
  if (text.includes(tabs[0])) {
    console.log('skip sheets (already present):', filePath);
    return;
  }
  text = text.replace(marker, insert + marker);
  fs.writeFileSync(filePath, text);
  console.log('patched SHEETS:', filePath);
}

function patchConfig() {
  const p = path.join(ROOT, 'assets/config.js');
  let text = fs.readFileSync(p, 'utf8');
  if (text.includes('/** Greece — tab `Greece`')) {
    console.log('skip config.js (already patched)');
    return;
  }

  const countryLines = add.map((x) => `  /** ${x.name} — tab \`${x.tab}\`. ISO ${x.iso}. */\n  ${x.iso}: { name: '${x.name.replace(/'/g, "\\'")}' },`).join('\n');

  const tabByIdLines = add.map((x) => `  ${x.iso}: '${x.tab.replace(/'/g, "\\'")}',`).join('\n');

  const iso2Lines = add.map((x) => `  ${x.iso}: '${ISO2[x.iso]}',`).join('\n');

  text = text.replace(
    '  512: { name: \'Oman\' },\n};',
    `  512: { name: 'Oman' },\n${countryLines}\n};`,
  );

  text = text.replace(
    'const OVERVIEW_SHEET_TAB = \'overview\';',
    `/** Google Sheet tab name per ISO numeric country id (bundle + dynamic home loaders). */\nconst COUNTRY_SHEET_TAB_BY_ID = Object.freeze({\n${tabByIdLines}\n});\n\n/** ISO 3166-1 alpha-2 for flags (expanded markets). */\nconst COUNTRY_ISO2_BY_ID = Object.freeze({\n${iso2Lines}\n});\n\nconst OVERVIEW_SHEET_TAB = 'overview';`,
  );

  fs.writeFileSync(p, text);
  console.log('patched assets/config.js');
}

function patchSheetJs() {
  const p = path.join(ROOT, 'api/sheet.js');
  let text = fs.readFileSync(p, 'utf8');
  if (text.includes("'Albania',") && text.includes("'Greece': 300")) {
    console.log('skip sheet.js');
    return;
  }
  const allowed = add.map((x) => `  '${x.tab.replace(/'/g, "\\'")}',`).join('\n');
  const map = add.map((x) => `  '${x.tab.replace(/'/g, "\\'")}': ${x.iso},`).join('\n');
  text = text.replace("  'Planning',\n]);", `${allowed}\n  'Planning',\n]);`);
  text = text.replace('  Hungary: 348,\n};', `  Hungary: 348,\n${map}\n};`);
  fs.writeFileSync(p, text);
  console.log('patched api/sheet.js');
}

function patchV1Common() {
  const p = path.join(ROOT, 'api/_lib/v1-common.js');
  let text = fs.readFileSync(p, 'utf8');
  if (text.includes("iso2: 'GR'")) {
    console.log('skip v1-common.js');
    return;
  }
  const entries = add.map((x) => {
    const iso2 = (ISO2[x.iso] || 'xx').toUpperCase();
    const cur = CURRENCY[x.iso] || 'EUR';
    const sheet = x.tab.replace(/'/g, "\\'");
    const zoned = x.format === 'zoned_reg' ? ", perRegion: 'zone'" : '';
    return `  { iso2: '${iso2}', name: '${x.name.replace(/'/g, "\\'")}', currency: '${cur}', source: 'sheet', sheet: '${sheet}'${zoned},\n    map: { RON95: ['ron95'], RON97: ['ron98'], diesel: ['diesel'] } },`;
  }).join('\n');
  text = text.replace(
    '  { iso2: \'HU\', name: \'Hungary\'',
    `${entries}\n  { iso2: 'HU', name: 'Hungary'`,
  );
  if (ZONED_IDS.includes(710)) {
    text = text.replace(
      '  HK: \'provider\',\n};',
      "  HK: 'provider',\n  ZA: 'zone',\n};",
    );
  }
  fs.writeFileSync(p, text);
  console.log('patched api/_lib/v1-common.js');
}

function patchAppHomeCore() {
  const p = path.join(ROOT, 'assets/app-home-core.js');
  let text = fs.readFileSync(p, 'utf8');
  if (text.includes('COUNTRY_SHEET_TAB_BY_ID')) {
    console.log('patching app-home-core dynamic hooks');
  }
  if (!text.includes('function homeDynSheetCacheKey')) {
    text = text.replace(
      'function homeFilterSeries(row, c) {',
      `function homeDynSheetCacheKey(countryId) {
  return 'sheet' + countryId + 'Rows';
}

function homeFilterSeries(row, c) {`,
    );
    text = text.replace(
      'function homeFilterSeries(row, c) {\n  const cid = +row.countryId;',
      `function homeFilterSeries(row, c) {
  const cid = +row.countryId;
  if (typeof COUNTRY_SHEET_TAB_BY_ID !== 'undefined' && COUNTRY_SHEET_TAB_BY_ID[cid]) {
    const dk = homeDynSheetCacheKey(cid);
    if (c[dk]) return sortRowsByDate(c[dk] || []);
  }`,
    );
  }

  if (!text.includes('appendDynamicSheetCacheLoaders')) {
    text = text.replace(
      '  return _homeCacheLoaders;\n}',
      `  appendDynamicSheetCacheLoaders(_homeCacheLoaders);
  return _homeCacheLoaders;
}

function appendDynamicSheetCacheLoaders(loaders) {
  if (typeof COUNTRY_SHEET_TAB_BY_ID === 'undefined') return;
  const seen = new Set(loaders.map(function (l) { return l.key; }));
  Object.keys(COUNTRY_SHEET_TAB_BY_ID).forEach(function (idStr) {
    const id = +idStr;
    const tab = COUNTRY_SHEET_TAB_BY_ID[id];
    if (!tab) return;
    const key = homeDynSheetCacheKey(id);
    if (seen.has(key)) return;
    seen.add(key);
    loaders.push({
      key: key,
      load: function () {
        return homeSheetRowsCatch(homeResolvedSheetUrl(null, tab));
      },
    });
  });
}`,
    );
    text = text.replace(
      '    toRows: [],\n  };\n}',
      `    toRows: [],\n  };
  if (typeof COUNTRY_SHEET_TAB_BY_ID !== 'undefined') {
    Object.keys(COUNTRY_SHEET_TAB_BY_ID).forEach(function (idStr) {
      out[homeDynSheetCacheKey(+idStr)] = [];
    });
  }
  return out;
}`,
    );
  }

  if (!text.includes('homeFlagIso2FromConfig')) {
    text = text.replace(
      'function homeFlagIso2ForCountryId(countryId) {\n  const id = +countryId;\n  return HOME_COUNTRY_FLAG_ISO2[id] || null;\n}',
      `function homeFlagIso2FromConfig(countryId) {
  if (typeof COUNTRY_ISO2_BY_ID !== 'undefined' && COUNTRY_ISO2_BY_ID[countryId]) {
    return COUNTRY_ISO2_BY_ID[countryId];
  }
  return null;
}

function homeFlagIso2ForCountryId(countryId) {
  const id = +countryId;
  return homeFlagIso2FromConfig(id) || HOME_COUNTRY_FLAG_ISO2[id] || null;
}`,
    );
  }

  if (!text.includes('/* AUTO: EU_REG_PREM_DIESEL expanded */')) {
    const extra = EU_REG_PREM_DIESEL_IDS.join(', ');
    text = text.replace(
      'const HOME_EU_REG_PREM_DIESEL = new Set([\n  826, 250,',
      `const HOME_EU_REG_PREM_DIESEL = new Set([\n  /* AUTO: EU_REG_PREM_DIESEL expanded */\n  ${extra},\n  826, 250,`,
    );
  }

  if (!text.includes('homeAppendCountriesFromConfig')) {
    text = text.replace(
      '  Object.keys(LA_PROVINCE_LONLAT)',
      `  homeAppendCountriesFromConfig(rows);
  Object.keys(LA_PROVINCE_LONLAT)`,
    );
    text = text.replace(
      'function labelVietnamArea(areaKey) {',
      `function homeAppendCountriesFromConfig(rows) {
  if (typeof COUNTRIES === 'undefined') return;
  const have = new Set(rows.map(function (r) { return +r.countryId; }));
  Object.keys(COUNTRIES).forEach(function (idStr) {
    const id = +idStr;
    if (!Number.isFinite(id) || !COUNTRIES[id] || COUNTRIES[id].searchGroupOnly) return;
    if (have.has(id)) return;
    rows.push({ countryId: id, label: COUNTRIES[id].name + ' - National' });
  });
}

function labelVietnamArea(areaKey) {`,
    );
  }

  fs.writeFileSync(p, text);
  console.log('patched assets/app-home-core.js');
}

function patchFuelRemap() {
  const files = [
    path.join(ROOT, 'api/_lib/fuel-column-remap.js'),
    path.join(ROOT, 'assets/utils.js'),
  ];
  const tabs = add.filter((x) => x.format === 'eu_reg').map((x) => x.tab);
  const check = tabs.map((t) => `url.includes('sheet=${encodeURIComponent(t).replace(/%/g, '%')}')`).slice(0, 3);
  for (const p of files) {
    let text = fs.readFileSync(p, 'utf8');
    if (text.includes('sheet=Greece')) {
      console.log('skip fuel remap', p);
      continue;
    }
    const inc = tabs.map((t) => `    url.includes('sheet=${t.replace(/'/g, "\\'")}')`).join(' ||\n');
    text = text.replace(
      "    url.includes('sheet=Hungary')\n  ) {\n    return EU_REGULAR_PREMIUM_DIESEL_MAP;",
      `${inc} ||\n    url.includes('sheet=Hungary')\n  ) {\n    return EU_REGULAR_PREMIUM_DIESEL_MAP;`,
    );
    fs.writeFileSync(p, text);
    console.log('patched EU fuel remap list:', path.basename(p));
  }
}

patchSheetsArray(path.join(ROOT, 'api/home-bundle.js'), "'overview',");
patchSheetsArray(path.join(ROOT, 'api/cron/refresh-prices.js'), "'overview',");
patchConfig();
patchSheetJs();

const cronPath = path.join(ROOT, 'api/cron/refresh-prices.js');
let cronText = fs.readFileSync(cronPath, 'utf8');
if (!cronText.includes("Greece:")) {
  const map = add.map((x) => `  ${x.iso}: '${x.tab.replace(/'/g, "\\'")}',`).join('\n');
  cronText = cronText.replace('  512: \'Oman\',\n};', `  512: 'Oman',\n${map}\n};`);
  fs.writeFileSync(cronPath, cronText);
  console.log('patched refresh-prices COUNTRY_SHEET_TAB');
}

patchV1Common();
patchAppHomeCore();
patchFuelRemap();

console.log('\nDone. Added', add.length, 'markets.');
