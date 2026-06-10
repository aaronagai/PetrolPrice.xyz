#!/usr/bin/env node
/**
 * Simulates homeBuildWorkerParseJobs bundle text resolution against live or fixture bundle.
 * Usage: node scripts/audit-home-worker-parse.mjs [bundle.json]
 */
import fs from 'fs';

const bundlePath = process.argv[2] || '/tmp/home-bundle.json';
if (!fs.existsSync(bundlePath)) {
  console.error('Missing bundle. Run: curl -sfL https://petrolprice.xyz/api/home-bundle -o /tmp/home-bundle.json');
  process.exit(1);
}
const bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));

const LEGACY_DISPLAY_TAB = {
  "côte d'ivoire": 'ivory_coast',
  'democratic republic of the congo': 'drc',
  'republic of the congo': 'republic_of_congo',
};

function underscoreSheetTabName(tab) {
  return String(tab || '')
    .trim()
    .toLowerCase()
    .replace(/-/g, '_')
    .replace(/\s+/g, '_');
}

function sheetTabFetchCandidates(tab) {
  const primary = String(tab || '').trim();
  const slug = underscoreSheetTabName(primary);
  const legacyKey = primary.toLowerCase();
  const legacyTab = LEGACY_DISPLAY_TAB[legacyKey];
  const out = [];
  const seen = new Set();
  for (const c of [legacyTab, primary, slug]) {
    if (c && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}

/** Reverse: given gviz tab from loader URL, candidate bundle keys to try. */
function bundleKeysForGvizTab(gvizTab, sheets) {
  const keys = sheetTabFetchCandidates(gvizTab);
  const out = [];
  const seen = new Set();
  for (const k of keys) {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  // Also try bundle keys whose fetch candidates include this gviz tab
  for (const bk of Object.keys(sheets || {})) {
    if (sheetTabFetchCandidates(bk).includes(gvizTab) && !seen.has(bk)) {
      seen.add(bk);
      out.push(bk);
    }
  }
  return out;
}

function parseConfig() {
  const src = fs.readFileSync('assets/config.js', 'utf8');
  const sid = src.match(/const SHEET_ID = '([^']+)'/);
  const block = src.match(/const COUNTRY_SHEET_TAB_BY_ID = Object\.freeze\(\{([\s\S]*?)\}\);/);
  const tabs = {};
  if (block) block[1].replace(/(\d+):\s*'([^']+)'/g, (_, id, t) => { tabs[+id] = t; });
  const url = {};
  src.replace(/const ([A-Z]{2})_SHEET_URL = `[^`]*sheet=([^`]+)`/g, (_, iso, sheet) => {
    url[`${iso.toLowerCase()}Rows`] = sheet;
  });
  return { SHEET_ID: sid ? sid[1] : '', COUNTRY_SHEET_TAB_BY_ID: tabs, legacySheetParam: url };
}

const cfg = parseConfig();
const SHEET_ID = cfg.SHEET_ID;
const COUNTRY_SHEET_TAB_BY_ID = cfg.COUNTRY_SHEET_TAB_BY_ID;

function homeDynSheetCacheKey(id) {
  return `sheet${id}Rows`;
}

function homeResolvedSheetUrl(preferred, tabName) {
  if (typeof preferred === 'string' && preferred.trim()) return preferred;
  if (SHEET_ID && tabName) {
    return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
  }
  return '';
}

function legacyUrl(key) {
  const map = {
    sgRows: cfg.SG_SHEET_URL,
    brRows: null,
    gbRows: cfg.GB_SHEET_URL,
  };
  return map[key] || null;
}

// Build loader list like getHomeCacheLoaders
const loaders = [];
loaders.push({ key: 'myRows' });
const legacyKeys = [
  'sgRows', 'cnRows', 'twRows', 'jpRows', 'krRows', 'hkRows', 'bnRows', 'thRows',
  'phRows', 'idRows', 'khRows', 'laRows', 'mmRows', 'vnRows', 'inRows', 'mnRows',
  'pkRows', 'bdRows', 'lkRows', 'npRows', 'btRows', 'mvRows', 'afRows', 'kzRows',
  'uzRows', 'kgRows', 'tjRows', 'tmRows', 'aeRows', 'saRows', 'qaRows', 'kwRows',
  'bhRows', 'omRows', 'tlRows', 'ilRows', 'joRows', 'lbRows', 'iqRows', 'irRows',
  'yeRows', 'usRows', 'caRows', 'mxRows', 'auRows', 'gtRows', 'crRows', 'paRows',
  'gbRows', 'ieRows', 'frRows', 'deRows', 'nlRows', 'beRows', 'chRows', 'atRows',
  'itRows', 'esRows', 'ptRows', 'dkRows', 'noRows', 'seRows', 'fiRows', 'plRows',
  'czRows', 'huRows', 'nzRows', 'fjRows', 'wsRows', 'toRows',
];
for (const key of legacyKeys) {
  const iso = key.replace('Rows', '');
  const tab = cfg.legacySheetParam[iso] || legacyUrl(key) || '';
  const sheetUrl = tab && SHEET_ID
    ? `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`
    : '';
  loaders.push({ key, sheetUrl });
}
for (const idStr of Object.keys(COUNTRY_SHEET_TAB_BY_ID)) {
  const id = +idStr;
  const tab = COUNTRY_SHEET_TAB_BY_ID[id];
  loaders.push({ key: homeDynSheetCacheKey(id), sheetUrl: homeResolvedSheetUrl(null, tab) });
}

function currentLookup(loader) {
  if (loader.key === 'myRows') {
    return typeof bundle.my === 'string' ? bundle.my : '';
  }
  const url = loader.sheetUrl || '';
  if (!url) return { text: '', reason: 'no-url' };
  let tab = '';
  try {
    tab = new URL(url).searchParams.get('sheet') || '';
  } catch (_) {}
  const text = tab && typeof bundle.sheets[tab] === 'string' ? bundle.sheets[tab] : '';
  return { text, tab, reason: text ? 'url-tab' : 'miss' };
}

function fixedLookup(loader) {
  if (loader.key === 'myRows') {
    return typeof bundle.my === 'string' ? bundle.my : '';
  }
  const url = loader.sheetUrl || '';
  if (!url) return '';
  let gvizTab = '';
  try {
    gvizTab = new URL(url).searchParams.get('sheet') || '';
  } catch (_) {}
  for (const bk of bundleKeysForGvizTab(gvizTab, bundle.sheets)) {
    const t = bundle.sheets[bk];
    if (typeof t === 'string' && t.length > 50) return t;
  }
  return '';
}

const misses = [];
const fixedMisses = [];
for (const loader of loaders) {
  const cur = currentLookup(loader);
  const text = typeof cur === 'string' ? cur : cur.text;
  const fixed = fixedLookup(loader);
  if (!text || text.length < 50) {
    misses.push({ key: loader.key, tab: cur.tab, reason: cur.reason });
  }
  if (!fixed || fixed.length < 50) {
    fixedMisses.push({ key: loader.key, gvizTab: (() => { try { return new URL(loader.sheetUrl).searchParams.get('sheet'); } catch { return ''; } })() });
  }
}

console.log(JSON.stringify({
  loaders: loaders.length,
  currentMiss: misses.length,
  fixedMiss: fixedMisses.length,
  currentMissSample: misses.slice(0, 25),
  fixedMissSample: fixedMisses.slice(0, 25),
  slugMissesCurrent: misses.filter((m) => m.tab && m.tab.includes('_')),
}, null, 2));
