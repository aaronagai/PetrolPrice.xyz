/**
 * EV charging cost model — see EV-CHARGING-PLAN.md.
 *
 * Pure: no fs, no fetch, no env. `today` is always passed in, never read from
 * the clock, so the staleness tests can't drift into passing by accident.
 *
 * The one rule this file exists to enforce: home and public charging are
 * different products and are never averaged. Public fast charging runs 2–4× the
 * home rate, so a blended "EV price" would make EVs look cheaper than they are —
 * the single error we can't afford when accuracy is the whole pitch.
 */

/** Tariffs move without notice, so an unverified entry is not a current price. */
export const MAX_VERIFY_AGE_DAYS = 45;

/** Stated on every surface that uses them. Never silently applied. */
export const DEFAULT_KWH_PER_100KM = 18;
export const DEFAULT_L_PER_100KM = 7.0;

/**
 * Converting per-minute billing to per-kWh needs an assumed charge rate, and the
 * assumption does most of the work — a car pulling 50 kW pays double one pulling
 * 100 kW for the same electricity. We convert only so a row can be ranked, and
 * flag it so the page can say so.
 */
export const ASSUMED_CHARGE_KW = 100;

export function daysBetween(fromISO, toISO) {
  const a = Date.parse(`${fromISO}T00:00:00Z`);
  const b = Date.parse(`${toISO}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

/** A tariff we haven't re-read recently is stale data pretending to be live. */
export function isVerificationStale(verified, today, maxAgeDays = MAX_VERIFY_AGE_DAYS) {
  if (!verified) return true;
  const age = daysBetween(verified, today);
  if (age == null) return true;
  return age > maxAgeDays;
}

/**
 * The headline number for a network: ad-hoc, per kWh, at DC fast.
 * Returns null rather than guessing when the entry can't produce one.
 */
export function headlinePerKwh(entry) {
  const adhoc = entry && entry.adhoc;
  if (!adhoc || !Number.isFinite(adhoc.amount) || adhoc.amount <= 0) return null;

  if (adhoc.unit === 'per_kwh') {
    return { amount: adhoc.amount, currency: adhoc.currency, converted: false };
  }
  if (adhoc.unit === 'per_min') {
    // €/min ÷ kW × 60 = €/kWh
    const perKwh = (adhoc.amount / ASSUMED_CHARGE_KW) * 60;
    return {
      amount: +perKwh.toFixed(4),
      currency: adhoc.currency,
      converted: true,
      assumedKw: ASSUMED_CHARGE_KW,
    };
  }
  return null;
}

export function costPer100km(pricePerUnit, unitsPer100km) {
  if (!Number.isFinite(pricePerUnit) || !Number.isFinite(unitsPer100km)) return null;
  if (pricePerUnit < 0 || unitsPer100km <= 0) return null;
  return +(pricePerUnit * unitsPer100km).toFixed(2);
}

/**
 * Everything one market page needs.
 *
 * Charging rows and fuel rows come back separately and are each sorted cheapest
 * first. They are deliberately not merged into one ranking: a mixed list invites
 * an average, and callers that want the headline comparison should read
 * `cheapestCharge` against `cheapestFuel`.
 */
export function buildMarketCharging({
  iso2,
  today,
  networks = [],
  homeRate = null,
  fuel = null,
  kwhPer100km = DEFAULT_KWH_PER_100KM,
  lPer100km = DEFAULT_L_PER_100KM,
  maxAgeDays = MAX_VERIFY_AGE_DAYS,
  missingMajor = [],
}) {
  const warnings = [];
  const charging = [];

  if (homeRate && Number.isFinite(homeRate.amount)) {
    charging.push({
      kind: 'home',
      label: 'Home charging',
      perKwh: homeRate.amount,
      currency: homeRate.currency,
      per100km: costPer100km(homeRate.amount, kwhPer100km),
      source: homeRate.url || null,
      verified: homeRate.verified || null,
      confidence: homeRate.confidence || null,
      stale: isVerificationStale(homeRate.verified, today, maxAgeDays),
    });
    if (homeRate.confidence === 'derived') {
      warnings.push(`${iso2}: home rate is derived, not from a regulator or statistics body`);
    }
  }

  for (const entry of networks) {
    if (entry.iso2 !== iso2) continue;
    const head = headlinePerKwh(entry);
    if (!head) {
      warnings.push(`${iso2}: ${entry.network} has no usable ad-hoc per-kWh rate; skipped`);
      continue;
    }
    const stale = isVerificationStale(entry.verified, today, maxAgeDays);
    if (stale) warnings.push(`${iso2}: ${entry.network} last verified ${entry.verified || 'never'}`);

    charging.push({
      kind: 'network',
      label: entry.network,
      perKwh: head.amount,
      currency: head.currency,
      converted: head.converted,
      assumedKw: head.assumedKw || null,
      speed: entry.speed || null,
      per100km: costPer100km(head.amount, kwhPer100km),
      subscription: entry.subscription
        ? {
            plan: entry.subscription.plan,
            perKwh: entry.subscription.amount,
            feeMonth: entry.subscription.fee_month,
            per100km: costPer100km(entry.subscription.amount, kwhPer100km),
          }
        : null,
      offpeak: entry.offpeak
        ? {
            perKwh: entry.offpeak.amount,
            hours: entry.offpeak.hours,
            requires: entry.offpeak.requires || null,
            per100km: costPer100km(entry.offpeak.amount, kwhPer100km),
          }
        : null,
      source: entry.source || null,
      verified: entry.verified || null,
      confidence: entry.confidence || null,
      stale,
    });
  }

  charging.sort((a, b) => (a.per100km ?? Infinity) - (b.per100km ?? Infinity));

  const fuelRows = [];
  if (fuel && fuel.prices) {
    for (const [grade, price] of Object.entries(fuel.prices)) {
      if (!Number.isFinite(+price) || +price <= 0) continue;
      fuelRows.push({
        kind: 'fuel',
        label: grade,
        perLitre: +price,
        currency: fuel.currency,
        per100km: costPer100km(+price, lPer100km),
        asOf: fuel.date || null,
      });
    }
    fuelRows.sort((a, b) => (a.per100km ?? Infinity) - (b.per100km ?? Infinity));
  }

  // A cross-currency comparison would be nonsense, and it can happen: a network
  // could be entered in EUR for a GBP market. Better to publish no verdict.
  const currencies = new Set([...charging, ...fuelRows].map((r) => r.currency).filter(Boolean));
  const comparable = currencies.size <= 1;
  if (!comparable) warnings.push(`${iso2}: mixed currencies (${[...currencies].join(', ')}); comparison suppressed`);

  const usableCharge = charging.filter((r) => !r.stale && r.per100km != null);
  const cheapestCharge = usableCharge[0] || null;
  const cheapestFuel = fuelRows[0] || null;

  /* Two verdicts, not one. The cheapest charge is almost always the home rate,
     so a single "charging saves X" line can read as good news while the public
     rows underneath cost more than petrol — true in the UK today, and doubly so
     in Malaysia against subsidised RON95. Home and public each get their own
     comparison, and callers render both. */
  const cheapestHome = usableCharge.find((r) => r.kind === 'home') || null;
  const cheapestPublic = usableCharge.find((r) => r.kind === 'network') || null;
  const versusFuel = (row) =>
    comparable && row && cheapestFuel ? +(cheapestFuel.per100km - row.per100km).toFixed(2) : null;

  /* A "cheapest network" ranking that omits the market leader is not incomplete,
     it is wrong — and wrong in the one way this product cannot afford.

     But that only bites when we actually rank networks. A market with no network
     rows at all makes no such claim: it is a home-charging-vs-fuel page, complete
     on its own terms. Blocking those too would bury every Eurostat market behind
     operator data we may never get. So coverage gates the claim, not the page. */
  const publishedNetworks = charging.filter((r) => r.kind === 'network').length;
  const claimsRanking = publishedNetworks > 0;
  const coverageComplete = missingMajor.length === 0;
  if (!coverageComplete && claimsRanking) {
    warnings.push(`${iso2}: missing major network(s) — ${missingMajor.join(', ')}; ranking cannot be trusted`);
  }

  return {
    iso2,
    charging,
    fuel: fuelRows,
    cheapestCharge,
    cheapestFuel,
    cheapestHome,
    cheapestPublic,
    comparable,
    /* Positive = charging is cheaper by this much per 100 km; negative = fuel is.
       `public` being null means we have no verified public rate, which is not the
       same as public charging being unavailable — the page must say which. */
    verdicts: {
      home: versusFuel(cheapestHome),
      public: versusFuel(cheapestPublic),
    },
    // Only meaningful when both sides exist and share a currency.
    savingPer100km:
      comparable && cheapestCharge && cheapestFuel
        ? +(cheapestFuel.per100km - cheapestCharge.per100km).toFixed(2)
        : null,
    assumptions: { kwhPer100km, lPer100km, assumedChargeKw: ASSUMED_CHARGE_KW },
    warnings,
    coverageComplete,
    claimsRanking,
    publishedNetworks,
    missingMajor,
    /* Same rule the market pages use: publish it, label it, keep it out of the
       sitemap. Substance is a home rate or two networks — one lone network row
       against a fuel list is a thin page, but home-vs-fuel is a real comparison. */
    indexable:
      comparable &&
      (coverageComplete || !claimsRanking) &&
      !!cheapestFuel &&
      (!!cheapestHome || usableCharge.length >= 2) &&
      /* The headline figure must be official. We refuse to publish a network
         tariff that isn't read from the operator; a derived home rate carrying
         the whole page is the same compromise wearing a different hat. */
      !(cheapestCharge && cheapestCharge.confidence === 'derived'),
  };
}
