#!/usr/bin/env node
/** One-off: list published gviz workbook tab names vs api/home-bundle SHEETS. */
const SHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';

const KNOWN_SHEETS = new Set([
  'Singapore', 'China', 'Taiwan', 'Japan', 'South Korea', 'Hong Kong',
  'Brunei', 'Thailand', 'Philippines', 'Cambodia', 'Laos', 'Myanmar',
  'Vietnam', 'Indonesia', 'India', 'Mongolia', 'Pakistan', 'Bangladesh',
  'Sri Lanka', 'Nepal', 'Bhutan', 'Maldives', 'Afghanistan', 'Kazakhstan',
  'Uzbekistan', 'Kyrgyzstan', 'Tajikistan', 'Turkmenistan',
  'UAE', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman',
  'Timor-Leste', 'Israel', 'Jordan', 'Lebanon', 'Iraq', 'Iran', 'Yemen',
  'USA', 'Canada', 'Mexico',
  'Guatemala', 'Costa Rica', 'Panama',
  'Australia',
  'UK', 'Ireland', 'France', 'Germany', 'Netherlands', 'Belgium', 'Switzerland',
  'Austria', 'Italy', 'Spain', 'Portugal',
  'New Zealand', 'Fiji', 'Samoa', 'Tonga',
  'Denmark', 'Norway', 'Sweden', 'Finland', 'Poland', 'Czechia', 'Hungary',
  'overview', 'Overview', 'Currency', 'Overviews', 'Planning',
]);

const SKIP_PATTERNS = [
  /^template/i, /^copy of/i, /^sheet\d*$/i, /^untitled/i,
];

async function fetchEditHtml() {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;
  const res = await fetch(url, { headers: { 'User-Agent': 'petrolprice-tab-discovery/1' } });
  if (!res.ok) throw new Error(`edit fetch ${res.status}`);
  return res.text();
}

function parseTabsFromHtml(html) {
  const tabs = new Set();
  // Modern embed: "name":"TabName"
  for (const m of html.matchAll(/"name":"((?:\\.|[^"\\])*)"/g)) {
    const name = m[1].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    if (name.length > 0 && name.length < 80) tabs.add(name);
  }
  // Alternate: sheet names in bootstrap
  for (const m of html.matchAll(/"title":"((?:\\.|[^"\\])*)"/g)) {
    const name = m[1].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    if (name.length > 0 && name.length < 80 && !/^gid\d+$/i.test(name)) tabs.add(name);
  }
  return [...tabs].sort();
}

async function probeGviz(sheet) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheet)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) return { ok: false, status: res.status };
  const text = (await res.text()).slice(0, 500);
  const ok = text.length > 20 && !text.includes('#REF!') && (text.includes('fuel') || text.includes('Fuel') || text.includes('date') || text.includes('Date') || text.split('\n').length >= 2);
  return { ok, preview: text.split('\n')[0]?.slice(0, 120) };
}

async function main() {
  let workbookTabs = [];
  try {
    const html = await fetchEditHtml();
    workbookTabs = parseTabsFromHtml(html);
    console.log(`Parsed ${workbookTabs.length} tab names from edit HTML\n`);
  } catch (e) {
    console.warn('HTML parse failed:', e.message);
  }

  const meta = ['overview', 'Overview', 'Currency', 'Overviews', 'Planning'];
  const marketFromHtml = workbookTabs.filter((t) => !meta.includes(t) && !SKIP_PATTERNS.some((p) => p.test(t)));

  const missingFromKnown = marketFromHtml.filter((t) => !KNOWN_SHEETS.has(t));
  const extraInKnown = [...KNOWN_SHEETS].filter((t) => !meta.includes(t) && !SKIP_PATTERNS.some((p) => p.test(t)) && workbookTabs.length && !workbookTabs.includes(t));

  console.log('=== In workbook, NOT in app SHEETS ===');
  for (const t of missingFromKnown) console.log('  +', t);
  if (!missingFromKnown.length) console.log('  (none from HTML parse)');

  console.log('\n=== In app SHEETS, NOT in workbook HTML ===');
  for (const t of extraInKnown.sort()) console.log('  -', t);

  // Brute-probe common new-market names if HTML parse is thin
  const CANDIDATES = [
    'Malaysia', 'Singapore', 'Greece', 'Turkey', 'Romania', 'Bulgaria', 'Croatia',
    'Slovakia', 'Slovenia', 'Estonia', 'Latvia', 'Lithuania', 'Iceland', 'Luxembourg',
    'Malta', 'Cyprus', 'Serbia', 'Ukraine', 'Russia', 'Belarus', 'Moldova',
    'Argentina', 'Brazil', 'Chile', 'Colombia', 'Peru', 'Ecuador', 'Venezuela',
    'South Africa', 'Nigeria', 'Kenya', 'Egypt', 'Morocco', 'Algeria', 'Tunisia',
    'Syria', 'Palestine', 'Cyprus', 'Macau', 'North Korea',
    'Planning', 'Currency', 'Template', 'TEMPLATE', 'overview',
  ];
  const toProbe = [...new Set([...missingFromKnown, ...CANDIDATES])].filter((t) => !KNOWN_SHEETS.has(t) || missingFromKnown.includes(t));
  console.log('\n=== Gviz probe (candidates + missing) ===');
  for (const sheet of toProbe.slice(0, 40)) {
    const r = await probeGviz(sheet);
    if (r.ok) console.log(`  OK  ${sheet}  |  ${r.preview || ''}`);
    else console.log(`  --  ${sheet}  (${r.status || 'no data'})`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
