/**
 * OAuth sign-in with Google and GitHub over plain fetch — no SDKs, matching
 * the repo's zero-runtime-dependency rule. Each provider is enabled purely by
 * its env-var pair being present, so the account page can ship before either
 * console has been touched and light up as credentials land.
 *
 * The `state` parameter is an HMAC-signed token (same machinery as sessions)
 * carrying the provider name and a 10-minute expiry — stateless CSRF
 * protection, and the reason one callback URL serves both providers.
 */
import { signToken, verifyToken } from './session.js';

const PROVIDERS = {
  google: {
    idEnv: 'GOOGLE_CLIENT_ID',
    secretEnv: 'GOOGLE_CLIENT_SECRET',
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'openid email',
  },
  github: {
    idEnv: 'GITHUB_CLIENT_ID',
    secretEnv: 'GITHUB_CLIENT_SECRET',
    authUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scope: 'user:email',
  },
};

export function providerReady(name) {
  const p = PROVIDERS[name];
  return Boolean(p && process.env[p.idEnv] && process.env[p.secretEnv]);
}

export function configuredProviders() {
  return Object.keys(PROVIDERS).filter(providerReady);
}

/**
 * Hosts we will hand to a provider as the callback. Never derived from the
 * Host header unchecked — an attacker-controlled Host must not become a
 * redirect target. GitHub OAuth apps register a single callback URL, so
 * staging needs its own app with Preview-scoped env vars.
 */
const CALLBACK_HOSTS = new Set(['petrolprice.xyz', 'staging.petrolprice.xyz']);

export function callbackUrl(req) {
  const host = String(req.headers.get('host') || '').toLowerCase();
  const safe = CALLBACK_HOSTS.has(host) ? host : 'petrolprice.xyz';
  return `https://${safe}/api/auth/callback`;
}

const STATE_TTL_SECONDS = 600;

export function signState(provider) {
  return signToken({ oauthState: 1, provider }, { ttlSeconds: STATE_TTL_SECONDS });
}

/** Provider named by a valid state token, else null. A session token fails here. */
export async function verifyState(state) {
  const body = await verifyToken(state);
  return body && body.oauthState === 1 && PROVIDERS[body.provider] ? body.provider : null;
}

export function authorizeUrl(provider, state, redirectUri) {
  const p = PROVIDERS[provider];
  const params = new URLSearchParams({
    client_id: process.env[p.idEnv],
    redirect_uri: redirectUri,
    scope: p.scope,
    state,
  });
  if (provider === 'google') {
    params.set('response_type', 'code');
    params.set('prompt', 'select_account');
  }
  return `${p.authUrl}?${params}`;
}

async function exchangeCode(provider, code, redirectUri) {
  const p = PROVIDERS[provider];
  // GitHub returns form-encoded unless asked for JSON; Google always JSON.
  const res = await fetch(p.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: process.env[p.idEnv],
      client_secret: process.env[p.secretEnv],
      code,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || !json.access_token) throw new Error(`${provider} token exchange failed`);
  return json.access_token;
}

/**
 * The provider-verified email for an OAuth code, lowercased. Throws on any
 * gap — an unverified address must never become an account, because the
 * account page hands out key rotation for every key under that email.
 */
export async function fetchVerifiedEmail(provider, code, redirectUri) {
  const token = await exchangeCode(provider, code, redirectUri);

  if (provider === 'google') {
    const res = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const info = await res.json().catch(() => null);
    if (!res.ok || !info || !info.email || info.email_verified !== true) {
      throw new Error('google returned no verified email');
    }
    return String(info.email).toLowerCase();
  }

  // GitHub: the profile email is often hidden; /user/emails is authoritative.
  const res = await fetch('https://api.github.com/user/emails', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'PetrolPriceBot/1.0 (+https://petrolprice.xyz)',
    },
  });
  const emails = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(emails)) throw new Error('github email lookup failed');
  const pick = emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified);
  if (!pick) throw new Error('github account has no verified email');
  return String(pick.email).toLowerCase();
}
