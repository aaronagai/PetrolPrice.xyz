/** GET /api/auth/logout — clear the session cookie and return to the API page. */
import { sessionClearCookie } from '../_lib/session.js';

export const config = { runtime: 'edge' };

export default async function handler(req) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL('/api', req.url).toString(),
      'Set-Cookie': sessionClearCookie(),
    },
  });
}
