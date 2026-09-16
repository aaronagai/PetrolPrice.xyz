# Plan — Water prices

## What changes (one line)
Alongside petrol and electricity, the site starts answering **"what a cubic metre of tap water
costs a household here — supply, sewerage and tax included — and how that compares across
borders."** Same flow as the other two: a Google workbook → a bundle route with KV → a built page.

## Why
Water is the third utility bill and the only one nobody publishes comparably. The two global
datasets are the World Bank's **IBNET tariff database** (per-utility, public, but the site was
unreachable on 2026-09-16) and GWI's **Global Water Tariff Survey** (641 cities, paywalled). There
is no GlobalPetrolPrices for water — GPP's `/water_prices/` is an empty shell page. So, like public
EV charging, the difficulty is the product: a clean, cited, per-country household water price at a
stated consumption level is not available free anywhere today.

It also finishes the "household utilities" story the Products menu already tells (Petrol, Electricity,
LPG, Natural gas): one site, every bill.

## The number (locked unless you object)

**Headline = all-in price per m³ for a household using 15 m³/month**, i.e. the monthly bill at
15 m³ divided by 15. It includes: water supply, wastewater/sewerage where billed with water, fixed
and meter charges amortised over the 15 m³, and VAT. Local currency; `fx_rate` on Overview converts
to USD for the ranked table, exactly as electricity does.

Why this basis and not the electricity convention (marginal per-kWh, fixed charges excluded):

- **15 m³/month is the international standard** — IBNET and GWI both quote it, so every published
  benchmark can be cross-checked against ours.
- **Fixed charges are a much larger share of a water bill** (often 30–50%: UK standing charges,
  French *abonnement*, Malaysia's IWK sewerage which is a flat monthly sum). Excluding them would
  make a per-m³ figure misleading for the one question people ask — "what do I pay".
- It is the same basis as electricity's Eurostat tier (band DC is an all-in average at a
  consumption level), so the two pages agree on what "household price" means.
- Increasing-block tariffs (Malaysia 0–20 m³ at one rate, 20–35 at another) resolve cleanly:
  compute the bill at 15 m³, divide. No blending judgement.

Each market's `markets/<market>.md` states the tariff blocks, the fixed charges, what sewerage is
billed as, and the arithmetic — the same audit trail the curated electricity markets carry.

**Business and industrial**: only where a regulator publishes a non-domestic per-m³ tariff, at
levels fixed in Phase 0 (proposed **100 m³/month** and **1,000 m³/month**). Otherwise `-`. Blank
beats guessed.

## Where it lives on the site

| Surface | What | New or existing |
|---|---|---|
| **`/water`** | Ranked table, one row per country and customer class: provider · household price per m³ (USD, local on hover) · "since" date · region filter. Same template and tokens as `/electricity`. | New page, built by `scripts/build-water.mjs` |
| **Products menu** (header dropdown, burger, footer) | "Water — Household tariffs per m³" with `assets/icons/water.svg` between Electricity and LPG | Edit `partials/lt-header.html`, `lt-footer.html` **and the ~12 pages that inline the header** (only methodology inlines the partial at build) |
| **`/water/<slug>`** | Per-market page with the tariff card by provider/class and price history | Later — electricity has the rewrite in `vercel.json` but builds only the index; do both together |
| **`/methodology`** | A "Water" section stating the 15 m³ basis, what is included, sources per tier | Existing page, new section |
| `sitemap.xml`, `llms.txt`, OG image | `/water` listed and described | New — and **`/electricity` is missing from all three today**; fix both in the same change |
| Dashboard app, `/api/v1`, MCP | Not in this plan. Phase 5 once the data exists. | — |

Sketch of `/water` (mobile, 390 px):

```
┌──────────────────────────────────────────┐
│ petrolprice.xyz | Water                  │
├──────────────────────────────────────────┤
│ Household water prices                   │
│ What 1 m³ of tap water costs a           │
│ household using 15 m³ a month —          │
│ supply, sewerage and tax included.       │
│ [All regions ▾]  [Household ▾]           │
├──────────────────────────────────────────┤
│ 🇲🇾 Air Selangor          0.27 USD       │
│    Malaysia · Household   since Jan 2026 │
│ 🇸🇬 PUB                   2.31 USD       │
│    Singapore · Household  since Apr 2024 │
│ 🇬🇧 Ofwat (avg of cos.)   4.12 USD       │
│    United Kingdom · Hh.   since Apr 2026 │
│ …                                        │
├──────────────────────────────────────────┤
│ Per m³, USD at today's rate. Local price │
│ and what is included: see each market.   │
└──────────────────────────────────────────┘
```

## Data model — the workbook

A **third workbook** (`WaterPrice.xyz`), never a tab in the fuel or electricity books, for the
same reason electricity got its own: a water-source outage must not be able to touch pump prices.

```
Overview   group | market | currency | fx_rate | live | notes
<market>   date | provider | household | business | industrial | basis | url | verified
```

- Same first five columns as electricity, so `parseElectricityMarketCsv`, the quality gate, the
  KV codec and the bundle route work unchanged behind a water policy object.
- `provider` = the utility or the regulator (Air Selangor, PUB, Ofwat). Multi-utility countries
  get one row per utility on the same date, like Malaysia's three electricity utilities.
- Rows oldest → latest, keyed `(date, provider)`; the date is the tariff's effective date.
- `basis` / `url` / `verified` are the provenance columns the electricity schema already defines
  (columns 7–13); water uses them from day one instead of migrating later.
- Unit is **local currency per m³, VAT included**, declared per market on Overview. Storing the
  wrong direction of `fx_rate` produced a $13,217/kWh Hungary once; the bounds check
  (`0.02–15 USD/m³`) catches that class on write.

## Sources, by tier (precedence: curated > national statistics > IBNET)

| tier | markets at launch | what it gives | script |
|---|---|---|---|
| **Curated** | ~20 | full tariff schedule from the regulator/utility, cited per row, with history where the regulator publishes it | hand-written `add_<market>.py` + `markets/<market>.md` |
| **National statistics** | EU-ish | Eurostat has **no** water price dataset. Candidates: EurEau (Europe), Ofwat (England & Wales, 17 companies, yearly), ERSAR (Portugal, per municipality), regulators in AU/NZ/CA | one `fetch_history_<source>.py` each, only where a real series exists |
| **IBNET** | breadth | per-utility household tariff at 15 m³/month, ~210 utilities | `fetch_history_ibnet.py` — **spike first**: site unreachable on 2026-09-16; may need the Excel export or the World Bank data catalogue |

Pilot curated set (chosen for source quality and traffic, not geography):
Malaysia (SPAN — per-state: Air Selangor, SAJ Ranhill, PBAPP, SAINS, Sabah…), Singapore (PUB —
water + waterborne fee + water conservation tax), UK (Ofwat/company charges schemes), Ireland
(no domestic charge — a real, notable zero), Australia (Sydney Water, Melbourne retailers),
New Zealand (Watercare), USA (no national; start with the AWWA/Circle of Blue 30-city survey or
leave for later), Germany (BDEW average), France (SISPEA national average), Netherlands (Vewin),
Denmark, Japan (Tokyo Bureau of Waterworks), South Korea (K-water), India (Delhi Jal Board — free
up to 20 m³, another notable zero), Indonesia (PAM Jaya), Thailand (MWA), Philippines (Manila
Water/Maynilad), Hong Kong (WSD — first 12 m³ free), Türkiye (İSKİ), South Africa (Johannesburg
Water), Brazil (Sabesp).

Rejected up front: Numbeo (bottled water, not tap), GPP (no data), GWI (paid, licence forbids
republishing).

## The pipeline — `water/` under `~/Library/Application Support/PetrolPrice`

Mirrors `electric/` file for file:

```
water/
  README.md  REFRESH_SOURCES.md
  run_sync.sh            launcher; CLT python first; publishes the bundle after a real run
  wp-refresh.py          the refresh (see "shared core" below)
  fetch_history_ibnet.py fetch_history_ofwat.py …   source adapters = seed generators
  add_<market>.py        seeds (destructive ws.clear(); keep matching the sheet)
  markets/<market>.md    audit trail per curated market
  water-config.json      spreadsheet id
  authorities.json       market → regulator/utility for the provider column
```

**Shared core.** `ev-refresh.py` is 1,240 lines and only ~300 are about electricity. Rather
than a second copy that drifts, extract the generic parts — auth + quota retry, `EvSheetModel`
(row identity, `blank_cell`, `value_at`, `latest_for`), `build_rows` (bounds, back-date guard,
drift, **fills**), the run summary and log — into `shared/utility_refresh.py`, and make both
`ev-refresh.py` and `wp-refresh.py` thin: sources, bounds, schema, precedence. Guard the refactor
with the synthetic `build_rows` test written on 2026-09-16 and a before/after `--dry-run` diff
over all 151 electricity markets (must be identical). This is the one piece of real engineering in
the plan; everything else is copying a proven shape.

**Schedule.** Water tariffs change once a year (typically 1 Jan / 1 Apr / 1 Jul), so a **weekly**
launchd agent `com.petrolprice.water-sync` (Wednesdays 11:30, after electricity's 11:00) is
plenty. Separate agent, separate log, same reason as always.

## Site plumbing (repo)

| file | role | how much is new |
|---|---|---|
| `api/_lib/water-sheet.js` | sheet id, KV keys `water:all` / `water:all:last`, quality policy, bounds | ~80 lines; imports the parsers from `electricity-sheet.js` |
| `api/water-bundle.js` | `/api/water-bundle` — edge route, 6 h `s-maxage`, KV with `:last` fallback | copy of `electricity-bundle.js` with the policy swapped |
| `api/cron/refresh-water.js` | rebuilds `water:all`, quality-gated; `vercel.json` cron `45 6 * * *` | copy |
| `data/water-snapshot.json` | break-glass fallback for the build | new; written with `--refresh-snapshot` only |
| `scripts/lib/water-data.mjs` | bundle → market records; **reuse** `latestClassRates`, `byProvider`, series trimming from `electricity-data.mjs` by exporting them from a shared `utility-data.mjs` | mostly moved, not written |
| `scripts/lib/water-page.mjs` | `/water` renderer; the ranked table, class card, "since" labels are the electricity ones with unit `m³` and different copy. **No** EV-cost-per-100 km logic. | export the table/card renderers from `ev-page.mjs`; water page ~300 lines |
| `scripts/build-water.mjs` | fetch bundle → snapshot fallback → build `/water` (+ `/water/<slug>` in Phase 4) → `assets/water-data.json` | copy of `build-ev-charging.mjs` minus the charging model |
| `scripts/water.test.mjs` | parser shape, basis arithmetic on a fixture (Malaysia blocks + IWK), quality gate, page smoke | new; added to `npm test` and `npm run build` |
| `vercel.json` | rewrites for `/water`, `/water/:slug`; cron | small |
| `partials/lt-*.html` + 12 inlined headers, `assets/icons/water.svg` | nav | small, mechanical |
| `scripts/build-market-pages.mjs` | add `/water` (and `/electricity`) to `sitemap.xml` | small |
| `llms.txt`, `methodology`, OG | describe it | small |

`npm run build` grows by one step (`build:water`); the build **must not fail** when the water
bundle is unreachable — snapshot fallback, same as electricity.

## Phases

| phase | what | done when |
|---|---|---|
| **0 — spike (½ day)** | Read SPAN, PUB and Ofwat tariff pages; compute the 15 m³ bill by hand for MY/SG/UK; confirm IBNET reachability and whether its data is exportable; fix the non-domestic levels | three `markets/*.md` files with arithmetic that two people can follow; a yes/no on IBNET |
| **1 — workbook + pipeline (2–3 days)** | Extract `shared/utility_refresh.py`; `wp-refresh.py --setup` creates the workbook; ~20 curated seeds; IBNET adapter if the spike said yes; launchd agent | `./run_sync.sh --dry-run` verifies every market; electricity dry-run diff before/after refactor is empty |
| **2 — API (½ day)** | `water-sheet.js`, `water-bundle.js`, cron, snapshot | `/api/water-bundle` serves N/N tabs on staging; cron returns `ok:true` |
| **3 — page (1–2 days)** | `/water` index, nav, methodology, sitemap/llms/OG (both utilities) | staging renders the pilot set; `sre-probe` unchanged; DESIGN.md tokens only |
| **4 — depth** | `/water/<slug>` for both utilities; history charts where a series exists (Ofwat, ERSAR, SPAN) | — |
| **5 — product** | `/api/v1/water`, MCP `get_water_prices`, dashboard app card | when the API business state says buyers ask for it |

## Guard rails (carried over, not new)

- Sheet writes are header-aware and `USER_ENTERED`; never positional, never RAW.
- A tab declares one currency; a row in another unit is suppressed, never converted.
- Zero is missing, not free — except where a tariff genuinely is zero (Ireland domestic, Delhi
  ≤ 20 m³, Hong Kong first 12 m³). Those are recorded as **`0` with a `basis` note**, and the
  page must render them as "free up to …", not as an error. This is the one place water differs
  from electricity's "0 is missing" rule; the parser needs a per-row `basis` to allow it.
- Seeds are destructive; back up the bundle before running one.
- The refresh fills blanks and reports drift; it never overwrites a recorded value.
- Cadence-aware freshness: a tariff from 2019 that the regulator has not changed is current.

## Risks and open questions

1. **IBNET may be gone or unexportable** — then breadth comes only from curation, ~20 markets at
   launch growing by hand. Acceptable: 20 cited numbers beat 150 uncited ones.
2. **Sewerage billed separately** (Malaysia's IWK, many US cities) — the 15 m³ basis includes it
   when it is a household charge; the market doc says so per market.
3. **Sub-national pricing** (US, Australia, Germany, Malaysia by state) — provider rows per
   utility, headline = the largest utility by population served, stated on the page. Same rule
   as Malaysia electricity.
4. **Refactoring `ev-refresh.py`** is the only risky step; it is guarded by the dry-run diff. If it
   proves messy, fall back to a copy and accept two files.
5. Decide **non-domestic levels** (100 / 1,000 m³ proposed) before any seed is written; changing
   them later is a re-seed of every market.
