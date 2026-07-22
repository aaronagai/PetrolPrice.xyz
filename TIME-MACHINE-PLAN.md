# Plan — "Time machine": see prices as they were on any past date

## What changes (one line)
A date control on the dashboard puts the whole board into **as-of mode**: pick a day and the
table, highlights and market sheets show the prices that were known on that day, not today's.

## Why
We are sitting on ten years of price history that the app only ever exposes as a small chart
in the detail sheet. "What did diesel cost here when I bought the car?" and "were we cheaper
than Thailand in 2019?" are questions no generic fuel app answers. The data is already in
the browser — this is mostly presentation, not collection.

---

## What we already have (measured, not assumed)

Pulled from the live `/api/home-bundle` on 2026-07-22:

| Fact | Value |
|---|---|
| Markets with dated history | **195 / 198** |
| Total dated rows | **48,060** |
| Median start date | **2016-01-01** (~10 years) |
| Oldest market | **Macau, 1994-03-07** |
| Delivery | already client-side — raw CSV per market inside the 4.1 MB bundle |
| Parser | `parseSheetCsvFromText` (`assets/utils.js:3148`), already schema-aware per market, already run off-thread in `assets/home-parse-worker.js` |

**So there is no new pipeline, no backfill and no new storage for the prices themselves.**
The same parsed rows that feed the 1W/1M/1Y detail chart can feed this. That is the single
biggest reason this is cheaper than it sounds.

---

## The three hard parts (all measured)

### 1. The history is sparse and irregular — it is not daily

Distinct dates per market, over ~10 years:

| Market | Readings | Effective cadence |
|---|---|---|
| UK | 471 | ~weekly |
| Singapore | 273 | ~fortnightly |
| **median market** | **132** | **~13/year, i.e. monthly** |
| Venezuela | 18 | ~2/year |
| Iran | 12 | — |
| Yemen | 8 in 16 years | — |

A calendar invites "pick any day", but **for most markets most days have no reading**. The
feature therefore cannot promise "prices on 14 March 2019". It must mean:

> the most recent reading **on or before** the chosen date — with that reading's real date shown.

This is standard last-known-value semantics for price series and is honest, but it has to be
visible in the UI, not buried. Otherwise a market whose last reading was 8 months before the
chosen date silently looks like a live quote.

### 2. Currency conversion is the actual blocker

- The `Currency` sheet in the bundle holds **one current rate per market** (`fx_rate`), with
  **no date column**. Confirmed: 199 rows, header is `group,market,fx_rate,live`.
- `api/_lib/fx-snapshot.js` *does* hold dated FX — but only **18 currencies**, and only
  **2026-03-24 → 2026-07-21** (~4 months, 1,494 points). It exists for `/api/v1/brent`, not
  for this.

So converting a 2016 local price into the user's display currency would apply **today's**
rate. That is not a rounding error — it silently attributes a decade of currency movement to
the fuel price.

Worth noting: **this already affects the existing 1Y chart**, mildly. A ten-year time machine
turns a small existing inaccuracy into an obvious wrong number.

Three ways out, in increasing cost:

- **(a) Native currency only in as-of mode** — free, honest, and the correct default. Each
  market's own currency needs no conversion; the sheet values already are local.
  Cross-market comparison in one currency is disabled for past dates.
- **(b) Convert, but label it** — "converted at today's rate" on every past figure. Cheap,
  but a label does not make a wrong ranking right; sorting 45 markets by a mis-converted
  price produces a confidently wrong order.
- **(c) Real historical FX** — source ~10y of daily rates for ~100 currencies, store it,
  wire it into the converter. This is the expensive option and the only one that makes
  "cheapest market in the world in 2019, in USD" a true statement.

**Recommendation: ship (a), design so (c) can drop in later.** Do not ship (b) as the
end state — a plausible wrong number is worse than an absent one.

### 3. Every derived number is currently "vs today"

Deltas (`1M %`), rankings, Highlights and "Near You" are all computed against now. In as-of
mode each one has to be recomputed **relative to the chosen date**, or hidden. A "1M %" that
still compares to today while the price column shows 2019 is the kind of bug that looks fine
in a screenshot and is nonsense on inspection.

---

## UX & placement

Lives in: the **dashboard** (`app.petrolprice.xyz/`), as a date pill in the controls row
beside the existing fuel tabs (All / Entry / Regular / Premium / Diesel). Not a new page —
the whole point is seeing the *same* board at a different time.

Turning it on puts the page in a visibly different state: a persistent bar under the header,
so nobody mistakes a 2019 board for live prices.

### Sketch — as-of mode on the dashboard

```
┌────────────────────────────────────────────────┐
│ ⛽ petrolprice.xyz              ⊙   ☰           │
├────────────────────────────────────────────────┤
│ ⏳ Showing 14 Mar 2019 · prices in local        │
│    currency          [ Today ]                  │   ← persistent, dismissible only by "Today"
├────────────────────────────────────────────────┤
│ West Malaysia                                   │
│  #  MARKET              PRICE      vs 1M BEFORE │   ← delta re-based to the chosen date
│  1  Malaysia · RON95    RM 2.08    ▼ 1.4%       │
│     └ reading from 11 Mar 2019 (3d before)      │   ← the real sample date, always shown
│  2  Malaysia · Diesel   RM 2.18    ▲ 0.9%       │
│  3  Singapore · Regular S$ 2.17    — no reading │   ← honest gap, not a stale carry-forward
└────────────────────────────────────────────────┘
        [ All ][ Entry ][ Regular ][ Premium ]  📅 14 Mar 2019
                                                 ↑ date pill sits with the fuel tabs
```

**Calendar behaviour**
- Min date clamps to the market's own earliest reading; days with no reading anywhere are
  still selectable (we resolve backwards), but the picker should mark months that have data.
- Default landing: the most recent reading, i.e. today — the control is opt-in.

**Per-market honesty rule.** If the resolved reading is older than that market's own typical
gap (we already compute cadence for the market-page staleness logic — reuse
`max(14d, 2 × median gap)`), show it greyed with the age, or omit it from rankings. Yemen
with 8 readings in 16 years should not appear in a "cheapest on this date" ranking as though
it were a live quote.

---

## Phases

**Phase 1 — as-of table, native currency** *(the honest MVP)*
- Date pill + as-of bar; resolve each market to its last reading ≤ date.
- Table shows price + real reading date + age. Deltas hidden in v1.
- Native currency only; display-currency switch disabled with a one-line reason.
- Reuses the existing parsed rows — no new endpoint.

**Phase 2 — make the rest of the board time-aware**
- Re-base `1M %` and any ranking to the chosen date.
- Highlights / Near You either re-based or hidden in as-of mode.
- Detail sheet opens with its chart focused on the chosen date.

**Phase 3 — historical FX** *(only if cross-currency history is wanted)*
- Source ~10y daily rates for the ~100 currencies in play; store alongside the bundle;
  teach the converter to take a date.
- Unlocks "cheapest market in the world on this date, in your currency" — the genuinely
  novel version of this feature — and retroactively fixes the 1Y chart.

---

## How hard, honestly

| Phase | Effort | Risk |
|---|---|---|
| 1 | ~1–2 days | Low — data and parser already exist |
| 2 | ~2–3 days | Medium — touches every derived number on the board |
| 3 | ~3–5 days + ongoing | High — new external data dependency, needs its own freshness story |

**Phase 1 alone is a real, shippable feature** and is unusually cheap because the history is
already parsed and in the browser. The cost is not fetching the past; it is being honest
about a dataset that is monthly-ish and unevenly covered.

---

## Decisions (2026-07-22)

- **Currency: native only.** Each market shows in its own currency; no conversion happens in
  as-of mode, so every figure is exact. The display-currency switch is disabled for past
  dates with a one-line reason. **Phase 3 is out of scope** — the ranked "cheapest market in
  the world in 2019, in USD" view is explicitly not what we are building. Keep the converter
  date-shaped anyway so it *could* drop in later, but do not build for it.
- **Scope: the table only.** Highlights and Near You stay **live** and are visually marked as
  such, so nothing on screen is silently wrong. Deltas are hidden in as-of mode rather than
  re-based — a `1M %` against today beside a 2019 price is the exact bug this avoids.
  Phase 2 stays on the shelf.

This makes the build **Phase 1 only: ~1–2 days, low risk.**

## Still open

1. **How far back should the picker allow?** Median market starts 2016; earlier is mostly
   empty except Macau (1994) and Greece (2005). Suggest clamping to 2016 globally and
   per-market to that market's first reading.
2. **Does this belong on `/compare` too** — "compare these two markets as of 2019"? Native
   currency makes this well-behaved (each side keeps its own units), so it is cheap to add
   later, but it is not in v1.
