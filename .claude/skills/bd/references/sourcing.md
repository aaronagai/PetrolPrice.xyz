# Where to find people who already need this data

Ordered by intent — the top of this list is where the buyers are. Work down it, and stop when
you have 15–25 verified candidates. Don't grind the low-signal sources for volume.

Every result must be opened and read (`WebFetch`) before it becomes a lead. See the verify gate
in SKILL.md.

## Tier A — proven need, public evidence

### 1. Scraper authors on GitHub ★ best source

Someone maintaining a scraper for a fuel-price site is paying in maintenance what they won't
pay in cash — and they've published exactly what they need and why. They are also, by
definition, technical enough to swap a data source in an afternoon.

**Use `gh search code`, not web search.** This is the single biggest quality difference in the
whole playbook — web search barely indexes repository contents and returns mostly noise, while
GitHub's own code index finds the actual files. `gh` is already authenticated.

```bash
gh search code "globalpetrolprices.com" --limit 30 --json repository,path
gh search code "globalpetrolprices" --language python --limit 30 --json repository,path
gh search code "fuel price" --filename requirements.txt --limit 20 --json repository,path
gh search repos "fuel prices api" --limit 20 --json fullName,description,stargazersCount,updatedAt
```

Read the `path` as well as the repo — it tells you *how* the data is used before you open
anything. `docs/faq.md` is a passing mention; `data/get_prices.ipynb` or `src/fetch.py` is a
dependency. Prioritise the second kind.

Also worth running (lower yield, still real):

```
site:gitlab.com "globalpetrolprices"
site:huggingface.co "fuel prices" dataset
```

For each hit, read the repo and check:
- **Is it maintained?** A commit in the last ~18 months. Dead repos are dead leads.
- **Is it commercial or personal?** An org-owned repo, or a personal one that feeds a product,
  is worth an email. A student's one-off notebook is not.
- **Does it hurt?** Issues saying "scraper broken", "site changed layout", commented-out
  selectors, retry hacks. Quote that pain back to them — it's the whole email.
- **Is there a published email?** GitHub profile, personal site, or the repo's own docs.

### 2. Academic papers citing fuel-price data

Corresponding-author emails are printed in papers precisely so people can make contact. These
route to **Reserve** ($2,500 archive), not to a $99 API key — researchers want files, not rate
limits.

```
"globalpetrolprices" filetype:pdf
"globalpetrolprices.com" research paper fuel prices
scholar.google.com — "globalpetrolprices"
"retail fuel prices" cross-country dataset citation
```

Look for: recent (last ~3 years), multi-country, and a data-availability statement — that
statement tells you exactly what they struggled to get.

### 3. Public "where do I get this data?" questions

People actively shopping. The warmest possible open.

```
site:stackoverflow.com "fuel price" api country
site:reddit.com "fuel price data" api
site:news.ycombinator.com fuel price data api
"petrol price api" OR "fuel price api" -site:petrolprice.xyz
```

## Tier B — visible users, need qualifying

### 4. Sites crediting the incumbent

A public credit line is a public admission of dependency.

```
"Source: GlobalPetrolPrices"
"data from globalpetrolprices"
"globalpetrolprices" -site:globalpetrolprices.com
"according to GlobalPetrolPrices"
```

Filter hard for **commercial** publishers with recurring need — a logistics SaaS, a comparison
site, a market-data vendor. A single blog post from 2019 is not a lead.

### 5. The incumbent's own customer/testimonial pages

If they publish client logos or case studies, that is a list of organisations with a **proven
budget for exactly this**. Highest-value single page on the internet for this task. Check their
site for "customers", "clients", "testimonials", "case studies".

### 6. Wikipedia and data portals

Citations in Wikipedia fuel-price articles, and derived datasets on Kaggle / data.world /
HuggingFace. Dataset uploaders are analysts with an ongoing need and no good pipeline.

## Tier C — inferred need, lowest yield

Only if Tiers A and B are exhausted.

- **Fleet & logistics software** — fuel-surcharge calculators need multi-country prices.
  `"fuel surcharge" calculator software international`
- **Travel / road-trip apps** — cost estimators. `road trip cost calculator fuel countries`
- **EV/energy comparison tools** — need petrol prices as the baseline to compare against.
- **Job ads** — `"fuel price" data analyst` postings reveal an internal need and a budget.
- **Commodity/EM research desks** — they buy data as a habit; the archive is the fit.

## Anti-patterns — do not source from these

- **LinkedIn scraping.** Against their ToS, gets accounts banned, and yields nothing you can
  lawfully email anyway.
- **Bought or "enriched" contact lists.** Illegal to use in several of our target markets and a
  fast route to a spam complaint.
- **Email-pattern guessing** (`first.last@company.com`). Bounces wreck sender reputation and it
  is not a published address.
- **Anyone who already said no.** Check the store first — `bd-store.mjs list` — before adding
  anything. A second unwanted email is how a domain gets reported.
- **Consumers and hobbyists.** No budget, and under UK/EU rules sole traders and individuals
  get consumer-grade protection. B2B only.

## Field notes — calibration from the first run (2026-07-28)

Read this before repeating the same searches and expecting different results.

**The GitHub scraper angle underperformed.** The open-source fuel-price world is almost entirely
hobbyists on free government open-data APIs, not companies scraping the incumbent. Two of the
best-maintained projects — `GeiserX/pumperly` (36 countries, GPL, 25 stars) and
`pantherale0/pyfuelprices` (14 countries, Home Assistant integration) — are unpaid personal
projects using free national feeds. Both score ≤5 on the rubric. **Do not email them a price.**

They are worth something else, though, and the user should decide whether to pursue it: a free
tier key plus attribution inside a library that other developers install is **distribution**,
not revenue. `pyfuelprices` in particular ships into Home Assistant, and its 14 countries
against our 196 is a genuine gap for its users. Route these to the user as a partnership
question, never as a sale.

**Filter for the right commodity.** A large share of citations to the incumbent are for
**electricity or natural gas prices**, which they sell and **we do not**. Example:
`ClimateCompatibleGrowth/GeoH2` (Oxford-affiliated green-hydrogen cost model, authors Halloran,
Leonard, Salmon, Müller, Hirmer) cites them purely for a €/kWh electricity figure — a real
research group, a genuine data dependency, and **not a customer for us**. Check *which*
commodity before scoring. Emailing a petrol API to someone who needed electricity prices is the
fastest way to look like a bot.

**Where the money actually is, per the incumbent's own About page:** multinationals tracking
internal energy costs, investment and consulting firms in energy/transport/logistics,
government agencies setting price regulation, and academics. Weight future runs toward Tier B
§4 (commercial publishers crediting them) and consulting/logistics firms — not GitHub.

**Watch for:** the free World Bank Global Fuel Prices Database (2015→2025) competing directly
with the Reserve pitch to academics. See `product.md`.
