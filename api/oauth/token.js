/**
 * POST /oauth/token — authorization_code and refresh_token grants.
 *
 * Accepts `application/x-www-form-urlencoded` (what the RFC says and what every client
 * sends) and JSON, because some clients send JSON anyway and failing them for it helps
 * nobody.
 *
 * The three checks that carry the whole flow's security:
 *
 *  1. **The code is consumed on read.** Single-use per RFC 6749 §4.1.2; a replay finds
 *     nothing even inside the 60-second TTL.
 *  2. **PKCE.** The `code_verifier` must hash to the `code_challenge` recorded at
 *     authorize time. This is what stops a stolen code being redeemed by whoever stole
 *     it, and it is the only client authentication a public client has.
 *  3. **redirect_uri must match the one the code was issued for** — otherwise a code
 *     obtained for one registered URI could be redeemed against another.
 *
 * Refresh tokens rotate: the presented one dies as the new pair is born, so a leaked
 * refresh token is usable at most once and the real client's next refresh fails loudly.
 */
import {
  consumeCode,
  consumeRefreshToken,
  issueTokens,
  verifyPkce,
  getClient,
  timingSafeEqual,
} from '../_lib/oauth-store.mjs';
import { kvReady } from '../_lib/kv-rest.js';

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.end(JSON.stringify(body));
}

function parseBody(req) {
  const raw = req.body;
  if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw)) return raw;
  const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : typeof raw === 'string' ? raw : '';
  if (!text) return {};
  if (text.trim().startsWith('{')) {
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(text));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return json(res, 405, { error: 'invalid_request', error_description: 'Use POST.' });
  }
  if (!kvReady()) {
    return json(res, 503, { error: 'temporarily_unavailable', error_description: 'Please retry shortly.' });
  }

  const body = parseBody(req);
  const grantType = body.grant_type;

  /* ---------------------------- refresh_token ---------------------------- */
  if (grantType === 'refresh_token') {
    const record = await consumeRefreshToken(body.refresh_token);
    if (!record) {
      return json(res, 400, { error: 'invalid_grant', error_description: 'That refresh token is not valid.' });
    }
    if (body.client_id && !timingSafeEqual(body.client_id, record.clientId)) {
      return json(res, 400, { error: 'invalid_grant', error_description: 'Refresh token was issued to a different client.' });
    }
    const tokens = await issueTokens({
      clientId: record.clientId,
      userId: record.userId,
      email: record.email,
      tier: record.tier,
      resource: record.resource,
    });
    return json(res, 200, {
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      token_type: 'Bearer',
      expires_in: tokens.expiresIn,
      scope: 'mcp',
    });
  }

  /* -------------------------- authorization_code -------------------------- */
  if (grantType !== 'authorization_code') {
    return json(res, 400, {
      error: 'unsupported_grant_type',
      error_description: 'Supported: authorization_code, refresh_token.',
    });
  }

  if (!body.code) {
    return json(res, 400, { error: 'invalid_request', error_description: 'code is required.' });
  }
  if (!body.code_verifier) {
    return json(res, 400, { error: 'invalid_request', error_description: 'code_verifier is required (PKCE).' });
  }

  const record = await consumeCode(body.code);
  if (!record) {
    return json(res, 400, {
      error: 'invalid_grant',
      error_description: 'That code is expired or has already been used.',
    });
  }
  if (!body.client_id || !timingSafeEqual(body.client_id, record.clientId)) {
    return json(res, 400, { error: 'invalid_grant', error_description: 'Code was issued to a different client.' });
  }
  if (!body.redirect_uri || !timingSafeEqual(body.redirect_uri, record.redirectUri)) {
    return json(res, 400, { error: 'invalid_grant', error_description: 'redirect_uri does not match the authorization request.' });
  }
  if (!(await verifyPkce(body.code_verifier, record.codeChallenge))) {
    return json(res, 400, { error: 'invalid_grant', error_description: 'PKCE verification failed.' });
  }
  // Registration expiring mid-flow is not a security failure, but it is a real one.
  if (!(await getClient(record.clientId))) {
    return json(res, 400, { error: 'invalid_client', error_description: 'This client is no longer registered.' });
  }

  const tokens = await issueTokens({
    clientId: record.clientId,
    userId: record.userId,
    email: record.email,
    tier: record.tier,
    resource: record.resource,
  });

  return json(res, 200, {
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    token_type: 'Bearer',
    expires_in: tokens.expiresIn,
    scope: record.scope || 'mcp',
  });
}
