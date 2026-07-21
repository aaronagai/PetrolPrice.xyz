/**
 * POST /api/billing/webhook — Stripe event receiver.
 *
 * Edge runtime on purpose: `await req.text()` yields the exact bytes Stripe
 * signed. Vercel's Node runtime parses the request body before a handler sees
 * it, which breaks signature verification unless body parsing is disabled.
 *
 * Events handled:
 *   checkout.session.completed    → mint a key at the purchased tier, stash it
 *                                    for one-time reveal on the success page
 *   customer.subscription.updated → move the existing key to the new tier
 *   customer.subscription.deleted → downgrade to free (never revoke)
 *
 * Always answers 2xx once the signature is valid, even if our own bookkeeping
 * fails — a 5xx makes Stripe retry an event we have already partly applied.
 * Failures are logged for replay from the Stripe dashboard instead.
 */
import { verifyWebhookSignature, tierForPriceId, webhookReady } from '../_lib/stripe.js';
import {
  mintKey,
  setTier,
  downgradeToFree,
  linkSubscription,
  findHashBySubscription,
  stashKeyForReveal,
} from '../_lib/api-keys.js';

export const config = { runtime: 'edge' };

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' },
  });
}

/** Tier from subscription metadata, falling back to the purchased price id. */
function tierFromSubscription(sub) {
  const metaPlan = sub && sub.metadata && sub.metadata.plan;
  if (metaPlan) return metaPlan;
  const priceId = sub && sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].price
    ? sub.items.data[0].price.id
    : null;
  return tierForPriceId(priceId);
}

async function onCheckoutCompleted(session) {
  const email = session.customer_details?.email || session.customer_email || '';
  const plan = session.metadata?.plan || 'free';

  const { key, hash } = await mintKey({
    email,
    tier: plan,
    stripeCustomerId: session.customer || undefined,
    stripeSubscriptionId: session.subscription || undefined,
  });

  await linkSubscription(session.subscription, hash);
  await stashKeyForReveal(session.id, key);

  console.log('[billing] key minted', { plan, email, session: session.id });
}

async function onSubscriptionUpdated(sub) {
  const hash = await findHashBySubscription(sub.id);
  if (!hash) {
    console.warn('[billing] subscription update for unknown key', { sub: sub.id });
    return;
  }
  const tier = tierFromSubscription(sub);
  if (!tier) {
    console.warn('[billing] could not resolve tier for subscription', { sub: sub.id });
    return;
  }
  // `canceled` arrives as an update before the delete event on some flows.
  if (sub.status === 'canceled' || sub.status === 'incomplete_expired') {
    await downgradeToFree(hash);
    return;
  }
  await setTier(hash, tier);
}

async function onSubscriptionDeleted(sub) {
  const hash = await findHashBySubscription(sub.id);
  if (!hash) return;
  await downgradeToFree(hash);
  console.log('[billing] downgraded to free', { sub: sub.id });
}

export default async function handler(req) {
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
  if (!webhookReady()) return json(503, { error: 'webhook_not_configured' });

  const raw = await req.text();
  const signature = req.headers.get('stripe-signature');

  const valid = await verifyWebhookSignature(raw, signature, process.env.STRIPE_WEBHOOK_SECRET);
  if (!valid) {
    console.warn('[billing] rejected webhook with bad signature');
    return json(400, { error: 'invalid_signature' });
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
        await onCheckoutCompleted(event.data.object);
        break;
      case 'customer.subscription.updated':
        await onSubscriptionUpdated(event.data.object);
        break;
      case 'customer.subscription.deleted':
        await onSubscriptionDeleted(event.data.object);
        break;
      default:
        break; // Unsubscribed event types are acknowledged, not errors.
    }
  } catch (err) {
    // Signature was good, so the event is genuine — acknowledge and log rather
    // than 5xx, which would make Stripe retry partially applied work.
    console.error('[billing] handler failed', { type: event.type, message: err.message });
    return json(200, { received: true, handled: false });
  }

  return json(200, { received: true, handled: true });
}
