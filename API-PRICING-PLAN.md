# API keys + Stripe — build plan

*Draft, 2026-07-21. Goal: turn the free public `/api/v1` into a metered, paid product without
breaking the site's own frontend or the CDN cache that keeps it fast.*

---

## In plain English

Today `/api/v1/prices` is free, unlimited, and needs no key. Anyone can pull 196 markets of
fuel prices forever and we learn nothing about who they are. This plan puts a key in front of
it, counts usage, and charges for the tiers above free.

Three things make it harder than "check a header":

1. **Our own site is a client.** `app.html` and the compare page call `/api/v1/prices`, `/geo`
   and `/brent`. Gate them naively and the dashboard goes dark.
2. **The CDN cache is shared.** These responses are `public, s-maxage=10800`. A per-key
   response must never enter a shared cache — that leaks one customer's data to another and
   makes usage counts fiction.
Nothing else here is hard. Storage is already solved — see below.

And one thing that is easier than expected: **no third party is using the API today.** That
removes migration risk entirely — there is nobody to break, no notice period, nothing to
grandfather. It replaces it with a sharper risk, addressed in the build sequence below: there is
no validated demand either.

---

## Storage — already provisioned *(verified 2026-07-21)*

An earlier note in this project claimed KV was unprovisioned. **That is out of date.** Verified
against production:

- The `petrol-price-xyz` Vercel project has an Upstash for Redis store, `petrolprice-cache`
  (Free tier), created 2026-06-10 and linked to **Production and Preview**.
- `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_URL`, `REDIS_URL` and
  `KV_REST_API_READ_ONLY_TOKEN` are all present and scoped to Production and Preview.
- A cache-busted GET to `/api/home-bundle` returns `x-petrolprice-kv: configured` and
  `x-petrolprice-proxy: home-bundle-kv` — KV is not merely configured, it is actively serving.

So `kvReady()` is true, there is somewhere to put keys and counters, and **Phase 1 step 1 is
already done.**

Two traps when re-verifying this:

- **Use GET, not `curl -I`.** The HEAD path at `api/home-bundle.js:85` returns
  `new Response(null, …)` carrying only `X-PetrolPrice-Bundle-Filled`. A HEAD request makes a
  working KV setup look unconfigured.
- **Check the right project.** `.vercel/project.json` names `petrolprice-xyz`, which is a
  duplicate with no production deployment. The live project is the hyphenated
  `petrol-price-xyz`.

---

## The three traps found in the current code

### Trap 1 — first-party traffic must stay keyless

| Caller | Today | After |
|---|---|---|
| `app.html`, `/compare` (browser, same origin) | keyless | **still keyless**, still CDN-cached |
| Third-party server, `curl`, another site | keyless | **key required** |

Rule: if `Origin` or `Referer` is one of ours (`petrolprice.xyz`, `app.petrolprice.xyz`,
`*.staging.petrolprice.xyz`, `localhost`), serve the cached public response unchanged. Otherwise
require a key. A browser cannot forge `Origin` cross-site, so this holds for the case we care
about — someone scripting against us from a server has no `Origin` at all and lands in the
metered path.

This is not airtight against a determined scraper spoofing `Referer` from curl. It does not
need to be. It needs to make the paid path the easy path.

### Trap 2 — never cache a keyed response publicly

```
keyless first-party  → Cache-Control: public, s-maxage=10800, stale-while-revalidate=86400   (unchanged)
keyed                → Cache-Control: private, no-store
```

Also add `Vary: Origin` to the `/api/(.*)` header block in `vercel.json`, which today only
varies on `Accept-Encoding`. Without it the CDN can hand a first-party cached body to a keyed
request and vice versa.

### Trap 3 — CORS currently rejects the auth header

`corsHeaders()` in `api/_lib/v1-common.js` allows only `Content-Type`. Browser clients sending
a key would fail preflight. Add `Authorization, X-API-Key` to `Access-Control-Allow-Headers`.

---

## Architecture

### Key format and storage

Keys are `pp_live_<24 random base62>`. We store **only a SHA-256 hash** — Web Crypto
(`crypto.subtle.digest`) is available on the Edge runtime, so this works in the existing
`export const config = { runtime: 'edge' }` handlers with no runtime change.

```
key:<sha256>            → { customerId, tier, status, createdAt }        (hash → account)
usage:<customerId>:<YYYY-MM>  → integer, INCR per request, 40-day TTL
cust:<customerId>       → { email, stripeCustomerId, tier, keyHashes[] }
```

One `GET` and one `INCR` per keyed request — roughly 15ms on Upstash from the edge. Counting is
fire-and-forget: if the `INCR` fails we serve the request anyway. Never fail a paying customer's
call to protect a counter.

### Request flow

```
  request → /api/v1/prices
     │
     ├─ OPTIONS?  → preflight (now allows X-API-Key)
     │
     ├─ first-party Origin/Referer?  → existing public path, CDN-cached, unmetered
     │
     └─ else → read X-API-Key (or Authorization: Bearer)
            ├─ missing  → 401 + link to /api#pricing
            ├─ unknown/revoked → 401
            ├─ over quota → 429 + X-RateLimit-* headers + upgrade link
            └─ ok → INCR usage, serve with Cache-Control: private, no-store
```

Implement this once in a new `api/_lib/api-auth.js` exporting `authenticate(req)`, then call it
as the first line of each `api/v1/*.js` handler. Do not duplicate the logic across four files.

### Stripe

Checkout only — no custom billing UI.

- **Checkout Session** per tier (`api/billing/checkout.js`), redirects to Stripe.
- **Webhook** (`api/billing/webhook.js`) on **Node runtime, not Edge** — signature verification
  is far simpler with the Stripe SDK than hand-rolling HMAC on Web Crypto. Handles
  `checkout.session.completed` (mint key, email it), `customer.subscription.updated` (change
  tier), `customer.subscription.deleted` (downgrade to free, keep the key alive at free limits
  rather than revoking — a dead key generates a support ticket, a throttled one generates an
  upgrade).
- **Billing portal** link for card changes and cancellation. Stripe hosts it; we link to it.

Metered/usage-based billing is explicitly **out of scope for v1**. Flat monthly tiers with hard
caps. Usage billing doubles the surface area and nobody has asked for it yet.

---

## Tiers — superseded

The four-tier table that stood here has been **replaced by `PetrolPrice-API-Pricing-Spec.md`
v1.0** (2026-07-21), which is now the source of truth. Five tiers: Free, Developer $19,
Startup $79, Business $199, Enterprise. `TIERS` in `api/_lib/api-auth.js` matches it, and
`scripts/api-auth.test.mjs` asserts the match so the two cannot drift apart silently.

What the spec got right that this plan had wrong:

- **Webhooks are what justifies Business.** A capability, not a bigger number. Without them
  $79 cannibalises $199.
- **The archive is a separate product** ($2,500 one-time / $6,000 a year), not a tier. Research
  and policy buyers want files, not rate limits, and will pay more for them than any API tier.
- **Do not publish an Enterprise floor.** This plan's "from $1,000/mo" anchors the negotiation
  low before it starts. The public page now says "Let's talk".

Deviations applied on the public page, deliberately:

- **Caching allowance cut from 7 days to 24 hours.** At our publication cadence — most markets
  refresh weekly or slower — a 7-day cache lets a 1,000-request free key serve a real product
  indefinitely, which is exactly what the spec's own §1 warns about.
- **"63+ countries" corrected to 196** throughout. The spec undercounts by 3×.
- **No uptime commitment published.** The spec offers 99.9% at Business; the project runs on a
  Vercel Hobby plan with no SLA underneath it. Sell that only after moving to Pro.

Still open, in the spec but not implemented: burst limits need a per-minute counter (only
monthly exists), overage needs Stripe metered billing, and **webhooks do not exist at all** —
they are the largest single build in the document and Business is not sellable without them.

---

## Where it lives

### `/api` (existing `api.html`) — becomes the product page

The page today is pure reference docs. It gains a pricing block between the intro and the
endpoint reference:

```
 /api                                                    petrolprice.xyz
 ─────────────────────────────────────────────────────────────────────────
  Fuel price API                     196 markets · 10 years of history

  [ intro + quickstart curl ]                        ← existing, unchanged

  ┌─ Pricing ──────────────────────────────────────────────────────────┐
  │                                                                     │
  │   Free          Developer         Business         Enterprise       │
  │   $0            $29/mo            $149/mo          from $1,000/mo   │
  │   1k req/mo     50k req/mo        500k req/mo      custom           │
  │   current       + 90d history     + 10y history    + redistribution │
  │   prices        + support         + CSV export     + FX & subsidy   │
  │                                                                     │
  │   [Get a key]   [Subscribe]       [Subscribe]      [Talk to us]     │
  └─────────────────────────────────────────────────────────────────────┘

  Authentication                                     ← new section
    curl -H "X-API-Key: pp_live_..." https://petrolprice.xyz/api/v1/prices

  [ endpoint reference ]                             ← existing, unchanged
```

### `/api/keys` — new page, the whole dashboard

Deliberately minimal. One page, no login system of its own — access is by emailed magic link,
so there are no passwords to store.

```
 /api/keys                                               petrolprice.xyz
 ─────────────────────────────────────────────────────────────────────────
  Your API keys                              aaron@example.com · Developer

  ┌─────────────────────────────────────────────────────────────────────┐
  │  pp_live_••••••••••••••••••••3f2a      created 21 Jul   [Revoke]    │
  └─────────────────────────────────────────────────────────────────────┘
  [+ Create key]

  This month            18,204 / 50,000 requests
  ▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░  36%                  resets 1 Aug

  [Manage billing →]   (Stripe portal)      [Upgrade to Business]
```

The full key string is shown **once**, at creation, with a copy button. After that only the
last 4 characters — we hold the hash, not the key, so we genuinely cannot show it again. Say so
on the page.

### Not built in v1

No team seats, no per-endpoint pricing, no usage-based overage, no OAuth, no SDKs. Each of
these is a real request from a real customer away, and none has arrived yet.

---

## Build sequence

With no existing users, the expensive mistake available here is building Stripe checkout, a
magic-link login and a self-serve key dashboard for zero customers. So the work is staged, and
each stage is unlocked by evidence from the one before it.

### Phase 1 — the gate *(build now, ~2–3 days)*

1. ~~**Provision Upstash.**~~ **Done** — `petrolprice-cache` is live and serving. Start at 2.
2. **`api/_lib/api-auth.js`** — key generation, SHA-256 hashing, lookup, quota check,
   first-party bypass. Unit-test the first-party matcher hard: it is the one piece that can take
   the live dashboard down.
3. **Wire into `api/v1/*.js`** behind `PPX_API_KEYS_ENFORCED`, shipped **off**, logging
   would-block decisions for 72 hours. The purpose is no longer to find existing users — it is
   to prove the first-party matcher never misfires on our own frontend, and to confirm the
   zero-third-party-traffic assumption is *measured* rather than believed.
4. **CORS + `Vary: Origin` + cache-control split.** Small; do it with step 3.
5. **`scripts/mint-api-key.mjs`** — mint, list and revoke keys from the CLI.
6. **Turn enforcement on.** No notice period, no grandfathering — there is nothing to
   grandfather.

Phase 1 ends with a metered, gated API whose keys are minted by hand. That is enough to serve
the first ten customers. **You do not need Stripe to take money from ten people — you need an
invoice.**

### Phase 2 — self-serve billing *(only once 3+ people have asked for a key)*

Stripe products, checkout endpoint, webhook on Node runtime, portal link. Trigger is three
genuine access requests, inbound or outbound-sourced. Not before.

### Phase 3 — the dashboard *(only once >10 paying customers)*

`/api/keys` + magic-link auth + usage meter. Until then, key delivery is an email from you and
usage questions are answered by running the CLI script. Ten customers is roughly where that
stops being tolerable.

### In parallel from day one — demand validation

Zero API users for the whole time the endpoint has been public *is itself the finding*: inbound
will not happen on its own. This is the one place the outbound argument is unambiguously right.

So alongside Phase 1: put the pricing block on `/api`, then pick ten target companies by hand —
downstream fuel retailers, EM/FX research desks, logistics platforms — and contact them
yourself. The goal is not revenue. It is to learn which tier they react to, and whether they ask
for history depth, redistribution rights, or a market we do not yet cover. **Phase 2 begins when
that answer exists**, and the answer will probably change the tiers above.

---

## Open decisions

- **Attribution on the free tier** — enforceable only socially. Keep the requirement, expect
  some leakage, do not build detection for it.
- **Does the SEO market-page build hit `/api/v1`?** `scripts/build-market-pages.mjs` reads the
  bundle, not v1, so it should be unaffected — confirm before enabling enforcement.
- **Should the free tier exist at all?** Weak argument for it while demand is unproven: a free
  tier is how developers evaluate you, but with zero traffic there are no developers evaluating.
  Recommend keeping it — it costs nothing and it is the honest on-ramp — but do not spend any
  build time optimising it.

---

## What this is really for

The revenue from tiers one through three will be small for a while — a handful of developers at
$29. That is not the point. The point is that a priced API turns "a fuel price website" into
"a data company with customers," which is the thing the enterprise conversations and the next
funding round are actually built on. Ship it for the repositioning; take the MRR as a bonus.
