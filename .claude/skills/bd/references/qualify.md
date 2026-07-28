# Scoring and routing

Score every verified candidate. **Keep ≥ 6.** Below that, drop it — a thin lead wastes the
user's attention, which is the scarce resource here, not leads.

## Rubric

Start at 0 and add:

| Points | Signal |
|--------|--------|
| **+3** | Public, current evidence they use fuel-price data now (scraper, citation, credit line) |
| **+2** | A commercial entity that can actually sign an invoice |
| **+2** | The data is **load-bearing** — a product breaks or a paper fails without it |
| **+1** | Needs **multiple countries** (single-market users have a free local source and will never pay us) |
| **+1** | A published business contact exists |
| **+1** | Visible friction with their current source — broken scraper, licence complaint, stale data |

Then subtract:

| Points | Signal |
|--------|--------|
| **−3** | Hobby, student, or abandoned project (no commit in ~18 months) |
| **−2** | Single-country need |
| **−2** | No lawful contact route |
| **−2** | Already in the store as `dead`, `lost`, or previously opted out → **do not re-add, at all** |

## What a score means

- **9–10** — draft first, and tell the user why it's the best of the batch.
- **7–8** — draft it.
- **6** — draft only if you have room under the five-draft cap.
- **≤5** — store as `new` for later, or drop. Do not email.

## Tier routing

The pitch changes completely by tier. Get this right before drafting.

| Lead looks like | `tier_fit` | Lead the email with |
|---|---|---|
| Solo dev, small scraper, indie product | `pro` | $99 flat, key in a minute, no sales call |
| Funded product, real traffic, logistics/fintech | `max` | 500k requests, 5y history, commercial rights |
| Academic, think tank, policy shop, consultancy | `reserve` | The archive **as a file** — 48,000+ records, back to 1994 |
| Media network, reseller, wants redistribution | `enterprise` | "Let's talk" — never quote a floor |
| AI/agent product, MCP host, chatbot | `pro`/`max` | The **MCP server**. Nobody else in this category has one |

Two routing rules that matter more than they look:

- **Researchers want files, not APIs.** Pitching a rate limit to someone who needs a
  replication dataset reads as not having understood their work. Send them to Reserve.
- **Anyone building with LLMs gets the MCP angle first.** It is our only genuinely unmatched
  feature, and it lands hardest with people who know what MCP is.

## Log what they ask for

The first ten conversations are **research**, not revenue. Whatever the outcome, record in the
lead's note whenever someone asks for:

- **history depth** — validates the Pro/Max ladder
- **redistribution rights** — validates Enterprise
- **a market we don't cover** — a concrete coverage gap
- **webhooks / push** — the largest unbuilt item; demand here unblocks the build gate
- **USD normalisation or FX** — a known gap, pairs with the cross-market ranking we can't do
- **an SLA** — would force the move off Vercel Hobby

Three people asking for the same thing is worth more than the first $99. That is the actual
deliverable of this whole exercise.
