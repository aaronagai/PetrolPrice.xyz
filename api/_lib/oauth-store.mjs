/**
 * OAuth 2.1 storage and crypto for the MCP authorization server.
 *
 * Why this exists: neither ChatGPT's connector UI nor claude.ai's accepts a custom
 * `Authorization` header — both do OAuth only. A `pp_live_…` key therefore cannot be
 * used from the surfaces our actual buyer uses, which made OAuth a prerequisite rather
 * than a nicety. See MCP-OAUTH.md.
 *
 * Division of labour: **Supabase answers "who is this person"** (Google sign-in, already
 * live on /account and /me). **This module answers "what may that person's MCP client
 * do"** — it issues and validates our own opaque tokens. We are the authorization
 * server; Supabase is the identity provider behind the login screen.
 *
 * Everything is stored in Upstash under a short prefix, and **only ever as a SHA-256
 * digest**. A KV dump therefore cannot be replayed against us, exactly as with
 * `pp_live_` keys. Codes and tokens are opaque random strings, never JWTs: we have no
 * third party who needs to verify them offline, and an opaque token can be revoked the
 * instant a subscription lapses.
 */
import { kvGet, kvSet, kvDel } from './kv-rest.js';

export const AS_ISSUER = 'https://petrolprice.xyz';
export const RESOURCE = 'https://mcp.petrolprice.xyz';

/** Authorization codes are single-use and short-lived; RFC 6749 says ≤10 min, we use 1. */
export const CODE_TTL_SECONDS = 60;
export const ACCESS_TTL_SECONDS = 60 * 60; // 1 hour
export const REFRESH_TTL_SECONDS = 30 * 86400; // 30 days
export const CLIENT_TTL_SECONDS = 180 * 86400;

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** 32 bytes of CSPRNG, base64url — ~256 bits, same shape for codes and tokens. */
export function randomToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return b64url(buf);
}

export async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** PKCE S256 verification (RFC 7636). Plain `code_challenge_method` is not accepted. */
export async function verifyPkce(codeVerifier, codeChallenge) {
  if (typeof codeVerifier !== 'string' || codeVerifier.length < 43 || codeVerifier.length > 128) {
    return false;
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  return timingSafeEqual(b64url(digest), String(codeChallenge || ''));
}

/**
 * Constant-time-ish string compare. JS cannot promise true constant time, but comparing
 * every character stops the trivially timeable early-exit of `===`.
 */
export function timingSafeEqual(a, b) {
  const x = String(a);
  const y = String(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------- clients ------------------------------- */

const clientKey = (id) => `oauthclient:${id}`;

/**
 * Redirect URIs are matched **exactly**, never by prefix — a prefix match on
 * `https://claude.ai/api/mcp/auth_callback` also matches
 * `https://claude.ai/api/mcp/auth_callback.evil.com/…`, which is how authorization
 * codes get stolen. Loopback is allowed any port per RFC 8252 §7.3, since native
 * clients cannot reserve one in advance.
 */
export function redirectUriAllowed(registered, candidate) {
  if (!Array.isArray(registered) || !candidate) return false;
  if (registered.includes(candidate)) return true;
  let cand;
  try {
    cand = new URL(candidate);
  } catch {
    return false;
  }
  const isLoopback = cand.hostname === '127.0.0.1' || cand.hostname === '::1' || cand.hostname === 'localhost';
  if (!isLoopback) return false;
  return registered.some((r) => {
    try {
      const u = new URL(r);
      const rLoop = u.hostname === '127.0.0.1' || u.hostname === '::1' || u.hostname === 'localhost';
      return rLoop && u.hostname === cand.hostname && u.pathname === cand.pathname && u.protocol === cand.protocol;
    } catch {
      return false;
    }
  });
}

/** A redirect target must be https, or loopback http. Never javascript:, data:, file:. */
export function isSafeRedirectUri(value) {
  let u;
  try {
    u = new URL(String(value));
  } catch {
    return false;
  }
  if (u.protocol === 'https:') return true;
  if (u.protocol === 'http:') {
    return u.hostname === '127.0.0.1' || u.hostname === '::1' || u.hostname === 'localhost';
  }
  return false;
}

export async function registerClient({ redirectUris, clientName, tokenEndpointAuthMethod }) {
  const clientId = 'ppx_client_' + randomToken(18);
  const record = {
    client_id: clientId,
    client_name: String(clientName || 'MCP client').slice(0, 120),
    redirect_uris: redirectUris,
    token_endpoint_auth_method: tokenEndpointAuthMethod === 'client_secret_post' ? 'client_secret_post' : 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    created_at: new Date().toISOString(),
  };
  await kvSet(clientKey(clientId), record, { ex: CLIENT_TTL_SECONDS });
  return record;
}

export async function getClient(clientId) {
  if (!clientId || typeof clientId !== 'string') return null;
  return (await kvGet(clientKey(clientId))) || null;
}

/* ---------------------------- codes and tokens ---------------------------- */

const codeKey = (hash) => `oauthcode:${hash}`;
const accessKey = (hash) => `oauthtok:${hash}`;
const refreshKey = (hash) => `oauthref:${hash}`;

export async function issueCode(payload) {
  const code = randomToken();
  await kvSet(codeKey(await sha256(code)), { ...payload, issuedAt: Date.now() }, { ex: CODE_TTL_SECONDS });
  return code;
}

/**
 * Read a code and delete it in the same breath. Authorization codes are single-use
 * (RFC 6749 §4.1.2): a replayed code must fail even if it is still inside its TTL.
 */
export async function consumeCode(code) {
  const k = codeKey(await sha256(code));
  const record = await kvGet(k);
  if (!record) return null;
  await kvDel(k);
  return record;
}

export async function issueTokens({ clientId, userId, email, tier, resource }) {
  const accessToken = 'ppx_at_' + randomToken();
  const refreshToken = 'ppx_rt_' + randomToken();
  const now = Date.now();
  const common = { clientId, userId, email, tier, resource, issuedAt: now };

  await kvSet(
    accessKey(await sha256(accessToken)),
    { ...common, kind: 'access', expiresAt: now + ACCESS_TTL_SECONDS * 1000 },
    { ex: ACCESS_TTL_SECONDS },
  );
  await kvSet(
    refreshKey(await sha256(refreshToken)),
    { ...common, kind: 'refresh' },
    { ex: REFRESH_TTL_SECONDS },
  );

  return { accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS };
}

export async function readAccessToken(token) {
  if (typeof token !== 'string' || !token.startsWith('ppx_at_')) return null;
  const record = await kvGet(accessKey(await sha256(token)));
  if (!record) return null;
  // KV TTL is the real expiry; this is belt and braces against a clock or TTL slip.
  if (record.expiresAt && Date.now() > record.expiresAt) return null;
  return record;
}

/** Refresh tokens rotate: the presented one is destroyed as the new pair is minted. */
export async function consumeRefreshToken(token) {
  if (typeof token !== 'string' || !token.startsWith('ppx_rt_')) return null;
  const k = refreshKey(await sha256(token));
  const record = await kvGet(k);
  if (!record) return null;
  await kvDel(k);
  return record;
}

/* ------------------------------ entitlement ------------------------------ */

/**
 * The plan a signed-in person is entitled to, resolved from the API keys already
 * minted against their email by the Stripe webhook.
 *
 * Deliberately reuses `apiemail:<email>` rather than inventing a second source of
 * truth: one subscription, one tier, whether it is reached by pasting a key or by
 * signing in. If someone holds several keys we take the **best active** tier, since
 * that is the plan they are paying for.
 *
 * Returns null when there is no paid plan — the caller turns that into a readable
 * "subscribe first" rather than a bare 403.
 */
export async function tierForEmail(email, deps) {
  const { kvSMembers, kvGet: get, emailIndexKey, kvKeyForHash, TIERS } = deps;
  const hashes = await kvSMembers(emailIndexKey(email));
  if (!hashes.length) return null;

  const RANK = ['free', 'starter', 'pro', 'enterprise'];
  let best = null;
  for (const hash of hashes) {
    const record = await get(kvKeyForHash(hash));
    if (!record || record.status === 'revoked') continue;
    const tier = TIERS[record.tier] ? record.tier : 'free';
    if (!TIERS[tier].mcp) continue; // free is website-only; it does not open MCP
    if (best === null || RANK.indexOf(tier) > RANK.indexOf(best)) best = tier;
  }
  return best;
}
