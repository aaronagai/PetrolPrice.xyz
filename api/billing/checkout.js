/**
 * POST /api/billing/checkout — start a Stripe Checkout session.
 *
 * Body: { plan: 'developer'|'startup'|'business', interval?: 'month'|'year', email?: string }
 * Returns: { url } — the client redirects there.
 *
 * Returns 503 when Stripe is not configured, so the pricing page can fall back
 * to the manual request form rather than showing a broken button.
 */
import { createCheckoutSession, priceIdFor, stripeReady, PLANS } from '../_lib/stripe.js';

export const config = { runtime: 'edge' };

const ORIGIN = 'https://petrolprice.xyz';

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') return json(204, {});
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });

  if (!stripeReady()) {
    return json(503, {
      error: 'billing_unavailable',
      message: 'Self-serve checkout is not enabled yet. Request a key at https://petrolprice.xyz/api#request',
    });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  const plan = String(body.plan || '').toLowerCase();
  const interval = body.interval === 'year' ? 'year' : 'month';

  if (!PLANS[plan]) {
    return json(400, { error: 'unknown_plan', message: `plan must be one of: ${Object.keys(PLANS).join(', ')}` });
  }

  const price = priceIdFor(plan, interval);
  if (!price) {
    return json(503, {
      error: 'plan_not_configured',
      message: `No Stripe price is configured for ${plan}/${interval}.`,
    });
  }

  try {
    const session = await createCheckoutSession({
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      // Deliberately not under /api — that path routes to serverless functions.
      // The key is shown on the success page, so the session id must survive the redirect.
      success_url: `${ORIGIN}/checkout-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${ORIGIN}/api#pricing`,
      allow_promotion_codes: true,
      billing_address_collection: 'auto',
      customer_email: body.email || undefined,
      // Read back by the webhook to decide which tier to mint.
      metadata: { plan, interval },
      subscription_data: { metadata: { plan, interval } },
    });
    return json(200, { url: session.url, id: session.id });
  } catch (err) {
    return json(502, { error: 'stripe_error', message: err.message || 'Could not start checkout.' });
  }
}
