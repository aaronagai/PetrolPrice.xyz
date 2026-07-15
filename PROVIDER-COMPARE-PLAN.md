# Plan — "Same grade, compared across providers/regions" in the market sheet

## What changes (one line)
The detail sheet's **Overview** stops listing *all grades for one provider* and instead
lists *the selected grade across every provider/region in that market, cheapest first* —
wherever the market actually splits. National (single-price) markets keep the current
all-grades list as a fallback.

## Why
The list today answers "what grades exist here" (low-action — your car dictates the grade).
The new list answers **"who's cheapest for the grade I need"** — the actual fill-up
decision. It also unlocks a per-provider history chart (tap a provider → see *its* trend),
which no generic fuel app does.

## UX & placement

Lives in: the market **detail bottom sheet**, the "Overview" card (below the price chart,
above "Estimate my pump"). It replaces the grade-list rows; the freshness line
("Updated 6d ago · Next update …"), the chart, "Estimate my pump", and the source line all stay.

Two-level model:
- **Grade chips** (top of the section): the grades this market has — preserves the in-sheet
  grade switch the current list provided. Switching a chip keeps the sub-market, swaps the grade.
- **Peer list** (below): the selected grade across sub-markets, cheapest first, current one
  highlighted. Tapping a peer repoints the **headline + chart** to that sub-market's history
  for the grade.

Adaptive by market shape (`homeCountSubMarketsForCountry`):
- **Split market (2+ sub-markets)** → peer mode (Singapore/HK by station, Malaysia by region,
  Indonesia by city, US/AU/CA by state, …).
- **National (1 sub-market)** → current all-grades list (unchanged).

Adaptive kicker: "**{Grade} by {dimension}**" — e.g. *Regular by station*, *Diesel by region*,
*Regular by city*. Dimension noun derived from the populated sub-market field.

### Sketch — peer mode (Singapore, Regular)
```
┌──────────────────────────────────────┐
│ 🇸🇬 Singapore · SHELL · REGULAR        │  header (unchanged)
│ $2.61   ▼ 2.6%                         │
│ [        price history chart        ] │
│ 1W  1M  1Y  5Y                         │
├──────────────────────────────────────┤
│ Regular by station              🔗    │  adaptive kicker
│ [Regular] [Premium] [Diesel] …        │  grade chips (switch grade)
│                                        │
│ SPC        $2.60                       │  ← cheapest first
│ Caltex     $2.61                       │
│ Esso       $2.61                       │
│ Shell      $2.61   ●                   │  ← current, highlighted
│ Sinopec    $2.61                       │
├──────────────────────────────────────┤
│ Estimate my pump    [ Aldo card ]     │  unchanged
│ Source: data.gov.my · Full history     │
└──────────────────────────────────────┘
```

### Sketch — national fallback (unchanged)
```
│ Overview                         🔗    │
│ Regular    $0.83/L                     │
│ Premium    $0.98/L                     │
│ Diesel     $0.97/L …                   │
```

## Data — all reused, nothing new to fetch
- `_homeDataCache.list` — every (country, sub-market) row with grade columns + a comparable
  USD sort price. Already in memory.
- `homeCountSubMarketsForCountry(cid, list)` — distinct sub-markets for a country (the adaptive gate).
- `homeRowRegionTag(row)` — the sub-market tag (sgProvider / hkProvider / myRegion / idCity /
  usState / caProvince / auState / vnArea / mmRegion / laProvince / inRegion / …).
- **Peer set** = `_homeDataCache.list` filtered to the current `countryId`, read the selected
  grade's price per row, dedup by region tag, sort ascending by price.
- `homeOpenDetailSheet(item)` — reused to repoint the sheet when a peer is tapped (same path the
  dashboard rows use), so series loading / chart / URL state all come for free.

### Dimension-noun map
`sgProvider|hkProvider → "station"` · `myRegion → "region"` · `idCity → "city"` ·
`usState|caProvince|auState|mxState|nzRegion → "state"/"province"` ·
`vnArea|mmRegion|laProvince|inRegion → "area"` · default → "market".

## Implementation

**assets/app-home-core.js**
- `homeDetailPeerRows(row, priceKey)` → the sorted peer list for the current grade.
- `homeDetailSubMarketNoun(row)` → dimension label from the populated region field.
- In the paint flow (`homeDetailPaintFromSeries`, where `homeDetailRenderHiRows(hiRows)` is
  called ~line 5811): branch on sub-market count → render peer rows vs the current grade list.
- New `homeDetailRenderPeerRows(peers, activeRowKey)` (mirrors `homeDetailRenderHiRows`).
- Peer row click → `homeOpenDetailSheet(peerItem)` (repoint) instead of `selectFuelFromRow`.
- Grade chips: `homeDetailRenderGradeChips(row, activeKey)` + click → keep sub-market, swap
  priceKey, recompute peers, repaint (reuses `_homeDetailSelectedPriceKey` + repaint).
- Adaptive kicker text on `#app-home-detail-hi-*` (or a new kicker element).

**app.html** — grade-chip container + adaptive kicker in the Overview card; keep the `hi-lines`
container for the national fallback.

**assets/app.css** — `.app-home-detail-grade-chips` (horizontal, selectable pills), peer-row
price emphasis, current-highlight, optional "cheapest" affordance.

**assets/i18n/en.json** — `detail.gradeByDimension` ("{grade} by {dim}") + dimension nouns.
Other locales fall back to authored English (existing applyDom behavior).

## Phasing
1. **v1 (ship):** peer list (same grade across sub-markets, cheapest first) + adaptive national
   fallback + repoint on tap + **grade chips** (so in-sheet grade switching isn't lost). Rolls
   out to **all split markets at once** — the count function + data already generalize.
2. **v2 (later, optional):** overlay two providers on one chart (compare brands over time);
   "cheapest" badge; deep-link a peer.

## Risks / edge cases
- **Grade missing in some sub-markets** → peer list only includes sub-markets that price it (fine).
- **Repoint needs a per-sub-market series.** SG (per provider) and MY (per region) have their own
  series. Thinner splits (e.g. some ID cities) may have sparse history → the *empty-range tab
  hiding we just shipped* already degrades this gracefully (short ranges just don't show).
- **Big federal markets (US/AU/CA by state)** could have many sub-markets → a long peer list.
  Needs either a cap + "see all", or confirmation those markets aren't state-split in our data.
  **← open question below.**
- **Partial overlap** with the dashboard's grade-filtered view — accepted (in-sheet context +
  chart pairing is the value).
- **Perf** — peer enumeration is an in-memory filter over `_homeDataCache.list`; negligible.

## Decisions (locked 2026-07-15)
1. **Grade chips in v1 — yes.** In-sheet grade switching stays.
2. **Peer-list cap — yes, ~6–8 rows + a "see all N" expander.** (Still confirm which markets are
   actually sub-split in our data before rollout, to size the cap sensibly.)
3. **National fallback — keep the current "Overview" all-grades list** for single-price markets.

## Future direction — geolocation + per-station "cheapest near me"
Longer-term epic (NOT v1): use device location to show *nearby stations* and *each station's*
price — e.g. Germany, where RON95 differs at every station. It's the same "same grade, cheapest
seller first" pattern at finer granularity, so v1's peer-list + repoint UX should extend to it —
build v1 so a row reads as "a seller you could drive to."

The hard part is **data, not UX**. Station-level real-time pricing is a per-country patchwork of
official feeds: Germany's MTS-K / Tankerkönig (free, real-time, official — the ideal first pilot,
and matches the RON95-per-station example), Australia FuelCheck (NSW) / FuelWatch (WA), Spain &
Italy government APIs, France, some US (crowdsourced). Most countries have only aggregate prices.
Approach: station-level where an official/authorized feed exists; aggregate everywhere else.

New concerns vs today's model: spatial data + "within X km" queries, intraday freshness (prices
move hourly, not daily), location privacy (client-side only, never stored), a map/distance-sort
view, and a much larger pipeline than the current daily sheet → KV bundle (~196 aggregates vs
thousands of stations updating intraday). **Do a data-availability audit** (which countries have
APIs, licensing terms, update cadence) before committing scope.
