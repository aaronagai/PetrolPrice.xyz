/**
 * The gas bundle → what the `/natural-gas` page needs, per market.
 *
 * The same read as water (`buildTariffMarkets`): identity from the petrol
 * catalogue, currency and USD rate from the Overview, household figures and
 * their history from the tab. Only the plausibility band and the unit differ.
 *
 * Pure: no fs, no fetch, no clock.
 */

import { buildTariffMarkets } from './water-data.mjs';

/**
 * A plausible all-in household kWh of gas, in USD: Georgia (~0.018) and
 * Türkiye at the bottom, Sweden's 2022 peak (~0.35) near the top. Outside the
 * band is a units mistake — per GJ, per m³, an inverted fx_rate — not a price.
 * The pipeline's guard (`gas-refresh.py` BOUNDS_USD) uses the same band.
 */
export const GAS_BOUNDS_USD = [0.005, 0.6];

/** @returns `{ markets, warnings, skipped }` for `renderIndex(markets, { utility: UTILITIES.gas })` */
export function buildGasMarkets(bundle, opts = {}) {
  return buildTariffMarkets(bundle, { ...opts, bounds: GAS_BOUNDS_USD, unit: 'kWh', allowZero: false });
}
