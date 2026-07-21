/**
 * GET /api/admin/shadow?days=7 → the shadow-mode counters `api/_lib/api-auth.js`
 * writes while `PPX_API_KEYS_ENFORCED` is off.
 *
 * This is the evidence for one decision: turn key enforcement on, or wait. It
 * reports who is calling `/api/v1/*` without a usable key, split by reason and
 * by client family, per UTC day.
 *
 * Read it as a **floor**. Anonymous responses stay CDN-cacheable, so only the
 * requests that actually reach a function are counted. Zero across a week is a
 * genuine "nobody is out there"; a small number is not a small caller.
 *
 * Auth matches the cron endpoint: `Authorization: Bearer ${CRON_SECRET}`, or
 * `x-cron-secret`. Node handler, not Edge — it is called by hand, never hot.
 */
import { kvHGetAll, kvReady } from '../_lib/kv-rest.js';
import { enforcementEnabled, shadowBucketKey } from '../_lib/api-auth.js';

const MAX_DAYS = 45;

/**
 * UTC day keys, most recent first. Built by `shadowBucketKey` so a report reads
 * the same namespace its own deploy writes — a staging report shows staging
 * traffic, never production's.
 */
function bucketKeys(days, now = new Date()) {
  const out = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(now.getTime() - i * 86400000);
    out.push({ date: d.toISOString().slice(0, 10), key: shadowBucketKey(d) });
  }
  return out;
}

/** `reason|path|client` → `{ reason, path, client }`, tolerant of junk fields. */
function parseField(field) {
  const [reason = 'unknown', path = 'other', client = 'other'] = String(field).split('|');
  return { reason, path, client };
}

function addTo(map, key, n) {
  map[key] = (map[key] || 0) + n;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const expected = process.env.CRON_SECRET;
  const bearer = req.headers['authorization'] || '';
  const legacy = req.headers['x-cron-secret'] || req.headers['cron_secret'] || '';
  if (!expected || (bearer !== `Bearer ${expected}` && legacy !== expected)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (!kvReady()) {
    res.status(503).json({ ok: false, error: 'KV not configured' });
    return;
  }

  const requested = Number.parseInt(String(req.query?.days ?? '7'), 10);
  const days = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), MAX_DAYS) : 7;

  const buckets = bucketKeys(days);
  const hashes = await Promise.all(buckets.map((b) => kvHGetAll(b.key)));

  const byReason = {};
  const byClient = {};
  const byPath = {};
  const daily = [];
  let total = 0;

  buckets.forEach((bucket, i) => {
    const hash = hashes[i] || {};
    let dayTotal = 0;
    const dayByClient = {};
    for (const [field, raw] of Object.entries(hash)) {
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) continue;
      const { reason, path, client } = parseField(field);
      addTo(byReason, reason, n);
      addTo(byClient, client, n);
      addTo(byPath, path, n);
      addTo(dayByClient, client, n);
      dayTotal += n;
      total += n;
    }
    daily.push({ date: bucket.date, total: dayTotal, byClient: dayByClient });
  });

  // The whole point of the exercise: crawlers would not care if we started
  // rejecting them, and our own probe is not a customer. Everything left is a
  // caller who might notice.
  const wouldAffectHumans = total - (byClient.bot || 0) - (byClient.self || 0);

  res.setHeader('Cache-Control', 'private, no-store');
  res.status(200).json({
    ok: true,
    enforcementEnabled: enforcementEnabled(),
    days,
    generatedAt: new Date().toISOString(),
    total,
    nonBotTotal: wouldAffectHumans,
    byReason,
    byClient,
    byPath,
    daily,
    note: 'Counts are a floor — anonymous responses are CDN-cached, so only requests reaching a function are counted.',
  });
}
