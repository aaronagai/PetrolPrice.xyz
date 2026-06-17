import { kvReady, kvSet } from '../_lib/kv-rest.js';
import { kvGetBundle, kvSetBundle } from '../_lib/bundle-kv.js';
import { fetchDashboardBundlePayload } from '../_lib/bundle-fetch.js';
import { bundleSheetQuality, isBundleServeable, isUsableSheetCsv } from '../_lib/bundle-quality.js';

export const config = {
  runtime: 'nodejs',
  // Full Sheets fan-out takes ~15-25s; the Hobby default duration would kill it mid-run.
  maxDuration: 60,
};

// Mirrors SHEETS list in api/home-bundle.js
const SHEETS = [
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
  'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Azerbaijan', 'Bahamas', 'Barbados', 'Belarus', 'Belize', 'Benin', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cabo Verde', 'Cameroon', 'Central African Republic', 'Chad', 'Chile', 'Colombia', 'Comoros', 'Croatia', "Côte d'Ivoire", 'Cuba', 'Cyprus', 'Democratic Republic of the Congo', 'Djibouti', 'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia', 'Gabon', 'Gambia', 'Georgia', 'Ghana', 'Greece', 'Grenada', 'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Iceland', 'Jamaica', 'Kenya', 'Kiribati', 'Latvia', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Macau', 'Madagascar', 'Malawi', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Micronesia', 'Moldova', 'Monaco', 'Montenegro', 'Morocco', 'Mozambique', 'Namibia', 'Nauru', 'Nicaragua', 'Niger', 'Nigeria', 'North Macedonia', 'Palau', 'Papua New Guinea', 'Paraguay', 'Peru', 'Republic of the Congo', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'San Marino', 'Sao Tome and Principe', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Sudan', 'Sudan', 'Suriname', 'Syria', 'Tanzania', 'Togo', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Tuvalu', 'Uganda', 'Ukraine', 'Uruguay', 'Vanuatu', 'Vatican', 'Venezuela', 'Zambia', 'Zimbabwe',
  'overview',
];

const COUNTRY_REFRESH_MINUTES = {
  default: 60,
  458: 15,
  702: 15,
};

const COUNTRY_SHEET_TAB = {
  702: 'Singapore',
  156: 'China',
  158: 'Taiwan',
  392: 'Japan',
  410: 'South Korea',
  344: 'Hong Kong',
  96: 'Brunei',
  360: 'Indonesia',
  764: 'Thailand',
  608: 'Philippines',
  704: 'Vietnam',
  626: 'Timor-Leste',
  376: 'Israel',
  400: 'Jordan',
  422: 'Lebanon',
  368: 'Iraq',
  364: 'Iran',
  887: 'Yemen',
  840: 'USA',
  124: 'Canada',
  484: 'Mexico',
  320: 'Guatemala',
  188: 'Costa Rica',
  591: 'Panama',
  801: 'Australia',
  826: 'UK',
  372: 'Ireland',
  250: 'France',
  276: 'Germany',
  528: 'Netherlands',
  56: 'Belgium',
  756: 'Switzerland',
  40: 'Austria',
  380: 'Italy',
  724: 'Spain',
  620: 'Portugal',
  554: 'New Zealand',
  242: 'Fiji',
  882: 'Samoa',
  776: 'Tonga',
  208: 'Denmark',
  578: 'Norway',
  752: 'Sweden',
  246: 'Finland',
  616: 'Poland',
  203: 'Czechia',
  348: 'Hungary',
  116: 'Cambodia',
  418: 'Laos',
  104: 'Myanmar',
  356: 'India',
  496: 'Mongolia',
  586: 'Pakistan',
  50: 'Bangladesh',
  144: 'Sri Lanka',
  524: 'Nepal',
  64: 'Bhutan',
  462: 'Maldives',
  4: 'Afghanistan',
  398: 'Kazakhstan',
  860: 'Uzbekistan',
  417: 'Kyrgyzstan',
  762: 'Tajikistan',
  795: 'Turkmenistan',
  784: 'UAE',
  682: 'Saudi Arabia',
  634: 'Qatar',
  414: 'Kuwait',
  48: 'Bahrain',
  512: 'Oman',
  8: 'Albania',
  12: 'Algeria',
  20: 'Andorra',
  24: 'Angola',
  28: 'Antigua and Barbuda',
  32: 'Argentina',
  51: 'Armenia',
  31: 'Azerbaijan',
  44: 'Bahamas',
  52: 'Barbados',
  112: 'Belarus',
  84: 'Belize',
  204: 'Benin',
  68: 'Bolivia',
  70: 'Bosnia and Herzegovina',
  72: 'Botswana',
  76: 'Brazil',
  100: 'Bulgaria',
  854: 'Burkina Faso',
  108: 'Burundi',
  132: 'cabo_verde',
  120: 'Cameroon',
  140: 'Central African Republic',
  148: 'Chad',
  152: 'Chile',
  170: 'Colombia',
  174: 'Comoros',
  191: 'Croatia',
  384: 'ivory_coast',
  192: 'Cuba',
  196: 'Cyprus',
  180: 'drc',
  262: 'Djibouti',
  212: 'Dominica',
  214: 'Dominican Republic',
  218: 'Ecuador',
  818: 'Egypt',
  222: 'El Salvador',
  226: 'Equatorial Guinea',
  232: 'Eritrea',
  233: 'Estonia',
  748: 'Eswatini',
  231: 'Ethiopia',
  266: 'Gabon',
  270: 'Gambia',
  268: 'Georgia',
  288: 'Ghana',
  300: 'Greece',
  308: 'Grenada',
  324: 'Guinea',
  624: 'Guinea-Bissau',
  328: 'Guyana',
  332: 'Haiti',
  340: 'Honduras',
  352: 'Iceland',
  388: 'Jamaica',
  404: 'Kenya',
  296: 'Kiribati',
  428: 'Latvia',
  426: 'Lesotho',
  430: 'Liberia',
  434: 'Libya',
  438: 'Liechtenstein',
  440: 'Lithuania',
  442: 'Luxembourg',
  446: 'Macau',
  450: 'Madagascar',
  454: 'Malawi',
  466: 'Mali',
  470: 'Malta',
  584: 'Marshall Islands',
  478: 'Mauritania',
  480: 'Mauritius',
  583: 'Micronesia',
  498: 'Moldova',
  492: 'Monaco',
  499: 'Montenegro',
  504: 'Morocco',
  508: 'Mozambique',
  516: 'Namibia',
  520: 'Nauru',
  558: 'Nicaragua',
  562: 'Niger',
  566: 'Nigeria',
  807: 'North Macedonia',
  585: 'Palau',
  598: 'Papua New Guinea',
  600: 'Paraguay',
  604: 'Peru',
  178: 'republic_of_congo',
  642: 'Romania',
  643: 'Russia',
  646: 'Rwanda',
  659: 'Saint Kitts and Nevis',
  662: 'Saint Lucia',
  670: 'Saint Vincent and the Grenadines',
  674: 'San Marino',
  678: 'Sao Tome and Principe',
  686: 'Senegal',
  688: 'Serbia',
  690: 'Seychelles',
  694: 'Sierra Leone',
  703: 'Slovakia',
  705: 'Slovenia',
  90: 'Solomon Islands',
  706: 'Somalia',
  710: 'South Africa',
  728: 'South Sudan',
  729: 'Sudan',
  740: 'Suriname',
  760: 'Syria',
  834: 'Tanzania',
  768: 'Togo',
  780: 'Trinidad and Tobago',
  788: 'Tunisia',
  792: 'Turkey',
  798: 'Tuvalu',
  800: 'Uganda',
  804: 'Ukraine',
  858: 'Uruguay',
  548: 'Vanuatu',
  336: 'Vatican',
  862: 'Venezuela',
  894: 'Zambia',
  716: 'Zimbabwe',
};

/**
 * Node-style (req, res) handler: the previous web-style `handler(req)` crashed
 * on this runtime (`req.headers.get` is not a function → FUNCTION_INVOCATION_FAILED),
 * so the scheduled refresh never ran and KV stayed empty.
 *
 * Vercel cron invokes this with `Authorization: Bearer ${CRON_SECRET}`;
 * `x-cron-secret` is kept for manual triggering.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const expected = process.env.CRON_SECRET;
  const bearer = req.headers['authorization'] || '';
  const legacy = req.headers['x-cron-secret'] || req.headers['cron_secret'] || '';
  if (!expected || (bearer !== `Bearer ${expected}` && legacy !== expected)) {
    res.status(401).json({ error: 'Unauthorized cron invocation' });
    return;
  }

  const startedAt = Date.now();
  try {
    const bundle = await fetchDashboardBundlePayload(SHEETS);
    const quality = bundleSheetQuality(bundle, SHEETS);

    if (!isBundleServeable(bundle, SHEETS)) {
      const tookMs = Date.now() - startedAt;
      res.status(502).json({
        ok: false,
        tookMs,
        error: 'Bundle quality check failed; KV not updated',
        filled: quality.filled,
        total: quality.total,
        emptyTabs: quality.emptyTabs,
      });
      return;
    }

    // Short TTL so `prices:all` lapses between daily cron runs; the next
    // home-bundle request then serves `prices:all:last` instantly and rebuilds
    // the fresh bundle in the background (~every 3h via traffic). This lets
    // intraday sheet edits surface the same day instead of waiting for 06:00 UTC.
    const ttlSecondsDefault = 3 * 60 * 60;
    const storedBytes = await kvSetBundle('prices:all', bundle, { ex: ttlSecondsDefault });
    await kvSetBundle('prices:all:last', bundle);
    const kvVerified = Boolean(await kvGetBundle('prices:all'));

    const perCountry = [];
    for (const [idStr, tab] of Object.entries(COUNTRY_SHEET_TAB)) {
      const countryId = Number(idStr);
      const csv = bundle.sheets[tab] || '';
      if (countryId !== 458 && !isUsableSheetCsv(csv)) continue;
      const minutes =
        COUNTRY_REFRESH_MINUTES[idStr] ||
        COUNTRY_REFRESH_MINUTES[countryId] ||
        COUNTRY_REFRESH_MINUTES.default ||
        60;
      const ttlSeconds = Math.max(5 * 60, minutes * 60);
      const key = `prices:${countryId}`;
      const payload =
        countryId === 458
          ? { countryId, source: 'my-api', json: bundle.my || '' }
          : { countryId, source: 'sheet', sheet: tab, csv };
      perCountry.push(
        (async () => {
          await kvSet(key, payload, { ex: ttlSeconds });
          await kvSet(`${key}:last`, payload);
        })(),
      );
    }

    await Promise.all(perCountry);

    const tookMs = Date.now() - startedAt;
    res.status(200).json({
      ok: true,
      tookMs,
      sheetsCount: SHEETS.length,
      filled: quality.filled,
      countriesCached: perCountry.length,
      kvConfigured: kvReady(),
      kvVerified,
      storedBytes,
    });
  } catch (err) {
    const tookMs = Date.now() - startedAt;
    res.status(500).json({
      ok: false,
      tookMs,
      error: err && err.message ? String(err.message) : String(err),
    });
  }
}
