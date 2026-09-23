/**
 * The jet fuel bundle → what the `/jet-fuel` page needs, per market.
 *
 * Deliberately small. The electricity builder carries the EV cost model, fuel
 * comparisons and a currency migration; none of that applies here. A jet fuel
 * market is: who you are (from the petrol catalogue — flag, name, slug,
 * region), what the workbook declares (currency, USD rate) and what the tab
 * says (prices by airport or benchmark, domestic and international, plus their history).
 *
 * Rates stay in the currency the workbook published them in. The page ranks
 * in USD through `fx` (USD per 1 unit, from the Overview) and paints the
 * reader's display currency and volume unit client-side.
 *
 * Pure: no fs, no fetch, no clock.
 */

import { ELECTRICITY_OVERVIEW_TAB, parseElectricityOverview } from '../../api/_lib/electricity-sheet.js';
import { identityForElectricityTab, readMarketTab } from './electricity-data.mjs';

/**
 * A plausible litre of jet fuel anywhere, in USD. The Gulf Coast spot bottomed
 * near USD 0.2 in April 2020 and peaked near 1.4 in 2022; airport prices sit a
 * little above spot. Anything outside the band is a units mistake — a price per
 * kilolitre (India publishes that way), per gallon, or an inverted fx_rate —
 * and is refused with a warning rather than ranked.
 */
export const JETFUEL_BOUNDS_USD = [0.15, 4];

export function plausiblePerLitre(amount, usdPerUnit) {
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (!Number.isFinite(usdPerUnit) || usdPerUnit <= 0) return true;
  const usd = amount * usdPerUnit;
  return usd >= JETFUEL_BOUNDS_USD[0] && usd <= JETFUEL_BOUNDS_USD[1];
}

/**
 * @param bundle  `{ sheets: { Overview, <market>… }, fetchedAt }` — tabs already
 *                mapped to the class shape by `mapJetFuelCsv`
 * @param opts.fuelMarkets  the petrol markets from `buildMarkets` (identity + region)
 * @param opts.catalog      the petrol COUNTRIES catalogue, for tabs the fuel build skipped
 * @returns `{ markets: [...], warnings: [], skipped: [] }` — markets ready for
 *          `renderIndex(markets, { utility: UTILITIES.jetfuel })`
 */
export function buildJetFuelMarkets(bundle, { fuelMarkets = [], catalog = [], readAt = null } = {}) {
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
    const read = readMarketTab(csv, { market: key, currency: meta.currency, readAt });
    if (!read || !read.home) {
      skipped.push({ market: key, reason: 'no usable domestic row' });
      continue;
    }
    const fx = meta.currency === 'USD' ? 1 : meta.fx;
    if (!Number.isFinite(fx) || fx <= 0) {
      warnings.push(`${key}: Overview declares no fx_rate for ${meta.currency}; ranked last`);
    }
    const bad = read.homeAll.find((h) => !plausiblePerLitre(h.amount, fx));
    if (bad) {
      warnings.push(
        `${key}: ${bad.provider} ${bad.amount} ${meta.currency}/L is outside any plausible price ` +
          `(USD ${JETFUEL_BOUNDS_USD[0]}–${JETFUEL_BOUNDS_USD[1]}); market skipped — check units and fx_rate`,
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
      homeRates: read.homeAll.map((h) => ({
        provider: h.provider,
        amount: h.amount,
        classes: h.classes,
        classPeriods: h.classPeriods,
        currency: h.currency || meta.currency,
        period: h.period,
        basis: h.basis,
        authority: h.authority,
        url: h.url,
        verified: h.verified,
      })),
      series: read.series,
      indexable: true,
      cheapestCharge: null,
    });
  }

  markets.sort((a, b) => a.name.localeCompare(b.name));
  return { markets, warnings, skipped };
}
