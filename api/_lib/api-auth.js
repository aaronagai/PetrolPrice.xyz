/**
 * API key authentication and monthly quota metering for `/api/v1/*`.
 *
 * Three request classes, in the order they are tested:
 *
 *   1. **First-party** — an `Origin`/`Referer` belonging to one of our own hosts.
 *      The site's own dashboard and compare page call these endpoints, so they
 *      stay keyless *and* stay publicly CDN-cacheable. Nothing is metered.
 *   2. **Keyed** — `X-API-Key: pp_live_…` (or `Authorization: Bearer pp_live_…`).
 *      Metered against the account's monthly allowance and served `private,
 *      no-store` so a per-customer response can never enter the shared CDN cache.
 *   3. **Anonymous** — no origin, no key. Rejected once enforcement is on.
 *
 * Enforcement is gated on `PPX_API_KEYS_ENFORCED === 'true'`. While it is off,
 * anonymous and bad-key requests are served exactly as they are today and merely
 * annotated with `X-PetrolPrice-Auth: would-reject` and counted into a daily
 * shadow bucket (see `recordShadow`), so we can read real traffic before turning
 * the gate on — `GET /api/admin/shadow`.
 *
 * Keys are stored only as SHA-256 hashes (`crypto.subtle`, available on the Edge
 * runtime). We cannot recover a key from KV — by design.
 */
import { kvGet, kvIncr, kvHIncrBy, kvReady } from './kv-rest.js';
import { readAccessToken } from './oauth-store.mjs';

/** Hosts whose browser traffic is our own frontend. Exact matches only. */
const FIRST_PARTY_HOSTS = new Set([
  'petrolprice.xyz',
  'www.petrolprice.xyz',
  'app.petrolprice.xyz',
  'staging.petrolprice.xyz',
  'app.staging.petrolprice.xyz',
  'petrol-price-xyz.vercel.app',
  'localhost',
  '127.0.0.1',
  '[::1]',
]);

/** Vercel preview deploys of the live project, e.g. petrol-price-xyz-git-staging-….vercel.app */
const PREVIEW_HOST_RE = /^petrol-price-xyz-[a-z0-9-]+\.vercel\.app$/;

/**
 * Tiers per PetrolPrice-API-Pricing-Spec.md v2.0.
 *
 * A human reads petrolprice.xyz for free and always will — the app and market pages
 * are the funnel and must never be gated. MCP/API access is the paid machine surface.
 *
 * Two levers, both categorical rather than numeric, because tiers separated only by a
 * bigger number cannibalise each other (v1.1 proved that with Pro vs Max):
 *
 *   `mcp`         — paid tiers can use the agent surface.
 *   `historyDays` — Starter gets 3 years, Pro gets the full archive.
 *
 * Depth measured live 2026-08-23 across all 196 markets: 194 have >= 3 years and 192
 * have >= 10 years (the archive starts 2016-01-01 for almost everything). So Pro is
 * worth ~3.3x Starter on essentially every market, and Pro's "10 years" is honestly
 * just "the full archive". Only Mongolia and Syria (~1.6y) are identical on both.
 *
 * `burstPerMinute` is recorded for the docs but is **not enforced** — that needs a
 * per-minute counter this module does not keep.
 */
export const TIERS = Object.freeze({
  free: { label: 'Free', monthlyRequests: 1_000, historyDays: 365, burstPerMinute: 10, mcp: true },
  starter: { label: 'Starter', monthlyRequests: 50_000, historyDays: 1_095, burstPerMinute: 120, mcp: true },
  pro: { label: 'Pro', monthlyRequests: 200_000, historyDays: 3_650, burstPerMinute: 300, mcp: true },
  enterprise: {
    label: 'Enterprise',
    monthlyRequests: Number.POSITIVE_INFINITY,
    historyDays: Number.POSITIVE_INFINITY,
    burstPerMinute: Number.POSITIVE_INFINITY,
    mcp: true,
  },
});

const KEY_PREFIX = 'pp_live_';
const CACHE_PRIVATE = 'private, no-store';
/** Usage counters outlive their month by a margin, then expire on their own. */
const USAGE_TTL_SECONDS = 40 * 86400;

export function enforcementEnabled() {
  return process.env.PPX_API_KEYS_ENFORCED === 'true';
}

/**
 * True when `hostname` is one of ours. Exact set membership or the preview
 * pattern — never a substring or suffix test, so `evil-petrolprice.xyz` and
 * `petrolprice.xyz.attacker.com` both correctly fail.
 */
export function isFirstPartyHost(hostname) {
  if (!hostname || typeof hostname !== 'string') return false;
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (FIRST_PARTY_HOSTS.has(host)) return true;
  return PREVIEW_HOST_RE.test(host);
}

/** Hostname from an absolute URL string, or null if it isn't one. */
function hostnameOf(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Decide whether a request came from our own frontend.
 *
 * `Origin` is authoritative when present — a browser sets it on cross-origin
 * requests and page script cannot forge it. `Referer` is the fallback for
 * same-origin GETs, which browsers may send without an `Origin`. A request with
 * neither (curl, a server, a scraper) is never first-party.
 */
export function isFirstPartyRequest(req) {
  const origin = req.headers.get('origin');
  if (origin) {
    // "null" is an opaque origin (sandboxed iframe, file://) — not ours.
    if (origin === 'null') return false;
    return isFirstPartyHost(hostnameOf(origin));
  }
  const referer = req.headers.get('referer');
  if (referer) return isFirstPartyHost(hostnameOf(referer));
  return false;
}

/** Raw key from either accepted header, trimmed. */
export function extractKey(req) {
  const direct = req.headers.get('x-api-key');
  if (direct && direct.trim()) return direct.trim();
  const auth = req.headers.get('authorization');
  if (auth && /^bearer\s+/i.test(auth)) {
    const token = auth.replace(/^bearer\s+/i, '').trim();
    if (token) return token;
  }
  return null;
}

export function looksLikeKey(key) {
  return typeof key === 'string' && key.startsWith(KEY_PREFIX) && key.length >= KEY_PREFIX.length + 16;
}

/** SHA-256 hex of `key`. Same digest the mint script writes, so they must agree. */
export async function hashKey(key) {
  const bytes = new TextEncoder().encode(key);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function kvKeyForHash(hash) {
  return `apikey:${hash}`;
}

/** Current UTC month, `YYYY-MM` — the window quotas reset on. */
export function usagePeriod(now = new Date()) {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function kvKeyForUsage(customerId, period) {
  return `apiusage:${customerId}:${period}`;
}

function tierFor(account) {
  return TIERS[account && account.tier] || TIERS.free;
}

/* ---------- shadow-mode counters ---------- */

/**
 * Shadow counters answer one question before we flip `PPX_API_KEYS_ENFORCED`
 * on: *would enforcement break anybody?* `console.warn` alone could not — Vercel
 * drops runtime logs long before a week of them accumulates, so the "watch real
 * traffic first" plan had nothing durable to read.
 *
 * One Redis hash per UTC day, fields `reason|path|client`. Every dimension is
 * drawn from a closed set, so a day can never hold more than a few dozen fields
 * and a report is one read per day.
 *
 * **Counts are a floor, not a total.** Anonymous responses stay CDN-cacheable
 * (`s-maxage=10800`), so a caller hitting us every minute surfaces here only a
 * handful of times a day, per edge PoP. Nonzero means somebody is out there;
 * zero across a week is the real signal.
 */
const SHADOW_TTL_SECONDS = 45 * 86400;

/**
 * One bucket per UTC day — namespaced away from production on preview deploys.
 * Staging reads and writes the *same* KV as prod (see CLAUDE.md), so without
 * this a `curl` against staging.petrolprice.xyz would land in the numbers the
 * enforcement decision is made from. `VERCEL_ENV` is unset locally and in tests;
 * that case stays unprefixed so the key shape under test is the real one.
 */
export function shadowBucketKey(now = new Date(), env = process.env.VERCEL_ENV) {
  const day = now.toISOString().slice(0, 10);
  return env && env !== 'production' ? `apishadow:${env}:${day}` : `apishadow:${day}`;
}

/** Route slug for a pathname. Closed set — unknown paths collapse to `other`. */
export function shadowPathSlug(pathname) {
  if (typeof pathname !== 'string') return 'other';
  if (pathname.startsWith('/api/v1/prices')) return 'prices';
  if (pathname.startsWith('/api/v1/brent')) return 'brent';
  return 'other';
}

/**
 * Coarse client family from a User-Agent. Deliberately coarse: enough to tell a
 * crawler from somebody's integration, without keeping per-caller identity.
 * Order matters — a bot may also claim to be Mozilla.
 */
export function shadowClientFamily(ua) {
  if (!ua || typeof ua !== 'string' || !ua.trim()) return 'none';
  const s = ua.toLowerCase();
  // Our own tooling calls these endpoints keyless on purpose (scripts/sre-probe.mjs
  // runs after every deploy). Counting it as a stranger would mean the report
  // never clears us to enforce.
  if (/petrolprice-sre-probe|petrolprice-internal/.test(s)) return 'self';
  if (/bot|crawl|spider|slurp|headless|preview|monitor|uptime|scan/.test(s)) return 'bot';
  if (/^curl|^wget|httpie|libwww|lwp::/.test(s)) return 'cli';
  if (/python|requests|axios|node-fetch|undici|okhttp|java|go-http|ruby|php|postman|insomnia|dart|\.net/.test(s)) {
    return 'library';
  }
  if (/mozilla|safari|chrome|firefox/.test(s)) return 'browser';
  return 'other';
}

/**
 * Record one shadow-mode outcome. Best-effort and swallowed on failure — a
 * counter must never be the reason a served request fails.
 */
async function recordShadow(req, reason) {
  if (!kvReady()) return;
  try {
    const path = shadowPathSlug(new URL(req.url).pathname);
    const client = shadowClientFamily(req.headers.get('user-agent'));
    await kvHIncrBy(shadowBucketKey(), `${reason}|${path}|${client}`, 1, SHADOW_TTL_SECONDS);
  } catch {
    // best-effort
  }
}

function errorResponse(status, code, message, extraHeaders) {
  return new Response(JSON.stringify({ error: code, message, docs: 'https://petrolprice.xyz/mcp' }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': CACHE_PRIVATE,
      'Access-Control-Allow-Origin': '*',
      ...(extraHeaders || {}),
    },
  });
}

/**
 * Classify and meter a request.
 *
 * Returns `{ response }` when the caller should return that Response immediately.
 * Otherwise `{ mode, cacheable, headers }` — merge `headers` into the handler's
 * own, and use `cacheable === false` to force `private, no-store`.
 *
 * @param {Request} req
 */
export async function authenticateRequest(req) {
  const enforced = enforcementEnabled();

  if (isFirstPartyRequest(req)) {
    return { mode: 'first-party', cacheable: true, headers: { 'X-PetrolPrice-Auth': 'first-party' } };
  }

  const rawKey = extractKey(req);

  if (!rawKey) {
    if (!enforced) {
      await recordShadow(req, 'no-key');
      return { mode: 'anonymous-shadow', cacheable: true, headers: { 'X-PetrolPrice-Auth': 'would-reject' } };
    }
    return {
      response: errorResponse(401, 'missing_api_key', 'Send your key as X-API-Key. Get one at https://petrolprice.xyz/api'),
    };
  }

  if (rawKey.startsWith('ppx_at_')) {
    if (!kvReady()) {
      return { response: errorResponse(503, 'auth_unavailable', 'Token verification is temporarily unavailable.') };
    }
    const oauth = await readAccessToken(rawKey);
    if (!oauth) {
      return { response: errorResponse(401, 'invalid_token', 'That token is not valid or has expired.') };
    }
    const tierName = TIERS[oauth.tier] ? oauth.tier : 'free';
    const tier = TIERS[tierName];
    if (!tier.mcp) {
      return { response: errorResponse(403, 'mcp_not_included', `The ${tier.label} plan does not include MCP.`) };
    }
    return {
      mode: 'oauth',
      cacheable: false,
      headers: {
        'X-PetrolPrice-Auth': 'oauth',
        'X-PetrolPrice-Tier': tierName,
      },
    };
  }

  if (!looksLikeKey(rawKey)) {
    if (!enforced) {
      await recordShadow(req, 'malformed-key');
      return { mode: 'anonymous-shadow', cacheable: true, headers: { 'X-PetrolPrice-Auth': 'would-reject' } };
    }
    return { response: errorResponse(401, 'invalid_api_key', 'That key is not valid.') };
  }

  // KV down: fail open. A paying customer must not be blocked by our cache layer.
  if (!kvReady()) {
    return { mode: 'keyed-degraded', cacheable: false, headers: { 'X-PetrolPrice-Auth': 'degraded' } };
  }

  const hash = await hashKey(rawKey);
  const account = await kvGet(kvKeyForHash(hash));

  if (!account || account.status === 'revoked') {
    if (!enforced) {
      await recordShadow(req, 'unknown-key');
      return { mode: 'anonymous-shadow', cacheable: true, headers: { 'X-PetrolPrice-Auth': 'would-reject' } };
    }
    return { response: errorResponse(401, 'invalid_api_key', 'That key is not valid or has been revoked.') };
  }

  const tier = tierFor(account);
  const period = usagePeriod();
  const count = await kvIncr(kvKeyForUsage(account.customerId, period), USAGE_TTL_SECONDS);

  const limit = tier.monthlyRequests;
  const limitHeader = Number.isFinite(limit) ? String(limit) : 'unlimited';
  const used = typeof count === 'number' ? count : null;
  const remaining = used !== null && Number.isFinite(limit) ? Math.max(0, limit - used) : null;

  const headers = {
    'X-PetrolPrice-Auth': 'keyed',
    'X-PetrolPrice-Tier': account.tier || 'free',
    'X-RateLimit-Limit': limitHeader,
    ...(remaining !== null ? { 'X-RateLimit-Remaining': String(remaining) } : {}),
    'X-RateLimit-Reset': period,
  };

  // `used === null` means the counter itself failed — serve, don't punish.
  if (used !== null && Number.isFinite(limit) && used > limit) {
    if (!enforced) {
      await recordShadow(req, 'over-quota');
      return { mode: 'keyed-shadow', cacheable: false, headers: { ...headers, 'X-PetrolPrice-Auth': 'would-throttle' } };
    }
    return {
      response: errorResponse(
        429,
        'quota_exceeded',
        `You have used ${used} of ${limit} requests this month. Upgrade at https://petrolprice.xyz/api`,
        { ...headers, 'X-RateLimit-Remaining': '0' },
      ),
    };
  }

  return { mode: 'keyed', cacheable: false, headers };
}

/**
 * Merge auth headers and downgrade caching when the response is per-customer.
 * Handlers call this instead of hand-editing their header object.
 */
export function applyAuthHeaders(headers, auth) {
  const merged = { ...headers, ...(auth.headers || {}) };
  if (auth.cacheable === false) merged['Cache-Control'] = CACHE_PRIVATE;
  return merged;
}
