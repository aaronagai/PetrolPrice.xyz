/**
 * GET /api/auth/config — Supabase client config for the account page.
 * Both values are Supabase's publishable pair; serving them from env (rather
 * than hardcoding in the page) lets staging and production point at different
 * projects without a rebuild. 503 until Supabase is configured, which the
 * page renders as "sign-in isn't enabled yet".
 */
import { supabaseReady, supabaseConfig } from '../_lib/supabase-auth.js';

export const config = { runtime: 'edge' };

export default async function handler() {
  if (!supabaseReady()) {
    return new Response(JSON.stringify({ error: 'auth_unavailable' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' },
    });
  }
  return new Response(JSON.stringify(supabaseConfig()), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
