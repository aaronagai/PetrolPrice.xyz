#!/usr/bin/env node
/**
 * One-time Stripe setup for PetrolPrice API subscriptions (Pro + Max).
 *
 * YOU run this with your own secret key — it is never committed and never leaves
 * your machine. Do test mode first, then live:
 *
 *   STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-setup.mjs
 *   STRIPE_SECRET_KEY=sk_live_… node scripts/stripe-setup.mjs
 *
 * It creates the products + monthly/annual prices and prints the four env vars to
 * paste into Vercel (Production):
 *   STRIPE_PRICE_PRO_MONTH / _YEAR, STRIPE_PRICE_MAX_MONTH / _YEAR
 *
 * Amounts (USD): Pro $99/mo · $950/yr    Max $299/mo · $2,870/yr   (annual = −20%)
 *
 * Idempotent: prices carry a stable lookup_key, so re-running reuses them instead
 * of creating duplicates. (Reserve, the $2,500/$6,000 archive, stays enquiry-based
 * for now — not a self-serve subscription, so it is not created here.)
 */

const KEY = process.env.STRIPE_SECRET_KEY;
if (!KEY || !/^sk_(test|live)_/.test(KEY)) {
  console.error('Set STRIPE_SECRET_KEY (sk_test_… or sk_live_…) and re-run.');
  process.exit(1);
}
const MODE = KEY.startsWith('sk_live_') ? 'LIVE' : 'test';

const PLANS = [
  {
    plan: 'pro',
    label: 'PetrolPrice API — Pro',
    prices: [
      { env: 'STRIPE_PRICE_PRO_MONTH', lookup: 'ppx_pro_month', amount: 9900, interval: 'month' },
      { env: 'STRIPE_PRICE_PRO_YEAR', lookup: 'ppx_pro_year', amount: 95000, interval: 'year' },
    ],
  },
  {
    plan: 'max',
    label: 'PetrolPrice API — Max',
    prices: [
      { env: 'STRIPE_PRICE_MAX_MONTH', lookup: 'ppx_max_month', amount: 29900, interval: 'month' },
      { env: 'STRIPE_PRICE_MAX_YEAR', lookup: 'ppx_max_year', amount: 287000, interval: 'year' },
    ],
  },
];

async function stripe(method, path, params) {
  const res = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params ? params.toString() : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Stripe ${method} ${path} → ${res.status}: ${json.error && json.error.message}`);
  return json;
}

async function findPriceByLookup(lookup) {
  const q = new URLSearchParams({ limit: '1' });
  q.append('lookup_keys[]', lookup);
  const r = await stripe('GET', 'prices?' + q.toString());
  return r.data && r.data[0];
}

async function ensureProduct(plan, label) {
  const q = new URLSearchParams({ query: `metadata['ppx_plan']:'${plan}'`, limit: '1' });
  const found = await stripe('GET', 'products/search?' + q.toString()).catch(() => ({ data: [] }));
  if (found.data && found.data[0]) return found.data[0].id;
  const p = new URLSearchParams({ name: label });
  p.set('metadata[ppx_plan]', plan);
  return (await stripe('POST', 'products', p)).id;
}

console.log(`\nStripe setup (${MODE} mode)\n`);
const out = {};
for (const { plan, label, prices } of PLANS) {
  let productId = null;
  for (const spec of prices) {
    const existing = await findPriceByLookup(spec.lookup);
    if (existing) {
      out[spec.env] = existing.id;
      console.log(`  reuse   ${spec.env.padEnd(24)} ${existing.id}`);
      continue;
    }
    if (!productId) {
      productId = await ensureProduct(plan, label);
      console.log(`  product ${label} → ${productId}`);
    }
    const p = new URLSearchParams({ product: productId, currency: 'usd' });
    p.set('unit_amount', String(spec.amount));
    p.set('recurring[interval]', spec.interval);
    p.set('lookup_key', spec.lookup);
    p.set('metadata[ppx_plan]', plan);
    const price = await stripe('POST', 'prices', p);
    out[spec.env] = price.id;
    console.log(`  create  ${spec.env.padEnd(24)} ${price.id}  ($${(spec.amount / 100).toLocaleString()}/${spec.interval})`);
  }
}

console.log('\n— Paste into Vercel → Settings → Environment Variables (Production) —\n');
for (const [k, v] of Object.entries(out)) console.log(`${k}=${v}`);
console.log(`\nAlso set:  STRIPE_SECRET_KEY=${MODE === 'LIVE' ? 'sk_live_…' : 'sk_test_…'}`);
console.log('           STRIPE_WEBHOOK_SECRET=whsec_…  (from the webhook you create — see STRIPE-SETUP.md)');
console.log('Then redeploy. Full go-live steps: STRIPE-SETUP.md\n');
