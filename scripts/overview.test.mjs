/**
 * /home: the slow tiles' builder and the page's wiring.
 *
 *   node scripts/overview.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { COUNTRIES } from '../api/_lib/v1-common.js';
import { urlSlug } from './lib/market-data.mjs';

import { aiTile, jetTile, utilityTile } from './lib/overview-data.mjs';
import { renderOverviewPage } from './lib/overview-page.mjs';

/* ---------- utility ranking: USD, cheapest first, only markets with a rate ---------- */
{
  const u = utilityTile({
    markets: {
      MY: { name: 'Malaysia', fx: 0.24, homeRates: [{ amount: 0.27, currency: 'MYR', period: '2026-02-01' }] },
      DE: { name: 'Germany', fx: 1.15, homeRates: [{ amount: 0.39, currency: 'EUR', period: '2025-07-01' }] },
      US: { name: 'United States', homeRates: [{ amount: 0.18, currency: 'USD' }] },
      XX: { name: 'Nowhere', homeRates: [{ amount: 3, currency: 'XXX' }] },
      ZZ: { name: 'Empty', homeRates: [] },
    },
  });
  assert.equal(u.n, 3, 'a market with no USD rate is shown but not ranked');
  assert.equal(u.markets.MY.rank, 1, 'MYR 0.27 = USD 0.065 is cheapest');
  assert.equal(u.markets.US.rank, 2, 'USD needs no rate');
  assert.equal(u.markets.DE.rank, 3);
  assert.equal(u.markets.XX.rank, null);
  assert.equal(u.cheapest.iso2, 'MY');
  assert.equal(u.dearest.iso2, 'DE');
  assert.ok(!u.markets.ZZ, 'no household figure, no entry');
}

/* ---------- a year's change: rhythm-aware, never across a hole in the series ---------- */
{
  const mk = (pts) => ({ markets: { XX: { name: 'X', fx: 1, homeRates: [{ amount: pts[pts.length - 1][1], currency: 'USD', provider: 'P' }],
    series: [{ label: 'P', kind: 'home', points: pts.map(([date, value]) => ({ date, value, tier: 'household' })) }] } } });
  const semi = [['2018-01-01', 1], ['2018-07-01', 1], ['2019-01-01', 1], ['2019-07-01', 1], ['2020-01-01', 1], ['2026-07-01', 2]];
  assert.equal(utilityTile(mk(semi)).markets.XX.yoy, null, 'six-year hole: no "yearly" change');
  const steady = [['2024-01-01', 1], ['2024-07-01', 1], ['2025-01-01', 1], ['2025-07-01', 1.1]];
  assert.equal(utilityTile(mk(steady)).markets.XX.yoy, 10, 'one year back: +10%');
  const rare = [['2011-07-15', 0.23], ['2026-02-01', 0.2727]];
  assert.equal(utilityTile(mk(rare)).markets.XX.yoy, 18.6, 'a tariff that never moved until now');
}

/* ---------- jet: barrels to litres, month on month ---------- */
{
  const j = jetTile({ rows: [{ m: '2026-08', jet: 156.41 }, { m: '2026-09', jet: 181.65 }] });
  assert.equal(j.latest.m, '2026-09');
  assert.equal(j.latest.usdL, 1.143, '181.65 / 158.987 L');
  assert.equal(j.change1m, 16.1);
  assert.equal(jetTile({ rows: [] }), null);
}

/* ---------- ai: tolerates an empty book ---------- */
{
  const a = aiTile({ sheets: {} }, { today: '2026-09-25' });
  assert.deepEqual(a.advanced, []);
  assert.equal(a.models, 0);
}

/* ---------- the page ---------- */
{
  const html = renderOverviewPage({ built: '2026-09-25' });
  assert.match(html, /<link rel="canonical" href="https:\/\/app\.petrolprice\.xyz\/" \/>/, 'Home is the app root');
  assert.match(html, /<meta name="robots" content="noindex" \/>/, 'the dashboard at /petrol stays the indexed page');
  assert.match(html, /data-ov="near-unit"/, 'the near-you table names its currency and unit');
  assert.match(html, /flag-icons\.min\.css/, 'tiles show flags');
  assert.match(html, /app-rail\.min\.js/, 'wears the app shell');
  for (const k of ['fuel', 'diesel', 'brent', 'jet', 'movers', 'near', 'electricity', 'gas', 'water', 'ai']) {
    assert.match(html, new RegExp(`data-ov="${k}"`), `${k} tile present`);
  }
  assert.match(html, /id="app-nav-overview-link"[^>]*data-current="1"/, 'Home is current in the phone menu');
  assert.doesNotMatch(html, /data-app-path="\/intelligence" data-current/, 'and Intelligence is not');
}

/* ---------- ⌘K search: every market's slug is one the dashboard's ?country= reads ---------- */
{
  /* Mirrors homeCountrySlug in assets/app-home-core.js, over the dashboard's
     own country names in assets/config.js. */
  const dashSlug = (n) =>
    n === "Côte d'Ivoire"
      ? 'ivory-coast'
      : n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const src = fs.readFileSync(new URL('../assets/config.js', import.meta.url), 'utf8');
  const dash = new Set([...src.matchAll(/name:\s*"([^"]+)"|name:\s*'([^']+)'/g)].map((m) => dashSlug(m[1] || m[2])));
  const missing = COUNTRIES.filter((c) => !dash.has(urlSlug(c.name))).map((c) => c.name);
  assert.deepEqual(missing, [], 'a search result would open the dashboard unfiltered');
}

/* ---------- routing: Home at the app root, the dashboard at /petrol ---------- */
{
  const v = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  for (const host of ['app.petrolprice.xyz', 'app.staging.petrolprice.xyz']) {
    const on = (r) => (r.has || []).some((h) => h.type === 'host' && h.value === host);
    const root = v.rewrites.find((r) => on(r) && r.source === '/');
    assert.equal(root && root.destination, '/home', `${host}: / serves Home`);
    assert.ok(v.rewrites.some((r) => on(r) && /petrol/.test(r.source) && r.destination === '/app'), `${host}: /petrol serves the dashboard`);
    const q = v.redirects.filter((r) => on(r) && r.source === '/' && r.destination === '/petrol').map((r) => r.has.find((h) => h.type === 'query').key);
    assert.ok(q.includes('country') && q.includes('fuel') && q.includes('market'), `${host}: old /?country= links reach the dashboard`);
  }
}

console.log('overview: all checks passed');
