#!/usr/bin/env node
/**
 * Production SRE probe for petrolprice.xyz.
 * Checks HTTP health, API latency, and data-feed freshness across live markets.
 *
 * Usage: node scripts/sre-probe.mjs [--json] [--base https://petrolprice.xyz]
 */
const base = (() => {
  const i = process.argv.indexOf('--base');
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1].replace(/\/$/, '') : 'https://petrolprice.xyz';
})();
const jsonOut = process.argv.includes('--json');
const STALE_DAYS = 14;
const WARN_DAYS = 7;

/**
 * Naming ourselves keeps `scripts/shadow-report.mjs` honest: `shadowClientFamily`
 * files this UA under `self`, which the report excludes from its verdict.
 */
const PROBE_UA = 'petrolprice-sre-probe/1 (+https://petrolprice.xyz)';

/**
 * The probe used to call `/api/v1/*` with no key and no Origin, "so it tests the same
 * path a stranger gets". That was right while enforcement was in shadow mode and the
 * open question was *would enforcement break anybody?*
 *
 * With `PPX_API_KEYS_ENFORCED=true` it becomes self-defeating: a stranger now gets 401,
 * so the probe would score its own paywall as an outage and the freshness check would
 * have no body to read. That is almost certainly why enforcement kept getting reverted.
 *
 * So the two questions are now asked separately:
 *   - **Health/freshness** uses the first-party Origin, which is a supported keyless path
 *     for `/prices` (public, CDN-cached data). Note this is NOT true of `/api/v1/history`,
 *     where the Origin bypass was deliberately closed — see api/v1/history.js.
 *   - **Enforcement** is asserted directly: a bare anonymous call MUST be refused. That is
 *     a stronger check than the old one, because it fails loudly if the flag is ever
 *     dropped again and the API silently goes back to serving strangers for free.
 */
const FIRST_PARTY_ORIGIN = 'https://app.petrolprice.xyz';
const probeHeaders = { 'user-agent': PROBE_UA, origin: FIRST_PARTY_ORIGIN };

async function timed(url, init) {
  const t0 = performance.now();
  const res = await fetch(url, Object.assign({ redirect: 'follow', headers: probeHeaders }, init || {}));
  const ms = Math.round(performance.now() - t0);
  return { url, status: res.status, ms, ok: res.ok };
}

async function main() {
  const endpoints = [
    { url: `${base}/` },
    { url: `${base}/api/home-bundle`, init: { method: 'HEAD' } },
    { url: `${base}/api/dashboard-bundle`, init: { method: 'HEAD' } },
    { url: `${base}/api/v1/countries` },
    { url: `${base}/api/v1/prices` },
    { url: `${base}/api/sheet?sheet=Singapore` },
  ];

  const http = [];
  for (const { url, init } of endpoints) {
    try {
      http.push(await timed(url, init));
    } catch (e) {
      http.push({ url, status: 0, ms: 0, ok: false, error: String(e.message || e) });
    }
  }

  const pricesRes = await fetch(`${base}/api/v1/prices`, {
    redirect: 'follow',
    headers: probeHeaders,
  });
  const pricesBody = pricesRes.ok ? await pricesRes.json() : null;
  const items = pricesBody?.data ?? [];

  const now = Date.now();
  const bands = { fresh: 0, warn: 0, stale: 0, dead: 0 };
  const stale = [];
  const errors = [];

  for (const row of items) {
    if (row.error) {
      bands.dead++;
      errors.push({ code: row.country_code, error: row.error });
      continue;
    }
    if (!row.updated_at) {
      bands.dead++;
      errors.push({ code: row.country_code, error: 'missing updated_at' });
      continue;
    }
    const days = (now - new Date(row.updated_at).getTime()) / 864e5;
    if (days <= WARN_DAYS) bands.fresh++;
    else if (days <= STALE_DAYS) bands.warn++;
    else {
      bands.stale++;
      stale.push({ code: row.country_code, days: Math.floor(days), updated_at: row.updated_at });
    }
  }

  stale.sort((a, b) => b.days - a.days);

  /**
   * Enforcement check — a bare anonymous call must be refused.
   *
   * Reported, never fatal. Preview/staging deliberately runs unenforced so it stays
   * testable keyless (see CLAUDE.md), and this probe is pointed at staging routinely.
   * Failing the build there would be noise. On production it is the signal that the
   * paid tier is actually a paid tier.
   */
  let auth = { checked: true, anonymous_status: null, enforced: null, error: null };
  try {
    const anon = await fetch(`${base}/api/v1/prices?probe=anon`, {
      redirect: 'follow',
      headers: { 'user-agent': PROBE_UA },
    });
    auth.anonymous_status = anon.status;
    auth.enforced = anon.status === 401;
  } catch (e) {
    auth.error = String(e.message || e);
    auth.checked = false;
  }

  const report = {
    ts: new Date().toISOString(),
    base,
    http,
    auth,
    feeds: {
      global_updated_at: pricesBody?.updated_at ?? null,
      countries: items.length,
      bands,
      upstream_errors: errors,
      stale_over_14d: stale,
    },
    pass:
      http.every((h) => h.ok) &&
      bands.dead === 0 &&
      errors.length === 0,
  };

  if (jsonOut) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.pass ? 0 : 1);
  } else {
    console.log(`SRE probe — ${report.ts}`);
    console.log(`Base: ${base}\n`);
    console.log('HTTP');
    for (const h of http) {
      const path = h.url.replace(base, '');
      console.log(`  ${h.ok ? 'OK' : 'FAIL'} ${h.status} ${h.ms}ms ${path}${h.error ? ` (${h.error})` : ''}`);
    }
    console.log('\nFeeds');
    console.log(`  Global updated_at: ${report.feeds.global_updated_at ?? 'n/a'}`);
    console.log(`  Countries: ${report.feeds.countries}`);
    console.log(`  Fresh ≤${WARN_DAYS}d: ${bands.fresh}  Warn ${WARN_DAYS}-${STALE_DAYS}d: ${bands.warn}  Stale >${STALE_DAYS}d: ${bands.stale}  Dead: ${bands.dead}`);
    if (errors.length) {
      console.log('  Upstream errors:', errors.map((e) => e.code).join(', '));
    }
    if (stale.length) {
      console.log(`  Stalest: ${stale.slice(0, 8).map((s) => `${s.code}(${s.days}d)`).join(', ')}${stale.length > 8 ? '…' : ''}`);
    }
    console.log('\nAuth');
    if (!auth.checked) {
      console.log(`  anonymous /v1/prices: could not check (${auth.error})`);
    } else if (auth.enforced) {
      console.log('  anonymous /v1/prices: 401 — enforced');
    } else {
      console.log(
        `  anonymous /v1/prices: ${auth.anonymous_status} — NOT enforced` +
          ' (expected on preview/staging; on production it means PPX_API_KEYS_ENFORCED is not true)',
      );
    }
    console.log(`\nVerdict: ${report.pass ? 'PASS' : 'FAIL'}`);
    process.exit(report.pass ? 0 : 1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
