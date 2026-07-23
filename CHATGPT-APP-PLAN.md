# Plan — PetrolPrice as an app inside ChatGPT (and Claude)

## What changes (one line)
Wrap the existing price API in an **MCP server** so ChatGPT (and any MCP host, including Claude)
can answer "what's petrol cost in X / where's it cheapest" natively — a **free, top-of-funnel**
distribution channel that points buyers back to `app.petrolprice.xyz` and `/api`.

## Why
The "plugin store" is gone. The way into ChatGPT now is **Apps in ChatGPT**, built on the
**Apps SDK**, which runs on **MCP** (the open standard Anthropic created). OpenAI has opened
third-party submissions and an in-product **App Directory** (rolling out from early 2026).

Our own API notes say the real bottleneck is not code — it is that *"inbound will not happen on
its own."* This app aims straight at that. And because it is MCP, the **same server** lists us in
ChatGPT **and** Claude **and** any other MCP host. Build once, distribute many.

> **Scope decision (2026-07-24): tools-only MVP.** Ship read-only tools over the existing API
> first, get listed fastest, add the inline UI widget in a later phase. This doc covers the
> tools-only MVP; the widget and history tool are noted as follow-ups, not v1.

---

## What we already have (measured, not assumed)

From the live bundle (per `api-business-state`, 2026-07-22):

| Fact | Value |
|---|---|
| Markets | **196** |
| Currencies | **145** |
| Dated price records | **48,000+** |
| Grades | **9** |
| Earliest data | **1994** |
| Public API | `/api/v1/prices`, `/brent` — first-party keyless + CDN-cached |
| Hosting | Vercel serverless (same project serves site + `api/`) |

**So there is no new data pipeline, no backfill, no new storage.** The MCP server is a thin
read-only wrapper over endpoints that already exist and are already cached at the edge.

---

## What we build (tools-only MVP)

Three moving parts per the Apps SDK; the MVP ships only the first two:

1. **MCP server** — TypeScript (`@modelcontextprotocol/sdk` + `@modelcontextprotocol/ext-apps`),
   streamable-HTTP transport, over HTTPS.
2. **Tool metadata** — names, input/output schemas, `readOnly` + `openWorld` annotations.
3. ~~Inline UI widget~~ — **Phase 2**, not v1.

### Tools (all read-only, `openWorld`)

| Tool | Input | Returns | Wraps |
|---|---|---|---|
| `get_fuel_prices` | `market` (country/ISO) | all grades, local currency + converted, `updated_at` | `/api/v1/prices` |
| `compare_fuel_prices` | `markets[]`, `grade` | ranked comparison | `/api/v1/prices` |
| `cheapest_fuel_markets` | `grade`, optional `region` | ranked cheapest N | `/api/v1/prices` |
| `get_brent_crude` | — | current Brent + `updated_at` | `/brent` |
| `get_fuel_price_history` | `market`, `grade`, `range` | time series | **Phase 3 — needs `/history` (not built)** |

Each tool returns `structuredContent` (concise JSON for the model), `content` (short markdown
narration), and leaves `_meta` empty until the widget phase.

---

## Where it lives (repo map + sketch)

```
petrolprice-xyz/
  api/
    mcp/
      index.ts        ← NEW: MCP server (tools, schemas, transport)  ── the whole MVP
      tools.ts        ← NEW: tool handlers, each a fetch() to /api/v1/*
  assets/
    mcp-widget/       ← PHASE 2 only (price-card / comparison widget)
  privacy/            ← NEW: /privacy page (required for submission)
  # reuses existing: /api/v1/prices, /brent, the home-bundle data layer
```

```
 ChatGPT (or Claude)
        │  MCP over HTTPS
        ▼
 api/mcp  ──fetch──▶  /api/v1/prices  ──▶  KV prices:all (existing, CDN-cached)
   │                  /brent
   └─ returns structuredContent + markdown; links out to app.petrolprice.xyz + /api
```

Nothing in the existing dashboard/site changes. The app is a new **read-only surface** on the
same Vercel project, pointed at the same data.

---

## Submission checklist (OpenAI guidelines)

- [ ] MCP server on **HTTPS**, publicly reachable, reliable (Vercel — done by hosting)
- [ ] **Keyless/public** server (data is already first-party public) → no login = smoother review
- [ ] Give the server a **first-party identity** (server key or allowlisted UA) so it isn't
      counted/rejected as an anonymous "stranger" once `PPX_API_KEYS_ENFORCED` flips
- [ ] **Privacy policy** page — data categories, purpose, retention, recipients
- [ ] General-audience safe, no ads, **not** financial advice (disclaimer in tool descriptions)
- [ ] **Third-party sourcing ToS** confirmed OK for app redistribution *(diligence item)*
- [ ] Developer **identity verification** on OpenAI Platform + support contact
- [ ] Tool names specific/human-readable; correct `readOnly`/`openWorld` hints; no promo language
- [ ] Validate with **MCP Inspector**, then test in ChatGPT developer mode, then **submit**

---

## The money reality

ChatGPT in-chat commerce is **physical goods only** — digital subscriptions/services are
prohibited inside the app, and the Agentic Commerce Protocol is approved-partners-only. So we
**cannot sell API subscriptions inside ChatGPT.** The allowed pattern is **external checkout on
our own domain.**

→ The app is **free and top-of-funnel.** It answers questions for ChatGPT's users and links out
to `app.petrolprice.xyz` (consumers) and `/api` (developers/data buyers). Revenue still happens
on our domain — the funnel the API business is currently missing.

This is the one place the **`build-gated-on-demand`** rule bends: normally we don't build ahead
of demand, but this app *is* the demand-generation lever.

---

## Phases

| Phase | Scope | Where | ~Effort |
|---|---|---|---|
| **0 — Prep** | OpenAI identity verify; confirm sourcing ToS; write `/privacy`; decide server identity | config, `/privacy` | days |
| **1 — MVP (this doc)** | 4 read-only tools; deploy `api/mcp`; Inspector + dev-mode test; **submit**. Same server → Claude immediately. | `api/mcp/` | 1–2 wks |
| **2 — Widget → featured** | Polished inline price-card / comparison / sparkline to `DESIGN.md` | `assets/mcp-widget/` | 1–2 wks |
| **3 — History + funnel** | `get_fuel_price_history` (needs `/history` first); external CTAs to dashboard + `/api` | reuses `/history` | after `/history` |

## Open risks / decisions

1. **Sourcing/redistribution ToS** — same public sources we already redistribute via the public
   API + site; low but non-zero. Document it (we have a sourcing section on `/api`).
2. **Keyless server identity** vs. the key-enforcement plan (shadow mode → enforced).
3. **`/history` dependency** — the "trends" tool is the most compelling but blocks on the
   `/history` endpoint the API notes list as the next build.

## Not doing (v1)
- No inline UI widget (Phase 2).
- No history/trends tool (Phase 3, blocked on `/history`).
- No in-chat payments (not allowed for our product type).

---

_Refs: [Apps SDK](https://developers.openai.com/apps-sdk) · [Submission guidelines](https://developers.openai.com/apps-sdk/app-submission-guidelines) · [Build MCP server](https://developers.openai.com/apps-sdk/build/mcp-server). Related: `API-PRICING-PLAN.md`, memories `api-business-state`, `build-gated-on-demand`._
