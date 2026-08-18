#!/usr/bin/env node
/**
 * Traffic report across both analytics sources: PostHog and Vercel Web Analytics.
 *
 * Built for the sponsorship media kit — the numbers an advertiser asks for first
 * are "how many people, from where, on which pages". Both sources are queried
 * because they disagree in useful ways: Vercel counts every request that reaches
 * the edge, PostHog only counts browsers that ran JS and were not blocking it.
 * The gap between them is roughly your bot-and-blocker rate, and quoting the
 * LOWER of the two to a sponsor is the honest move.
 *
 * Credentials live OUTSIDE the repo, next to the other PetrolPrice secrets
 * (cron-secret.txt), for the same reason bd-store does: anything committed to
 * git is undeletable in practice.
 *
 *   ~/Library/Application Support/PetrolPrice/analytics-credentials.json
 *
 *   {
 *     "posthogKey":       "phx_…",   // Personal API key, scope: Query Read
 *     "posthogProjectId": "12345",
 *     "vercelToken":      "…"        // Vercel account token, scope: read
 *   }
 *
 * Env vars override the file: PPX_POSTHOG_KEY, PPX_POSTHOG_PROJECT_ID,
 * PPX_VERCEL_TOKEN, PPX_VERCEL_PROJECT_ID, PPX_VERCEL_TEAM_ID.
 *
 * The PPX_ prefix on the Vercel vars is deliberate — Vercel's own build
 * environment injects VERCEL_* names, and a collision there would make this
 * behave differently on a deploy than it does locally.
 *
 * Usage:
 *   node scripts/analytics-report.mjs                 # last 30 days
 *   node scripts/analytics-report.mjs --days 90
 *   node scripts/analytics-report.mjs --json          # machine-readable
 *   node scripts/analytics-report.mjs --source posthog|vercel
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const CRED_PATH = join(
  homedir(),
  'Library',
  'Application Support',
  'PetrolPrice',
  'analytics-credentials.json',
);

/** Project linkage is committed by the Vercel CLI and is not a secret. */
const VERCEL_LINK_PATH = join(process.cwd(), '.vercel', 'project.json');

const PROD_HOSTS = ['petrolprice.xyz', 'www.petrolprice.xyz', 'app.petrolprice.xyz'];

const POSTHOG_HOST = 'https://us.posthog.com'; // assets/posthog.js inits against us.i.posthog.com
const VERCEL_API = 'https://api.vercel.com/v1/query/web-analytics';

// ---------------------------------------------------------------- config

function readJsonIfPresent(path) {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    console.warn(`! could not parse ${path}: ${err.message}`);
    return {};
  }
}

function loadConfig() {
  const file = readJsonIfPresent(CRED_PATH);
  const link = readJsonIfPresent(VERCEL_LINK_PATH);

  return {
    posthogKey: process.env.PPX_POSTHOG_KEY || file.posthogKey || '',
    posthogProjectId: process.env.PPX_POSTHOG_PROJECT_ID || file.posthogProjectId || '',
    vercelToken: process.env.PPX_VERCEL_TOKEN || file.vercelToken || '',
    // Fall back to the CLI's own linkage so the only thing you must supply is a token.
    vercelProjectId:
      process.env.PPX_VERCEL_PROJECT_ID || file.vercelProjectId || link.projectId || '',
    vercelTeamId: process.env.PPX_VERCEL_TEAM_ID || file.vercelTeamId || link.orgId || '',
  };
}

function parseArgs(argv) {
  const args = { days: 30, json: false, source: 'both', includeNonprod: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--days') args.days = Number(argv[++i]);
    else if (arg === '--json') args.json = true;
    else if (arg === '--source') args.source = argv[++i];
    else if (arg === '--include-nonprod') args.includeNonprod = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
  }
  if (!Number.isFinite(args.days) || args.days < 1) {
    throw new Error('--days must be a positive number');
  }
  return args;
}

const isoDay = (date) => date.toISOString().slice(0, 10);

// ---------------------------------------------------------------- posthog

/**
 * HogQL over the events table. Anonymous visitors still carry a distinct_id
 * (person_profiles is 'identified_only', so they never become persons), which
 * makes distinct_id the only usable visitor proxy here — count(DISTINCT person_id)
 * would silently collapse every anonymous reader into one.
 */
async function posthogQuery(cfg, sql) {
  const res = await fetch(`${POSTHOG_HOST}/api/projects/${cfg.posthogProjectId}/query/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.posthogKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query: sql } }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`PostHog ${res.status}: ${body.slice(0, 400)}`);
  }
  const json = await res.json();
  return json.results || [];
}

/**
 * Staging and localhost fire the same snippet as prod (same bundle, same project
 * key), so our own testing lands in the same counters. Measured 2026-08-18 that
 * was 263 of 1,245 pageviews — 21% — which is the difference between an honest
 * audience number and an embarrassing one. Excluded unless --include-nonprod.
 */
async function fetchPosthog(cfg, days, includeNonprod) {
  const since = `now() - INTERVAL ${days} DAY`;
  const prodOnly = includeNonprod
    ? ''
    : ` AND properties.$host IN (${PROD_HOSTS.map((h) => `'${h}'`).join(', ')})`;
  const base = `FROM events WHERE event = '$pageview' AND timestamp >= ${since}${prodOnly}`;

  // Always query hosts WITHOUT the prod filter — silently dropping traffic is how
  // the 21% overstatement happened in the first place. Show what was excluded.
  const allHostsBase = `FROM events WHERE event = '$pageview' AND timestamp >= ${since}`;

  const [totals, countries, pages, referrers, hosts] = await Promise.all([
    posthogQuery(
      cfg,
      `SELECT count() AS pageviews,
              count(DISTINCT distinct_id) AS visitors,
              count(DISTINCT properties.$session_id) AS sessions
       ${base}`,
    ),
    posthogQuery(
      cfg,
      `SELECT properties.$geoip_country_code AS country,
              count() AS pageviews,
              count(DISTINCT distinct_id) AS visitors
       ${base} GROUP BY country ORDER BY pageviews DESC LIMIT 15`,
    ),
    posthogQuery(
      cfg,
      `SELECT properties.$pathname AS path, count() AS pageviews
       ${base} GROUP BY path ORDER BY pageviews DESC LIMIT 15`,
    ),
    posthogQuery(
      cfg,
      `SELECT properties.$referring_domain AS referrer, count() AS pageviews
       ${base} GROUP BY referrer ORDER BY pageviews DESC LIMIT 10`,
    ),
    posthogQuery(
      cfg,
      `SELECT properties.$host AS host, count() AS pageviews,
              count(DISTINCT distinct_id) AS visitors
       ${allHostsBase} GROUP BY host ORDER BY pageviews DESC LIMIT 20`,
    ),
  ]);

  const [pageviews = 0, visitors = 0, sessions = 0] = totals[0] || [];
  return {
    pageviews,
    visitors,
    sessions,
    countries: countries.map(([country, pv, v]) => ({ country, pageviews: pv, visitors: v })),
    pages: pages.map(([path, pv]) => ({ path, pageviews: pv })),
    referrers: referrers.map(([referrer, pv]) => ({ referrer, pageviews: pv })),
    hosts: hosts.map(([host, pv, v]) => ({ host, pageviews: pv, visitors: v })),
    includeNonprod,
  };
}

// ---------------------------------------------------------------- vercel

async function vercelQuery(cfg, path, params) {
  const url = new URL(`${VERCEL_API}/${path}`);
  url.searchParams.set('projectId', cfg.vercelProjectId);
  if (cfg.vercelTeamId) url.searchParams.set('teamId', cfg.vercelTeamId);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const res = await fetch(url, { headers: { Authorization: `Bearer ${cfg.vercelToken}` } });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Vercel ${res.status}: ${body.slice(0, 400)}`);
  }
  return res.json();
}

async function fetchVercel(cfg, days) {
  const until = new Date();
  const since = new Date(until.getTime() - days * 86_400_000);
  const range = { since: isoDay(since), until: isoDay(until) };

  const [total, countries, routes] = await Promise.all([
    vercelQuery(cfg, 'visits/count', {}),
    vercelQuery(cfg, 'visits/aggregate', { ...range, by: 'country', limit: 15 }),
    vercelQuery(cfg, 'visits/aggregate', { ...range, by: 'requestPath', limit: 15 }),
  ]);

  return {
    // visits/count is lifetime-to-date, not windowed — labelled as such on output.
    lifetime: total.data || {},
    countries: (countries.data || []).map((r) => ({
      country: r.country,
      pageviews: r.pageviews,
      visitors: r.visitors,
    })),
    pages: (routes.data || []).map((r) => ({
      path: r.requestPath,
      pageviews: r.pageviews,
      visitors: r.visitors,
    })),
  };
}

// ---------------------------------------------------------------- output

const num = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n ?? '—'));

function printTable(rows, label, keyName) {
  if (!rows.length) {
    console.log(`  (no ${label.toLowerCase()})`);
    return;
  }
  const width = Math.max(...rows.map((r) => String(r[keyName] ?? '—').length), label.length);
  console.log(`  ${label.padEnd(width)}  ${'pageviews'.padStart(10)}  ${'visitors'.padStart(9)}`);
  for (const row of rows) {
    const key = String(row[keyName] ?? '—').padEnd(width);
    console.log(
      `  ${key}  ${num(row.pageviews).padStart(10)}  ${num(row.visitors ?? '—').padStart(9)}`,
    );
  }
}

function printReport(report, days) {
  console.log(`\nPetrolPrice.xyz — traffic, last ${days} days\n${'='.repeat(46)}`);

  if (report.posthog) {
    const p = report.posthog;
    console.log('\nPostHog (browsers that ran JS)');
    console.log(
      `  ${num(p.pageviews)} pageviews · ${num(p.visitors)} visitors · ${num(p.sessions)} sessions`,
    );
    console.log('\n  Top countries');
    printTable(p.countries, 'country', 'country');
    console.log('\n  Top pages');
    printTable(p.pages, 'path', 'path');
    console.log('\n  Top referrers');
    printTable(p.referrers, 'referrer', 'referrer');

    const excluded = (p.hosts || []).filter(
      (h) => !PROD_HOSTS.includes(String(h.host)),
    );
    if (excluded.length && !p.includeNonprod) {
      const pv = excluded.reduce((sum, h) => sum + h.pageviews, 0);
      console.log(`\n  Excluded ${num(pv)} non-production pageviews (staging + localhost):`);
      printTable(excluded, 'host', 'host');
    }
  }
  if (report.posthogError) console.log(`\nPostHog — FAILED: ${report.posthogError}`);

  if (report.vercel) {
    const v = report.vercel;
    console.log('\nVercel Web Analytics (edge-counted)');
    console.log(
      `  lifetime: ${num(v.lifetime.pageviews)} pageviews · ${num(v.lifetime.visitors)} visitors`,
    );
    console.log('\n  Top countries');
    printTable(v.countries, 'country', 'country');
    console.log('\n  Top pages');
    printTable(v.pages, 'path', 'path');
  }
  if (report.vercelError) console.log(`\nVercel — FAILED: ${report.vercelError}`);

  // The honest number for a media kit is the smaller one.
  if (report.posthog && report.vercel?.countries?.length) {
    const vercelWindowPv = report.vercel.countries.reduce((sum, r) => sum + (r.pageviews || 0), 0);
    if (vercelWindowPv > 0) {
      const ratio = report.posthog.pageviews / vercelWindowPv;
      const pct = (ratio * 100).toFixed(0);
      // The two rarely agree: PostHog misses blockers, Vercel's grouped rows drop
      // low-count dimensions into "Others" and its window is bucketed differently.
      // Either can come out ahead, so don't assert a cause — just name the gap.
      console.log(
        ratio < 1
          ? `\nPostHog sees ${pct}% of Vercel's count (the gap is bots + ad/JS blockers).`
          : `\nPostHog counts ${pct}% of Vercel's figure — they disagree by ` +
            `${Math.abs(report.posthog.pageviews - vercelWindowPv).toLocaleString('en-US')} pageviews.`,
      );
      console.log('Quote the LOWER of the two to a sponsor or advertiser.');
    }
  }
  console.log('');
}

// ---------------------------------------------------------------- main

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
    return;
  }

  const cfg = loadConfig();
  const report = { days: args.days };
  const wantPosthog = args.source === 'both' || args.source === 'posthog';
  const wantVercel = args.source === 'both' || args.source === 'vercel';

  if (wantPosthog) {
    if (!cfg.posthogKey || !cfg.posthogProjectId) {
      report.posthogError = `missing posthogKey / posthogProjectId (add them to ${CRED_PATH})`;
    } else {
      try {
        report.posthog = await fetchPosthog(cfg, args.days, args.includeNonprod);
      } catch (err) {
        report.posthogError = err.message;
      }
    }
  }

  if (wantVercel) {
    if (!cfg.vercelToken) {
      report.vercelError = `missing vercelToken (add it to ${CRED_PATH})`;
    } else if (!cfg.vercelProjectId) {
      report.vercelError = 'missing vercelProjectId and no .vercel/project.json to fall back on';
    } else {
      try {
        report.vercel = await fetchVercel(cfg, args.days);
      } catch (err) {
        report.vercelError = err.message;
      }
    }
  }

  if (args.json) console.log(JSON.stringify(report, null, 2));
  else printReport(report, args.days);

  // Non-zero only when every requested source failed — a partial read is still useful.
  const gotSomething = report.posthog || report.vercel;
  if (!gotSomething) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
