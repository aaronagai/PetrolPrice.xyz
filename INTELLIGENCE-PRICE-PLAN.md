# Plan — Intelligence prices

## What changes (one line)
Alongside "what a litre costs here" and "what a kWh costs here", the site starts answering
**"what a million tokens costs today, per provider, per grade — and what it cost a year ago."**

## Why

The thesis is the brand, not a bolt-on. Petrol is the price of movement, electricity the price of
running things, inference the price of thought. All three are metered, per-unit, published, and
volatile. A site called *the price of basic utilities* that ignores the one utility whose price is
collapsing fastest is leaving the most interesting series on the table.

But the reason to build it is narrower than "AI is big." **Nobody is keeping the history.**
Comparison tables of today's token prices already exist and are well made. What does not exist
anywhere is a rigorous archive: what a million tokens cost on a given date, under a fixed basket,
going back. Vendors reprice and silently rewrite the page; the old number is gone the same day.
That is exactly the gap the fuel product fills — the data was public, nobody archived it — and it is
the one thing a vendor will never publish about itself.

The corollary is that the value starts accruing the day we begin recording and not before. Every
day we do not run the snapshot is a day permanently missing from the series.

## The unit problem (the whole feature turns on this)

A litre of RON95 is fungible. A million tokens is not. Frontier tokens and small-model tokens are
different products at a 1000× price gap, and "price per token" without saying *which* token is
noise dressed as data.

The fuel product already solved this once. It does not publish "the price of petrol" — it publishes
Entry / Regular / Premium / Diesel, using each market's own grade names, and never averages across
them. Same move here:

**Model tiers are fuel grades.** Each provider's own ladder maps to three grades:

| Grade | Fuel analogue | Examples of the vendor's own tier |
|---|---|---|
| **Advanced** | Premium | Opus-class, GPT-*-pro, Gemini Pro |
| **Regular** | Regular | Sonnet-class, mid GPT, Gemini Flash |
| **Entry** | Entry | Haiku-class, mini/nano, Flash-Lite |

The tab strip reads **All · Entry · Regular · Advanced** — the fuel names wherever
a fuel name fits, because the parallel is the point. "Moderate" was considered
for the middle tier and dropped for exactly that reason.

This is a **published mapping, not a capability judgement**. We take the vendor's own tiering — the
same way we take a market's own "RON95" label — and we say so on `/methodology`. We do not benchmark,
score, or rank quality. The moment we do, we are a worse version of a benchmark site and we inherit
every argument about eval methodology. We are the price of the commodity, not the reviewer of it.

Grade assignments live in the registry, one line per model, reviewable in a diff.

## Headline convention (locked)

Token pricing is a mess: input, output, cached input, cache writes, batch discounts, reasoning
tokens billed as output, context-length tiers, per-image and per-second-of-audio. Publishing an
average of those is publishing noise.

**Headline = USD per million tokens, blended 3 input : 1 output, list price, no caching, no batch,
standard context.**

Rationale, stated on the page and in `/methodology`:

- **3:1** because real chat and agent workloads are input-heavy. It is an assumption, so it is
  visible, fixed, and never quietly retuned. (Same discipline as `KWH2500-4999` for electricity and
  ad-hoc DC-fast for charging.)
- **List price, no discounts.** Batch and cache rates are real but conditional; a pump price is what
  you pay when you pull up, not what a fleet contract gets you.
- **USD.** Every provider quotes USD. Unlike fuel, there is no local-currency question.

Everything else is carried as a secondary field, never folded into the headline: `input`, `output`,
`cache_read`, `cache_write`, `batch`, `context_length`, `modality`.

**Human anchor.** "Per million tokens" is jargon. Every headline carries a plain-English second line
computed from it — *"about $X to read a 300-page book, $Y to write one"* (750 words ≈ 1 000 tokens).
Same instinct as "Estimate my pump": the canonical unit is what you are billed, the anchor is what
it means.

## Data model

### Source layering (mirrors the EV plan's base/premium split)

**Base layer — broad, free, keyless, zero maintenance.** OpenRouter's public `/api/v1/models`
returns **337 models across 58 providers** with structured per-token pricing (`prompt`,
`completion`, `input_cache_read`, `input_cache_write`), `context_length`, `knowledge_cutoff` and
`expiration_date`. One fetcher, no scraping, no key. This is our Eurostat.

**Premium layer — narrow, verified, slow.** For the ~20 headline models that carry their own page,
a human checks the provider's own pricing page and records `verified: <date>` plus the source URL.
Aggregator prices can carry routing margin and can lag a provider's cut by days; the headline models
must be the vendor's own number or we are republishing someone else's estimate.

A model with only base-layer pricing publishes and is labelled. A model whose verified price
disagrees with the feed publishes **the verified one**, and the discrepancy is surfaced in the SRE
check, because a persistent gap means one of the two sources is wrong and we want to know which.

### Files

**`data/ai-models-registry.json`** — hand-maintained, one entry per tracked model:

```json
{
  "id": "anthropic-claude-sonnet-5",
  "provider": "Anthropic",
  "model": "Claude Sonnet 5",
  "grade": "standard",
  "feed_id": "anthropic/claude-sonnet-5",
  "source": "https://www.anthropic.com/pricing",
  "verified": "2026-08-03",
  "status": "live"
}
```

`status` is `live` | `retired`. Retired models keep their history and their page — *what a model cost
before it was withdrawn* is precisely the kind of number that disappears everywhere else.

**`data/ai-prices-history.csv`** — the asset. One row per model per day: `date, model_id, input,
output, blended, context, source`. Append-only, in the repo, diffable, ~15 KB/day at 300 models.

Committed to the repo rather than left in KV on purpose: it is the thing that compounds, it must
survive any infrastructure change, and a public archive people can audit is worth more than a
private one they must trust.

### Storage and blast radius

Its own KV key (`ai:all`), its own cron, its own bundle route. **No change to `prices:all`** — that
key is the traffic and the revenue, and this feature gets zero blast radius against it, exactly as
the EV plan ruled.

### Payload discipline, from day one

Today's lesson applies before the first row is written: a payload that carries full history to every
visitor gets slower every day it succeeds. `/api/ai-bundle` ships the **summary tier by default** —
latest price per model plus the change anchors — and history only on request. The mistake we spent
today undoing does not get rebuilt here.

## UX & placement

### 1. The page — `app.petrolprice.xyz/intelligence`
The main artifact and the ranked table, and it *is* the dashboard: `app.min.css`, the app's top bar,
nav overlay and footer, and the dashboard's own table markup (`.app-home-table`, `.app-home-row`,
`.app-home-fuel-tab`). `assets/intelligence.css` holds only what the fuel table has no equivalent
for — the provider mark in the market flag's slot, and the per-million-tokens unit. Price deltas
keep the driver's mapping (**down = green**, a price cut is good news).

```
┌──────────────────────────────────────────────────┐
│ The price of intelligence          3 Aug 2026    │
│                                                  │
│ $ per million tokens · 3:1 input:output          │
│ [ All ] Entry  Regular  Advanced                 │  ← grade tabs = fuel tabs
├──────────────────────────────────────────────────┤
│ #  MODEL                     PRICE      1M %     │
│ 1  Qwen3 Flash        $0.05/Mtok     ▼ 12.0%     │
│ 2  DeepSeek Chat      $0.42/Mtok        0.0%     │
│ 3  Gemini Flash       $0.85/Mtok     ▼  8.3%     │
│ …                                                │
│ 9  Claude Sonnet 5    $4.00/Mtok        0.0%     │
│ 14 Claude Opus        $20.00/Mtok    ▼ 33.0%     │
├──────────────────────────────────────────────────┤
│ ≈ $3 to read a 300-page book at Standard grade   │  ← human anchor
│ Basket: 3:1, list price, no caching · Methodology│
└──────────────────────────────────────────────────┘
```

Structurally this *is* the dashboard table: rows, one comparable unit, grade tabs where fuel tabs
go, the same change columns. The country axis simply collapses — AI has no geography.

### 2. New public page — `/intelligence/{provider}-{model}`
One per tracked model, generated like `/fuel-prices/{market}`: price history chart, the secondary
fields (input / output / cache / batch / context), source and `verified` date, share card via
`scripts/lib/og-card.mjs`. This is the SEO surface — the recurring high-intent queries are
model-specific ("claude sonnet api price"), not category-level.

### 3. The cross-utility chart — `/intelligence` footer block, later its own page
The thing only this site can make. One chart, three lines, indexed to 100 at a common start date:
**a litre of petrol, a kWh of electricity, a million tokens.** Two lines roughly flat, one falling
off a cliff. That is the shareable artifact, and it is an argument for the brand as much as a chart.

Later, the purchasing-power view: the same million tokens as a share of median local wage, which
reconnects the feature to the 196-market spine.

### 4. Dashboard — a nav entry, not a card (v1)
The dashboard itself stays about fuel: no new card, no new tab, no data on its critical path. The
app nav menu gains one **Intelligence** entry, next to Compare and Electricity, which is how anyone
already in the app finds it.

## Phasing

1. **v1 (ship first, ship small):** the fetcher, the registry (~10 providers × 3 grades ≈ 30
   models), the `/intelligence` page, and **the daily snapshot recording from day one**. No per-model pages.
2. **v2:** `/ai-prices/{provider}-{model}` pages, share cards, sitemap entries, the human anchor
   line, region-free hub polish.
3. **v3:** `/api/v1/intelligence`, an MCP tool, `openapi.json` entry, `llms.txt`. BD repitches the
   existing API to procurement and AI-infra buyers.
4. **Later:** cross-utility index page, purchasing-power view, retired-model archive as a feature
   rather than a side effect.

## Risks / edge cases

- **"A token is not a litre" is the fair criticism** and it never fully goes away. Mitigated by
  publishing the vendor's own grade ladder and refusing to score capability. If a reviewer wants to
  argue Sonnet-class beats a rival's mid tier, that argument is not ours to have.
- **Aggregator drift.** Base-layer prices can carry routing margin or lag a provider's cut. Headline
  models are verified first-party; the SRE check surfaces persistent disagreement.
- **Model churn is violent.** Names change, tiers get renamed, models retire mid-quarter. `status:
  retired` plus the feed's own `expiration_date` handles it; the history stays.
- **The archive has no back-fill.** Unlike fuel, where the sheets carry a decade, this series starts
  the day the cron does. There is no shortcut and no way to buy the missing months later.
- **Modality creep.** Image, audio and video pricing use different units entirely. v1 is text-only
  and says so; a per-image headline is a separate basket decision, not a column.
- **Focus.** The fuel API is still gated on real demand (Stripe waits for three key requests). This
  should not consume engineering that the paying product needs — which is why v1 is a fetcher, a
  registry and one page, not a section.
- **Free tiers and $0 models** (22 of 337 in the feed) would sit at the top of a cheapest-first
  ranking and make it useless. They are excluded from the ranking and listed separately, the same
  way the fuel table excludes rows with no usable price.

## Decisions (locked 2026-08-03)

1. **Grades are the vendor's own tiers, mapped, not benchmarked.** Entry / Regular / Advanced.
2. **Headline is USD per million tokens, 3:1 input:output, list price, no caching, no batch.**
   Every other rate is a secondary field.
3. **Base layer is the OpenRouter public feed; headline models are verified first-party.** Verified
   wins on disagreement; the gap gets reported.
4. **History is an append-only CSV in the repo**, not KV. It is the asset, it must be auditable, and
   it must survive infrastructure changes.
5. **Separate KV key (`ai:all`), separate cron, separate bundle route.** Zero blast radius on
   `prices:all`.
6. **Summary tier by default on the new bundle**, from the first commit.
7. **Text-only in v1.** Image/audio/video pricing is a different basket, not another column.
8. **It lives at `app.petrolprice.xyz/intelligence`, wearing the dashboard.** Not a
   marketing page that resembles the app: it loads `app.min.css`, the app's top bar,
   nav overlay and footer, and the dashboard's own table markup, so the two surfaces
   cannot drift apart. `petrolprice.xyz/intelligence` redirects there, the way
   `/home` does. Superseded the earlier call to put it on the marketing host.
9. **Never publish a blended "price of AI."** Grades are never averaged together, for the same
   reason home and public charging are never averaged: the blend is true of nobody.

## The reasoning-token hole (v1 ships with this open)

Price per token is the metered unit, so it is the honest one to publish — but it is
not a unit of *work*. Two models given the same job can burn wildly different token
counts, and a reasoning model bills for thinking the user never sees. A model can
therefore be cheaper per token and dearer per answer.

Pricing per task would fix it and would drag us into benchmarking, which decision 1
exists to avoid. So: disclose, do not re-unit. The page states it in plain words
under the table, and the registry gains a `reasoning` flag so a row can carry the
warning where it applies. A "per typical answer" secondary metric is a v3 question,
not a v1 column.

## Provider marks

Logos come from `@lobehub/icons-static-svg` (MIT), synced by `scripts/copy-ai-logos.js`
the way `copy-flag-icons.js` syncs flags. simple-icons was the first choice and lost:
OpenAI and xAI have been withdrawn from that set and Cohere and Bedrock were never in
it, which left four of ten providers on monogram fallbacks.

They render as CSS masks rather than `<img>`, so a single-path mark painted in
`currentColor` takes the row's colour instead of resolving to black against a black
row — which is exactly how they first shipped, invisible.

## Feed snapshot (2026-08-03, illustrative)

From the live OpenRouter feed at 3:1 blend, USD per million tokens: an Anthropic ladder at roughly
**$20 / $4 / $2** across Frontier / Standard / Light; cheap-end models at **$0.42** (DeepSeek Chat)
and **$0.05** (Qwen Flash); the full priced range spanning **$0.015 to $262.50** — about a
17 000× spread across 315 priced models. Within a single vendor's ladder the spread is ~10×, which
is why the grade tabs are load-bearing and a category average would be meaningless.

## Open questions

- **Is 3:1 the right basket?** It is defensible and fixed, but a heavy-output agent workload looks
  more like 1:1. Worth one round of sanity-checking against real usage before locking publicly —
  after publication the basket cannot move without breaking the series.
- **Does the cross-utility chart need a common start date** that all three series actually cover?
  Fuel goes back to 2016, electricity is biannual, tokens start today. The honest version may have
  to begin the day the token line does.
- **Do retired models stay in the ranking** (greyed, with an end date) or drop to an archive page?
