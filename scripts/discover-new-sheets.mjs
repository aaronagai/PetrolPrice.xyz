#!/usr/bin/env node
/**
 * Discover overview "Yes" markets with live gviz fuel tabs not yet in home-bundle SHEETS.
 * Outputs JSON to stdout: { add: [{ tab, iso, name, marketSlug, format }], skip: [...] }
 */
import fs from 'fs';

const SHEET_ID = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';

const CURRENT_TABS = new Set([
  'Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaijan', 'Bahamas',
  'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bhutan', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil',
  'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cambodia', 'Cameroon', 'Canada', 'Central African Republic', 'Chad', 'Chile', 'China', 'Colombia',
  'Comoros', 'Costa Rica', 'Croatia', 'Cuba', 'Cyprus', 'Czechia', 'Denmark', 'Djibouti', 'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt',
  'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia', 'Fiji', 'Finland', 'France', 'Gabon', 'Gambia', 'Georgia',
  'Germany', 'Ghana', 'Greece', 'Grenada', 'Guatemala', 'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Hong Kong', 'Hungary',
  'Iceland', 'India', 'Indonesia', 'Iran', 'Iraq', 'Ireland', 'Israel', 'Italy', 'Jamaica', 'Japan', 'Jordan', 'Kazakhstan',
  'Kenya', 'Kiribati', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania',
  'Luxembourg', 'Macau', 'Madagascar', 'Malawi', 'Maldives', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico', 'Micronesia',
  'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique', 'Myanmar', 'Namibia', 'Nauru', 'Nepal', 'Netherlands', 'New Zealand',
  'Nicaragua', 'Niger', 'Nigeria', 'North Macedonia', 'Norway', 'Oman', 'overview', 'Pakistan', 'Palau', 'Panama', 'Papua New Guinea', 'Paraguay',
  'Peru', 'Philippines', 'Poland', 'Portugal', 'Qatar', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'Samoa',
  'San Marino', 'Sao Tome and Principe', 'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia',
  'South Africa', 'South Korea', 'South Sudan', 'Spain', 'Sri Lanka', 'Sudan', 'Suriname', 'Sweden', 'Switzerland', 'Syria', 'Taiwan', 'Tajikistan',
  'Tanzania', 'Thailand', 'Timor-Leste', 'Togo', 'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Turkmenistan', 'Tuvalu', 'UAE', 'Uganda',
  'UK', 'Ukraine', 'Uruguay', 'USA', 'Uzbekistan', 'Vanuatu', 'Vatican', 'Venezuela', 'Vietnam', 'Yemen', 'Zambia', 'Zimbabwe',
]);

/** overview `market` slug → workbook tab when not `slug` with underscores; `null` = skip. */
const SLUG_TAB = {
  malaysia: null,
  hongkong: 'hong_kong',
  'north korea': null,
  // Overview `live=Skip`; no gviz Palestine fuel tab (gviz falls back to overview).
  palestine: null,
  usa: 'USA',
  uk: 'UK',
  uae: 'UAE',
};

/** ISO 3166-1 numeric — overview slug → id */
const SLUG_ISO = {
  malaysia: 458,
  macau: 446,
  syria: 760,
  palestine: 275,
  turkey: 792,
  cyprus: 196,
  armenia: 51,
  azerbaijan: 31,
  georgia: 268,
  belize: 84,
  'el salvador': 222,
  honduras: 340,
  nicaragua: 558,
  cuba: 192,
  jamaica: 388,
  haiti: 332,
  'dominican republic': 214,
  'trinidad and tobago': 780,
  barbados: 52,
  bahamas: 44,
  'saint lucia': 662,
  grenada: 308,
  'saint vincent and the grenadines': 670,
  'antigua and barbuda': 28,
  dominica: 212,
  'saint kitts and nevis': 659,
  iceland: 352,
  romania: 642,
  greece: 300,
  ukraine: 804,
  russia: 643,
  luxembourg: 442,
  malta: 470,
  slovakia: 703,
  slovenia: 705,
  croatia: 191,
  'bosnia and herzegovina': 70,
  serbia: 688,
  montenegro: 499,
  'north macedonia': 807,
  albania: 8,
  bulgaria: 100,
  estonia: 233,
  latvia: 428,
  lithuania: 440,
  moldova: 498,
  belarus: 112,
  monaco: 492,
  liechtenstein: 438,
  andorra: 20,
  'san marino': 674,
  vatican: 336,
  brazil: 76,
  argentina: 32,
  chile: 152,
  colombia: 170,
  peru: 604,
  uruguay: 858,
  paraguay: 600,
  venezuela: 862,
  ecuador: 218,
  bolivia: 68,
  guyana: 328,
  suriname: 740,
  'south africa': 710,
  nigeria: 566,
  kenya: 404,
  egypt: 818,
  morocco: 504,
  tunisia: 788,
  ghana: 288,
  ethiopia: 231,
  tanzania: 834,
  algeria: 12,
  angola: 24,
  benin: 204,
  botswana: 72,
  'burkina faso': 854,
  burundi: 108,
  cameroon: 120,
  'central african republic': 140,
  chad: 148,
  comoros: 174,
  djibouti: 262,
  'equatorial guinea': 226,
  eritrea: 232,
  eswatini: 748,
  gabon: 266,
  gambia: 270,
  guinea: 324,
  'guinea-bissau': 624,
  lesotho: 426,
  liberia: 430,
  libya: 434,
  madagascar: 450,
  malawi: 454,
  mali: 466,
  mauritania: 478,
  mauritius: 480,
  mozambique: 508,
  namibia: 516,
  niger: 562,
  rwanda: 646,
  'sao tome and principe': 678,
  senegal: 686,
  seychelles: 690,
  'sierra leone': 694,
  somalia: 706,
  'south sudan': 728,
  sudan: 729,
  togo: 768,
  uganda: 800,
  zambia: 894,
  zimbabwe: 716,
  'papua new guinea': 598,
  vanuatu: 548,
  'solomon islands': 90,
  kiribati: 296,
  micronesia: 583,
  'marshall islands': 584,
  palau: 585,
  nauru: 520,
  tuvalu: 798,
};

/** Workbook tab name for an overview `market` slug (underscore form). */
function titleTab(slug) {
  if (SLUG_TAB[slug] === null) return null;
  if (SLUG_TAB[slug] !== undefined) return SLUG_TAB[slug];
  return String(slug).trim().toLowerCase().replace(/-/g, '_').replace(/\s+/g, '_');
}

function displayName(slug) {
  const special = {
    usa: 'United States',
    uk: 'United Kingdom',
    uae: 'United Arab Emirates',
    'south korea': 'South Korea',
    'north korea': 'North Korea',
    'hong kong': 'Hong Kong',
    'costa rica': 'Costa Rica',
    'new zealand': 'New Zealand',
    'sri lanka': 'Sri Lanka',
    'saudi arabia': 'Saudi Arabia',
    'timor-leste': 'Timor-Leste',
    macau: 'Macau',
    russia: 'Russia',
    'bosnia and herzegovina': 'Bosnia and Herzegovina',
    'north macedonia': 'North Macedonia',
    'south africa': 'South Africa',
    'papua new guinea': 'Papua New Guinea',
    'trinidad and tobago': 'Trinidad and Tobago',
    'dominican republic': 'Dominican Republic',
    'el salvador': 'El Salvador',
    'burkina faso': 'Burkina Faso',
    'guinea-bissau': 'Guinea-Bissau',
    'sao tome and principe': 'Sao Tome and Principe',
    'sierra leone': 'Sierra Leone',
    'south sudan': 'South Sudan',
    'central african republic': 'Central African Republic',
    'equatorial guinea': 'Equatorial Guinea',
    'solomon islands': 'Solomon Islands',
    'marshall islands': 'Marshall Islands',
    'saint lucia': 'Saint Lucia',
    'saint vincent and the grenadines': 'Saint Vincent and the Grenadines',
    'antigua and barbuda': 'Antigua and Barbuda',
    'saint kitts and nevis': 'Saint Kitts and Nevis',
    'san marino': 'San Marino',
  };
  if (special[slug]) return special[slug];
  return titleTab(slug);
}

async function probeTab(tab) {
  if (!tab) return { ok: false, reason: 'no-tab' };
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return { ok: false, reason: `http-${res.status}` };
  const text = (await res.text()).trim();
  if (text.length < 40) return { ok: false, reason: 'short' };
  const head = text.split(/\r?\n/)[0].toLowerCase();
  if (head.includes('group') && head.includes('market')) return { ok: false, reason: 'meta-registry' };
  if (head.includes('regular') && head.includes('premium')) {
    const fmt = head.includes('zone') || head.includes('state') || head.includes('province') ? 'zoned_reg' : 'eu_reg';
    return { ok: true, format: fmt, head };
  }
  if (head.includes('entry') || head.includes('ron')) return { ok: true, format: 'standard', head };
  return { ok: false, reason: 'unknown-cols', head };
}

function parseOverview(path) {
  const text = fs.readFileSync(path, 'utf8');
  return text.split(/\r?\n/).slice(1).map((l) => {
    const m = l.match(/^"([^"]*)","([^"]*)","([^"]*)","([^"]*)"/);
    if (!m) return null;
    return { group: m[1], market: m[2].trim().toLowerCase(), live: m[4] };
  }).filter(Boolean);
}

async function main() {
  const overviewPath = process.argv[2] || '/tmp/overview.csv';
  const rows = parseOverview(overviewPath);
  const yes = rows.filter((r) => /^yes$/i.test(r.live));
  const add = [];
  const skip = [];

  for (const r of yes) {
    const tab = titleTab(r.market);
    if (tab === null) {
      skip.push({ market: r.market, reason: 'explicit-skip-slug' });
      continue;
    }
    if (CURRENT_TABS.has(tab)) continue;
    const iso = SLUG_ISO[r.market];
    if (!iso) {
      skip.push({ market: r.market, tab, reason: 'no-iso-mapping' });
      continue;
    }
    const pr = await probeTab(tab);
    if (!pr.ok) {
      // try alternate tab spellings
      const alt = tab.replace(/ And /g, ' and ');
      const pr2 = alt !== tab ? await probeTab(alt) : pr;
      if (!pr2.ok) {
        skip.push({ market: r.market, tab, reason: pr.reason || pr2.reason, head: pr.head });
        continue;
      }
      Object.assign(pr, pr2);
    }
    add.push({
      tab: pr.ok && tab.includes(' And ') ? tab.replace(/ And /g, ' and ') : tab,
      iso,
      name: displayName(r.market),
      marketSlug: r.market,
      format: pr.format || 'eu_reg',
    });
  }

  add.sort((a, b) => a.tab.localeCompare(b.tab));
  console.log(JSON.stringify({ add, skip, counts: { add: add.length, skip: skip.length } }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
