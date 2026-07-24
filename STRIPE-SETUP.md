# Stripe go-live checklist (Phase 3)

Turning on the ability to charge. The code is already built (`api/billing/checkout.js`,
`webhook.js`, `portal.js`, `key.js`, `api/_lib/stripe.js`); this is **config only**. Do the
whole thing in **test mode first**, verify a checkout end-to-end, then repeat in live.

Tiers in code (`api/_lib/api-auth.js`): **Pro** $99/mo · $950/yr, **Max** $299/mo · $2,870/yr
(annual = −20%). Reserve ($2,500 / $6,000) stays enquiry-based — not wired to Stripe.

## 1. Create products + prices
Run the setup script with your own key (it never touches the repo):

```bash
STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-setup.mjs     # test first
STRIPE_SECRET_KEY=sk_live_… node scripts/stripe-setup.mjs     # then live
```

It prints the four price IDs. Re-running is safe (reuses by lookup_key).

## 2. Set Vercel env vars
Project → Settings → Environment Variables → **Production** (repeat with test values for a
Preview env if you want to dry-run there):

| Var | Value |
|-----|-------|
| `STRIPE_SECRET_KEY` | `sk_live_…` |
| `STRIPE_PRICE_PRO_MONTH` | from the script |
| `STRIPE_PRICE_PRO_YEAR` | from the script |
| `STRIPE_PRICE_MAX_MONTH` | from the script |
| `STRIPE_PRICE_MAX_YEAR` | from the script |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` (step 3) |

## 3. Create the webhook
Stripe Dashboard → Developers → Webhooks → **Add endpoint**:

- URL: `https://petrolprice.xyz/api/billing/webhook`
- Events: `checkout.session.completed`, `customer.subscription.updated`,
  `customer.subscription.deleted`
- Copy the **Signing secret** (`whsec_…`) → set as `STRIPE_WEBHOOK_SECRET` (step 2).

## 4. Redeploy
Env changes need a fresh deploy. Push any commit to `main`, or hit Redeploy in Vercel.
Check `https://petrolprice.xyz/api/billing/checkout` no longer 503s.

## 5. Publish the Google OAuth consent screen
`/account` sign-in stays broken until this is done: Google Auth Platform → Audience →
**Publish app** (two-minute click). Needed for customers to view keys/usage/billing.

## 6. Test end-to-end (test mode)
- On `/api`, click Subscribe → Stripe Checkout → pay with `4242 4242 4242 4242`.
- Confirm: webhook fires, a `pp_live_…` key is minted and revealed at `/checkout-success`,
  and the key authenticates: `curl -H "X-API-Key: <key>" https://…/api/v1/history?country=GB`
  returns 3 years (Pro) / 5 years (Max) of series.

## 7. Flip enforcement (separate, deliberate step)
Keys/quota/history are still in **shadow mode**. When ready to actually gate the API for
third parties, set `PPX_API_KEYS_ENFORCED=true` and redeploy. First run
`CRON_SECRET=… node scripts/shadow-report.mjs --days 7` and confirm **SAFE TO ENFORCE**.
(First-party dashboard traffic and `/history` for our own app stay unaffected either way.)

## Notes
- `/history` already gates by tier today (anonymous → none, first-party → full), independent
  of the enforcement flag — that lever is live now. Enforcement only governs whether unkeyed
  *third-party* requests to `/prices` etc. are rejected vs served-and-counted.
- Do **not** advertise "commercial use" harder than the `/api` page already does until the
  source-redistribution rights are confirmed. Redistribution + model-training stay Enterprise.
