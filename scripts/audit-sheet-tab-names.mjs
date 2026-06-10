#!/usr/bin/env node
/**
 * Audit: for each overview "Yes" market, does the app's expected tab name still resolve via gviz?
 * Tries legacy Title Case (discover-new-sheets titleTab) vs slug-as-tab vs common variants.
 */
import fs from 'fs';

const SHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';

const SLUG_TAB = {
  hongkong: 'hong_kong',
  'south korea': 'South Korea',
  'timor-leste': 'Timor-Leste',
  'sri lanka': 'Sri Lanka',
  'saudi arabia': 'Saudi Arabia',
  'costa rica': 'Costa Rica',
  'new zealand': 'New Zealand',
  usa: 'USA',
  uk: 'UK',
  uae: 'UAE',
  czechia: 'Czechia',
  'trinidad and tobago': 'Trinidad and Tobago',
  'bosnia and herzegovina': 'Bosnia and Herzegovina',
  'north macedonia': 'North Macedonia',
  'south africa': 'South Africa',
  'papua new guinea': 'Papua New Guinea',
  'solomon islands': 'Solomon Islands',
  'marshall islands': 'Marshall Islands',
  'sao tome and principe': 'Sao Tome and Principe',
  'sierra leone': 'Sierra Leone',
  'south sudan': 'South Sudan',
  'guinea-bissau': 'Guinea-Bissau',
  'central african republic': 'Central African Republic',
  'equatorial guinea': 'Equatorial Guinea',
  'dominican republic': 'Dominican Republic',
  'el salvador': 'El Salvador',
  'burkina faso': 'Burkina Faso',
  'saint lucia': 'Saint Lucia',
  'saint vincent and the grenadines': 'Saint Vincent and the Grenadines',
  'antigua and barbuda': 'Antigua and Barbuda',
  'saint kitts and nevis': 'Saint Kitts and Nevis',
  'san marino': 'San Marino',
};

function titleTab(slug) {
  if (SLUG_TAB[slug] !== undefined) return SLUG_TAB[slug];
  return slug.split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

async function probe(tab) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return { kind: 'http', status: res.status };
    const h = ((await res.text()).split(/\r?\n/)[0] || '').toLowerCase();
    if (h.includes('group') && h.includes('market')) return { kind: 'registry' };
    if (h.includes('date') && (h.includes('regular') || h.includes('provider') || h.includes('entry'))) {
      return { kind: 'fuel' };
    }
    return { kind: 'other', head: h.slice(0, 80) };
  } catch (e) {
    return { kind: 'error', msg: String(e.message || e) };
  }
}

function parseOverview(path) {
  return fs
    .readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const m = line.match(/^"([^"]*)","([^"]*)","([^"]*)","([^"]*)"/);
      if (!m) return null;
      return { group: m[1], market: m[2].trim().toLowerCase(), live: m[4] };
    })
    .filter(Boolean);
}

async function resolveTab(slug) {
  const underscore = slug.replace(/-/g, '_').replace(/\s+/g, '_');
  const candidates = [
    underscore,
    titleTab(slug),
    slug,
    slug.replace(/-/g, ' '),
  ];
  const seen = new Set();
  for (const tab of candidates) {
    if (!tab || seen.has(tab)) continue;
    seen.add(tab);
    const r = await probe(tab);
    if (r.kind === 'fuel') return { tab, via: tab === titleTab(slug) ? 'legacy' : 'alt', probe: r };
  }
  return { tab: null, via: null, tried: [...seen] };
}

async function main() {
  const overviewPath = process.argv[2] || '/tmp/overview.csv';
  const rows = parseOverview(overviewPath);
  const yes = rows.filter((r) => /^yes$/i.test(r.live));

  const broken = [];
  const renamed = [];
  let ok = 0;

  const CONC = 12;
  for (let i = 0; i < yes.length; i += CONC) {
    const chunk = yes.slice(i, i + CONC);
    await Promise.all(
      chunk.map(async (r) => {
        const legacy = titleTab(r.market);
        const legacyProbe = await probe(legacy);
        if (legacyProbe.kind === 'fuel') {
          ok += 1;
          return;
        }
        const resolved = await resolveTab(r.market);
        if (resolved.tab) {
          renamed.push({
            market: r.market,
            legacy,
            legacyResult: legacyProbe.kind,
            resolvedTab: resolved.tab,
            via: resolved.via,
          });
        } else {
          broken.push({
            market: r.market,
            legacy,
            legacyResult: legacyProbe.kind,
            tried: resolved.tried,
          });
        }
      }),
    );
  }

  console.log(JSON.stringify({
    yesCount: yes.length,
    okLegacy: ok,
    renamed: renamed.length,
    broken: broken.length,
    renamedSample: renamed.slice(0, 20),
    broken,
  }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
