/**
 * GET /api/account/me — the signed-in customer's keys and this month's usage.
 *
 * Lookup runs through the apiemail index, so only keys minted with an email
 * appear: every Stripe purchase, and CLI mints (which require --email). A key
 * bought under a different address than the one signed in with won't show —
 * the page says so rather than leaving a confusing blank.
 */
import { sessionFromRequest, sessionReady } from '../_lib/session.js';
import { kvGet, kvSMembers } from '../_lib/kv-rest.js';
import { TIERS, kvKeyForHash, kvKeyForUsage, usagePeriod } from '../_lib/api-auth.js';
import { emailIndexKey } from '../_lib/api-keys.js';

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
  if (req.method !== 'GET') return json(405, { error: 'method not allowed' });
  if (!sessionReady()) return json(503, { error: 'accounts_unavailable' });

  const session = await sessionFromRequest(req);
  if (!session) return json(401, { error: 'not_signed_in' });

  const email = String(session.email).toLowerCase();
  const period = usagePeriod();
  const hashes = await kvSMembers(emailIndexKey(email));

  const keys = [];
  for (const hash of hashes) {
    const record = await kvGet(kvKeyForHash(hash));
    if (!record || record.status !== 'active') continue;
    const tier = TIERS[record.tier] ? record.tier : 'free';
    const used = Number(await kvGet(kvKeyForUsage(record.customerId, period))) || 0;
    const limit = TIERS[tier].monthlyRequests;
    keys.push({
      hash,
      last4: record.last4 || '????',
      tier,
      createdAt: record.createdAt || null,
      usage: used,
      limit: Number.isFinite(limit) ? limit : null, // null = unlimited
      billing: Boolean(record.stripeCustomerId),
    });
  }
  keys.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  return json(200, { email, period, keys });
}
