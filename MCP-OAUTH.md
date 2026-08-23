# MCP OAuth — sign in instead of pasting a key

## Why this exists

Neither **ChatGPT's connector UI** nor **claude.ai's** accepts a custom `Authorization`
header. Both authenticate with OAuth only — there is nowhere to put an API key. Anthropic
has open issues on exactly this ([#112][a], [#411][b]); OpenAI documents connector auth as
"OAuth or none".

So a `pp_live_…` key cannot be used from the two surfaces our buyer actually uses. Since
that buyer is an analyst who wants Claude or ChatGPT to read fuel data — not a developer
who will hand-edit `claude_desktop_config.json` — OAuth was a prerequisite, not polish.

[a]: https://github.com/anthropics/claude-ai-mcp/issues/112
[b]: https://github.com/anthropics/claude-ai-mcp/issues/411

## What a person experiences

1. They add `https://mcp.petrolprice.xyz` as a connector.
2. A browser opens: "Sign in to connect Claude" → **Continue with Google**.
3. A consent screen lists what the assistant may read.
4. Done. No key is ever shown to them.

## The flow underneath

```
Claude ──POST──▶ /api/mcp                    401 + WWW-Authenticate: resource_metadata=…
Claude ──GET───▶ mcp.petrolprice.xyz/.well-known/oauth-protected-resource
                                              → authorization_servers: [petrolprice.xyz]
Claude ──GET───▶ petrolprice.xyz/.well-known/oauth-authorization-server
                                              → /authorize, /token, /register
Claude ──POST──▶ /oauth/register              → client_id           (RFC 7591)
Claude ──opens─▶ /oauth/authorize?…           → Google sign-in + consent
  browser ─────▶ redirect_uri?code=…&state=…
Claude ──POST──▶ /oauth/token (code + verifier) → access_token + refresh_token
Claude ──POST──▶ /api/mcp  Authorization: Bearer ppx_at_…
```

## Division of labour

**Supabase** answers *who is this person* — the Google sign-in already live on `/account`
and `/me`. **We** answer *what may their client do*, issuing our own opaque tokens.

The plan comes from the API keys the Stripe webhook already mints against that email
(`apiemail:<email>`), so there is one subscription and one tier whether it is reached by
key or by sign-in. Free grants no MCP.

## Security decisions — do not "simplify" these

- **Unknown `client_id` or unregistered `redirect_uri` render an error page and never
  redirect.** Redirecting on those turns `/oauth/authorize` into an open redirector that
  posts authorization codes to whoever asked (RFC 6749 §4.1.2.1).
- **`redirect_uri` matches exactly, never by prefix.** A prefix match on
  `https://claude.ai/api/mcp/auth_callback` also matches
  `…auth_callback.evil.com/steal`. Loopback may vary its port only (RFC 8252 §7.3),
  because native clients cannot reserve one in advance.
- **PKCE S256 is required.** `plain` is not accepted, and a verifier is never valid as
  its own challenge.
- **Codes are single-use, 60 seconds, and bound to client + redirect_uri + challenge.**
- **Refresh tokens rotate** — the presented one dies as the new pair is minted, so a
  leaked one is usable at most once and the real client's next refresh fails loudly.
- **Codes and tokens are stored only as SHA-256 digests**, so a KV dump cannot be
  replayed, exactly as with `pp_live_` keys.
- **`/api/oauth/approve` re-validates every parameter** the consent page sends. That page
  runs on the visitor's machine; the server checking again is the only thing making it
  safe.
- **Open registration is deliberate.** A `client_id` grants nothing by itself: it names a
  set of redirect URIs. Every authorization still needs a human to sign in and approve.

## Storage (Upstash)

| Key | Holds | TTL |
|---|---|---|
| `oauthclient:<id>` | registration | 180 d |
| `oauthcode:<sha256>` | pending authorization | 60 s |
| `oauthtok:<sha256>` | access token | 1 h |
| `oauthref:<sha256>` | refresh token | 30 d |

## API keys still work

`pp_live_…` remains first-class for Claude Code, Claude Desktop and Cursor, which all
accept a header and where a key is simpler than a browser round trip. `authenticateMcp`
checks OAuth first because that is the path the target buyer takes.

## Setup this depends on

Supabase redirect URLs must include the authorize page, or Google sign-in returns to the
wrong place and the consent screen never appears:

- `https://petrolprice.xyz/oauth/authorize`
- `https://staging.petrolprice.xyz/oauth/authorize`

## Tests

`scripts/oauth.test.mjs` asserts the attacks rather than the happy path — redirect
substitution, code replay, PKCE downgrade, client substitution, refresh reuse, and that
nothing recoverable is stored in the clear. It runs in the deploy build.
