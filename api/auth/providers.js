/**
 * GET /api/auth/providers — which sign-in methods are configured, so the
 * account page renders only buttons that will actually work.
 */
import { sessionReady } from '../_lib/session.js';
import { configuredProviders } from '../_lib/oauth.js';

export const config = { runtime: 'edge' };

export default async function handler() {
  const ready = sessionReady();
  return new Response(
    JSON.stringify({ ready, providers: ready ? configuredProviders() : [] }),
    {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'private, no-store',
      },
    },
  );
}
