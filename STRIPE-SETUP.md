# Stripe go-live checklist

All the code exists (`api/billing/checkout.js`, `webhook.js`, `portal.js`, `key.js`,
`api/_lib/stripe.js`). This is **config only**.

**Config is complete as of 2026-08-23.** Steps 1 and 2 are done and recorded here so the
next reprice follows the same path. The only thing still unproven is step 6 — no payment has
ever completed, so the webhook → mint-key chain has never actually run.

## What state things are in

| Thing | State |
|---|---|
| `STRIPE_SECRET_KEY` | ✅ set (Production) |
| `STRIPE_WEBHOOK_SECRET` | ✅ set — webhook "PetrolPrice API (production)" is Active, 3 events |
| Google OAuth consent screen | ✅ published |
| `PPX_API_KEYS_ENFORCED` | ✅ `true` (set 2026-08-23) |
| All four `STRIPE_PRICE_*` vars | ✅ created and set on Production 2026-08-23 (Starter $15/$150, Pro $49/$490) |

Until the price vars are right, `/api/billing/checkout` cannot start a session and every
Subscribe button falls back to the enquiry form.

## 1. Create the products and prices

Get your key from Stripe → Developers → API keys. Do test mode first if you want a dry run;
nothing else needs to change to test, because the script only reads the key you give it.

```bash
# dry run (optional, creates nothing in your live account)
STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-setup.mjs

# the real one
STRIPE_SECRET_KEY=sk_live_… node scripts/stripe-setup.mjs
```

It creates two products — **Starter** ($15/mo, $150/yr) and **Pro** ($49/mo, $490/yr) — and
prints four lines like:

```
STRIPE_PRICE_STARTER_MONTH=price_1AbC…
STRIPE_PRICE_STARTER_YEAR=price_1DeF…
STRIPE_PRICE_PRO_MONTH=price_1GhI…
STRIPE_PRICE_PRO_YEAR=price_1JkL…
```

Safe to re-run: prices carry a stable `lookup_key`, so a second run reuses them and prints
`reuse` instead of `create`. It never creates duplicates.

The key is only ever read from your shell. It is not written to disk and not committed.

## 2. Put the four values into Vercel

Project `petrol-price-xyz` → Settings → Environment Variables → **Production**. Add all four
exactly as the script prints them:

    STRIPE_PRICE_STARTER_MONTH
    STRIPE_PRICE_STARTER_YEAR
    STRIPE_PRICE_PRO_V2_MONTH
    STRIPE_PRICE_PRO_V2_YEAR

Note the `_V2` on Pro. It is not decoration — see the incident note.

Then **redeploy** — env changes only take effect on a new deployment, and a deploy already
in flight when you save will still carry the old values.

Check it worked:

```bash
curl -s -X POST https://petrolprice.xyz/api/billing/checkout \
  -H 'Content-Type: application/json' \
  -d '{"plan":"pro","interval":"month"}' | head -c 200
```

A `cs_live_…` URL means it works. A 503 means the vars are missing or the deploy has not
picked them up yet.

## 3. Tidy the old prices in Stripe — done when step 2 is

In the Stripe Dashboard, archive the old **$99 / $950 Pro** and **$299 / $2,870 Max** prices
so nobody can be sent to a checkout for a plan that no longer exists. Archiving does not
affect existing subscriptions (there are none).

## 4. Already done — do not redo

- **Webhook.** `https://petrolprice.xyz/api/billing/webhook`, events
  `checkout.session.completed`, `customer.subscription.updated`,
  `customer.subscription.deleted`. Active, secret already in Vercel.
- **Google OAuth consent screen.** Published ("In production").
- **Key enforcement.** `PPX_API_KEYS_ENFORCED=true`, set and verified 2026-08-23.

## 5. Incident, 2026-08-23 — why Pro's vars say _V2

Pro was repriced $99 → $49 and the env var **names** were left unchanged, so
`STRIPE_PRICE_PRO_MONTH/_YEAR` still held the **old** price ids. `/api/billing/checkout`
therefore kept working perfectly — and built live `cs_live_` sessions charging **$950/year**
while `/mcp` advertised $490. It was found by clicking Subscribe on production and landing on
a $950 Stripe page.

Mitigation was to delete every `STRIPE_PRICE_*` var and redeploy, so checkout fails closed
(falls back to the enquiry form) rather than overcharging.

The lesson is that the env var *name* is what binds the code to a price id, so that is where
the version belongs. Pro's vars are now `STRIPE_PRICE_PRO_V2_*`: new code looks for a name
that never existed, so a missed migration fails loudly instead of quietly charging the old
amount. `scripts/stripe.test.mjs` asserts a retired name resolves to nothing.

**Rename again on the next reprice.** Never reuse a price env var across a price change.

## 6. The one thing never tested

**Nobody has ever completed a payment**, so the `webhook → mint key` chain has never run for
real. Checkout session *creation* is verified; the mint-on-pay half is not.

Prove it cheaply: run the script with `sk_test_…`, put the test price IDs in a Preview env,
and buy a subscription with card `4242 4242 4242 4242`. Confirm a `pp_live_…` key is minted
and shown at `/checkout-success`.

Otherwise watch Stripe → Webhooks → Event deliveries for a 200 on your first real sale.
Stripe retries for ~3 days, so a failure there is recoverable — but only if you notice.
