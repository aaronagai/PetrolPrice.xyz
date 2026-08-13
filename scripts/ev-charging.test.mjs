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
import { fileURLToPath } from 'node:url';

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
} from './lib/ev-charging.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const TODAY = '2026-07-29';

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

// Every market with a network needs a home rate, or the page's cheapest row is
// a fast charger and the comparison misrepresents what owning an EV costs.
for (const n of registry.networks) {
  assert.ok(homeRates.rates[n.iso2], `${n.iso2} has networks but no home rate`);
}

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
  const head = headlinePerKwh(n);
  if (home.currency !== head.currency) continue;
  assert.ok(head.amount > home.amount, `${n.id}: ad-hoc rate is at or below the home rate — check units`);
}

console.log(
  `ev-charging: all checks passed (${registry.networks.length} tariffs, ` +
    `${Object.keys(homeRates.rates).length} home rates, ${registry.todo.length} pending)`,
);
