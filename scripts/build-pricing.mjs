#!/usr/bin/env node
/**
 * Renders every customer-facing price on the site from one file: data/plans.json.
 *
 * Why this exists rather than hand-maintained HTML: on 2026-08-23 the pricing spec had
 * been wrong for a month because a reprice never reached it, and a live Stripe checkout
 * charged $950 against a page advertising $490. Both were the same failure — a number
 * kept in two places. `/pricing` and the pricing block on `/mcp` are now generated, and
 * `scripts/pricing.test.mjs` asserts the file agrees with `TIERS`.
 *
 * Writes between `<!-- PRICING:START -->` / `<!-- PRICING:END -->` markers, so the rest
 * of each page stays hand-authored.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plans = JSON.parse(readFileSync(path.join(ROOT, 'data/plans.json'), 'utf8'));

const esc = (s) =>
  String(s == null ? '' : s).replace(/&(?![a-z]+;|#)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const money = (n) => '$' + Number(n).toLocaleString('en-US');

/** Per-day framing, from the annual price — the number that makes $49 feel small. */
function perDay(annual) {
  if (!annual) return null;
  const d = annual / 365;
  return d < 1 ? `${Math.round(d * 100)}c` : `$${d.toFixed(2)}`;
}

const ICONS = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2" stroke-linecap="round"/>',
  quote: '<path d="M7 15c-1.7 0-3-1.3-3-3s1.3-3 3-3 3 1.3 3 3c0 3-1.5 5-4 6M17 15c-1.7 0-3-1.3-3-3s1.3-3 3-3 3 1.3 3 3c0 3-1.5 5-4 6" stroke-linejoin="round"/>',
  lock: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  plug: '<path d="M9 3v6M15 3v6M6 9h12v3a6 6 0 0 1-12 0z" stroke-linejoin="round"/><path d="M12 18v3" stroke-linecap="round"/>',
  tools: '<path d="M4 7h6M4 12h9M4 17h4" stroke-linecap="round"/><circle cx="17" cy="17" r="3"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" stroke-linecap="round"/><path d="M3 4v5h5" stroke-linejoin="round"/><path d="M12 8v4.5l3 1.8" stroke-linecap="round"/>',
  archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" stroke-linecap="round"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
  download: '<path d="M12 4v10M8 11l4 4 4-4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 19h14" stroke-linecap="round"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6" stroke-linejoin="round"/>',
};

const icon = (name) =>
  `<svg class="pr-ico" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${ICONS[name] || ICONS.tools}</svg>`;

function planCard(p) {
  const featured = p.featured ? ' api-tier--featured' : '';
  const tierClass = ` api-tier--${esc(p.id)}`;
  const badge = p.badge ? `<span class="api-tier-badge">${esc(p.badge)}</span>` : '';
  const cta = p.cta.href
    ? `<a class="api-tier-cta" href="${p.cta.href}">${esc(p.cta.label)}</a>`
    : `<a class="api-tier-cta" href="mailto:hello@petrolprice.xyz?subject=${encodeURIComponent(p.name + ' plan')}" data-plan="${p.cta.plan}">${esc(p.cta.label)}</a>`;

  const price = p.monthly
    ? `<p class="api-tier-price" data-int="month">${money(p.monthly)}<span> / mo</span></p>
          <p class="api-tier-price" data-int="year">${money(p.annual)}<span> / yr</span></p>
          <p class="api-tier-annual" data-int="month">or ${money(p.annual)} / year &mdash; save ${plans.annualDiscountPercent}%</p>
          <p class="api-tier-annual" data-int="year">Billed yearly &middot; about ${perDay(p.annual)} a day</p>`
    : `<p class="api-tier-price">${money(0)}</p>
          <p class="api-tier-annual">No card required</p>`;

  return `        <div class="api-tier${tierClass}${featured}" data-plan-id="${esc(p.id)}">
          ${badge}
          <span class="api-tier-name">${esc(p.name)}</span>
          <p class="pr-audience">${esc(p.audience)}</p>
          ${price}
          <p class="api-tier-quota">${esc(p.quota)}</p>
          <ul class="api-tier-list pr-features">
${p.features.map((f) => `            <li>${icon(f.icon)}<span>${esc(f.text)}</span></li>`).join('\n')}
          </ul>
          ${cta}
        </div>`;
}

export function renderCards() {
  return `      <div style="text-align:center">
        <div class="api-interval" role="group" aria-label="Billing interval">
          <button type="button" data-interval="month" aria-pressed="true">Monthly</button>
          <button type="button" data-interval="year" aria-pressed="false">Annual <span>save ${plans.annualDiscountPercent}%</span></button>
        </div>
      </div>

      <p class="pr-swipe-hint">Swipe plans. Starter is best for most AI use.</p>

      <div class="api-tiers" id="tiers" data-interval="month">
${plans.plans.map(planCard).join('\n\n')}
      </div>

      <p class="api-prose pr-centered pr-licence">${esc(plans.licenceNote)} <a href="mailto:hello@petrolprice.xyz?subject=Data%20licence">Email us</a>.</p>`;
}

const cell = (v, plan) => {
  const classes = [];
  if (v === true) classes.push('api-yes');
  if (v === false) classes.push('api-no');
  if (plan === 'Starter') classes.push('pr-plan-cell--starter');
  const classAttr = classes.length ? ` class="${classes.join(' ')}"` : '';
  const value = v === true ? 'Yes' : v === false ? '&mdash;' : esc(v);
  return `<td${classAttr} data-plan="${plan}">${value}</td>`;
};

export function renderComparison() {
  const groups = plans.comparison
    .map(
      (g) => `            <tr class="pr-group"><th colspan="4" scope="colgroup">${esc(g.group)}</th></tr>
${g.rows
  .map(
    (r) =>
      `            <tr><th scope="row">${esc(r.label)}${r.note ? `<span class="pr-note" title="${esc(r.note)}" aria-label="${esc(r.note)}">i</span>` : ''}</th>${cell(r.free, 'Free')}${cell(r.starter, 'Starter')}${cell(r.pro, 'Pro')}</tr>`,
  )
  .join('\n')}`,
    )
    .join('\n');

  return `      <div class="api-table-scroll">
        <table class="api-endpoint-table api-compare-table" aria-label="Plan comparison">
          <thead>
            <tr>
              <th scope="col">&nbsp;</th>
              <th scope="col">Free</th>
              <th scope="col">Starter</th>
              <th scope="col">Pro</th>
            </tr>
          </thead>
          <tbody>
${groups}
          </tbody>
        </table>
      </div>`;
}

export function renderFaq() {
  return `      <div class="api-faq">
${plans.faq
  .map(
    (f) => `        <details>
          <summary>${esc(f.q)}</summary>
          <div class="api-faq-body"><p>${esc(f.a)}</p></div>
        </details>`,
  )
  .join('\n')}
      </div>`;
}

/** Replace the content between named markers, leaving the markers in place. */
function inject(file, name, content) {
  const p = path.join(ROOT, file);
  const html = readFileSync(p, 'utf8');
  const start = `<!-- ${name}:START -->`;
  const end = `<!-- ${name}:END -->`;
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a === -1 || b === -1) {
    console.error(`  build-pricing: markers ${name} not found in ${file}`);
    process.exitCode = 1;
    return false;
  }
  const next = html.slice(0, a + start.length) + '\n' + content + '\n      ' + html.slice(b);
  if (next !== html) writeFileSync(p, next);
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // /pricing is the only page carrying prices as of 2026-08-24. /mcp links to it
  // rather than repeating them — one page owning the numbers is the whole point.
  const targets = [
    ['pricing/index.html', 'PRICING', renderCards()],
    ['pricing/index.html', 'COMPARISON', renderComparison()],
    ['pricing/index.html', 'FAQ', renderFaq()],
  ];
  let ok = true;
  for (const [file, name, content] of targets) ok = inject(file, name, content) && ok;
  console.log(
    ok
      ? `  pricing: rendered ${plans.plans.length} plans into /pricing from data/plans.json`
      : '  pricing: FAILED — see above',
  );
}
