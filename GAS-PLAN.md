# Plan — Natural gas prices

> **Status 2026-09-24:** Phases 0–2 built. `GasPrice.xyz` workbook (32 live markets: 30 Eurostat,
> USA via EIA, UK via Eurostat→Ofgem), weekly launchd `com.petrolprice.gas-sync`, `/natural-gas`
> (slug chosen over `/gas` so `/lpg` can sit beside it), `/api/gas-bundle`, `/api/cron/refresh-gas`.
> Poland, Ukraine, Albania left empty (newest Eurostat figure >3 years old). Phase 3–4 open.

## What changes (one line)
Alongside petrol, electricity and water, the site starts answering **"what a kilowatt-hour of
piped household gas costs here, all taxes in — and whether it is cheaper to heat with gas or with
electricity."** Same flow as the other three: a Google workbook → a bundle route with KV → a built
page.

## Why this one, and why now
The Products menu has advertised **Natural gas — "Piped series in the app"** since before the app
had one; the link drops you on the petrol dashboard. Same for LP Gas. Building gas closes half of
a promise the nav has been making to every visitor.

It is also the cheapest vertical we will ever ship, and that is not a guess — it is verified.
Eurostat's `nrg_pc_202` is the structural twin of `nrg_pc_204`, the dataset the electricity
pipeline already reads: same bi-annual schedule, same `geo`/`tax`/`currency`/`nrg_cons`
dimensions, same JSON-stat response shape. Everything the electricity pipeline learned the hard
way about band discipline and FX orientation transfers unchanged.

Against that, **LPG is the bigger prize and the harder build** — cooking gas is the household
energy price people actually feel across Asia, Africa and Latin America, where our petrol coverage
is strongest, but there is no single source and it needs the per-market spec reader water uses.
Gas first because it is a week; LPG second because it is a quarter.

## The number (locked unless you object)

**Headline = price per kWh for a household on Eurostat band D2 (20–199 GJ a year), all taxes and
levies included.** Local currency; `fx_rate` on Overview converts to USD for the ranked table,
exactly as electricity and water do.

- **Band D2 is the household-with-gas-heating band** and the direct analogue of electricity's DC.
  `electric/REFRESH_SOURCES.md` is emphatic that bands are not interchangeable — the retired
  `ev-expand.py` used IB where IA was meant and shifted every market one class without failing.
  D1 (<20 GJ) is a cooking-only household; D3 (≥200 GJ) is a large house or a small block. D2 is
  the one that means "a home heated by gas".
- **kWh, not GJ.** Eurostat serves `unit=KWH` directly, so nothing converts. A hand-rolled
  GJ→kWh factor would be one more place to be quietly wrong — and kWh is what lets the page do
  the thing only we can do: **put gas and electricity side by side in the same unit**.
- **All taxes in** (`I_TAX`), matching electricity and water. It is what a household pays.

### What it looks like today (fetched 2026-09-21, period 2025-S2)

30 markets, a 13× spread, and the cheap end is exactly who you would expect:

| | EUR/kWh | | EUR/kWh |
|---|---|---|---|
| Georgia | 0.0161 | Germany | 0.1223 |
| Türkiye | 0.0232 | Ireland | 0.1300 |
| Hungary | 0.0335 | France | 0.1436 |
| Serbia | 0.0492 | Italy | 0.1481 |
| Croatia | 0.0543 | Netherlands | 0.1719 |
| Slovakia | 0.0608 | Sweden | 0.2092 |

Hungary at a third of the EU norm is the same subsidy story the electricity page already tells at
band DD — consistent, not a bug. Worth a footnote on the page rather than a correction.

## The catch, stated up front

**Eurostat gas is bi-annual and lags.** The newest period available on 2026-09-21 is **2025-S2**,
dated in the workbook as 2025-07-01 — around fourteen months behind. Electricity has exactly the
same lag from the same publisher, so this is not a new compromise, but it does mean:

- Gas rows must be dated to the **period they describe** (S1 → 1 Jan, S2 → 1 Jul), never to the
  day we fetched them. Dating them to fetch time would claim an observation we do not have.
- The page has to say plainly that these are half-yearly official statistics, not pump prices.
- The freshness gate must judge gas on its own cadence. With `last_verified` now recorded
  (see `scripts/lib/market-data.mjs`), a market confirmed against Eurostat this week reads as
  checked even though the price it carries is a year old — which is the honest description.

**Coverage is Europe plus the near neighbourhood, not the world.** 30 markets, and four of
Eurostat's own geos have no D2 price: **Poland**, **UK**, **Albania**, **Ukraine**. Poland and the
UK are large gas markets and their absence will be the first thing anyone notices. Electricity
already solved this by continuing UK and Ukraine past Eurostat from national sources; gas should
do the same rather than ship with two obvious holes.

## Where it lives on the site

| Surface | What | New or existing |
|---|---|---|
| **`/gas`** | Ranked table, one row per market: price per kWh (USD, local on hover) · period · region filter. Same template and tokens as `/electricity` and `/water`. | New page, built by `scripts/build-gas.mjs`; renders through the shared `renderIndex` in `scripts/lib/ev-page.mjs` |
| **`UTILITIES.gas`** | Third entry beside `electricity` and `water` — slug, unit `kWh`, nav subtitle, footnote | Edit `scripts/lib/ev-page.mjs` |
| **Products menu** (header dropdown, burger, footer) | "Natural Gas" stops pointing at the dashboard and points at `/gas`, via `data-app-path` | Edit `partials/lt-header.html`, `lt-footer.html` **and the 14 pages that inline them** |
| **App menu** | A Gas row between Water and Intelligence, on all four app surfaces | `app.html`, `compare/index.html`, `scripts/lib/ev-page.mjs`, `scripts/lib/intelligence-page.mjs` |
| **Routing** | `/gas` 308s off the marketing hosts to the app host, like the other three | `vercel.json` |
| **`/methodology`** | A "Natural gas" section: band D2, kWh, all taxes, the Eurostat lag | Existing page, new section |
| **`llms.txt`, OG image** | `/gas` listed and described | Existing files |
| **Gas vs electricity** | The one comparison nobody else can make: same unit, same household, same page | Phase 3 — see below |
| `/api/v1`, MCP | Not in this plan. Once the data exists and has been through one refresh cycle. | — |

## Data model — the workbook

`GasPrice.xyz`, same shape as the other three so `shared/ensure_tabs.py` works unchanged:

    Overview   group | market | currency | fx_rate | live | last_verified
    <market>   date | household | business | industrial

- 196 market tabs, A–Z after `Overview`; an unpriced market is an empty tab with `live = No`.
- Values in **each market's own currency per kWh, all taxes in**. `fx_rate` is USD-per-local —
  storing it the other way round is the error that produced $13,217/kWh for Hungary on the
  electricity sheet, so the same orientation guard applies.
- `-` means *not published for this market*, never `0`.
- `household` = band D2. `business`/`industrial` come from `nrg_pc_203` bands I3 and I4 later;
  blank until then. Blank beats guessed.
- Rows append chronologically, oldest at top, one per Eurostat period.

## The pipeline — `gas/` under `~/Library/Application Support/PetrolPrice`

Mirrors `electric/`, because the source is the same publisher on the same schedule:

- `gas-refresh.py` — read Eurostat, append a row per market per new period, stamp
  `last_verified` on Overview the way `pp-refresh.py` now does.
- `README.md` — states the model, the way each pipeline folder does.
- `REFRESH_SOURCES.md` — the band table, and the per-market note for anything continued past
  Eurostat (UK, Poland, Ukraine).
- launchd job, weekly. Eurostat only moves twice a year, but a weekly check is what keeps
  `last_verified` current — and the point of that column is that a source going quiet becomes
  visible instead of looking unchanged.

## Already built

- **`scripts/lib/gas-eurostat.mjs`** — dataset/band/unit/tax constants, URL builder, JSON-stat
  reader, and `periodToDate`. It refuses a multi-period response rather than mis-keying it, maps
  Eurostat's `EL`/`UK` to `GR`/`GB`, drops aggregates, and treats a missing market as missing
  rather than zero.
- **`scripts/gas-eurostat.test.mjs`** — asserts the band, the unit, the tax, the row-major
  refusal, and the period→date rule. Verified against live Eurostat: 30 markets, 2025-S2.

## Phases

0. **Agree the number** — band D2, per kWh, all taxes. Everything downstream assumes it.
1. **Workbook + pipeline.** Create `GasPrice.xyz`, 196 tabs, seed from Eurostat's full history
   (2007 onwards — `nrg_pc_202` goes back that far, so the page has real history on day one, which
   water did not). Weekly launchd job.
2. **The page.** `UTILITIES.gas`, `scripts/build-gas.mjs`, `/gas`, routing, both menus, the
   Products links, methodology, `llms.txt`.
3. **Gas vs electricity.** The comparison that justifies the unit choice: at these two prices,
   which heats a home for less. This is the thing no other site puts on one page, and it is the
   reason to do gas before LPG.
4. **Fill the holes.** UK, Poland, Ukraine, Albania from national regulators, on the pattern
   electricity already uses for UK and Ukraine.

## Guard rails (carried over, not new)

- Band D2 everywhere; never mix bands in one column.
- `fx_rate` is USD-per-local; the orientation guard in `scripts/lib/market-data.mjs` is the
  precedent and the reason it exists.
- The workbook is the record. Seed scripts bootstrap a tab once and then live in `archive/` —
  running one against a populated tab reverts it (`add_indonesia.py` is the cautionary tale).
- Rows dated to the period, not the fetch.
- A market with no Eurostat price gets an empty tab and `live = No`. **Never a synthetic value.**
  The petrol sheet carries ~25 markets whose prices are a linear ramp with premium and diesel
  derived by fixed ×1.1 and ×0.95 ratios; whatever produced those must not be reused here.

## Risks and open questions

1. **The lag is the product's weakest claim.** Fourteen months is fine for "what does gas cost in
   Europe" and useless for "what will my bill be". The page copy has to own that rather than bury
   it. Electricity has the same lag and has not been criticised for it, which is mild evidence
   it is tolerable.
2. **Poland and the UK missing** will read as a bug to anyone who does not know Eurostat. Phase 4
   or a visible "not published" row — but not silence.
3. **Is `/gas` the right slug**, given the Products menu says "Natural Gas" and LP Gas is a
   separate future vertical? `/gas` is shorter and better for search; `/natural-gas` is
   unambiguous and leaves `/lpg` obviously parallel. **Leaning `/gas`, worth thirty seconds of
   your opinion.**
4. **Business and industrial bands** (`nrg_pc_203`) are a second table with seven bands, not
   three. Out of scope for Phase 1–3; the columns exist in the workbook so adding them later is
   not a migration.
