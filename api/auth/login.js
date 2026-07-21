/**
 * GET /api/auth/login?provider=google|github — begin OAuth sign-in.
 *
 * This is a browser navigation, so failures redirect back to /account (which
 * explains itself) rather than returning JSON nobody will see.
 */
import { sessionReady } from '../_lib/session.js';
import { providerReady, signState, authorizeUrl, callbackUrl } from '../_lib/oauth.js';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  const provider = new URL(req.url).searchParams.get('provider') || '';
  if (!sessionReady() || !providerReady(provider)) {
    return Response.redirect(new URL('/account?login=unavailable', req.url), 302);
  }
  const state = await signState(provider);
  return Response.redirect(authorizeUrl(provider, state, callbackUrl(req)), 302);
}
