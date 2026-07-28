# Writing the email

The user reads every draft before it goes. Write like someone who will have to stand behind it,
because they will.

## Hard rules — non-negotiable

1. **Publicly published business addresses only.** No guessed patterns, no LinkedIn, no bought
   lists. See SKILL.md step 5.
2. **Every email carries:** who we are, why *this person* specifically, one ask, and a plain
   opt-out line.
3. **Never invent.** No fake customers ("companies like yours already use us"), no invented
   stats, no fabricated urgency, no made-up mutual connections. Every number comes from
   `product.md`.
4. **Never disparage the incumbent.** State verified factual differences only. The buyer often
   likes them, and may know them personally.
5. **One follow-up, ever.** Seven days later. Then stop.
6. **Opt-out is instant and permanent.** Anyone who declines → `bd-store.mjs forget <id>`
   immediately.
7. **Under 120 words.** Longer reads as a mail-merge, because it usually is one.

## Legal footing

B2B cold outreach is lawful in our target markets *if* it is relevant, honest, and easy to
escape. Three things make it so:

- **US (CAN-SPAM):** a working opt-out and a **physical postal address** in the footer.
  ⚠️ `{{POSTAL_ADDRESS}}` below is a placeholder — **ask the user for a real one before the
  first US send.** Do not invent an address.
- **UK/EU (GDPR + PECR):** legitimate interest covers business-to-business contact at a
  corporate address when the message is genuinely relevant to that person's job. Link to
  `https://petrolprice.xyz/privacy`. Never email a sole trader or private individual — they get
  consumer protection.
- **Relevance is the legal test as well as the quality test.** If you cannot name the specific
  public thing that made you write, you have neither.

## Structure

Four lines. No preamble, no "hope this finds you well", no bullet lists, no attachments.

```
Subject: <specific, lowercase, looks typed by a person>

<the evidence — the exact public thing you found, quoted>
<the friction you think they have because of it>
<what we are, one sentence, with the ONE number that matters to them>
<one concrete ask — a thing, not "a quick call">

— Aaron
PetrolPrice.xyz · <opt-out line>
```

Subject lines: `your globalpetrolprices scraper` ✓ · `fuel data for your 2025 paper` ✓ ·
`Unlock Global Fuel Intelligence 🚀` ✗ · `Quick question` ✗ (opens nothing, wastes the one
honest thing you have).

## Templates

Adapt, don't paste. The specific detail in line one is the entire email; everything else is
scaffolding.

### Scraper author (`pro`)

```
Subject: your globalpetrolprices scraper

Hi {name} — I found {repo}; looks like it pulls country pages on a schedule to keep
{the thing it feeds} current. {Reference the specific pain if it's visible — "saw issue #12
about the layout change".}

I run PetrolPrice.xyz — same coverage, 196 markets back to 1994, but as a JSON API with a
versioned contract, so a markup change doesn't break you. $99/mo flat, commercial use included,
key issued instantly.

Happy to give you a free month to point {repo} at it and see if it holds up. Want a key?

— Aaron
PetrolPrice.xyz · reply "no thanks" and I won't write again
```

### Researcher (`reserve`)

```
Subject: fuel price data for {topic}

Dr {name} — your {year} paper on {topic} used {source} for the cross-country retail series.

I maintain PetrolPrice.xyz: 196 markets, 48,000+ retail price records, earliest 1994, delivered
as one CSV rather than a rate-limited API. {If relevant: their data-availability statement said
X — address exactly that.}

If a replication set would be useful for the next paper, I can send it over. Want a look at the
coverage table first?

— Aaron
PetrolPrice.xyz · reply "no thanks" and I won't write again
```

⚠️ **Free-for-academics-with-citation is a good growth move and NOT yours to offer.** Citations
compound into inbound for years, but it's a pricing decision. Propose it to the user; never put
it in a draft unapproved.

### AI / agent product (`pro`/`max`)

```
Subject: MCP server for fuel prices

Hi {name} — {specific thing they built}. Guessing fuel prices come up and there's no clean
source for them.

PetrolPrice.xyz runs a live MCP server at petrolprice.xyz/api/mcp — get_fuel_prices,
compare_fuel_prices, get_brent_crude, 196 markets. Point a client at it and it just works; no
scraping layer to maintain.

Free tier needs no card if you want to try it against {their product}. Worth a look?

— Aaron
PetrolPrice.xyz · reply "no thanks" and I won't write again
```

### Commercial publisher / credit line (`max`/`enterprise`)

```
Subject: the fuel price data behind {their page}

Hi {name} — {their page} credits {source} for its fuel figures.

I run PetrolPrice.xyz — 196 markets, updated daily, and commercial redistribution is available,
which the freely-licensed sources generally don't allow. {Only if verified.}

If licensing is something you've had to work around, I'd like to hear how you handle it now —
and if it's useful, quote for your use case.

— Aaron
PetrolPrice.xyz · reply "no thanks" and I won't write again
```

## Footer for US recipients

```
PetrolPrice.xyz · {{POSTAL_ADDRESS}}
Don't want these? Reply "no thanks" and I'll remove you.
Privacy: https://petrolprice.xyz/privacy
```

## Before you create the draft

Check each one:

- [ ] Line one names a **real, verified, fetched** thing — not a guess
- [ ] The ask is a specific object (a key, a CSV, an answer), not "a quick call"
- [ ] Under 120 words
- [ ] Every claim traces to `product.md`
- [ ] Opt-out present; postal address present if the recipient is in the US
- [ ] Nothing promised that we can't deliver — **no SLA, no webhooks**
- [ ] You'd be comfortable if this were screenshotted publicly

That last one is the real test. Cold email gets posted to social media when it's bad.
