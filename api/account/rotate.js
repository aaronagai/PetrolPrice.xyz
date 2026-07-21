/**
 * POST /api/account/rotate { hash } — replace a key; the new one is in the
 * response exactly once.
 *
 * The replacement keeps the old customerId, so the monthly usage counter
 * carries over — rotation is for lost or leaked keys, not a quota reset. Any
 * Stripe subscription link is repointed so future tier changes land on the
 * new key, and the old key is revoked last so a failure can only ever leave
 * two working keys, never zero.
 */
import { sessionFromRequest, sessionReady } from '../_lib/session.js';
import { kvGet } from '../_lib/kv-rest.js';
import { kvKeyForHash } from '../_lib/api-auth.js';
import { mintKey, revokeByHash, linkSubscription } from '../_lib/api-keys.js';

export const config = { runtime: 'edge' };

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
    },
  });
}

export default async function handler(req) {
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
  if (!sessionReady()) return json(503, { error: 'accounts_unavailable' });

  const session = await sessionFromRequest(req);
  if (!session) return json(401, { error: 'not_signed_in' });

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const hash = String(body.hash || '');
  if (!/^[0-9a-f]{64}$/.test(hash)) return json(400, { error: 'invalid_hash' });

  const record = await kvGet(kvKeyForHash(hash));
  const email = String(session.email).toLowerCase();
  if (!record || String(record.email || '').toLowerCase() !== email || record.status !== 'active') {
    return json(404, { error: 'key_not_found' });
  }

  const minted = await mintKey({
    email: record.email,
    tier: record.tier,
    customerId: record.customerId,
    stripeCustomerId: record.stripeCustomerId,
    stripeSubscriptionId: record.stripeSubscriptionId,
  });
  if (record.stripeSubscriptionId) await linkSubscription(record.stripeSubscriptionId, minted.hash);
  await revokeByHash(hash);

  return json(200, {
    key: minted.key,
    hash: minted.hash,
    last4: minted.record.last4,
    tier: minted.record.tier,
  });
}
