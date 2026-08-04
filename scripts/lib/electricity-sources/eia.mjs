/**
 * US EIA — average retail price of electricity, residential sector, monthly.
 *
 * Form EIA-861M: total residential revenue ÷ total residential sales. An all-in
 * revenue-weighted average, which is the closest US analogue to the Eurostat
 * band — it includes fixed charges spread over consumption rather than isolating
 * a marginal rate, so it errs high for a marginal cost-to-charge. Stated on the
 * page rather than corrected for.
 *
 * Needs a free API key (https://www.eia.gov/opendata/register.php). Without one
 * this adapter reports itself unavailable and the pipeline carries on — the
 * curated US entry then stands. It never fails the run: a missing optional key
 * must not take out the 37 markets that do not need it.
 */

const ENDPOINT = 'https://api.eia.gov/v2/electricity/retail-sales/data/';

export default {
  id: 'eia',
  label: 'U.S. Energy Information Administration',
  /* Monthly series, published on about a two-month lag. */
  reviewDays: 120,

  async fetchRates() {
    const key = process.env.EIA_API_KEY;
    if (!key) {
      return { rows: [], note: 'skipped — set EIA_API_KEY to enable (free: eia.gov/opendata/register.php)' };
    }

    const url =
      `${ENDPOINT}?api_key=${encodeURIComponent(key)}&frequency=monthly&data[0]=price` +
      '&facets[sectorid][]=RES&facets[stateid][]=US' +
      '&sort[0][column]=period&sort[0][direction]=desc&length=1';

    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`EIA HTTP ${res.status}`);
    const body = await res.json();
    const row = body && body.response && body.response.data && body.response.data[0];
    if (!row || !Number.isFinite(+row.price)) throw new Error('EIA returned no usable price row');

    /* EIA quotes cents per kWh. Publishing 17.45 as a dollar price would make US
       home charging look forty times worse than petrol, so assert the unit. */
    if (!/cents/i.test(row['price-units'] || '')) {
      throw new Error(`EIA price units changed: ${row['price-units']}`);
    }

    return {
      rows: [
        {
          iso2: 'US',
          name: 'United States',
          amount: +(+row.price / 100).toFixed(4),
          basis: 'Residential sector average revenue per kWh, all-in (Form EIA-861M)',
          period: row.period,
          authority: 'U.S. Energy Information Administration',
          url: 'https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a',
          confidence: 'official',
          dataset: 'electricity/retail-sales',
        },
      ],
      note: `US ${row.period}: ${row.price} ¢/kWh`,
    };
  },
};
