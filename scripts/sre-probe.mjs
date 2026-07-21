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
 * The probe calls `/api/v1/*` with no key and no Origin — deliberately, so it
 * tests the same path a stranger gets. That makes it indistinguishable from a
 * real anonymous caller in the shadow counters, and it runs after every deploy.
 * Naming ourselves keeps `scripts/shadow-report.mjs` honest: `shadowClientFamily`
 * files this UA under `self`, which the report excludes from its verdict.
 */
const PROBE_UA = 'petrolprice-sre-probe/1 (+https://petrolprice.xyz)';

async function timed(url, init) {
  const t0 = performance.now();
  const res = await fetch(url, Object.assign({ redirect: 'follow', headers: { 'user-agent': PROBE_UA } }, init || {}));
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
    headers: { 'user-agent': PROBE_UA },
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

  const report = {
    ts: new Date().toISOString(),
    base,
    http,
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
    console.log(`\nVerdict: ${report.pass ? 'PASS' : 'FAIL'}`);
    process.exit(report.pass ? 0 : 1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
