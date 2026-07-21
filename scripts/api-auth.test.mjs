/**
 * Unit checks for API key auth — chiefly the first-party matcher, which is the
 * one piece that can black out the live dashboard if it gets this wrong.
 * Run: node scripts/api-auth.test.mjs
 */
import assert from 'node:assert/strict';
import {
  isFirstPartyHost,
  isFirstPartyRequest,
  extractKey,
  looksLikeKey,
  hashKey,
  usagePeriod,
  kvKeyForUsage,
  applyAuthHeaders,
} from '../api/_lib/api-auth.js';

/* ---------- hosts that must be treated as our own ---------- */

for (const host of [
  'petrolprice.xyz',
  'www.petrolprice.xyz',
  'app.petrolprice.xyz',
  'staging.petrolprice.xyz',
  'app.staging.petrolprice.xyz',
  'petrol-price-xyz.vercel.app',
  'localhost',
  '127.0.0.1',
]) {
  assert.equal(isFirstPartyHost(host), true, `expected first-party: ${host}`);
}

// Case and whitespace must not matter — headers are not normalised for us.
assert.equal(isFirstPartyHost('APP.PetrolPrice.XYZ'), true);
assert.equal(isFirstPartyHost('  petrolprice.xyz  '), true);

// Vercel preview deploys of the live project.
assert.equal(isFirstPartyHost('petrol-price-xyz-git-staging-aarons-projects-fa2bb094.vercel.app'), true);
assert.equal(isFirstPartyHost('petrol-price-xyz-abc123.vercel.app'), true);

/* ---------- lookalikes that must NOT pass ---------- */

for (const host of [
  'evil-petrolprice.xyz',
  'petrolprice.xyz.attacker.com',
  'notpetrolprice.xyz',
  'petrolprice.com',
  'petrolpricexyz.vercel.app',
  'petrolprice-xyz.vercel.app', // the dud project, not the live one
  'evil.app',
  '',
  null,
  undefined,
]) {
  assert.equal(isFirstPartyHost(host), false, `expected NOT first-party: ${host}`);
}

/* ---------- request-level classification ---------- */

const reqWith = (headers) => new Request('https://petrolprice.xyz/api/v1/prices', { headers });

// Origin is authoritative.
assert.equal(isFirstPartyRequest(reqWith({ origin: 'https://app.petrolprice.xyz' })), true);
assert.equal(isFirstPartyRequest(reqWith({ origin: 'https://evil.com' })), false);

// An opaque origin (sandboxed iframe, file://) is not ours.
assert.equal(isFirstPartyRequest(reqWith({ origin: 'null' })), false);

// Referer is the fallback for same-origin GETs with no Origin.
assert.equal(isFirstPartyRequest(reqWith({ referer: 'https://petrolprice.xyz/compare' })), true);
assert.equal(isFirstPartyRequest(reqWith({ referer: 'https://evil.com/steal' })), false);

// Origin wins over Referer when both are present and disagree.
assert.equal(
  isFirstPartyRequest(reqWith({ origin: 'https://evil.com', referer: 'https://petrolprice.xyz/' })),
  false,
  'a forged Referer must not rescue a foreign Origin',
);

// Server-to-server: neither header. This is the metered path.
assert.equal(isFirstPartyRequest(reqWith({})), false);

/* ---------- key extraction ---------- */

const KEY = 'pp_live_abcdefghijklmnopqrstuvwx';

assert.equal(extractKey(reqWith({ 'x-api-key': KEY })), KEY);
assert.equal(extractKey(reqWith({ authorization: `Bearer ${KEY}` })), KEY);
assert.equal(extractKey(reqWith({ authorization: `bearer ${KEY}` })), KEY, 'scheme is case-insensitive');
assert.equal(extractKey(reqWith({ 'x-api-key': `  ${KEY}  ` })), KEY, 'surrounding whitespace trimmed');
assert.equal(extractKey(reqWith({})), null);
assert.equal(extractKey(reqWith({ authorization: 'Basic zzz' })), null, 'non-Bearer schemes ignored');

assert.equal(looksLikeKey(KEY), true);
assert.equal(looksLikeKey('pp_live_short'), false);
assert.equal(looksLikeKey('sk_live_abcdefghijklmnopqrstuvwx'), false);
assert.equal(looksLikeKey(''), false);
assert.equal(looksLikeKey(null), false);

/* ---------- hashing is stable and irreversible-shaped ---------- */

const h1 = await hashKey(KEY);
const h2 = await hashKey(KEY);
assert.equal(h1, h2, 'same key must hash identically across calls');
assert.equal(h1.length, 64, 'SHA-256 hex is 64 chars');
assert.match(h1, /^[0-9a-f]{64}$/);
assert.notEqual(await hashKey(`${KEY}z`), h1, 'different keys must not collide');

/* ---------- usage window ---------- */

assert.equal(usagePeriod(new Date('2026-07-21T13:00:00Z')), '2026-07');
assert.equal(usagePeriod(new Date('2026-01-01T00:00:00Z')), '2026-01');
assert.equal(usagePeriod(new Date('2026-12-31T23:59:59Z')), '2026-12');
// UTC, not local — a Jan 1 09:00 +08 request still belongs to the UTC month.
assert.equal(usagePeriod(new Date('2026-01-01T00:30:00Z')), '2026-01');
assert.equal(kvKeyForUsage('cus_42', '2026-07'), 'apiusage:cus_42:2026-07');

/* ---------- cache downgrade ---------- */

const publicCache = { 'Cache-Control': 'public, s-maxage=10800', 'X-PetrolPrice-Api': 'v1' };

assert.equal(
  applyAuthHeaders(publicCache, { cacheable: true, headers: { 'X-PetrolPrice-Auth': 'first-party' } })['Cache-Control'],
  'public, s-maxage=10800',
  'first-party responses keep the shared CDN cache',
);

assert.equal(
  applyAuthHeaders(publicCache, { cacheable: false, headers: { 'X-PetrolPrice-Auth': 'keyed' } })['Cache-Control'],
  'private, no-store',
  'keyed responses must never enter a shared cache',
);

assert.equal(
  applyAuthHeaders(publicCache, { cacheable: false, headers: {} })['X-PetrolPrice-Api'],
  'v1',
  'unrelated headers survive the merge',
);

/* ---------- end-to-end decisions, enforcement off and on ---------- */

const { authenticateRequest } = await import('../api/_lib/api-auth.js');

const withEnforcement = async (value, fn) => {
  const prev = process.env.PPX_API_KEYS_ENFORCED;
  if (value === undefined) delete process.env.PPX_API_KEYS_ENFORCED;
  else process.env.PPX_API_KEYS_ENFORCED = value;
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete process.env.PPX_API_KEYS_ENFORCED;
    else process.env.PPX_API_KEYS_ENFORCED = prev;
  }
};

// Enforcement OFF — the shipped default. Nothing may be rejected, and the
// site's public cache behaviour must be byte-identical to today.
await withEnforcement(undefined, async () => {
  const anon = await authenticateRequest(reqWith({}));
  assert.equal(anon.response, undefined, 'shadow mode must never reject');
  assert.equal(anon.cacheable, true, 'shadow mode must keep responses cacheable');
  assert.equal(anon.headers['X-PetrolPrice-Auth'], 'would-reject');

  const firstParty = await authenticateRequest(reqWith({ origin: 'https://app.petrolprice.xyz' }));
  assert.equal(firstParty.mode, 'first-party');
  assert.equal(firstParty.cacheable, true);
});

// Enforcement ON.
await withEnforcement('true', async () => {
  // The dashboard keeps working — this is the assertion that matters most.
  const firstParty = await authenticateRequest(reqWith({ origin: 'https://app.petrolprice.xyz' }));
  assert.equal(firstParty.response, undefined, 'first-party must never be rejected');
  assert.equal(firstParty.mode, 'first-party');
  assert.equal(firstParty.cacheable, true, 'first-party must stay CDN-cacheable');

  const referredOnly = await authenticateRequest(reqWith({ referer: 'https://petrolprice.xyz/compare' }));
  assert.equal(referredOnly.response, undefined);

  // Anonymous server-to-server is rejected with a usable error.
  const anon = await authenticateRequest(reqWith({}));
  assert.ok(anon.response, 'anonymous must be rejected when enforced');
  assert.equal(anon.response.status, 401);
  assert.equal(anon.response.headers.get('Cache-Control'), 'private, no-store');
  const body = await anon.response.clone().json();
  assert.equal(body.error, 'missing_api_key');
  assert.match(body.message, /X-API-Key/);

  // A malformed key is rejected before any KV lookup.
  const bad = await authenticateRequest(reqWith({ 'x-api-key': 'not-a-key' }));
  assert.equal(bad.response.status, 401);
  assert.equal((await bad.response.clone().json()).error, 'invalid_api_key');

  // KV unreachable (as in this test env) + a well-formed key → fail OPEN.
  // A paying customer must never be blocked by our own cache layer being down.
  const degraded = await authenticateRequest(reqWith({ 'x-api-key': KEY }));
  assert.equal(degraded.response, undefined, 'must fail open when KV is unavailable');
  assert.equal(degraded.mode, 'keyed-degraded');
  assert.equal(degraded.cacheable, false, 'a keyed response is never shared-cacheable');
});

console.log('api-auth: all checks passed');
