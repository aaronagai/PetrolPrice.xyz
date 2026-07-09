# SEO plan — petrolprice.xyz

**Status:** Phase 0 shipped 2026-07-09 (`0470e81`). Phase 1 not started.
**Written:** 2026-07-09 · **Revised:** 2026-07-09 (scope widened to all markets; counts re-verified against the live bundle; global-reach strategy added)
**Decisions locked:** URL shape `/fuel-prices/{market}` · scope = **every market we hold data for (196)** · `/` is now the real homepage · **English-only pages to start** (no localisation until the template proves it ranks)

---

## The one-sentence version

The site holds live and historical fuel prices for 196 markets, and not a single one of
them has a page Google can index — fixing that is the whole opportunity.

---

## Where we actually stand

Everything below was verified against the live site and the live `/api/home-bundle` on
2026-07-09, not assumed.

| Finding | Evidence | Severity |
|---|---|---|
| No page exists for any market | `/fuel-prices/*` doesn't exist; no client routing in `home.html` | **Critical** |
| `/home` raw HTML contains zero market names and zero prices | `curl` returns 67KB of chrome; all data injected by JS from `/api/home-bundle` | **Critical** |
| Homepage has no `<h1>` | Confirmed: 0 `<h1>`, first heading is `<h2>Highlights</h2>`. **Won't fix on home** — see Phase 0 item 4 | Low |
| Canonical tags point at a URL that redirects | `home.html:48` → `www.petrolprice.xyz/home`; `index.html:8` → `www.petrolprice.xyz/`; `www` 301s to apex | High |
| `sitemap.xml` lists a redirecting URL as its top entry | `https://www.petrolprice.xyz/home`, priority 1.0 → 301 | High |
| `/` is an empty meta-refresh shim returning 200 | `index.html` = `<meta http-equiv="refresh">` + `location.replace('/home')` | High |
| No structured data anywhere | Zero `application/ld+json` in the repo | High |
| Not verified in Search Console or Bing | No verification meta tag or DNS record found | High |
| `og-image.png` is 1.0 MB | 1,022,639 bytes | Medium |
| No `hreflang`, despite a global audience | No `hreflang` in any HTML | Medium |
| Rest of the site canonicals correctly to apex | `/about`, `/faq`, `/api`, `/compare` | ✅ fine |
| CDN caching works | `x-vercel-cache: HIT`, `age: 924` on `/api/home-bundle` | ✅ fine |

**Not a bug (checked):** `Cache-Control` on API responses shows as bare `public` to the client,
but Vercel honours the `s-maxage=10800` internally — the edge cache is hitting. Leave it alone.

---

## The data we're sitting on

The live bundle has **198 keys under `bundle.sheets`**. Three of them — `overview`, `Overviews`,
`Currency` — are **not markets**; they're worksheet tabs. That leaves **195 market sheets**.
**Malaysia is not among them** — it lives in a separate `bundle.my` payload.

> **195 sheet markets + Malaysia = 196 pages.**

*(The previous draft said "192 countries / 175 pages". Both numbers were wrong. Corrected above.)*

### Freshness — measured, not assumed

| Band | Count | Meaning |
|---|---|---|
| **Fresh** (≤7 days) | 129 | Good |
| **Warn** (8–14 days) | 27 | Acceptable |
| **Stale** (15–90 days) | 38 | Misleading if published as-is |
| **Dead** (>90 days) | 1 | Timor-Leste, 130 days |

### History depth

| Depth | Count |
|---|---|
| 24+ unique dates | 128 |
| 12–23 dates | 57 |
| 2–11 dates | 10 (Maldives 9, Afghanistan 10, Uzbekistan 10, Kyrgyzstan 11, Tajikistan 5, Turkmenistan 9, Saudi Arabia 10, Timor-Leste 8, Iran 11, Yemen 8) |

**Depth is not the problem.** 185 of 195 markets have 12+ history points. Only staleness is.

### Genuinely unique content

Singapore has **per-provider prices** (SPC, Shell, Esso). Malaysia has subsidised grades
(`diesel_budi`, `ron95_skps`, `ron95_budi95`) and **937 rows back to 2017**. Thailand carries
`e20`/`e85`. Vietnam has `kerosene`. USA/Canada/Mexico/Brazil/Australia/India/Russia are broken
out by state, province, or city. `assets/fuel-subsidies.json` already exists.

---

## Covering all markets — how to do it without wrecking the site

You asked for all markets. That's the right call, and the data supports it. But "a page for
every market" and "an *indexed* page for every market" are two different commitments, and
conflating them is how sites get penalised.

**The policy:**

> **Build a page for all 196 markets. Let Google index the ones that pass a quality gate.
> Everything else ships with `<meta name="robots" content="noindex,follow">` until it passes.**

The page still exists, still serves users, still gets linked from its region hub, and still
passes link equity onward (`follow`). It just doesn't enter the index carrying data that is
four months old.

**The gate:** latest price ≤14 days old · ≥1 fuel grade · ≥8 history points.

Run against today's bundle:

| | Count |
|---|---|
| Pages built | **196** |
| **Indexed at launch** | **157** |
| `noindex` until fresh | **39** |

Every one of the 39 is blocked on **staleness alone** (Tajikistan is also thin). Not one is
blocked for being a small or boring country. Vatican, Tuvalu and Nauru are all fine content —
they're just 38–45 days old.

### The thing worth noticing

Of the 39 blocked markets, **26 are a single batch** — all sharing one 23-date grid, all exactly
38 days stale, all 3 grades:

> Samoa, Tonga, Antigua and Barbuda, Chad, Comoros, DR Congo, Djibouti, Equatorial Guinea,
> Eritrea, Eswatini, Gambia, Guinea-Bissau, Kiribati, Marshall Islands, Mauritania, Micronesia,
> Nauru, Palau, Papua New Guinea, Republic of the Congo, Sao Tome and Principe, Solomon Islands,
> Somalia, South Sudan, Tuvalu, Vanuatu

They didn't each go stale. **One upstream job stopped running 38 days ago.** Fix that one job
and 26 markets unindex-block themselves in a single pass, taking us from 157 to 183 indexed.

**So the highest-leverage SEO task in this document is not an SEO task.** It's repairing one
refresh job in `pp-refresh.py`. Do that before Phase 1 ships and "all markets" mostly solves
itself.

---

## Data bugs found while checking this — fix before publishing

These are small, but each one becomes a public, indexed, citable page. Fix first.

1. **Samoa and Antigua and Barbuda have byte-identical price rows** across all 23 dates
   (`1.60 / 1.76 / 1.52`, …). They use *different currencies* (WST vs XCD). This is a seeding
   copy bug, not a coincidence.
2. **Equatorial Guinea and Republic of the Congo are likewise identical.** Both genuinely use
   XAF, so identical prices are *possible* — but identical to the cent across 23 dates is not.
   Verify against source.
3. **Somalia has an anomalous row** — one step in its `regular` series moves by a factor of
   ~450, which is a bad decimal, not a price move.
4. **Israel has only one grade** (`regular`). Confirm that's real and not a parse drop.

Publishing 1 and 2 means two pairs of pages that are provably copies of each other. That is the
single clearest "scaled content" signal we could hand Google, and it's four markets.

### What I checked and cleared

I suspected the shared date grids meant the history was synthesised — one curve, ratio-scaled
per market (the pp-refresh notes mention "ratio-scaled blocks"). **It isn't.** I compared
relative-change vectors pairwise inside each block:

| Block | Markets | Pairs moving in lockstep |
|---|---|---|
| 28-date grid (Africa/Caribbean) | 40 | 0.4% |
| 23-date grid (islands/Africa) | 26 | 1.5% (the two duplicate pairs above) |
| 67-date grid (EU core) | 12 | 0.0% |
| 70-date grid (EU east) | 8 | 0.0% |

Shared date grids are shared **publication calendars** — the EU Oil Bulletin publishes all
member states weekly on the same day, and the African/Caribbean sets come from one scrape run.
The prices themselves are independent. **The data is real.** That's what makes all-markets
coverage defensible.

---

## Why this is the plan

Search demand for "petrol price malaysia", "diesel price singapore today", "fuel price india"
is large and — crucially — **repeating**. People check fuel prices weekly. That's the rare kind
of query where a site that is genuinely fresh every day beats older, bigger competitors.

We currently rank for none of it, because we have no page about any market. Every other fix
in this document is small compared to that one.

**Evidence, 2026-07-09.** On Google, `petrol prices xyz` (plural) returns us at #1 — a pure
brand query we'd win with a blank page. `petrol price xyz` (singular) does *not* return us at
all: Google reads it as "what is the petrol price", and serves an AI Overview quoting
`RM3.37 / RM4.00 / RM1.99` from otofacts, The Edge and Shell. Those are Malaysia's RON95, RON97
and subsidised RON95 — **numbers we hold, fresher, with 469 dates of history**. otofacts's page
carries them as visible text (`RON95` appears 29×). Ours carries `RON95` **zero** times and
`Malaysia` **zero** times; its only decimals are CSS opacity values. The AI Overview even
describes petrolprice.xyz while citing **Reddit**, because there is nothing on our own site to
cite. That is the whole problem in one screenshot.

---

## Making it global — three separate jobs

"Be visible worldwide" is not one job. It is three, and only the first is the country pages.

### 1. Per-market pages (196) — national search demand

Each market is its own contest. This is Phase 1.

### 2. Global-query pages (~5) — worldwide English demand, and the link engine

Queries searched in English from everywhere, with one page each:

- `/fuel-prices-by-country` — the global ranking table
- `/cheapest-petrol-in-the-world` and `/most-expensive-petrol-in-the-world`
- `/fuel-subsidies-by-country` — **we have subsidy rules for 29 markets in
  `assets/fuel-subsidies.json`, keyed by ISO numeric code.** Nobody publishes this as a
  structured, current page. It is the most linkable asset we own.
- `/api` as a free, no-auth, 196-market API (see Phase 2)

These are worth more than their traffic: they attract the **links** that lift every country
page beneath them. Five pages, not 196. Incumbent is GlobalPetrolPrices.com, beatable on
freshness and on the fact that they charge for what we give away.

### 3. Being the source AI assistants quote

Server-rendered HTML + `Dataset` markup. Language-agnostic, works in every market at once, and
comes free with Phase 1. Today assistants describe us by citing Reddit.

---

## What we actually have that competitors don't

Measured across all 196 markets, not assumed:

| Asset | Markets | Examples |
|---|---|---|
| **Sub-national breakdown** | 13 | USA by state (1,530 rows), Mexico by state (832), Indonesia by city (336), Australia, Canada, India by city, Brazil, Russia, Vietnam, New Zealand, South Africa, Laos, Myanmar |
| **Per-provider pricing** | 2 | Singapore (640 rows: SPC/Shell/Esso), Hong Kong (460 rows) |
| **Non-standard grades** | 43 | Thailand `e20`/`e85`, Vietnam `kerosene`, Brunei `premium_2`, Malaysia's 7 subsidised grades |
| **Deep history** | — | Malaysia 469 dates, UK 445, Singapore 157, Hong Kong 92 |
| **Subsidy rules** | 29 | `assets/fuel-subsidies.json` |

**But 147 of 196 markets are commodity data** — three grades, no regional breakdown, nothing
distinctive. The UK is one of them. For those, our only differentiators are freshness, history
depth, local currency, and an honestly cited source. That is enough to be *useful*, and it is
precisely why the freshness gate matters: 147 near-identical pages carrying stale numbers is the
scaled-content pattern that gets a whole domain demoted — which would cost us the markets where
we are genuinely strong.

## Rollout order for the country pages

**Not** alphabetical, and **not** biggest-country-first. Sequence by *English-searching ×
high-volume × weak-incumbent*:

1. **India** — city-level data, English is a search language, enormous volume
2. Philippines, Nigeria, Pakistan, Malaysia, Singapore, South Africa, Kenya, Ghana
3. UK, Australia, Ireland, New Zealand, Canada
4. **USA last of the majors** — AAA and GasBuddy own it, and our USA data is commodity-schema
   apart from the state split
5. Everything else

**Language:** English-only for now *(decided 2026-07-09)*. This wins in the ~40–50 markets
above and is invisible in Germany (`Benzinpreis`), Brazil (`preço da gasolina`), Indonesia
(`harga BBM`), Russia and Spanish-speaking Latin America — which is accepted, deliberately,
until the English template is proven to rank. Revisit with `hreflang` afterwards; done wrong it
makes language versions cannibalise each other.

---

## Phase 0 — Foundation (do first, ~half a day)

Cheap, unblocks everything, and some of it is actively costing us today.

1. **Verify in Google Search Console and Bing Webmaster Tools.**
   Nothing else here is measurable until this exists. DNS TXT record is cleanest.

2. **Fix the canonical host split.**
   `index.html:8` and `home.html:48` canonical to `www.petrolprice.xyz`, which 301s to the apex.
   We are telling Google "the real version of this page is over there" and "over there" is a
   redirect. Point both at `https://petrolprice.xyz`.

3. **Make `/` the real homepage.**
   Serve the live app at `/` · `301 /home → /` in `vercel.json` · canonical on `/` points to
   itself · delete the meta-refresh shim.

4. ~~**Give the homepage an `<h1>`.**~~ **Dropped, deliberately (2026-07-09).**
   Tried and reverted in `9187dbd`. The rule that hid it lived in the async-loaded `app.min.css`,
   so the heading painted as visible text until the stylesheet landed — a real flash on every
   cold load. It *could* be fixed by moving the rule into the critical inline CSS, but we chose
   not to: the homepage will never rank for `petrol price {market}` anyway, so a hidden heading
   buys almost no search value, and DESIGN.md calls for no visible page title on home.
   **The `<h1>`s that matter are on the market pages, where they are visible and natural.**
   *Accepted cost:* the home document outline starts at `<h2>Highlights`, so screen readers get
   no top-level page title. Revisit only as an accessibility fix, not as an SEO one.

   The title and meta description still carry the real correction: **markets**, not *countries*
   (Hong Kong, Macau and Taiwan are in the list), and **196**, not the old "192 countries".

5. **Rewrite `sitemap.xml`.**
   Drop the `www` entry. Drop `priority` and `changefreq` (Google ignores both). Add real
   `lastmod`. From Phase 1 this file is generated, not hand-maintained — and it must contain
   **only the 157 indexable pages**, never the `noindex` ones.

6. **Add site-wide structured data.** `Organization` + `WebSite` on `/`, `FAQPage` on `/faq`,
   `BreadcrumbList` where there's a hierarchy.

7. **Compress `og-image.png`** from 1.0 MB to under 150 KB. Ship as JPEG.

**Done when:** GSC verified, one canonical host everywhere, `/` serves the app,
sitemap has no redirecting URLs.

---

## Phase 0.5 — Unstick the stale batch (do before Phase 1 ships)

Repair the upstream job behind the 26-market batch. Then re-run the gate. Expected: 157 → 183
indexable. Also chase Indonesia (29d), Canada (19d), Brunei (40d), Macau (51d), Myanmar (69d),
Yemen (84d), Timor-Leste (130d) individually — these are separate failures, not one batch.

This is a data task. It is on the SEO critical path anyway.

---

## Phase 1 — Market pages (the actual work, ~1 week)

196 pages at `/fuel-prices/{slug}`.

### What goes on each page

Real HTML, present before any JavaScript runs:

- `<h1>` — "Petrol and diesel prices in Malaysia"
- Current price for every grade, in **local currency and USD**, **per litre and per gallon**
- An honest, prominent **"Last updated: 9 July 2026"** with the named source and a link to it
- Change over 30 days / 90 days / 1 year
- **A real HTML table** of recent price history (~24 rows) — crawlable, not canvas-only
- Chart rendered client-side *on top of* that table (progressive enhancement, not a replacement)
- Per-provider breakdown where we have it (Singapore, Hong Kong)
- Sub-national breakdown where we have it (USA, Canada, Mexico, Brazil, Australia, India,
  Russia, Indonesia, Laos, Myanmar, Vietnam, New Zealand)
- Subsidy context where it applies — from `assets/fuel-subsidies.json`
- A short FAQ answering what people actually search: *is diesel cheaper than petrol in X?*,
  *why did prices go up?*
- Internal links to neighbours, the region hub, and `/compare`
- Cited sources — this is what makes the page trustworthy to both Google and a human

On a `noindex` page, additionally: a plain, visible note saying the data is **N days old** and
why. Do not hide it. Do not paper over it with a chart.

### JSON-LD per page

`Dataset` (this also puts us in **Google Dataset Search**, which almost nobody competes in),
plus `FAQPage` and `BreadcrumbList`.

### How it's built — static generation at build time

New `scripts/build-market-pages.mjs`, wired into the existing `npm run build`.

Pull data through `api/_lib/bundle-fetch.js` — the same path the cron uses — rather than
fetching the live site, so a build never depends on the site already being up.

To keep pages fresh without a server: the existing 06:00 UTC cron
(`api/cron/refresh-prices.js`) fires a **Vercel Deploy Hook** after it writes KV. One rebuild
per day, 196 fresh static pages, zero serverless cost, best possible load speed.

### Build-script hazards — every one of these will bite

- **Skip the three non-market keys.** `overview`, `Overviews`, `Currency` are worksheet tabs.
  Iterate `bundle.sheets` naively and we ship `/fuel-prices/currency`.
- **Malaysia is not in `bundle.sheets`.** It's `bundle.my`, and it is ordered **newest-first**
  (`my[0]` = today, `my[936]` = 2017-03-30). Sort explicitly; don't assume.
- **The sheet tabs are the opposite order** — oldest row at top (per `CLAUDE.md`). Two payloads,
  two orderings. Sort by date, never trust position.
- **Slugs need an explicit map.** The keys are `UK`, `USA`, `UAE` — not `United Kingdom`,
  `United States`, `United Arab Emirates`. Also `Côte d'Ivoire` (diacritic + apostrophe),
  `Timor-Leste`, `Sao Tome and Principe`, and both Congos. Hand-write this map; don't
  slugify blindly. *(Open question: `cote-divoire` or `ivory-coast`? The latter probably has
  more search volume. Pick one, 301 the other.)*
- **Grade columns vary by market.** 144 markets are `date,regular,premium,diesel`, but there are
  **25 distinct header schemas**. Israel is `date,regular` alone. Read the header; never index
  columns positionally. (This is the same lesson as the sheet-write bug in `pp-refresh`.)
- **USA is in gallons**, everything else in litres. Convert, and label.

### Guard rails

- Commit a `data/prices-snapshot.json` that the cron keeps current, so the build always has a
  fallback source
- **Fail the build if fewer than 190 of 196 markets resolve** — never ship empty price pages
- **Never fail the build for a stale market.** Build it, `noindex` it, keep it out of the
  sitemap. Staleness is a publishing decision, not a build error.

### Region hubs

7 pages — `/fuel-prices/southeast-asia`, `/asia`, `/europe`, `/middle-east`, `/africa`,
`/americas`, `/oceania`. Now that every market has its own page, hubs are **navigation**, not a
dumping ground: each links to every market in its region, indexed or not, with the freshness
date shown next to each.

### Rollout order (not a scope cut)

**Do not publish 196 pages on day one** — but the destination is still all 196.

Ship the top ~20 by search demand. Wait two weeks. Read Search Console. If the template is thin,
196 thin pages becomes a *site-wide* quality signal that is genuinely painful to undo. If the
pilot indexes and ranks, roll out the remaining 176 in one go.

**Done when:** 20 pages live and indexed, each loading with prices in the raw HTML.

---

## Phase 2 — Freshness and authority (ongoing)

Freshness is the moat. Nobody outranks a page that is correct today.

- Per-market `lastmod` in the sitemap, from each market's real `updated_at`
- **Alert when any market crosses 14 days.** Once pages are live, staleness silently drops a
  market out of the index. `scripts/sre-probe.mjs` already checks feed freshness — extend it to
  fail on any market that would flip to `noindex`, and report the count in the daily probe.
- **Turn `/api` into a link magnet.** A free, no-auth, 196-market fuel price API is a genuinely
  linkable asset — that's rare. Submit to the `public-apis` GitHub repo, APIs.guru, ProductHunt,
  Show HN. Add `Dataset` schema to `/api` too.
- A monthly "global fuel price report" with one good chart is the kind of thing data journalists
  cite. Auto-generate the numbers, write the words by hand.

## Phase 3 — Show up in AI answers (cheap, do alongside)

Assistants cite sources they can parse. Clean server-rendered HTML and `Dataset` markup do most
of the work — both come free with Phase 1. Add an `llms.txt` describing the API and the data
licence. Low cost, plausible upside, no downside.

## Phase 4 — Expand, only after Phase 1 proves out

Held back deliberately:

- Per-fuel pages (`/fuel-prices/malaysia/diesel`) — **only** where that grade has its own
  distinct price history. Otherwise it's the same page twice.
- Cross-border comparison pages (`/compare/malaysia-vs-singapore`) — real search demand from
  people who drive across borders to fill up. Hand-pick ~150 genuine land-border and
  high-traffic pairs. There are 19,110 possible pairs from 196 markets; generating them all is
  how sites get manually penalised.

---

## Risks worth taking seriously

**Scaled content abuse.** Google's policy explicitly targets mass-produced pages with no
individual value. 196 pages that differ only by a name and one number is exactly the pattern.
Our defence is real and I verified it: each page carries its own independent price history, its
own currency, its own fuel grades, its own subsidy rules, its own cited source. The two
duplicate pairs are the exception, and they get fixed before launch, not after.

**Stale data outranks nothing.** 39 markets are over 14 days old, one is 130 days. Publishing
those as indexable pages means ranking a page that lies. The `noindex` gate is the whole answer
— and Phase 0.5 is how the gate stops mattering.

**The gate must be enforced at build time, not by hand.** 196 markets is past the point where
anyone can remember which ones are stale. If the gate isn't a function in the build script, it
will drift within a month.

**Don't damage `/home`.** It has whatever authority the site has. The 301 to `/` carries it
over, but the redirect must be a real server 301, not another meta refresh.

**Build fragility.** If the daily rebuild pulls bad data, 196 pages go bad at once. Hence the
snapshot fallback and the fail-the-build threshold.

---

## What I'd do first, concretely

1. ~~Phase 0: canonical host, `/` as homepage, sitemap, JSON-LD, og-image~~ —
   **shipped 2026-07-09 (`0470e81`)**; homepage `<h1>` dropped in `9187dbd`, see above
2. ~~Fix the 4 markets missing from `/api/v1/prices`~~ — **shipped 2026-07-09 (`9187dbd`)**.
   Cabo Verde, Côte d'Ivoire, DR Congo and Republic of the Congo added to the `COUNTRIES`
   registry. The API now serves **196**.
3. ~~Fix the fuel-column remap~~ — **shipped 2026-07-09 (`9187dbd`)**. The allowlist matched
   raw-space sheet names (`sheet=Burkina Faso`) against `encodeURIComponent`-encoded URLs
   (`Burkina%20Faso`), so 21 entries never matched. Those sheets fell through to the standard
   map, which is skipped when a sheet has no `entry` column — leaving `regular`/`premium`
   unmapped and **silently dropping petrol prices**. 19 markets served diesel-only in the
   public API (South Africa, Trinidad and Tobago, Bosnia and Herzegovina, Burkina Faso, North
   Macedonia, Sierra Leone, …). Matcher now checks both encoded and decoded forms; five missing
   sheets added; browser copy in `assets/utils.js` kept in sync.
   **Markets exposing petrol prices: 172 → 191 of 196. Zero regressions.**
   *Without this, 19 country pages would have shipped with no petrol price on them.*
4. ~~Verify Search Console~~ — **done 2026-07-09.** Domain property on `petrolprice.xyz`;
   a second `google-site-verification` TXT sits alongside the existing Workspace token, SPF
   intact. Submit the sitemap and Request Indexing so Google drops the pre-`0470e81` title.
5. Fix the 4 data bugs (2 duplicate pairs, Somalia decimal, Israel's single grade)
6. Repair the 26-market stale batch — biggest single win remaining in this document
7. Build `scripts/build-market-pages.mjs` against Malaysia, Singapore and Israel only
   (three different schemas, one of them the separate `bundle.my` payload) and read the output
   HTML with our own eyes before generalising
8. Ship the global-query pages — few, English, link-attracting
9. Pilot ~20 markets in the rollout order above, wait two weeks, read the data
10. Roll out the remaining 176

## How we'll know it worked

In order — the early numbers are the ones that matter, not rankings:

- **Week 2:** pilot pages indexed in Search Console (this is the real early signal)
- **Week 6:** impressions on market pages climbing; check which queries actually land
- **Month 3:** ranking for `"petrol price {market}"` on our strongest markets
- **Month 6:** organic search overtakes direct as the largest traffic source

Rankings are a lagging indicator and largely out of our hands. Indexation and freshness are
leading indicators and entirely in our hands — those are the ones to manage.

**The one number to watch:** *indexable markets out of 196.* It is 157 today. Phase 0.5 should
take it to 183. Anything below 190 after that is a data bug, not an SEO problem.
