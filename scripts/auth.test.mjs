/**
 * Session, OAuth and account-flow checks. The session token is the security
 * boundary for /account: a forgeable token would hand out key rotation for
 * any email. Hermetic — sets every env var it reads, stubs KV in memory.
 * Run: node scripts/auth.test.mjs
 */
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'test_secret_1';

const {
  signToken, verifyToken, sessionFromRequest,
  sessionSetCookie, sessionClearCookie, sessionReady,
} = await import('../api/_lib/session.js');

/* ---------- token roundtrip and forgery ---------- */

const tok = await signToken({ email: 'a@b.com', via: 'google' });
const body = await verifyToken(tok);
assert.equal(body.email, 'a@b.com');
assert.equal(body.via, 'google');
assert.ok(body.exp > Date.now() / 1000, 'expiry is in the future');

// Tampering with the payload invalidates the signature.
const [p, mac] = tok.split('.');
const flipped = (p[1] === 'A' ? 'B' : 'A');
assert.equal(await verifyToken(p.slice(0, 1) + flipped + p.slice(2) + '.' + mac), null, 'tampered payload must fail');

// A signature from a different secret never verifies.
const foreign = await signToken({ email: 'a@b.com' }, { secret: 'other_secret' });
assert.equal(await verifyToken(foreign), null, 'wrong-secret token must fail');
assert.equal((await verifyToken(foreign, { secret: 'other_secret' })).email, 'a@b.com');

// Expired tokens fail closed.
const stale = await signToken({ email: 'a@b.com' }, { ttlSeconds: -10 });
assert.equal(await verifyToken(stale), null, 'expired token must fail');

// Garbage fails without throwing.
assert.equal(await verifyToken('nonsense'), null);
assert.equal(await verifyToken('a.b'), null);
assert.equal(await verifyToken(null), null);
assert.equal(await verifyToken(tok, { secret: '' }), null, 'no secret must never verify');

/* ---------- cookie handling ---------- */

const reqWithCookie = (cookie) => new Request('https://petrolprice.xyz/account', { headers: cookie ? { cookie } : {} });

assert.equal((await sessionFromRequest(reqWithCookie(`other=1; pp_session=${tok}; x=2`))).email, 'a@b.com');
assert.equal(await sessionFromRequest(reqWithCookie('pp_session=forged')), null);
assert.equal(await sessionFromRequest(reqWithCookie(null)), null);

// A token without an email claim is not a session.
const noEmail = await signToken({ role: 'x' });
assert.equal(await sessionFromRequest(reqWithCookie(`pp_session=${noEmail}`)), null);

for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) {
  assert.ok(sessionSetCookie('t').includes(flag), `set-cookie carries ${flag}`);
}
assert.ok(sessionClearCookie().includes('Max-Age=0'));
assert.equal(sessionReady(), true);

/* ---------- oauth: state, urls, callback allowlist ---------- */

process.env.GOOGLE_CLIENT_ID = 'gid';
process.env.GOOGLE_CLIENT_SECRET = 'gsec';
delete process.env.GITHUB_CLIENT_ID;
delete process.env.GITHUB_CLIENT_SECRET;

const oauth = await import('../api/_lib/oauth.js');

assert.deepEqual(oauth.configuredProviders(), ['google'], 'only env-configured providers appear');
assert.equal(oauth.providerReady('github'), false);
assert.equal(oauth.providerReady('nonsense'), false);

const state = await oauth.signState('google');
assert.equal(await oauth.verifyState(state), 'google');
assert.equal(await oauth.verifyState(tok), null, 'a session token must not pass as oauth state');
assert.equal(await oauth.verifyState('garbage'), null);

const u = new URL(oauth.authorizeUrl('google', state, 'https://petrolprice.xyz/api/auth/callback'));
assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
assert.equal(u.searchParams.get('client_id'), 'gid');
assert.equal(u.searchParams.get('response_type'), 'code');
assert.equal(u.searchParams.get('state'), state);

// The callback host is allowlisted — a spoofed Host header cannot become a
// redirect target for the OAuth code.
const hostReq = (host) => new Request('https://x/', { headers: { host } });
assert.equal(oauth.callbackUrl(hostReq('staging.petrolprice.xyz')), 'https://staging.petrolprice.xyz/api/auth/callback');
assert.equal(oauth.callbackUrl(hostReq('petrolprice.xyz')), 'https://petrolprice.xyz/api/auth/callback');
assert.equal(oauth.callbackUrl(hostReq('evil.com')), 'https://petrolprice.xyz/api/auth/callback');
assert.equal(oauth.callbackUrl(hostReq('')), 'https://petrolprice.xyz/api/auth/callback');

/* ---------- account flow against in-memory KV ---------- */

const store = new Map();
const sets = new Map();
const realFetch = globalThis.fetch;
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

// Mixed-case email lands in a lowercased index — OAuth and Stripe emails meet.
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
