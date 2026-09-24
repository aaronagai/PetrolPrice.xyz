# PetrolPrice.xyz — agent notes

## Skill routing

- Find clients/leads/outreach/BD, check for replies → invoke /bd (drafts only, never sends)
- **Ship live to GitHub** → follow **Ship policy** below (user may say `/ship`; must land on `origin/main`, not PR-only)

## SRE watch (petrolprice.xyz)

Permanent production monitoring. Live site: https://petrolprice.xyz (also serves www).

### Staging environment (staging.petrolprice.xyz)

Preview-before-prod. The long-lived **`staging`** branch auto-deploys to:

- https://staging.petrolprice.xyz — landing + `/fuel-prices/*` market pages
- https://app.staging.petrolprice.xyz — dashboard app

Flow: edit → commit + push `staging` → verify on the staging URLs → user says ship → fast-forward merge to `main` (see **Ship policy**). Same Vercel project, so staging runs the full `npm run build` and reads the **same** KV/snapshot as prod.

Caveats (by design, not bugs):

- **Cron does not run on staging** — Vercel crons are production-only, so `/api/cron/refresh-prices` never fires on staging. Staging prices reflect the live bundle at *build time*, not intraday refresh.
- **Shared data** — staging reads the same KV/snapshot as prod. Reads are safe; do **not** run write scripts (`post-refresh-bundle.mjs`) against staging unless you mean to touch prod data.

Verify staging: `node scripts/sre-probe.mjs --base https://staging.petrolprice.xyz` and eyeball both URLs in a browser.

### After every deploy

1. `curl -sfL https://petrolprice.xyz/home` — must return 200
2. `node scripts/sre-probe.mjs` — HTTP + feed freshness (exit 0 = pass)

### API key enforcement (shadow mode)

`/api/v1/prices` and `/brent` require a key only when `PPX_API_KEYS_ENFORCED=true`. It is
currently **off**: requests that would be rejected are still served, flagged
`X-PetrolPrice-Auth: would-reject`, and counted into a daily KV hash (`apishadow:<UTC-date>`,
45-day TTL).

```bash
CRON_SECRET=… node scripts/shadow-report.mjs --days 7
```

Reads `/api/admin/shadow` and ends in a verdict. **SAFE TO ENFORCE** means no anonymous
traffic from anything but crawlers and our own probe. Counts are a **floor** — anonymous
responses stay CDN-cached, so only requests that reach a function are counted; zero across a
week is the meaningful signal, and any nonzero non-bot number is worth identifying before
flipping the flag.

Our own tooling must send a `petrolprice-sre-probe/…` User-Agent when it calls `/api/v1/*`
keyless, or it lands in the counters as a stranger and the verdict never clears.

Preview deploys write to `apishadow:preview:<date>` instead — staging shares prod KV, so
without the split a curl against staging would count as production traffic. Running the
report with `--base https://staging.petrolprice.xyz` therefore shows staging's own numbers.

### Key signals

| Signal | Check | Alert threshold |
|--------|--------|-----------------|
| Page up | `/home` 200 | non-200 |
| API latency | `/api/v1/prices` | >3s cold, >1.5s warm |
| Feed freshness | `updated_at` per country in `/api/v1/prices` | >14 days stale; any `upstream unavailable` |
| Silent country death | compare live map/API country count (45 markets) | missing prices or error field |
| Mobile charts | dashboard country detail on 390px viewport | skeletons >10s or empty table |
| Home app assets | minified JS/CSS + `/api/home-bundle` | load >5s or console errors |

### Feed freshness bands

- **Fresh**: ≤7 days since `updated_at`
- **Warn**: 8–14 days
- **Stale**: >14 days (data still served but misleading)
- **Dead**: `error` field or missing `updated_at`

Some Gulf markets (e.g. SA, KW) may show very old sheet dates when sources publish infrequently — track trend, not just absolute age.

### Six workbooks, one model — the Google Sheet is the record

Petrol (`PetrolPrice`), electricity (`ElectricityPrice.xyz`), water (`WaterPrice.xyz`),
intelligence (`IntelligencePrice.xyz`, token prices), jet fuel (`JetFuelPrice.xyz`) and natural gas
(`GasPrice.xyz`) each have
their own workbook and their own pipeline folder under `~/Library/Application Support/PetrolPrice/`
(`petrol/`, `electric/`, `water/`, `intelligence/`, `jetfuel/`, `gas/`; model stated in its root
`README.md`). For all six: what a tab holds
is what the site publishes; feeds and people **append rows to the sheet**; seed scripts/files
bootstrap a tab once and live in `archive/` (running one on an existing tab reverts it). The
three utility workbooks carry the same 196 market tabs, A–Z after `Overview`; an unpriced market
is an empty tab with `live = No` (`shared/ensure_tabs.py`). Intelligence's "markets" are the
providers (one tab each), its rows are priced per model, and a `Models` tab is the registry.
Publish endpoints: `/api/cron/refresh-prices`, `/api/cron/refresh-electricity`,
`/api/cron/refresh-water`, `/api/cron/refresh-intelligence`, `/api/cron/refresh-jetfuel`, `/api/cron/refresh-gas` — the launchd jobs call them after a
run, so a sheet edit reaches the site without a deploy (the `/electricity`, `/water` and
`/intelligence` pages themselves re-render on the next deploy from the workbook, with
`data/*-snapshot.json` as the break-glass fallback). Water's basis: 15 m³/month all-in per m³
(`water/README.md`); electricity's: Eurostat bands DC/IA/IB (`electric/REFRESH_SOURCES.md`);
intelligence's: USD per million tokens, 3 input : 1 output, list price (`scripts/lib/ai-prices.mjs`);
jet fuel's: local currency per litre, each row's `basis` saying benchmark or airport price
(`jetfuel/README.md`). Jet fuel tabs use `domestic` / `international` columns, mapped to the
class shape on fetch (`api/_lib/jetfuel-sheet.js`); `/jet-fuel` honours Settings → Units. The same
workbook holds airline fuel surcharges: an `Airlines` registry and one `sc_<key>` tab per schedule
(`jetfuel/surcharges.py`), rendered by `scripts/lib/jetfuel-surcharges.mjs`. Natural gas's basis: local currency
per kWh, all taxes and fixed charges in, for a home heated with gas (Eurostat D2; EIA residential
for the US; Ofgem cap for GB), rows dated to the period they describe (`gas/README.md`); page `/natural-gas`.

### After local sheet updates (pp-refresh)

Google Sheets tabs are **oldest row at top, latest at bottom** (chronological ascending). Parsers sort by date; row order is fine.

The live dashboard uses **`/api/home-bundle`** (KV `prices:all`), rebuilt by **`/api/cron/refresh-prices`** (Vercel cron daily at **06:00 UTC**). Per-country `COUNTRY_REFRESH_MINUTES` does not update the home bundle.

**Intraday auto-refresh:** `prices:all` is written with a **3h TTL** (cron + background store). When it lapses, the next `/api/home-bundle` request serves the permanent `prices:all:last` instantly and rebuilds the fresh bundle in the background — so sheet edits surface the **same day** (~within 3h via traffic), not only at 06:00 UTC. `/api/home-bundle` and `/api/v1/prices` CDN cache is `s-maxage=10800` (3h) with long SWR. To skip the wait entirely after an edit, trigger the cron directly (below).

After `pp-refresh` / manual sheet edits, run:

```bash
CRON_SECRET=… node scripts/post-refresh-bundle.mjs
```

Or append to the end of `pp-refresh.py` / `run_sync.sh`:

```bash
node scripts/post-refresh-bundle.mjs || true
```

Note: `/api/home-bundle` CDN cache is `s-maxage=10800` (3h) with long SWR; KV updates immediately but the edge may serve slightly stale JSON until it revalidates.

## Dashboard accounts (app.petrolprice.xyz)

Sign-in on the app exists to stop personal data being one cache-clear from gone: the garage,
fuel log, pinned markets, home countries and display preferences all live in localStorage.
Signing in syncs them; signing out changes nothing about how the app works.

- **Route is `/me`, not `/account`.** `account/index.html` is a real file and Vercel checks
  the filesystem before rewrites, so `app.petrolprice.xyz/account` serves the **API-keys**
  page. Nav label still reads "Account".
- **Identity** is the same Supabase project and the same `ppx-auth` storage key as the
  API-keys page: one Supabase *user*, two surfaces. Note they are different **origins**
  (`petrolprice.xyz` vs `app.petrolprice.xyz`), so localStorage is not shared and a person
  signs in once per host. Google OAuth plus email magic link.
- **State** lives in `public.user_state` (Supabase Postgres), written from the browser via
  PostgREST with the user's own token. **RLS is the entire access-control story** — see
  `supabase/migrations/0001_user_state.sql`.
- **The auth bundle (102 KB) is lazily imported**, so a signed-out visitor checking petrol
  prices never downloads it. Opening the Account view or holding a session triggers it.
- `assets/app-account-sync.mjs` is pure and covered by `scripts/account-sync.test.mjs`. The
  sign-in merge **unions** hand-entered records (fills, vehicles) and never replaces them:
  losing a fill-up someone typed at a pump is unrecoverable, a resurrected one is not. Do not
  "simplify" that to last-write-wins.

Setup this depends on (all three, or sign-in degrades to "accounts aren't switched on yet"):

1. Run `supabase/migrations/0001_user_state.sql` in the Supabase SQL editor.
2. Add `https://app.petrolprice.xyz/me` and `https://app.staging.petrolprice.xyz/me` to
   Supabase → Auth → URL Configuration → Redirect URLs.
3. Magic links need real SMTP (Resend/Postmark) in Supabase → Auth → SMTP. The built-in
   sender is rate-limited to a handful an hour and is not for production.

## Ship policy

**Day-to-day edits land on the `staging` branch, not `main`.** Pushing `staging` auto-deploys to https://staging.petrolprice.xyz (dashboard at https://app.staging.petrolprice.xyz) for verification — see **Staging environment** under SRE watch.

**`/ship` = promote verified `staging` → production.** Finish with changes on **`origin/main`** (Vercel production deploys from `main` automatically), reached by a **fast-forward merge** so `main` and `staging` stay in lockstep — never squash `staging` into `main`.

| Situation | What to do |
|-----------|------------|
| Everyday edit | commit on `staging` → `git push origin staging` → verify on the staging URL |
| Ship (promote) | `git checkout main` → `git merge --ff-only staging` → `git push origin main` → `git checkout staging` (or run `scripts/promote-to-prod.sh`) |
| `--ff-only` errors | `main` has a commit `staging` lacks: `git checkout staging && git merge main`, then retry ship |
| After push | `git log -1 origin/main`; `curl -sfL https://petrolprice.xyz/home` |

Do **not** end `/ship` with only a PR link unless the user asked for PR-only.

Asset changes: run `node scripts/minify-assets.js` before commit.

Market pages (`/fuel-prices/*`) are generated, not hand-edited. `npm run build:pages` (also part of
`npm run build`, so every Vercel deploy re-renders today's prices) writes all 196 market pages,
11 region hubs, `/fuel-prices`, **and `sitemap.xml`** from the live bundle. `--pilot` builds a
20-market subset; `--dry-run` reports without writing.

Guard rails: the build **exits 1** if fewer than 190 of 196 markets resolve. Stale markets, and
any two markets whose price history is byte-identical, are built but `noindex`ed and kept out of
the sitemap — never a build failure.

Freshness is **cadence-aware**: a market is stale only when it is overdue relative to its own
publication rhythm (`max(14d, 2 × median gap)`, hard cap 120d). Samoa publishing twice a year is
not stale. Do not replace this with an absolute day count.

`data/prices-snapshot.json` is the break-glass fallback used when the live bundle can't be
fetched at build time. It is **not** rewritten on normal builds (1.2 MB × daily = repo bloat);
pass `--refresh-snapshot` when you deliberately want to re-baseline it. A stale fallback is
harmless — markets it makes stale simply get `noindex`ed.

See also: `.cursor/rules/ship-to-github-main.mdc`

## Deploy Configuration

- Platform: Vercel
- Production URL: https://petrolprice.xyz
- Deploy workflow: auto-deploy on push to `main` (Vercel GitHub integration)
- Deploy status command: HTTP health check
- Merge method: squash
- Project type: web app (static site + serverless functions under `api/`)
- Post-deploy health check: https://petrolprice.xyz/home

### Custom deploy hooks

- Pre-merge: `node scripts/minify-assets.js` (optional; run before shipping asset changes)
- Deploy trigger: automatic on push to `main`
- Deploy status: poll production URL until HTTP 200
- Health check: `curl -sf https://petrolprice.xyz/home`

### Staging

- Preview deploys: Vercel preview URL on each open PR (see PR checks)

## Design System

Always read DESIGN.md before making any visual or UI decisions.
All font choices, colors, spacing, and aesthetic direction are defined there.
Do not deviate without explicit user approval.
In QA mode, flag any code that doesn't match DESIGN.md.
