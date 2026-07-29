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
  DEFAULT_KWH_PER_100KM,
  buildMarketCharging,
  costPer100km,
  daysBetween,
  headlinePerKwh,
  isVerificationStale,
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

  // 0.37 × 18 = 6.66
  assert.equal(out.cheapestCharge.per100km, 6.66);
  // diesel 1.62 × 7 = 11.34, cheaper than e10's 12.25
  assert.equal(out.cheapestFuel.label, 'diesel');
  assert.equal(out.cheapestFuel.per100km, 11.34);
  assert.equal(out.savingPer100km, 4.68);

  assert.equal(out.comparable, true);
  assert.equal(out.indexable, true);
  assert.deepEqual(out.warnings, []);
  assert.equal(out.assumptions.kwhPer100km, DEFAULT_KWH_PER_100KM);

  const fastned = out.charging.find((r) => r.label === 'Fastned');
  assert.equal(fastned.subscription.per100km, 8.82, 'subscription is priced too, but never as the headline');
  assert.equal(fastned.perKwh, 0.69, 'headline stays the ad-hoc rate');
}

/* ---------- two verdicts, never one ---------- */

{
  const out = buildMarketCharging({ iso2: 'DE', today: TODAY, networks, homeRate, fuel });
  // home 6.66 vs diesel 11.34 → home wins by 4.68
  assert.equal(out.cheapestHome.label, 'Home charging');
  assert.equal(out.verdicts.home, 4.68);
  // cheapest public is Fastned at 12.42 vs diesel 11.34 → public LOSES by 1.08
  assert.equal(out.cheapestPublic.label, 'Fastned');
  assert.equal(out.verdicts.public, -1.08);
  // The single legacy figure follows home and would have hidden that entirely.
  assert.equal(out.savingPer100km, 4.68);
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

// A ranking missing the market leader is wrong, not merely incomplete. It still
// builds — the work should be visible — but it must never be indexed.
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
  assert.equal(out.indexable, false, 'a page naming the wrong cheapest network must not be indexed');
  assert.deepEqual(out.missingMajor, ['EnBW mobility+']);
  assert.ok(out.warnings.some((w) => w.includes('ranking cannot be trusted')));
  // The rows are still built, so the gap is reviewable rather than invisible.
  assert.equal(out.charging.length, 3);
  assert.equal(out.cheapestCharge.label, 'Home charging');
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

// One network published while a major is missing: now it IS a ranking, and a
// wrong one. Still blocked.
{
  const out = buildMarketCharging({
    iso2: 'DE',
    today: TODAY,
    networks: [networks[0]],
    homeRate,
    fuel,
    missingMajor: ['EnBW mobility+'],
  });
  assert.equal(out.claimsRanking, true);
  assert.equal(out.indexable, false);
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
