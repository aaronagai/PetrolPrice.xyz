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

/**
 * Home rates are on a different clock to network tariffs, and using one number
 * for both quietly breaks the feature.
 *
 * A network can reprice on a Tuesday with no notice, so 45 days is right for it.
 * A household tariff is a regulated, published figure: Eurostat lands twice a
 * year, Ofgem's cap quarterly, most national tariffs annually. Judged at 45 days
 * every Eurostat rate is "stale" some six weeks after the last fetch run — and
 * since `fetch-home-electricity.mjs` is a hand-run script, not a cron, that is
 * exactly what happens. The home row then drops out of `usableCharge` and every
 * market whose page is home-vs-fuel stops being indexable, without anything
 * having changed about the price.
 *
 * So staleness for a home rate means "the source has published again and we
 * haven't looked", not "45 days elapsed". Entries carry their own `reviewDays`;
 * this default covers a semi-annual publisher plus slack.
 */
export const DEFAULT_HOME_REVIEW_DAYS = 210;

/** How long this home rate stays current, per its source's own publishing rhythm. */
export function homeReviewDays(homeRate) {
  const d = homeRate && homeRate.reviewDays;
  return Number.isFinite(d) && d > 0 ? d : DEFAULT_HOME_REVIEW_DAYS;
}

/** Stated on every surface that uses them. Never silently applied. */
export const DEFAULT_KWH_PER_100KM = 18;
export const DEFAULT_L_PER_100KM = 7.0;

/**
 * Charging is not free of loss, and ignoring that quietly favours the EV.
 *
 * `DEFAULT_KWH_PER_100KM` is what the *car* draws from its battery — the number
 * a trip computer shows. The meter bills what left the wall, which is more: the
 * onboard charger converts AC to DC, the battery warms up, the cable resists.
 *
 * The two cases differ enough to matter. Home AC charging runs the full
 * conversion chain and loses 10–15%. A DC rapid charger does the conversion
 * outside the car and bills at its own meter, so less is lost between the meter
 * and the battery.
 *
 * A litre of petrol has no equivalent: what the pump meters is what enters the
 * tank. So applying this only to the electric side is not a thumb on the scale,
 * it removes one.
 */
export const CHARGE_EFFICIENCY = { ac: 0.88, dc: 0.94 };

/** A mid-size EV pack. Stated wherever a session cost is shown. */
export const DEFAULT_BATTERY_KWH = 60;

/** Rapid charging is routinely quoted 10→80%; past 80% the taper makes it slow. */
export const RAPID_FROM_PCT = 10;
export const RAPID_TO_PCT = 80;

/** Typical mileage for an annual running cost. */
export const DEFAULT_ANNUAL_KM = 15000;

/**
 * One consumption figure cannot stand in for every car — a small hatchback and a
 * three-row SUV differ by more than most of the price spread between markets.
 */
export const EFFICIENCY_BAND = [
  { kwhPer100km: 14, label: 'Small hatchback' },
  { kwhPer100km: 18, label: 'Mid-size EV' },
  { kwhPer100km: 22, label: 'Large SUV or towing' },
];

/** Which loss applies: home and AC posts convert in the car, DC rapids do not. */
export function efficiencyFor({ kind, speed }) {
  if (kind === 'home') return CHARGE_EFFICIENCY.ac;
  return speed === 'ac' ? CHARGE_EFFICIENCY.ac : CHARGE_EFFICIENCY.dc;
}

/** Metered kWh needed to put `kwhToBattery` into the pack. */
export function meteredKwh(kwhToBattery, efficiency) {
  if (!Number.isFinite(kwhToBattery) || kwhToBattery < 0) return null;
  if (!Number.isFinite(efficiency) || efficiency <= 0 || efficiency > 1) return null;
  return +(kwhToBattery / efficiency).toFixed(3);
}

/**
 * What one charge costs: energy into the battery, grossed up for loss, priced.
 * Percentages are of usable capacity — the figure manufacturers quote.
 */
export function sessionCost({ perKwh, batteryKwh, fromPct, toPct, efficiency }) {
  if (!Number.isFinite(perKwh) || perKwh < 0) return null;
  if (!Number.isFinite(batteryKwh) || batteryKwh <= 0) return null;
  const span = (toPct - fromPct) / 100;
  if (!Number.isFinite(span) || span <= 0) return null;
  const toBattery = batteryKwh * span;
  const metered = meteredKwh(toBattery, efficiency);
  if (metered == null) return null;
  return { fromPct, toPct, kwhToBattery: +toBattery.toFixed(2), kwhMetered: metered, cost: +(metered * perKwh).toFixed(2) };
}

/** Running cost over a year, from a per-100km figure. */
export function annualCost(per100km, annualKm = DEFAULT_ANNUAL_KM) {
  if (!Number.isFinite(per100km) || per100km < 0) return null;
  if (!Number.isFinite(annualKm) || annualKm <= 0) return null;
  return Math.round((per100km * annualKm) / 100);
}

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
 * Whether a market has earned an /electricity page.
 *
 * These pages publish the household electricity price, so a market needs a
 * household rate — not merely some rate. A market carrying only public-charging
 * tariffs has nothing to say on that question, and answering it anyway is not a
 * gap but a wrong answer: Germany, once its household rate was removed, headlined
 * a Fastned rapid-charging figure of €0.690 under "What electricity costs in
 * Germany", roughly double the domestic rate, on an indexable page.
 *
 * Lives here rather than inline in the build so it can be tested. It replaces a
 * registry-level rule — "every market with a network must also have a home rate"
 * — that guarded the same failure one step earlier. That rule was right while
 * every network market was priced; it made the registries unable to hold
 * networks for a market we do not currently publish, which is now the normal
 * case rather than a mistake.
 */
export function publishesHouseholdPrice(market) {
  const rows = (market && market.charging) || [];
  return rows.length > 0 && rows.some((r) => r.kind === 'home');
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
  batteryKwh = DEFAULT_BATTERY_KWH,
  annualKm = DEFAULT_ANNUAL_KM,
}) {
  const warnings = [];
  const charging = [];

  /* Billed cost per 100 km: the car's draw grossed up for charging loss. The
     battery-side figure is kept alongside it so the page can show both rather
     than leave a reader wondering why our number beats their trip computer. */
  const billed = (perKwh, efficiency) => costPer100km(perKwh / efficiency, kwhPer100km);

  if (homeRate && Number.isFinite(homeRate.amount)) {
    const efficiency = efficiencyFor({ kind: 'home' });
    charging.push({
      kind: 'home',
      label: 'Home charging',
      perKwh: homeRate.amount,
      currency: homeRate.currency,
      efficiency,
      per100km: billed(homeRate.amount, efficiency),
      per100kmBattery: costPer100km(homeRate.amount, kwhPer100km),
      session: sessionCost({
        perKwh: homeRate.amount,
        batteryKwh,
        fromPct: 0,
        toPct: 100,
        efficiency,
      }),
      source: homeRate.url || null,
      verified: homeRate.verified || null,
      confidence: homeRate.confidence || null,
      /* Cadence, not the network clock — see DEFAULT_HOME_REVIEW_DAYS. */
      stale: isVerificationStale(homeRate.verified, today, homeReviewDays(homeRate)),
      reviewDays: homeReviewDays(homeRate),
      period: homeRate.period || null,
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

    const efficiency = efficiencyFor({ kind: 'network', speed: entry.speed });

    charging.push({
      kind: 'network',
      label: entry.network,
      perKwh: head.amount,
      currency: head.currency,
      converted: head.converted,
      assumedKw: head.assumedKw || null,
      speed: entry.speed || null,
      efficiency,
      per100km: billed(head.amount, efficiency),
      per100kmBattery: costPer100km(head.amount, kwhPer100km),
      /* Rapid charging is quoted 10→80%: past 80% the taper makes the last fifth
         cost more in time than it saves in stops. */
      session: sessionCost({
        perKwh: head.amount,
        batteryKwh,
        fromPct: RAPID_FROM_PCT,
        toPct: RAPID_TO_PCT,
        efficiency,
      }),
      subscription: entry.subscription
        ? {
            plan: entry.subscription.plan,
            perKwh: entry.subscription.amount,
            feeMonth: entry.subscription.fee_month,
            per100km: billed(entry.subscription.amount, efficiency),
          }
        : null,
      offpeak: entry.offpeak
        ? {
            perKwh: entry.offpeak.amount,
            hours: entry.offpeak.hours,
            requires: entry.offpeak.requires || null,
            per100km: billed(entry.offpeak.amount, efficiency),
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
     Coverage therefore gates the *claim*. What it must not gate is the page:
     three tariffs read from three operators are worth publishing whether or not
     a fourth exists, so long as the page does not pretend to be a league table.
     Three modes, and the page renders each differently:

       home-only  no network rows at all. Home-vs-fuel, complete on its own terms.
       survey     networks published, major gaps declared. No cheapest-network
                  claim, no "best" marker on a network row, gaps named up front.
       ranked     every major network we know of is published. The full claim.

     The earlier version collapsed survey into "blocked", which meant adding real
     operator data made the site smaller. Publishing less than we know is its own
     kind of dishonesty. */
  const publishedNetworks = charging.filter((r) => r.kind === 'network').length;
  const coverageComplete = missingMajor.length === 0;
  const mode = publishedNetworks === 0 ? 'home-only' : coverageComplete ? 'ranked' : 'survey';
  const claimsRanking = mode === 'ranked';
  if (mode === 'survey') {
    warnings.push(
      `${iso2}: missing major network(s) — ${missingMajor.join(', ')}; published as a survey, not a ranking`,
    );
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
    mode,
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
    /* The things somebody deciding whether to buy an EV actually asks, which
       "cost per 100 km" answers only obliquely: what one charge costs, what a
       year costs, and whether any of it survives their car not being average. */
    ev: buildEvDetail({ charging: usableCharge, cheapestFuel, comparable, batteryKwh, annualKm, kwhPer100km }),
    assumptions: {
      kwhPer100km,
      lPer100km,
      assumedChargeKw: ASSUMED_CHARGE_KW,
      batteryKwh,
      annualKm,
      efficiency: CHARGE_EFFICIENCY,
    },
    warnings,
    coverageComplete,
    claimsRanking,
    publishedNetworks,
    missingMajor,
    /* Same rule the market pages use: publish it, label it, keep it out of the
       sitemap. Substance is a home rate or two networks — one lone network row
       against a fuel list is a thin page, but home-vs-fuel is a real comparison.

       Coverage is deliberately absent from this list. `mode` already stops a
       survey page from making a ranking claim, so blocking it here as well would
       punish the page for a claim it does not make. */
    indexable:
      comparable &&
      !!cheapestFuel &&
      (!!cheapestHome || usableCharge.length >= 2) &&
      /* The headline figure must be official. We refuse to publish a network
         tariff that isn't read from the operator; a derived home rate carrying
         the whole page is the same compromise wearing a different hat. */
      !(cheapestCharge && cheapestCharge.confidence === 'derived'),
  };
}

/**
 * The EV-owner view of the same numbers.
 *
 * "Cost per 100 km" is the right unit for comparing a kWh against a litre, and
 * the wrong one for every question a driver actually has. Nobody buys 100 km.
 * They plug in overnight, they stop at a rapid charger on a long trip, and they
 * want to know what a year of it costs. Same inputs, three framings.
 *
 * Built from `usableCharge`, so a stale row never reaches it — a session cost is
 * a firmer-sounding claim than a rate, and it must not outlive its verification.
 */
function buildEvDetail({ charging, cheapestFuel, comparable, batteryKwh, annualKm, kwhPer100km }) {
  const label = (r) => (r.kind === 'home' ? 'Home charging' : r.label);

  const sessions = charging
    .filter((r) => r.session)
    .map((r) => ({ label: label(r), kind: r.kind, currency: r.currency, ...r.session }));

  const home = charging.find((r) => r.kind === 'home') || null;
  const publicRow = charging.find((r) => r.kind === 'network') || null;

  const annualRows = charging.map((r) => ({
    label: label(r),
    kind: r.kind,
    currency: r.currency,
    cost: annualCost(r.per100km, annualKm),
  }));
  if (cheapestFuel) {
    annualRows.push({
      label: cheapestFuel.label,
      kind: 'fuel',
      currency: cheapestFuel.currency,
      cost: annualCost(cheapestFuel.per100km, annualKm),
    });
  }

  /* Only against the cheapest fuel, and only in one currency — the same rule the
     per-100km verdicts follow. A saving quoted across currencies is noise. */
  const saveVs = (row) =>
    comparable && row && cheapestFuel
      ? annualCost(cheapestFuel.per100km, annualKm) - annualCost(row.per100km, annualKm)
      : null;

  /* One consumption figure hides the biggest variable a buyer controls. The band
     is priced on the cheapest charging option, since that is where most charging
     happens; the fuel line is flat because a litre does not care what you drive. */
  const base = charging[0] || null;
  const band = base
    ? EFFICIENCY_BAND.map((b) => ({
        ...b,
        per100km: +((base.perKwh / base.efficiency) * b.kwhPer100km).toFixed(2),
        currency: base.currency,
        isDefault: b.kwhPer100km === kwhPer100km,
      }))
    : [];

  return {
    batteryKwh,
    annualKm,
    sessions,
    band,
    bandBasis: base ? label(base) : null,
    annual: {
      km: annualKm,
      rows: annualRows,
      currency: cheapestFuel ? cheapestFuel.currency : base ? base.currency : null,
      savingHome: saveVs(home),
      savingPublic: saveVs(publicRow),
      fuelCost: cheapestFuel ? annualCost(cheapestFuel.per100km, annualKm) : null,
    },
  };
}
