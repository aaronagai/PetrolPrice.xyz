import { kvReady } from '../_lib/kv-rest.js';
import { kvGetBundle, kvSetBundle } from '../_lib/bundle-kv.js';
import { bundleSheetQuality } from '../_lib/bundle-quality.js';
import {
  GAS_KV_KEY,
  GAS_KV_LAST_KEY,
  GAS_QUALITY_POLICY,
  gasBundleMayReplace,
  gasBundleTabs,
  fetchGasBundlePayload,
  mergeGasBundles,
} from '../_lib/gas-sheet.js';

/**
 * Rebuild `gas:all` from the gas workbook — the gas counterpart to
 * `refresh-water.js`: a separate route, key and cron so a gas-source outage
 * can never touch the fuel, electricity or water paths.
 *
 * EDGE, unlike the other five crons, and on purpose: the Hobby plan allows 12
 * Node (serverless) functions per deployment and the other crons plus the
 * OAuth/MCP routes already use all 12 — a thirteenth fails the deploy
 * (`exceeded_serverless_functions_per_deployment`). Edge functions do not
 * count. The workbook is ~33 tabs, which `/api/gas-bundle` already fetches
 * inline on the edge, so the edge time budget is ample.
 *
 * Web-style `handler(req)` — the edge signature. Vercel cron sends
 * `Authorization: Bearer ${CRON_SECRET}`; `x-cron-secret` is kept for manual
 * triggering (`gas/run_sync.sh`).
 */
export const config = {
  runtime: 'edge',
};

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export default async function handler(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return json(405, { error: 'Method not allowed' });
  }

  const expected = process.env.CRON_SECRET;
  const bearer = req.headers.get('authorization') || '';
  const legacy = req.headers.get('x-cron-secret') || '';
  if (!expected || (bearer !== `Bearer ${expected}` && legacy !== expected)) {
    return json(401, { error: 'Unauthorized cron invocation' });
  }

  const startedAt = Date.now();
  try {
    const incoming = await fetchGasBundlePayload({ source: 'cron/refresh-gas' });
    const last = await kvGetBundle(GAS_KV_LAST_KEY);
    const bundle = mergeGasBundles(incoming, last);
    const tabs = gasBundleTabs(bundle);
    const quality = bundleSheetQuality(bundle, tabs, GAS_QUALITY_POLICY);

    /* A half-empty workbook must not be able to overwrite a good one; the
       same gate every utility cron applies. */
    if (!gasBundleMayReplace(bundle, last)) {
      return json(502, {
        ok: false,
        tookMs: Date.now() - startedAt,
        error: 'Bundle quality check failed; KV not updated',
        filled: quality.filled,
        total: quality.total,
        emptyTabs: quality.emptyTabs.slice(0, 12),
      });
    }

    /* Short TTL on the fresh key so it lapses between cron runs and traffic
       triggers a background rebuild — same rhythm as the other utilities. */
    const storedBytes = await kvSetBundle(GAS_KV_KEY, bundle, { ex: 3 * 60 * 60 });
    await kvSetBundle(GAS_KV_LAST_KEY, bundle);
    const kvVerified = Boolean(await kvGetBundle(GAS_KV_KEY));

    return json(200, {
      ok: true,
      tookMs: Date.now() - startedAt,
      sheetsCount: tabs.length,
      filled: quality.filled,
      total: quality.total,
      kvConfigured: kvReady(),
      kvVerified,
      storedBytes,
      fetchedAt: bundle.fetchedAt,
    });
  } catch (err) {
    return json(500, {
      ok: false,
      tookMs: Date.now() - startedAt,
      error: err && err.message ? String(err.message) : String(err),
    });
  }
}
