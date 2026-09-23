/**
 * The EV / electricity workbook: what it is, how to read it, when to trust it.
 *
 * This is the electricity counterpart to `sheet-tab-resolve.js` + the fuel
 * constants in `bundle-fetch.js`. It holds everything workbook-specific in one
 * place — the id, the tab schema, the "is this real data" predicates and the
 * two parsers — so that the fan-out, the quality gate, the KV codec and the
 * route shape can all be the fuel modules unchanged, driven by policy objects.
 *
 * Deliberately separate from the fuel workbook, at the sheet and at the KV key:
 * an EV-source outage must never be able to take out the pump prices that are
 * the site's reason to exist. Same rule the dashboard scripts follow.
 *
 * Tab schema (columns 1-6 predate the app pipeline and keep their positions):
 *
 *   date | provider | ac | dc | dc_ultra | notes
 *        | kind | basis | authority | url | confidence | verified | currency
 *
 *   kind      `home` (residential tariff), `business` (commercial tariff) or
 *             `operator` (a public charge point)
 *   ac/dc/dc_ultra  charger speed tiers; for a home row, `ac` is the tariff
 *   currency  overrides `Overview.currency` for that row; blank means "inherit"
 *
 * BOTH SHAPES ARE READ. The workbook is migrating from the first six columns to
 * all thirteen, tab by tab, and a committed snapshot can lag the live sheet by
 * a refresh — so this parser must never assume it is looking at the new shape.
 * Where `kind` is absent it is inferred from the provider name, which is safe
 * only because those names are machine-written by the dashboard scripts; see
 * `inferKindFromProvider`.
 *
 * "NOT OFFERED" IS WRITTEN TWO WAYS. The sheet's own convention is `-`, but
 * gviz exports `-` as an empty string in a column it has decided is numeric, so
 * both appear — 5 900 dashes and 10 blanks across the workbook today. Neither
 * is zero. A free charger is a real price and a missing tier is not one, so
 * both parse to null and nothing here ever coerces a blank to 0.
 *
 * Rows are oldest→latest. Row identity is `(date, provider)`, so a market tab is
 * a real time series, not a snapshot: 2 961 rows back to 2007 at the time of
 * writing, which is history the site has never had.
 *
 * The `Overview` tab declares each market's unit rather than leaving it to be
 * inferred — `currency` plus `fx_rate` (USD per 1 unit). That is a direct
 * response to the fuel sheet's worst bug class: 22 markets mis-denominated in
 * June 2026 because currency was guessed from the numbers.
 */

import { splitCSVLine } from './csv-line.js';
import { bundleSheetQuality, isTabPopulated, isUsableSheetCsv } from './bundle-quality.js';
import { fetchSheetTabs, fetchText, gvizUrl, sheetFetchInit } from './bundle-fetch.js';

/** Workbook id; the same value lives in the dashboard repo's `ev-config.json`. */
export const ELECTRICITY_SHEET_ID = '15JWksbkBQIdk0GRCJf6nH7AkeFL-aMBNeDbLadW3KRU';

/** KV keys. `:last` is the last-known-good that outlives the fresh key's TTL. */
export const ELECTRICITY_KV_KEY = 'electricity:all';
export const ELECTRICITY_KV_LAST_KEY = 'electricity:all:last';

/** The registry tab. One name, not the fuel workbook's four aliases. */
export const ELECTRICITY_OVERVIEW_TAB = 'Overview';

/** Speed tiers, cheapest-charging first. Column order in the legacy sheet. */
export const SPEED_TIERS = ['ac', 'dc', 'dc_ultra'];

/**
 * Customer classes, in the order a page shows them. Column order in the sheet.
 *
 * These replaced the speed tiers when the product became household electricity
 * prices rather than EV charging costs. The two shapes are read by the same
 * parser because a committed snapshot can lag the live workbook by a refresh,
 * and because the fixture still exercises the old one.
 *
 * A class is not a tier. Speed tiers were three prices for the same customer at
 * different chargers; classes are three different customers, and their prices
 * must never be ranked against each other or averaged — an industrial rate
 * undercutting a household one is a fact about tariff design, not a bargain.
 */
export const CUSTOMER_CLASSES = ['household', 'business', 'industrial'];

/** Which shape a market tab is written in, from its header. */
export function marketCsvShape(head) {
  const h = String(head || '').toLowerCase();
  if (CUSTOMER_CLASSES.some((c) => h.includes(c))) return 'class';
  if (SPEED_TIERS.some((t) => h.includes(t))) return 'speed';
  return null;
}

/**
 * gviz gives us a header row and nothing else to go on, so the predicates below
 * are header-shape checks. They exist to stop two specific failures:
 *
 *   1. Google serving an HTML error page with a 200 (it happens), which would
 *      otherwise be cached in KV as though it were a tab.
 *   2. The Overview tab being mistaken for a market tab, or the reverse — the
 *      registry would then pass the "most tabs populated" gate on its own.
 */
function headerOf(text) {
  if (!isUsableSheetCsv(text)) return null;
  return (String(text).trim().split(/\r?\n/)[0] || '').toLowerCase();
}

/** The Overview registry: per-market currency and USD rate. */
export function isElectricityOverviewCsv(text) {
  const head = headerOf(text);
  if (!head) return false;
  return head.includes('market') && head.includes('currency') && head.includes('fx_rate');
}

/** A market tab: dated provider rows priced by customer class, or by speed tier. */
export function isElectricityMarketCsv(text) {
  const head = headerOf(text);
  if (!head) return false;
  if (isElectricityOverviewCsv(text)) return false;
  if (!head.includes('date') || !head.includes('provider')) return false;
  return marketCsvShape(head) !== null;
}

/** Tab names are already the workbook's own slugs, so there is nothing to guess. */
function electricityTabCandidates(tab) {
  return [String(tab || '').trim()];
}

export const ELECTRICITY_FETCH_POLICY = {
  isDataCsv: isElectricityMarketCsv,
  isRegistryCsv: isElectricityOverviewCsv,
  isRegistryTab: (tab) => String(tab || '').trim().toLowerCase() === 'overview',
  candidatesFor: electricityTabCandidates,
};

export const ELECTRICITY_QUALITY_POLICY = {
  isDataCsv: isElectricityMarketCsv,
  isRegistryCsv: isElectricityOverviewCsv,
  isRegistryTab: (tab) => String(tab || '').trim().toLowerCase() === 'overview',
  registryKeys: [ELECTRICITY_OVERVIEW_TAB, 'overview'],
  /* No Malaysia fuel API on this side — that field is the fuel bundle's. */
  requireMy: false,
  /* One registry tab, one known header. An Overview we cannot parse yields no
     currencies and no market list, so accepting it because it happens to have
     commas in it would pass a bundle that builds an empty page. */
  lenientRegistry: false,
};

/**
 * How much of the workbook has to arrive before we will serve it.
 *
 * Lower than fuel's 0.85 for one reason: this workbook is ~138 tabs of which a
 * long tail is single-point markets, and gviz drops a handful under load. The
 * gate's job is to catch "the sheet went away", not to demand perfection — a
 * bundle that is 80% there still prices four fifths of the world, whereas the
 * failure this guards against is the one where `sheets` is all empty strings
 * and every page renders a dash.
 */
export const ELECTRICITY_MIN_RATIO = 0.8;

/* --------------------------------------------------------------------------
   Parsing
-------------------------------------------------------------------------- */

/** Rows as objects keyed by the sheet's own header names, blank rows dropped. */
export function parseCsvRows(text) {
  const lines = String(text || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((ln) => ln.trim().length > 0);
  if (lines.length < 2) return [];
  const header = splitCSVLine(lines[0]).map((h) =>
    String(h || '')
      .replace(/^﻿/, '')
      .trim()
      .toLowerCase(),
  );
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = splitCSVLine(line);
    const obj = {};
    header.forEach((key, i) => {
      if (key) obj[key] = cells[i] == null ? '' : cells[i];
    });
    if (Object.values(obj).some((v) => String(v).trim() !== '')) rows.push(obj);
  }
  return rows;
}

/**
 * A rate cell → a number, or null for "this tier is not offered".
 *
 * The null cases are the whole point. `-` is the sheet's convention; the empty
 * string is what gviz turns `-` into when it types the column as numeric. Both
 * mean the provider does not sell that tier, and neither means zero — coercing
 * either to 0 would publish free charging, which is the most damaging single
 * error this parser could make. A cell that really is `0` is also refused: on a
 * sheet where absence is written two ways already, a bare zero is far more
 * likely to be a placeholder than a genuinely free public charger.
 */
function num(v, allowZero = false) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s || s === '-' || s === '—' || s === 'n/a') return null;
  const n = Number(s.replace(/[^0-9.eE+-]/g, ''));
  if (!Number.isFinite(n)) return null;
  /* `allowZero` is the water workbook's one exception: Ireland charges
     households nothing, Delhi and Hong Kong give the first block free, and a
     stored 0 with a `basis` saying so is a real published price. Electricity
     keeps refusing it — there a bare zero is a placeholder. */
  return n > 0 || (allowZero && n === 0) ? n : null;
}

function str(v) {
  const s = v == null ? '' : String(v).trim();
  return s && s !== '-' ? s : null;
}

/** ISO date, or null. The sheet writes `YYYY-MM-DD`; anything else is suspect. */
function isoDate(v) {
  const s = str(v);
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
}

/**
 * The Overview registry → `{ market: { currency, fx, live, group, notes } }`.
 * `fx` is USD per 1 unit of the market's currency, as declared.
 */
export function parseElectricityOverview(csv) {
  const out = {};
  for (const row of parseCsvRows(csv)) {
    const market = str(row.market);
    if (!market) continue;
    const fx = num(row.fx_rate);
    out[market.toLowerCase()] = {
      market: market.toLowerCase(),
      group: str(row.group),
      currency: (str(row.currency) || 'USD').toUpperCase(),
      /* A declared rate of 0 or a blank is "unknown", never "worthless". */
      fx: fx == null ? null : fx,
      /* Live is opt-in, not opt-out.
       *
       * This read `!/^no$|^false$|^0$/` against a default of `yes`, so a market
       * was published unless it explicitly said no — and the Overview carries
       * two rows marked `Skip`, which is plainly "do not fetch this" and was
       * being read as "publish this". The bundle then asked for `north_korea`
       * and `palestine`, tabs that do not exist, got nothing back, and failed
       * its own quality gate at 2 filled of 4: the daily refresh stopped
       * updating KV entirely, and said so only in the cron's response body.
       *
       * A market now has to say yes. Anything else — no, Skip, a typo, a blank
       * — means not published, which is the safe direction for a gate that
       * decides what the site fetches and shows. */
      live: /^(yes|y|true|1)$/i.test(String(row.live || '').trim()),
      notes: str(row.notes),
    };
  }
  return out;
}

/** Market tabs the Overview declares live, in sheet order. */
export function electricityMarketTabs(overviewCsv) {
  return Object.values(parseElectricityOverview(overviewCsv))
    .filter((m) => m.live)
    .map((m) => m.market);
}

/**
 * What a row is. Three values, not two.
 *
 * `business` is nearly half the workbook — 1 447 of 2 961 rows, the Eurostat
 * non-household band IB and EIA commercial series. It is a real tariff for a
 * real customer (a site hosting chargers), and it is emphatically not what a
 * household pays. Letting it fall through as an operator would put a line
 * reading "Business · €0.22/kWh" among the public charging networks, *below*
 * the home rate, where it would become the cheapest row on the page and take
 * over the headline. Every consumer of this parser must filter on `kind`.
 */
export const ROW_KINDS = ['home', 'business', 'operator'];

/**
 * `kind` for a tab that predates the column.
 *
 * This is inference, which this file otherwise refuses to do — the currency is
 * a declared field precisely because guessing it went badly on the fuel sheet.
 * It is safe here for one narrow reason: the household and business rows are
 * written by the dashboard's own scripts and carry exactly two machine-generated
 * names, `Home (…)` and `Business`, against five hand-typed operator brands.
 * The vocabulary is closed and observable, and the moment a tab gains a real
 * `kind` column this stops being consulted for it.
 *
 * The fallback is `operator` rather than null because a null would silently
 * drop the row: a market's tariffs would go missing with nothing to show for
 * it, which is harder to notice than one mislabelled row.
 */
export function inferKindFromProvider(provider) {
  const p = String(provider || '').trim();
  if (!p) return null;
  if (/^business\b|non-?household|commercial/i.test(p)) return 'business';
  if (/^home\b|^household\b|residential/i.test(p)) return 'home';
  return 'operator';
}

/**
 * One market tab → dated rows, oldest first.
 *
 * `kindDeclared` records whether the sheet said so or we worked it out, so a
 * build can report how far the schema migration has got instead of guessing.
 */
export function parseElectricityMarketCsv(csv, { allowZero = false } = {}) {
  const rows = [];
  const shape = marketCsvShape((String(csv || '').trim().split(/\r?\n/)[0] || ''));
  /* Read the columns the tab actually has. Reading both unconditionally would
     be worse than it looks: a class-shaped tab has no `ac`, so every row would
     price at null and be dropped, which is how this schema change first showed
     up — 0 rows parsed and a silently empty page. */
  const priceCols = shape === 'class' ? CUSTOMER_CLASSES : SPEED_TIERS;
  for (const row of parseCsvRows(csv)) {
    const date = isoDate(row.date);
    if (!date) continue;
    const rates = {};
    for (const col of priceCols) rates[col] = num(row[col], allowZero);
    if (priceCols.every((c) => rates[c] == null)) continue;
    const provider = str(row.provider) || 'Unknown';
    const declared = (str(row.kind) || '').toLowerCase();
    /* In the class shape a row is one utility's tariff card, carrying a price
       for each customer class — so `kind` no longer describes the row and the
       column is gone. It is fixed to `home` because that is the class the site
       headlines, and because provider-name inference would be actively wrong
       here: "Tenaga Nasional (Peninsular)" matches none of the home patterns
       and would fall through to `operator`, dropping every utility in the
       country out of the household set. */
    const kind =
      shape === 'class'
        ? 'home'
        : ROW_KINDS.includes(declared)
          ? declared
          : inferKindFromProvider(provider);
    rows.push({
      date,
      provider,
      rates,
      shape,
      kind,
      kindDeclared: shape === 'class' || ROW_KINDS.includes(declared),
      /* Per-row currency overrides the Overview's. Blank means inherit, so null
         here is "ask the registry", never "unknown unit". */
      currency: (str(row.currency) || '').toUpperCase() || null,
      notes: str(row.notes),
      basis: str(row.basis),
      authority: str(row.authority),
      url: str(row.url),
      confidence: (str(row.confidence) || '').toLowerCase() || null,
      verified: isoDate(row.verified),
    });
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return rows;
}

/* --------------------------------------------------------------------------
   Bundle shape
-------------------------------------------------------------------------- */

/**
 * The wire/KV/snapshot shape, identical in all three places:
 *
 *   { sheets: { Overview: "<csv>", malaysia: "<csv>", … },
 *     fetchedAt: "<iso8601>", source: "…" }
 *
 * Note it is *not* the fuel bundle's `{ v, t, my, sheets }`. That shape carries
 * a Malaysia API blob this side has no use for, and `t` as epoch millis is
 * unreadable in a committed snapshot a human has to sanity-check.
 */
export function electricityBundle(sheets, source) {
  return {
    sheets: sheets || {},
    fetchedAt: new Date().toISOString(),
    source: source || 'sheets',
  };
}

/** True when an object could be an electricity bundle at all. Cheap pre-check. */
export function looksLikeElectricityBundle(bundle) {
  return Boolean(bundle && typeof bundle === 'object' && bundle.sheets && typeof bundle.sheets === 'object');
}

/**
 * Tabs a bundle should be judged against: what the Overview declares, falling
 * back to whatever tabs are present.
 *
 * The fallback matters. Judging quality by `Object.keys(bundle.sheets)` alone
 * would be self-fulfilling — a fan-out that fetched three tabs and lost two
 * would score 1/1 and pass — so the declared list is always preferred, and the
 * Overview is included in the count because a bundle without it is unusable.
 */
export function electricityBundleTabs(bundle) {
  if (!looksLikeElectricityBundle(bundle)) return [];
  const overview = bundle.sheets[ELECTRICITY_OVERVIEW_TAB] || bundle.sheets.overview || '';
  const declared = isElectricityOverviewCsv(overview) ? electricityMarketTabs(overview) : [];
  const tabs = declared.length
    ? declared
    : Object.keys(bundle.sheets).filter((k) => k.toLowerCase() !== 'overview');
  return [ELECTRICITY_OVERVIEW_TAB, ...tabs];
}

/**
 * Overlay a freshly fetched workbook onto last-known-good.
 *
 * Expanding Overview `live` from 1 market to ~130 used to fail the 80% fill
 * gate whenever gviz dropped a handful of new tabs, so KV stayed on the tiny
 * last-known-good forever. Keep every still-valid previous tab and take any
 * populated incoming one; Overview always comes from incoming when it parses.
 */
export function mergeElectricityBundles(incoming, previous) {
  if (!looksLikeElectricityBundle(incoming)) return previous || incoming;
  if (!looksLikeElectricityBundle(previous)) return incoming;
  const sheets = { ...(previous.sheets || {}) };
  for (const [tab, csv] of Object.entries(incoming.sheets || {})) {
    if (isTabPopulated(tab, csv, ELECTRICITY_QUALITY_POLICY) || !isTabPopulated(tab, sheets[tab], ELECTRICITY_QUALITY_POLICY)) {
      sheets[tab] = csv;
    }
  }
  const incomingOverview = incoming.sheets[ELECTRICITY_OVERVIEW_TAB] || incoming.sheets.overview || '';
  if (isElectricityOverviewCsv(incomingOverview)) {
    sheets[ELECTRICITY_OVERVIEW_TAB] = incomingOverview;
  }
  return {
    ...electricityBundle(sheets, incoming.source || previous.source || 'sheets'),
    fetchedAt: incoming.fetchedAt || previous.fetchedAt || new Date().toISOString(),
  };
}

function electricityQuality(bundle) {
  return bundleSheetQuality(bundle, electricityBundleTabs(bundle), ELECTRICITY_QUALITY_POLICY);
}

/**
 * Safe to *serve* — a page of real tariffs, even if the live Overview lists
 * tabs we have not fetched yet. The 80% gate must not hide a 100-market
 * workbook behind a 1-market last-known-good.
 */
export function electricityBundleReadable(bundle) {
  if (!looksLikeElectricityBundle(bundle)) return false;
  const overview = bundle.sheets[ELECTRICITY_OVERVIEW_TAB] || bundle.sheets.overview || '';
  if (!isElectricityOverviewCsv(overview)) return false;
  const q = electricityQuality(bundle);
  const overviewFilled = isTabPopulated(ELECTRICITY_OVERVIEW_TAB, overview, ELECTRICITY_QUALITY_POLICY) ? 1 : 0;
  return q.filled - overviewFilled >= 1;
}

/**
 * Safe to *overwrite KV*. A half-empty fetch must not replace a fuller book,
 * but a larger book that is still below 80% of a newly expanded live list must
 * be allowed through — otherwise adding Yes rows bricks the daily refresh.
 */
export function electricityBundleMayReplace(incoming, previous) {
  if (!electricityBundleReadable(incoming)) return false;
  const q = electricityQuality(incoming);
  if (q.ratio >= ELECTRICITY_MIN_RATIO) return true;
  if (!previous || !electricityBundleReadable(previous)) return true;
  return q.filled > electricityQuality(previous).filled;
}

/* --------------------------------------------------------------------------
   Fetch
-------------------------------------------------------------------------- */

/**
 * Read the whole workbook: Overview first, then every market it declares.
 *
 * Two phases rather than the fuel path's one hardcoded list, because there is
 * no reason to hardcode 138 tab names into the app when the workbook already
 * declares them. A market added on the sheet side then appears here on the next
 * run with no deploy — which is most of the point of moving off committed JSON.
 *
 * If the Overview cannot be read there is nothing to fan out to, and a bundle
 * of guesses would be worse than an empty one: the caller's quality gate sees
 * `Overview` missing, refuses to serve, and last-known-good stays up.
 *
 * @param {{ sheetId?: string, tabs?: string[], source?: string, fetchPolicy?: object, mapCsv?: (csv: string) => string }} [opts]
 */
export async function fetchElectricityBundlePayload(opts = {}) {
  const sheetId = opts.sheetId || ELECTRICITY_SHEET_ID;
  const fetchInit = sheetFetchInit();

  const overview = await fetchText(gvizUrl(ELECTRICITY_OVERVIEW_TAB, sheetId), fetchInit);
  const overviewOk = isElectricityOverviewCsv(overview);
  if (!overviewOk && !opts.tabs) {
    return electricityBundle({ [ELECTRICITY_OVERVIEW_TAB]: '' }, opts.source || 'sheets');
  }

  const tabs = opts.tabs || electricityMarketTabs(overview);
  const sheets = await fetchSheetTabs(tabs, {
    sheetId,
    fetchInit,
    policy: opts.fetchPolicy || ELECTRICITY_FETCH_POLICY,
  });
  /* A workbook on this machinery whose columns carry its own names (jet fuel's
     `domestic` / `international`) maps them onto the class shape here, once, so
     KV, the snapshot and every parser downstream see a tab they already read. */
  if (typeof opts.mapCsv === 'function') {
    for (const k of Object.keys(sheets)) if (sheets[k]) sheets[k] = opts.mapCsv(sheets[k]);
  }

  /* Fetched separately above (the tab list came out of it), so put it back. */
  sheets[ELECTRICITY_OVERVIEW_TAB] = overviewOk ? overview : '';

  return electricityBundle(sheets, opts.source || 'sheets');
}
