/**
 * Tests for the MCP OAuth 2.1 authorization server.
 *
 * These are the checks where a mistake is a vulnerability rather than a bug, so they
 * assert the attacks, not just the happy path: redirect-URI substitution, code replay,
 * PKCE bypass, client substitution, and refresh-token reuse.
 *
 * Pure logic against an in-memory KV. No network, no live Supabase. Reads no ambient
 * env beyond the KV vars it sets itself (see CLAUDE.md — Vercel's build sets VERCEL_ENV
 * and the KV pair, and an env-defaulted assertion passes locally then fails the deploy).
 */
import assert from 'node:assert/strict';

const ok = (m) => console.log(`  ✓ ${m}`);

/* ---------- in-memory Upstash ---------- */
const store = new Map();
const sets = new Map();
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (typeof url !== 'string' || !url.startsWith('https://kv.test')) return realFetch(url, init);
  const [cmd, key, value] = JSON.parse(init.body);
  let result = null;
  if (cmd === 'GET') result = store.has(key) ? store.get(key) : null;
  else if (cmd === 'SET') { store.set(key, value); result = 'OK'; }
  else if (cmd === 'DEL') { store.delete(key); result = 1; }
  else if (cmd === 'SADD') { if (!sets.has(key)) sets.set(key, new Set()); sets.get(key).add(value); result = 1; }
  else if (cmd === 'SMEMBERS') result = [...(sets.get(key) || [])];
  else if (cmd === 'EXPIRE') result = 1;
  return { ok: true, json: async () => ({ result }) };
};
process.env.KV_REST_API_URL = 'https://kv.test';
process.env.KV_REST_API_TOKEN = 'tok';

const O = await import('../api/_lib/oauth-store.mjs');
const { TIERS, kvKeyForHash } = await import('../api/_lib/api-auth.js');
const { emailIndexKey } = await import('../api/_lib/api-keys.js');
const { kvGet, kvSet, kvSAdd, kvSMembers } = await import('../api/_lib/kv-rest.js');

/* ---------- redirect URI matching ---------- */

const reg = ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:8080/cb'];

assert.equal(O.redirectUriAllowed(reg, 'https://claude.ai/api/mcp/auth_callback'), true);
// The attack this exists to stop: a prefix match would accept both of these.
assert.equal(O.redirectUriAllowed(reg, 'https://claude.ai/api/mcp/auth_callback.evil.com/x'), false);
assert.equal(O.redirectUriAllowed(reg, 'https://claude.ai/api/mcp/auth_callback/../../evil'), false);
assert.equal(O.redirectUriAllowed(reg, 'https://claude.ai.evil.com/api/mcp/auth_callback'), false);
assert.equal(O.redirectUriAllowed(reg, 'https://evil.com/cb'), false);
ok('redirect_uri matches exactly — no prefix or suffix tricks');

// RFC 8252 §7.3: a native client cannot reserve a port in advance.
assert.equal(O.redirectUriAllowed(reg, 'http://localhost:59123/cb'), true);
assert.equal(O.redirectUriAllowed(reg, 'http://localhost:59123/other'), false, 'path still has to match');
assert.equal(O.redirectUriAllowed(reg, 'http://evil.com:8080/cb'), false);
ok('loopback may vary its port, nothing else');

assert.equal(O.isSafeRedirectUri('https://x.com/cb'), true);
assert.equal(O.isSafeRedirectUri('http://127.0.0.1:1/cb'), true);
assert.equal(O.isSafeRedirectUri('http://evil.com/cb'), false, 'plaintext http off-loopback');
assert.equal(O.isSafeRedirectUri('javascript:alert(1)'), false);
assert.equal(O.isSafeRedirectUri('data:text/html,x'), false);
assert.equal(O.isSafeRedirectUri('file:///etc/passwd'), false);
ok('only https, or http on loopback, may be registered');

/* ---------- PKCE ---------- */

const b64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const verifier = 'a'.repeat(64);
const challenge = b64url(
  await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
);

assert.equal(await O.verifyPkce(verifier, challenge), true);
assert.equal(await O.verifyPkce('b'.repeat(64), challenge), false, 'wrong verifier must fail');
assert.equal(await O.verifyPkce('', challenge), false);
assert.equal(await O.verifyPkce('short', challenge), false, 'a 5-char verifier is not a verifier');
assert.equal(await O.verifyPkce('a'.repeat(200), challenge), false, 'over the RFC max length');
// The verifier itself must never be accepted as its own challenge (the "plain" downgrade).
assert.equal(await O.verifyPkce(verifier, verifier), false);
ok('PKCE S256 verified; plain downgrade and bad verifiers rejected');

/* ---------- client registration ---------- */

const client = await O.registerClient({ redirectUris: reg, clientName: 'Claude' });
assert.match(client.client_id, /^ppx_client_/);
assert.equal(client.token_endpoint_auth_method, 'none', 'public client — PKCE is the auth');
assert.deepEqual(await O.getClient(client.client_id), client);
assert.equal(await O.getClient('ppx_client_nope'), null);
assert.equal(await O.getClient(null), null);
ok('dynamic client registration round-trips');

/* ---------- codes are single use ---------- */

const codePayload = {
  clientId: client.client_id,
  redirectUri: reg[0],
  codeChallenge: challenge,
  userId: 'u1',
  email: 'buyer@example.com',
  tier: 'pro',
};
const code = await O.issueCode(codePayload);
const first = await O.consumeCode(code);
assert.equal(first.email, 'buyer@example.com');
assert.equal(await O.consumeCode(code), null, 'a replayed code must find nothing');
ok('authorization codes are single-use');

// Nothing recoverable is stored in the clear.
const rawKeys = [...store.keys()];
assert.ok(rawKeys.some((k) => k.startsWith('oauthcode:')) === false, 'code entry deleted on consume');
const c2 = await O.issueCode(codePayload);
assert.ok(
  [...store.keys()].every((k) => !k.includes(c2)),
  'the code itself must never appear in a KV key — only its digest',
);
ok('codes are stored as digests, never in the clear');

/* ---------- tokens ---------- */

const tokens = await O.issueTokens({
  clientId: client.client_id,
  userId: 'u1',
  email: 'buyer@example.com',
  tier: 'pro',
  resource: O.RESOURCE,
});
assert.match(tokens.accessToken, /^ppx_at_/);
assert.match(tokens.refreshToken, /^ppx_rt_/);
assert.equal(tokens.expiresIn, O.ACCESS_TTL_SECONDS);

const read = await O.readAccessToken(tokens.accessToken);
assert.equal(read.tier, 'pro');
assert.equal(read.email, 'buyer@example.com');
assert.equal(await O.readAccessToken('ppx_at_nonsense'), null);
assert.equal(await O.readAccessToken(tokens.refreshToken), null, 'a refresh token is not an access token');
assert.equal(await O.readAccessToken('pp_live_' + 'x'.repeat(24)), null, 'an API key is not an OAuth token');
ok('access tokens validate; wrong token types are rejected');

assert.ok(
  [...store.keys()].every((k) => !k.includes(tokens.accessToken)),
  'the access token must never appear in a KV key',
);
ok('tokens are stored as digests, never in the clear');

/* ---------- refresh rotation ---------- */

const r1 = await O.consumeRefreshToken(tokens.refreshToken);
assert.equal(r1.tier, 'pro');
assert.equal(await O.consumeRefreshToken(tokens.refreshToken), null, 'refresh tokens rotate — no reuse');
ok('refresh tokens are single-use (rotation)');

/* ---------- entitlement ---------- */

const deps = { kvSMembers, kvGet, emailIndexKey, kvKeyForHash, TIERS };

assert.equal(await O.tierForEmail('nobody@example.com', deps), 'free', 'no keys → browse-only Free');

await kvSet(kvKeyForHash('h_free'), { tier: 'free', status: 'active' });
await kvSAdd(emailIndexKey('free@example.com'), 'h_free');
assert.equal(
  await O.tierForEmail('free@example.com', deps),
  'free',
  'Free remains browse-only for MCP',
);

await kvSet(kvKeyForHash('h_starter'), { tier: 'starter', status: 'active' });
await kvSet(kvKeyForHash('h_pro'), { tier: 'pro', status: 'active' });
await kvSAdd(emailIndexKey('both@example.com'), 'h_starter');
await kvSAdd(emailIndexKey('both@example.com'), 'h_pro');
assert.equal(await O.tierForEmail('both@example.com', deps), 'pro', 'best active plan wins');

await kvSet(kvKeyForHash('h_revoked'), { tier: 'pro', status: 'revoked' });
await kvSAdd(emailIndexKey('gone@example.com'), 'h_revoked');
assert.equal(await O.tierForEmail('gone@example.com', deps), 'free', 'revoked keys fall back to browse-only Free');
ok('entitlement: signed-in users are Free unless an active paid plan wins');

/* ---------- timing-safe compare ---------- */

assert.equal(O.timingSafeEqual('abc', 'abc'), true);
assert.equal(O.timingSafeEqual('abc', 'abd'), false);
assert.equal(O.timingSafeEqual('abc', 'ab'), false);
assert.equal(O.timingSafeEqual('', ''), true);
ok('constant-time compare behaves like equality');

globalThis.fetch = realFetch;
console.log('oauth: all checks passed');
