# Design System — PetrolPrice.xyz

Extracted from the live `/home` dashboard (June 2026). Use these tokens for any new surface, including `/compare`.

## Product Context

- **What this is:** Live fuel price dashboard and tools across 196 markets
- **Who it's for:** Drivers, analysts, and anyone comparing petrol/diesel across borders
- **Project type:** Data-dense web app (mobile-first, desktop widens insets)

## Aesthetic Direction

- **Direction:** Industrial / utilitarian — monochrome canvas, data-first
- **Decoration level:** Minimal — borders and typography carry hierarchy
- **Mood:** Calm, credible, fast to scan; orange accent only where selection matters
- **Memorable thing:** "Trustworthy live numbers on a clean map/table"

## Typography

- **Wordmark (header / footer lockup):** DM Sans 600–800 — logo lockup only
- **Body / UI (app dashboard):** SF Pro Rounded via `ui-rounded, 'SF Pro Rounded', system-ui, …` in `--font` (`app.html` / `app.css`) — labels, meta, list rows, nav (except brand), subtitles, kickers. Legitimate CSS only — do not self-host or hotlink SF Pro files. Apple Safari/macOS/iOS get SF Pro Rounded; other platforms fall back to system UI. Marketing pages keep Inter.
- **App sidebar (`assets/app-rail.css`):** Inter 400 labels / 600 section headings, via Google Fonts — the sidebar only; the dashboard's data stays SF Pro Rounded. Wordmark stays DM Sans.
- **Display / large type (app):** normal SF Pro via `--font-display` (`ui-sans-serif, system-ui, -apple-system, 'SF Pro Text', 'SF Pro', …` — no `ui-rounded`). Used for prominently large sizes (~>24–28px), e.g. detail chart price and My Car cost values, plus home section titles (Highlights, country group headings like Malaysia). Weight stays 600. Card titles (Entry Near You, ~15px) and list-row labels stay on `--font` (Rounded).
- **Data / prices:** tabular-nums, semi-bold (600); small table/row prices stay on `--font` (Rounded), large display prices use `--font-display`
- **Scale:** Page title ~22px (1.375rem), card titles 15–17px, body 14–15px, meta 12–13px; big detail price 2rem

## Color

- **Approach:** Restrained — neutrals + single orange accent
- **Canvas (light):** `#ffffff` on page grey `#f1f1f0`
- **Canvas (dark):** `#1a1a1a` on `#0c0c0c`
- **Text (light):** `#0f0f0f`; muted `rgba(0,0,0,0.55)`
- **Text (dark):** `#ececec`; muted `rgba(255,255,255,0.55)`
- **Accent:** `#ff6a00` (`--orange`) — map selection, active pills, best-offer dot on compare
- **Semantic up/down (price deltas only):** read from the **driver's** side, not a trader's — a price that **fell is good news (green `#15803d` / dark `#4ade80`)**, one that **rose is bad (red `#b91c1c` / dark `#f87171`)`**. Tokens `--pct-up` / `--pct-down` in `assets/app.css`; the market pages use the same mapping (`--up` / `--down` in `market.css`). Never re-map these per surface.
- **Lines:** `rgba(0,0,0,0.10)` light / `rgba(255,255,255,0.12)` dark

CSS variables live in `assets/app.css` (`--bg`, `--text`, `--muted`, `--line`, `--surface`, `--orange`).

## Spacing

- **Base unit:** 4px
- **Page inset:** 20px mobile; 48px from 640px; centered max ~1200px on wide screens
- **Card padding:** 14–16px
- **Section gaps:** 12–18px between blocks

## Layout

- **Approach:** Grid-disciplined, single-column on compare; home adds carousel + table
- **Content band:** page inset + --ppx-dsh-content-max (centered 1200px) for home table and compare (card, intro, fuels table fill the band); no narrower inner cap on compare. Lede text keeps a 38ch readability width.
- **App shell (≥640px, `assets/app-rail.css` + `app-rail.js`, measured off Dropbox Dash):** a sidebar on a warm canvas (`#fdfbf9`; dark `#000`) and the page as a white sheet (12px radius, 8px gap top/right/bottom, soft downward shadow — no hairline). ≥1024px the sidebar is always open at 244px; 640–1023px it is a 64px icon rail whose labels slide out *over* the sheet on hover (120ms dwell, 220ms open / 150ms close) or keyboard focus. Grid: 40px rows on a 40px pitch; pill 228×40 from x=12, radius 12, `#efede9`; icons 22px box at x≈22; labels at x=58, 15px **regular**; wordmark text also at x=58. Current = pill + near-black `#12100c`; others `#666460` — never a heavier weight. Order: Home (solid icon when current) and Search (⌘K hint, `#a09e9a`; opens a palette over sections and all 196 markets), then **Markets** (every price we publish) and **Tools** as text-only rows at x=21 under 15px semibold `#686461` headings — icons appear only on the narrow rail — then Settings / About / Account with icons at the foot. Screens under 860px tall tighten rows to 36px so the foot never falls off. Phones (<640px) keep the full-bleed page and top-right menu. The content band centres in the sheet (`--ppx-shell-x`); Highlights cards size to the band (2-up, 3-up from 1400px) so the last card ends on the table's edge.
- **Border radius:** Cards 12px; controls 10px; pills full round
- **Borders:** `1px solid color-mix(in srgb, var(--line) 72%, transparent)`

## Motion

- **Approach:** Minimal-functional — sheet transitions, tab color fades (~200ms)
- **transitions.dev patterns (2026-07-04):** four adopted, tuned to existing tokens; skill lives in `.agents/skills/transitions-dev`
  - **Tabs sliding** — orange underline (`--orange`, 2px) slides between fuel tabs on `/home`; 250ms `cubic-bezier(0.22,1,0.36,1)`; snaps (no tween) on first paint/resize. Same pattern as a neutral pill behind the detail-sheet 1W/1M/1Y switcher (snaps on sheet open)
  - **Skeleton reveal** — tbody cross-fade + 2px blur-in (400ms ease-in-out) when skeleton rows swap to data (main + Near You tables)
  - **Number pop-in / digit roll** — per-digit change animation on every price tick (home table rows, detail-sheet big price, chart hover-scrub): a straight 0-9→0-9 swap gets a two-layer odometer roll (old digit exits, new one enters from the same side, both blurring at the midpoint, sharp at rest — the "ticker" look); a currency-symbol/decimal-point change or a string-length change falls back to the simpler single-span blur pop-in, since the roll needs a fixed 1-char box. Direction follows price up/down; scrub adds extra blur proportional to slide speed on top of the roll's own midpoint blur. Shared by `homeRenderDigitSpans()`, used from both `homeDetailApplyBigPrice` and the home-table row renderer
  - **Accordion** — FAQ/Careers `<details>` grow/shrink via 0fr↔1fr grid track (250ms) with blur-in body; JS-enhanced, native fallback without JS
  - **Icon swap** — top-bar menu trigger cross-fades hamburger ⇄ close with blur + scale (250ms ease-in-out) on `/home` and `/compare`; replaces the old bar-rotation morph
  - **Menu dropdown** — nav overlay panel grows from its top-right trigger (scale 0.97→1, 250ms open / 150ms close)
  - **Text states swap** — table status line and detail chart subtitle swap with a blurred up/down (150ms); coalesces rapid updates
  - **Shimmer text** — "Loading prices…" status and the Near You title ("Finding your nearest petrol options…") sweep a highlight band while pending (pure CSS)
  - **Error shake** — load-failure message and the search pill (on a first no-results query) play a one-shot multi-segment shake
  - **Input clear dissolve** — market search × flies the text down + blurred with a per-word streak; placeholder falls in from above (reduced-motion: instant clear)
  - All four carry `prefers-reduced-motion: reduce` guards; token block in `assets/app.css` `:root` (`--tabs-*`, `--reveal-*`, `--digit-*`) and `assets/careers.css` (`--acc-*`)

## Compare page (`/compare`)

- **Chrome:** Same top bar as home — wordmark lockup + `| Compare` context label (`shared.css` + `app-home-top`)
- **Layout:** Wise-style flow (two pickers, swap, tank, fuel pills, breakdown) on home tokens
- **Do not use:** Forest-green hero, lime accent, or overlapping card shadow (previous Wise clone)

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-06-15 | Document system from `/home` | `/compare` restyle for visual consistency |
| 2026-06-15 | Keep Wise *layout*, drop Wise *palette* | User wanted familiar compare UX without breaking brand |
| 2026-07-04 | Adopt 4 transitions.dev patterns (tabs slide, skeleton reveal, number pop-in, accordion) | User approved; upgrades existing moments without adding decorative motion |
| 2026-07-05 | Add 6 more transitions.dev patterns (icon swap, dropdown, text swap, shimmer, shake, input clear); skip card tilt / plus-morph / badge | User approved 2–6 from audit; decorative ones clash with industrial mood |
| 2026-07-14 | My Garage uses a softer card scale (radius 20–24px, elevation over borders, 18px card titles) than the 12px/industrial default | User-approved consumer-facing surface (Flighty / Apple Wallet reference); scoped to the garage + vehicle sheet only — the data surfaces keep the industrial system |
| 2026-07-14 | No global “active” vehicle / orange tint; market card owns the vehicle pick (neutral selected chips; `ppx:carByCountry`) | User feedback: keep explicit Save; remove active hierarchy; pick which garage vehicle costs on each country card |
| 2026-07-14 | Try SF Pro Rounded for home body/UI via `ui-rounded` (DM Sans stays on header/footer) | User request; no self-hosting of Apple fonts — non-Apple devices get system-ui |
| 2026-07-15 | Split app fonts: Rounded for small UI; normal SF Pro (`--font-display`) for large display numbers | Rounded reads well small; large display looks better non-rounded |
| 2026-07-15 | Price deltas: **down = green, up = red** everywhere (`--pct-up` / `--pct-down`) | Dashboard used the stock-market mapping, market pages the driver's. Cheaper fuel is good news — the two surfaces now agree |
| 2026-07-15 | Ranked tables show one comparable unit (per litre) when the visible rows mix conventions; the market's native quote drops to a subline | A sorted column interleaving `$0.90/L` with `$3.44/gal` reads as a broken ranking. Single-convention views (one country, or a forced Units pref) are untouched |
| 2026-07-15 | My Garage gets top-level entry points (nav menu + empty-garage prompt in the detail sheet) | It was buried three taps deep under Settings despite being a flagship feature |
| 2026-09-25 | App shell: sidebar + rounded sheet (Dropbox Dash style), replacing the top-right menu on ≥640px | User request with reference; one sidebar list feeds every app surface, so a new section is one line |
| 2026-09-25 | Sidebar text in Inter (not SF Pro Rounded, not an Atlas Grotesk stand-in) | User choice after previewing both |
| 2026-09-25 | `/home` on the app host is a bento overview of every energy type (live pump prices, Brent, movers from `/api/overview`; utilities, jet fuel and tokens from `assets/overview-data.json`); the petrol dashboard stays at `/` | User request. Tiles: 12-col grid in the 1200px band, 16px gaps, 12px radius cards, only price direction is coloured |
| 2026-09-25 | Sidebar order Home · Search · Markets · Tools · foot; headed lists are text-only (Dash); ⌘K search palette | User request after comparing with Dash again |
