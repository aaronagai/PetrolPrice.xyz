# Becoming the reference — benchmark plan

*Draft, 2026-07-28. Goal: stop being "a fuel price website with an API" and become the number
other people cite. The Platts/Argus shape, not the project44 shape.*

---

## In plain English

A benchmark business doesn't win on having data. It wins on being **trusted and quotable**.
People write your name into papers, articles and contracts because they can see exactly how you
got your number and they believe you'll still be here in five years.

We already have the hard part — 198 markets, back to 1994, collected daily, automatically.
What we don't have is any of the trust scaffolding. Right now a visitor sees a price with **no
indication of where it came from**. That single gap is what stops a researcher citing us and a
journalist quoting us.

This plan is mostly *surfacing what already exists*, not building new machinery.

---

## What we already have that a benchmark needs

| Asset | State | Why it matters |
|---|---|---|
| **198 markets** | live | Incumbent's API page lists 135. EU Oil Bulletin covers 27. |
| ~~History to 1994~~ | **retracted 2026-07-28** | Measured: only **36 rows of 48,410 predate 2016**, in 4 markets. 191 of 195 markets start 2016+. The incumbent's 2014 series is **deeper** than ours. There is no depth advantage — see the source audit below. |
| **Daily automated collection** | live | `pp-refresh` + cron. Continuity is a benchmark requirement and ours is already unattended. |
| **Cadence-aware staleness** | live, unpublished | `max(14d, 2 × median gap)`, capped 120d — a market is stale only relative to its own rhythm. This is genuinely sophisticated methodology and **nobody can see it.** |
| **Per-provider granularity** | live, unsurfaced | The bundle carries `provider` per row (Singapore: SPC, Shell, Esso). The incumbent publishes one national average. We are *more* granular and don't show it. |
| **Machine-readable access** | live | OpenAPI, MCP server, versioned `/api/v1`. |

## What's missing — verified against the code, 2026-07-28

1. **No provenance anywhere.** `scripts/build-market-pages.mjs` contains no source, ministry, or
   attribution logic. Every one of the 196 market pages publishes a number with no origin.
2. **No methodology page.** `docs/forecast-methodology.docx` exists as a Word file that has
   never been published.
3. **No corrections record.** The 2026-06 pipeline rewrite repaired 45 corrupt rows. That
   happened silently. A benchmark publishes revisions.
4. **No citation format.** A researcher has nothing to paste into a bibliography.
5. **No immutable snapshots.** A paper citing today's figure cannot be reproduced in 2030.
6. **No licence statement** on the public price data.
7. **No continuity or independence statement.**

---

## Phase 1 — Provenance *(the foundation, build first)*

Nothing else in this plan works without it. This is also the highest-credibility-per-hour work
available anywhere in the project.

**Build a source registry** — one entry per market, stored beside the market registry:

```
{ "malaysia": {
    "authority": "Ministry of Finance / KPDN weekly ceiling price",
    "url": "https://…",
    "cadence": "weekly, Thursday",
    "grades": { "RON95": "…", "RON97": "…", "diesel": "…" },
    "unit": "MYR per litre",
    "basis": "regulated ceiling price, nationwide" } }
```

Much of this is already implicit in `pp-refresh.py` and the sheet tabs — this is writing it down
in one place, not discovering it.

**Where it appears:**

- **`/fuel-prices/<market>`** — new "Where this number comes from" section, placed **directly
  below the price history table and above the FAQ**:

```
 ┌─ Where this number comes from ─────────────────────────────┐
 │  Authority   Ministry of Finance (KPDN) — weekly ceiling   │
 │  Published   Thursdays · last seen 2026-07-23 (fresh)      │
 │  Basis       Nationwide regulated ceiling, MYR per litre   │
 │  Grades      RON95, RON97, diesel                          │
 │  Providers   Petronas · Shell · Petron        [compare →]  │
 │                                             Full method ↗  │
 └────────────────────────────────────────────────────────────┘
```

- **`/methodology`** — new top-level page. Collection process, grade definitions, unit and
  currency handling, gap policy, and the cadence-aware staleness rule written out properly.
  Fold in the unpublished `forecast-methodology.docx` as a section.
- **`/api/v1/prices`** — add a `source` object per market. Machine-readable provenance is what
  makes us safe to build on.

**Side benefit:** 196 pages × a genuine block of unique, factual, non-templated content is real
SEO weight, and it directly answers the "thin template" risk flagged in `SEO-PLAN.md`.

---

## Phase 2 — Citability *(unlocks academic adoption)*

Citations are how a benchmark forms. Make citing us the path of least resistance.

- **Citation block on every market page** — APA and BibTeX, one copy button. Cheap to build,
  disproportionate payoff.
- **Immutable dated snapshots** — a permanent, never-rewritten URL per publication date
  (`/data/snapshots/2026-07-28.json`). Reproducibility is table stakes for research citation,
  and we already write `prices:all:last` and keep `data/prices-snapshot.json`.
- **A DOI via Zenodo** — free, permanent, and turns the archive into a formally citable dataset.
  This is the single cheapest thing that makes academics take us seriously.

---

## Phase 3 — Corrections and continuity *(trust over time)*

- **Public revisions log** — `/methodology/revisions`. When a historical figure changes, record
  what, when, and why. Publishing mistakes is how benchmarks earn trust, not how they lose it.
- **Continuity statement** — publication cadence, notice period before any breaking change,
  archive availability. Nobody writes an index into a contract they think might vanish.
- **Independence statement** — we don't trade fuel, we take no money from fuel retailers to
  influence a number. Trivially true today; say it out loud.

---

## Phase 4 — Adoption *(get cited)*

- **Licence the public headline prices permissively — recommend CC BY.** See open decisions.
- **Press kit** at `/press` — embeddable charts, a clear "free to quote with attribution" line,
  and a contact. Journalists use whatever is easiest to use legally.
- **Pitch the citation, not the product.** Researchers and reporters writing about fuel prices
  are not sales leads — they are how we become the standard.

---

## Phase 5 — The index product *(the eventual money)*

Once provenance and continuity exist, publish a **named index**: e.g. *PetrolPrice Retail Diesel
Index — Malaysia, monthly average*, versioned, and **never restated after its cutoff**.

That is the object a fuel-surcharge clause can point at, and it is the thing enterprises buy —
because what they are really buying is auditability, not numbers.

Do not start this before Phases 1–3. An index without a published method is just a number.

---

## What NOT to do

- **Don't build webhooks.** Still the largest unbuilt item and still nobody has asked.
- **Don't chase enterprise direct.** No SLA, no SOC 2, sole proprietorship. Years away.
- **Don't add markets.** 198 already beats everyone. Depth and trust beat breadth now.
- **Don't rewrite the collector.** It works and runs unattended. That *is* the moat.

---

## Open decisions — need the owner's call

1. **Licence the public current prices under CC BY (attribution, commercial use allowed)?**
   **Recommend yes.** The incumbent's data is CC BY-NC-ND — non-commercial *and* no-derivatives.
   Going permissive on today's headline numbers makes us the obvious choice for every journalist
   and researcher, and each use produces a citation and a backlink. We would still sell the API
   (freshness, volume, machine access) and the deep history, which is where the value actually
   is. The risk is a competitor bulk-copying current prices — but they can already scrape the
   site, and the 1994 archive is the part that can't be copied.

2. **Mint a Zenodo DOI for the archive?** Free and permanent. Recommend yes, after Phase 1 —
   a DOI pointing at data with no published method is worse than none.

3. **Index cadence** — monthly is the norm for contract reference and the least work. Weekly is
   more useful to hauliers. Monthly first.

---

## Sequence

| # | Work | Effort | Unlocks |
|---|------|--------|---------|
| 1 | Source registry + market page block + `/methodology` | Largest single item | Everything |
| 2 | `source` object in `/api/v1/prices` | Small | Machine-readable trust |
| 3 | Citation block + immutable snapshots | Small | Research citation |
| 4 | Zenodo DOI | Tiny | Academic legitimacy |
| 5 | Revisions log + continuity statement | Small | Contract-grade trust |
| 6 | Licence + press kit | Tiny build, big decision | Journalist adoption |
| 7 | Named index | Medium | Enterprise revenue |

Item 1 is the whole plan's load-bearing wall. Items 2–6 are each small. Item 7 waits.

See also: `API-PRICING-PLAN.md` (tiers), `SEO-PLAN.md` (the traffic engine this feeds),
`.claude/skills/bd/references/product.md` (verified competitor facts).
