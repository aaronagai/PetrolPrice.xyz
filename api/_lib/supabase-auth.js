/**
 * Supabase identity for the account endpoints.
 *
 * The browser signs in with Supabase (Google OAuth) and calls our APIs with
 * `Authorization: Bearer <supabase access token>`. We verify by asking
 * Supabase's own `/auth/v1/user` — one fetch, no JWT crypto, no secrets:
 * the anon key is Supabase's *publishable* key, safe in the page and here.
 *
 * Keys, usage and billing stay in Upstash exactly as before — Supabase only
 * answers "which verified email is this request from".
 */

export function supabaseReady() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
}

/** Public client config for the account page. Both values are publishable. */
export function supabaseConfig() {
  return {
    url: String(process.env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: process.env.SUPABASE_ANON_KEY || '',
  };
}

function bearerToken(req) {
  const auth = req.headers.get('authorization') || '';
  const m = auth.match(/^bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/**
 * The signed-in user for a request, or null. Never throws; an unreachable
 * Supabase reads as signed-out rather than a 500 on every account call.
 *
 * @returns {Promise<{ email: string, id: string } | null>}
 */
export async function userFromRequest(req) {
  if (!supabaseReady()) return null;
  const token = bearerToken(req);
  if (!token) return null;

  const { url, anonKey } = supabaseConfig();
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const user = await res.json().catch(() => null);
    if (!user || !user.email || !user.id) return null;
    return { email: String(user.email).toLowerCase(), id: String(user.id) };
  } catch {
    return null;
  }
}
