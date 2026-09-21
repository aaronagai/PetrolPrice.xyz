/**
 * Household natural-gas prices from Eurostat, in the shape the workbook wants.
 *
 * Deliberately the same source and the same band discipline as electricity:
 * `nrg_pc_202` is the gas twin of `nrg_pc_204`, published on the same bi-annual
 * schedule with the same tax and currency dimensions. Band **D2** (20–199 GJ a
 * year) is the household-with-gas-heating band and the direct analogue of
 * electricity's DC — the bands are not interchangeable, and picking the wrong
 * one shifts a whole market rather than failing, which is the mistake
 * `electric/REFRESH_SOURCES.md` documents at length.
 *
 * Eurostat serves kWh directly (`unit=KWH`), so nothing here converts from
 * gigajoules — a hand-rolled GJ→kWh factor would be one more place to be
 * quietly wrong.
 */

export const EUROSTAT_GAS = {
  dataset: 'nrg_pc_202',
  band: 'GJ20-199', // band D2 — household with gas heating
  unit: 'KWH',
  tax: 'I_TAX', // all taxes and levies in, matching electricity and water
  siec: 'G3000', // natural gas
};

const BASE = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data';

/**
 * Eurostat's geo codes are mostly ISO 3166-1 alpha-2, with two long-standing
 * exceptions. Aggregates are dropped rather than mapped.
 */
const GEO_TO_ISO2 = { EL: 'GR', UK: 'GB' };
const AGGREGATES = new Set(['EU27_2020', 'EA', 'EU28', 'EU27_2007']);

/** @param {{currency?: string, lastPeriods?: number}} [opts] */
export function gasPriceUrl(opts = {}) {
  const params = new URLSearchParams({
    format: 'JSON',
    lang: 'EN',
    nrg_cons: EUROSTAT_GAS.band,
    unit: EUROSTAT_GAS.unit,
    tax: EUROSTAT_GAS.tax,
    siec: EUROSTAT_GAS.siec,
    currency: opts.currency || 'NAC',
    lastTimePeriod: String(opts.lastPeriods || 1),
  });
  return `${BASE}/${EUROSTAT_GAS.dataset}?${params}`;
}

/**
 * Turn a Eurostat JSON-stat response into `{ period, markets }`.
 *
 * JSON-stat is a flat value map keyed by the row-major index across every
 * dimension, so a response pinned to one band/unit/tax/currency and one period
 * reduces to "geo index -> value". Pinning is done in the URL rather than here
 * so a caller cannot accidentally mix two bands into one table.
 *
 * @param {object} json
 * @returns {{period: string|null, markets: Record<string, number>}}
 */
export function parseEurostatGas(json) {
  const geo = json?.dimension?.geo?.category;
  const values = json?.value;
  if (!geo?.index || !values) return { period: null, markets: {} };

  const timeIndex = json?.dimension?.time?.category?.index || {};
  const period = Object.keys(timeIndex)[0] || null;

  /* A response covering several periods would make "geo index -> value" wrong,
     because time varies fastest. Refuse rather than silently mis-key. */
  if (Object.keys(timeIndex).length > 1) {
    throw new Error(
      `parseEurostatGas: ${Object.keys(timeIndex).length} periods in one response — pin lastTimePeriod=1`,
    );
  }

  const markets = {};
  for (const [code, idx] of Object.entries(geo.index)) {
    if (AGGREGATES.has(code)) continue;
    const raw = values[String(idx)];
    if (raw == null) continue; // Eurostat omits, rather than zeroes, a market it has no price for
    const price = Number(raw);
    if (!Number.isFinite(price) || price <= 0) continue;
    markets[GEO_TO_ISO2[code] || code] = price;
  }
  return { period, markets };
}

/**
 * Eurostat labels its bi-annual periods `2025-S2`. The workbook wants a date,
 * and the honest one is the *start* of the half-year the price covers:
 * S1 = 1 January, S2 = 1 July. Dating it to the publication date instead would
 * imply the price was observed months after the period it describes.
 *
 * @param {string} period e.g. "2025-S2"
 * @returns {string|null} ISO date
 */
export function periodToDate(period) {
  const m = /^(\d{4})-S([12])$/.exec(String(period || '').trim());
  if (!m) return null;
  return `${m[1]}-${m[2] === '1' ? '01' : '07'}-01`;
}
