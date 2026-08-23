/**
 * Authentication for the MCP server (`api/mcp.js`).
 *
 * MCP is the paid product: a human reads petrolprice.xyz for free, a machine pays.
 * Free has no MCP at all (`TIERS.free.mcp === false`), so unlike `/api/v1/*` there is
 * no "serve it anyway" path here — no key means no server.
 *
 * Why this exists separately from `authenticateRequest` in `api-auth.js`:
 *
 *  1. **Runtime.** `api/mcp.js` runs on Node (the MCP SDK needs it), so it gets Node's
 *     `req`/`res`, not a Fetch `Request`/`Response`. `authenticateRequest` is written
 *     against the Edge interface and returns a `Response`.
 *  2. **No first-party bypass.** `api-auth.js` treats a request carrying one of our own
 *     `Origin`s as first-party and keyless. That header is forgeable by any server, and
 *     MCP has no legitimate browser caller — an agent is not a browser. Honouring it
 *     here would hand the whole paid surface to `curl -H "Origin: …"`.
 *  3. **No shadow mode.** `PPX_API_KEYS_ENFORCED` gates enforcement on the REST API so
 *     existing anonymous traffic could be measured before being cut off. MCP has no
 *     such legacy: it is priced from day one, so it always enforces.
 *
 * The key itself is validated exactly as `api-auth.js` does — same prefix, same SHA-256
 * digest, same KV record — so one key works on both surfaces and there is one place a
 * key can be revoked.
 */
import { kvGet, kvReady } from './kv-rest.js';
import { TIERS, looksLikeKey, hashKey, kvKeyForHash } from './api-auth.js';
import { readAccessToken, RESOURCE } from './oauth-store.mjs';

// The MCP product page, not the REST reference — anyone hitting this error is using
// MCP and wants setup instructions, not the endpoint contract.
const DOCS = 'https://petrolprice.xyz/mcp';

/**
 * RFC 9728 challenge. This single header is what lets Claude and ChatGPT start an OAuth
 * flow on their own: it points at the protected-resource metadata, which names the
 * authorization server, which advertises /register, /authorize and /token. Without it a
 * connector has no way to discover how to log in, and the user is back to pasting keys.
 */
export const WWW_AUTHENTICATE =
  `Bearer realm="petrolprice", resource_metadata="${RESOURCE}/.well-known/oauth-protected-resource"`;

/** Raw key from a Node `req.headers` bag (lowercased keys, may hold arrays). */
export function extractKeyFromNodeHeaders(headers) {
  if (!headers) return null;
  const one = (v) => (Array.isArray(v) ? v[0] : v);
  const direct = one(headers['x-api-key']);
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const auth = one(headers['authorization']);
  if (typeof auth === 'string' && /^bearer\s+/i.test(auth)) {
    const token = auth.replace(/^bearer\s+/i, '').trim();
    if (token) return token;
  }
  return null;
}

/**
 * Resolve a request's MCP entitlement.
 *
 * @returns {Promise<{ok: true, tier: string, key: string, account: object}
 *                  | {ok: false, status: number, code: string, message: string}>}
 */
export async function authenticateMcp(headers) {
  const rawKey = extractKeyFromNodeHeaders(headers);

  if (!rawKey) {
    return {
      ok: false,
      status: 401,
      code: 'authorization_required',
      message:
        'Sign in to connect PetrolPrice. Your client should open a browser automatically; ' +
        `if it does not, plans and setup are at ${DOCS}`,
    };
  }

  // KV down: unlike the REST API we do not fail open. A read here returns the paid
  // archive, and "our cache is down" is not a reason to give it away. Retryable.
  if (!kvReady()) {
    return {
      ok: false,
      status: 503,
      code: 'auth_unavailable',
      message: 'Key verification is temporarily unavailable. Please retry shortly.',
    };
  }

  /**
   * Two credentials open this door, and both are first-class:
   *
   *   `ppx_at_…`  an OAuth access token — what Claude and ChatGPT connectors get after
   *               someone signs in with Google. No key ever touches the user's hands.
   *   `pp_live_…` a long-lived API key — what Claude Code, Claude Desktop and Cursor
   *               use, since those accept a custom header and a key is simpler there.
   *
   * OAuth is checked first because it is the path the target buyer takes.
   */
  const oauth = await readAccessToken(rawKey);
  if (oauth) {
    const tier = TIERS[oauth.tier] || TIERS.free;
    if (!tier.mcp) {
      return {
        ok: false,
        status: 403,
        code: 'mcp_not_included',
        message: `The ${tier.label} plan is website-only and does not include MCP. See ${DOCS}`,
      };
    }
    return { ok: true, tier: oauth.tier, key: null, account: { email: oauth.email, via: 'oauth' }, oauth };
  }

  if (!looksLikeKey(rawKey)) {
    return {
      ok: false,
      status: 401,
      code: 'invalid_token',
      message: 'That credential is not valid or has expired. Sign in again to reconnect.',
    };
  }

  const account = await kvGet(kvKeyForHash(await hashKey(rawKey)));
  if (!account || account.status === 'revoked') {
    return {
      ok: false,
      status: 401,
      code: 'invalid_api_key',
      message: 'That key is not valid or has been revoked.',
    };
  }

  const tierName = account.tier || 'free';
  const tier = TIERS[tierName] || TIERS.free;

  if (!tier.mcp) {
    return {
      ok: false,
      status: 403,
      code: 'mcp_not_included',
      message:
        `The ${tier.label} plan is website-only and does not include MCP. ` +
        `Starter ($15/mo) adds agent access with 3 years of history — ${DOCS}`,
    };
  }

  return { ok: true, tier: tierName, key: rawKey, account };
}
