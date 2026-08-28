/**
 * Keeps `data/plans.json` honest against the code that enforces it.
 *
 * On 2026-08-23 two things went wrong for the same reason — a number kept in more than
 * one place. The pricing spec had described a tier structure that stopped being true a
 * month earlier, and a live Stripe checkout charged $950 while the page advertised $490.
 * `data/plans.json` is now the single source the pages are generated from; this asserts
 * it agrees with `TIERS`, which is what actually gates a request.
 *
 * If this fails, do not edit the test to match. One of the two is lying to a customer.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ok = (m) => console.log(`  ✓ ${m}`);

const plans = JSON.parse(readFileSync(new URL('../data/plans.json', import.meta.url), 'utf8'));
const { TIERS } = await import('../api/_lib/api-auth.js');

const byId = Object.fromEntries(plans.plans.map((p) => [p.id, p]));

/* ---------- the plan list matches the tier table ---------- */

assert.deepEqual(
  plans.plans.map((p) => p.id),
  ['free', 'starter', 'pro'],
  'the page sells Free, Starter and Pro; Enterprise is hand-priced and is not a card',
);
for (const id of ['free', 'starter', 'pro']) {
  assert.ok(TIERS[id], `${id} must exist in TIERS`);
}
// Enterprise is no longer sold on the page but is still a real tier a key can hold,
// granted by hand for a negotiated licence.
assert.ok(TIERS.enterprise, 'Enterprise must still exist in TIERS even though it has no card');
ok('plan ids line up with TIERS');

/* ---------- prices ---------- */

assert.equal(byId.free.monthly, 0);
assert.equal(byId.starter.monthly, 15);
assert.equal(byId.pro.monthly, 49);
ok('monthly prices are $0 / $15 / $49');

// Annual must actually be the discount the page claims, or the toggle lies.
for (const id of ['starter', 'pro']) {
  const p = byId[id];
  const impliedDiscount = 1 - p.annual / (p.monthly * 12);
  assert.ok(
    Math.abs(impliedDiscount * 100 - plans.annualDiscountPercent) < 1.5,
    `${id}: annual ${p.annual} is not ~${plans.annualDiscountPercent}% off ${p.monthly}×12 (it is ${(impliedDiscount * 100).toFixed(1)}%)`,
  );
  assert.ok(p.annual < p.monthly * 12, `${id}: annual must cost less than paying monthly`);
}
ok(`annual pricing really is ~${plans.annualDiscountPercent}% cheaper than monthly`);

/* ---------- the plan levers ---------- */

assert.equal(TIERS.free.mcp, true, 'Free includes MCP');
assert.ok(
  byId.free.features.some((f) => /MCP access/i.test(f.text)),
  'the Free card must say MCP is included',
);
for (const id of ['starter', 'pro']) {
  assert.equal(TIERS[id].mcp, true);
  assert.ok(
    byId[id].features.some((f) => /Connect Claude or ChatGPT/i.test(f.text)),
    `${id} must advertise the thing it is actually selling`,
  );
}
ok('Free and paid plans advertise MCP');

// Quota strings on the cards must be the real caps, not aspirational ones.
const quotaNumber = (s) => Number(String(s).replace(/[^0-9]/g, ''));
assert.equal(quotaNumber(byId.starter.quota), TIERS.starter.monthlyRequests);
assert.equal(quotaNumber(byId.pro.quota), TIERS.pro.monthlyRequests);
ok('advertised call quotas match the enforced ones');

/* ---------- comparison table ---------- */

const rows = plans.comparison.flatMap((g) => g.rows);
const row = (label) => rows.find((r) => r.label === label);

assert.equal(row('History depth').free, '1 year');
assert.equal(row('History depth').starter, '3 years');
assert.equal(row('History depth').pro, 'Full archive');
assert.equal(TIERS.free.historyDays, 365, 'Free is 1 year');
assert.equal(TIERS.starter.historyDays, 1_095, 'Starter is 3 years');
assert.equal(TIERS.pro.historyDays, 3_650, 'Pro is the full archive');
ok('advertised history depth matches TIERS');

assert.equal(quotaNumber(row('Calls / month').starter), TIERS.starter.monthlyRequests);
assert.equal(quotaNumber(row('Calls / month').pro), TIERS.pro.monthlyRequests);
assert.equal(quotaNumber(row('Burst limit').starter), TIERS.starter.burstPerMinute);
assert.equal(quotaNumber(row('Burst limit').pro), TIERS.pro.burstPerMinute);
ok('comparison table quotas and burst limits match TIERS');

assert.equal(row('MCP server').free, true, 'Free includes MCP');
assert.equal(row('Commercial use in your product').starter, false, 'commercial use starts at Pro');
assert.equal(row('Commercial use in your product').pro, true);
ok('rights rows put commercial use at Pro');

// Enterprise was removed from the page 2026-08-24. The *rights* it used to carry did not
// disappear with it — selling Pro while silently implying it includes redistribution
// would be the expensive kind of wrong.
assert.ok(plans.licenceNote, 'a licence note must survive the removal of the Enterprise card');
assert.match(plans.licenceNote, /redistribution/i);
assert.match(plans.licenceNote, /model-training/i);
assert.ok(
  rows.every((r) => !('enterprise' in r)),
  'no stray enterprise column left in the comparison data',
);
ok('Enterprise is off the page, but its rights are still spelled out');

/* ---------- nothing sold that does not exist ---------- */

const allText = JSON.stringify(plans).toLowerCase();
assert.ok(!/webhook/.test(allText), 'webhooks do not exist — they were sold once and must not return');
assert.ok(!/bulk snapshot/.test(allText), 'bulk snapshots do not exist as a tier feature');
assert.ok(!/99\.9/.test(allText), 'no uptime figure while we are on a plan with no SLA');
ok('the page sells nothing that has not been built');

/* ---------- the generated markup is present ---------- */

const pricingHtml = readFileSync(new URL('../pricing/index.html', import.meta.url), 'utf8');
assert.ok(pricingHtml.includes('<!-- PRICING:START -->'), '/pricing keeps its generator markers');
assert.ok(pricingHtml.includes('$15') && pricingHtml.includes('$49'), '/pricing shows both paid prices');
assert.ok(!pricingHtml.includes('$99') && !pricingHtml.includes('$299'), 'no retired price on /pricing');

// /pricing is the ONLY page allowed to carry a price. A second copy is how the spec
// went a month out of date and how a $950 charge went out against a $490 page.
const mcpHtml = readFileSync(new URL('../mcp/index.html', import.meta.url), 'utf8');
const mcpMain = mcpHtml.match(/<main class="api-main">[\s\S]*<\/main>/);
assert.ok(mcpMain, '/mcp keeps its main content region');
assert.ok(
  !/\$\d/.test(mcpMain[0]),
  '/mcp must not restate a price in page body — say MCP is paid and link to /pricing',
);
assert.ok(mcpHtml.includes('/pricing'), '/mcp must link to the pricing page');
ok('/pricing owns the numbers; /mcp only links to it');

function developersNavHasPricing(html, page) {
  const burger = html.match(/<details class="lt-burger">[\s\S]*?<\/details>/);
  assert.ok(burger, `${page} keeps the mobile menu`);
  const dev = burger[0].match(
    /<section class="lt-burger-group">[\s\S]*?<h2 class="lt-burger-label">Developers<\/h2>[\s\S]*?<\/section>/,
  );
  assert.ok(dev && dev[0].includes('href="/pricing"'), `${page} burger menu lists Pricing under Developers`);
}

developersNavHasPricing(pricingHtml, '/pricing');
developersNavHasPricing(mcpHtml, '/mcp');
ok('api pages expose Pricing in the mobile Developers menu');

console.log('pricing: all checks passed');
