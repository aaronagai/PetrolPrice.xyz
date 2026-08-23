# What we're selling

Every number here is measured from the live bundle and verified on `/api` and
`api/_lib/api-auth.js` (2026-07-28). **Never round up, never embellish, never invent a
customer.** If you want to cite a figure that isn't here, verify it first.

## Coverage

- **196 markets** — the count buyers care about; the incumbent's own pitch says ~150.
- **145 currencies**, prices **per litre in local currency** (yes, even the US — the sheet
  stores US gallons, the API normalises).
- **48,410 retail price records.** ⚠️ **Do NOT pitch "history back to 1994."** Measured
  2026-07-28: only **36 rows in the entire dataset predate 2016**, across just 4 markets
  (Macau 1994, Greece 2005, Iran and Yemen 2010). 191 of 195 markets start in 2016 or later.
  The honest line is **"2016 to present, daily, across 198 markets."**
- **9 grades**: `RON95`, `RON97`, `diesel`, `diesel_plus`, `diesel_budi`, plus market-specific
  entry/E85 grades.
- Brent crude, FX-relevant country metadata, IP geolocation.

## Tiers (live, self-serve, Stripe)

| Tier | Price | Requests/mo | History | Notes |
|------|-------|-------------|---------|-------|
| Free | $0 | 1,000 | none | attribution required |
| **Pro** | **$99/mo** ($950/yr, −20%) | 200,000 | 3 years | the default developer answer |
| **Max** | **$299/mo** ($2,870/yr) | 500,000 | 5 years | products with real traffic |
| Enterprise | "let's talk" | unlimited | full | redistribution rights |
| **Reserve** | **$2,500 one-time** / $6,000 yr | — | full archive as files | research & policy buyers |

Do **not** quote an Enterprise floor. The public page says "let's talk" deliberately — naming
a number anchors the negotiation low before it starts.

## Why someone switches — the honest wedge

Lead with whichever single one of these actually bites for *that* lead. Never list all five.

1. **Flat, self-serve pricing.** Card → key in about a minute, no quote call, no sales cycle.
2. **Commercial rights are included.** The incumbent's freely-available data is
   non-commercial-licensed, which quietly makes it unusable inside a product. This is the
   sharpest wedge for anyone shipping something.
3. **An actual API contract.** `/openapi.json`, stable grade codes, versioned `/api/v1`. A
   scraper breaks when someone changes a `<div>`; this doesn't.
4. **Agent-ready.** A live MCP server at `POST https://mcp.petrolprice.xyz` — `get_fuel_prices`,
   `list_fuel_markets`, `compare_fuel_prices`, `get_brent_crude`. Nobody else in this category
   has one. For anyone building an AI product, this is the whole pitch on its own.
5. **196 markets** with per-market publication cadence tracked, so staleness is explicit
   rather than silently wrong.

## The incumbent — verified 2026-07-28

Confirmed by reading their own pages. **Re-verify before quoting any of it in an email** —
terms change, and a wrong claim about a competitor in writing is both embarrassing and legally
careless.

From `globalpetrolprices.com/data_access.php`:

- **135 countries** for gasoline and diesel retail prices. We have **196**. Their marketing
  elsewhere says "over 150" and one page says 175 — cite the 135 from their own API page, and
  say "their API page lists 135" rather than asserting it as their total.
- **Licence: CC BY-NC-ND 3.0** — Attribution, **NonCommercial**, **NoDerivatives**. NoDerivs is
  the sharper half and the one people miss: you may not transform the data. Charting it,
  converting units, or computing an average is arguably a derivative. Anyone building a product
  on their free data has a licensing problem, whether or not they know it.
- **Pricing is quote-only** — "contact us for details and a quote," priced by fuel type, country
  count, and whether you need updates or history. Two-week free trial. Our flat published $99
  is the contrast.
- **Delivery is XML feed or Excel files** — not a modern JSON API, no OpenAPI, no MCP.
- **Their downloadable price series starts in 2014 — earlier than ours in practice.** Ours is
  effectively 2016+. **We do not have a depth advantage. Never claim one.**

From their About page, **their own description of who buys this** — the best segment map
available:

- multinationals tracking and forecasting internal energy costs
- investment and consulting firms in energy, transport and logistics
- government agencies making price regulation decisions
- individual analysts and academics

They also name institutional users: **IMF** (fossil fuel subsidy estimates), **IEA** (Oil Market
Report demand), **World Economic Forum** (Travel & Tourism Development Index data partner),
**International Road Union**. Treat those as proof the category has budget — not as targets. We
have no SLA and cannot serve an institution at that level today.

### The competitor nobody mentions

**The World Bank publishes a free Global Fuel Prices Database** (monthly retail prices,
Dec 2015–Apr 2025, ODbL, dataset 0066829) — and **it is where roughly 87% of our own historical
rows came from**, via `fetch_history_worldbank.py` in the refresh pipeline.

**Do not pitch the Reserve archive to researchers as unique data.** For the 166 markets without
a dedicated national source, the archive is largely a re-packaging of a free dataset the buyer
can download themselves, and ODbL carries share-alike obligations on derived databases. Selling
it as proprietary would not survive one informed question.

What is genuinely ours: the **32 primary-sourced markets**, the **per-provider granularity**
(Singapore via Motorist.sg — the incumbent publishes one national average), and the **daily
original series being accumulated from 2026 onward**. That last one becomes a real archive in a
few years. It is not one today.

Never disparage the incumbent. State verified factual differences only, phrased neutrally. The
buyer often likes them, and may know them personally.

## Known gaps — do not oversell

Say these plainly if asked. Getting caught overselling costs more than the deal.

- **No SLA.** Runs on Vercel Hobby. Do not promise uptime to anyone.
- **No webhooks.** The largest unbuilt item. If a lead needs push, that's a real gap — log it.
- **No USD-normalised cross-market ranking.** Prices are in local currency and there's no FX
  layer, so "cheapest country worldwide" isn't answerable yet. Log demand for it.
- **Sub-national coverage is thin** — country-level retail prices, not per-station.
- **Cadence varies by market.** Some Gulf markets publish rarely. Freshness is tracked per
  market against its own rhythm, not a flat day count.

## Fulfilment reality

- **Pro / Max** — fully automatic. Stripe checkout → webhook → key minted.
  ⚠️ The webhook→mint chain has **never run on a real payment.** Watch Stripe → Webhooks on the
  first sale, and tell the user the moment one lands.
- **Reserve archive** — manual. Export from existing files and email it. Fulfillable same day.
- **Enterprise** — a conversation, not a checkout.
