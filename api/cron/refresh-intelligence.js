import { kvReady } from '../_lib/kv-rest.js';
import { kvGetBundle, kvSetBundle } from '../_lib/bundle-kv.js';
import { bundleSheetQuality } from '../_lib/bundle-quality.js';
import {
  INTELLIGENCE_KV_KEY,
  INTELLIGENCE_KV_LAST_KEY,
  INTELLIGENCE_QUALITY_POLICY,
  intelligenceBundleMayReplace,
  intelligenceBundleTabs,
  fetchIntelligenceBundlePayload,
  mergeIntelligenceBundles,
} from '../_lib/intelligence-sheet.js';

export const config = {
  runtime: 'nodejs',
  // Same reason as refresh-prices: a full workbook fan-out takes tens of
  // seconds and the Hobby default duration would kill it mid-run.
  maxDuration: 300,
};

/**
 * Rebuild `ai:all` from the intelligence workbook — the token-price counterpart
 * to `refresh-prices.js`, deliberately a separate route, a separate key and a
 * separate cron so an outage here can never touch the fuel, electricity or water paths.
 *
 * Node-style `(req, res)`: the web-style `handler(req)` signature crashes on
 * this runtime (`req.headers.get` is not a function), which is how the fuel
 * cron once silently never ran. Vercel cron sends `Authorization: Bearer
 * ${CRON_SECRET}`; `x-cron-secret` is kept for manual triggering.
 *
 * Unlike the fuel workbook there is no hardcoded tab list — the Overview tab
 * declares its own markets, so adding one on the sheet side needs no deploy.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const expected = process.env.CRON_SECRET;
  const bearer = req.headers['authorization'] || '';
  const legacy = req.headers['x-cron-secret'] || req.headers['cron_secret'] || '';
  if (!expected || (bearer !== `Bearer ${expected}` && legacy !== expected)) {
    res.status(401).json({ error: 'Unauthorized cron invocation' });
    return;
  }

  const startedAt = Date.now();
  try {
    const incoming = await fetchIntelligenceBundlePayload({ source: 'cron/refresh-intelligence' });
    const last = await kvGetBundle(INTELLIGENCE_KV_LAST_KEY);
    const bundle = mergeIntelligenceBundles(incoming, last);
    const tabs = intelligenceBundleTabs(bundle);
    const quality = bundleSheetQuality(bundle, tabs, INTELLIGENCE_QUALITY_POLICY);

    /* The gate is the whole reason this route exists rather than the edge
       function writing KV on its own: a half-empty workbook must not be able
       to overwrite a good one. Expansion below the 80% ratio is allowed when
       the new book is strictly fuller than last-known-good — otherwise adding
       Yes rows on Overview bricks the refresh and the site stays on Malaysia. */
    if (!intelligenceBundleMayReplace(bundle, last)) {
      res.status(502).json({
        ok: false,
        tookMs: Date.now() - startedAt,
        error: 'Bundle quality check failed; KV not updated',
        filled: quality.filled,
        total: quality.total,
        emptyTabs: quality.emptyTabs.slice(0, 12),
      });
      return;
    }

    /* Short TTL on the fresh key so it lapses between cron runs and traffic
       triggers a background rebuild — same rhythm as `prices:all`. The pipeline
       reads the feed once a day, so this is about picking up a repricing the
       same day it lands on the sheet, not about intraday prices. */
    const storedBytes = await kvSetBundle(INTELLIGENCE_KV_KEY, bundle, { ex: 3 * 60 * 60 });
    await kvSetBundle(INTELLIGENCE_KV_LAST_KEY, bundle);
    const kvVerified = Boolean(await kvGetBundle(INTELLIGENCE_KV_KEY));

    res.status(200).json({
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
    res.status(500).json({
      ok: false,
      tookMs: Date.now() - startedAt,
      error: err && err.message ? String(err.message) : String(err),
    });
  }
}
