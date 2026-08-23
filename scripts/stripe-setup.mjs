#!/usr/bin/env node
/**
 * One-time Stripe setup for PetrolPrice agent-access subscriptions (Starter + Pro).
 *
 * YOU run this with your own secret key — it is never committed and never leaves
 * your machine. Do test mode first, then live:
 *
 *   STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-setup.mjs
 *   STRIPE_SECRET_KEY=sk_live_… node scripts/stripe-setup.mjs
 *
 * It creates the products + monthly/annual prices and prints the four env vars to
 * paste into Vercel (Production):
 *   STRIPE_PRICE_STARTER_MONTH / _YEAR, STRIPE_PRICE_PRO_V2_MONTH / _YEAR
 *
 * Amounts (USD): Starter $15/mo · $150/yr    Pro $49/mo · $490/yr   (annual = −17%)
 *
 * Idempotent: prices carry a stable lookup_key, so re-running reuses them instead
 * of creating duplicates. (Bulk archive delivery is an Enterprise arrangement,
 * for now — not a self-serve subscription, so it is not created here.)
 */

const KEY = process.env.STRIPE_SECRET_KEY;
// Full shape, not just the prefix. Pasting the placeholder from the docs verbatim
// ("sk_live_…") satisfies a prefix check, then dies inside fetch with an unreadable
// ByteString TypeError because the ellipsis is not Latin-1. Fail here, legibly.
if (!KEY || !/^sk_(test|live)_[A-Za-z0-9]{16,}$/.test(KEY)) {
  console.error(
    !KEY
      ? 'Set STRIPE_SECRET_KEY and re-run:\n  STRIPE_SECRET_KEY=sk_live_xxx node scripts/stripe-setup.mjs'
      : 'That does not look like a Stripe secret key. Expected sk_test_ or sk_live_ followed by\n' +
        'the key body — if you copied the placeholder from the docs, replace it with your real key.',
  );
  process.exit(1);
}
const MODE = KEY.startsWith('sk_live_') ? 'LIVE' : 'test';

const PLANS = [
  {
    plan: 'starter',
    label: 'PetrolPrice Agent Access — Starter',
    prices: [
      { env: 'STRIPE_PRICE_STARTER_MONTH', lookup: 'ppx_starter_month', amount: 1500, interval: 'month' },
      { env: 'STRIPE_PRICE_STARTER_YEAR', lookup: 'ppx_starter_year', amount: 15000, interval: 'year' },
    ],
  },
  {
    plan: 'pro',
    label: 'PetrolPrice Agent Access — Pro',
    prices: [
      { env: 'STRIPE_PRICE_PRO_V2_MONTH', lookup: 'ppx_pro_month_v2', amount: 4900, interval: 'month' },
      { env: 'STRIPE_PRICE_PRO_V2_YEAR', lookup: 'ppx_pro_year_v2', amount: 49000, interval: 'year' },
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

/**
 * Find this plan's product by its `ppx_plan` metadata, or create it.
 *
 * **Renames on reuse.** Matching on metadata rather than name is right — the name is meant
 * to change — but the first version returned the existing id and printed the *new* label
 * without applying it. After the 2026-08-23 rebrand that left Stripe checkout showing
 * "PetrolPrice API — Pro" next to "PetrolPrice Agent Access — Starter": two names for one
 * product line, on the page where someone is deciding whether to trust you with a card.
 * The product name also appears on invoices, so it is customer-facing text.
 */
async function ensureProduct(plan, label) {
  const q = new URLSearchParams({ query: `metadata['ppx_plan']:'${plan}'`, limit: '1' });
  const found = await stripe('GET', 'products/search?' + q.toString()).catch(() => ({ data: [] }));
  const existing = found.data && found.data[0];
  if (existing) {
    if (existing.name !== label) {
      await stripe('POST', 'products/' + existing.id, new URLSearchParams({ name: label }));
      console.log(`  rename  ${existing.name} → ${label}`);
    }
    return existing.id;
  }
  const p = new URLSearchParams({ name: label });
  p.set('metadata[ppx_plan]', plan);
  return (await stripe('POST', 'products', p)).id;
}

console.log(`\nStripe setup (${MODE} mode)\n`);
const out = {};
for (const { plan, label, prices } of PLANS) {
  // Resolve the product FIRST, every run, not lazily when a price needs creating.
  // Lazily was wrong: once all prices exist the inner loop `continue`s past it, so a
  // re-run could never reconcile a renamed product — which is exactly the state a
  // rebrand leaves you in. One extra search per plan is a fair price for idempotence.
  const productId = await ensureProduct(plan, label);
  console.log(`  product ${label} → ${productId}`);
  for (const spec of prices) {
    const existing = await findPriceByLookup(spec.lookup);
    if (existing) {
      out[spec.env] = existing.id;
      console.log(`  reuse   ${spec.env.padEnd(24)} ${existing.id}`);
      continue;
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
