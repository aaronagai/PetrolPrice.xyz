/**
 * Eurostat nrg_pc_204 — household electricity prices, semi-annual.
 *
 * One series and only one, so every market is comparable:
 *
 *   nrg_cons = KWH2500-4999   band DC — the typical household band
 *   tax      = I_TAX          all taxes and levies included
 *   currency = NAC            national currency, matching our fuel prices
 *
 * WHY BAND DC — AND WHY THIS CHANGED BACK.
 *
 * This briefly used DD (5 000–14 999 kWh/yr), the band a household lands in once
 * it charges an EV at home. That was correct while the product was "what does
 * charging an EV cost". The product is now the general household electricity
 * price — the number GlobalPetrolPrices publishes — and DC is what that means:
 * around 3 500 kWh a year, where the typical European household actually sits.
 *
 * The rule is that the band must match the question. DD answers "what does the
 * next kWh cost a household that already owns an EV", which is a narrower
 * question than the one the site now asks. Publishing DD as a general household
 * price would overstate consumption for almost every household on the page.
 *
 * Consequence, stated plainly because it is consumer-visible: this moves every
 * European figure back. DC runs roughly 10% above DD across western Europe,
 * where fixed network and levy costs spread over fewer kWh — but the spread is
 * wide and it is not one-directional. Markets with increasing-block residential
 * tariffs move the other way: Türkiye and Hungary are cheaper at DC, because
 * their protected first block is where a typical household stays.
 *
 * If the EV comparison ever becomes the product again, this is the one constant
 * to change — and `ev-expand.py` in the dashboard repo carries the same constant
 * and must change with it, or the sheet and the site publish different bands.
 *
 * Tax-inclusive is not a preference. Our fuel prices are retail pump prices that
 * include tax; an ex-tax kWh price would tilt every petrol-vs-electricity
 * comparison in electricity's favour.
 *
 * We ask for several periods rather than just the latest because Eurostat does
 * not publish every country on the same day. Iceland runs a release behind the
 * EU27 and, read at `lastTimePeriod=1`, simply vanishes — a country dropped for
 * being slow, not for being unavailable. Each market therefore reports its own
 * most recent non-null period, and the page says which.
 */

/** Band DC. Overridable only so a migration can diff one band against another. */
export const HOUSEHOLD_BAND = 'KWH2500-4999';

const BAND_LABEL = {
  'KWH5000-14999': 'band DD (5 000–14 999 kWh/year)',
  'KWH2500-4999': 'band DC (2 500–4 999 kWh/year)',
};

const BASE =
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nrg_pc_204' +
  '?format=JSON&lang=EN&tax=I_TAX&currency=NAC';

/** How many half-years back to accept a figure from. Beyond this it is history. */
const PERIODS = 4;

/** Eurostat geo codes that differ from ISO 3166-1 alpha-2. */
const GEO_TO_ISO2 = { EL: 'GR', UK: 'GB' };

/** Not countries. They carry no data today, but never let one through as a market. */
const AGGREGATES = new Set(['EU27_2020', 'EA', 'EU28', 'EU27_2007']);

/**
 * JSON-stat flattens every dimension into a single index. Row-major over `d.id`,
 * so a dimension's stride is the product of the sizes that follow it.
 *
 * The old version of this file dodged the arithmetic by filtering every
 * dimension to one value, which made the flat index equal the geo index. That
 * broke the moment we asked for more than one period, and it broke silently —
 * prices attributed to the wrong countries. Do the real calculation.
 */
function makeIndexer(d) {
  const sizes = d.size;
  const strides = sizes.map((_, i) => sizes.slice(i + 1).reduce((a, b) => a * b, 1));
  return (coords) => d.id.reduce((acc, dim, i) => acc + coords[dim] * strides[i], 0);
}

export default {
  id: 'eurostat',
  label: 'Eurostat',
  /* Semi-annual releases, and a country is often a release behind. */
  reviewDays: 210,

  async fetchRates({ band = HOUSEHOLD_BAND } = {}) {
    const url = `${BASE}&nrg_cons=${encodeURIComponent(band)}&lastTimePeriod=${PERIODS}`;
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`Eurostat HTTP ${res.status}`);
    const d = await res.json();

    const at = makeIndexer(d);

    /* Every dimension we pinned must actually be pinned. If Eurostat widens one,
       stop rather than average two tax treatments into a single "price". */
    const sizeOf = Object.fromEntries(d.id.map((k, i) => [k, d.size[i]]));
    for (const dim of d.id) {
      if (dim !== 'geo' && dim !== 'time' && sizeOf[dim] !== 1) {
        throw new Error(`Eurostat returned ${sizeOf[dim]} values for '${dim}'; the query is no longer a single series`);
      }
    }

    /* Newest first, so the first hit per country is its latest published figure. */
    const times = Object.entries(d.dimension.time.category.index)
      .sort((a, b) => b[1] - a[1])
      .map(([period, idx]) => ({ period, idx }));

    const pinned = Object.fromEntries(
      d.id.filter((k) => k !== 'geo' && k !== 'time').map((k) => [k, 0]),
    );

    const { index: geoIndex, label: geoLabel } = d.dimension.geo.category;
    const rows = [];

    for (const [geo, gi] of Object.entries(geoIndex)) {
      if (AGGREGATES.has(geo)) continue;
      for (const { period, idx } of times) {
        const value = d.value[at({ ...pinned, geo: gi, time: idx })];
        if (value == null) continue;
        rows.push({
          iso2: GEO_TO_ISO2[geo] || geo,
          name: geoLabel[geo],
          amount: +value.toFixed(4),
          basis: `Household, ${BAND_LABEL[band] || band}, all taxes and levies included`,
          period,
          authority: 'Eurostat',
          url: 'https://ec.europa.eu/eurostat/databrowser/view/nrg_pc_204/default/table',
          confidence: 'official',
          dataset: 'nrg_pc_204',
        });
        break;
      }
    }

    const latest = times[0] ? times[0].period : null;
    const behind = rows.filter((r) => r.period !== latest).map((r) => `${r.iso2}@${r.period}`);
    return {
      rows,
      note:
        `latest period ${latest}` +
        (behind.length ? `; ${behind.length} market(s) a release behind: ${behind.join(', ')}` : ''),
    };
  },
};
