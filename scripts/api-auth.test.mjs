/**
 * Unit checks for API key auth — chiefly the first-party matcher, which is the
 * one piece that can black out the live dashboard if it gets this wrong.
 * Run: node scripts/api-auth.test.mjs
 */
import assert from 'node:assert/strict';
import {
  TIERS,
  isFirstPartyHost,
  isFirstPartyRequest,
  extractKey,
  looksLikeKey,
  hashKey,
  usagePeriod,
  kvKeyForUsage,
  applyAuthHeaders,
  shadowBucketKey,
  shadowPathSlug,
  shadowClientFamily,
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

/* ---------- tier table matches the pricing spec ---------- */

// Guards against the table drifting from PetrolPrice-API-Pricing-Spec.md v2.0.
assert.deepEqual(Object.keys(TIERS), ['free', 'starter', 'pro', 'enterprise']);
assert.equal(TIERS.free.monthlyRequests, 1_000);
assert.equal(TIERS.starter.monthlyRequests, 50_000);
assert.equal(TIERS.pro.monthlyRequests, 200_000);
assert.equal(TIERS.enterprise.monthlyRequests, Number.POSITIVE_INFINITY);

// MCP is now the free evaluation path; paid tiers add API keys, deeper history and rights.
assert.equal(TIERS.free.mcp, true, 'Free includes MCP');
assert.equal(TIERS.starter.mcp, true);
assert.equal(TIERS.pro.mcp, true);
assert.equal(TIERS.enterprise.mcp, true);

// History depth is the main upgrade lever — drift here is a customer-facing bug.
// Measured live 2026-08-23: 194/196 markets have >=3y, 192/196 have >=10y, so
// Starter's 3 years is a real fraction of Pro's archive on essentially every market.
assert.equal(TIERS.free.historyDays, 365); // 1 year
assert.equal(TIERS.starter.historyDays, 1_095); // 3 years
assert.equal(TIERS.pro.historyDays, 3_650); // ~10 years = the full archive
assert.equal(TIERS.enterprise.historyDays, Number.POSITIVE_INFINITY);
assert.ok(TIERS.pro.historyDays > TIERS.starter.historyDays * 3, 'Pro must be worth the step up');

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
});

/* ---------- keyed paths, with KV explicitly controlled ----------
 * These must not inherit ambient KV credentials. Vercel injects
 * KV_REST_API_* at build time but a laptop usually has none, so a test that
 * reads whatever happens to be in the environment passes in one place and
 * fails in the other. Every case below sets the environment it needs.
 */

const withKvEnv = async (url, token, fn) => {
  const prevUrl = process.env.KV_REST_API_URL;
  const prevToken = process.env.KV_REST_API_TOKEN;
  const prevUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  // kv-rest falls back to the UPSTASH_* pair, so both must be cleared.
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url === null) delete process.env.KV_REST_API_URL;
  else process.env.KV_REST_API_URL = url;
  if (token === null) delete process.env.KV_REST_API_TOKEN;
  else process.env.KV_REST_API_TOKEN = token;
  const restore = (name, value) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  try {
    return await fn();
  } finally {
    restore('KV_REST_API_URL', prevUrl);
    restore('KV_REST_API_TOKEN', prevToken);
    restore('UPSTASH_REDIS_REST_URL', prevUpstashUrl);
    restore('UPSTASH_REDIS_REST_TOKEN', prevUpstashToken);
  }
};

/** Stub Upstash REST: `reply(cmd)` returns whatever `result` the command yields. */
const withStubbedKv = async (reply, fn) => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (_url, init) => {
    const cmd = JSON.parse(init.body);
    calls.push(cmd);
    return { ok: true, json: async () => ({ result: reply(cmd) }) };
  };
  try {
    return await fn(calls);
  } finally {
    globalThis.fetch = realFetch;
  }
};

const ACCOUNT = { customerId: 'cus_test01', email: 'a@b.com', tier: 'pro', status: 'active' };
const { sha256: oauthSha256 } = await import('../api/_lib/oauth-store.mjs');

// KV credentials absent → fail OPEN. A paying customer must never be blocked
// because our own cache layer is down.
await withEnforcement('true', () => withKvEnv(null, null, async () => {
  const degraded = await authenticateRequest(reqWith({ 'x-api-key': KEY }));
  assert.equal(degraded.response, undefined, 'must fail open when KV is unavailable');
  assert.equal(degraded.mode, 'keyed-degraded');
  assert.equal(degraded.cacheable, false, 'a keyed response is never shared-cacheable');
}));

// KV up, key unknown → rejected.
await withEnforcement('true', () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  (cmd) => (cmd[0] === 'GET' ? null : 1),
  async () => {
    const unknown = await authenticateRequest(reqWith({ 'x-api-key': KEY }));
    assert.ok(unknown.response, 'an unknown key must be rejected when KV is up');
    assert.equal(unknown.response.status, 401);
    assert.equal((await unknown.response.clone().json()).error, 'invalid_api_key');
  },
)));

// KV up, key valid, within quota → served, metered, never shared-cached.
await withEnforcement('true', () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  (cmd) => (cmd[0] === 'GET' ? JSON.stringify(ACCOUNT) : 12),
  async (calls) => {
    const ok = await authenticateRequest(reqWith({ 'x-api-key': KEY }));
    assert.equal(ok.response, undefined);
    assert.equal(ok.mode, 'keyed');
    assert.equal(ok.cacheable, false);
    assert.equal(ok.headers['X-PetrolPrice-Tier'], 'pro');
    assert.equal(ok.headers['X-RateLimit-Limit'], '200000');
    assert.equal(ok.headers['X-RateLimit-Remaining'], String(200000 - 12));
    assert.ok(calls.some((c) => c[0] === 'INCR'), 'usage must be counted');
  },
)));

// OAuth bearer tokens are what Claude/ChatGPT receive after sign-in; they carry a tier
// but are not API keys, so they are authenticated without monthly API metering.
await withEnforcement('true', () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  (cmd) => {
    if (cmd[0] !== 'GET') return null;
    return JSON.stringify({
      kind: 'access',
      email: 'free@example.com',
      tier: 'free',
      expiresAt: Date.now() + 60_000,
    });
  },
  async (calls) => {
    const token = 'ppx_at_' + 'o'.repeat(43);
    const ok = await authenticateRequest(reqWith({ authorization: `Bearer ${token}` }));
    assert.equal(ok.response, undefined);
    assert.equal(ok.mode, 'oauth');
    assert.equal(ok.cacheable, false, 'OAuth-backed MCP calls must not be shared-cacheable');
    assert.equal(ok.headers['X-PetrolPrice-Tier'], 'free');
    assert.deepEqual(calls, [['GET', `oauthtok:${await oauthSha256(token)}`]]);
  },
)));

// KV up, key valid, over quota → 429 when enforced.
await withEnforcement('true', () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  (cmd) => (cmd[0] === 'GET' ? JSON.stringify(ACCOUNT) : 200_001),
  async () => {
    const over = await authenticateRequest(reqWith({ 'x-api-key': KEY }));
    assert.ok(over.response, 'over-quota must be rejected when enforced');
    assert.equal(over.response.status, 429);
    assert.equal(over.response.headers.get('X-RateLimit-Remaining'), '0');
    assert.equal((await over.response.clone().json()).error, 'quota_exceeded');
  },
)));

// Same over-quota request, enforcement off → served, flagged only.
await withEnforcement(undefined, () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  (cmd) => (cmd[0] === 'GET' ? JSON.stringify(ACCOUNT) : 200_001),
  async () => {
    const over = await authenticateRequest(reqWith({ 'x-api-key': KEY }));
    assert.equal(over.response, undefined, 'shadow mode must not throttle');
    assert.equal(over.headers['X-PetrolPrice-Auth'], 'would-throttle');
  },
)));

// A revoked key is rejected even though the record still exists.
await withEnforcement('true', () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  (cmd) => (cmd[0] === 'GET' ? JSON.stringify({ ...ACCOUNT, status: 'revoked' }) : 1),
  async () => {
    const revoked = await authenticateRequest(reqWith({ 'x-api-key': KEY }));
    assert.ok(revoked.response, 'revoked keys must be rejected');
    assert.equal(revoked.response.status, 401);
  },
)));

// A counter failure must not look like "over quota".
await withEnforcement('true', () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  (cmd) => (cmd[0] === 'GET' ? JSON.stringify(ACCOUNT) : null),
  async () => {
    const counterDown = await authenticateRequest(reqWith({ 'x-api-key': KEY }));
    assert.equal(counterDown.response, undefined, 'a broken counter must not block a valid key');
    assert.equal(counterDown.mode, 'keyed');
  },
)));

/* ---------- shadow-mode counters ---------- */

/**
 * `shadowBucketKey` defaults its env argument to `process.env.VERCEL_ENV`,
 * which is unset here but is `preview` inside a Vercel build. Asserting the
 * default without pinning the variable passes locally and fails the deploy —
 * the same trap as the earlier "test read ambient KV env" build break.
 */
const withVercelEnv = (value, fn) => {
  const prev = process.env.VERCEL_ENV;
  if (value === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = value;
  try {
    fn();
  } finally {
    if (prev === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prev;
  }
};

// Buckets are one UTC day each, so a report can address them by date.
withVercelEnv(undefined, () => {
  assert.equal(shadowBucketKey(new Date('2026-07-22T23:59:59Z')), 'apishadow:2026-07-22');
  assert.equal(shadowBucketKey(new Date('2026-07-23T00:00:01Z')), 'apishadow:2026-07-23');
});

// Production writes the unprefixed bucket even when the variable is set.
withVercelEnv('production', () => {
  assert.equal(shadowBucketKey(new Date('2026-07-22T12:00:00Z')), 'apishadow:2026-07-22');
});

// Staging shares production's KV, so preview traffic must not land in the
// numbers the enforcement decision is read from.
withVercelEnv('preview', () => {
  assert.equal(shadowBucketKey(new Date('2026-07-22T12:00:00Z')), 'apishadow:preview:2026-07-22');
});

// An explicit argument wins over whatever the environment happens to be.
// Note `undefined` is not such an argument — it triggers the default parameter
// and so reads VERCEL_ENV like an omitted one. `null` is the way to say "no env".
const day = new Date('2026-07-22T12:00:00Z');
withVercelEnv('preview', () => {
  assert.equal(shadowBucketKey(day, 'production'), 'apishadow:2026-07-22');
  assert.equal(shadowBucketKey(day, null), 'apishadow:2026-07-22');
  assert.equal(shadowBucketKey(day, undefined), 'apishadow:preview:2026-07-22');
});

// Path slugs are a closed set — a day's hash must stay countably small.
assert.equal(shadowPathSlug('/api/v1/prices'), 'prices');
assert.equal(shadowPathSlug('/api/v1/prices?country=SG'), 'prices');
assert.equal(shadowPathSlug('/api/v1/brent'), 'brent');
assert.equal(shadowPathSlug('/api/v1/countries'), 'other');
assert.equal(shadowPathSlug(undefined), 'other');

// Client families. A crawler that also claims Mozilla is still a crawler —
// this ordering is what makes the "would enforcement hurt anyone" answer real.
assert.equal(shadowClientFamily('Mozilla/5.0 (compatible; Googlebot/2.1)'), 'bot');
// Our own probe must not read as a customer, or the report never clears us to enforce.
assert.equal(shadowClientFamily('petrolprice-sre-probe/1 (+https://petrolprice.xyz)'), 'self');
assert.equal(shadowClientFamily('curl/8.4.0'), 'cli');
assert.equal(shadowClientFamily('python-requests/2.31.0'), 'library');
assert.equal(shadowClientFamily('axios/1.6.2'), 'library');
assert.equal(shadowClientFamily('Mozilla/5.0 (Macintosh) AppleWebKit Chrome/120 Safari/537'), 'browser');
assert.equal(shadowClientFamily(''), 'none');
assert.equal(shadowClientFamily(null), 'none');

// An unkeyed request in shadow mode is served, flagged, and counted.
await withEnforcement(undefined, () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  () => 1,
  async (calls) => {
    const anon = await authenticateRequest(
      new Request('https://petrolprice.xyz/api/v1/prices', { headers: { 'user-agent': 'curl/8.4.0' } }),
    );
    assert.equal(anon.response, undefined, 'shadow mode must still serve');
    assert.equal(anon.headers['X-PetrolPrice-Auth'], 'would-reject');
    const incr = calls.find((c) => c[0] === 'HINCRBY');
    assert.ok(incr, 'a shadow event must be counted');
    assert.equal(incr[1], shadowBucketKey());
    assert.equal(incr[2], 'no-key|prices|cli');
  },
)));

// First-party traffic is not a shadow event and must never be counted.
await withEnforcement(undefined, () => withKvEnv('https://kv.test', 'tok', () => withStubbedKv(
  () => 1,
  async (calls) => {
    await authenticateRequest(reqWith({ origin: 'https://app.petrolprice.xyz' }));
    assert.equal(calls.length, 0, 'first-party requests must not touch KV');
  },
)));

// A counter failure must never break the request it was counting.
await withEnforcement(undefined, () => withKvEnv('https://kv.test', 'tok', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('KV exploded');
  };
  try {
    const anon = await authenticateRequest(reqWith({}));
    assert.equal(anon.response, undefined, 'a dead counter must not block a served request');
    assert.equal(anon.headers['X-PetrolPrice-Auth'], 'would-reject');
  } finally {
    globalThis.fetch = realFetch;
  }
}));

console.log('api-auth: all checks passed');
