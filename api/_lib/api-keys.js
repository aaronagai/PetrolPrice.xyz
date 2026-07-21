/**
 * Minting and storage for API keys, shared by the Stripe webhook and the CLI
 * (`scripts/mint-api-key.mjs`) so both write exactly the same record shape.
 *
 * Uses Web Crypto only — available both on the Edge runtime and in Node 19+ —
 * so this module runs unchanged in a serverless handler and in a local script.
 *
 * Only the SHA-256 hash of a key is stored. The plaintext is returned once at
 * mint time and is unrecoverable afterwards, by design.
 */
import { kvGet, kvSet, kvSAdd, kvSRem } from './kv-rest.js';
import { hashKey, kvKeyForHash, TIERS } from './api-auth.js';

export const KEY_PREFIX = 'pp_live_';
export const INDEX_KEY = 'apikeys:index';

/**
 * Per-email set of key hashes, so the account page can list a signed-in
 * customer's keys. Lowercased: OAuth emails and Stripe checkout emails must
 * land in the same bucket regardless of how they were typed.
 */
export function emailIndexKey(email) {
  return `apiemail:${String(email || '').trim().toLowerCase()}`;
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** Uniform random token over a 62-char alphabet (rejection sampling avoids modulo bias). */
export function randomToken(length = 24) {
  let out = '';
  while (out.length < length) {
    const bytes = new Uint8Array(length * 2);
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte < 248) {
        out += ALPHABET[byte % ALPHABET.length];
        if (out.length === length) break;
      }
    }
  }
  return out;
}

export function newCustomerId() {
  return `cus_${randomToken(8).toLowerCase()}`;
}

/**
 * Mint a key, persist its hash, and return the plaintext exactly once.
 *
 * @param {{ email: string, tier?: string, customerId?: string,
 *           stripeCustomerId?: string, stripeSubscriptionId?: string }} opts
 */
export async function mintKey(opts) {
  const tier = TIERS[opts.tier] ? opts.tier : 'free';
  const key = `${KEY_PREFIX}${randomToken(24)}`;
  const hash = await hashKey(key);
  const customerId = opts.customerId || newCustomerId();

  const record = {
    customerId,
    email: opts.email,
    tier,
    status: 'active',
    createdAt: new Date().toISOString(),
    last4: key.slice(-4),
  };
  if (opts.stripeCustomerId) record.stripeCustomerId = opts.stripeCustomerId;
  if (opts.stripeSubscriptionId) record.stripeSubscriptionId = opts.stripeSubscriptionId;

  await kvSet(kvKeyForHash(hash), record);
  await kvSAdd(INDEX_KEY, hash);
  if (record.email) await kvSAdd(emailIndexKey(record.email), hash);

  return { key, hash, record };
}

/** Look up the hash of the key belonging to a Stripe subscription. */
export async function findHashBySubscription(subscriptionId) {
  return kvGet(`apisub:${subscriptionId}`);
}

export async function linkSubscription(subscriptionId, hash) {
  if (!subscriptionId) return;
  await kvSet(`apisub:${subscriptionId}`, hash);
}

/** Change an existing key's tier in place, preserving its usage history. */
export async function setTier(hash, tier) {
  const account = await kvGet(kvKeyForHash(hash));
  if (!account) return null;
  const next = { ...account, tier: TIERS[tier] ? tier : 'free', updatedAt: new Date().toISOString() };
  await kvSet(kvKeyForHash(hash), next);
  return next;
}

/**
 * Downgrade rather than revoke when a subscription ends. A dead key produces a
 * support ticket; a throttled one produces an upgrade.
 */
export async function downgradeToFree(hash) {
  return setTier(hash, 'free');
}

export async function revokeByHash(hash) {
  const account = await kvGet(kvKeyForHash(hash));
  if (!account) return null;
  await kvSet(kvKeyForHash(hash), {
    ...account,
    status: 'revoked',
    revokedAt: new Date().toISOString(),
  });
  await kvSRem(INDEX_KEY, hash);
  if (account.email) await kvSRem(emailIndexKey(account.email), hash);
  return account;
}

/* ---------- one-time key reveal ----------
 * There is no transactional email provider wired up, so instead of mailing the
 * key we stash it against the Checkout session and let the success page collect
 * it exactly once. The stash is short-lived and deleted on first read.
 */

const REVEAL_TTL_SECONDS = 3600;

export function revealKeyName(sessionId) {
  return `apireveal:${sessionId}`;
}

export async function stashKeyForReveal(sessionId, key) {
  if (!sessionId) return;
  await kvSet(revealKeyName(sessionId), { key, createdAt: Date.now() }, { ex: REVEAL_TTL_SECONDS });
}

/** Returns the key once, then burns it. Null if already collected or expired. */
export async function claimRevealedKey(sessionId) {
  if (!sessionId) return null;
  const name = revealKeyName(sessionId);
  const stash = await kvGet(name);
  if (!stash || !stash.key) return null;
  // Overwrite with a tombstone rather than deleting, so a second request is
  // distinguishable from an unknown session if we ever need to debug it.
  await kvSet(name, { claimed: true, claimedAt: Date.now() }, { ex: REVEAL_TTL_SECONDS });
  return stash.key;
}
