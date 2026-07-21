/**
 * POST /api/billing/portal — a Stripe Customer Portal session for the
 * signed-in customer. Stripe hosts card changes, invoices and cancellation;
 * we only mint the URL. Requires the portal to be activated once in the
 * Stripe dashboard (Settings → Billing → Customer portal).
 */
import { sessionFromRequest, sessionReady } from '../_lib/session.js';
import { kvGet, kvSMembers } from '../_lib/kv-rest.js';
import { kvKeyForHash } from '../_lib/api-auth.js';
import { emailIndexKey } from '../_lib/api-keys.js';
import { createPortalSession, stripeReady } from '../_lib/stripe.js';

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
  if (!sessionReady() || !stripeReady()) return json(503, { error: 'billing_unavailable' });

  const session = await sessionFromRequest(req);
  if (!session) return json(401, { error: 'not_signed_in' });

  const hashes = await kvSMembers(emailIndexKey(String(session.email).toLowerCase()));
  let customer = null;
  for (const hash of hashes) {
    const record = await kvGet(kvKeyForHash(hash));
    if (record && record.stripeCustomerId) {
      customer = record.stripeCustomerId;
      break;
    }
  }
  if (!customer) return json(404, { error: 'no_billing_account' });

  try {
    const portal = await createPortalSession({
      customer,
      return_url: 'https://petrolprice.xyz/account',
    });
    return json(200, { url: portal.url });
  } catch (err) {
    return json(502, { error: 'stripe_error', message: err.message || 'Could not open the billing portal.' });
  }
}
