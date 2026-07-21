#!/usr/bin/env node
/**
 * Push fresh Google Sheet CSV into production KV after a local pp-refresh run.
 *
 * The dashboard reads /api/home-bundle (KV prices:all), which otherwise only
 * rebuilds on the daily Vercel cron (06:00 UTC). Call this when sheet tabs
 * change so the live site does not wait until morning.
 *
 * Requires CRON_SECRET (same value as Vercel production env).
 *
 * Usage:
 *   CRON_SECRET=… node scripts/post-refresh-bundle.mjs
 *   CRON_SECRET=… node scripts/post-refresh-bundle.mjs --base https://petrolprice.xyz
 *
 * Append to pp-refresh.py / run_sync.sh (repo root):
 *   node scripts/post-refresh-bundle.mjs || true
 */
const base = (() => {
  const i = process.argv.indexOf('--base');
  return i >= 0 && process.argv[i + 1]
    ? process.argv[i + 1].replace(/\/$/, '')
    : 'https://petrolprice.xyz';
})();

const secret = process.env.CRON_SECRET || process.env.PPX_CRON_SECRET || '';
if (!secret) {
  console.error('post-refresh-bundle: set CRON_SECRET (Vercel production value).');
  process.exit(1);
}

const url = `${base}/api/cron/refresh-prices`;

// The endpoint re-reads ~196 sheet tabs, so it is slow by design (a healthy call
// is 14-25s), but it must not be able to block forever: fetch() has no default
// timeout, and run_sync.sh calls this after its own watchdog has already been
// torn down. On 2026-07-22 that combination left the refresh wedged for 33
// minutes after the sheet work had finished. Generous cap, but a finite one.
const TIMEOUT_MS = Number(process.env.PPX_BUNDLE_TIMEOUT_MS || 180_000);

async function main() {
  const t0 = performance.now();
  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${secret}` },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error(
      timedOut
        ? `post-refresh-bundle: timed out after ${TIMEOUT_MS}ms`
        : `post-refresh-bundle: request failed: ${err?.message || err}`,
    );
    process.exit(1);
  }

  const tookMs = Math.round(performance.now() - t0);
  let body = null;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 500) };
  }

  if (!res.ok) {
    console.error(
      `post-refresh-bundle: HTTP ${res.status} in ${tookMs}ms`,
      body || '',
    );
    process.exit(1);
  }

  console.log(
    `post-refresh-bundle: ok in ${tookMs}ms`,
    body && typeof body === 'object'
      ? `(sheets=${body.sheetsCount ?? '?'}, filled=${body.filled ?? '?'}, kv=${body.kvVerified ?? '?'})`
      : '',
  );
}

main();
