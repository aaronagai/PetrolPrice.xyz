import { kvReady } from '../_lib/kv-rest.js';
import { kvGetBundle, kvSetBundle } from '../_lib/bundle-kv.js';
import { bundleSheetQuality } from '../_lib/bundle-quality.js';
import {
  ELECTRICITY_KV_KEY,
  ELECTRICITY_KV_LAST_KEY,
  ELECTRICITY_QUALITY_POLICY,
  electricityBundleMayReplace,
  electricityBundleTabs,
  fetchElectricityBundlePayload,
  mergeElectricityBundles,
} from '../_lib/electricity-sheet.js';

export const config = {
  runtime: 'nodejs',
  // Same reason as refresh-prices: a full workbook fan-out takes tens of
  // seconds and the Hobby default duration would kill it mid-run.
  maxDuration: 300,
};

/**
 * Rebuild `electricity:all` from the EV workbook — the electric counterpart to
 * `refresh-prices.js`, deliberately a separate route, a separate key and a
 * separate cron so an EV-source outage can never touch the fuel path.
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
    const incoming = await fetchElectricityBundlePayload({ source: 'cron/refresh-electricity' });
    const last = await kvGetBundle(ELECTRICITY_KV_LAST_KEY);
    const bundle = mergeElectricityBundles(incoming, last);
    const tabs = electricityBundleTabs(bundle);
    const quality = bundleSheetQuality(bundle, tabs, ELECTRICITY_QUALITY_POLICY);

    /* The gate is the whole reason this route exists rather than the edge
       function writing KV on its own: a half-empty workbook must not be able
       to overwrite a good one. Expansion below the 80% ratio is allowed when
       the new book is strictly fuller than last-known-good — otherwise adding
       Yes rows on Overview bricks the refresh and the site stays on Malaysia. */
    if (!electricityBundleMayReplace(bundle, last)) {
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
       triggers a background rebuild — same rhythm as `prices:all`. Household
       tariffs move quarterly at best, so this is about picking up sheet edits
       the same day, not about intraday prices. */
    const storedBytes = await kvSetBundle(ELECTRICITY_KV_KEY, bundle, { ex: 3 * 60 * 60 });
    await kvSetBundle(ELECTRICITY_KV_LAST_KEY, bundle);
    const kvVerified = Boolean(await kvGetBundle(ELECTRICITY_KV_KEY));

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
