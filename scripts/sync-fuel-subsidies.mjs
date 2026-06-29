#!/usr/bin/env node
/**
 * Sync fuel subsidy rules from Application Support CSV into repo assets.
 * Usage: node scripts/sync-fuel-subsidies.mjs [path/to/fuel_subsidies.csv]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const DEFAULT_CSV = path.join(
  process.env.HOME || '',
  'Library/Application Support/PetrolPrice/fuel_subsidies.csv',
);

/** ISO numeric id → display name (from assets/config.js COUNTRIES). */
const COUNTRY_NAMES = {
  12: 'Algeria',
  24: 'Angola',
  31: 'Azerbaijan',
  48: 'Bahrain',
  64: 'Bhutan',
  68: 'Bolivia',
  96: 'Brunei',
  120: 'Cameroon',
  170: 'Colombia',
  192: 'Cuba',
  218: 'Ecuador',
  320: 'Guatemala',
  328: 'Guyana',
  336: 'Vatican',
  360: 'Indonesia',
  364: 'Iran',
  368: 'Iraq',
  414: 'Kuwait',
  434: 'Libya',
  462: 'Maldives',
  470: 'Malta',
  558: 'Nicaragua',
  643: 'Russia',
  682: 'Saudi Arabia',
  740: 'Suriname',
  780: 'Trinidad and Tobago',
  788: 'Tunisia',
  795: 'Turkmenistan',
  818: 'Egypt',
  862: 'Venezuela',
};

function normSlug(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const SLUG_TO_ID = Object.fromEntries(
  Object.entries(COUNTRY_NAMES).map(([id, name]) => [normSlug(name), +id]),
);

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const header = lines[0].split(',');
  const idx = Object.fromEntries(header.map((h, i) => [h.trim(), i]));
  return lines.slice(1).map((line) => {
    const cols = line.split(',');
    return {
      country: cols[idx.country]?.trim(),
      sheet_column: cols[idx.sheet_column]?.trim(),
      grade: cols[idx.grade]?.trim(),
      subsidised: cols[idx.subsidised]?.trim().toLowerCase(),
      subsidy_type: cols[idx.subsidy_type]?.trim(),
      note: cols.slice(idx.note ?? 5).join(',').trim(),
    };
  });
}

function buildSubsidyMap(rows) {
  const byId = {};
  const unresolved = [];
  for (const row of rows) {
    if (row.subsidised !== 'yes') continue;
    const id = SLUG_TO_ID[normSlug(row.country)];
    if (!id) {
      unresolved.push(row.country);
      continue;
    }
    const preset = row.sheet_column;
    if (!byId[id]) byId[id] = [];
    if (!byId[id].includes(preset)) byId[id].push(preset);
  }
  for (const id of Object.keys(byId)) {
    byId[id].sort();
  }
  if (unresolved.length) {
    console.warn('Unresolved country slugs:', [...new Set(unresolved)].join(', '));
  }
  return byId;
}

function main() {
  const csvPath = process.argv[2] || DEFAULT_CSV;
  if (!fs.existsSync(csvPath)) {
    console.error('CSV not found:', csvPath);
    process.exit(1);
  }
  const rows = parseCsv(fs.readFileSync(csvPath, 'utf8'));
  const byId = buildSubsidyMap(rows);

  const outJson = {
    generated_from: path.basename(csvPath),
    generated_at: new Date().toISOString().slice(0, 10),
    /** countryId → fuel preset keys (sheet_column) with subsidised=yes */
    rules: byId,
  };

  const jsonPath = path.join(root, 'assets/fuel-subsidies.json');
  fs.writeFileSync(jsonPath, JSON.stringify(outJson, null, 2) + '\n');
  console.log('Wrote', jsonPath);
  console.log('Subsidised combos:', Object.values(byId).reduce((n, a) => n + a.length, 0));
}

main();
