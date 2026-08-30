/**
 * GET /oauth/authorize — the sign-in and consent screen.
 *
 * This is the only page a person sees in the whole flow: Claude opens it in a browser,
 * they click "Continue with Google", approve, and the connector is live. No key, no
 * config file. That is the entire point of building this.
 *
 * **Validation happens here, before a single byte of HTML.** Two failures must never
 * redirect, because redirecting on them would turn this endpoint into an open redirector
 * and hand authorization codes to whoever asked (RFC 6749 §4.1.2.1):
 *
 *   - unknown `client_id`
 *   - `redirect_uri` that is not registered for that client
 *
 * Everything else — bad response_type, missing PKCE — is reported back to the client by
 * redirecting with `error=`, which is what a well-behaved client expects.
 */
import { getClient, redirectUriAllowed } from '../_lib/oauth-store.mjs';
import { supabaseReady } from '../_lib/supabase-auth.js';
import { kvReady } from '../_lib/kv-rest.js';

const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function errorPage(res, status, title, detail) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — PetrolPrice</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0c0c;color:#ececec;
       font:15px/1.6 Inter,system-ui,-apple-system,sans-serif;padding:2rem}
  .box{max-width:26rem;text-align:center}
  h1{font-size:1.25rem;margin:0 0 .6rem}
  p{color:rgba(255,255,255,.6);margin:0 0 1.2rem}
  a{color:#ff6a00}
</style>
<div class="box"><h1>${esc(title)}</h1><p>${esc(detail)}</p>
<p><a href="https://petrolprice.xyz/mcp">Back to PetrolPrice</a></p></div>`);
}

function redirectWithError(res, redirectUri, state, error, description) {
  const u = new URL(redirectUri);
  u.searchParams.set('error', error);
  if (description) u.searchParams.set('error_description', description);
  if (state) u.searchParams.set('state', state);
  res.statusCode = 302;
  res.setHeader('Location', u.toString());
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET');
    return errorPage(res, 405, 'Method not allowed', 'This page is opened by your AI client.');
  }
  if (!kvReady() || !supabaseReady()) {
    return errorPage(res, 503, 'Sign-in unavailable', 'Please try again in a few minutes.');
  }

  const url = new URL(req.url, 'https://petrolprice.xyz');
  const q = url.searchParams;
  const clientId = q.get('client_id');
  const redirectUri = q.get('redirect_uri');
  const state = q.get('state') || '';
  const codeChallenge = q.get('code_challenge') || '';
  const method = q.get('code_challenge_method') || '';
  const resource = q.get('resource') || '';
  const scope = q.get('scope') || 'mcp';

  const client = clientId ? await getClient(clientId) : null;
  if (!client) {
    return errorPage(
      res,
      400,
      'Unknown application',
      'This client is not registered with PetrolPrice, or its registration has expired. Try removing and re-adding the connector.',
    );
  }
  if (!redirectUri || !redirectUriAllowed(client.redirect_uris, redirectUri)) {
    return errorPage(
      res,
      400,
      'Redirect address not recognised',
      'The address this application asked us to return to is not one it registered. For your safety we have not sent anything there.',
    );
  }

  // From here the redirect target is trusted, so protocol errors go back to the client.
  if (q.get('response_type') !== 'code') {
    return redirectWithError(res, redirectUri, state, 'unsupported_response_type', 'Only response_type=code is supported.');
  }
  if (!codeChallenge) {
    return redirectWithError(res, redirectUri, state, 'invalid_request', 'PKCE is required: send code_challenge.');
  }
  if (method !== 'S256') {
    return redirectWithError(res, redirectUri, state, 'invalid_request', 'code_challenge_method must be S256.');
  }

  const params = { clientId, redirectUri, state, codeChallenge, resource, scope };

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', 'DENY'); // consent must not be clickjackable
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Connect PetrolPrice</title>
<link rel="icon" type="image/png" href="/assets/brand/favicons/favicon-64.png?v=1">
<style>
  :root{color-scheme:dark}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0c0c;color:#ececec;
       font:15px/1.6 Inter,system-ui,-apple-system,sans-serif;padding:2rem}
  .card{width:100%;max-width:24rem;border:1px solid rgba(255,255,255,.12);border-radius:14px;
        padding:1.75rem;background:#141414}
  .brand{display:flex;align-items:center;gap:.55rem;margin-bottom:1.5rem;font-weight:600}
  .brand img{width:26px;height:26px}
  h1{font-size:1.18rem;line-height:1.35;margin:0 0 .5rem;font-weight:600}
  p{color:rgba(255,255,255,.6);margin:0 0 1rem;font-size:.93rem}
  ul{margin:0 0 1.4rem;padding-left:1.1rem;color:rgba(255,255,255,.6);font-size:.9rem}
  li{margin:.3rem 0}
  button{width:100%;padding:.8rem 1rem;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;
         border:1px solid rgba(255,255,255,.16);background:transparent;color:inherit}
  button.primary{background:#fff;color:#000;border-color:#fff;margin-bottom:.6rem}
  button[disabled]{opacity:.55;cursor:default}
  .who{font-size:.86rem;color:rgba(255,255,255,.45);margin-top:1rem;text-align:center}
  .err{color:#f87171;font-size:.88rem;margin-top:.9rem}
  .hide{display:none}
</style></head><body>
<div class="card">
  <div class="brand"><img src="/assets/brand/logo.svg" alt=""> petrolprice.xyz</div>

  <div id="signin">
    <h1>Sign in to connect ${esc(client.client_name)}</h1>
    <p>Any Google account works &mdash; signing in creates one if you are new. Nothing is shared until you approve.</p>
    <button class="primary" id="google" type="button">Continue with Google</button>
    <p class="who">Free includes 1 year of price history. <a href="https://petrolprice.xyz/pricing" style="color:#ff6a00">Deeper plans</a>.</p>
  </div>

  <div id="consent" class="hide">
    <h1>Allow ${esc(client.client_name)} to use PetrolPrice?</h1>
    <p>It will be able to:</p>
    <ul>
      <li>Read current petrol and diesel prices for 196 markets</li>
      <li>Read historical price series, to the depth your plan allows</li>
      <li>Read Brent crude prices</li>
    </ul>
    <p>It cannot change anything, and it cannot see your billing details.</p>
    <button class="primary" id="allow" type="button">Allow</button>
    <button id="deny" type="button">Cancel</button>
    <p class="who" id="who"></p>
    <p class="err hide" id="err"></p>
  </div>
</div>

<script type="module">
  const PARAMS = ${JSON.stringify(params)};
  const $ = (id) => document.getElementById(id);

  function fail(msg) { $('err').textContent = msg; $('err').classList.remove('hide'); }

  let client;
  try {
    const { AuthClient } = await import('/assets/vendor/supabase/supabase-auth.min.mjs');
    const cfg = await (await fetch('/api/auth/config')).json();
    client = new AuthClient({
      url: cfg.url + '/auth/v1',
      headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey },
      storageKey: 'ppx-auth',
      flowType: 'pkce',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    });
  } catch {
    $('signin').innerHTML = '<h1>Sign-in unavailable</h1><p>Please try again shortly.</p>';
    throw new Error('auth unavailable');
  }

  // Returning from Google lands back here with the original query string intact,
  // so the request being authorized survives the round trip.
  function show(session) {
    if (!session) return;
    $('signin').classList.add('hide');
    $('consent').classList.remove('hide');
    $('who').textContent = 'Signed in as ' + (session.user && session.user.email ? session.user.email : '');
  }

  client.onAuthStateChange((_e, session) => show(session));
  const { data } = await client.getSession();
  show(data && data.session);

  $('google').addEventListener('click', () => {
    client.signInWithOAuth({ provider: 'google', options: { redirectTo: location.href } });
  });

  $('deny').addEventListener('click', () => {
    const u = new URL(PARAMS.redirectUri);
    u.searchParams.set('error', 'access_denied');
    if (PARAMS.state) u.searchParams.set('state', PARAMS.state);
    location.href = u.toString();
  });

  $('allow').addEventListener('click', async () => {
    const btn = $('allow');
    btn.disabled = true;
    btn.textContent = 'Connecting…';
    try {
      const { data: s } = await client.getSession();
      const token = s && s.session && s.session.access_token;
      if (!token) throw new Error('Your session expired. Please sign in again.');
      const r = await fetch('/api/oauth/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(PARAMS),
      });
      const body = await r.json();
      if (!r.ok || !body.redirect) throw new Error(body.error_description || 'Could not complete the connection.');
      location.href = body.redirect;
    } catch (e) {
      btn.disabled = false;
      btn.textContent = 'Allow';
      fail(e.message || 'Something went wrong.');
    }
  });
</script></body></html>`);
}
