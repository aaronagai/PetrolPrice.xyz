#!/usr/bin/env node
/**
 * Builds app.petrolprice.xyz/intelligence — the price of intelligence, wearing
 * the dashboard: the app's own stylesheets and chrome, grade tabs where the fuel
 * tabs go, cheapest first, one comparable unit, a change column that reads
 * down-is-good.
 *
 *   node scripts/build-intelligence.mjs                                   # fetch the workbook, render
 *   node scripts/build-intelligence.mjs --dry-run                         # report only, write nothing
 *   node scripts/build-intelligence.mjs --refresh-intelligence-snapshot   # re-baseline the fallback
 *   PPX_INTELLIGENCE_BUNDLE_URL=… reads /api/intelligence-bundle instead of the workbook
 *
 * The record is the IntelligencePrice.xyz workbook, the same way the fuel,
 * electricity and water sheets are the record: the pipeline in
 * ~/Library/Application Support/PetrolPrice/intelligence/ reads the feed once a
 * day and appends a row to a provider's tab when a model's price moved. This
 * build only reads — the workbook directly, as build-water does, with
 * data/intelligence-snapshot.json as the break-glass fallback so a deploy never
 * depends on Google being up. It writes one thing, intelligence/index.html,
 * rebuilt every deploy and disposable.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  rowsFromBundle,
  rankRows,
  pctChange,
  formatPrice,
  bookCost,
  formatBookCost,
  BASKET,
} from './lib/ai-prices.mjs';
import { esc } from './lib/market-page.mjs';
import { pageHead, appHeader, appFooterAndMenu } from './lib/intelligence-page.mjs';
import {
  fetchIntelligenceBundlePayload,
  intelligenceBundleReadable,
  looksLikeIntelligenceBundle,
} from '../api/_lib/intelligence-sheet.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT = process.env.PPX_INTELLIGENCE_SNAPSHOT || join(ROOT, 'data', 'intelligence-snapshot.json');
const BUNDLE_URL = process.env.PPX_INTELLIGENCE_BUNDLE_URL || null;
const OUT_DIR = join(ROOT, 'intelligence');

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const REFRESH_SNAPSHOT = argv.includes('--refresh-intelligence-snapshot');
const TODAY = new Date().toISOString().slice(0, 10);

function snapshotFallback(err) {
  process.stderr.write(`build-intelligence: workbook fetch failed (${err.message}), using snapshot\n`);
  if (!existsSync(SNAPSHOT)) throw new Error(`workbook unavailable and no snapshot at ${SNAPSHOT}`);
  const bundle = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
  if (!looksLikeIntelligenceBundle(bundle)) throw new Error('snapshot is not a bundle');
  return { bundle, live: false };
}

/**
 * The workbook, or the committed snapshot. A build must never fail because
 * Google is having a bad afternoon — the same break-glass rule as
 * data/prices-snapshot.json for the fuel bundle.
 */
async function loadBundle() {
  try {
    let bundle;
    if (BUNDLE_URL) {
      const u = new URL(BUNDLE_URL);
      u.searchParams.set('build', String(Date.now()));
      const res = await fetch(u, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      bundle = await res.json();
    } else {
      bundle = await fetchIntelligenceBundlePayload({ source: 'build-intelligence' });
    }
    if (!intelligenceBundleReadable(bundle)) throw new Error('bundle failed the readability gate');
    const bootstrap = !existsSync(SNAPSHOT);
    if (!DRY && (bootstrap || REFRESH_SNAPSHOT)) {
      mkdirSync(dirname(SNAPSHOT), { recursive: true });
      writeFileSync(SNAPSHOT, JSON.stringify(bundle));
      process.stdout.write(`build-intelligence: snapshot ${bootstrap ? 'created' : 'refreshed'} → ${SNAPSHOT}\n`);
    }
    return { bundle, live: true };
  } catch (err) {
    return snapshotFallback(err);
  }
}

const LOGO_DIR = join(ROOT, 'assets', 'vendor', 'ai-logos');

/**
 * The chip in the slot the market flag occupies on the dashboard. simple-icons
 * does not carry OpenAI, xAI, Amazon or Cohere, so those get a monogram rather
 * than a hand-drawn approximation of somebody's trademark.
 */
function providerMark(row) {
  const slug = row.provider;
  if (existsSync(join(LOGO_DIR, `${slug}.svg`))) {
    /* Masked, not <img>: the marks are painted in `currentColor`, and an SVG
       loaded through <img> is its own document — currentColor there resolves to
       black and the chip renders black-on-black in dark mode. As a mask the
       glyph takes the row's text colour and follows the theme. */
    return (
      `<span class="ai-mark" aria-hidden="true">` +
      `<span class="ai-mark-glyph" style="--ai-mark-src:url('/assets/vendor/ai-logos/${slug}.svg')"></span>` +
      `</span>`
    );
  }
  return `<span class="ai-mark ai-mark--monogram" aria-hidden="true">${esc(row.providerName.charAt(0))}</span>`;
}


function sinceHtml(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  const d = new Date(`${iso}T00:00:00Z`);
  const label = d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `<span class="ppx-freshness ppx-freshness--since"> <span data-i18n="ai.sinceMonth">since</span> ${esc(label)}</span>`;
}

/** The dashboard's change cell. Down is green: a price cut is good news. */
function pctCellHtml(p) {
  if (p == null || !Number.isFinite(p)) return '<span class="app-dsh-pct app-dsh-pct--na">—</span>';
  const up = p > 0.0001;
  const down = p < -0.0001;
  const arrow = up ? '▲' : down ? '▼' : '';
  const cls = up ? 'app-dsh-pct app-dsh-pct--up' : down ? 'app-dsh-pct app-dsh-pct--down' : 'app-dsh-pct app-dsh-pct--flat';
  return `<span class="${cls}">${arrow ? `${arrow} ` : ''}${esc(Math.abs(p).toFixed(1) + '%')}</span>`;
}

/* i18n keys for the registry's grades (assets/i18n/*.json). */
const GRADE_KEY = { all: 'table.all', entry: 'fuel.entry', regular: 'fuel.regular', advanced: 'ai.advanced' };

function renderRow(row, rank, history, gradeLabels) {
  const grade = gradeLabels[row.grade] || row.grade;
  const chg = pctChange(history, row.id, row.blended, 30, TODAY);
  return `<tr class="app-home-row ai-row" data-grade="${esc(row.grade)}" data-price="${row.blended}" data-model="${esc(row.model.toLowerCase())}" data-input="${row.input}" data-cache="${Number.isFinite(row.cacheRead) ? row.cacheRead : ''}" data-output="${row.output}" data-chg="${chg == null ? '' : chg}">
  <td class="app-home-td app-home-td--rank">${rank}</td>
  <td class="app-home-td app-home-td--name">
    <div class="app-home-region-cell">${providerMark(row)}
      <div class="app-home-region-label">
        <span class="app-home-region-country">${esc(row.model)}</span>
        <span class="app-home-region-place-row"><span class="app-home-region-place">${esc(row.providerName)} · <span data-i18n="${GRADE_KEY[row.grade] || ''}">${esc(grade)}</span></span></span>
      </div>
    </div>
  </td>
  <td class="app-home-td intel-td--rate">${formatPrice(row.input)}</td>
  <td class="app-home-td intel-td--rate">${Number.isFinite(row.cacheRead) ? formatPrice(row.cacheRead) : '<span class="intel-none">—</span>'}</td>
  <td class="app-home-td intel-td--rate">${formatPrice(row.output)}</td>
  <td class="app-home-td app-home-td--price"><span class="ai-price">${formatPrice(row.blended)}</span>${sinceHtml(row.since)}</td>
  <td class="app-home-td app-home-td--chg">${pctCellHtml(chg)}</td>
</tr>`;
}

function renderPage({ registry, rows, history, live, date }) {
  const ranked = rankRows(rows);
  const grades = [{ id: 'all', label: 'All' }, ...(registry.grades || [])];
  const gradeLabels = Object.fromEntries((registry.grades || []).map((g) => [g.id, g.label]));
  const regular = ranked.filter((r) => r.grade === 'regular')[0] || ranked[0];
  const anchor = bookCost(regular.input, regular.output);

  const tabs = grades
    .map(
      (g, i) =>
        `<button type="button" role="tab" class="app-home-fuel-tab${i === 0 ? ' app-home-fuel-tab--active' : ''}" ` +
        `data-grade="${g.id}" aria-selected="${i === 0}"${GRADE_KEY[g.id] ? ` data-i18n="${GRADE_KEY[g.id]}"` : ''}>${g.label}</button>`,
    )
    .join('\n                ');

  return `${pageHead({
    title: 'The price of intelligence — AI token prices | PetrolPrice.xyz',
    description:
      'What a million AI tokens costs today, by provider and grade — blended 3:1 input to output, list price. Tracked daily, the way we track petrol.',
  })}
${appHeader()}
      <div class="intel-head">
        <h1 class="intel-title" data-i18n="ai.title">The price of intelligence</h1>
        <p class="intel-lede" data-i18n="ai.lede" data-i18n-vars='${esc(JSON.stringify({ in: BASKET.input, out: BASKET.output }))}'>USD per million tokens, blended ${BASKET.input}:${BASKET.output} input to output, list price.</p>
      </div>

      <nav class="app-home-fuel-tabs intel-tabs" aria-label="Model grade">
        <div class="app-home-fuel-tabs-scroll" role="presentation">
                ${tabs}
        </div>
      </nav>

      <div class="app-home-table-outer">
        <table class="app-home-table intel-table" aria-label="AI token prices">
          <thead>
            <tr>
              <th class="app-home-th app-home-th--rank" scope="col">#</th>
              <th class="app-home-th app-home-th--name app-home-th--sortable" data-sort-col="model" scope="col">
                <button type="button" class="app-home-col-head-btn" aria-label="Sort by model" data-i18n="ai.model">Model</button>
              </th>
              <th class="app-home-th intel-th--rate app-home-th--sortable" data-sort-col="input" scope="col">
                <button type="button" class="app-home-col-head-btn" aria-label="Sort by input price" data-i18n="ai.in">In</button>
              </th>
              <th class="app-home-th intel-th--rate app-home-th--sortable" data-sort-col="cache" scope="col">
                <button type="button" class="app-home-col-head-btn" aria-label="Sort by cached input price" data-i18n="ai.cache">Cache</button>
              </th>
              <th class="app-home-th intel-th--rate app-home-th--sortable" data-sort-col="output" scope="col">
                <button type="button" class="app-home-col-head-btn" aria-label="Sort by output price" data-i18n="ai.out">Out</button>
              </th>
              <th class="app-home-th app-home-th--price app-home-th--sortable" data-sort-col="price" scope="col" aria-sort="ascending">
                <button type="button" class="app-home-col-head-btn app-home-col-head-btn--active" aria-label="Sort by blended price">Mtok</button>
              </th>
              <th class="app-home-th app-home-th--chg app-home-th--sortable" data-sort-col="chg" scope="col">
                <button type="button" class="app-home-col-head-btn" aria-label="Sort by one-month change">1M %</button>
              </th>
            </tr>
          </thead>
          <tbody id="ai-tbody">
${ranked.map((r, i) => renderRow(r, i + 1, history, gradeLabels)).join('\n')}
          </tbody>
        </table>
      </div>

      <p class="intel-foot" data-i18n="ai.book" data-i18n-vars='${esc(JSON.stringify({ read: formatBookCost(anchor.read), write: formatBookCost(anchor.write), model: regular.model }))}'>
        ≈ ${formatBookCost(anchor.read)} to read a 300-page book at ${esc(regular.model)} rates,
        ${formatBookCost(anchor.write)} to write one.
      </p>

      <p class="intel-meta" data-i18n-html="${live ? 'ai.metaLive' : 'ai.metaLast'}" data-i18n-vars='${esc(JSON.stringify({ n: ranked.length, date, in: BASKET.input, out: BASKET.output }))}'>
        ${ranked.length} models · ${live ? 'read from the record' : 'last read'} ${esc(date)} ·
        basket: ${BASKET.input}:${BASKET.output} input:output, list price, no caching or batch discounts ·
        <a href="/methodology/">Methodology</a>
      </p>
      <p class="intel-meta intel-meta--caveat" data-i18n="ai.caveat">
        A token is not a litre. Models burn different numbers of tokens for the same job — a reasoning
        model bills for thinking you never see — so a cheaper price per token does not always mean a
        cheaper answer. We publish the metered price, not a score.
      </p>
${appFooterAndMenu()}
  <script>
    /* Grade tabs and column sort, both in place: every row is already in the
       HTML, so this only hides and reorders what is here. Sorting follows the
       dashboard's contract — click a heading to sort by it, click the active
       one again to reverse. */
    (function () {
      var tbody = document.getElementById('ai-tbody');
      var rows = [].slice.call(tbody.querySelectorAll('.ai-row'));
      var tabs = [].slice.call(document.querySelectorAll('.intel-tabs .app-home-fuel-tab'));
      var heads = [].slice.call(document.querySelectorAll('.intel-table th[data-sort-col]'));
      var grade = 'all';
      var sortCol = 'price';
      var sortAsc = true;

      var ATTR = { price: 'data-price', input: 'data-input', cache: 'data-cache', output: 'data-output', chg: 'data-chg' };

      function key(row) {
        if (sortCol === 'model') return row.getAttribute('data-model');
        var raw = row.getAttribute(ATTR[sortCol]);
        /* A model that publishes no cache rate, or no month-old price to change
           against, sorts last either way — an unpublished rate is not a rate of zero. */
        if (!raw) return null;
        return parseFloat(raw);
      }

      function apply() {
        var shown = rows.filter(function (row) {
          return grade === 'all' || row.getAttribute('data-grade') === grade;
        });
        shown.sort(function (a, b) {
          var ka = key(a), kb = key(b);
          if (ka === null && kb === null) return 0;
          if (ka === null) return 1;
          if (kb === null) return -1;
          var cmp = typeof ka === 'string' ? ka.localeCompare(kb) : ka - kb;
          return sortAsc ? cmp : -cmp;
        });
        rows.forEach(function (row) { row.hidden = true; });
        shown.forEach(function (row, i) {
          row.hidden = false;
          row.querySelector('.app-home-td--rank').textContent = String(i + 1);
          tbody.appendChild(row);
        });
        heads.forEach(function (th) {
          var on = th.getAttribute('data-sort-col') === sortCol;
          th.setAttribute('aria-sort', on ? (sortAsc ? 'ascending' : 'descending') : 'none');
          var btn = th.querySelector('.app-home-col-head-btn');
          if (btn) btn.classList.toggle('app-home-col-head-btn--active', on);
        });
      }

      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          grade = tab.getAttribute('data-grade');
          tabs.forEach(function (t) {
            var on = t === tab;
            t.classList.toggle('app-home-fuel-tab--active', on);
            t.setAttribute('aria-selected', String(on));
          });
          apply();
        });
      });

      heads.forEach(function (th) {
        var col = th.getAttribute('data-sort-col');
        th.addEventListener('click', function () {
          if (sortCol === col) sortAsc = !sortAsc;
          else { sortCol = col; sortAsc = true; }
          apply();
        });
      });

      apply();
    })();
  </script>
</body>
</html>
`;
}

async function main() {
  const { bundle, live } = await loadBundle();
  const { registry, rows, history } = rowsFromBundle(bundle, { today: TODAY });
  const ranked = rankRows(rows);
  const missing = rows.filter((r) => r.missing);
  const date = String(bundle.fetchedAt || '').slice(0, 10) || TODAY;

  if (!ranked.length) throw new Error('no priced models in the bundle');
  const html = renderPage({ registry, rows, history, live, date });

  if (!DRY) {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'index.html'), html);
  }

  process.stdout.write(
    `build-intelligence: ${ranked.length} models ranked` +
      (missing.length ? `, ${missing.length} tracked but unpriced (${missing.map((m) => m.id).join(', ')})` : '') +
      `, record read ${date}` +
      (live ? '' : ', SNAPSHOT FALLBACK') +
      (DRY ? ' [dry run]' : '') +
      '\n',
  );

  /* A registry entry with no row is a tracked model the pipeline never priced.
     Worth failing a --dry-run check on, not worth failing a deploy over. */
  if (missing.length > rows.length / 3) {
    process.stderr.write('build-intelligence: more than a third of tracked models are unpriced\n');
    process.exit(1);
  }
}

main().catch((err) => {
  process.stderr.write(`build-intelligence: ${err.message}\n`);
  process.exit(1);
});
