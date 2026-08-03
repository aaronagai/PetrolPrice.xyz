#!/usr/bin/env node
/**
 * Builds /ai-prices — the price of intelligence, in the shape of the dashboard
 * table: grade tabs where the fuel tabs go, cheapest first, one comparable unit,
 * a change column that reads down-is-good.
 *
 *   node scripts/build-ai-prices.mjs              # fetch, record, render
 *   node scripts/build-ai-prices.mjs --dry-run    # report only, write nothing
 *   node scripts/build-ai-prices.mjs --no-record  # render without touching history
 *
 * Two things this writes, and only one of them is the page:
 *
 *   ai-prices/index.html          rebuilt every deploy, disposable
 *   data/ai-prices-history.csv    append-only, one row per model per day
 *
 * The CSV is the asset. Nobody archives token prices — vendors reprice and
 * rewrite the page the same day — so the series exists only because we write it
 * down, and it can never be back-filled. Appending is idempotent per date, so
 * five deploys in a day record one row, not five.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  rowsFromFeed,
  rankRows,
  pctChange,
  formatPrice,
  bookCost,
  formatBookCost,
  historyRows,
  parseHistoryCsv,
  toCsvLine,
  HISTORY_HEADER,
  BASKET,
} from './lib/ai-prices.mjs';
import { head, siteHeader, siteFooter, esc } from './lib/market-page.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FEED_URL = 'https://openrouter.ai/api/v1/models';
const REGISTRY = join(ROOT, 'data', 'ai-models-registry.json');
const SNAPSHOT = join(ROOT, 'data', 'ai-prices-snapshot.json');
const HISTORY = join(ROOT, 'data', 'ai-prices-history.csv');
const OUT_DIR = join(ROOT, 'ai-prices');
const CSS_V = 'ai-2';

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const NO_RECORD = argv.includes('--no-record');

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Live feed, falling back to the last snapshot. A build must never fail because
 * a third party is having a bad afternoon — the same break-glass rule as
 * data/prices-snapshot.json for the fuel bundle.
 */
async function loadFeed() {
  try {
    const res = await fetch(FEED_URL, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`feed ${res.status}`);
    const json = await res.json();
    if (!json || !Array.isArray(json.data) || !json.data.length) throw new Error('feed empty');
    if (!DRY) writeFileSync(SNAPSHOT, JSON.stringify(json));
    return { feed: json, live: true };
  } catch (err) {
    if (!existsSync(SNAPSHOT)) throw new Error(`feed unavailable and no snapshot: ${err.message}`);
    process.stderr.write(`build-ai-prices: feed failed (${err.message}), using snapshot\n`);
    return { feed: JSON.parse(readFileSync(SNAPSHOT, 'utf8')), live: false };
  }
}

function loadHistory() {
  if (!existsSync(HISTORY)) return [];
  return parseHistoryCsv(readFileSync(HISTORY, 'utf8'));
}

function recordToday(rows, history, date) {
  if (history.some((r) => r.date === date)) return { added: 0, already: true };
  const fresh = historyRows(rows, date);
  if (!fresh.length) return { added: 0, already: false };
  const body = fresh.map(toCsvLine).join('\n') + '\n';
  if (!DRY && !NO_RECORD) {
    if (existsSync(HISTORY)) writeFileSync(HISTORY, readFileSync(HISTORY, 'utf8') + body);
    else writeFileSync(HISTORY, HISTORY_HEADER + '\n' + body);
  }
  return { added: fresh.length, already: false };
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

function changeCell(pct) {
  if (pct == null) return '<span class="ai-chg ai-chg--none">—</span>';
  const rounded = Math.round(pct * 10) / 10;
  if (rounded === 0) return '<span class="ai-chg">0.0%</span>';
  const down = rounded < 0;
  const arrow = down ? '▼' : '▲';
  /* Down is good news — the driver's mapping in DESIGN.md, and for a buyer of
     tokens a price cut is exactly the same kind of good news. */
  return `<span class="ai-chg ${down ? 'ai-chg--down' : 'ai-chg--up'}">${arrow} ${Math.abs(rounded).toFixed(1)}%</span>`;
}

/**
 * "Qwen" over "Qwen3.7 Flash" reads as a stutter — the provider is already the
 * line above, exactly as the market name is above the region on the dashboard.
 * Drop a leading brand word from the model label when it repeats.
 */
function modelLabel(row) {
  const brand = row.providerName.split(/\s+/)[0];
  const stripped = row.model.replace(new RegExp(`^${brand}\\s+`, 'i'), '');
  return stripped || row.model;
}

function renderRow(row, rank, history, gradeLabels) {
  const pct = pctChange(history, row.id, row.blended, 30);
  const grade = gradeLabels[row.grade] || row.grade;
  return `<tr class="app-home-row ai-row" data-grade="${esc(row.grade)}">
  <td class="app-home-td app-home-td--rank">${rank}</td>
  <td class="app-home-td app-home-td--name">
    <div class="app-home-region-cell">${providerMark(row)}
      <div class="app-home-region-label">
        <span class="app-home-region-country">${esc(row.providerName)}</span>
        <span class="app-home-region-place-row"><span class="app-home-region-place">${esc(modelLabel(row))} · ${esc(grade)}</span></span>
      </div>
    </div>
  </td>
  <td class="app-home-td app-home-td--price"><span class="ai-price">${formatPrice(row.blended)}</span><span class="ai-price-unit">/Mtok</span></td>
  <td class="app-home-td app-home-td--chg">${changeCell(pct)}</td>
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
        `data-grade="${g.id}" aria-selected="${i === 0}">${g.label}</button>`,
    )
    .join('\n                ');

  const pageHead = head({
    title: 'The price of intelligence — AI token prices | PetrolPrice.xyz',
    description:
      'What a million AI tokens costs today, by provider and grade — blended 3:1 input to output, list price. Tracked daily, the way we track petrol.',
    canonical: 'https://petrolprice.xyz/ai-prices/',
  }).replace('</head>', `  <link rel="stylesheet" href="/assets/ai-prices.css?v=${CSS_V}" />\n</head>`);

  return `${pageHead}
${siteHeader('Intelligence')}
  <main class="ai-main">
    <h1 class="ai-title">The price of intelligence</h1>
    <p class="ai-lede">USD per million tokens, blended ${BASKET.input}:${BASKET.output} input to output, list price.
      The same table we use for petrol, with model grades where the fuel grades go.</p>

    <div class="ai-table-card">
      <nav class="app-home-fuel-tabs ai-tabs" aria-label="Model grade">
        <div class="app-home-fuel-tabs-scroll" role="presentation">
                ${tabs}
        </div>
      </nav>

      <div class="app-home-table-outer">
        <table class="app-home-table ai-table" aria-label="AI token prices">
          <thead>
            <tr>
              <th class="app-home-th app-home-th--rank" scope="col">#</th>
              <th class="app-home-th app-home-th--name" scope="col">Model</th>
              <th class="app-home-th app-home-th--price" scope="col">Price</th>
              <th class="app-home-th app-home-th--chg" scope="col">1M %</th>
            </tr>
          </thead>
          <tbody id="ai-tbody">
${ranked.map((r, i) => renderRow(r, i + 1, history, gradeLabels)).join('\n')}
          </tbody>
        </table>
      </div>

      <p class="ai-foot">
        ≈ ${formatBookCost(anchor.read)} to read a 300-page book at ${esc(regular.model)} rates,
        ${formatBookCost(anchor.write)} to write one.
      </p>
    </div>

    <p class="ai-meta">
      ${ranked.length} models · ${live ? 'updated' : 'last verified'} ${esc(date)} ·
      basket: ${BASKET.input}:${BASKET.output} input:output, list price, no caching or batch discounts ·
      <a href="/methodology/">Methodology</a>
    </p>
    <p class="ai-meta ai-meta--caveat">
      A token is not a litre. Models burn different numbers of tokens for the same job — a reasoning
      model bills for thinking you never see — so a cheaper price per token does not always mean a
      cheaper answer. We publish the metered price, not a score.
    </p>
  </main>
${siteFooter()}
  <script>
    /* Grade tabs filter in place — no fetch, the rows are already here. */
    (function () {
      var tabs = document.querySelectorAll('.ai-tabs .app-home-fuel-tab');
      var rows = document.querySelectorAll('#ai-tbody .ai-row');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var grade = tab.getAttribute('data-grade');
          tabs.forEach(function (t) {
            var on = t === tab;
            t.classList.toggle('app-home-fuel-tab--active', on);
            t.setAttribute('aria-selected', String(on));
          });
          var rank = 0;
          rows.forEach(function (row) {
            var show = grade === 'all' || row.getAttribute('data-grade') === grade;
            row.hidden = !show;
            if (show) {
              rank += 1;
              row.querySelector('.app-home-td--rank').textContent = String(rank);
            }
          });
        });
      });
    })();
  </script>
</body>
</html>
`;
}

async function main() {
  const registry = JSON.parse(readFileSync(REGISTRY, 'utf8'));
  const { feed, live } = await loadFeed();
  const rows = rowsFromFeed(registry, feed);
  const ranked = rankRows(rows);
  const missing = rows.filter((r) => r.missing);
  const date = todayIso();

  const history = loadHistory();
  const rec = recordToday(rows, history, date);

  /* Today's rows are not in the loaded history, and a change measured against
     today would be 0% for everything. Feed the renderer the prior days only. */
  const html = renderPage({ registry, rows, history, live, date });

  if (!DRY) {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'index.html'), html);
  }

  process.stdout.write(
    `build-ai-prices: ${ranked.length} models ranked` +
      (missing.length ? `, ${missing.length} missing from feed (${missing.map((m) => m.id).join(', ')})` : '') +
      `, history ${rec.already ? 'already has ' + date : '+' + rec.added + ' rows'}` +
      (live ? '' : ', SNAPSHOT FALLBACK') +
      (DRY ? ' [dry run]' : '') +
      '\n',
  );

  /* A registry entry the feed cannot price is a tracked model that vanished.
     Worth failing a --dry-run check on, not worth failing a deploy over. */
  if (missing.length > rows.length / 3) {
    process.stderr.write('build-ai-prices: more than a third of tracked models are unpriced\n');
    process.exit(1);
  }
}

main().catch((err) => {
  process.stderr.write(`build-ai-prices: ${err.message}\n`);
  process.exit(1);
});
