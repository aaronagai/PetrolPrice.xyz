/**
 * GET /api/billing/key?session_id=cs_... — collect the key for a paid session.
 *
 * There is no transactional email provider wired up, so the key is shown on the
 * success page instead of mailed. The stash is one-shot: the first successful
 * read burns it, so a shared or logged URL cannot leak the key later.
 *
 * The Checkout session is re-fetched from Stripe and its payment status checked
 * before anything is returned — a guessed session id is worthless on its own.
 */
import { retrieveCheckoutSession, stripeReady } from '../_lib/stripe.js';
import { claimRevealedKey } from '../_lib/api-keys.js';

export const config = { runtime: 'edge' };

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // Never cache: the body contains a secret and is valid exactly once.
      'Cache-Control': 'private, no-store',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export default async function handler(req) {
  if (req.method !== 'GET') return json(405, { error: 'method not allowed' });
  if (!stripeReady()) return json(503, { error: 'billing_unavailable' });

  const sessionId = new URL(req.url).searchParams.get('session_id') || '';
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return json(400, { error: 'invalid_session_id' });

  let session;
  try {
    session = await retrieveCheckoutSession(sessionId);
  } catch {
    return json(404, { error: 'session_not_found' });
  }

  if (session.payment_status !== 'paid' && session.status !== 'complete') {
    return json(402, { error: 'not_paid', message: 'This checkout session is not complete.' });
  }

  const key = await claimRevealedKey(sessionId);
  if (!key) {
    return json(410, {
      error: 'already_claimed',
      message: 'This key has already been shown. Email hello@petrolprice.xyz if you need it reissued.',
    });
  }

  return json(200, {
    key,
    plan: session.metadata?.plan || null,
    email: session.customer_details?.email || null,
  });
}
