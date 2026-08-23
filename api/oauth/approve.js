/**
 * POST /api/oauth/approve — turn a signed-in person into an authorization code.
 *
 * Called by the consent page with the visitor's **Supabase** access token. We verify
 * that token with Supabase, look up which plan that email is paying for, and mint a
 * short-lived single-use code bound to the client, the redirect URI and the PKCE
 * challenge.
 *
 * Every parameter is re-validated here even though /oauth/authorize already checked
 * them. The page is client-side and its POST body is attacker-controllable; the only
 * thing that makes this safe is that the server checks again.
 *
 * A person with no paid plan is refused **here**, not at MCP call time, so they find
 * out on a page with a "See plans" link rather than through an opaque connector error.
 */
import { getClient, redirectUriAllowed, issueCode, tierForEmail } from '../_lib/oauth-store.mjs';
import { userFromRequest, supabaseReady } from '../_lib/supabase-auth.js';
import { kvGet, kvSMembers, kvReady } from '../_lib/kv-rest.js';
import { emailIndexKey } from '../_lib/api-keys.js';
import { kvKeyForHash, TIERS } from '../_lib/api-auth.js';

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** The Node handler gets req.headers; userFromRequest expects a Fetch-style Request. */
function asFetchRequest(req) {
  return {
    headers: {
      get(name) {
        const v = req.headers[String(name).toLowerCase()];
        return Array.isArray(v) ? v[0] : v || null;
      },
    },
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'invalid_request', error_description: 'Use POST.' });
  }
  if (!kvReady() || !supabaseReady()) {
    return json(res, 503, { error: 'temporarily_unavailable', error_description: 'Please retry shortly.' });
  }

  const user = await userFromRequest(asFetchRequest(req));
  if (!user) {
    return json(res, 401, { error: 'access_denied', error_description: 'Your session expired. Please sign in again.' });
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
    return json(res, 400, { error: 'invalid_request', error_description: 'Expected a JSON body.' });
  }

  const { clientId, redirectUri, state, codeChallenge, resource, scope } = body;

  // Re-check everything. The page cannot be trusted; it runs on the visitor's machine.
  const client = clientId ? await getClient(clientId) : null;
  if (!client) {
    return json(res, 400, { error: 'invalid_client', error_description: 'Unknown application.' });
  }
  if (!redirectUri || !redirectUriAllowed(client.redirect_uris, redirectUri)) {
    return json(res, 400, { error: 'invalid_request', error_description: 'Redirect address not recognised.' });
  }
  if (!codeChallenge || typeof codeChallenge !== 'string') {
    return json(res, 400, { error: 'invalid_request', error_description: 'PKCE challenge missing.' });
  }

  const tier = await tierForEmail(user.email, { kvSMembers, kvGet, emailIndexKey, kvKeyForHash, TIERS });
  if (!tier) {
    return json(res, 403, {
      error: 'access_denied',
      error_description:
        `${user.email} does not have a PetrolPrice plan that includes MCP. ` +
        'Subscribe at petrolprice.xyz/mcp, using this same Google account, then try connecting again.',
    });
  }

  const code = await issueCode({
    clientId,
    redirectUri,
    codeChallenge,
    userId: user.id,
    email: user.email,
    tier,
    resource: resource || null,
    scope: scope || 'mcp',
  });

  const target = new URL(redirectUri);
  target.searchParams.set('code', code);
  if (state) target.searchParams.set('state', state);

  return json(res, 200, { redirect: target.toString() });
}
