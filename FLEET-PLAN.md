# Fleet + Fuel Surcharge — Product Plan (D4 + D5)

*Draft, 2026-07-15. Decisions locked: SMB self-serve · manual fill-up log first · surcharge tool is free + public.*

---

## In plain English

**D5 — Fuel surcharge calculator.** A free page, no login, that answers one
question logistics firms ask every month: *"Diesel moved — how much do I add to
my freight invoice?"* They do this in spreadsheets today. We already have the
diesel price for 196 markets, so the calculator is a thin layer on data we own.
It's cheap to build, it ranks for "fuel surcharge calculator" searches, and every
person who uses it is a fleet lead. **Ship this first — it funds nothing directly
but feeds everything.**

**D4 — Fleet dashboard.** The paid product. A small operator (owner-operator,
courier, trades — 1 to 30 vehicles) logs each fill-up, and we turn that into
*"what fuel is costing me, per vehicle, this month, versus budget,"* with a CSV
their accountant accepts. **The key insight: our consumer garage already IS the
fleet MVP.** A fleet is a garage with more vehicles, a team, and reporting. We
don't build a new product — we grow the one we have.

**The one hard dependency: accounts (A3).** A fleet is worth paying for only when
it syncs across the owner's phone, the office laptop, and the drivers. Today
everything is device-local. So the paid tier cannot ship before A3. The free
pieces (the calculator, the fill-up log) can and should ship before it.

---

## Why we win here

- **We own the data.** A surcharge calculator or a fleet cost report is only as
  good as its diesel price. Competitors bolt price feeds on; for us it's the core.
- **196 markets = cross-border fleets.** A haulier running PL→DE, or a courier
  across SG→MY, gets one dashboard in one currency. GasBuddy is one country.
- **The funnel is self-contained.** The free tool (D5) and the free habit (fill-up
  log) both live inside the product and both point at the paid fleet tier. No paid
  acquisition needed to start.

---

## D5 — Fuel surcharge calculator  *(free, public — build first)*

### The job

Freight contracts peg a fuel surcharge to diesel: above a baseline price, the
carrier adds a surcharge to the invoice. Two common models:

1. **Peg table** — "for every $0.06/gal (or €0.05/L) diesel rises above the
   baseline, add 0.5% to the linehaul." The classic US DOE-indexed model.
2. **Straight pass-through** — "surcharge = (current − baseline) × litres used ×
   share." Simpler, common in Europe/Asia.

Everyone recomputes this monthly by hand. We auto-fill "current" from our feed.

### Where it lives

**New public page, no login: `/tools/fuel-surcharge`** (a real page, not a card
in the app). Linked from the market pages ("Track this diesel move across your
fleet →") and the footer. It is an SEO surface, so it must be a static/SSR page
that renders the number in HTML — same treatment as the market pages.

```
 /tools/fuel-surcharge                                    petrolprice.xyz
 ─────────────────────────────────────────────────────────────────────────
  Fuel surcharge calculator                       [ Country ▾  Germany ]

  Baseline diesel        Current diesel (live)      Basis
  [ €1.60 /L        ]    €2.06 /L  · as of 6 Jul    ( ) % of linehaul
                        ▲ up €0.46 from baseline    (•) per-litre pass-through

  Model  (•) Peg table   ( ) Straight pass-through
         every €0.05 over baseline  →  + 0.5 %

  ┌──────────────────────────────────────────────────────────────────┐
  │   Surcharge this period                                           │
  │                                                                   │
  │        + 4.5 %          on linehaul                               │
  │        (€0.46 over baseline ÷ €0.05 × 0.5%)                        │
  │                                                                   │
  │   Baseline set 1 Jan · recalculated from live diesel · share link │
  └──────────────────────────────────────────────────────────────────┘

  Running this across a fleet?  → Track it automatically  [ Open Fleet → ]
 ─────────────────────────────────────────────────────────────────────────
```

### How it's built

- A form + our diesel feed (`/api/v1/prices`, per country) + the two formulas.
- State in the URL (baseline, model, country) so a computed surcharge is
  shareable and bookmarkable — reuses the A1 URL-state pattern.
- Its own OG card ("Germany diesel surcharge: +4.5%") — reuses the B9 renderer.
- **Effort: S–M.** No auth, no new data, no backend beyond the existing price API.

### The funnel

Free number → *"Recompute this every month for every vehicle automatically"* →
Fleet signup. The **saved** baseline, **auto**-recalculation, contract export and
threshold alerts are the paid upgrade — they live in Fleet, not here.

---

## D4 — Fleet dashboard  *(paid — the real money)*

### The job-to-be-done

> "What is fuel costing me — per vehicle, this month, against what I budgeted —
> and give me a clean export for the accountant."

Target: 1–30 vehicles. Owner-operators, small couriers, trades, driving schools.
Self-serve signup, card on file, no sales call.

### Where it lives

**New top-level surface: `/fleet`** (or `fleet.petrolprice.xyz`). It is *not* a
card inside the consumer dashboard — it's a separate authenticated app that reads
the same garage + fill-up data. Four screens:

**1. Fleet overview** — the landing screen after login.

```
 Fleet · Acme Couriers                          [ This month ▾ ]   [ + Log fill ]
 ────────────────────────────────────────────────────────────────────────────
  Spend this month        Budget            vs budget         Fills logged
  €3,240                  €3,000            ▲ €240 (8%)  red    58

  ┌─ per vehicle ────────────────────────────────────────────────────────────┐
  │  Vehicle          Fills   Litres   Spend    €/100km   vs last mo          │
  │  Van 1  (WXY123)    14      620    €1,180     8.1      ▲ 6%    red         │
  │  Van 2  (ABC456)    12      540    €1,020     7.4      ▼ 3%    green       │
  │  Bike 3 (MNO789)    32      210    €  410     3.9      —                   │
  │  …                                                                        │
  └───────────────────────────────────────────────────────────────────────────┘

  [ Export CSV ]   [ Export for accountant (PDF) ]      Add vehicle · Invite driver
 ────────────────────────────────────────────────────────────────────────────
```

**2. Vehicle detail** — one vehicle's fill history, consumption trend, cost
trend. This is the existing detail-sheet chart, repointed at *the vehicle's* data
instead of a market's.

**3. Log a fill-up** — the entry form (litres · price · odometer · station).
Manual first. The odometer gives us real consumption. This is **feature B4**, and
it ships in the *consumer* app first (localStorage, no account) to validate the
habit before Fleet exists.

```
  Log a fill-up                         Van 1 · WXY 123
  ─────────────────────────────────────────────────────
   Date        [ 15 Jul 2026 ]
   Odometer    [ 84,210 km ]      (+312 since last fill)
   Litres      [ 46.2 L ]
   Price       [ €2.06 /L ]  →  total €95.17   (auto)
   Station     [ Shell A5 ]  (optional)
   ─────────────────────────────────────────────────────
   Consumption this tank: 7.4 L/100km   ▼ better than avg
   [ Save fill ]
```

**4. Reports / export** — month picker → CSV (per-fill rows) and a tidy PDF
summary. Accounting export is the feature small operators actually pay for.

### Data model

```
  Account (billing)
   └─ Fleet
       ├─ Members        owner | manager | driver          (roles)
       ├─ Vehicles       name, plate, type, tank, baseline consumption
       │    └─ Fill-ups  date, odometer, litres, unit price, station
       └─ Budgets        monthly target (fleet + per-vehicle)

  Derived (not stored): spend, €/100km, vs-budget, vs-last-month.
```

Vehicles and fill-ups are the *same shapes the consumer garage already uses* —
Fleet adds Account, Members, Budgets around them.

### Build phases

| Phase | What | Ships where | Needs |
|-------|------|-------------|-------|
| **0** | Fill-up log (B4) — manual entry, per-vehicle consumption & spend | **Consumer app**, no account (localStorage) | nothing |
| **1** | Accounts + sync (**A3**) — garage/log/prefs survive devices & team | Consumer + Fleet | **A3** (large) |
| **2** | Fleet overview: per-vehicle spend, budget vs actual, CSV export | `/fleet` | Phase 1 |
| **3** | Team seats + roles, PDF accountant export, per-vehicle budgets | `/fleet` | Phase 2 |
| **4** | Fuel-card CSV import (upsell from manual) | `/fleet` | Phase 2 |

Phase 0 is pure consumer value and starts building the fill-up habit **now**,
with zero backend. Everything from Phase 1 on is gated by accounts.

### Pricing (starting point, to test)

- **Free** — up to 2 vehicles, manual log, no team, no export. (This is basically
  today's garage; it becomes the free tier.)
- **Fleet** — ~€12–19/mo for up to 10 vehicles, then per-vehicle above. Team
  seats, budgets, CSV + PDF export, saved surcharge indexes (the D5 upgrade).
- Anchor the price against the spreadsheet-hours it replaces, not against a
  consumer app.

---

## Sequencing — what to build, in order

1. **D5 public surcharge calculator.** Standalone, no dependencies, SEO + funnel
   from day one. *Weeks.*
2. **B4 fill-up log** in the consumer app (no account). Validates the core habit
   and gives Fleet its data model for free. *Weeks.*
3. **A3 accounts + sync.** The gate. Nothing paid ships without it. *The big one.*
4. **D4 Fleet overview + budget + export.** The paid product, on top of A3. *Weeks
   once A3 lands.*
5. **Team seats, roles, PDF, card import.** Expansion.

The point: **two of the first two steps are free and shippable immediately**, they
both feed the paid product, and they de-risk it (we learn whether people log fills
*before* we build accounts and billing).

---

## Risks & open decisions

- **A3 is the critical path to revenue.** Worth scoping it as its own project
  next; the fleet timeline is really the A3 timeline plus a few weeks.
- **Manual-entry accuracy.** Mitigate with fill reminders (tie to B1/B2 alerts),
  odometer sanity checks (flag impossible jumps), and "you last logged 6 days ago"
  nudges. Fuel-card import (Phase 4) is the accuracy escape hatch.
- **Surcharge formula sprawl.** Contracts vary by country and carrier. Ship the
  two most common models (peg table, straight pass-through); add others on
  request. Don't try to cover every contract on v1.
- **Billing.** New surface (Stripe or similar). Prohibited for me to wire payment
  credentials — this is a you-decision on provider and a normal integration.
- **Is Fleet a separate app or a mode of the existing one?** Recommend a separate
  authenticated surface (`/fleet`) sharing the data layer, so the consumer app
  stays fast and unauthenticated and the two don't entangle.
