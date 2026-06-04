#!/usr/bin/env node
/**
 * Audit: every config market id should have COUNTRY_CURRENCY_BY_ID;
 * flag EU_REG markets that would have shown EUR before the map fix.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');
const config = fs.readFileSync(path.join(ROOT, 'assets/config.js'), 'utf8');
const home = fs.readFileSync(path.join(ROOT, 'assets/app-home-core.js'), 'utf8');

const ids = new Set();
for (const m of config.matchAll(/\n  (\d+): \{ name:/g)) ids.add(+m[1]);

const mapBlock = config.match(
  /const COUNTRY_CURRENCY_BY_ID = Object\.freeze\(\{([\s\S]*?)\}\);/,
);
const ccyById = {};
if (mapBlock) {
  for (const m of mapBlock[1].matchAll(/(\d+):\s*'([A-Z]{3})'/g)) {
    ccyById[+m[1]] = m[2];
  }
}

const euSet = new Set();
const euMatch = home.match(/const HOME_EU_REG_PREM_DIESEL = new Set\(\[([\s\S]*?)\]\);/);
if (euMatch) {
  for (const n of euMatch[1].match(/(\d+)/g)) euSet.add(+n);
}

const missing = [...ids].filter((id) => !ccyById[id]).sort((a, b) => a - b);
const nonEurInEu = [...euSet]
  .filter((id) => ccyById[id] && ccyById[id] !== 'EUR')
  .sort((a, b) => a - b);

console.log('Markets in config:', ids.size);
console.log('COUNTRY_CURRENCY_BY_ID entries:', Object.keys(ccyById).length);
if (missing.length) {
  console.log('\nMissing currency map:', missing.join(', '));
  process.exit(1);
}

console.log('\nEU_REG markets with non-EUR local currency (fixed by map):', nonEurInEu.length);
const names = {};
for (const m of config.matchAll(/\n  (\d+): \{ name: '([^']+)'/g)) {
  names[+m[1]] = m[2];
}
for (const id of nonEurInEu.slice(0, 30)) {
  console.log(`  ${id} ${names[id] || '?'} → ${ccyById[id]}`);
}
if (nonEurInEu.length > 30) console.log(`  … and ${nonEurInEu.length - 30} more`);

const eurCount = [...ids].filter((id) => ccyById[id] === 'EUR').length;
console.log('\nMarkets priced/displayed in EUR:', eurCount);

const iso2ById = {};
const isoBlock = config.match(/const COUNTRY_ISO2_BY_ID = Object\.freeze\(\{([\s\S]*?)\}\);/);
if (isoBlock) {
  for (const m of isoBlock[1].matchAll(/(\d+):\s*'([a-z]{2})'/g)) {
    iso2ById[+m[1]] = m[2].toUpperCase();
  }
}
const AFRICA_ISO2 = new Set(
  'DZ,AO,BJ,BF,BI,BW,CV,CM,CF,TD,KM,CG,CD,CI,DJ,EG,GQ,ER,SZ,ET,GA,GM,GH,GN,GW,KE,LS,LR,LY,MG,MW,ML,MR,MU,MA,MZ,NA,NE,NG,RW,ST,SN,SC,SL,SO,ZA,SS,SD,TZ,TG,TN,UG,ZM,ZW'.split(
    ',',
  ),
);
const africaEur = [];
const africaMyrFallback = [];
for (const id of [...ids].sort((a, b) => a - b)) {
  const iso2 = iso2ById[id];
  if (!iso2 || !AFRICA_ISO2.has(iso2)) continue;
  const sym = ccyById[id];
  if (sym === 'EUR') africaEur.push(`${id} ${names[id] || iso2}`);
  if (!euSet.has(id)) africaMyrFallback.push(`${id} ${names[id] || iso2} → ${sym || '?'}`);
}
console.log('\nAfrica markets:', africaEur.length + africaMyrFallback.length);
if (africaEur.length) {
  console.error('Africa mapped to EUR:', africaEur.join('; '));
  process.exit(1);
}
if (africaMyrFallback.length) {
  console.log(
    'Africa outside EU_REG (use homeGeneric*Meta, not MYR):',
    africaMyrFallback.join('; '),
  );
}
console.log('Audit OK');
