/**
 * Minimal Stripe client over the REST API.
 *
 * No `stripe` npm package: this repo ships zero runtime dependencies, the SDK
 * is large, and everything needed here is two POSTs and an HMAC. Using `fetch`
 * also keeps these handlers on the Edge runtime alongside the rest of `api/`.
 *
 * Webhook signatures are verified with Web Crypto rather than the SDK, which
 * additionally sidesteps Vercel's Node runtime parsing the request body before
 * a handler can read the raw bytes signature verification requires.
 */

const STRIPE_API = 'https://api.stripe.com/v1';

export function stripeReady() {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function webhookReady() {
  return Boolean(process.env.STRIPE_WEBHOOK_SECRET);
}

/**
 * Encode a nested object the way Stripe's form API expects:
 * `{ line_items: [{ price: 'p', quantity: 1 }] }`
 *   → `line_items[0][price]=p&line_items[0][quantity]=1`
 */
export function encodeForm(obj, prefix = '', out = []) {
  for (const [rawKey, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;
    const key = prefix ? `${prefix}[${rawKey}]` : rawKey;
    if (Array.isArray(value)) {
      value.forEach((item, i) => {
        if (item !== null && typeof item === 'object') encodeForm(item, `${key}[${i}]`, out);
        else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
      });
    } else if (typeof value === 'object') {
      encodeForm(value, key, out);
    } else {
      out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  }
  return out.join('&');
}

async function stripeRequest(method, path, body) {
  const res = await fetch(`${STRIPE_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body ? encodeForm(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (json && json.error && json.error.message) || `Stripe ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return json;
}

export function createCheckoutSession(params) {
  return stripeRequest('POST', '/checkout/sessions', params);
}

export function retrieveCheckoutSession(id) {
  return stripeRequest('GET', `/checkout/sessions/${encodeURIComponent(id)}`);
}

export function createPortalSession(params) {
  return stripeRequest('POST', '/billing_portal/sessions', params);
}

/* ---------- webhook signature ---------- */

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const byte = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) return null;
    out[i] = byte;
  }
  return out;
}

/** Length-independent constant-time compare. */
function timingSafeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Parse `t=1699999999,v1=abc,v1=def` into its timestamp and candidate signatures. */
export function parseSignatureHeader(header) {
  const out = { timestamp: null, signatures: [] };
  if (typeof header !== 'string') return out;
  for (const part of header.split(',')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === 't') out.timestamp = Number(v);
    else if (k === 'v1') out.signatures.push(v);
  }
  return out;
}

/**
 * Verify a Stripe webhook signature against the raw request body.
 *
 * @param {string} rawBody exact bytes as sent — never a re-serialised object
 * @param {string} signatureHeader value of the `Stripe-Signature` header
 * @param {string} secret `whsec_...`
 * @param {number} toleranceSeconds replay window, Stripe's default is 300
 */
export async function verifyWebhookSignature(rawBody, signatureHeader, secret, toleranceSeconds = 300) {
  const { timestamp, signatures } = parseSignatureHeader(signatureHeader);
  if (!timestamp || !Number.isFinite(timestamp) || signatures.length === 0) return false;
  if (!secret) return false;

  // Reject replays outside the tolerance window.
  const age = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (age > toleranceSeconds) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${rawBody}`)),
  );

  return signatures.some((candidate) => timingSafeEqual(mac, hexToBytes(candidate)));
}

/* ---------- plan → price mapping ----------
 * Price IDs live in env so test and live mode differ by configuration only.
 */

/**
 * Plan → env var holding the Stripe price id.
 *
 * **Pro's vars carry a _V2 suffix on purpose.** When Pro was repriced from $99 to $49 on
 * 2026-08-23 the names were left alone, so the old $99/$950 price ids stayed in Vercel and
 * `/api/billing/checkout` happily kept building live sessions at the old amount while the
 * page advertised the new one. It was caught by clicking Subscribe on production and
 * landing on a $950 Stripe checkout.
 *
 * The env var *name* is what binds this code to a price id, so that is where the version
 * has to live. Renaming makes a stale value impossible to pick up by accident: the new code
 * looks for a name that never existed before, so a missed migration fails loudly (no
 * checkout) instead of quietly overcharging someone. **Rename again on the next reprice.**
 */
export const PLANS = Object.freeze({
  starter: { tier: 'starter', month: 'STRIPE_PRICE_STARTER_MONTH', year: 'STRIPE_PRICE_STARTER_YEAR' },
  pro: { tier: 'pro', month: 'STRIPE_PRICE_PRO_V2_MONTH', year: 'STRIPE_PRICE_PRO_V2_YEAR' },
});

/** Resolve a plan + interval to a configured Stripe price id, or null. */
export function priceIdFor(plan, interval) {
  const entry = PLANS[plan];
  if (!entry) return null;
  const envName = interval === 'year' ? entry.year : entry.month;
  return process.env[envName] || null;
}

export function tierForPriceId(priceId) {
  if (!priceId) return null;
  for (const [plan, entry] of Object.entries(PLANS)) {
    if (process.env[entry.month] === priceId || process.env[entry.year] === priceId) return entry.tier;
  }
  return null;
}
