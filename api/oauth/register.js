/**
 * POST /oauth/register — Dynamic Client Registration (RFC 7591).
 *
 * Claude and ChatGPT cannot pre-register with every MCP server on the internet, so they
 * register themselves the first time someone connects. That is what makes a connector
 * install one click rather than a support ticket.
 *
 * Open registration is intentional and safe **because a client_id grants nothing**. It
 * is a name for a set of redirect URIs, not a credential: every authorization still
 * requires a human to sign in with Google and approve, and every token is bound to that
 * person's subscription. The thing an attacker would want — a redirect URI pointing at
 * themselves — buys them only their own authorization codes.
 *
 * We issue public clients (`token_endpoint_auth_method: none`) and rely on PKCE, which
 * is what OAuth 2.1 prescribes for clients that cannot keep a secret. A desktop app
 * shipping a client secret to every user is not keeping a secret.
 */
import { registerClient, isSafeRedirectUri } from '../_lib/oauth-store.mjs';
import { kvReady } from '../_lib/kv-rest.js';

const MAX_REDIRECT_URIS = 10;

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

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
    return json(res, 503, {
      error: 'temporarily_unavailable',
      error_description: 'Registration is temporarily unavailable. Please retry.',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  if (!body || typeof body !== 'object') {
    return json(res, 400, { error: 'invalid_client_metadata', error_description: 'Expected a JSON body.' });
  }

  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length) {
    return json(res, 400, {
      error: 'invalid_redirect_uri',
      error_description: 'redirect_uris is required and must contain at least one URI.',
    });
  }
  if (uris.length > MAX_REDIRECT_URIS) {
    return json(res, 400, {
      error: 'invalid_redirect_uri',
      error_description: `At most ${MAX_REDIRECT_URIS} redirect_uris.`,
    });
  }
  // Reject the whole registration on one bad URI rather than silently dropping it —
  // a client that thinks it registered a URI we discarded fails later and mysteriously.
  for (const uri of uris) {
    if (typeof uri !== 'string' || !isSafeRedirectUri(uri)) {
      return json(res, 400, {
        error: 'invalid_redirect_uri',
        error_description: `Redirect URIs must be https, or http on loopback. Rejected: ${String(uri).slice(0, 120)}`,
      });
    }
  }

  const record = await registerClient({
    redirectUris: uris,
    clientName: body.client_name,
    tokenEndpointAuthMethod: body.token_endpoint_auth_method,
  });

  return json(res, 201, {
    client_id: record.client_id,
    client_name: record.client_name,
    redirect_uris: record.redirect_uris,
    token_endpoint_auth_method: record.token_endpoint_auth_method,
    grant_types: record.grant_types,
    response_types: record.response_types,
    client_id_issued_at: Math.floor(Date.parse(record.created_at) / 1000),
  });
}
