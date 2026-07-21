/**
 * GET /api/auth/callback — the OAuth return leg for both providers.
 *
 * The signed `state` carries which provider is calling back and doubles as the
 * CSRF check: it was minted by our /login no more than ten minutes ago, or the
 * code exchange never happens.
 */
import { sessionReady, signToken, sessionSetCookie } from '../_lib/session.js';
import { verifyState, fetchVerifiedEmail, callbackUrl } from '../_lib/oauth.js';

export const config = { runtime: 'edge' };

function redirect(req, path, cookie) {
  const headers = { Location: new URL(path, req.url).toString() };
  if (cookie) headers['Set-Cookie'] = cookie;
  return new Response(null, { status: 302, headers });
}

export default async function handler(req) {
  if (!sessionReady()) return redirect(req, '/account?login=unavailable');

  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const provider = await verifyState(url.searchParams.get('state') || '');
  if (!code || !provider) return redirect(req, '/account?login=failed');

  try {
    const email = await fetchVerifiedEmail(provider, code, callbackUrl(req));
    const token = await signToken({ email, via: provider });
    return redirect(req, '/account', sessionSetCookie(token));
  } catch (err) {
    console.warn('[auth] sign-in failed', { provider, message: err.message });
    return redirect(req, '/account?login=failed');
  }
}
