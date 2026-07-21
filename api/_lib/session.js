/**
 * Stateless signed sessions: base64url(JSON payload) + '.' + base64url(HMAC-SHA256).
 *
 * Web Crypto only, so the same module runs on the Edge runtime and in Node
 * test scripts. No KV read per request — the cookie *is* the session; expiry
 * (30 days) or rotating SESSION_SECRET is how sessions end.
 *
 * The payload is readable by anyone (base64, not encryption) — it holds only
 * the signed-in email and expiry. The HMAC is what makes it unforgeable.
 */

const COOKIE_NAME = 'pp_session';
const DEFAULT_TTL_SECONDS = 30 * 86400;

export function sessionReady() {
  return Boolean(process.env.SESSION_SECRET);
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(str) {
  const pad = str.length % 4 === 2 ? '==' : str.length % 4 === 3 ? '=' : '';
  const raw = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signToken(payload, opts = {}) {
  const secret = opts.secret ?? process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is not set');
  const ttl = opts.ttlSeconds ?? DEFAULT_TTL_SECONDS;
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttl };
  const encoded = b64url(new TextEncoder().encode(JSON.stringify(body)));
  const mac = b64url(await hmac(secret, encoded));
  return `${encoded}.${mac}`;
}

/** Payload if the token is authentic and unexpired, else null. Never throws. */
export async function verifyToken(token, opts = {}) {
  const secret = opts.secret ?? process.env.SESSION_SECRET;
  if (!secret || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot < 1) return null;
  const encoded = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  let expected;
  try {
    expected = b64url(await hmac(secret, encoded));
  } catch {
    return null;
  }
  if (!timingSafeEqualStr(mac, expected)) return null;
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(b64urlToBytes(encoded)));
  } catch {
    return null;
  }
  if (!body || typeof body.exp !== 'number' || body.exp <= Date.now() / 1000) return null;
  return body;
}

export function sessionSetCookie(token, maxAge = DEFAULT_TTL_SECONDS) {
  return `${COOKIE_NAME}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function sessionClearCookie() {
  return `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

/** The signed-in session for a request, or null. Requires an email claim. */
export async function sessionFromRequest(req, opts) {
  const cookies = req.headers.get('cookie') || '';
  const m = cookies.match(/(?:^|;\s*)pp_session=([^;\s]+)/);
  if (!m) return null;
  const body = await verifyToken(m[1], opts);
  return body && body.email ? body : null;
}
