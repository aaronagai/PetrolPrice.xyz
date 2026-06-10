#!/usr/bin/env node
/** Pipe generate-country-currency-map.mjs output into assets/config.js */
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const configPath = path.join(ROOT, 'assets/config.js');
const block = execSync('node scripts/generate-country-currency-map.mjs', {
  cwd: ROOT,
  encoding: 'utf8',
}).trim();

let cfg = fs.readFileSync(configPath, 'utf8');
const re =
  /\/\*\* ISO 4217[\s\S]*?const COUNTRY_SHEET_PRICE_CCY = Object\.freeze\(\{[\s\S]*?\}\);/;
if (re.test(cfg)) {
  cfg = cfg.replace(re, block);
} else {
  cfg = cfg.replace(
    /(\}\);\n\n)(const OVERVIEW_SHEET_TAB)/,
    `$1${block}\n\n$2`,
  );
}
fs.writeFileSync(configPath, cfg);
console.log('Updated assets/config.js currency blocks');
