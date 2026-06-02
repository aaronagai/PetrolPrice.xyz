/* Shared constants — loaded by index.html, terminal.html, dashboard.html */

/**
 * Primary product UI is `dashboard.html` (`/dashboard`). `/app` redirects there for old bookmarks.
 */

/**
 * Apple MapKit JS JWT (see https://developer.apple.com/documentation/mapkitjs/creating-a-maps-token).
 * Tokens expire (often ~30 minutes). For production, mint JWTs on your server and/or set
 * window.__MAPKIT_JWT at runtime. Leave empty to use OpenFreeMap (MapLibre) in terminal.html.
 */
const MAPKIT_JWT = '';

function getMapKitJwt() {
  try {
    if (typeof window !== 'undefined' && window.__MAPKIT_JWT) {
      const w = String(window.__MAPKIT_JWT).trim();
      if (w) return w;
    }
  } catch (_) {}
  return typeof MAPKIT_JWT === 'string' ? MAPKIT_JWT.trim() : '';
}

/** OpenFreeMap style for MapLibre GL (https://openfreemap.org/). Light: Positron. */
const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

/**
 * Dark / night basemap when `prefers-color-scheme: dark` (terminal, app, index maps).
 * Fork of OpenFreeMap `dark` with dark water and lighter land (see assets/openfreemap-dark-landwater.json).
 */
const OPENFREEMAP_STYLE_URL_DARK = 'assets/openfreemap-dark-landwater.json';

function getOpenFreeMapStyleUrl() {
  try {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      const d = typeof OPENFREEMAP_STYLE_URL_DARK === 'string' ? OPENFREEMAP_STYLE_URL_DARK.trim() : '';
      if (d) return d;
    }
  } catch (_) {}
  return typeof OPENFREEMAP_STYLE_URL === 'string' ? OPENFREEMAP_STYLE_URL : 'https://tiles.openfreemap.org/styles/positron';
}

const SHEET_ID   = '1lMorb5Fd_QWLZWQjae3DBWs4qqJr0_p0Px9Sk7M6VQ0';
const MY_API_URL = 'https://api.data.gov.my/data-catalogue/?id=fuelprice&sort=-date&limit=120';

/** Petrol price history charts: rows from this many days before the latest observation (~3 months). */
const CHART_HISTORY_LOOKBACK_DAYS = 90;
/** Dashboard country detail line chart: one year of history. */
const DASHBOARD_DETAIL_CHART_LOOKBACK_DAYS = 365;
/** Ignore sheet/API rows dated more than this many days beyond UTC “today” (typo / wrong-month guard). */
const SHEET_FUTURE_DATE_GRACE_DAYS = 14;
const SG_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Singapore`;
const CN_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=China`;
const TW_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Taiwan`;
const JP_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Japan`;
/** Google Sheet tab name is `South Korea` (national rows). */
const KR_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('South Korea')}`;
const BN_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Brunei`;
const TH_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Thailand`;
const PH_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Philippines`;
const KH_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Cambodia`;
const LA_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Laos`;
const MM_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Myanmar`;
const VN_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Vietnam`;
const ID_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Indonesia`;
/** India — tab `India`. Metro `date`+`city`+`ron92`+`diesel`, or `region`+`ron91`, or China-style national (normalized in utils). ISO 356. */
const IN_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=India`;
/** Mongolia — tab `Mongolia`. China-style or `a92`+`diesel`; single petrol grade is mirrored to RON92/95/98 in utils. ISO 496. */
const MN_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Mongolia`;
/** Pakistan — tab `Pakistan`. China-style or `ron92`+`diesel` only (missing grades filled from RON92 in utils). ISO 586. */
const PK_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Pakistan`;
/** Bangladesh — tab `Bangladesh` (`Date`, petrol + diesel columns; normalized in utils). ISO 50. */
const BD_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Bangladesh`;
/** Sri Lanka — tab `Sri Lanka`. ISO 144. */
const LK_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Sri Lanka')}`;
/** Nepal — tab `Nepal`. ISO 524. */
const NP_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Nepal`;
/** Bhutan — tab `Bhutan` (`date`, `ron91`, `diesel`; normalized like India national RON91). ISO 64. */
const BT_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Bhutan`;
/** Maldives — tab `Maldives` (`date`, `ron92`, `diesel`). ISO 462. */
const MV_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Maldives`;
/** Afghanistan — tab `Afghanistan` (`date`, `ron92`, `diesel`). ISO 4. */
const AF_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Afghanistan`;
/** Kazakhstan — tab `Kazakhstan` (`date`, `ai92`, `diesel`; `ai92` → `ron92` in utils). ISO 398. */
const KZ_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Kazakhstan`;
/** Uzbekistan — tab `Uzbekistan` (`date`, `ai92`, `diesel`). ISO 860. */
const UZ_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Uzbekistan`;
/** Kyrgyzstan — tab `Kyrgyzstan` (`date`, `ai92`, `diesel`). ISO 417. */
const KG_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Kyrgyzstan`;
/** Tajikistan — tab `Tajikistan` (`date`, `ai92`, `diesel`). ISO 762. */
const TJ_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Tajikistan`;
/** Turkmenistan — tab `Turkmenistan` (`date`, `ai92`, `ai95`, `diesel`). ISO 795. */
const TM_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Turkmenistan`;
/** UAE — tab `UAE` (`date`, `eplus_91`, `special_95`, `super_98`, `diesel`; columns → RON keys in utils). ISO 784. */
const AE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=UAE`;
/** Saudi Arabia — tab `Saudi Arabia` (`date`, `ron91`, `ron95`, `diesel`). ISO 682. */
const SA_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Saudi Arabia')}`;
/** Qatar — tab `Qatar` (`date`, `premium_91`, `super_95`, `diesel`). ISO 634. */
const QA_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Qatar`;
/** Kuwait — tab `Kuwait` (`date`, `premium_91`, `super_95`, `ultra_98`, `diesel`). ISO 414. */
const KW_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Kuwait`;
/** Bahrain — tab `Bahrain` (`date`, `regular_91`, `premium_95`, `super_98`, `diesel`). ISO 48. */
const BH_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Bahrain`;
/** Oman — tab `Oman` (`date`, `gasoline_m91`, `gasoline_m95`, `ultimax_98`, `diesel`). ISO 512. */
const OM_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Oman`;
/** Timor-Leste — tab `Timor-Leste` (`date`, `petrol`, `diesel`; USD/L). ISO 626. */
const TL_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Timor-Leste')}`;
/** Israel — tab `Israel` (`date`, `gasoline_95`). ISO 376. */
const IL_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Israel`;
/** Jordan — tab `Jordan` (`date`, `gasoline_90`, `gasoline_95`, `gasoline_98`, `diesel`). ISO 400. */
const JO_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Jordan`;
/** Lebanon — tab `Lebanon` (`date`, `gasoline_95`, `gasoline_98`, `diesel`). ISO 422. */
const LB_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Lebanon`;
/** Iraq — tab `Iraq` (`date`, `regular`, `premium_95`, `super_98`). ISO 368. */
const IQ_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Iraq`;
/** Iran — tab `Iran` (`date`, `gasoline_tier1`…`tier3`). ISO 364. */
const IR_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Iran`;
/** Yemen — tab `Yemen` (`date`, `gasoline`, `diesel`). ISO 887. */
const YE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Yemen`;
/** United States — tab `USA` (`date`, `state`, `regular`, `midgrade`, `premium`, `diesel`; sheet values are USD/gal → L in utils). ISO 840. */
const US_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=USA`;
/** Canada — tab `Canada` (`date`, `province`, `regular`, `premium`, `diesel`; CAD/L). ISO 124. */
const CA_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Canada`;
/** Mexico — tab `Mexico` (`date`, `state`, `regular`, `premium`, `diesel`; MXN/L). ISO 484. */
const MX_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Mexico`;
/** Guatemala — tab `Guatemala` (`date`, `entry`, `premium`, `diesel`; GTQ/L). ISO 320. */
const GT_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Guatemala`;
/** Costa Rica — tab `Costa Rica` (`date`, `entry`, `premium`, `diesel`; CRC/L). ISO 188. */
const CR_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Costa Rica')}`;
/** Panama — tab `Panama` (`date`, `entry`, `premium`, `diesel`; PAB/L). ISO 591. */
const PA_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Panama`;
/** Australia — tab `Australia` (`date`, `state`, `regular`, `premium`, `diesel`; AUD/L). ISO 801. */
const AU_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Australia`;
/** United Kingdom — tab `UK` (`date`, `regular`, `premium`, `diesel`; GBP/L). ISO 826. */
const GB_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=UK`;
/** Ireland — tab `Ireland` (`date`, `regular`, `diesel`; EUR/L). ISO 372. */
const IE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Ireland`;
/** France — tab `France` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 250. */
const FR_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=France`;
/** Germany — tab `Germany` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 276. */
const DE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Germany`;
/** Netherlands — tab `Netherlands` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 528. */
const NL_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Netherlands`;
/** Belgium — tab `Belgium` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 56. */
const BE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Belgium`;
/** Switzerland — tab `Switzerland` (`date`, `regular`, `premium`, `diesel`; CHF/L). ISO 756. */
const CH_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Switzerland`;
/** Austria — tab `Austria` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 40. */
const AT_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Austria`;
/** Italy — tab `Italy` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 380. */
const IT_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Italy`;
/** Spain — tab `Spain` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 724. */
const ES_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Spain`;
/** Portugal — tab `Portugal` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 620. */
const PT_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Portugal`;
/** New Zealand — tab `New Zealand` (`date`, `region`, `regular`, `premium`, `diesel`; NZD/L). ISO 554. */
const NZ_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('New Zealand')}`;
/** Fiji — tab `Fiji` (`date`, `regular`, `diesel`; FJD/L). ISO 242. */
const FJ_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Fiji`;
/** Samoa — tab `Samoa` (`date`, `regular`, `diesel`; WST/L). ISO 882. */
const WS_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Samoa`;
/** Tonga — tab `Tonga` (`date`, `regular`, `diesel`; TOP/L). ISO 776. */
const TO_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Tonga`;
/** Denmark — tab `Denmark` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 208. */
const DK_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Denmark`;
/** Norway — tab `Norway` (`date`, `regular`, `premium`, `diesel`; NOK/L). ISO 578. */
const NO_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Norway`;
/** Sweden — tab `Sweden` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 752. */
const SE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Sweden`;
/** Finland — tab `Finland` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 246. */
const FI_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Finland`;
/** Poland — tab `Poland` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 616. */
const PL_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Poland`;
/** Czechia — tab `Czechia` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 203. */
const CZ_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Czechia`;
/** Hungary — tab `Hungary` (`date`, `regular`, `premium`, `diesel`; EUR/L). ISO 348. */
const HU_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Hungary`;
/** US retail sheet prices are per gallon; divide by this to store USD/L for the app. */
const US_GALLON_LITERS = 3.785411784;
/** Google Sheet tab name is `Hong Kong` (per-row `date` + `provider` + price columns; same provider pattern as Singapore). */
const HK_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Hong Kong')}`;

/**
 * FX for app highlight USD mode. Tab **Currency**: row 1 = headers; one row per ISO code.
 * Columns: **`currency`** (or `code`) + **`to_usd`** (multiply local price/L → USD/L). Optional **`local_per_usd`**
 * (1 / value used as multiplier). Falls back to `USD_RATES` in this file if the tab is missing or a code is absent.
 */
const CURRENCY_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Currency`;

/**
 * Country overview copy + metrics (same workbook). Tab name must match `sheet=`.
 * Row 1 = headers only, then one data row per live country in `COUNTRIES`.
 *
 * **Recommended layout (8 columns)** — one row per country; headers use snake_case (or spaces → underscores in CSV):
 * | `country_name` | `oil_context` | `bopd` | `1p_reserves` | `ref_intake` | `export_value` | `import_value` | `status` |
 * - **`country_name`** — must match `COUNTRIES[].name` (case-insensitive), e.g. `Malaysia`, `Singapore`.
 * - **`oil_context`** — long overview paragraph only (not the country name; column A already identifies the country).
 *   Leave empty to keep the code fallback text for that country.
 * - **Metric cells** — plain values; fixed labels in the UI. Use `-` for no figure; if only one of BOPD / 1P is set, the other shows `-` when left blank.
 * - Optional aliases: `refinery_intake` or `refinery_capacity` instead of `ref_intake` (capacity uses label “Refinery Capacity”).
 * - **`country_id`** (optional) — numeric id instead of name if you prefer.
 *
 * **Legacy layout** — if none of `bopd`, `1p_reserves`, … are set, the parser still accepts `row1_left_k` / `row1_left_v` / … `row4_*`.
 *
 * If the sheet cannot be fetched, or a country has no in-code fallback and no usable sheet row, the UI uses
 * **`COUNTRY_OVERVIEW_UNAVAILABLE`**. When the sheet loads but a row is empty, the UI uses **`COUNTRY_OVERVIEW_FALLBACK`** for that country if defined.
 */
const OVERVIEW_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Overviews`;

/**
 * Shown when the Overviews sheet fails to load, has no row for this country, or the row has no usable cells.
 */
const COUNTRY_OVERVIEW_UNAVAILABLE = Object.freeze({
  oilContext: 'Unavailable',
  metricRows: [
    [['Metrics', 'Unavailable'], null],
  ],
});

/**
 * If set to a non-negative integer, use that CSV line as the header row.
 * Otherwise the parser auto-detects the header (handles preamble rows).
 */
const SHEET_CSV_HEADER_ROW_INDEX = null;

/** ISO numeric IDs of Southeast Asian countries shown on the map. */
const SEA = new Set([96, 104, 116, 360, 418, 458, 608, 626, 702, 704, 764]);

/**
 * Per-country refresh cadence in minutes for the backend KV pipeline.
 * This does not directly drive expiry in the browser, but documents and
 * mirrors the server-side config in `api/cron/refresh-prices.js`.
 *
 * Default: 60 minutes unless overridden.
 * High-frequency feeds:
 * - Malaysia (458) — 15 minutes
 * - Singapore (702) — 15 minutes
 */
const COUNTRY_REFRESH_MINUTES = Object.freeze({
  default: 60,
  458: 15,
  702: 15,
});

/** Live countries — sheet- or API-backed price feeds. */
const COUNTRIES = {
  /** Search / UI parent only: Australia group id for the country filter; not a map or data target. */
  36: { name: 'Australia', searchGroupOnly: true },
  458: { name: 'Malaysia' },
  702: { name: 'Singapore' },
  /** China — Google Sheet tab `China` (CNY/L, national rows). ISO numeric 156. */
  156: { name: 'China' },
  /** Taiwan — Google Sheet tab `Taiwan` (TWD/L, national rows). ISO numeric 158. */
  158: { name: 'Taiwan' },
  /** Japan — Google Sheet tab `Japan` (JPY/L, national rows). ISO numeric 392. */
  392: { name: 'Japan' },
  /** South Korea — Google Sheet tab `South Korea` (KRW/L, national rows). ISO numeric 410. */
  410: { name: 'South Korea' },
  /** Hong Kong — Google Sheet tab `Hong Kong` (HKD/L, per `provider` rows). ISO numeric 344. */
  344: { name: 'Hong Kong' },
  96:  { name: 'Brunei' },
  360: { name: 'Indonesia' },
  764: { name: 'Thailand' },
  608: { name: 'Philippines' },
  704: { name: 'Vietnam' },
  /** Timor-Leste — tab `Timor-Leste` (USD/L retail). ISO numeric 626. */
  626: { name: 'Timor-Leste' },
  /** Israel — tab `Israel` (ILS/L). ISO numeric 376. */
  376: { name: 'Israel' },
  /** Jordan — tab `Jordan` (JOD/L). ISO numeric 400. */
  400: { name: 'Jordan' },
  /** Lebanon — tab `Lebanon` (LBP/L). ISO numeric 422. */
  422: { name: 'Lebanon' },
  /** Iraq — tab `Iraq` (IQD/L). ISO numeric 368. */
  368: { name: 'Iraq' },
  /** Iran — tab `Iran` (IRR/L). ISO numeric 364. */
  364: { name: 'Iran' },
  /** Yemen — tab `Yemen` (YER/L). ISO numeric 887. */
  887: { name: 'Yemen' },
  /** United States — tab `USA` (USD/gal in sheet; stored as USD/L internally, shown as USD/gal). ISO numeric 840. */
  840: { name: 'United States' },
  /** Canada — tab `Canada` (CAD/L, per province). ISO numeric 124. */
  124: { name: 'Canada' },
  /** Mexico — tab `Mexico` (MXN/L, per state). ISO numeric 484. */
  484: { name: 'Mexico' },
  /** Guatemala — tab `Guatemala` (GTQ/L, national rows). ISO numeric 320. */
  320: { name: 'Guatemala' },
  /** Costa Rica — tab `Costa Rica` (CRC/L, national rows). ISO numeric 188. */
  188: { name: 'Costa Rica' },
  /** Panama — tab `Panama` (PAB/L, national rows). ISO numeric 591. */
  591: { name: 'Panama' },
  /** Australia — tab `Australia` (AUD/L, per state). ISO numeric 801. */
  801: { name: 'Australia' },
  /** United Kingdom — tab `UK` (GBP/L). ISO numeric 826. */
  826: { name: 'United Kingdom' },
  /** Ireland — tab `Ireland` (EUR/L). ISO numeric 372. */
  372: { name: 'Ireland' },
  /** France — tab `France` (EUR/L). ISO numeric 250. */
  250: { name: 'France' },
  /** Germany — tab `Germany` (EUR/L). ISO numeric 276. */
  276: { name: 'Germany' },
  /** Netherlands — tab `Netherlands` (EUR/L). ISO numeric 528. */
  528: { name: 'Netherlands' },
  /** Belgium — tab `Belgium` (EUR/L). ISO numeric 56. */
  56: { name: 'Belgium' },
  /** Switzerland — tab `Switzerland` (CHF/L). ISO numeric 756. */
  756: { name: 'Switzerland' },
  /** Austria — tab `Austria` (EUR/L). ISO numeric 40. */
  40: { name: 'Austria' },
  /** Italy — tab `Italy` (EUR/L). ISO numeric 380. */
  380: { name: 'Italy' },
  /** Spain — tab `Spain` (EUR/L). ISO numeric 724. */
  724: { name: 'Spain' },
  /** Portugal — tab `Portugal` (EUR/L). ISO numeric 620. */
  620: { name: 'Portugal' },
  /** New Zealand — tab `New Zealand` (NZD/L, per region). ISO numeric 554. */
  554: { name: 'New Zealand' },
  /** Fiji — tab `Fiji` (FJD/L). ISO numeric 242. */
  242: { name: 'Fiji' },
  /** Samoa — tab `Samoa` (WST/L). ISO numeric 882. */
  882: { name: 'Samoa' },
  /** Tonga — tab `Tonga` (TOP/L). ISO numeric 776. */
  776: { name: 'Tonga' },
  /** Denmark — tab `Denmark` (EUR/L). ISO numeric 208. */
  208: { name: 'Denmark' },
  /** Norway — tab `Norway` (NOK/L). ISO numeric 578. */
  578: { name: 'Norway' },
  /** Sweden — tab `Sweden` (EUR/L). ISO numeric 752. */
  752: { name: 'Sweden' },
  /** Finland — tab `Finland` (EUR/L). ISO numeric 246. */
  246: { name: 'Finland' },
  /** Poland — tab `Poland` (EUR/L). ISO numeric 616. */
  616: { name: 'Poland' },
  /** Czechia — tab `Czechia` (EUR/L). ISO numeric 203. */
  203: { name: 'Czechia' },
  /** Hungary — tab `Hungary` (EUR/L). ISO numeric 348. */
  348: { name: 'Hungary' },
  116: { name: 'Cambodia' },
  418: { name: 'Laos' },
  104: { name: 'Myanmar' },
  /** India — tab `India` (INR/L; regional `region` column or national rows). ISO numeric 356. */
  356: { name: 'India' },
  /** Mongolia — tab `Mongolia` (MNT/L, national rows). ISO numeric 496. */
  496: { name: 'Mongolia' },
  /** Pakistan — tab `Pakistan` (PKR/L, national rows). ISO numeric 586. */
  586: { name: 'Pakistan' },
  /** Bangladesh — tab `Bangladesh` (BDT/L, national rows). ISO numeric 50. */
  50: { name: 'Bangladesh' },
  /** Sri Lanka — tab `Sri Lanka` (LKR/L, national rows). ISO numeric 144. */
  144: { name: 'Sri Lanka' },
  /** Nepal — tab `Nepal` (NPR/L, national rows). ISO numeric 524. */
  524: { name: 'Nepal' },
  /** Bhutan — tab `Bhutan` (BTN/L, national rows). ISO numeric 64. */
  64: { name: 'Bhutan' },
  /** Maldives — tab `Maldives` (MVR/L, national rows). ISO numeric 462. */
  462: { name: 'Maldives' },
  /** Afghanistan — tab `Afghanistan` (AFN/L, national rows). ISO numeric 4. */
  4: { name: 'Afghanistan' },
  /** Kazakhstan — tab `Kazakhstan` (KZT/L, national rows). ISO numeric 398. */
  398: { name: 'Kazakhstan' },
  /** Uzbekistan — tab `Uzbekistan` (UZS/L, national rows). ISO numeric 860. */
  860: { name: 'Uzbekistan' },
  /** Kyrgyzstan — tab `Kyrgyzstan` (KGS/L, national rows). ISO numeric 417. */
  417: { name: 'Kyrgyzstan' },
  /** Tajikistan — tab `Tajikistan` (TJS/L, national rows). ISO numeric 762. */
  762: { name: 'Tajikistan' },
  /** Turkmenistan — tab `Turkmenistan` (TMT/L, national rows). ISO numeric 795. */
  795: { name: 'Turkmenistan' },
  /** UAE — tab `UAE` (AED/L, national rows). ISO numeric 784. */
  784: { name: 'United Arab Emirates' },
  /** Saudi Arabia — tab `Saudi Arabia` (SAR/L, national rows). ISO numeric 682. */
  682: { name: 'Saudi Arabia' },
  /** Qatar — tab `Qatar` (QAR/L, national rows). ISO numeric 634. */
  634: { name: 'Qatar' },
  /** Kuwait — tab `Kuwait` (KWD/L, national rows). ISO numeric 414. */
  414: { name: 'Kuwait' },
  /** Bahrain — tab `Bahrain` (BHD/L, national rows). ISO numeric 48. */
  48: { name: 'Bahrain' },
  /** Oman — tab `Oman` (OMR/L, national rows). ISO numeric 512. */
  512: { name: 'Oman' },
};

/**
 * Geographic neighbors for dashboard country-filter suggestions (ISO numeric ids).
 * Used after IP geolocation to surface nearby markets in the country sheet.
 */
const DASHBOARD_COUNTRY_NEIGHBORS = Object.freeze({
  36: [702, 458, 764, 360, 608, 704, 116, 104, 418, 156, 158, 392, 410, 344, 356],
  458: [702, 764, 360, 96, 704, 608, 116, 104, 418, 156, 344],
  702: [458, 764, 360, 96, 608, 704, 116, 36],
  156: [458, 704, 764, 392, 410, 344, 158, 496, 586, 356, 4],
  158: [156, 392, 410, 344, 702, 458],
  392: [156, 410, 158, 344, 702, 496, 840],
  410: [156, 392, 158, 344, 702, 496],
  344: [156, 392, 410, 702, 458, 764, 704, 608],
  96: [458, 764, 360, 702, 704, 608],
  360: [764, 608, 458, 702, 96, 704, 116, 418, 104, 36],
  764: [458, 360, 608, 96, 704, 116, 418, 104, 702, 344],
  608: [764, 360, 458, 702, 96, 704, 116, 36],
  704: [764, 608, 116, 418, 104, 458, 360, 156, 702, 96],
  626: [360, 764, 608, 704, 418, 116],
  376: [400, 422, 682, 784, 634, 414, 48, 512, 368, 364],
  400: [376, 422, 682, 784, 368, 364, 887],
  422: [376, 400, 368, 364],
  368: [376, 400, 422, 682, 784, 634, 364, 887],
  364: [368, 422, 376, 400, 586, 4, 356],
  887: [368, 364, 682, 784],
  840: [124, 484, 320, 392, 410],
  124: [840, 484],
  484: [840, 124, 320, 188, 591],
  320: [484, 188, 591],
  188: [320, 591, 484],
  591: [188, 320, 484],
  116: [764, 704, 418, 104, 360, 608, 458],
  418: [764, 704, 116, 104, 360, 458, 608],
  104: [764, 704, 116, 418, 360, 458, 356],
  356: [586, 4, 156, 764, 704, 104, 418, 524, 64, 50, 144, 462],
  496: [156, 392, 410, 586, 4, 398, 860],
  586: [356, 4, 156, 496, 860, 417, 762, 795],
  50: [356, 586, 144, 524, 64, 4],
  144: [356, 50, 524, 64, 462],
  524: [356, 50, 144, 64, 586],
  64: [356, 524, 50, 144, 586],
  462: [356, 144, 50],
  4: [586, 356, 496, 398, 860, 417, 762, 795, 364],
  398: [4, 860, 417, 762, 795, 496, 586],
  860: [4, 398, 417, 762, 795, 586, 496],
  417: [4, 398, 860, 762, 795, 496],
  762: [4, 398, 860, 417, 795, 496],
  795: [4, 398, 860, 417, 762, 496, 586],
  784: [682, 634, 414, 48, 512, 376, 400, 368],
  682: [784, 634, 414, 48, 512, 376, 400, 368, 887],
  634: [784, 682, 414, 48, 512, 376],
  414: [784, 682, 634, 48, 512, 376, 400],
  48: [784, 682, 634, 414, 512, 376, 400],
  512: [784, 682, 634, 414, 48, 376, 400],
  801: [554, 392, 410, 702, 36],
  826: [372, 250, 276, 528, 56, 756, 40],
  372: [826, 250, 276],
  250: [826, 56, 276, 756, 724, 380, 620, 40],
  276: [250, 528, 56, 40, 756, 826, 380, 620],
  528: [56, 276, 250, 826],
  56: [528, 250, 276, 826],
  756: [250, 276, 40, 724, 620, 380],
  40: [276, 756, 380, 250, 528, 56],
  380: [250, 756, 40, 724, 620],
  724: [250, 756, 620, 380, 826],
  620: [724, 756, 250, 380],
  208: [826, 752, 246, 276, 528, 56],
  578: [208, 752, 246, 826],
  752: [208, 578, 246, 276, 528, 56],
  246: [208, 578, 752, 276, 528, 56],
  616: [276, 203, 348, 528, 56, 826],
  203: [276, 616, 348, 528, 56, 40],
  348: [276, 616, 203, 528, 56, 40],
  554: [801, 36, 392, 410, 242, 882, 776],
  242: [554, 882, 776, 801],
  882: [242, 776, 554],
  776: [882, 242, 554],
});

/**
 * USD conversion: multiply local price/L by this for USD/L.
 * Overwritten at runtime from the **Currency** sheet (`country_name` + `fx_rate`; see `mergeCurrencySheetRowsIntoUsdRates`).
 * Sheet `country_name` slugs → ISO: malaysia MYR, singapore SGD, brunei BND, indonesia IDR, thailand THB,
 * philippines PHP, vietnam VND, myanmar MMK, cambodia KHR, laos LAK, australia AUD.
 * App uses those codes per country: 458 MYR, 702 SGD, 344 HKD, 96 BND, 360 IDR, 764 THB, 608 PHP, 116 KHR, 104 MMK, 704 VND, 418 LAK, 356 INR, 496 MNT, 586 PKR, 124 CAD, 484 MXN, 801 AUD.
 *
 * **Spreadsheet format:** Put **plain numbers** in `fx_rate` (optional `RM` / `$` prefix is stripped).
 * The value must be **USD per 1 unit of local currency** (e.g. ~0.25 for MYR, ~0.00006 for IDR). If you paste
 * **local per 1 USD** instead (e.g. 4.2 MYR, 1.35 SGD, 17000 IDR), any number **≥ 1** is auto-inverted to the multiplier.
 * Do not use **percent** or **whole cents** (e.g. “25” for 0.25) — use the decimal multiplier.
 * Fallback snapshot below when the sheet cannot load.
 */
/** Snapshot from Currency tab when the sheet cannot load; refreshed at runtime via `mergeCurrencySheetRowsIntoUsdRates`. */
const USD_RATES = {
  MYR: 0.2531967,
  SGD: 0.780822987,
  BND: 0.7809413,
  IDR: 0.0000568086599,
  THB: 0.03067016,
  PHP: 0.01623185,
  KHR: 0.0002488623,
  LAK: 0.0000455128,
  MMK: 0.00047,
  VND: 0.0000379435,
  CNY: 0.146845,
  HKD: 0.127667452,
  TWD: 0.031669121,
  JPY: 0.00631094,
  KRW: 0.0006676114,
  MNT: 0.000279423,
  INR: 0.01041987,
  PKR: 0.003583418,
  BDT: 0.008132277,
  LKR: 0.003038432,
  NPR: 0.006504051,
  BTN: 0.01040635,
  MVR: 0.06489908,
  AFN: 0.01602564,
  KZT: 0.002125994,
  UZS: 0.0000833446,
  KGS: 0.0114351058,
  TJS: 0.1069855,
  TMT: 0.2854215,
  AED: 0.2722459,
  SAR: 0.266492132,
  QAR: 0.2854215,
  KWD: 0.308127,
  BHD: 0.376742,
  OMR: 0.384117,
  USD: 1,
  CAD: 0.73,
  MXN: 0.051,
  GTQ: 0.128,
  CRC: 0.00196,
  PAB: 1,
  ILS: 0.3422138,
  JOD: 0.70896,
  LBP: 0.000011166946,
  IQD: 0.000763067531,
  IRR: 0.000000757031,
  YER: 0.004190243,
  AUD: 0.64,
  GBP: 0.743,
  EUR: 0.86,
  CHF: 0.787,
  NZD: 0.59,
  FJD: 0.46,
  WST: 0.37,
  TOP: 0.42,
  DKK: 0.155632,
  NOK: 0.107643,
  SEK: 0.1073195,
  PLN: 0.2745761,
  CZK: 0.0480554368,
  HUF: 0.003274953,
};

const CHART_COLORS = ['#ff6a00', '#2563eb', '#16a34a', '#a855f7', '#ef4444', '#0ea5e9'];

/** Indonesia — standardized sheet columns (`entry`, `regular`, `premium`, `diesel`, `diesel_plus`). */
const ID_FUELS = [
  { key: 'ron92', label: 'Entry' },
  { key: 'ron95', label: 'Regular' },
  { key: 'ron98', label: 'Premium' },
  { key: 'diesel', label: 'Diesel' },
  { key: 'premium_diesel', label: 'Diesel Plus' },
];

/** Thailand retail fuels — keys match the `Thailand` sheet tab columns. */
const TH_FUELS = [
  { key: 'gasohol_91', label: 'Gasohol 91' },
  { key: 'gasohol_95', label: 'Gasohol 95' },
  { key: 'e20', label: 'E20' },
  { key: 'e85', label: 'E85' },
  { key: 'diesel', label: 'Diesel' },
];

/** Philippines retail fuels — keys match the `Philippines` sheet tab columns. */
const PH_FUELS = [
  { key: 'ron91', label: 'RON 91' },
  { key: 'ron95', label: 'RON 95' },
  { key: 'diesel', label: 'Diesel' },
  { key: 'kerosene', label: 'Kerosene' },
];

/** Cambodia — national sheet (`date`, `ron92`, `diesel`). Prices in KHR/L. */
const KH_FUELS = [
  { key: 'ron92', label: 'RON 92' },
  { key: 'diesel', label: 'Diesel' },
];

/** Myanmar — sheet (`date`, `region`, `ron92`, `ron95`, `diesel`, `premium_diesel`). Prices in MMK/L. */
const MM_FUELS = [
  { key: 'ron92', label: 'RON 92' },
  { key: 'ron95', label: 'RON 95' },
  { key: 'diesel', label: 'Diesel' },
  { key: 'premium_diesel', label: 'Premium Diesel' },
];

/** Vietnam — sheet (`date`, `area`, …). Prices in VND/L with thousands separators in the sheet. */
const VN_FUELS = [
  { key: 'ron95_v', label: 'RON 95 (V)' },
  { key: 'ron95_iii', label: 'RON 95 (III)' },
  { key: 'ron92_ii', label: 'RON 92 (II)' },
  { key: 'diesel_euro5', label: 'Diesel Euro 5' },
  { key: 'diesel_euro2', label: 'Diesel Euro 2' },
  { key: 'kerosene', label: 'Kerosene' },
];

/** Laos — per `province` (`date`, `province`, `gasoline`, `gasoline_95`, `diesel`). Prices in LAK/L. */
const LA_FUELS = [
  { key: 'gasoline', label: 'Gasoline' },
  { key: 'gasoline_95', label: 'Gasoline 95' },
  { key: 'diesel', label: 'Diesel' },
];

/** Hong Kong sheet columns (`date`, `provider`, …). */
const HK_FUELS = [
  { key: 'standard_petrol', label: 'Standard petrol' },
  { key: 'premium_petrol', label: 'Premium petrol' },
  { key: 'diesel', label: 'Diesel' },
];

/** Malaysia pricing regions. */
const MY_REGIONS = [
  { key: 'Semenanjung', label: 'West Malaysia' },
  { key: 'SabahSarawak', label: 'East Malaysia' },
];

/**
 * Merged with sheet rows when the sheet has at least one field for that country (`getCountryOverview` in utils.js).
 * Not used for the whole card when the sheet is missing / empty for that row — then `COUNTRY_OVERVIEW_UNAVAILABLE` is shown instead.
 */
const COUNTRY_OVERVIEW_FALLBACK = {
  458: {
    oilContext:
      'Mid-sized upstream producer with an economy shaped by oil & gas; exports some crude and petroleum products, while still importing certain grades/volumes to meet refinery and fuel demand.',
    metricRows: [
      [['BOPD', '570,000'], ['1P Reserves', '2.7B Barrels']],
      [['Refinery Intake', '747000 bpd'], null],
      [['Export Value', 'MYR 6.2bil'], ['Import Value', 'MYR 13.6bil']],
      [['Status', 'Net Importer'], null],
    ],
  },
  96: {
    oilContext:
      'Small, wealthy upstream producer with an economy almost entirely dependent on oil & gas; exports the vast majority of its crude and refined products, with domestic consumption representing only a tiny fraction of production.',
    metricRows: [
      [['BOPD', '102,677'], ['1P Reserves', '1.1B Barrels']],
      [['Refinery Intake', '16338 bpd'], null],
      [['Export Value', 'BND 13.45bil'], ['Import Value', 'BND 8.62bil']],
      [['Status', 'Net Exporter'], null],
    ],
  },
  360: {
    oilContext:
      "Southeast Asia's largest economy and a former OPEC member; production has declined significantly from its peak, forcing the country to rely heavily on imported refined products despite still being a notable crude oil producer.",
    metricRows: [
      [['BOPD', '608,100'], ['1P Reserves', '2.41B Barrels']],
      [['Refinery Intake', '~1.22M bpd'], null],
      [['Export Value', 'USD 13.07bil'], ['Import Value', 'USD 32.77bil']],
      [['Status', 'Net Importer'], null],
    ],
  },
  344: {
    oilContext:
      'Dense city economy with no domestic crude production; all transport fuels are imported, and retail prices follow international benchmarks with local market competition among major brands.',
    metricRows: [
      [['BOPD', '-'], ['1P Reserves', '-']],
      [['Refining', 'Import only'], null],
      [['Data', 'Sheet (HK)'], null],
      [['Status', 'Open market'], null],
    ],
  },
  702: {
    oilContext:
      'Global refining and trading hub with no domestic oil production; imports massive volumes of crude for refining into high-value petroleum products, most of which are re-exported.',
    metricRows: [
      [['BOPD', '-'], ['1P Reserves', '-']],
      [['Refinery Intake', '~1,100,000 bpd'], null],
      [['Export Value', 'USD 465bil'], ['Import Value', 'USD 515bil']],
      [['Status', 'Net Importer (refining hub)'], null],
    ],
  },
  764: {
    oilContext:
      "Southeast Asia's second-largest oil consumer with very limited domestic reserves; heavily reliant on imports to meet its massive refining and industrial demand despite being a modest producer.",
    metricRows: [
      [['BOPD', '417,959'], ['1P Reserves', '0.24B Barrels']],
      [['Refinery Intake', '1,372,480'], null],
      [['Export Value', '-'], ['Import Value', '-']],
      [['Status', 'Net Importer'], null],
    ],
  },
  608: {
    oilContext:
      'Very small upstream producer with limited reserves; almost entirely dependent on imported oil to fuel its growing economy, with domestic production covering only a tiny fraction of demand.',
    metricRows: [
      [['BOPD', '14,345'], ['1P Reserves', '0.14B Barrels']],
      [['Refinery Intake', '473,464'], null],
      [['Export Value', '-'], ['Import Value', '-']],
      [['Status', 'Net Importer'], null],
    ],
  },
  116: {
    oilContext:
      'Modest domestic production with no significant refining depth; transport and power demand are met overwhelmingly by imported fuels as the economy and vehicle fleet grow.',
    metricRows: [
      [['BOPD', '-'], ['1P Reserves', '-']],
      [['Refinery Intake', '-'], null],
      [['Export Value', '-'], ['Import Value', '-']],
      [['Status', 'Net Importer'], null],
    ],
  },
  418: {
    oilContext:
      'Landlocked with no coastal refining; entirely dependent on imported refined products via neighbours and river corridors, with demand rising from transport and hydropower-related logistics.',
    metricRows: [
      [['BOPD', '-'], ['1P Reserves', '-']],
      [['Refinery Intake', '-'], null],
      [['Export Value', '-'], ['Import Value', '-']],
      [['Status', 'Net Importer'], null],
    ],
  },
  104: {
    oilContext:
      'Long-standing producer with uneven sanctions-era trade; domestic crude is modest relative to demand, so transport and industry still lean heavily on fuel imports and informal cross-border flows.',
    metricRows: [
      [['BOPD', '-'], ['1P Reserves', '-']],
      [['Refinery Intake', '-'], null],
      [['Export Value', '-'], ['Import Value', '-']],
      [['Status', 'Net Importer'], null],
    ],
  },
  704: {
    oilContext:
      'Fast-growing manufacturing and transport hub; modest domestic crude with heavy reliance on imported crude and products to meet rising demand.',
    metricRows: [
      [['BOPD', '-'], ['1P Reserves', '-']],
      [['Refinery Intake', '-'], null],
      [['Export Value', '-'], ['Import Value', '-']],
      [['Status', 'Net Importer'], null],
    ],
  },
};

/**
 * [lon, lat] centroids for Indonesia cities (matched to `city` column in the Google Sheet).
 * Shared by dashboard.html and terminal.html.
 */
const ID_CITY_LONLAT = {
  Jakarta:   [106.8456, -6.2088],
  Surabaya:  [112.75,   -7.26],
  Denpasar:  [115.22,   -8.65],
  Medan:     [98.67,     3.59],
  Makassar:  [119.43,   -5.15],
  Palembang: [104.75,   -2.98],
  Pekanbaru: [101.45,    0.51],
};

/**
 * [lon, lat] centroids for Lao provinces (matched to `province` in the Google Sheet).
 * Shared by dashboard.html and terminal.html.
 */
const LA_PROVINCE_LONLAT = {
  Attapeu: [107.2, 14.8],
  Bokeo: [100.6, 20.27],
  Bolikhamxai: [104.8, 18.4],
  Champasak: [105.87, 14.88],
  Houaphan: [104.04, 20.42],
  Khammouan: [104.9, 17.4],
  Louangnamtha: [101.4, 20.95],
  Luangprabang: [102.14, 19.88],
  Oudomxai: [101.9, 20.69],
  Phongsaly: [102.1, 21.68],
  Salavan: [106.42, 15.72],
  Savannakhet: [104.77, 16.56],
  'Vientiane Capital': [102.63, 17.96],
  Vientiane: [102.42, 18.25],
  Xaisomboun: [103.1, 18.9],
  Xayyabouly: [101.75, 19.25],
  Xekong: [106.72, 15.32],
  Xiengkhouang: [103.36, 19.58],
};
