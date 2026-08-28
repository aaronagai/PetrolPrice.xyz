/**
 * Unit checks for the Stripe helper — chiefly webhook signature verification,
 * which is the security boundary: a forged webhook could mint a paid key.
 * Run: node scripts/stripe.test.mjs
 */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  encodeForm,
  parseSignatureHeader,
  verifyWebhookSignature,
  priceIdFor,
  tierForPriceId,
  PLANS,
} from '../api/_lib/stripe.js';

/* ---------- form encoding (Stripe's nested convention) ---------- */

assert.equal(encodeForm({ mode: 'subscription' }), 'mode=subscription');

assert.equal(
  encodeForm({ line_items: [{ price: 'price_123', quantity: 1 }] }),
  'line_items%5B0%5D%5Bprice%5D=price_123&line_items%5B0%5D%5Bquantity%5D=1',
);

assert.equal(
  decodeURIComponent(encodeForm({ metadata: { plan: 'pro' } })),
  'metadata[plan]=pro',
);

assert.equal(
  decodeURIComponent(encodeForm({ subscription_data: { metadata: { plan: 'starter' } } })),
  'subscription_data[metadata][plan]=starter',
);

// undefined/null are dropped, not sent as the string "undefined".
assert.equal(encodeForm({ a: 'x', b: undefined, c: null }), 'a=x');

// Values needing escaping must survive intact.
assert.equal(
  decodeURIComponent(encodeForm({ success_url: 'https://x.dev/ok?session_id={CHECKOUT_SESSION_ID}' })),
  'success_url=https://x.dev/ok?session_id={CHECKOUT_SESSION_ID}',
);

/* ---------- signature header parsing ---------- */

const parsed = parseSignatureHeader('t=1700000000,v1=abc123,v0=ignored');
assert.equal(parsed.timestamp, 1700000000);
assert.deepEqual(parsed.signatures, ['abc123']);

// Stripe may send several v1 candidates during secret rotation.
assert.deepEqual(parseSignatureHeader('t=1,v1=a,v1=b').signatures, ['a', 'b']);
assert.deepEqual(parseSignatureHeader('garbage').signatures, []);
assert.equal(parseSignatureHeader(null).timestamp, null);

/* ---------- signature verification ---------- */

const SECRET = 'whsec_test_secret';
const BODY = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });

const sign = (body, secret, ts) =>
  createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');

const now = Math.floor(Date.now() / 1000);

// Valid signature passes.
assert.equal(
  await verifyWebhookSignature(BODY, `t=${now},v1=${sign(BODY, SECRET, now)}`, SECRET),
  true,
  'a correctly signed payload must verify',
);

// Wrong secret fails — this is the forged-webhook case.
assert.equal(
  await verifyWebhookSignature(BODY, `t=${now},v1=${sign(BODY, 'whsec_wrong', now)}`, SECRET),
  false,
  'a signature made with the wrong secret must be rejected',
);

// Tampered body fails, even with an otherwise valid signature.
const tampered = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', extra: 'injected' });
assert.equal(
  await verifyWebhookSignature(tampered, `t=${now},v1=${sign(BODY, SECRET, now)}`, SECRET),
  false,
  'modifying the body after signing must invalidate it',
);

// Replay outside the tolerance window fails.
const old = now - 4000;
assert.equal(
  await verifyWebhookSignature(BODY, `t=${old},v1=${sign(BODY, SECRET, old)}`, SECRET),
  false,
  'a correctly signed but stale event must be rejected as a replay',
);

// ...but a fresh one inside the window passes.
const recent = now - 60;
assert.equal(
  await verifyWebhookSignature(BODY, `t=${recent},v1=${sign(BODY, SECRET, recent)}`, SECRET),
  true,
);

// Rotation: one good candidate among several is enough.
assert.equal(
  await verifyWebhookSignature(BODY, `t=${now},v1=deadbeef,v1=${sign(BODY, SECRET, now)}`, SECRET),
  true,
  'during secret rotation any matching v1 should verify',
);

// Malformed and missing inputs fail closed rather than throwing.
assert.equal(await verifyWebhookSignature(BODY, '', SECRET), false);
assert.equal(await verifyWebhookSignature(BODY, `t=${now},v1=zzzz`, SECRET), false, 'non-hex must not throw');
assert.equal(await verifyWebhookSignature(BODY, `t=${now},v1=${sign(BODY, SECRET, now)}`, ''), false,
  'no configured secret must never verify');
assert.equal(await verifyWebhookSignature(BODY, `v1=${sign(BODY, SECRET, now)}`, SECRET), false,
  'a missing timestamp must be rejected');

// A shorter-but-prefix-matching signature must not pass.
const good = sign(BODY, SECRET, now);
assert.equal(await verifyWebhookSignature(BODY, `t=${now},v1=${good.slice(0, 32)}`, SECRET), false);

/* ---------- plan → price mapping ---------- */

assert.deepEqual(Object.keys(PLANS), ['starter', 'pro']);

// Unconfigured env yields null rather than a broken checkout.
const savedEnv = { ...process.env };
for (const k of Object.keys(process.env)) if (k.startsWith('STRIPE_PRICE_')) delete process.env[k];

assert.equal(priceIdFor('pro', 'month'), null, 'missing price config must return null');
assert.equal(priceIdFor('nonsense', 'month'), null);

process.env.STRIPE_PRICE_PRO_V2_MONTH = 'price_pro_m';
process.env.STRIPE_PRICE_PRO_V2_YEAR = 'price_pro_y';
assert.equal(priceIdFor('pro', 'month'), 'price_pro_m');
assert.equal(priceIdFor('pro', 'year'), 'price_pro_y');
// Anything that is not "year" is treated as monthly by the handler.
assert.equal(priceIdFor('pro', 'weekly'), 'price_pro_m');

assert.equal(tierForPriceId('price_pro_y'), 'pro', 'annual price must map back to its tier');
assert.equal(tierForPriceId('price_unknown'), null);
assert.equal(tierForPriceId(null), null);

// Regression guard for the 2026-08-23 mispricing: Pro's env vars were reused across a
// reprice, so the old $99/$950 ids stayed live and checkout billed the old amount while the
// page showed the new one. A retired name must resolve to nothing, not to a stale price.
process.env.STRIPE_PRICE_PRO_MONTH = 'price_the_old_99_dollar_one';
process.env.STRIPE_PRICE_PRO_YEAR = 'price_the_old_950_dollar_one';
delete process.env.STRIPE_PRICE_PRO_V2_MONTH;
delete process.env.STRIPE_PRICE_PRO_V2_YEAR;
assert.equal(priceIdFor('pro', 'month'), null, 'a retired env var name must not resolve a price');
assert.equal(priceIdFor('pro', 'year'), null, 'a retired env var name must not resolve a price');
assert.equal(tierForPriceId('price_the_old_99_dollar_one'), null, 'old price ids must map to no tier');

process.env = savedEnv;

/* ---------- mint → authenticate, end to end ----------
 * The loop that actually matters: a key minted by the Stripe webhook must
 * authenticate against the live auth layer at the tier that was purchased.
 * A mismatch here (hash algorithm, key name, record shape) would mean every
 * paying customer receives a key that does not work.
 */

// In-memory Upstash stand-in so nothing touches a real store.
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

const { mintKey, claimRevealedKey, stashKeyForReveal, setTier, downgradeToFree } =
  await import('../api/_lib/api-keys.js');
const { authenticateRequest } = await import('../api/_lib/api-auth.js');

const minted = await mintKey({ email: 'buyer@example.com', tier: 'starter', stripeSubscriptionId: 'sub_1' });

assert.match(minted.key, /^pp_live_[A-Za-z0-9]{24}$/, 'minted key must match the documented shape');
assert.equal(minted.record.tier, 'starter');
assert.equal(minted.record.status, 'active');
assert.equal(minted.record.last4, minted.key.slice(-4));

// The purchased key authenticates, at the purchased tier.
const authed = await authenticateRequest(
  new Request('https://petrolprice.xyz/api/v1/prices', { headers: { 'x-api-key': minted.key } }),
);
assert.equal(authed.response, undefined, 'a freshly minted key must not be rejected');
assert.equal(authed.mode, 'keyed');
assert.equal(authed.headers['X-PetrolPrice-Tier'], 'starter');
assert.equal(authed.headers['X-RateLimit-Limit'], '50000', 'Starter quota must come through');
assert.equal(authed.cacheable, false);

// A different key must not authenticate.
const other = await authenticateRequest(
  new Request('https://petrolprice.xyz/api/v1/prices', { headers: { 'x-api-key': 'pp_live_' + 'x'.repeat(24) } }),
);
assert.ok(other.response, 'an unminted key must be rejected');
assert.equal(other.response.status, 401);

// Upgrading the subscription moves the same key to the new tier.
await setTier(minted.hash, 'pro');
const upgraded = await authenticateRequest(
  new Request('https://petrolprice.xyz/api/v1/prices', { headers: { 'x-api-key': minted.key } }),
);
assert.equal(upgraded.headers['X-PetrolPrice-Tier'], 'pro');
assert.equal(upgraded.headers['X-RateLimit-Limit'], '200000');

// Cancellation downgrades rather than killing the key, but Free no longer grants
// machine access.
await downgradeToFree(minted.hash);
const cancelled = await authenticateRequest(
  new Request('https://petrolprice.xyz/api/v1/prices', { headers: { 'x-api-key': minted.key } }),
);
assert.ok(cancelled.response, 'a cancelled subscription must not keep machine access');
assert.equal(cancelled.response.status, 429);
assert.equal(cancelled.response.headers.get('X-PetrolPrice-Tier'), 'free');
assert.equal(cancelled.response.headers.get('X-RateLimit-Limit'), '0');

// One-time reveal: first read returns the key, second returns nothing.
await stashKeyForReveal('cs_test_123', minted.key);
assert.equal(await claimRevealedKey('cs_test_123'), minted.key, 'first claim returns the key');
assert.equal(await claimRevealedKey('cs_test_123'), null, 'a second claim must return nothing');
assert.equal(await claimRevealedKey('cs_never_existed'), null);

globalThis.fetch = realFetch;

console.log('stripe: all checks passed');
