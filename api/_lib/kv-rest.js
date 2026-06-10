/**
 * Vercel KV / Upstash Redis over HTTP REST (no @vercel/kv — avoids uncrypto on Edge).
 * No-ops when KV_REST_API_URL / KV_REST_API_TOKEN are unset.
 */

export function kvReady() {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

function kvAuth() {
  return { Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}` };
}

function kvUrl() {
  return String(process.env.KV_REST_API_URL || '').replace(/\/$/, '');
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
