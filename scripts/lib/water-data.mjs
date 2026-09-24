/**
 * The water bundle → what the `/water` page needs, per market.
 *
 * Deliberately small. The electricity builder carries the EV cost model, fuel
 * comparisons and a currency migration; none of that applies here. A water
 * market is: who you are (from the petrol catalogue — flag, name, slug,
 * region), what the workbook declares (currency, USD rate) and what the tab
 * says (household tariffs by provider and customer class, plus their history).
 *
 * Rates stay in the currency the workbook published them in. The page ranks
 * in USD through `fx` (USD per 1 unit, from the Overview) and paints the
 * reader's display currency client-side, exactly as the electricity index does.
 *
 * Pure: no fs, no fetch, no clock.
 */

import { ELECTRICITY_OVERVIEW_TAB, parseElectricityOverview } from '../../api/_lib/electricity-sheet.js';
import { identityForElectricityTab, readMarketTab } from './electricity-data.mjs';

/**
 * A plausible all-in cubic metre anywhere on earth, in USD: heavily subsidised
 * Egyptian and Gulf tariffs at the bottom (Egypt is ~USD 0.02), Denmark (~USD 10)
 * near the top.
 * Zero is allowed separately — it is a published price in Ireland, not an
 * error. Anything else outside the band is a units mistake (litres, gallons,
 * an inverted fx_rate) and is refused with a warning rather than ranked.
 */
export const WATER_BOUNDS_USD = [0.01, 15];

export function plausiblePerM3(amount, usdPerUnit) {
  return plausibleIn(WATER_BOUNDS_USD, amount, usdPerUnit, true);
}

function plausibleIn(bounds, amount, usdPerUnit, allowZero) {
  if (!Number.isFinite(amount)) return false;
  if (amount === 0) return allowZero;
  if (!Number.isFinite(usdPerUnit) || usdPerUnit <= 0) return amount > 0;
  const usd = amount * usdPerUnit;
  return usd >= bounds[0] && usd <= bounds[1];
}

/**
 * @param bundle  `{ sheets: { Overview, <market>… }, fetchedAt }`
 * @param opts.fuelMarkets  the petrol markets from `buildMarkets` (identity + region)
 * @param opts.catalog      the petrol COUNTRIES catalogue, for tabs the fuel build skipped
 * @returns `{ markets: [...], warnings: [], skipped: [] }` — markets ready for
 *          `renderIndex(markets, { utility: UTILITIES.water })`
 */
export function buildWaterMarkets(bundle, opts = {}) {
  return buildTariffMarkets(bundle, { ...opts, bounds: WATER_BOUNDS_USD, unit: 'm³', allowZero: true });
}

/**
 * The same read for any utility workbook on this shape (water, natural gas):
 * `bounds` is the plausible USD range for one `unit`, and `allowZero` says
 * whether a published 0 is a price (Irish water) or a mistake.
 */
export function buildTariffMarkets(
  bundle,
  { fuelMarkets = [], catalog = [], readAt = null, bounds, unit, allowZero = false } = {},
) {
  const sheets = (bundle && bundle.sheets) || {};
  const overview = parseElectricityOverview(sheets[ELECTRICITY_OVERVIEW_TAB] || sheets.overview || '');
  const markets = [];
  const warnings = [];
  const skipped = [];

  for (const [key, meta] of Object.entries(overview)) {
    if (!meta.live) continue;
    const csv = sheets[key];
    if (!csv) {
      skipped.push({ market: key, reason: 'no tab in bundle' });
      continue;
    }
    const identity = identityForElectricityTab(key, { fuelMarkets, catalog });
    if (!identity || !identity.iso2) {
      skipped.push({ market: key, reason: 'no iso2 mapping' });
      continue;
    }
    const read = readMarketTab(csv, { market: key, currency: meta.currency, readAt, allowZero });
    if (!read || !read.home) {
      skipped.push({ market: key, reason: 'no usable household row' });
      continue;
    }
    const fx = meta.currency === 'USD' ? 1 : meta.fx;
    if (!Number.isFinite(fx) || fx <= 0) {
      warnings.push(`${key}: Overview declares no fx_rate for ${meta.currency}; ranked last`);
    }
    const bad = read.homeAll.find((h) => !plausibleIn(bounds, h.amount, fx, allowZero));
    if (bad) {
      warnings.push(
        `${key}: ${bad.provider} household ${bad.amount} ${meta.currency}/${unit} is outside any plausible price ` +
          `(USD ${bounds[0]}–${bounds[1]}); market skipped — check units and fx_rate`,
      );
      skipped.push({ market: key, reason: 'implausible price' });
      continue;
    }
    const fuel = fuelMarkets.find((m) => m.iso2 === identity.iso2) || null;
    markets.push({
      key,
      iso2: identity.iso2,
      name: identity.name || key,
      slug: identity.slug || key,
      region: fuel && fuel.region ? fuel.region : null,
      group: meta.group,
      currency: meta.currency,
      fx: Number.isFinite(fx) && fx > 0 ? fx : null,
      provider: read.home.provider,
      /* One entry per utility — a country billed by several appears once each. */
      homeRates: read.homeAll.map((h) => ({
        provider: h.provider,
        amount: h.amount,
        classes: h.classes,
        classPeriods: h.classPeriods,
        currency: h.currency || meta.currency,
        period: h.period,
        /* The workbook writes "m3" (a sheet cell is not a typesetter); the page
           shows the unit it uses everywhere else. */
        basis: h.basis ? h.basis.replace(/\bm3\b/g, 'm³') : h.basis,
        authority: h.authority,
        url: h.url,
        verified: h.verified,
      })),
      series: read.series,
      /* The page gates indexing on this; every market with a household
         figure earns its row, there is no separate coverage claim to police. */
      indexable: true,
      cheapestCharge: null,
    });
  }

  markets.sort((a, b) => a.name.localeCompare(b.name));
  return { markets, warnings, skipped };
}
