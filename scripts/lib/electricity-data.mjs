/**
 * The electricity bundle → what the pages need, per market.
 *
 * The counterpart to `market-data.mjs`: that file turns the fuel bundle into
 * market records, this one turns the EV workbook's bundle into home rates,
 * operator tariffs and — new, and the reason the workbook is worth reading at
 * all — a price history going back to 2007.
 *
 * Pure. No fs, no fetch, no clock: `today` is always passed in, matching the
 * rule `ev-charging.mjs` already holds itself to.
 *
 * Three things here are load-bearing and easy to get wrong:
 *
 *  1. CURRENCY. The workbook publishes in USD (Malaysia in MYR), declared per
 *     market in its Overview along with `fx_rate` = USD per 1 unit. The fuel
 *     side publishes in local currency. Handing the page a USD kWh price and a
 *     PLN litre price would not produce a wrong comparison, it would produce a
 *     suppressed one — `buildMarketCharging` refuses to compare across
 *     currencies — so every rate is converted into the market's fuel currency
 *     before it goes anywhere near a verdict.
 *
 *  2. HISTORY IS NOT CONVERTED. A 2007 figure re-priced at today's exchange
 *     rate is a trend nobody lived through: EUR/USD was 1.33 then and ~1.01 in
 *     2022. The workbook converted each period at that period's own rate, so
 *     the series is left in the currency it was published in and the page says
 *     which. Converting it "for consistency" would invent movement.
 *
 *     Which makes the unit a per-row fact, not a per-tab one. The workbook is
 *     re-denominating ~61 markets from USD to their local currency, so a single
 *     tab can hold 2007–2024 in USD and 2025 onwards in EUR. Plotting those on
 *     one axis would draw a 15% cliff at the changeover that never happened, so
 *     a chart is trimmed to one currency — the longest run, not the newest; see
 *     the note in `readMarketTab` for why that direction — and the readings it
 *     leaves out are counted and reported rather than quietly dropped.
 *
 *  3. THE SHEET DOES NOT AUTOMATICALLY WIN. A hand-read national tariff still
 *     beats a cross-country statistical average — the precedence rule
 *     `fetch-home-electricity.mjs` has always used — and a stale sheet row does
 *     not displace a fresh committed one. Turning the pipeline on must not be
 *     able to make a single page worse than it is today.
 */

import {
  ELECTRICITY_OVERVIEW_TAB,
  parseElectricityMarketCsv,
  parseElectricityOverview,
} from '../../api/_lib/electricity-sheet.js';
import { currencyTabKey, urlSlug } from './market-data.mjs';
import { DEFAULT_HOME_REVIEW_DAYS, isVerificationStale, homeReviewDays } from './ev-charging.mjs';

/**
 * Electricity tabs that are live on the workbook but have no petrol COUNTRIES
 * row (so `currencyTabKey(name)` never produces them). Flags + URL slug only;
 * currency still comes from Overview.
 */
export const ELECTRICITY_ONLY_MARKETS = {
  kosovo: { iso2: 'XK', name: 'Kosovo', slug: 'kosovo' },
};

function titleFromTabKey(key) {
  return String(key || '')
    .split('_')
    .filter(Boolean)
    .map((w) => (w.length <= 3 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

function identityByTabKey(fuelMarkets, catalog) {
  const byKey = new Map();
  for (const [key, extra] of Object.entries(ELECTRICITY_ONLY_MARKETS)) {
    byKey.set(key, { ...extra, currency: extra.currency || null, fx: extra.fx ?? null });
  }
  for (const m of catalog || []) {
    if (!m || !m.name) continue;
    byKey.set(currencyTabKey(m.name), {
      iso2: m.iso2,
      name: m.name,
      slug: m.slug || urlSlug(m.name),
      currency: m.currency || null,
      fx: Number.isFinite(m.fx) ? m.fx : null,
    });
  }
  /* Fuel last: it carries the site's FX and is the comparison currency. */
  for (const m of fuelMarkets || []) {
    if (!m || !m.name) continue;
    byKey.set(currencyTabKey(m.name), m);
  }
  return byKey;
}

/** Resolve a workbook tab key to iso2 / name / slug, with or without petrol prices. */
export function identityForElectricityTab(key, { fuelMarkets = [], catalog = [] } = {}) {
  const found = identityByTabKey(fuelMarkets, catalog).get(String(key || '').toLowerCase());
  if (found) return found;
  const extra = ELECTRICITY_ONLY_MARKETS[String(key || '').toLowerCase()];
  if (extra) return extra;
  return {
    iso2: null,
    name: titleFromTabKey(key),
    slug: String(key || '').replace(/_/g, '-'),
    currency: null,
    fx: null,
  };
}

/** Sheet speed tier → the `speed` label the charging model and page already use. */
const TIER_SPEED = { ac: 'ac', dc: 'dc', dc_ultra: 'dc-ultra' };

/**
 * Which tier is a public charge point's headline. DC fast is the rate a driver
 * actually meets on a journey; ultra-rapid is a premium tier not every car can
 * use, and an AC post is an overnight product being compared against a rapid.
 * Falling back down the list means a DC-only or AC-only operator still appears.
 */
const HEADLINE_TIER_ORDER = ['dc', 'dc_ultra', 'ac'];

/**
 * Where a row's household price lives.
 *
 * The class shape names it outright; the legacy charging shape put it in `ac`,
 * because charging at home is AC by definition. Both are read, so a committed
 * snapshot lagging the live workbook still parses.
 */
const HOME_TIER = 'ac';
const CLASS_HOME = 'household';
const homeKeyOf = (row) => (row && row.shape === 'class' ? CLASS_HOME : HOME_TIER);

function slugId(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Convert `amount` from the workbook's currency into the market's fuel
 * currency. Both `fx` figures are USD per 1 unit, so USD is the pivot.
 *
 * Returns null rather than a guess when either rate is missing — a wrong
 * currency here is the single most damaging error this feature can make, and
 * the fuel sheet has already taught us that inference is how it happens.
 */
export function convertRate(amount, from, fromFx, to, toFx) {
  if (!Number.isFinite(amount)) return null;
  if (!from || !to || from === to) return Number.isFinite(amount) ? amount : null;
  if (!Number.isFinite(fromFx) || !Number.isFinite(toFx) || fromFx <= 0 || toFx <= 0) return null;
  return +((amount * fromFx) / toFx).toFixed(6);
}

/**
 * What a kilowatt-hour can plausibly cost, in USD, anywhere on earth.
 *
 * The floor is below Iran's and Libya's subsidised household rates; the ceiling
 * is above the dearest European ultra-rapid charging. Nothing real sits outside
 * this, so anything that does is a unit error rather than a price.
 *
 * This exists because of one specific, silent, consumer-visible failure. The
 * workbook is re-denominating market by market: the Overview flips to the local
 * currency before that market's tab is rewritten, and for the hours in between
 * a row saying `0.2210` means USD while the registry says the tab is in JPY.
 * Nothing in the data is malformed — we would simply publish ¥0.221/kWh and a
 * running cost of ¥4 per 100 km, wrong by a factor of 160 and looking entirely
 * ordinary. Converted back through the fuel sheet's own rate, that reads as
 * $0.0014/kWh, which is not a price any grid charges.
 *
 * Deliberately wide. Its job is to catch a currency being wrong by orders of
 * magnitude, not to second-guess a tariff.
 */
export const PLAUSIBLE_PER_KWH_USD = { min: 0.004, max: 3 };

/** True when `amount` in `currency` is a believable per-kWh price. */
export function plausiblePerKwh(amount, usdPerUnit) {
  if (!Number.isFinite(amount) || amount <= 0) return false;
  /* No rate to check against is not evidence of a problem — a market we cannot
     price in USD is left to the other guards rather than blocked here. */
  if (!Number.isFinite(usdPerUnit) || usdPerUnit <= 0) return true;
  const usd = amount * usdPerUnit;
  return usd >= PLAUSIBLE_PER_KWH_USD.min && usd <= PLAUSIBLE_PER_KWH_USD.max;
}

/**
 * Which of a market's household providers is *the* home rate.
 *
 * A tab can carry more than one, and the newest row is not always the answer:
 *
 *   Pakistan  NEPRA's regulated tariff, effective 2025-07-01, sits against a
 *             GlobalPetrolPrices estimate dated 2025-12-01. The regulator is
 *             right and the newer row is an approximation of it. Twenty-one
 *             markets have this shape — a national utility or regulator beside
 *             the GPP series — and in twenty of them the curated row is also
 *             the newer one, so only Pakistan makes the difference visible.
 *
 *   Eurostat  A handful of markets briefly carry two household rows on the same
 *             date, the band DD series and a single band DC row left over from
 *             the old automated registry. Same source, same date, same
 *             confidence, different consumption band.
 *
 * So: a regulator beats an estimate, then the newer figure wins, and a tie goes
 * to the provider with the longer series — the one that constitutes the
 * market's actual history rather than a single row bolted onto it. That last
 * rule resolves the Eurostat pair towards band DD, which is the band this site
 * publishes, but it is a tiebreak and not a fix. Genuine ambiguity is reported
 * rather than silently resolved; see the `contention` return.
 */
export function rankHomeProviders(providers) {
  const rank = (p) => (p.latest.confidence === 'derived' ? 1 : 0);
  return providers
    .filter((p) => p.kind === 'home' && Number.isFinite(p.latest.rates[homeKeyOf(p.latest)]))
    .sort((a, b) => {
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (a.latest.date !== b.latest.date) return a.latest.date < b.latest.date ? 1 : -1;
      return b.rows.length - a.rows.length;
    });
}

/**
 * How far behind the headline row a customer class may trail and still be
 * shown as current. The sources for one tab run on different clocks — Ofgem
 * prices a UK quarter on its first day, DESNZ publishes the business bands
 * ~6 months later; Eurostat semesters land the following spring — so the
 * newest row of a well-kept tab routinely has blanks that an older row fills.
 * A year plus a semester covers every known lag. Beyond it the figure is
 * history, not a price: Ukraine's 2021 business rate must not ride along with
 * its 2024 household tariff.
 */
export const CLASS_LAG_MAX_DAYS = 400;

/**
 * The customer classes for a provider's tariff card: the latest row's value
 * for each class, or, where that row has none, the most recent earlier row
 * that does — provided it is within CLASS_LAG_MAX_DAYS of the latest row.
 * A blank in the newest row means "not yet published for this period", the
 * refresh fills it later, and until then the last published figure is the
 * current one. Mirrors `EvSheetModel.latest_for` in the refresh.
 */
export function latestClassRates(rows, latest, lagDays = CLASS_LAG_MAX_DAYS) {
  return latestClasses(rows, latest, lagDays).rates;
}

/**
 * The period each class figure is for — the latest row's date, or the date of
 * the earlier row a class was taken from. A row on the page says "since" the
 * date its own figure took effect, not the date of a row that did not carry it.
 */
export function latestClassPeriods(rows, latest, lagDays = CLASS_LAG_MAX_DAYS) {
  return latestClasses(rows, latest, lagDays).periods;
}

function latestClasses(rows, latest, lagDays) {
  const rates = { ...latest.rates };
  const periods = {};
  const cutoff = Date.parse(latest.date) - lagDays * 864e5;
  for (const cls of Object.keys(rates)) {
    if (rates[cls] != null) {
      periods[cls] = latest.date;
      continue;
    }
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      if (Date.parse(r.date) < cutoff) break;
      if (r.rates[cls] != null) {
        rates[cls] = r.rates[cls];
        periods[cls] = r.date;
        break;
      }
    }
  }
  return { rates, periods };
}

/** Latest row per provider, keeping the whole series alongside it. */
function byProvider(rows) {
  const out = new Map();
  for (const row of rows) {
    const key = row.provider;
    if (!out.has(key)) out.set(key, { provider: key, kind: row.kind, rows: [] });
    const rec = out.get(key);
    rec.rows.push(row);
    /* The most recent labelled row wins: a tab mid-migration can have the
       column filled from some date onwards, and the declared value is always
       better than what we inferred for the rows above it. */
    if (row.kind) rec.kind = row.kind;
  }
  for (const rec of out.values()) rec.latest = rec.rows[rec.rows.length - 1];
  return [...out.values()];
}

function headlineTier(rates) {
  for (const tier of HEADLINE_TIER_ORDER) {
    if (Number.isFinite(rates[tier])) return tier;
  }
  return null;
}

/**
 * One market tab → `{ home, operators, series }`, all rates still in the
 * currency the sheet published them in. Conversion happens in
 * `buildElectricityMarkets`, where the fuel side is known.
 *
 * `currency` is the market's declared default; a row carrying its own currency
 * overrides it. Nothing here falls back to "probably USD".
 */
export function readMarketTab(csv, { market, currency, readAt = null, allowZero = false }) {
  const rows = parseElectricityMarketCsv(csv, { allowZero });
  if (!rows.length) return null;

  const curOf = (row) => row.currency || currency;

  /**
   * When we last had grounds to believe this figure is current.
   *
   * The row's own `verified` where the sheet provides it. Where it does not —
   * the six-column tabs, which is all of them until the migration lands — it is
   * the date we last read the workbook, NOT the row's date.
   *
   * The row date is the period the price is *for*, and using it would make
   * every published series permanently stale by construction: Eurostat dates
   * 2025-S2 as 2025-07-01 and publishes it the following spring, so the most
   * recent figure in existence is already "400 days old" the day it lands. That
   * is precisely the mistake `DEFAULT_HOME_REVIEW_DAYS` was written to prevent,
   * and judging from the period simply relocates it. `period` still carries the
   * real answer to "what is this a price for", separately, and the page prints
   * both — the same split the committed rates have always used.
   */
  const verifiedOf = (row) => row.verified || readAt || row.date;
  const verifiedFrom = (row) => (row.verified ? 'row' : readAt ? 'bundle' : 'period');
  const providers = byProvider(rows);
  const homeRanked = rankHomeProviders(providers);
  const homeRec = homeRanked[0] || null;
  const operatorRecs = providers.filter((p) => p.kind === 'operator');

  /* Two household rows of equal standing on the same date is not something to
     resolve quietly — the tiebreak picks one, and the caller says so. */
  const contention =
    homeRanked.length > 1 &&
    homeRanked[1].latest.date === homeRec.latest.date &&
    (homeRanked[1].latest.confidence === 'derived') === (homeRec.latest.confidence === 'derived')
      ? { chosen: homeRec.provider, over: homeRanked[1].provider, date: homeRec.latest.date }
      : null;
  /* Business tariffs are read, counted and then deliberately left here. They
     are a real price for a real customer and they are not a household's — a
     commercial rate loose among the public networks would undercut the home
     row and become the page's headline. */
  const businessRows = providers.filter((p) => p.kind === 'business').length;
  const inferred = rows.filter((r) => !r.kindDeclared).length;

  const homeOf = (rec) =>
    rec && Number.isFinite(rec.latest.rates[homeKeyOf(rec.latest)])
      ? {
          provider: rec.provider,
          amount: rec.latest.rates[homeKeyOf(rec.latest)],
          /* Every customer class the utility publishes, so a page can show the
             three side by side without a second read of the sheet. Absent on the
             legacy charging shape, which had no notion of a class. */
          classes: rec.latest.shape === 'class' ? latestClassRates(rec.rows, rec.latest) : null,
          classPeriods: rec.latest.shape === 'class' ? latestClassPeriods(rec.rows, rec.latest) : null,
          currency: curOf(rec.latest),
          basis: rec.latest.basis,
          authority: rec.latest.authority,
          url: rec.latest.url,
          confidence: rec.latest.confidence === 'derived' ? 'derived' : 'official',
          verified: verifiedOf(rec.latest),
          verifiedFrom: verifiedFrom(rec.latest),
          period: rec.latest.date,
          notes: rec.latest.notes,
          source: 'sheet',
        }
      : null;

  const home = homeOf(homeRec);

  /**
   * Every household tariff in the market, best-ranked first — `home` is simply
   * this list's head.
   *
   * A market can have more than one for a reason that is not contention:
   * Malaysia is billed by three regional utilities at materially different
   * rates, and none of them is "the" Malaysian price. `rankHomeProviders` still
   * decides which one headlines the market page, because a page needs one
   * figure; this list exists so the surfaces that can show all of them do,
   * rather than presenting the winner as the whole country.
   *
   * Single-tariff markets — 133 of the 134 today — get a one-entry list, so
   * every consumer can treat this as the general case without branching.
   */
  const homeAll = homeRanked.map(homeOf).filter(Boolean);

  const operators = [];
  for (const rec of operatorRecs) {
    const tier = headlineTier(rec.latest.rates);
    if (!tier) continue;
    operators.push({
      id: `${market}-${slugId(rec.provider)}`,
      network: rec.provider,
      speed: TIER_SPEED[tier],
      /* Every tier the operator publishes, so the page can say what else is on
         offer without a second read of the sheet. */
      tiers: { ...rec.latest.rates },
      adhoc: { amount: rec.latest.rates[tier], currency: curOf(rec.latest), unit: 'per_kwh' },
      source: rec.latest.url,
      verified: verifiedOf(rec.latest),
      verifiedFrom: verifiedFrom(rec.latest),
      confidence: rec.latest.confidence === 'derived' ? 'derived' : 'official',
      notes: rec.latest.notes,
      from: 'sheet',
    });
  }

  /* The series, per provider, oldest first. A single-point market gets a
     one-point series; the page decides that is not worth a chart. Business
     rows are excluded here too — they would draw a second, lower line that
     looks like a cheaper way to charge at home. */
  const series = [];
  let droppedPoints = 0;
  for (const p of providers) {
    if (p.kind !== 'home' && p.kind !== 'operator') continue;
    const points = p.rows
      .map((r) => {
        const tier = p.kind === 'home' ? homeKeyOf(r) : headlineTier(r.rates);
        const value = tier ? r.rates[tier] : null;
        return Number.isFinite(value)
          ? { date: r.date, value, tier, currency: curOf(r), notes: r.notes }
          : null;
      })
      .filter(Boolean);
    if (!points.length) continue;

    /* One axis, one unit — and where a tab holds two, the chart takes whichever
       has more readings rather than whichever is newest.
     *
     * Both cases are real and they pull in opposite directions. A market being
     * re-denominated has a long tail in the old currency and a couple of rows
     * in the new one. The UK has the reverse: 26 Eurostat readings in GBP and
     * then a single GlobalPetrolPrices row in USD, which the sheet itself flags
     * as a source change and "not comparable with the rows above". Taking the
     * newest currency would trade 26 readings for one and leave the market with
     * no chart at all — the worse outcome of the two, and the permanent one,
     * since a source change never resolves itself the way a migration does.
     *
     * The published rate is unaffected either way: it comes from the newest row
     * regardless, and is converted for the page. This only decides what is
     * drawn, and the card states the range and the omissions. */
    const byCurrency = new Map();
    for (const pt of points) {
      if (!byCurrency.has(pt.currency)) byCurrency.set(pt.currency, []);
      byCurrency.get(pt.currency).push(pt);
    }
    let kept = points;
    if (byCurrency.size > 1) {
      const latest = points[points.length - 1].currency;
      kept = [...byCurrency.values()].reduce((best, run) =>
        run.length > best.length || (run.length === best.length && run[0].currency === latest) ? run : best,
      );
      droppedPoints += points.length - kept.length;
    }

    series.push({ label: p.provider, kind: p.kind, currency: kept[0].currency, points: kept });
  }

  return {
    market,
    currency,
    home,
    homeAll,
    operators,
    series,
    businessRows,
    inferredKinds: inferred,
    droppedPoints,
  };
}

/** First/last/min/max over a series, plus the change between the ends. */
export function seriesStats(points) {
  if (!points || points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  let min = points[0];
  let max = points[0];
  for (const p of points) {
    if (p.value < min.value) min = p;
    if (p.value > max.value) max = p;
  }
  const changePct = first.value > 0 ? +(((last.value - first.value) / first.value) * 100).toFixed(1) : null;
  return { first, last, min, max, changePct, n: points.length };
}

/**
 * Whether a home rate should displace the committed one.
 *
 * Curated beats everything: a national regulator's published tariff is a better
 * answer to "what does the next kWh cost" than a cross-country average, and it
 * is the only kind of source that exists for most of the world. After that the
 * sheet leads, except where it would trade a fresh figure for a stale one.
 */
export function chooseHomeRate(sheetRate, committed, today) {
  if (committed && committed.manual) return { rate: committed, from: 'curated' };
  if (!sheetRate) return committed ? { rate: committed, from: 'committed' } : { rate: null, from: null };
  if (!committed) return { rate: sheetRate, from: 'sheet' };

  const sheetStale = isVerificationStale(sheetRate.verified, today, homeReviewDays(sheetRate));
  const committedStale = isVerificationStale(committed.verified, today, homeReviewDays(committed));
  if (sheetStale && !committedStale) return { rate: committed, from: 'committed-fresher' };
  return { rate: sheetRate, from: 'sheet' };
}

/**
 * The whole workbook → `{ markets, warnings, skipped }`.
 *
 * @param {{sheets: Record<string,string>}} bundle  electricity bundle
 * @param {{
 *   fuelMarkets: Array<{iso2:string,name:string,slug:string,currency:string,fx:number|null}>,
 *   catalog?: Array<{iso2:string,name:string,slug?:string,currency?:string,fx?:number|null}>,
 *   committedRates?: Record<string, object>,
 *   today: string,
 *   readAt?: string,   when the bundle was fetched; see `verifiedOf`
 * }} opts
 */
export function buildElectricityMarkets(bundle, { fuelMarkets, catalog = [], committedRates = {}, today, readAt = null }) {
  const sheets = (bundle && bundle.sheets) || {};
  const overviewCsv = sheets[ELECTRICITY_OVERVIEW_TAB] || sheets.overview || '';
  const overview = parseElectricityOverview(overviewCsv);

  /* Join on the workbook slug. Fuel markets win when present (FX + comparison);
     the petrol COUNTRIES catalog (and electricity-only extras) cover tabs the
     fuel build skipped or never carried. */
  const byKey = identityByTabKey(fuelMarkets, catalog);

  const markets = {};
  const warnings = [];
  const skipped = [];

  for (const [key, meta] of Object.entries(overview)) {
    if (!meta.live) continue;
    const csv = sheets[key];
    if (!csv) {
      skipped.push({ market: key, reason: 'no tab in bundle' });
      continue;
    }
    const identity = byKey.get(key) || ELECTRICITY_ONLY_MARKETS[key] || null;
    if (!identity || !identity.iso2) {
      skipped.push({ market: key, reason: 'no iso2 mapping' });
      continue;
    }
    /* Fuel identity includes FX and is the comparison currency. A catalog hit
       without FX must not steal the unit — Overview declared USD while COUNTRIES
       says EUR would republish a dollar tariff as euros. */
    const hasFuelFx = Number.isFinite(identity.fx) && identity.fx > 0;
    const displayCurrency = hasFuelFx && identity.currency
      ? identity.currency
      : meta.currency || identity.currency || 'USD';
    const displayFx = hasFuelFx
      ? identity.fx
      : displayCurrency === 'USD'
        ? 1
        : meta.fx;
    const fuelMarket = {
      iso2: identity.iso2,
      name: identity.name || titleFromTabKey(key),
      slug: identity.slug || urlSlug(identity.name || key),
      currency: displayCurrency,
      fx: displayFx,
    };

    const read = readMarketTab(csv, { market: key, currency: meta.currency, readAt });
    if (!read) {
      skipped.push({ market: key, reason: 'no usable rows' });
      continue;
    }

    /**
     * USD per 1 unit of `cur`, from the best source we have for it.
     *
     * USD is the pivot, so it is 1 by definition and needs no declared rate —
     * which matters more than it sounds. Mid-migration the workbook's Overview
     * briefly carried USD markets with a blank `fx_rate`, and requiring a rate
     * for the pivot currency refused 24 conversions that needed no arithmetic
     * beyond dividing by the fuel sheet's own rate.
     *
     * The fuel sheet's rate wins for the fuel currency: it is the number the
     * rest of the site already prices against, and using a second opinion for
     * it would make the electricity figure disagree with the petrol one.
     */
    const usdPerUnit = (cur) => {
      if (!cur) return null;
      if (cur === 'USD') return 1;
      if (cur === fuelMarket.currency) return fuelMarket.fx;
      if (cur === meta.currency) return meta.fx;
      return null;
    };

    /** Into the fuel market's currency, from whatever the row was published in. */
    const toFuel = (amount, from) => {
      const cur = from || meta.currency;
      if (cur === fuelMarket.currency) return amount;
      return convertRate(amount, cur, usdPerUnit(cur), fuelMarket.currency, usdPerUnit(fuelMarket.currency));
    };
    const convertClasses = (classes, from) => {
      if (!classes || typeof classes !== 'object') return classes;
      const out = {};
      for (const [k, v] of Object.entries(classes)) {
        if (!Number.isFinite(v)) continue;
        const c = toFuel(v, from);
        if (c != null) out[k] = +c.toFixed(4);
      }
      return out;
    };

    /* The guard against a tab whose rows have not caught up with the Overview's
       re-denomination. Checked after conversion, in the currency we would
       actually publish, so it catches an error introduced at either end. */
    const believable = (amount) => plausiblePerKwh(amount, usdPerUnit(fuelMarket.currency));

    let home = null;
    if (read.home) {
      const amount = toFuel(read.home.amount, read.home.currency);
      if (amount == null) {
        warnings.push(
          `${key}: cannot convert ${read.home.currency} → ${fuelMarket.currency} (no declared fx); home rate not taken from the sheet`,
        );
      } else if (!believable(amount)) {
        warnings.push(
          `${key}: sheet home rate reads as ${amount} ${fuelMarket.currency}/kWh, outside any plausible ` +
            `price — the tab is probably still denominated in ${read.home.currency !== meta.currency ? read.home.currency : 'the previous currency'}; not taken from the sheet`,
        );
      } else {
        home = {
          ...read.home,
          amount: +amount.toFixed(4),
          currency: fuelMarket.currency,
          classes: convertClasses(read.home.classes, read.home.currency),
          /* Published tariffs run on their publisher's cadence, not a 45-day
             countdown — see DEFAULT_HOME_REVIEW_DAYS. */
          reviewDays: DEFAULT_HOME_REVIEW_DAYS,
        };
      }
    }

    /* The market's other household tariffs, converted on exactly the same terms
       — same fx, same plausibility band. A regional utility that cannot be
       published in the market's own currency is dropped rather than shown in a
       foreign one, and said so; the headline's own failure is already reported
       above, so it is not reported twice. */
    const homeAll = [];
    for (const h of read.homeAll || []) {
      const converted = toFuel(h.amount, h.currency);
      if (converted == null || !believable(converted)) {
        if (!read.home || h.provider !== read.home.provider) {
          warnings.push(
            `${key}: ${h.provider} reads as ${converted == null ? 'unconvertible' : `${converted} ${fuelMarket.currency}/kWh`}; not published`,
          );
        }
        continue;
      }
      homeAll.push({
        ...h,
        amount: +converted.toFixed(4),
        currency: fuelMarket.currency,
        classes: convertClasses(h.classes, h.currency),
        reviewDays: DEFAULT_HOME_REVIEW_DAYS,
      });
    }

    const networks = [];
    for (const op of read.operators) {
      const amount = toFuel(op.adhoc.amount, op.adhoc.currency);
      if (amount == null) {
        warnings.push(`${key}: cannot convert ${op.network} into ${fuelMarket.currency}; skipped`);
        continue;
      }
      if (!believable(amount)) {
        warnings.push(
          `${key}: ${op.network} reads as ${amount} ${fuelMarket.currency}/kWh, outside any plausible price; skipped`,
        );
        continue;
      }
      networks.push({
        ...op,
        iso2: fuelMarket.iso2,
        adhoc: { ...op.adhoc, amount: +amount.toFixed(4), currency: fuelMarket.currency },
      });
    }

    const choice = chooseHomeRate(home, committedRates[fuelMarket.iso2] || null, today);
    if (choice.from === 'committed-fresher') {
      warnings.push(`${key}: sheet home rate is stale; kept the committed figure`);
    }

    if (read.droppedPoints) {
      warnings.push(
        `${key}: ${read.droppedPoints} reading(s) published in a different currency to the rest of the ` +
          'series; left off the chart rather than plotted against the wrong axis',
      );
    }

    markets[fuelMarket.iso2] = {
      iso2: fuelMarket.iso2,
      market: key,
      name: fuelMarket.name,
      /* The market's declared default. Each series carries its own unit, which
         is what the chart reads — never the fuel currency. */
      seriesCurrency: meta.currency,
      seriesFx: meta.fx,
      homeRate: choice.rate,
      homeRateFrom: choice.from,
      /**
       * Every household tariff to show for this market, headline first.
       *
       * Only populated from the sheet's full list when the sheet actually won
       * `chooseHomeRate`. A curated or committed rate beating the sheet means
       * the headline and the list would come from different sources, and a page
       * listing three sheet utilities under a registry headline would be
       * showing two answers to one question. In that case — and in the 133
       * single-tariff markets — this is just the chosen rate on its own.
       */
      homeRates:
        choice.from === 'sheet' && homeAll.length > 1
          ? homeAll
          : choice.rate
            ? [choice.rate]
            : [],
      networks,
      series: read.series,
      notes: meta.notes,
      /* Migration telemetry: how much of this tab still needs its kind guessed,
         and how many rows we are correctly declining to publish. */
      inferredKinds: read.inferredKinds,
      businessRows: read.businessRows,
      droppedPoints: read.droppedPoints,
    };
  }

  return { markets, warnings, skipped };
}
