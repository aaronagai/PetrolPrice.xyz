# Design System — PetrolPrice.xyz

Extracted from the live `/home` dashboard (June 2026). Use these tokens for any new surface, including `/compare`.

## Product Context

- **What this is:** Live fuel price dashboard and tools across 45+ markets
- **Who it's for:** Drivers, analysts, and anyone comparing petrol/diesel across borders
- **Project type:** Data-dense web app (mobile-first, desktop widens insets)

## Aesthetic Direction

- **Direction:** Industrial / utilitarian — monochrome canvas, data-first
- **Decoration level:** Minimal — borders and typography carry hierarchy
- **Mood:** Calm, credible, fast to scan; orange accent only where selection matters
- **Memorable thing:** "Trustworthy live numbers on a clean map/table"

## Typography

- **Wordmark / section titles:** DM Sans 600–800 — lockup, carousel headings, compare titles
- **Body / UI:** system-ui stack (Inter loaded on marketing pages; home uses system-ui in `app.css`)
- **Data / prices:** tabular-nums, medium–bold weights
- **Scale:** Page title ~22px (1.375rem), card titles 15–17px, body 14–15px, meta 12–13px

## Color

- **Approach:** Restrained — neutrals + single orange accent
- **Canvas (light):** `#ffffff` on page grey `#f1f1f0`
- **Canvas (dark):** `#1a1a1a` on `#0c0c0c`
- **Text (light):** `#0f0f0f`; muted `rgba(0,0,0,0.55)`
- **Text (dark):** `#ececec`; muted `rgba(255,255,255,0.55)`
- **Accent:** `#ff6a00` (`--orange`) — map selection, active pills, best-offer dot on compare
- **Semantic up/down:** `#16a34a` / `#dc2626` (price deltas only)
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
- **Border radius:** Cards 12px; controls 10px; pills full round
- **Borders:** `1px solid color-mix(in srgb, var(--line) 72%, transparent)`

## Motion

- **Approach:** Minimal-functional — sheet transitions, tab color fades (~200ms)

## Compare page (`/compare`)

- **Chrome:** Same top bar as home — wordmark lockup + `| Compare` context label (`shared.css` + `app-home-top`)
- **Layout:** Wise-style flow (two pickers, swap, tank, fuel pills, breakdown) on home tokens
- **Do not use:** Forest-green hero, lime accent, or overlapping card shadow (previous Wise clone)

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-06-15 | Document system from `/home` | `/compare` restyle for visual consistency |
| 2026-06-15 | Keep Wise *layout*, drop Wise *palette* | User wanted familiar compare UX without breaking brand |
