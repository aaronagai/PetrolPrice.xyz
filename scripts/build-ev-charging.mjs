#!/usr/bin/env node
/**
 * Merges electricity tariffs with live fuel prices into the per-market
 * comparison payload. See EV-CHARGING-PLAN.md.
 *
 *   node scripts/build-ev-charging.mjs              # build + write
 *   node scripts/build-ev-charging.mjs --dry-run    # report only
 *   node scripts/build-ev-charging.mjs --electricity-snapshot path.json
 *   node scripts/build-ev-charging.mjs --refresh-electricity-snapshot
 *
 * TWO bundles, two workbooks, deliberately independent:
 *
 *   fuel        /api/home-bundle        → data/prices-snapshot.json
 *   electricity /api/electricity-bundle → data/electricity-snapshot.json
 *
 * Each has the same belt-and-braces fallback the market-page build uses, so a
 * build never depends on the site being up. Electricity has one further tier:
 * the committed registries (`data/home-electricity-rates.json`,
 * `data/ev-charging-networks.json`) that used to be the only source. They still
 * cover markets the workbook does not — 23 markets of hand-read operator
 * tariffs among them — so they are merged rather than replaced. Dropping them
 * to "go live" would make the site smaller, which is not an upgrade.
 *
 * Writes the data layer and the /electricity pages. The dashboard "Charge vs
 * fill" card is still v1 scope in the plan and not built yet.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMarkets, ORIGIN, reportInvertedFx, urlSlug } from './lib/market-data.mjs';
import { buildMarketCharging, publishesHouseholdPrice } from './lib/ev-charging.mjs';
import { buildElectricityMarkets, seriesStats } from './lib/electricity-data.mjs';
import { renderIndex } from './lib/ev-page.mjs';
import {
  electricityBundleReadable,
  fetchElectricityBundlePayload,
  looksLikeElectricityBundle,
} from '../api/_lib/electricity-sheet.js';
import { COUNTRIES } from '../api/_lib/v1-common.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SNAPSHOT = path.join(ROOT, 'data', 'prices-snapshot.json');
const OUT = path.join(ROOT, 'assets', 'ev-charging-data.json');
const PAGE_DIR = path.join(ROOT, 'electricity');

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

const ELECTRICITY_SNAPSHOT =
  argValue('--electricity-snapshot') ||
  process.env.PPX_ELECTRICITY_SNAPSHOT ||
  path.join(ROOT, 'data', 'electricity-snapshot.json');

const BUNDLE_URL = process.env.PPX_BUNDLE_URL || `${ORIGIN}/api/home-bundle`;
const ELECTRICITY_BUNDLE_URL = process.env.PPX_ELECTRICITY_BUNDLE_URL || null;
const DRY = process.argv.includes('--dry-run');
const REFRESH_ELECTRICITY_SNAPSHOT = process.argv.includes('--refresh-electricity-snapshot');
const TODAY = new Date().toISOString().slice(0, 10);

async function loadBundle() {
  try {
    const res = await fetch(BUNDLE_URL, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bundle = await res.json();
    if (!bundle || !bundle.sheets) throw new Error('bundle has no sheets');
    console.log(`  bundle: fetched from ${BUNDLE_URL}`);
    return bundle;
  } catch (err) {
    console.warn(`  bundle: fetch failed (${err.message}); falling back to snapshot`);
    if (!fs.existsSync(SNAPSHOT)) throw new Error('No bundle and no snapshot — cannot build.');
    return JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
  }
}

/**
 * The electricity bundle, same pattern — with one difference at the end.
 *
 * The fuel build throws when it has neither bundle nor snapshot, because
 * without fuel prices there is no site. Here there is a third source that
 * predates the pipeline and still works, so a missing bundle degrades to the
 * committed registries with a loud warning instead of failing the build. The
 * transition must not be able to take /electricity down.
 */
/**
 * The bundle URL with a per-build cache key appended.
 *
 * `/api/electricity-bundle` is served `s-maxage=21600`, so the CDN will hand a
 * build a six-hour-old copy — and did: a deploy made minutes after the workbook
 * was re-expanded rendered every page from the pre-expansion bundle, with no
 * error anywhere to say so. A build is the one caller that must never be served
 * from cache; it is rendering static pages that then outlive the cache entry.
 *
 * A unique query string is a distinct CDN cache key, which is the only lever
 * that works from the client side — request `Cache-Control` is advisory and the
 * edge is free to ignore it. KV still absorbs the cost, so this is one origin
 * fan-out per deploy, not per reader.
 */
function bundleUrlForBuild(url) {
  const u = new URL(url);
  u.searchParams.set('build', String(Date.now()));
  return u.toString();
}

function snapshotFallback(err) {
  console.warn(`  electricity: fetch failed (${err.message}); falling back to snapshot`);
  if (!fs.existsSync(ELECTRICITY_SNAPSHOT)) {
    console.warn(
      `  electricity: no snapshot at ${path.relative(ROOT, ELECTRICITY_SNAPSHOT)} — ` +
        'building from the committed registries only',
    );
    return null;
  }
  const bundle = JSON.parse(fs.readFileSync(ELECTRICITY_SNAPSHOT, 'utf8'));
  if (!looksLikeElectricityBundle(bundle)) {
    console.warn('  electricity: snapshot is not a bundle — building from the committed registries only');
    return null;
  }
  console.log(
    `  electricity: snapshot ${path.relative(ROOT, ELECTRICITY_SNAPSHOT)} ` +
      `(${Object.keys(bundle.sheets).length} tabs, fetched ${bundle.fetchedAt || 'unknown'})`,
  );
  return bundle;
}

function maybeWriteSnapshot(bundle) {
  const bootstrap = !fs.existsSync(ELECTRICITY_SNAPSHOT);
  if (!DRY && (bootstrap || REFRESH_ELECTRICITY_SNAPSHOT)) {
    fs.mkdirSync(path.dirname(ELECTRICITY_SNAPSHOT), { recursive: true });
    fs.writeFileSync(ELECTRICITY_SNAPSHOT, JSON.stringify(bundle));
    console.log(
      `  electricity: snapshot ${bootstrap ? 'created' : 'refreshed'} → ${path.relative(ROOT, ELECTRICITY_SNAPSHOT)}`,
    );
  }
}

async function loadElectricityFromUrl(url) {
  const res = await fetch(bundleUrlForBuild(url), { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bundle = await res.json();
  if (!looksLikeElectricityBundle(bundle)) throw new Error('bundle has no sheets');
  console.log(`  electricity: fetched from ${url} (${Object.keys(bundle.sheets).length} tabs)`);
  maybeWriteSnapshot(bundle);
  return bundle;
}

/**
 * Prefer the live workbook over `/api/electricity-bundle`.
 *
 * KV can be a serveable one-market leftover from before Overview grew; a build
 * that trusted that API would keep rendering Malaysia while the sheet already
 * lists a hundred live tabs. Tests that set `PPX_ELECTRICITY_BUNDLE_URL` still
 * go through that URL (including the offline closed-port case).
 */
async function loadElectricityBundle() {
  if (ELECTRICITY_BUNDLE_URL) {
    try {
      return await loadElectricityFromUrl(ELECTRICITY_BUNDLE_URL);
    } catch (err) {
      return snapshotFallback(err);
    }
  }

  try {
    const bundle = await fetchElectricityBundlePayload({ source: 'build-ev-charging' });
    if (!electricityBundleReadable(bundle)) {
      throw new Error(
        `sheet fan-out not readable (${Object.keys(bundle.sheets || {}).length} tabs)`,
      );
    }
    console.log(
      `  electricity: fetched from Google Sheet (${Object.keys(bundle.sheets).length} tabs)`,
    );
    maybeWriteSnapshot(bundle);
    return bundle;
  } catch (err) {
    try {
      return await loadElectricityFromUrl(`${ORIGIN}/api/electricity-bundle`);
    } catch {
      return snapshotFallback(err);
    }
  }
}

/**
 * Sheet tariffs on top of the committed registry, per market.
 *
 * A sheet row for a network we already carry replaces it — same operator, newer
 * read. Everything else survives, which is what keeps the 23 hand-curated
 * markets on the site while the workbook only carries Malaysian operators.
 */
function mergeNetworks(iso2, committed, sheetNetworks) {
  const fromSheet = sheetNetworks || [];
  const seen = new Set(fromSheet.map((n) => n.network.toLowerCase()));
  const kept = committed.filter((n) => n.iso2 === iso2 && !seen.has(String(n.network).toLowerCase()));
  return [...fromSheet.map((n) => ({ ...n, iso2 })), ...kept];
}

const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * The pending list is hand-maintained against the committed registry, so the
 * moment the sheet starts supplying operators it goes out of date — and out of
 * date in the worst direction: the page would print "we have not yet verified
 * Gentari" directly above a Gentari tariff read this morning. A `todo` entry is
 * therefore only still missing if nothing we publish answers to that name.
 *
 * Matched on alphanumerics with the slash aliases split out, because the two
 * lists are written by different hands: `ChargEV / TNB Electron` in the pending
 * list is `ChargEV` on the sheet. Substring matching is allowed only from four
 * characters up — "Mer" is a real Norwegian network, and a three-letter
 * substring would happily claim it was covered by anything containing "mer".
 */
function stillMissing(todoNetwork, published) {
  const aliases = String(todoNetwork).split('/').map(normName).filter(Boolean);
  return !published.some((n) => {
    const name = normName(n.network);
    return aliases.some(
      (a) => name === a || (a.length >= 4 && (name.includes(a) || a.includes(name))),
    );
  });
}

function money(n, currency) {
  if (n == null) return '—';
  const sym = { EUR: '€', GBP: '£', USD: '$' }[currency] || `${currency} `;
  return `${sym}${n.toFixed(2)}`;
}

/** At most this many series on one chart before it stops being readable. */
const MAX_HISTORY_SERIES = 4;

/**
 * The market's price history, ready to render.
 *
 * Left in the currency the workbook published it in — see the header of
 * `electricity-data.mjs`. The home series leads because every market has one;
 * operator series follow, longest first, and only where there is more than one
 * reading. A single dot is not a history.
 *
 * One chart, one currency. The workbook is re-denominating markets from USD to
 * local, and `readMarketTab` has already trimmed each series to the unit its
 * latest reading is in — but two series on the same tab can still land on
 * opposite sides of that migration. The home series sets the axis and anything
 * quoted differently is left off, because the alternative is a chart whose
 * lines are in different money.
 */
/**
 * The market's household tariffs, each carrying the per-100 km figure the index
 * ranks on.
 *
 * `buildMarketCharging` computes per-100 km for the headline tariff only, from
 * the battery efficiency and metering losses. Rather than re-derive those
 * constants here — two copies of an assumption is how they drift — each extra
 * tariff is scaled from the headline by the ratio of their per-kWh prices. The
 * relation is linear (kWh per 100 km × price per kWh), so this is exact, not an
 * approximation.
 *
 * Markets with one tariff, which is all but Malaysia, return a single entry and
 * the scaling is a no-op.
 */
function homeRatesFor(result, live, home) {
  const list = live && live.homeRates && live.homeRates.length ? live.homeRates : home ? [home] : [];
  const head = (result.charging || []).find((c) => c.kind === 'home') || null;
  if (!head || !Number.isFinite(head.perKwh) || head.perKwh <= 0 || !Number.isFinite(head.per100km)) {
    return list;
  }
  return list.map((h) =>
    Number.isFinite(h.amount)
      ? { ...h, per100km: +((head.per100km * h.amount) / head.perKwh).toFixed(2) }
      : h,
  );
}

function historyFor(live) {
  const usable = live.series.filter((s) => s.points.length > 1);
  if (!usable.length) return null;

  const home = usable.filter((s) => s.kind === 'home');
  const operators = usable
    .filter((s) => s.kind !== 'home')
    .sort((a, b) => b.points.length - a.points.length);
  const ordered = [...home, ...operators];

  const currency = ordered[0].currency || live.seriesCurrency;
  const sameUnit = ordered.filter((s) => (s.currency || live.seriesCurrency) === currency);
  const series = sameUnit.slice(0, MAX_HISTORY_SERIES).map((s) => ({
    ...s,
    stats: seriesStats(s.points),
  }));

  return {
    currency,
    fx: live.seriesFx,
    series,
    stats: series[0].stats,
    /* Series we hold but are not drawing, so the page can stay quiet about the
       cap while the build stays honest about it. */
    omittedSeries: usable.length - series.length,
    /* Readings dropped for being in another currency. The page says so: a chart
       that stops in 2020 with no explanation looks like missing data, and this
       one is a deliberate refusal to plot two currencies on one axis. */
    omittedPoints: live.droppedPoints || 0,
  };
}

async function main() {
  console.log('build-ev-charging');

  const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ev-charging-networks.json'), 'utf8'));
  const homeRates = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'home-electricity-rates.json'), 'utf8'));
  const [bundle, elecBundle] = await Promise.all([loadBundle(), loadElectricityBundle()]);
  const { markets } = buildMarkets(bundle);

  const elec = elecBundle
    ? buildElectricityMarkets(elecBundle, {
        fuelMarkets: markets,
        catalog: COUNTRIES.map((c) => ({
          iso2: c.iso2,
          name: c.name,
          slug: urlSlug(c.name),
          currency: c.currency,
          fx: null,
        })),
        committedRates: homeRates.rates,
        today: TODAY,
        /* When the workbook was last read. Rows that carry no `verified` column
           are judged against this rather than the period they price — see
           `verifiedOf`. A stale snapshot therefore ages its own contents, which
           is the behaviour we want from a fallback. */
        readAt: (elecBundle.fetchedAt || '').slice(0, 10) || null,
      })
    : { markets: {}, warnings: [], skipped: [] };

  if (elecBundle) {
    const fromSheet = Object.values(elec.markets).filter((m) => m.homeRateFrom === 'sheet').length;
    const withHistory = Object.values(elec.markets).filter((m) =>
      m.series.some((s) => s.points.length > 1),
    ).length;
    console.log(
      `  electricity: ${Object.keys(elec.markets).length} market(s) read ` +
        `(${fromSheet} home rate(s) from the sheet, ${withHistory} with history, ${elec.skipped.length} skipped)`,
    );
  }

  /* Markets in progress count too: one with a home rate and nothing but pending
     networks still belongs in the report, or the gap is invisible. */
  const covered = [
    ...new Set([
      ...registry.networks.map((n) => n.iso2),
      ...Object.keys(homeRates.rates),
      ...Object.keys(elec.markets),
    ]),
  ].sort();
  console.log(`  registry: ${registry.networks.length} tariffs across ${covered.join(', ')} (${registry.todo.length} pending)`);

  const out = {};
  const allWarnings = [...elec.warnings];

  for (const iso2 of covered) {
    const market = markets.find((m) => m.iso2 === iso2);
    if (!market) {
      allWarnings.push(`${iso2}: no fuel prices in the bundle; charging rows built without a comparison`);
    }

    const live = elec.markets[iso2] || null;
    /* Sheet first, committed registry behind it — see `chooseHomeRate`, which
       has already decided between them for markets the sheet covers. */
    const home = (live && live.homeRate) || homeRates.rates[iso2] || null;
    const networks = mergeNetworks(iso2, registry.networks, live ? live.networks : []);

    const missingMajor = registry.todo
      .filter((t) => t.major && (t.iso2 || []).includes(iso2))
      .map((t) => t.network)
      .filter((name) => stillMissing(name, networks));

    const result = buildMarketCharging({
      iso2,
      today: TODAY,
      networks,
      homeRate: home,
      fuel: market
        ? { currency: market.currency, date: market.latest.date, prices: market.latest.prices }
        : null,
      missingMajor,
    });

    out[iso2] = {
      ...result,
      name: market ? market.name : live && live.name ? live.name : iso2,
      slug: market ? market.slug : live && live.slug ? live.slug : iso2.toLowerCase(),
      fuelAsOf: market ? market.latest.date : null,
      region: market && market.region ? market.region : null,
      /* Utility / tariff label for the index row — replaces the geographic
         region subtitle (e.g. "Southeast Asia") with who supplies the kWh. */
      provider: home && home.provider ? home.provider : null,
      /* Multiply local → USD. The index ranks these markets against each other,
         and a column interleaving €0.10 with CZK 7.85 is not a ranking.
         buildMarkets() has already oriented this; see orientFxRate. */
      fx: market ? market.fx : null,
      series: live && Array.isArray(live.series) ? live.series : [],
      /* The rate the page actually used, whichever tier it came from — so the
         renderer never has to re-derive precedence. */
      homeRate: home,
      homeRateFrom: live ? live.homeRateFrom : home ? 'committed' : null,
      /* Every household tariff in the market, headline first — one entry for
         all but the markets billed by more than one utility. The index lists a
         row per entry, so a country with three utilities appears three times
         rather than behind whichever one happened to rank first. */
      homeRates: homeRatesFor(result, live, home),
      history: live ? historyFor(live) : null,
    };
    allWarnings.push(...result.warnings);

    /* ---- report ---- */
    const cur = result.cheapestCharge ? result.cheapestCharge.currency : '';
    console.log(`\n  ${iso2} ${market ? market.name : ''} — cost per 100 km`);
    for (const row of result.charging) {
      const flags = [row.stale ? 'STALE' : null, row.converted ? `converted @${row.assumedKw}kW` : null]
        .filter(Boolean)
        .join(' ');
      const mark = row === result.cheapestCharge ? '←' : ' ';
      console.log(
        `    ${money(row.per100km, row.currency).padStart(8)}  ${row.label.padEnd(16)} ${String(row.perKwh).padStart(6)}/kWh ${mark} ${flags}`,
      );
    }
    for (const row of result.fuel) {
      console.log(`    ${money(row.per100km, row.currency).padStart(8)}  ${row.label.padEnd(16)} ${String(row.perLitre).padStart(6)}/L`);
    }
    if (result.savingPer100km != null) {
      const verdict =
        result.savingPer100km > 0
          ? `charging saves ${money(result.savingPer100km, cur)} per 100 km vs the cheapest fuel`
          : `fuel is cheaper by ${money(Math.abs(result.savingPer100km), cur)} per 100 km`;
      console.log(`    → ${verdict}`);
    }
    /* Since coverage gates the claim rather than the page, "missing a major
       network" no longer implies blocked — say which it is. */
    const note = result.indexable
      ? result.missingMajor.length
        ? `  (not yet covering: ${result.missingMajor.join(', ')})`
        : ''
      : result.claimsRanking && !result.coverageComplete
        ? `  (blocked — ranks networks but missing ${result.missingMajor.join(', ')})`
        : '  (blocked)';
    console.log(`    indexable: ${result.indexable}${note}`);
  }

  if (allWarnings.length) {
    console.log('\n  warnings:');
    for (const w of allWarnings) console.log(`    ! ${w}`);
  }

  reportInvertedFx(markets);

  if (DRY) {
    console.log('\n  --dry-run: nothing written');
    return;
  }

  /* A market earns a page by having a household rate, not by having any rate at
     all. These pages publish the household electricity price; a market with only
     public-charging tariffs has nothing to say on that question, and saying it
     anyway is not a gap — it is a wrong answer. Germany, once its household rate
     was removed, headlined a Fastned rapid-charging figure of €0.690 under "What
     electricity costs in Germany": a commercial rate roughly double the domestic
     one, presented as the national price, on an indexable page.

     `charging.length > 0` was the right gate while this priced cost-to-charge,
     where any rate answered the question. It stopped being right when the
     product changed.

     Computed here rather than beside the page loop because the JSON below is a
     public artifact at /assets/ev-charging-data.json. Writing 24 markets into it
     while publishing 1 would have the file contradict the site. */
  const publishable = Object.values(out).filter(publishesHouseholdPrice);

  fs.writeFileSync(
    OUT,
    JSON.stringify({
      updated_at: bundle.updated_at || null,
      electricity_fetched_at: elecBundle ? elecBundle.fetchedAt || null : null,
      electricity_source: elecBundle ? elecBundle.source || null : 'committed-registries',
      built: TODAY,
      convention: registry.convention,
      assumptions: { kwhPer100km: 18, lPer100km: 7.0 },
      markets: Object.fromEntries(publishable.map((m) => [m.iso2, m])),
    }),
  );
  console.log(`\n  wrote assets/ev-charging-data.json (${publishable.length} markets)`);

  /* Pages. Only markets that actually have a charging row get one — a page whose
     table is nothing but petrol prices is a fuel page with a misleading title. */
  fs.mkdirSync(PAGE_DIR, { recursive: true });
  /* No per-market pages. A market row opens a pull-up card on the index — the
     same component the fuel markets use in the dashboard — so a separate page
     per market would be a second, divergent copy of the same figures. */
  fs.writeFileSync(path.join(PAGE_DIR, 'index.html'), renderIndex(publishable, {
    today: TODAY,
    usdRates: Object.fromEntries(
      [['USD', 1], ...markets.filter((m) => m.currency && Number.isFinite(m.fx) && m.fx > 0).map((m) => [m.currency, m.fx])],
    ),
  }));

  const indexableCount = publishable.filter((m) => m.indexable).length;
  console.log(`\n  wrote /electricity (${publishable.length} market(s), ${indexableCount} indexable)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
