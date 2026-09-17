/**
 * Unit checks for the EV charging cost model.
 * Run: node scripts/ev-charging.test.mjs
 *
 * `today` is injected everywhere — no ambient clock, no ambient env. A test that
 * reads the real date passes locally in July and fails the Vercel build in
 * September.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  ELECTRICITY_MIN_RATIO,
  ELECTRICITY_QUALITY_POLICY,
  electricityBundleMayReplace,
  electricityBundleReadable,
  electricityBundleTabs,
  electricityMarketTabs,
  inferKindFromProvider,
  isElectricityMarketCsv,
  isElectricityOverviewCsv,
  mergeElectricityBundles,
  parseElectricityMarketCsv,
  parseElectricityOverview,
} from '../api/_lib/electricity-sheet.js';
import { bundleSheetQuality, isBundleServeable, isTabPopulated } from '../api/_lib/bundle-quality.js';
import { isMarketFuelSheetCsv, isRegistryMarketCsv } from '../api/_lib/sheet-tab-resolve.js';
import {
  buildElectricityMarkets,
  chooseHomeRate,
  convertRate,
  plausiblePerKwh,
  latestClassRates,
  readMarketTab,
  seriesStats,
} from './lib/electricity-data.mjs';

import {
  MAX_VERIFY_AGE_DAYS,
  DEFAULT_HOME_REVIEW_DAYS,
  DEFAULT_KWH_PER_100KM,
  DEFAULT_ANNUAL_KM,
  CHARGE_EFFICIENCY,
  annualCost,
  buildMarketCharging,
  costPer100km,
  daysBetween,
  efficiencyFor,
  headlinePerKwh,
  isVerificationStale,
  meteredKwh,
  sessionCost,
  publishesHouseholdPrice,
} from './lib/ev-charging.mjs';
import {
  renderIndex,
  formatKwh,
  pct1mFromPoints,
  freshnessDays,
} from './lib/ev-page.mjs';
import {
  chartHeaderSubtitle,
  detailChartScaleOptions,
} from '../assets/app-market-detail.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const TODAY = '2026-07-29';

/* Shared pull-up: subtitle never takes a hovered date; chart has no Y-axis.
   Hover/scrub must digit-roll the big price on pointermove, not only pointerup. */
{
  const md = fs.readFileSync(path.join(ROOT, 'assets/app-market-detail.mjs'), 'utf8');
  const applyPoint = md.match(/function applyPoint\([\s\S]*?\n  \}/);
  assert.ok(applyPoint, 'applyPoint is in the shared market-detail module');
  assert.match(
    applyPoint[0],
    /scrub:\s*true/,
    'chart hover uses the in-house digit roll, same as a pointer-down scrub',
  );
  assert.doesNotMatch(
    applyPoint[0],
    /scrub:\s*state\.scrubActive/,
    'gating the odometer on pointer-down skips live rolls while hovering',
  );

  assert.equal(
    chartHeaderSubtitle(['Peninsular', 'Household', 'MYR']),
    'Peninsular · Household · MYR',
  );
  assert.equal(
    chartHeaderSubtitle(['Peninsular', 'Household', 'MYR'], {
      includeDate: true,
      dateLabel: '1 JUL 2022',
    }),
    'Peninsular · Household · MYR',
    'hovered dates stay on the x-follow label, never the subtitle',
  );
  const scales = detailChartScaleOptions();
  assert.equal(scales.x.grid.display, false);
  assert.equal(scales.x.ticks.display, false);
  assert.equal(scales.y.display, false);
  assert.equal(scales.y.grid.display, false);
  assert.equal(scales.y.ticks.display, false);
}

/* ---------- arithmetic ---------- */

assert.equal(costPer100km(0.72, 18), 12.96);
assert.equal(costPer100km(1.75, 7), 12.25);
assert.equal(costPer100km(0, 18), 0, 'a free charger is a real price, not a missing one');
assert.equal(costPer100km(null, 18), null);
assert.equal(costPer100km(0.72, 0), null, 'zero consumption would divide the comparison by nothing');
assert.equal(costPer100km(-1, 18), null);

assert.equal(daysBetween('2026-07-01', '2026-07-29'), 28);
assert.equal(daysBetween('garbage', '2026-07-29'), null);

/* ---------- verification staleness ---------- */

assert.equal(isVerificationStale('2026-07-29', TODAY), false);
assert.equal(isVerificationStale('2026-06-20', TODAY), false, `39 days is inside ${MAX_VERIFY_AGE_DAYS}`);
assert.equal(isVerificationStale('2026-05-01', TODAY), true, '89 days is not a current tariff');
assert.equal(isVerificationStale(null, TODAY), true, 'never-verified is stale, not fresh');
assert.equal(isVerificationStale(undefined, TODAY), true);

/* ---------- home rates run on their publisher's clock, not the network one ----------

   Network tariffs move commercially; household tariffs are published on a
   cadence. Judged at 45 days, every Eurostat rate would go stale six weeks after
   the last fetch run — and since the fetch is a hand-run script, not a cron, the
   home row would silently drop out of every market page and take its indexability
   with it. Nothing about the price would have changed. */
{
  const fuelOnly = { currency: 'EUR', date: TODAY, prices: { 'Petrol (E10)': 1.75 } };
  const old = { amount: 0.37, currency: 'EUR', verified: '2026-04-01', confidence: 'official' };

  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks: [], homeRate: old, fuel: fuelOnly });
  const home = out.charging.find((r) => r.kind === 'home');
  assert.equal(home.stale, false, '119 days is well past 45 but inside a semi-annual cadence');
  assert.equal(home.reviewDays, DEFAULT_HOME_REVIEW_DAYS);
  assert.ok(out.cheapestHome, 'a fresh-by-cadence home rate must still be usable');
  assert.equal(out.indexable, true, 'a home-vs-fuel page must survive the gap between fetch runs');

  // A quarterly publisher says so, and is judged against its own rhythm.
  const quarterly = { ...old, reviewDays: 100 };
  const q = buildMarketCharging({ iso2: 'GB', today: TODAY, networks: [], homeRate: quarterly, fuel: fuelOnly });
  assert.equal(q.charging.find((r) => r.kind === 'home').stale, true, '119 days is stale for a quarterly tariff');

  // Cadence is not a licence to never look again.
  const ancient = { ...old, verified: '2024-01-01' };
  const a = buildMarketCharging({ iso2: 'DE', today: TODAY, networks: [], homeRate: ancient, fuel: fuelOnly });
  assert.equal(a.charging.find((r) => r.kind === 'home').stale, true, 'two years old is stale on any cadence');
  assert.equal(a.indexable, false, 'and a page carried by a stale home rate is not publishable');

  // Networks keep the tight clock — a home rate's cadence must not leak into them.
  const n = buildMarketCharging({
    iso2: 'DE',
    today: TODAY,
    networks: [{ id: 'x', network: 'X', iso2: 'DE', verified: '2026-04-01', confidence: 'official',
      adhoc: { amount: 0.79, currency: 'EUR', unit: 'per_kwh' } }],
    homeRate: old,
    fuel: fuelOnly,
  });
  assert.equal(n.charging.find((r) => r.kind === 'network').stale, true, 'a 119-day-old network tariff is stale');
}

/* ---------- headline extraction ---------- */

assert.deepEqual(headlinePerKwh({ adhoc: { amount: 0.72, currency: 'EUR', unit: 'per_kwh' } }), {
  amount: 0.72,
  currency: 'EUR',
  converted: false,
});

// Per-minute billing converts only so the row can be ranked, and says so.
{
  const head = headlinePerKwh({ adhoc: { amount: 0.5, currency: 'USD', unit: 'per_min' } });
  assert.equal(head.converted, true);
  assert.equal(head.assumedKw, 100);
  assert.equal(head.amount, 0.3, '$0.50/min at 100 kW is $0.30/kWh');
}

assert.equal(headlinePerKwh({}), null);
assert.equal(headlinePerKwh({ adhoc: { amount: 0, unit: 'per_kwh' } }), null, 'a zero headline is missing data');
assert.equal(headlinePerKwh({ adhoc: { amount: 0.7, unit: 'per_session' } }), null, 'unknown unit must not be guessed');

/* ---------- the market build ---------- */

const networks = [
  {
    network: 'Fastned',
    iso2: 'DE',
    speed: 'dc-ultra',
    adhoc: { amount: 0.69, currency: 'EUR', unit: 'per_kwh' },
    subscription: { plan: 'Gold Member', amount: 0.49, fee_month: 5.99 },
    verified: TODAY,
  },
  {
    network: 'IONITY',
    iso2: 'DE',
    speed: 'dc-ultra',
    adhoc: { amount: 0.72, currency: 'EUR', unit: 'per_kwh' },
    verified: TODAY,
  },
  { network: 'Elsewhere', iso2: 'FR', adhoc: { amount: 0.5, currency: 'EUR', unit: 'per_kwh' }, verified: TODAY },
];

const homeRate = { amount: 0.37, currency: 'EUR', verified: TODAY, confidence: 'official' };
const fuel = { currency: 'EUR', date: '2026-07-28', prices: { e10: 1.75, diesel: 1.62 } };

{
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });

  assert.equal(out.charging.length, 3, 'other markets’ networks must not leak in');
  assert.equal(out.charging[0].label, 'Home charging', 'home is cheapest and must sort first');
  assert.deepEqual(
    out.charging.map((r) => r.label),
    ['Home charging', 'Fastned', 'IONITY'],
  );

  /* 0.37 × 18 = 6.66 into the battery, but you are billed at the wall: ÷ 0.88 = 7.57.
     The battery-side figure is kept so the page can show both. */
  assert.equal(out.cheapestCharge.per100km, 7.57);
  assert.equal(out.cheapestCharge.per100kmBattery, 6.66);
  // diesel 1.62 × 7 = 11.34, cheaper than e10's 12.25 — no loss applies to a litre
  assert.equal(out.cheapestFuel.label, 'diesel');
  assert.equal(out.cheapestFuel.per100km, 11.34);
  assert.equal(out.savingPer100km, 3.77);

  assert.equal(out.comparable, true);
  assert.equal(out.indexable, true);
  assert.deepEqual(out.warnings, []);
  assert.equal(out.assumptions.kwhPer100km, DEFAULT_KWH_PER_100KM);

  const fastned = out.charging.find((r) => r.label === 'Fastned');
  // 0.49 × 18 ÷ 0.94 — subscriptions carry the same loss as the ad-hoc rate
  assert.equal(fastned.subscription.per100km, 9.38, 'subscription is priced too, but never as the headline');
  assert.equal(fastned.perKwh, 0.69, 'headline stays the ad-hoc rate');
}

/* ---------- charging losses ----------

   The car draws 18 kWh per 100 km from its battery; the meter bills what left
   the wall, which is more. Leaving that out understates every EV running cost on
   the site, and it understates it in the direction that sells EVs. A litre gets
   no equivalent adjustment because a pump meters what enters the tank. */
{
  assert.equal(efficiencyFor({ kind: 'home' }), CHARGE_EFFICIENCY.ac);
  assert.equal(efficiencyFor({ kind: 'network', speed: 'dc-ultra' }), CHARGE_EFFICIENCY.dc);
  assert.equal(efficiencyFor({ kind: 'network', speed: 'ac' }), CHARGE_EFFICIENCY.ac, 'an AC post converts in the car');

  assert.equal(meteredKwh(42, 0.94), 44.681);
  assert.equal(meteredKwh(42, 0), null, 'a zero-efficiency charger would divide by nothing');
  assert.equal(meteredKwh(42, 1.4), null, 'over-unity charging is a typo, not a bargain');

  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });
  const home = out.charging.find((r) => r.kind === 'home');
  assert.ok(home.per100km > home.per100kmBattery, 'billed cost must exceed what reaches the battery');
  assert.equal(home.efficiency, CHARGE_EFFICIENCY.ac);

  // Fuel rows are untouched: 1.62 × 7 exactly.
  assert.equal(out.cheapestFuel.per100km, 11.34);
  assert.ok(!('efficiency' in out.cheapestFuel), 'a litre has no charging loss');
}

/* ---------- what one charge costs ---------- */
{
  assert.deepEqual(sessionCost({ perKwh: 0.72, batteryKwh: 60, fromPct: 10, toPct: 80, efficiency: 0.94 }), {
    fromPct: 10,
    toPct: 80,
    kwhToBattery: 42,
    kwhMetered: 44.681,
    cost: 32.17,
  });
  assert.equal(sessionCost({ perKwh: 0.72, batteryKwh: 60, fromPct: 80, toPct: 10, efficiency: 0.94 }), null,
    'a backwards charge is not a discount');
  assert.equal(sessionCost({ perKwh: 0.72, batteryKwh: 0, fromPct: 10, toPct: 80, efficiency: 0.94 }), null);

  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });
  const home = out.ev.sessions.find((s) => s.kind === 'home');
  const dc = out.ev.sessions.find((s) => s.kind === 'network');
  assert.equal(home.toPct, 100, 'you fill up overnight at home');
  assert.equal(dc.fromPct, 10);
  assert.equal(dc.toPct, 80, 'rapid charging is quoted 10→80 because the taper makes the rest slow');
}

/* ---------- a year of it ---------- */
{
  assert.equal(annualCost(7.57, 15000), 1136);
  assert.equal(annualCost(null, 15000), null);
  assert.equal(annualCost(7.57, 0), null);

  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });
  assert.equal(out.ev.annual.km, DEFAULT_ANNUAL_KM);
  assert.equal(out.ev.annual.savingHome, 565, 'home charging saves this much a year against diesel');
  assert.ok(out.ev.annual.savingPublic < 0, 'and rapid charging costs more — both must be sayable');
  assert.ok(out.ev.annual.rows.some((r) => r.kind === 'fuel'), 'the fuel line belongs in the same table');
}

/* ---------- not every car is the average car ---------- */
{
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });
  assert.equal(out.ev.band.length, 3);
  const [small, mid, big] = out.ev.band;
  assert.ok(small.per100km < mid.per100km && mid.per100km < big.per100km);
  assert.equal(mid.isDefault, true, 'the band must show which figure the rest of the page uses');
  assert.equal(mid.per100km, out.charging[0].per100km, 'and it must agree with the headline');
  assert.equal(out.ev.bandBasis, 'Home charging', 'priced on the cheapest option, and says so');
}

// A stale rate must not turn into a confident-sounding session cost.
{
  const out = buildMarketCharging({
    iso2: 'DE',
    today: TODAY,
    networks: [{ ...networks[0], verified: '2026-01-01' }],
    homeRate,
    fuel,
  });
  assert.ok(!out.ev.sessions.some((s) => s.label === 'Fastned'), 'stale rows are excluded from session costs');
  assert.ok(!out.ev.annual.rows.some((r) => r.label === 'Fastned'), 'and from the annual table');
}

/* ---------- two verdicts, never one ---------- */

{
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });
  // home 7.57 vs diesel 11.34 → home wins by 3.77
  assert.equal(out.cheapestHome.label, 'Home charging');
  assert.equal(out.verdicts.home, 3.77);
  // cheapest public is Fastned at 13.21 vs diesel 11.34 → public LOSES by 1.87
  assert.equal(out.cheapestPublic.label, 'Fastned');
  assert.equal(out.verdicts.public, -1.87);
  // The single legacy figure follows home and would have hidden that entirely.
  assert.equal(out.savingPer100km, 3.77);
}

// The UK shape: public charging genuinely costs more than petrol. A page that
// prints only the home verdict would be true and still mislead.
{
  const gbNetworks = [
    { network: 'Fastned', iso2: 'GB', adhoc: { amount: 0.79, currency: 'GBP', unit: 'per_kwh' }, verified: TODAY },
    { network: 'InstaVolt', iso2: 'GB', adhoc: { amount: 0.92, currency: 'GBP', unit: 'per_kwh' }, verified: TODAY },
  ];
  const out = buildMarketCharging({
    iso2: 'GB',
    today: TODAY,
    networks: gbNetworks,
    homeRate: { amount: 0.2611, currency: 'GBP', verified: TODAY, confidence: 'official' },
    fuel: { currency: 'GBP', date: TODAY, prices: { RON95: 1.5613 } },
  });
  assert.ok(out.verdicts.home > 0, 'home charging beats petrol in GB');
  assert.ok(out.verdicts.public < 0, 'public charging loses to petrol in GB — the whole reason for two verdicts');
}

// No verified public rate is not the same as "public charging is expensive".
{
  const out = buildMarketCharging({
    iso2: 'MY',
    today: TODAY,
    networks: [],
    homeRate: { amount: 0.727, currency: 'MYR', verified: TODAY, confidence: 'derived' },
    fuel: { currency: 'MYR', date: TODAY, prices: { diesel_budi: 2.1 } },
  });
  assert.equal(out.cheapestPublic, null);
  assert.equal(out.verdicts.public, null, 'absent must stay null, never 0');
  assert.ok(out.verdicts.home != null);
}

/* ---------- three modes, and what each is allowed to claim ----------

   Coverage gates the claim, not the page. The earlier build collapsed "missing a
   major network" into "blocked", which meant adding real operator tariffs made
   the site smaller — publishing less than we know, to avoid claiming more than we
   know. A survey page fixes that: it publishes the rates and declines to rank. */
{
  // No networks at all: a complete home-vs-fuel page.
  const homeOnly = buildMarketCharging({ iso2: 'DE', today: TODAY, networks: [], homeRate, fuel });
  assert.equal(homeOnly.mode, 'home-only');
  assert.equal(homeOnly.claimsRanking, false);
  assert.equal(homeOnly.indexable, true);

  // Networks, every major one covered: the full claim.
  const ranked = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel, missingMajor: [] });
  assert.equal(ranked.mode, 'ranked');
  assert.equal(ranked.claimsRanking, true);
  assert.equal(ranked.indexable, true);
  assert.deepEqual(ranked.warnings, [], 'complete coverage warns about nothing');

  // Networks with a declared gap: publish the rates, make no ranking claim.
  const survey = buildMarketCharging({
    iso2: 'DE', today: TODAY, networks, homeRate, fuel,
    missingMajor: ['EnBW mobility+', 'Tesla Supercharger'],
  });
  assert.equal(survey.mode, 'survey');
  assert.equal(survey.claimsRanking, false, 'a survey must not claim to rank');
  assert.equal(survey.indexable, true, 'but it is still worth publishing — this is the whole fix');
  assert.equal(survey.coverageComplete, false);
  assert.deepEqual(survey.missingMajor, ['EnBW mobility+', 'Tesla Supercharger']);
  assert.ok(
    survey.warnings.some((w) => w.includes('survey, not a ranking')),
    'and the gap is still reported to whoever runs the build',
  );

  // The rates themselves are identical across modes — only the claim changes.
  assert.deepEqual(
    survey.charging.map((r) => r.per100km),
    ranked.charging.map((r) => r.per100km),
  );
}

/* ---------- the things that must not happen ---------- */

// Home and public are never averaged into one "EV price".
{
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });
  const kinds = new Set(out.charging.map((r) => r.kind));
  assert.ok(kinds.has('home') && kinds.has('network'), 'both kinds stay individually addressable');
  assert.ok(!('blended' in out), 'a blended EV price would flatter EVs by 2–4×');
}

// A stale tariff is published but never becomes the verdict.
{
  const stale = [{ ...networks[0], verified: '2026-01-01' }, networks[1]];
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks: stale, homeRate: null, fuel });
  assert.equal(out.charging.find((r) => r.label === 'Fastned').stale, true);
  assert.equal(out.cheapestCharge.label, 'IONITY', 'the stale cheaper row must not win');
  assert.ok(out.warnings.some((w) => w.includes('Fastned')));
}

// Mixed currencies suppress the verdict rather than publishing nonsense.
{
  const mixed = [{ ...networks[0], adhoc: { amount: 0.69, currency: 'GBP', unit: 'per_kwh' } }, networks[1]];
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks: mixed, homeRate, fuel });
  assert.equal(out.comparable, false);
  assert.equal(out.savingPer100km, null);
  assert.equal(out.indexable, false);
  assert.ok(out.warnings.some((w) => w.includes('mixed currencies')));
}

// A ranking missing the market leader is wrong, not merely incomplete. What must
// never happen is naming a cheapest network we cannot stand behind. That is now
// enforced by refusing the *claim* (`claimsRanking`), which frees the page to
// publish the tariffs it has actually verified.
{
  const out = buildMarketCharging({
    iso2: 'DE',
    today: TODAY,
    networks,
    homeRate,
    fuel,
    missingMajor: ['EnBW mobility+'],
  });
  assert.equal(out.coverageComplete, false);
  assert.equal(out.claimsRanking, false, 'the cheapest-network claim is what has to be withheld');
  assert.equal(out.mode, 'survey');
  assert.deepEqual(out.missingMajor, ['EnBW mobility+']);
  assert.ok(out.warnings.some((w) => w.includes('survey, not a ranking')));
  // The rows are still built, so the gap is reviewable rather than invisible.
  assert.equal(out.charging.length, 3);
  /* Home stays the cheapest charge and keeps saying so: no unverified public
     network could undercut a domestic tariff, so that claim survives the gap. */
  assert.equal(out.cheapestCharge.label, 'Home charging');
  assert.equal(out.cheapestCharge.kind, 'home');
}

// Coverage is the default-safe direction: absent the argument, nothing is missing.
{
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });
  assert.equal(out.coverageComplete, true);
  assert.equal(out.indexable, true);
}

/* ---------- coverage gates the claim, not the page ---------- */

// No network rows at all: the page ranks nothing, so a missing operator cannot
// make it wrong. This is what lets the ~37 Eurostat markets publish.
{
  const out = buildMarketCharging({
    iso2: 'FR',
    today: TODAY,
    networks: [],
    homeRate: { amount: 0.2561, currency: 'EUR', verified: TODAY, confidence: 'official' },
    fuel: { currency: 'EUR', date: TODAY, prices: { RON95: 1.85 } },
    missingMajor: ['Some Network'],
  });
  assert.equal(out.claimsRanking, false);
  assert.equal(out.publishedNetworks, 0);
  assert.equal(out.indexable, true, 'a home-vs-fuel page makes no ranking claim to get wrong');
  assert.deepEqual(out.warnings, [], 'and it should not warn about a ranking it never made');
}

// A single published network with a major one missing is the thinnest survey
// there is, and the one most likely to read as a ranking of two. It still
// publishes, and it still must not claim.
{
  const out = buildMarketCharging({
    iso2: 'DE',
    today: TODAY,
    networks: [networks[0]],
    homeRate,
    fuel,
    missingMajor: ['EnBW mobility+'],
  });
  assert.equal(out.mode, 'survey');
  assert.equal(out.claimsRanking, false);
  assert.equal(out.indexable, true);
  assert.equal(out.publishedNetworks, 1);
}

// A derived headline is the same compromise we refuse for network tariffs.
{
  const out = buildMarketCharging({
    iso2: 'MY',
    today: TODAY,
    networks: [],
    homeRate: { amount: 0.727, currency: 'MYR', verified: TODAY, confidence: 'derived' },
    fuel: { currency: 'MYR', date: TODAY, prices: { diesel_budi: 2.1 } },
  });
  assert.equal(out.indexable, false, 'a derived rate must not carry an indexed page');
}

// A market with one usable row is a thin page, not an indexable one.
{
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks: [networks[1]], homeRate: null, fuel });
  assert.equal(out.charging.length, 1);
  assert.equal(out.indexable, false);
}

// No fuel side means no comparison to publish.
{
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel: null });
  assert.equal(out.cheapestFuel, null);
  assert.equal(out.savingPer100km, null);
  assert.equal(out.indexable, false);
}

// A derived home rate is usable but must announce itself.
{
  const out = buildMarketCharging({
    iso2: 'NL',
    today: TODAY,
    networks: [],
    homeRate: { amount: 0.279, currency: 'EUR', verified: TODAY, confidence: 'derived' },
    fuel: null,
  });
  assert.ok(out.warnings.some((w) => w.includes('derived')));
}

/* ---------- the shipped data files ---------- */

const homeRates = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'home-electricity-rates.json'), 'utf8'));
const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ev-charging-networks.json'), 'utf8'));

const ids = new Set();
for (const n of registry.networks) {
  assert.ok(n.id && !ids.has(n.id), `duplicate or missing network id: ${n.id}`);
  ids.add(n.id);
  assert.ok(n.network && n.iso2, `${n.id}: needs a network name and market`);
  assert.ok(headlinePerKwh(n), `${n.id}: no usable ad-hoc headline`);
  assert.ok(n.source && n.source.startsWith('http'), `${n.id}: every tariff needs a source URL`);
  assert.ok(n.verified, `${n.id}: every tariff needs a verified date`);
  // We publish network prices as fact, so the headline must come from the
  // network's own page — never from trade press or an aggregator.
  assert.equal(n.confidence, 'official', `${n.id}: headline tariffs must be read from the operator`);
  assert.equal(n.adhoc.currency, n.subscription ? n.subscription.currency || n.adhoc.currency : n.adhoc.currency);
}

for (const [iso2, r] of Object.entries(homeRates.rates)) {
  assert.ok(Number.isFinite(r.amount) && r.amount > 0, `${iso2}: home rate must be a positive number`);
  assert.ok(r.currency, `${iso2}: home rate needs a currency`);
  assert.ok(r.verified, `${iso2}: home rate needs a verified date`);
  assert.ok(['official', 'derived'].includes(r.confidence), `${iso2}: unknown confidence ${r.confidence}`);
  /* Coverage is expanding market by market from national regulators and
     utilities, and an entry nobody can trace back to its publisher is a number
     we made up. Provenance is the price of admission. */
  assert.ok(r.authority, `${iso2}: home rate needs an issuing authority`);
  assert.ok(r.provider && String(r.provider).trim(), `${iso2}: home rate needs a short provider label`);
  assert.ok(r.url && r.url.startsWith('http'), `${iso2}: home rate needs a source URL`);
  assert.ok(r.basis, `${iso2}: home rate needs a stated basis — band, taxes, tiers`);
  assert.ok(r.period, `${iso2}: home rate needs the period it was published for`);
  if (r.reviewDays !== undefined) {
    assert.ok(
      Number.isFinite(r.reviewDays) && r.reviewDays > 0 && r.reviewDays <= 400,
      `${iso2}: reviewDays must be a sane cadence, got ${r.reviewDays}`,
    );
  }
}

/* A market with networks but no household rate must never reach a page: its
   cheapest row would be a fast charger, published as what electricity costs
   there. Germany did exactly that once its household rate was removed —
   headlining Fastned at €0.690, roughly double the domestic rate.

   This used to be asserted one step earlier, as "every market in the network
   registry also has a home rate". That held while every network market was
   priced, and stopped holding when the site narrowed to household prices: the
   registry now legitimately carries 51 hand-read tariffs across 23 markets we
   do not currently publish. Deleting them to satisfy the old rule would have
   thrown away real work to keep a test green, so the guard moved to the
   condition that actually protects a reader. */
for (const n of registry.networks) {
  assert.ok(
    typeof n.iso2 === 'string' && n.iso2.length === 2,
    `${n.network}: every network row needs an iso2, or it can never be matched to a market`,
  );
}

assert.equal(
  publishesHouseholdPrice({ charging: [{ kind: 'network', perKwh: 0.69 }] }),
  false,
  'a market with only public charging is not an electricity price and gets no page',
);
assert.equal(
  publishesHouseholdPrice({
    charging: [{ kind: 'network', perKwh: 0.69 }, { kind: 'home', perKwh: 0.34 }],
  }),
  true,
  'a household rate earns the page, whatever else sits beside it',
);
assert.equal(publishesHouseholdPrice({ charging: [] }), false);
assert.equal(publishesHouseholdPrice({}), false, 'and a market with no charging data at all');

// Each pending network must say which markets it affects and whether its absence
// breaks the ranking — otherwise the coverage gate silently passes markets it
// should be blocking.
for (const t of registry.todo) {
  assert.ok(Array.isArray(t.iso2) && t.iso2.length, `${t.network}: iso2 must be a non-empty array`);
  assert.equal(typeof t.major, 'boolean', `${t.network}: must declare major true/false`);
  assert.ok(t.why_excluded, `${t.network}: must record why it isn't published`);
  if (t.major) assert.ok(t.why_major, `${t.network}: a major gap must justify itself`);
}

// Sanity: public fast charging is always dearer than charging at home. If this
// ever flips, someone has entered a rate in the wrong unit or currency.
for (const n of registry.networks) {
  const home = homeRates.rates[n.iso2];
  /* No household rate to compare against. Since the site narrowed to household
     prices the registry legitimately carries networks for markets we do not
     price, and those markets are not published at all — see
     `publishesHouseholdPrice`. This check goes quiet for them rather than
     inventing a comparison; it wakes up for any market that has both. */
  if (!home) continue;
  const head = headlinePerKwh(n);
  if (home.currency !== head.currency) continue;
  assert.ok(head.amount > home.amount, `${n.id}: ad-hoc rate is at or below the home rate — check units`);
}

/* ==========================================================================
   The sheet pipeline
   ==========================================================================

   /electricity used to be built from two committed JSON files. It is now built
   from a Google Sheet, fetched through KV and served as a bundle, with that
   JSON kept only as the last fallback. Everything below guards the two
   properties that transition must not lose:

     1. it still builds with the network down, and
     2. a broken or half-empty workbook can never blank the page.

   The fixture is a hand-written stand-in for the real workbook snapshot,
   matching the agreed bundle contract exactly. Five markets, chosen for what
   each one breaks, and holding BOTH tab shapes at once because that is the
   state the workbook is genuinely in while its schema migration lands:

     malaysia  13-column, `kind` declared, own currency, home + operator rows
     germany   6-column legacy, Business interleaved with Home, kind inferred
     france    13-column, re-denominated mid-series: USD history, EUR from 2025
     japan     6-column, one household reading — no history to chart
     kosovo    electricity with no petrol COUNTRIES row — still publishes */

const FIXTURE = path.join(ROOT, 'scripts', 'fixtures', 'electricity-bundle.json');
const evBundle = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));

/* ---------- the bundle contract ---------- */
{
  assert.ok(evBundle.sheets && typeof evBundle.sheets === 'object', 'a bundle is { sheets, fetchedAt, source }');
  assert.ok(typeof evBundle.fetchedAt === 'string' && !Number.isNaN(Date.parse(evBundle.fetchedAt)),
    'fetchedAt must be an ISO 8601 timestamp, not epoch millis');
  assert.ok(typeof evBundle.source === 'string');
  for (const [tab, csv] of Object.entries(evBundle.sheets)) {
    assert.equal(typeof csv, 'string', `${tab}: every tab is raw CSV, never a parsed object`);
  }
}

/* ---------- telling one kind of tab from another ----------

   Both predicates exist to stop the same two failures: Google answering with an
   HTML error page under a 200, and the Overview being counted as a market (it
   would then satisfy the "most tabs populated" gate on its own). */
{
  assert.equal(isElectricityOverviewCsv(evBundle.sheets.Overview), true);
  assert.equal(isElectricityMarketCsv(evBundle.sheets.Overview), false, 'the registry is not a market tab');
  assert.equal(isElectricityMarketCsv(evBundle.sheets.malaysia), true);
  assert.equal(isElectricityOverviewCsv(evBundle.sheets.malaysia), false);
  assert.equal(isElectricityMarketCsv('<!DOCTYPE html><title>Error 401</title>'), false, 'an error page is not data');
  assert.equal(isElectricityMarketCsv(''), false);
  assert.equal(isElectricityMarketCsv('date,provider\n2026-01-01,X'), false, 'no speed-tier column, no rates');

  assert.deepEqual(electricityMarketTabs(evBundle.sheets.Overview),
    ['malaysia', 'germany', 'france', 'japan', 'kosovo']);

  /* Both shapes are a market tab. The 6-column form is what the live workbook
     still serves; the 13-column form is what it is migrating to, and a
     committed snapshot can lag the sheet by a refresh. */
  assert.equal(evBundle.sheets.germany.split('\n')[0].split(',').length, 6, 'germany is the legacy shape');
  assert.equal(evBundle.sheets.malaysia.split('\n')[0].split(',').length, 13, 'malaysia is the new shape');
  assert.equal(isElectricityMarketCsv(evBundle.sheets.germany), true);
  assert.equal(isElectricityMarketCsv(evBundle.sheets.malaysia), true);
}

/* ---------- rows ---------- */
{
  const rows = parseElectricityMarketCsv(evBundle.sheets.malaysia);
  assert.ok(rows.length >= 8);
  assert.deepEqual(
    rows.map((r) => r.date),
    [...rows.map((r) => r.date)].sort(),
    'rows must come back oldest→latest whatever order the sheet is in',
  );

  const home = rows.find((r) => r.kind === 'home');
  assert.equal(home.rates.ac, 0.454, 'a home row carries its tariff in the ac column');
  assert.equal(home.authority, 'Tenaga Nasional Berhad', 'provenance columns are read, not dropped');
  assert.equal(home.kindDeclared, true, 'the 13-column shape says what a row is');

  const quoted = rows.find((r) => r.notes && r.notes.includes(','));
  assert.ok(quoted, 'a quoted field containing a comma must survive parsing as one cell');

  const overview = parseElectricityOverview(evBundle.sheets.Overview);
  assert.equal(overview.malaysia.currency, 'MYR');
  assert.equal(overview.malaysia.fx, 0.2246, 'fx_rate is USD per 1 unit, as declared');
  assert.equal(overview.germany.currency, 'USD');
}

/* ---------- "not offered" is not zero ----------

   The sheet writes `-`; gviz rewrites that to an empty string in any column it
   decides is numeric, so the live workbook contains 5 900 of the first and 10
   of the second. Read either as 0 and the page publishes free charging. */
{
  const my = parseElectricityMarketCsv(evBundle.sheets.malaysia);
  const blank = my.find((r) => r.provider === 'Home (TNB domestic)');
  assert.equal(blank.rates.dc, null, 'an empty cell is "not offered", never 0');
  assert.equal(blank.rates.dc_ultra, null);

  const de = parseElectricityMarketCsv(evBundle.sheets.germany);
  assert.equal(de[0].rates.dc, null, 'and a dash is the same thing written the other way');

  for (const row of [...my, ...de]) {
    for (const v of Object.values(row.rates)) {
      assert.ok(v === null || v > 0, 'a rate is a positive number or absent — 0 is neither');
    }
  }

  const tesla = my.filter((r) => r.provider === 'Tesla Supercharger');
  assert.equal(tesla[0].rates.ac, null, 'an ultra-only operator has no AC rate, which is data');
  assert.equal(tesla[0].rates.dc_ultra, 1.13);
}

/* ---------- three kinds, and the 1 447 rows that must never reach a page ----------

   Nearly half the workbook is `business` — Eurostat's non-household band IB and
   EIA commercial. It is cheaper than the household rate in most of Europe, so
   if it leaked through as an operator it would sort to the top of the charging
   table, take the "cheapest" marker, and become the headline figure: a
   commercial tariff presented as what it costs to charge a car at home. */
{
  assert.equal(inferKindFromProvider('Business'), 'business');
  assert.equal(inferKindFromProvider('Home (residential)'), 'home');
  assert.equal(inferKindFromProvider('Home (TNB domestic)'), 'home');
  assert.equal(inferKindFromProvider('Household average'), 'home');
  assert.equal(inferKindFromProvider('Gentari'), 'operator');
  assert.equal(inferKindFromProvider('Tesla Supercharger'), 'operator');
  assert.equal(inferKindFromProvider(''), null);

  /* Inference is only ever consulted for the legacy shape. A declared `kind`
     wins outright, including where it disagrees with the provider name. */
  const declared = parseElectricityMarketCsv(
    'date,provider,ac,dc,dc_ultra,notes,kind\n2026-01-01,Home Charge Ltd,0.5,-,-,,operator\n',
  );
  assert.equal(declared[0].kind, 'operator', 'the column beats the name');
  assert.equal(declared[0].kindDeclared, true);

  const inferredRows = parseElectricityMarketCsv(evBundle.sheets.germany);
  assert.ok(inferredRows.every((r) => r.kindDeclared === false), 'the legacy shape declares nothing');
  assert.equal(inferredRows.filter((r) => r.kind === 'business').length, 10);
  assert.equal(inferredRows.filter((r) => r.kind === 'home').length, 10);
  assert.equal(inferredRows.filter((r) => r.kind === 'operator').length, 0);

  const de = readMarketTab(evBundle.sheets.germany, { market: 'germany', currency: 'USD' });
  assert.equal(de.businessRows, 1, 'the business provider is seen…');
  assert.equal(de.operators.length, 0, '…and is not an operator');
  assert.equal(de.home.provider, 'Home (residential)');
  assert.equal(de.home.amount, 0.3312, 'the household row is the home rate, not the cheaper business one');
  assert.deepEqual(de.series.map((s) => s.kind), ['home'], 'nor does it get a line on the chart');
  assert.equal(de.inferredKinds, 20, 'and the build can see how much of the tab is still guesswork');

  const jp = readMarketTab(evBundle.sheets.japan, { market: 'japan', currency: 'USD' });
  assert.equal(jp.home.amount, 0.221, 'a two-row tab still picks the household row');
  assert.equal(jp.operators.length, 0);
}

/* ---------- a regulator beats an estimate, even a newer one ----------

   `rankHomeProviders` sorts on `confidence` BEFORE date. Twenty-one markets
   carry a national utility beside the GlobalPetrolPrices series, and in twenty
   of them the curated row is also the newer one — so date-first ordering would
   agree with confidence-first and the tests would still pass. Pakistan is the
   single market where the two disagree: NEPRA's regulated tariff is effective
   2025-07-01 and the GPP estimate of it is dated 2025-12-01.

   That makes this the only case that can catch the ordering being flipped, and
   nothing pinned it. Written as an inline tab rather than a fixture because the
   fixture is the shape of the workbook, and this is the shape of one argument. */
{
  const HEAD = 'date,provider,ac,dc,dc_ultra,notes,kind,basis,authority,url,confidence,verified,currency';
  const nepra = '2025-07-01,Home (NEPRA),33.1,-,-,,home,,NEPRA,https://nepra.org.pk/,official,,PKR';
  const gpp = '2025-12-01,Household average,31.4,-,-,,home,,GlobalPetrolPrices,,derived,,PKR';

  const pk = readMarketTab(`${HEAD}\n${nepra}\n${gpp}\n`, { market: 'pakistan', currency: 'PKR' });
  assert.equal(pk.home.provider, 'Home (NEPRA)', 'the regulator wins over the newer estimate');
  assert.equal(pk.home.amount, 33.1);
  assert.equal(pk.home.confidence, 'official');
  assert.equal(pk.home.period, '2025-07-01', 'and the page reports the period it is actually for');

  /* The control. Confidence outranks date; it does not replace it. With the
     estimate removed the newer official row must win on date as it always has,
     otherwise this test would also pass against a rule that simply preferred
     whichever row came first in the tab. */
  const newerOfficial = '2025-12-01,Home (K-Electric),35.2,-,-,,home,,KE,https://ke.com.pk/,official,,PKR';
  const both = readMarketTab(`${HEAD}\n${nepra}\n${newerOfficial}\n`, { market: 'pakistan', currency: 'PKR' });
  assert.equal(both.home.provider, 'Home (K-Electric)', 'between two official rows the newer one wins');
  assert.equal(both.home.amount, 35.2);
}

/* ---------- currency ----------

   The workbook publishes in USD and the fuel side in local currency. Getting
   this wrong does not produce a wrong comparison, it produces a suppressed one:
   buildMarketCharging refuses to compare across currencies, so every European
   page would quietly lose its verdict. */
{
  assert.equal(convertRate(0.3312, 'USD', 1, 'EUR', 1.1524), 0.2874, 'USD → EUR via the pivot');
  assert.equal(convertRate(0.4443, 'MYR', 0.2246, 'MYR', 0.2246), 0.4443, 'same currency is a no-op');
  assert.equal(convertRate(0.33, 'USD', 1, 'EUR', null), null, 'a missing rate must not be guessed at');
  assert.equal(convertRate(0.33, 'USD', 1, 'EUR', 0), null, 'nor divided by zero');
  assert.equal(convertRate(null, 'USD', 1, 'EUR', 1.15), null);
}

/* ---------- one market tab ---------- */
{
  const my = readMarketTab(evBundle.sheets.malaysia, { market: 'malaysia', currency: 'MYR' });
  assert.equal(my.home.amount, 0.4443, 'the latest home row wins, not the first');
  assert.equal(my.home.confidence, 'official');

  const gentari = my.operators.find((o) => o.network === 'Gentari');
  assert.equal(gentari.adhoc.amount, 1.4, 'DC fast is the headline tier a driver actually meets');
  assert.equal(gentari.speed, 'dc');
  assert.equal(gentari.adhoc.unit, 'per_kwh');
  assert.deepEqual(gentari.tiers, { ac: 1, dc: 1.4, dc_ultra: 1.8 }, 'the other tiers are kept, not discarded');

  const tesla = my.operators.find((o) => o.network === 'Tesla Supercharger');
  assert.equal(tesla.speed, 'dc-ultra', 'an ultra-only operator falls back to the tier it has');
  assert.equal(tesla.adhoc.amount, 1.8);

  /* Home and operator rows share a tab, which is the point of the schema — the
     interesting number in Malaysia is the multiple, and you cannot see it
     without both. They must never merge into one series. */
  const kinds = new Set(my.series.map((s) => s.kind));
  assert.ok(kinds.has('home') && kinds.has('operator'));
  assert.equal(my.series.find((s) => s.kind === 'home').points.length, 2);
  assert.equal(my.series.find((s) => s.label === 'Gentari').points.length, 3);

  const de = readMarketTab(evBundle.sheets.germany, { market: 'germany', currency: 'USD' });
  assert.equal(de.operators.length, 0, 'no operator rows is a normal state, not a failure');
  assert.equal(de.series[0].points.length, 10);
  assert.equal(de.series[0].points[0].date, '2007-01-01', 'history goes back to 2007 and must not be truncated');
}

/* ---------- a tab is not one currency ----------

   The workbook is re-denominating ~61 markets from USD to local currency, so a
   single tab holds its old unit above the changeover and its new one below.
   Plotting both on one axis would draw a cliff at the join that never happened
   — the same splice-two-methodologies error the sheet side refuses to make.

   The chart takes the longest single-currency run, not the newest. Both shapes
   occur and they pull opposite ways: a re-denominated market has a long tail in
   the old currency, while the UK has 26 Eurostat readings in GBP followed by
   one GlobalPetrolPrices row in USD that the sheet itself marks as a source
   change. Preferring the newest would trade 26 readings for one and leave the
   market with no chart — and unlike a migration, a source change never heals. */
{
  const fr = readMarketTab(evBundle.sheets.france, { market: 'france', currency: 'USD' });
  assert.equal(fr.home.currency, 'EUR', 'the row says EUR, and the row outranks the Overview');
  assert.equal(fr.home.amount, 0.2285, 'the published rate always comes from the newest row');
  assert.equal(fr.series[0].currency, 'USD', 'the chart takes the longer run: 4 USD readings against 2 EUR');
  assert.deepEqual(fr.series[0].points.map((p) => p.date),
    ['2019-01-01', '2021-01-01', '2023-01-01', '2024-01-01']);
  assert.equal(fr.droppedPoints, 2, 'and the two it cannot plot are counted, not silently dropped');
  assert.ok(fr.series[0].points.every((p) => p.currency === 'USD'));

  /* The reverse shape — one new reading, a long history behind it — must keep
     the history. This is the UK, and it is the case that made the rule. */
  const uk = readMarketTab(
    'date,provider,ac,dc,dc_ultra,notes,kind,currency\n' +
      ['2018-01-01,Home (residential),0.1701,-,-,Eurostat,home,GBP',
       '2019-01-01,Home (residential),0.1735,-,-,Eurostat,home,GBP',
       '2020-01-01,Home (residential),0.1769,-,-,Eurostat,home,GBP',
       '2025-12-01,Home (residential),0.402,-,-,⚠ SOURCE CHANGE,home,USD'].join('\n') + '\n',
    { market: 'uk', currency: 'GBP' },
  );
  assert.equal(uk.series[0].currency, 'GBP', 'three readings beat one');
  assert.equal(uk.series[0].points.length, 3);
  assert.equal(uk.droppedPoints, 1);
  assert.equal(uk.home.currency, 'USD', 'while the published rate is still the newest row');
  assert.equal(uk.home.amount, 0.402);

  /* A blank currency cell inherits the Overview's, which is what most rows do. */
  const my = readMarketTab(evBundle.sheets.malaysia, { market: 'malaysia', currency: 'MYR' });
  assert.equal(my.home.currency, 'MYR');
  assert.ok(my.series.every((s) => s.currency === 'MYR'));
  assert.equal(my.droppedPoints, 0);
}

/* ---------- series stats ---------- */
{
  const de = readMarketTab(evBundle.sheets.germany, { market: 'germany', currency: 'USD' });
  const st = seriesStats(de.series[0].points);
  assert.equal(st.n, 10);
  assert.equal(st.first.date, '2007-01-01');
  assert.equal(st.last.date, '2025-07-01');
  assert.equal(st.max.value, 0.3688);
  assert.equal(st.min.value, 0.251, 'the low is the cheapest household reading…');
  assert.ok(st.min.value > 0.2183, '…not the cheapest business one, which is lower and not ours to plot');
  assert.equal(st.changePct, 32);
  assert.equal(seriesStats([{ date: '2025-01-01', value: 1 }]), null, 'one dot is not a history');
  assert.equal(seriesStats([]), null);
}

/* ---------- the whole workbook ---------- */
const evFuelMarkets = [
  { iso2: 'MY', name: 'Malaysia', slug: 'malaysia', currency: 'MYR', fx: 0.2246 },
  { iso2: 'DE', name: 'Germany', slug: 'germany', currency: 'EUR', fx: 1.1524 },
  { iso2: 'FR', name: 'France', slug: 'france', currency: 'EUR', fx: 1.1524 },
  { iso2: 'JP', name: 'Japan', slug: 'japan', currency: 'JPY', fx: 0.00607 },
];

const EV_READ_AT = evBundle.fetchedAt.slice(0, 10);

{
  const { markets: em, warnings, skipped } = buildElectricityMarkets(evBundle, {
    fuelMarkets: evFuelMarkets,
    committedRates: {},
    today: TODAY,
    readAt: EV_READ_AT,
  });

  assert.deepEqual(Object.keys(em).sort(), ['DE', 'FR', 'JP', 'MY', 'XK']);
  assert.equal(
    skipped.filter((s) => s.market === 'kosovo').length,
    0,
    'electricity-only markets still publish; they just have no petrol comparison',
  );
  assert.equal(em.XK.iso2, 'XK');
  assert.equal(em.XK.name, 'Kosovo');
  assert.equal(em.XK.homeRate.currency, 'USD');
  assert.equal(em.XK.homeRate.amount, 0.0891);
  assert.deepEqual(
    warnings,
    ['france: 2 reading(s) published in a different currency to the rest of the series; ' +
      'left off the chart rather than plotted against the wrong axis'],
    'the re-denomination is reported to whoever runs the build, not hidden',
  );

  assert.equal(em.MY.homeRate.currency, 'MYR');
  assert.equal(em.MY.homeRate.amount, 0.4443, 'a market already in its own currency is left alone');
  assert.equal(em.DE.homeRate.currency, 'EUR');
  assert.equal(em.DE.homeRate.amount, 0.2874, '0.3312 USD is 0.2874 EUR — the page compares against EUR fuel');
  /* France's latest row is already EUR, so it needs no conversion at all — and
     must not be run through the Overview's stale USD rate on the way past. */
  assert.equal(em.FR.homeRate.currency, 'EUR');
  assert.equal(em.FR.homeRate.amount, 0.2285, 'a row already in the fuel currency is passed through untouched');
  assert.equal(em.MY.networks[0].iso2, 'MY', 'networks are stamped with the market they belong to');
  assert.ok(
    em.MY.networks.every((n) => n.adhoc.currency === 'MYR'),
    'a network quoted in the wrong currency would suppress the whole verdict',
  );

  /* The series stays in the currency it was published in. Re-pricing 2007 at
     today's rate would invent a trend: EUR/USD was 1.33 then. */
  assert.equal(em.DE.seriesCurrency, 'USD');
  assert.equal(em.DE.series[0].points[0].value, 0.251, 'history is never converted');
  assert.equal(em.FR.series[0].currency, 'USD', 'and the chart keeps the longer run, whatever unit that is in');
  assert.equal(em.FR.homeRate.currency, 'EUR', 'while the published rate follows the newest row');

  /* And the converted rate must survive the trip into the charging model. */
  const de = buildMarketCharging({
    iso2: 'DE',
    today: TODAY,
    networks: em.DE.networks,
    homeRate: em.DE.homeRate,
    fuel: { currency: 'EUR', date: TODAY, prices: { RON95: 1.85 } },
  });
  assert.equal(de.comparable, true, 'sheet rate and fuel price must land in one currency');
  assert.ok(de.verdicts.home > 0);
}

/* ---------- a market missing from the workbook is not a market that vanishes ---------- */
{
  const { markets: em, skipped } = buildElectricityMarkets(
    { sheets: { Overview: evBundle.sheets.Overview } },
    { fuelMarkets: evFuelMarkets, committedRates: {}, today: TODAY },
  );
  assert.deepEqual(em, {});
  assert.equal(skipped.length, 5, 'declared but absent tabs are reported, not silently dropped');
}

/* ---------- `live` is opt-in ----------

   The Overview's live column decides which tabs the bundle fetches. It used to
   default to yes and only accept "no"/"false"/"0" as a refusal, so the two rows
   marked `Skip` were read as publish-me: the bundle asked for north_korea and
   palestine, tabs that have never existed, got empty CSV back, and failed its
   own quality gate at 2 of 4. The daily refresh stopped writing KV and said so
   only in the cron response body — nothing on the site changed, which is why it
   went unnoticed. */
{
  const OV =
    'group,market,currency,fx_rate,live\n' +
    'sea,malaysia,MYR,0.2447,Yes\n' +
    'asia,north_korea,,0,Skip\n' +
    'asia,palestine,,0.338,Skip\n' +
    'asia,japan,JPY,0.0063,No\n';

  assert.deepEqual(
    electricityMarketTabs(OV),
    ['malaysia'],
    'only a market that says yes is fetched — Skip is not a yes',
  );

  const ov = parseElectricityOverview(OV);
  assert.equal(ov.north_korea.live, false, 'Skip means skip');
  assert.equal(ov.japan.live, false);
  assert.equal(ov.malaysia.live, true);

  /* A gate deciding what the site fetches fails closed: an unrecognised value
     is not a licence to publish. */
  const odd = parseElectricityOverview('group,market,currency,fx_rate,live\nx,ruritania,EUR,1,maybe\n');
  assert.equal(odd.ruritania.live, false, 'an unrecognised flag is not live');
  const blank = parseElectricityOverview('group,market,currency,fx_rate,live\nx,ruritania,EUR,1,\n');
  assert.equal(blank.ruritania.live, false, 'nor is a blank one');
}

/* ---------- the customer-class shape ----------

   The workbook replaced the charging-tier columns (ac/dc/dc_ultra) with customer
   classes (household/business/industrial) when the product became household
   electricity prices. Both shapes are read, because a committed snapshot can lag
   the live sheet by a refresh.

   This is pinned because the failure was silent and total: the class-shaped tab
   has no `ac` column, so every row priced at null and was dropped, and the
   parser returned zero rows for a tab that was completely valid. Nothing threw. */
{
  const CLASS_CSV =
    'date,provider,household,business,industrial\n' +
    '2025-07-01,Tenaga Nasional (Peninsular),0.4443,0.5201,0.5088\n' +
    '2026-02-01,Sabah Electricity (Sabah & Labuan),0.2727,0.4594,0.4436\n' +
    '2026-08-14,Sarawak Energy (Sarawak),0.25,0.315,0.26\n';

  assert.equal(isElectricityMarketCsv(CLASS_CSV), true, 'a class-shaped tab is a market tab');

  const parsed = parseElectricityMarketCsv(CLASS_CSV);
  assert.equal(parsed.length, 3, 'every row parses — the old parser returned none of them');
  assert.deepEqual(parsed[0].rates, { household: 0.4443, business: 0.5201, industrial: 0.5088 });
  assert.equal(parsed[0].shape, 'class');
  assert.ok(
    parsed.every((r) => r.kind === 'home'),
    'a class row is a utility tariff card, not a kind — provider-name inference would ' +
      'call "Tenaga Nasional (Peninsular)" an operator and empty the household set',
  );

  const my = readMarketTab(CLASS_CSV, { market: 'malaysia', currency: 'MYR' });
  assert.equal(my.homeAll.length, 3, 'all three utilities survive');
  assert.equal(my.home.amount, 0.25, 'the household column is the home rate');
  assert.deepEqual(
    my.home.classes,
    { household: 0.25, business: 0.315, industrial: 0.26 },
    'and the other classes ride along for the by-customer table',
  );

  /* Business is no longer suppressed — it is a column now, shown beside the
     household rate rather than loose among providers where it could undercut
     the headline. The old `kind=business` rows stay excluded; that guard is
     about rows, and this is not one. */
  assert.equal(my.businessRows, 0, 'no business-kind rows in the class shape');

  /* The legacy shape must keep working while a snapshot can still hold it. */
  const legacy = parseElectricityMarketCsv(evBundle.sheets.malaysia);
  assert.ok(legacy.length > 0, 'the charging-tier shape still parses');
  assert.equal(legacy[0].shape, 'speed');
}

/* ---------- a class published later than the headline ----------

   One tab, two clocks. Ofgem prices a UK quarter on its first day; DESNZ
   publishes that quarter's business bands about six months later, and the
   refresh fills the blanks when it does. Until then the newest row has a
   household figure and nothing else — and the page must show the last
   published business figure, not "—" for a rate that exists. But not for
   ever: Ukraine's 2021 business average must not ride along with its 2024
   household tariff. */
{
  const UK_CSV =
    'date,provider,household,business,industrial\n' +
    '2025-10-01,Ofgem,0.2635,0.4333,0.3548\n' +
    '2026-01-01,Ofgem,0.2769,0.4203,0.3451\n' +
    '2026-04-01,Ofgem,0.2467,,\n' +
    '2026-07-01,Ofgem,0.2611,-,-\n';
  const uk = readMarketTab(UK_CSV, { market: 'uk', currency: 'GBP' });
  assert.equal(uk.home.amount, 0.2611, 'the headline is the newest row');
  assert.equal(uk.home.period, '2026-07-01');
  assert.deepEqual(
    uk.home.classes,
    { household: 0.2611, business: 0.4203, industrial: 0.3451 },
    'business and industrial come from the last row that published them',
  );
  assert.deepEqual(
    uk.home.classPeriods,
    { household: '2026-07-01', business: '2026-01-01', industrial: '2026-01-01' },
    'and each class says which period its figure is for',
  );

  const UA_CSV =
    'date,provider,household,business,industrial\n' +
    '2021-01-01,NEURC,1.6255,2.8862,2.555\n' +
    '2021-10-01,NEURC,1.68,-,-\n' +
    '2023-06-01,NEURC,2.64,-,-\n' +
    '2024-06-01,NEURC,4.32,-,-\n';
  const ua = readMarketTab(UA_CSV, { market: 'ukraine', currency: 'UAH' });
  assert.equal(ua.home.amount, 4.32);
  assert.deepEqual(
    ua.home.classes,
    { household: 4.32, business: null, industrial: null },
    'a class more than CLASS_LAG_MAX_DAYS behind the headline is history, not a price',
  );

  assert.deepEqual(
    latestClassRates(
      [{ date: '2025-01-01', rates: { household: 1, business: 2, industrial: 3 } },
       { date: '2026-01-01', rates: { household: 4, business: null, industrial: null } }],
      { date: '2026-01-01', rates: { household: 4, business: null, industrial: null } },
      30,
    ),
    { household: 4, business: null, industrial: null },
    'the window is measured from the headline row, not from today',
  );
}

/* ---------- a country billed by more than one utility ----------

   Malaysia is supplied by three regional utilities at materially different
   rates, and none of them is "the" Malaysian price. `rankHomeProviders` still
   picks one to headline the market page, because a page needs a single figure —
   but the index lists a row per tariff, so the other two are not represented by
   whichever happened to rank first.

   Written against the 12-column shape the workbook now uses, which also pins
   that the post-`notes` schema parses. */
{
  const HEAD = 'date,provider,ac,dc,dc_ultra,kind,basis,authority,url,confidence,verified,currency';
  const tariff = (provider, rate) =>
    `2026-07-01,${provider},${rate},-,-,home,Regional utility tariff,${provider},https://example.my/,official,,MYR`;
  const threeUtilities = [
    HEAD,
    tariff('Tenaga Nasional', '0.4443'),
    tariff('Sabah Electricity', '0.3970'),
    tariff('Sarawak Energy', '0.2650'),
    '',
  ].join('\n');

  const { markets: em } = buildElectricityMarkets(
    { sheets: { ...evBundle.sheets, malaysia: threeUtilities } },
    { fuelMarkets: evFuelMarkets, committedRates: {}, today: TODAY, readAt: EV_READ_AT },
  );

  const my = em.MY;
  assert.equal(my.homeRates.length, 3, 'all three utilities survive to the page layer');
  assert.deepEqual(
    my.homeRates.map((h) => h.provider).sort(),
    ['Sabah Electricity', 'Sarawak Energy', 'Tenaga Nasional'],
    'and they are the three the sheet declared, not a deduplicated one',
  );
  assert.equal(
    my.homeRate.provider,
    my.homeRates[0].provider,
    'the headline is the head of the list, so the page and the index cannot disagree',
  );
  assert.ok(
    my.homeRates.every((h) => h.currency === 'MYR'),
    'each is published in the market currency, never a mix',
  );

  /* The other 133 markets must not notice. A single-tariff market gets a
     one-entry list, so every consumer treats this as the general case. */
  assert.equal(em.DE.homeRates.length, 1);
  assert.equal(em.DE.homeRates[0].provider, em.DE.homeRate.provider);
}

/* ---------- "when did we last check" is not "what period is this for" ----------

   The six-column tabs carry no `verified` column, and judging them by the row
   date would make every published series permanently stale by construction:
   Eurostat dates 2025-S2 as 2025-07-01 and publishes it the following spring,
   so the newest figure in existence is already 400 days "old" the day it lands.
   Every European page would lose its verdict and its index. Rows without a
   verified column are therefore judged against when we last read the workbook,
   while `period` keeps saying what the price is actually for. */
{
  const { markets: em } = buildElectricityMarkets(evBundle, {
    fuelMarkets: evFuelMarkets,
    committedRates: {},
    today: TODAY,
    readAt: EV_READ_AT,
  });

  assert.equal(em.DE.homeRate.period, '2025-07-01', 'the period is what the price is for');
  assert.equal(em.DE.homeRate.verified, EV_READ_AT, 'the verification date is when we last read the sheet');
  assert.equal(em.DE.homeRate.verifiedFrom, 'bundle', 'and the page can tell which is which');
  assert.equal(em.MY.homeRate.verifiedFrom, 'row', 'a sheet that states `verified` is believed over the bundle');
  assert.equal(em.MY.homeRate.verified, '2026-08-10');

  const de = buildMarketCharging({
    iso2: 'DE',
    today: TODAY,
    networks: [],
    homeRate: em.DE.homeRate,
    fuel: { currency: 'EUR', date: TODAY, prices: { RON95: 1.85 } },
  });
  assert.equal(de.charging[0].stale, false, 'the newest Eurostat figure there is must not read as stale');
  assert.ok(de.verdicts.home > 0, 'and the page keeps its verdict');
  assert.equal(de.indexable, true);

  /* A snapshot ages its own contents, which is exactly what a fallback should
     do — six months of serving the same file must eventually show. */
  const oldRead = buildElectricityMarkets(evBundle, {
    fuelMarkets: evFuelMarkets,
    committedRates: {},
    today: TODAY,
    readAt: '2025-01-01',
  });
  const staleDe = buildMarketCharging({
    iso2: 'DE',
    today: TODAY,
    networks: [],
    homeRate: oldRead.markets.DE.homeRate,
    fuel: { currency: 'EUR', date: TODAY, prices: { RON95: 1.85 } },
  });
  assert.equal(staleDe.charging[0].stale, true, 'a bundle read 19 months ago is not evidence of a current price');
}

/* ---------- the mid-migration trap: a tab that lags its own registry ----------

   The Overview flips a market to its local currency before that market's tab is
   rewritten. For the hours in between, a row reading `0.227` means USD while
   the registry says the tab is JPY — nothing is malformed, and we would publish
   ¥0.227/kWh and a running cost of ¥4 per 100 km. Wrong by a factor of 160 and
   entirely ordinary-looking, which is what makes it worth a guard. */
{
  assert.equal(plausiblePerKwh(0.227, 1), true, '$0.227/kWh is an ordinary household rate');
  assert.equal(plausiblePerKwh(36.4, 0.00619), true, '¥36.4/kWh is the same price in yen');
  assert.equal(plausiblePerKwh(0.227, 0.00619), false, '¥0.227/kWh is not a price any grid charges');
  assert.equal(plausiblePerKwh(36.4, 1), false, 'and $36.40/kWh is the same error inverted');
  assert.equal(plausiblePerKwh(0.5, null), true, 'no rate to check against is not evidence of a fault');
  assert.equal(plausiblePerKwh(0, 1), false);

  /* End to end: a JPY-denominated market whose rows are still USD values. */
  const lagging = {
    sheets: {
      Overview: 'group,market,currency,fx_rate,live,notes\neast asia,japan,JPY,0.00619,Yes,mid-migration\n',
      japan:
        'date,provider,ac,dc,dc_ultra,notes,kind,currency\n' +
        '2025-12-01,Home (residential),0.227,-,-,GPP residential USD/kWh,home,\n',
    },
  };
  const { markets: em, warnings } = buildElectricityMarkets(lagging, {
    fuelMarkets: evFuelMarkets,
    committedRates: {},
    today: TODAY,
    readAt: EV_READ_AT,
  });
  assert.equal(em.JP.homeRate, null, 'the implausible rate is refused, not published');
  assert.ok(
    warnings.some((w) => w.includes('outside any plausible price')),
    'and the build says why',
  );
}

/* ---------- precedence: turning the sheet on must not make a page worse ---------- */
{
  const sheetRate = { amount: 0.30, currency: 'EUR', verified: TODAY, confidence: 'official' };
  const curated = { amount: 0.2611, currency: 'GBP', verified: TODAY, manual: true, confidence: 'official' };
  const committed = { amount: 0.3869, currency: 'EUR', verified: TODAY, confidence: 'official' };

  assert.equal(chooseHomeRate(sheetRate, curated, TODAY).from, 'curated',
    'a hand-read national tariff beats a cross-country average — the rule that predates the sheet');
  assert.equal(chooseHomeRate(sheetRate, committed, TODAY).from, 'sheet');
  assert.equal(chooseHomeRate(null, committed, TODAY).from, 'committed',
    'a market the workbook does not cover keeps the figure it has');
  assert.equal(chooseHomeRate(sheetRate, null, TODAY).from, 'sheet');
  assert.equal(chooseHomeRate(null, null, TODAY).rate, null);

  // A stale sheet row must not displace a fresh committed one.
  const stale = { ...sheetRate, verified: '2024-01-01' };
  assert.equal(chooseHomeRate(stale, committed, TODAY).from, 'committed-fresher');
  assert.equal(chooseHomeRate(stale, committed, TODAY).rate.amount, 0.3869);
  // …but curated still outranks both, stale or not.
  assert.equal(chooseHomeRate(stale, curated, TODAY).from, 'curated');
}

/* ==========================================================================
   The quality gate

   This is the one that stops the feature blanking the page. The fuel path
   refuses to serve a bundle that is mostly empty strings, and electricity has
   to refuse just as hard: a served-but-empty bundle is a page of dashes
   presented as current prices, which is worse than a stale page.
   ========================================================================== */
{
  const tabs = electricityBundleTabs(evBundle);
  assert.deepEqual(tabs, ['Overview', 'malaysia', 'germany', 'france', 'japan', 'kosovo'],
    'judged against what the Overview declares, not against what happened to arrive');

  const q = bundleSheetQuality(evBundle, tabs, ELECTRICITY_QUALITY_POLICY);
  assert.equal(q.filled, 6);
  assert.equal(q.ratio, 1);
  assert.equal(
    isBundleServeable(evBundle, tabs, { minRatio: ELECTRICITY_MIN_RATIO, policy: ELECTRICITY_QUALITY_POLICY }),
    true,
  );

  const serveable = (b) =>
    isBundleServeable(b, electricityBundleTabs(b), {
      minRatio: ELECTRICITY_MIN_RATIO,
      policy: ELECTRICITY_QUALITY_POLICY,
    });

  // No Overview: no currencies, no declared markets, nothing safe to publish.
  const noOverview = { ...evBundle, sheets: { ...evBundle.sheets, Overview: '' } };
  assert.equal(serveable(noOverview), false, 'a bundle without its registry must never be served');

  /* Nor one whose Overview is some other CSV. The fuel gate is deliberately
     lenient here — that workbook's registry has been renamed four times and a
     header drift must not take the site down — but this one has a single tab of
     known shape, and an unparseable Overview yields a page with no markets. */
  const wrongOverview = { ...evBundle, sheets: { ...evBundle.sheets, Overview: evBundle.sheets.japan } };
  assert.equal(serveable(wrongOverview), false, 'a market tab is not a registry, however CSV-shaped');
  assert.equal(
    isTabPopulated('overview', evBundle.sheets.japan),
    true,
    'while the fuel policy still accepts a usable-but-unrecognised registry, as it always has',
  );

  // Half the tabs lost to a gviz wobble.
  const halfEmpty = {
    ...evBundle,
    sheets: { ...evBundle.sheets, germany: '', japan: '', kosovo: '' },
  };
  assert.equal(bundleSheetQuality(halfEmpty, electricityBundleTabs(halfEmpty), ELECTRICITY_QUALITY_POLICY).filled, 3);
  assert.equal(serveable(halfEmpty), false, `3 of 6 is below the ${ELECTRICITY_MIN_RATIO} floor`);

  // One tab short is a wobble, not an outage — that one must still serve, or a
  // single flaky market would take the whole feature offline every night.
  const oneShort = { ...evBundle, sheets: { ...evBundle.sheets, kosovo: '' } };
  assert.equal(serveable(oneShort), true, '5 of 6 is above the floor');

  // Google answering an unauthenticated read with an error page, under a 200.
  const errorPage = {
    ...evBundle,
    sheets: Object.fromEntries(Object.keys(evBundle.sheets).map((k) => [k, '<html><title>401</title></html>'])),
  };
  assert.equal(serveable(errorPage), false, 'an HTML error page must not be cached as a workbook');

  assert.equal(serveable({}), false);
  assert.equal(serveable(null), false);

  /* The electricity policy must not have loosened the fuel one. An electricity
     bundle has no `my` payload and no fuel tabs, so the fuel gate must reject
     it — if this ever passes, the two policies have been crossed. */
  assert.equal(
    isBundleServeable(evBundle, ['Overview', 'malaysia']),
    false,
    'the fuel gate still demands a fuel-shaped bundle',
  );
}

/* ---------- expansion must not brick KV behind the 80% fill gate ---------- */
{
  const malaysiaOnly = {
    ...evBundle,
    sheets: { Overview: evBundle.sheets.Overview, malaysia: evBundle.sheets.malaysia },
  };
  /* Overview still declares five live markets, so ratio is 2/6. */
  assert.equal(electricityBundleReadable(malaysiaOnly), true, 'one real market is a page, not dashes');
  assert.equal(
    electricityBundleMayReplace(malaysiaOnly, null),
    true,
    'cold start: a readable book stores even below 80% of a large live list',
  );
  assert.equal(
    electricityBundleMayReplace(malaysiaOnly, evBundle),
    false,
    'a thinner book must not overwrite a fuller last-known-good',
  );
  assert.equal(electricityBundleMayReplace(evBundle, malaysiaOnly), true, 'a fuller book replaces Malaysia-only KV');

  const halfEmpty = {
    ...evBundle,
    sheets: { ...evBundle.sheets, germany: '', japan: '', kosovo: '' },
  };
  assert.equal(electricityBundleReadable(halfEmpty), true);
  assert.equal(electricityBundleMayReplace(halfEmpty, evBundle), false);

  const merged = mergeElectricityBundles(halfEmpty, evBundle);
  assert.ok(merged.sheets.germany && merged.sheets.germany.includes('Home'), 'merge keeps last-known-good tabs');
  assert.equal(electricityBundleMayReplace(merged, evBundle), true, 'merged book is at least as full');
}

/* ---------- the registry tab is not a market tab, and asking twice never helped ----------

   `isMarketFuelSheetCsv` is defined as "usable AND NOT the registry", so a
   perfectly good overview CSV fails it by construction. The fan-out used to
   test every tab with that one predicate when deciding what to re-fetch, which
   put `overview` in the retry set on every refresh and then threw the retry's
   answer away for failing the very same check: one guaranteed-useless request
   per cron run, and a tab that could never be recovered if the first read had
   genuinely failed. Both callers now share `isTabPopulated`, which judges a
   registry tab by the registry predicate. */
{
  const registryCsv = 'group,market,currency,fx_rate\nsea,malaysia,MYR,0.2246\n';
  const fuelTabCsv = 'date,city,RON95,diesel\n2026-07-01,KL,3.37,3.97\n';

  assert.equal(isMarketFuelSheetCsv(registryCsv), false, 'this is why the old filter never terminated');
  assert.equal(isRegistryMarketCsv(registryCsv), true);

  assert.equal(isTabPopulated('overview', registryCsv), true, 'a good registry tab has arrived — do not retry it');
  assert.equal(isTabPopulated('Overview', registryCsv), true);
  assert.equal(isTabPopulated('overview', ''), false, 'a genuinely missing one still gets retried');
  assert.equal(isTabPopulated('Singapore', fuelTabCsv), true);
  assert.equal(isTabPopulated('Singapore', registryCsv), false, 'the registry must not stand in for a market');

  /* Same rule, electricity's predicates. */
  assert.equal(isTabPopulated('Overview', evBundle.sheets.Overview, ELECTRICITY_QUALITY_POLICY), true);
  assert.equal(isTabPopulated('Overview', evBundle.sheets.malaysia, ELECTRICITY_QUALITY_POLICY), false);
  assert.equal(isTabPopulated('malaysia', evBundle.sheets.malaysia, ELECTRICITY_QUALITY_POLICY), true);
  assert.equal(isTabPopulated('malaysia', evBundle.sheets.Overview, ELECTRICITY_QUALITY_POLICY), false);
}

/* ==========================================================================
   Index table matches the fuel home columns, and follows Settings currency
   ========================================================================== */
{
  /* ISO codes, never symbols. A symbol set has to be complete to be safe: the
     markets without one fell back to a code, so one table could read "RM0.44"
     beside "0.31 SGD" and the reader had to know those were the same kind of
     thing. "$" is worse — eleven currencies use it, and this table ranks markets
     against each other in USD. */
  assert.equal(formatKwh(0.054, 'USD'), '0.054 USD');
  assert.equal(formatKwh(0.047, 'EUR'), '0.047 EUR');
  assert.equal(formatKwh(0.2193, 'MYR'), '0.219 MYR');
  assert.equal(formatKwh(0.3191, 'SGD'), '0.319 SGD');
  assert.equal(formatKwh(null, 'MYR'), '—', 'a missing rate is still a dash');
  assert.equal(formatKwh(0, 'USD'), '0.00 USD', 'an exact zero is two decimals, not a small number');
  assert.equal(pct1mFromPoints([{ date: '2026-07-01', value: 0.2 }], 'household', '2026-07-20'), null);
  /* Anchored on the build date: a step that started inside the last 30 days is
     the month's change, measured against the tariff in force 30 days ago. */
  assert.equal(
    pct1mFromPoints(
      [
        { date: '2026-06-15', value: 0.2, tier: 'household' },
        { date: '2026-07-15', value: 0.22, tier: 'household' },
      ],
      'household',
      '2026-07-20',
    ).toFixed(1),
    '10.0',
  );
  assert.equal(
    pct1mFromPoints(
      [
        { date: '2025-10-22', value: 3.5885, tier: 'household' },
        { date: '2026-01-01', value: 3.73, tier: 'household' },
      ],
      'household',
      '2026-09-17',
    ),
    null,
    'a rise eight months ago is not this month\'s change (Bratislava showed ▲ 3.9% in September)',
  );
  assert.equal(
    pct1mFromPoints(
      [
        { date: '2014-01-01', value: 0.25, tier: 'household' },
        { date: '2025-07-01', value: 0.22, tier: 'household' },
      ],
      'household',
      '2025-07-10',
    ).toFixed(1),
    '-12.0',
    'a step that started this month is a change however old the previous one is',
  );
  assert.equal(freshnessDays('2026-08-14', '2026-08-14'), 0);
  assert.equal(freshnessDays('2026-08-01', '2026-08-14'), 13);

  const html = renderIndex(
    [
      {
        iso2: 'MY',
        name: 'Malaysia',
        slug: 'malaysia',
        indexable: true,
        fx: 0.25,
        region: { slug: 'southeast-asia', name: 'Southeast Asia' },
        homeRates: [
          {
            provider: 'Tenaga Nasional (Peninsular)',
            amount: 0.2193,
            classes: { household: 0.2193 },
            currency: 'MYR',
            verified: '2026-08-14',
            period: '2025-07-01',
          },
        ],
        series: [
          {
            label: 'Tenaga Nasional (Peninsular)',
            kind: 'home',
            points: [
              { date: '2026-06-15', value: 0.2, tier: 'household' },
              { date: '2026-07-15', value: 0.2193, tier: 'household' },
            ],
          },
        ],
      },
    ],
    { today: '2026-08-14', usdRates: { USD: 1, EUR: 1.08, MYR: 0.25 } },
  );

  assert.match(html, />\/kWh</);
  assert.match(html, />1M %</);
  assert.match(html, /ppx-price-val/);
  assert.match(html, /app-home-th--price[^>]*>[\s\S]*?\/kWh/);
  assert.doesNotMatch(html, /ppx-price-val[^>]*>[^<]*\/kWh/);
  assert.match(html, /ppx-freshness/);
  assert.match(html, /data-sort-col="chg"/);
  assert.match(html, /localStorage\.getItem\('ppx:currency'\)/);
  assert.match(html, /"EUR":1\.08/);
  assert.match(html, /data-local="0\.2193"/);
  assert.match(html, /data-ccy="MYR"/);
  assert.match(html, / · Household/);
  assert.doesNotMatch(html, />Per kWh</);
  assert.doesNotMatch(html, />Price</);
  assert.match(html, /app-home-th--rank/);
  /* Fuel-matching detail sheet chrome + chart card, not the old prose card. */
  assert.match(html, /id="ev-market-detail"/);
  assert.match(html, /app-home-detail-chart-title/);
  assert.match(html, /app-home-detail-chart-price/);
  assert.match(html, /id="ev-detail-chart"/);
  assert.match(html, /app-home-detail-chart-tabs/);
  assert.match(html, /EV_DETAIL/);
  assert.doesNotMatch(html, /ev-detail-figure/);
  assert.doesNotMatch(html, /ev-detail-price/);
  /* Class tabs must not re-render Near You. */
  assert.doesNotMatch(html, /if \(nearIso\) renderNear/);
  assert.match(html, /Near You is geo-picked and stays put/);
  /* Petrol-style sliding ink bar on Household / Business / Industrial. */
  assert.match(html, /app-home-fuel-tabs-indicator/);
  assert.match(html, /positionClassTabIndicator/);
  assert.doesNotMatch(html, /app-home-fuel-tab--active::after/);
  /* Petrol-matching pull-up: drag-to-dismiss, close animation, Back closes. */
  assert.match(html, /wireEvDetailPullDismiss/);
  assert.match(html, /is-closing/);
  assert.match(html, /Drag down to close/);
  assert.match(html, /params\.set\('market'/);
  assert.match(html, /ev-detail-chart-xfollow/);
  /* Shared petrol pull-up: electricity only supplies data. */
  assert.match(html, /assets\/app-market-detail\.mjs/);
  assert.match(html, /vendor\/number-flow/);
  assert.match(html, /mountMarketDetail/);
  assert.match(html, /PpxMarketDetail/);
  assert.match(html, /chartHeaderSubtitle/);
  assert.doesNotMatch(html, /function drawEvChart/);
  assert.doesNotMatch(html, /var evDetailChart/);
  assert.doesNotMatch(html, /evScrubPointerActive/);
  assert.doesNotMatch(html, /includeDate/);
}

/* ==========================================================================
   It has to build with the network down

   Not a unit test — the actual build, in a subprocess, with both bundle URLs
   pointed at a closed port. This is the property the snapshot exists for, and
   it is only worth anything if it is exercised end to end.
   ========================================================================== */
{
  const offline = (snapshot) =>
    spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-ev-charging.mjs'), '--dry-run'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 120_000,
      env: {
        ...process.env,
        PPX_BUNDLE_URL: 'http://127.0.0.1:1/offline',
        PPX_ELECTRICITY_BUNDLE_URL: 'http://127.0.0.1:1/offline',
        PPX_ELECTRICITY_SNAPSHOT: snapshot,
      },
    });

  /* The fallback notice is a console.warn, so it lands on stderr — read both. */
  const output = (r) => `${r.stdout || ''}${r.stderr || ''}`;

  const withSnapshot = offline(FIXTURE);
  assert.equal(withSnapshot.status, 0, `offline build failed:\n${withSnapshot.stderr}`);
  assert.match(output(withSnapshot), /electricity: fetch failed .*falling back to snapshot/);
  assert.match(output(withSnapshot), /electricity: \d+ market\(s\) read/);
  assert.match(output(withSnapshot), /--dry-run: nothing written/);
  /* The sheet's Malaysian operators have to reach the page, or the fallback is
     serving the shape of the data without the data. */
  assert.match(output(withSnapshot), /Gentari/);

  /* No snapshot either: the build degrades to the committed registries rather
     than failing. /electricity predates this pipeline and must outlive a bad
     day on it. */
  const noSnapshot = offline(path.join(ROOT, 'data', 'no-such-electricity-snapshot.json'));
  assert.equal(noSnapshot.status, 0, `build must survive a missing snapshot:\n${noSnapshot.stderr}`);
  assert.match(output(noSnapshot), /building from the committed registries only/);
  assert.match(output(noSnapshot), /--dry-run: nothing written/);
  assert.doesNotMatch(output(noSnapshot), /market\(s\) read/, 'and it must not pretend it read a workbook');
}

console.log(
  `ev-charging: all checks passed (${registry.networks.length} tariffs, ` +
    `${Object.keys(homeRates.rates).length} home rates, ${registry.todo.length} pending, ` +
    `${Object.keys(evBundle.sheets).length - 1} fixture markets)`,
);
