/**
 * Supabase identity + account-flow checks. `userFromRequest` is the security
 * boundary for /account: whatever it returns gets key listing and rotation
 * for that email. Hermetic — sets every env var it reads, stubs all fetches.
 * Run: node scripts/auth.test.mjs
 */
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://proj.supabase.co';
process.env.SUPABASE_ANON_KEY = 'anon_test_key';

const { supabaseReady, supabaseConfig, userFromRequest } = await import('../api/_lib/supabase-auth.js');

/* ---------- config ---------- */

assert.equal(supabaseReady(), true);
assert.deepEqual(supabaseConfig(), { url: 'https://proj.supabase.co', anonKey: 'anon_test_key' });

// Trailing slash on the project URL must not produce `//auth/v1/user`.
process.env.SUPABASE_URL = 'https://proj.supabase.co/';
assert.equal(supabaseConfig().url, 'https://proj.supabase.co');
process.env.SUPABASE_URL = 'https://proj.supabase.co';

/* ---------- token verification via /auth/v1/user ---------- */

const realFetch = globalThis.fetch;
const calls = [];

/** Stub Supabase: verifies the exact endpoint and headers our lib must send. */
function stubSupabase(status, body) {
  calls.length = 0;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: (init && init.headers) || {} });
    return { ok: status === 200, status, json: async () => body };
  };
}

const reqWithBearer = (token) =>
  new Request('https://petrolprice.xyz/api/account/me', {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

// Valid token → user, email lowercased so it meets the apiemail index.
stubSupabase(200, { id: 'uuid-1', email: 'Buyer@Example.com', aud: 'authenticated' });
const user = await userFromRequest(reqWithBearer('jwt_abc'));
assert.deepEqual(user, { email: 'buyer@example.com', id: 'uuid-1' });
assert.equal(calls.length, 1);
assert.equal(calls[0].url, 'https://proj.supabase.co/auth/v1/user');
assert.equal(calls[0].headers.apikey, 'anon_test_key', 'anon key must ride along');
assert.equal(calls[0].headers.Authorization, 'Bearer jwt_abc', 'user token must be forwarded');

// Supabase rejects the token → signed out, not an error.
stubSupabase(401, { message: 'invalid JWT' });
assert.equal(await userFromRequest(reqWithBearer('jwt_bad')), null);

// A user record without an email must not become a session.
stubSupabase(200, { id: 'uuid-2' });
assert.equal(await userFromRequest(reqWithBearer('jwt_no_email')), null);

// No Authorization header → null with zero upstream calls.
stubSupabase(200, { id: 'x', email: 'x@y.z' });
assert.equal(await userFromRequest(reqWithBearer(null)), null);
assert.equal(calls.length, 0, 'must not call Supabase without a token');

// Non-Bearer schemes are ignored.
assert.equal(
  await userFromRequest(new Request('https://x', { headers: { authorization: 'Basic zzz' } })),
  null,
);
assert.equal(calls.length, 0);

// Supabase unreachable → fail closed to signed-out, never a throw.
globalThis.fetch = async () => { throw new Error('network down'); };
assert.equal(await userFromRequest(reqWithBearer('jwt_abc')), null);

// Unconfigured env → not ready, and no verification possible.
delete process.env.SUPABASE_URL;
assert.equal(supabaseReady(), false);
assert.equal(await userFromRequest(reqWithBearer('jwt_abc')), null);
process.env.SUPABASE_URL = 'https://proj.supabase.co';

globalThis.fetch = realFetch;

/* ---------- account flow against in-memory KV ---------- */

const store = new Map();
const sets = new Map();
globalThis.fetch = async (_url, init) => {
  const [cmd, key, value] = JSON.parse(init.body);
  let result = null;
  if (cmd === 'GET') result = store.has(key) ? store.get(key) : null;
  else if (cmd === 'SET') { store.set(key, value); result = 'OK'; }
  else if (cmd === 'DEL') { store.delete(key); result = 1; }
  else if (cmd === 'SADD') { if (!sets.has(key)) sets.set(key, new Set()); sets.get(key).add(value); result = 1; }
  else if (cmd === 'SREM') { sets.get(key)?.delete(value); result = 1; }
  else if (cmd === 'SMEMBERS') result = [...(sets.get(key) || [])];
  else if (cmd === 'INCR') { const n = Number(store.get(key) || 0) + 1; store.set(key, String(n)); result = n; }
  else if (cmd === 'EXPIRE') result = 1;
  return { ok: true, json: async () => ({ result }) };
};

process.env.KV_REST_API_URL = 'https://kv.test';
process.env.KV_REST_API_TOKEN = 'tok';
process.env.PPX_API_KEYS_ENFORCED = 'true';

const { mintKey, revokeByHash, emailIndexKey, linkSubscription, findHashBySubscription } =
  await import('../api/_lib/api-keys.js');
const { authenticateRequest } = await import('../api/_lib/api-auth.js');
const { kvSMembers } = await import('../api/_lib/kv-rest.js');

const keyedReq = (key) =>
  new Request('https://petrolprice.xyz/api/v1/prices', { headers: { 'x-api-key': key } });

// Mixed-case email lands in a lowercased index — a Supabase Google email and
// a Stripe checkout email meet regardless of how either was typed.
const first = await mintKey({ email: 'Buyer@Example.com', tier: 'developer', stripeSubscriptionId: 'sub_9' });
await linkSubscription('sub_9', first.hash);
assert.deepEqual(await kvSMembers(emailIndexKey('buyer@example.com')), [first.hash]);
assert.deepEqual(await kvSMembers(emailIndexKey('BUYER@EXAMPLE.COM')), [first.hash]);

// Burn two requests so rotation has usage to preserve.
assert.equal((await authenticateRequest(keyedReq(first.key))).mode, 'keyed');
const secondCall = await authenticateRequest(keyedReq(first.key));
assert.equal(secondCall.headers['X-RateLimit-Remaining'], String(50000 - 2));

// Rotate = mint with the same customerId, relink the subscription, revoke old.
const rotated = await mintKey({
  email: first.record.email,
  tier: first.record.tier,
  customerId: first.record.customerId,
  stripeSubscriptionId: 'sub_9',
});
await linkSubscription('sub_9', rotated.hash);
await revokeByHash(first.hash);

// Old key is dead, new key works — and the usage counter carried over, so
// rotation is not a quota reset.
const oldAuth = await authenticateRequest(keyedReq(first.key));
assert.ok(oldAuth.response, 'rotated-away key must be rejected');
assert.equal(oldAuth.response.status, 401);

const newAuth = await authenticateRequest(keyedReq(rotated.key));
assert.equal(newAuth.response, undefined, 'replacement key must authenticate');
assert.equal(newAuth.headers['X-RateLimit-Remaining'], String(50000 - 3), 'usage must survive rotation');

// The subscription now points at the replacement, and the email index holds
// exactly the live key.
assert.equal(await findHashBySubscription('sub_9'), rotated.hash);
assert.deepEqual(await kvSMembers(emailIndexKey('buyer@example.com')), [rotated.hash]);

globalThis.fetch = realFetch;

console.log('auth: all checks passed');
