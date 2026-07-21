/**
 * Vercel KV / Upstash Redis over HTTP REST (no @vercel/kv — avoids uncrypto on Edge).
 * Accepts either credential pair: KV_REST_API_* (legacy Vercel KV) or
 * UPSTASH_REDIS_REST_* (Vercel Marketplace "Upstash for Redis" integration).
 * No-ops when neither is set.
 */

function kvEnvUrl() {
  return process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
}

function kvEnvToken() {
  return process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
}

export function kvReady() {
  return Boolean(kvEnvUrl() && kvEnvToken());
}

function kvAuth() {
  return { Authorization: `Bearer ${kvEnvToken()}` };
}

function kvUrl() {
  return String(kvEnvUrl()).replace(/\/$/, '');
}

async function kvCommand(cmd) {
  const res = await fetch(kvUrl(), {
    method: 'POST',
    headers: { ...kvAuth(), 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.result ?? null;
}

function parseResult(result) {
  if (result === null || result === undefined) return null;
  if (typeof result === 'string') {
    try {
      return JSON.parse(result);
    } catch {
      return result;
    }
  }
  return result;
}

export async function kvGet(key) {
  if (!kvReady()) return null;
  try {
    const result = await kvCommand(['GET', key]);
    return parseResult(result);
  } catch {
    return null;
  }
}

export async function kvSet(key, value, opts = {}) {
  if (!kvReady()) return;
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  const ex = opts.ex ?? opts.EX;
  const cmd = ex ? ['SET', key, serialized, 'EX', ex] : ['SET', key, serialized];
  try {
    await kvCommand(cmd);
  } catch {
    // KV warm is best-effort
  }
}

/**
 * INCR `key`, setting `ttlSeconds` only on first write so the window expires
 * rather than growing forever. Returns the new count, or null when KV is
 * unavailable — callers must treat null as "unknown", never as "over quota".
 */
export async function kvIncr(key, ttlSeconds) {
  if (!kvReady()) return null;
  try {
    const count = Number(await kvCommand(['INCR', key]));
    if (!Number.isFinite(count)) return null;
    if (count === 1 && ttlSeconds) await kvCommand(['EXPIRE', key, ttlSeconds]);
    return count;
  } catch {
    return null;
  }
}

export async function kvDel(key) {
  if (!kvReady()) return;
  try {
    await kvCommand(['DEL', key]);
  } catch {
    // best-effort
  }
}

export async function kvSAdd(key, member) {
  if (!kvReady()) return;
  try {
    await kvCommand(['SADD', key, member]);
  } catch {
    // best-effort
  }
}

export async function kvSRem(key, member) {
  if (!kvReady()) return;
  try {
    await kvCommand(['SREM', key, member]);
  } catch {
    // best-effort
  }
}

export async function kvSMembers(key) {
  if (!kvReady()) return [];
  try {
    const result = await kvCommand(['SMEMBERS', key]);
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}
