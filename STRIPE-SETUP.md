# Stripe go-live checklist

All the code exists (`api/billing/checkout.js`, `webhook.js`, `portal.js`, `key.js`,
`api/_lib/stripe.js`). This is **config only**.

**Most of this was already done in July.** What is actually left after the 2026-08-23
repricing is step 1 and step 2 — about ten minutes. Steps 3–5 are recorded as done so
nobody redoes them.

## What state things are in

| Thing | State |
|---|---|
| `STRIPE_SECRET_KEY` | ✅ set (Production) |
| `STRIPE_WEBHOOK_SECRET` | ✅ set — webhook "PetrolPrice API (production)" is Active, 3 events |
| Google OAuth consent screen | ✅ published |
| `PPX_API_KEYS_ENFORCED` | ✅ `true` (set 2026-08-23) |
| `STRIPE_PRICE_PRO_MONTH` / `_YEAR` | ⚠️ exist but point at the **old $99/$950** Pro — must be **replaced** |
| `STRIPE_PRICE_MAX_MONTH` / `_YEAR` | ⚠️ exist but Max is retired — **delete** |
| `STRIPE_PRICE_STARTER_MONTH` / `_YEAR` | ❌ do not exist — **create** |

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

Project `petrol-price-xyz` → Settings → Environment Variables → **Production**.

- **Replace** the values of `STRIPE_PRICE_PRO_MONTH` and `STRIPE_PRICE_PRO_YEAR`. These
  already exist and still point at the retired $99 Pro. Editing them is the step most
  likely to be missed, because adding the two new Starter vars *looks* like the whole job.
- **Add** `STRIPE_PRICE_STARTER_MONTH` and `STRIPE_PRICE_STARTER_YEAR`.
- **Delete** `STRIPE_PRICE_MAX_MONTH` and `STRIPE_PRICE_MAX_YEAR`. Nothing reads them now;
  leaving them is how a future reader concludes Max still exists.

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

## 5. The one thing never tested

**Nobody has ever completed a payment**, so the `webhook → mint key` chain has never run for
real. Checkout session *creation* is verified; the mint-on-pay half is not.

Prove it cheaply: run the script with `sk_test_…`, put the test price IDs in a Preview env,
and buy a subscription with card `4242 4242 4242 4242`. Confirm a `pp_live_…` key is minted
and shown at `/checkout-success`.

Otherwise watch Stripe → Webhooks → Event deliveries for a 200 on your first real sale.
Stripe retries for ~3 days, so a failure there is recoverable — but only if you notice.
