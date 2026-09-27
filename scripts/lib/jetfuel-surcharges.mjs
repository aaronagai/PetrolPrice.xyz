/**
 * Airline fuel surcharges on /jet-fuel — what airlines add to each ticket for
 * fuel, beside what the fuel itself costs.
 *
 * Reads the `Airlines` registry and its `sc_<key>` tabs from the jet fuel
 * bundle (api/_lib/jetfuel-sheet.js). A schedule is one airline from one origin
 * (or a regulator's cap); a row is a change point for one route group. The
 * page shows, per route: the amount in force today, its change from the one
 * before, an announced future amount, and the history.
 *
 * Amounts stay in the currency the airline charges and are painted into the
 * reader's Settings currency by the page script, through the same
 * `.ppx-price-val` hook as the airport prices — marked `data-novol`, because a
 * surcharge is per ticket, not per litre, and the Gallon setting must not touch it.
 *
 * Pure: no fs, no fetch, no clock (today is passed in).
 */

import { parseCsvRows } from '../../api/_lib/electricity-sheet.js';
import { parseAirlinesRegistry, JETFUEL_AIRLINES_TAB } from '../../api/_lib/jetfuel-sheet.js';

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const num = (v) => {
  const x = parseFloat(String(v == null ? '' : v).replace(/,/g, ''));
  return Number.isFinite(x) ? x : null;
};

/**
 * @returns [{ key, airline, origin, currency, how, url, notes,
 *             routes: [{ route, current, previous, upcoming, history }] }]
 *          with `current` the row in force on `today` (null when only an
 *          announced amount exists) and `upcoming` the first row after it.
 */
export function buildSurcharges(bundle, { today } = {}) {
  const sheets = (bundle && bundle.sheets) || {};
  const reg = parseAirlinesRegistry(sheets[JETFUEL_AIRLINES_TAB] || '');
  const out = [];
  for (const a of reg) {
    const rows = parseCsvRows(sheets[`sc_${a.key}`] || '')
      .map((r) => ({
        date: String(r.date || '').slice(0, 10),
        route: String(r.route || '').trim(),
        amount: num(r.amount),
        currency: String(r.currency || a.currency || '').trim().toUpperCase(),
        reference: String(r.reference || '').trim(),
        url: String(r.url || '').trim(),
        verified: String(r.verified || '').trim(),
      }))
      .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.route && r.amount != null);
    if (!rows.length) continue;
    const byRoute = new Map();
    for (const r of rows) {
      if (!byRoute.has(r.route)) byRoute.set(r.route, []);
      byRoute.get(r.route).push(r);
    }
    const routes = [];
    for (const [route, list] of byRoute) {
      list.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
      const past = list.filter((r) => !today || r.date <= today);
      const future = list.filter((r) => today && r.date > today);
      routes.push({
        route,
        current: past.length ? past[past.length - 1] : null,
        previous: past.length > 1 ? past[past.length - 2] : null,
        upcoming: future.length ? future[0] : null,
        history: list,
      });
    }
    /* Most expensive route first: the long-haul figure is the one people look for. */
    routes.sort((x, y) => ((y.current || y.upcoming).amount - (x.current || x.upcoming).amount));
    out.push({ ...a, routes });
  }
  /* By origin, with "any country except Japan" kept beside Japan. */
  const originKey = (o) => (/^any country except /i.test(o) ? o.replace(/^any country except /i, '') + '~' : o);
  out.sort((x, y) => originKey(x.origin).localeCompare(originKey(y.origin)) || x.airline.localeCompare(y.airline));
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;

function money(amount, currency, usdRates) {
  const fx = usdRates && usdRates[currency];
  const shown = `${Math.round(amount) === amount ? amount.toLocaleString('en-GB') : amount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  return `<span class="ppx-price-val" data-novol="1" data-local="${esc(String(amount))}" data-ccy="${esc(currency)}" data-fx="${esc(fx == null ? '' : String(fx))}">${esc(shown)}</span>`;
}

function localMoney(amount, currency) {
  return `${amount.toLocaleString('en-GB', { maximumFractionDigits: 2 })} ${esc(currency)}`;
}

/* Price moves read from the traveller's side, as everywhere on the site
   (DESIGN.md): a surcharge that fell is good news. */
/* Only against a row close enough to be the one it replaced. Where the sheet is
   missing the months between (China's domestic rule, typed from announcements
   that were not all found), a Jan→Aug comparison would read as one 300% jump. */
const CHANGE_MAX_GAP_DAYS = 95;
function changeHtml(cur, prev) {
  if (!cur || !prev || !prev.amount) return '<span class="app-dsh-pct app-dsh-pct--na">—</span>';
  const gap = (Date.parse(cur.date) - Date.parse(prev.date)) / 86400000;
  if (!(gap <= CHANGE_MAX_GAP_DAYS)) return '<span class="app-dsh-pct app-dsh-pct--na">—</span>';
  const p = ((cur.amount - prev.amount) / prev.amount) * 100;
  if (Math.abs(p) < 0.05) return '<span class="app-dsh-pct app-dsh-pct--na">0%</span>';
  const up = p > 0;
  return `<span class="app-dsh-pct ${up ? 'app-dsh-pct--up' : 'app-dsh-pct--down'}">${up ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}%</span>`;
}

const ORIGIN_SHORT = (o) => (/^any country except japan/i.test(o) ? 'Outside Japan' : o.replace(/\s*\(.*\)$/, ''));

/**
 * One long table, like the airport prices above it: a row per airline and
 * route, biggest surcharge first (ranked in USD so the order is comparable),
 * with a tab per country the journey starts in.
 *
 * @param schedules  output of buildSurcharges
 * @param opts.usdRates  { CCY: USD per 1 unit } for ranking and the display-currency paint
 * @returns the section's HTML, or '' when there is nothing to show
 */
export function renderSurchargeSection(schedules, { usdRates = {}, today = null } = {}) {
  if (!Array.isArray(schedules) || !schedules.length) return '';
  const rows = [];
  for (const s of schedules) {
    for (const r of s.routes) {
      const shown = r.current || r.upcoming;
      const fx = usdRates[shown.currency];
      rows.push({ s, r, shown, usd: fx ? shown.amount * fx : null });
    }
  }
  rows.sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1));
  /* Tabs in the schedules' own order (by origin, "outside Japan" beside Japan), not the ranking's. */
  const origins = [...new Set(schedules.map((x) => ORIGIN_SHORT(x.origin)))];
  const slug = (o) => o.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const body = rows
    .map(({ s, r, shown }, i) => {
      const soon = r.current && r.upcoming
        ? `<span class="jf-sc-soon">→ ${money(r.upcoming.amount, r.upcoming.currency, usdRates)} from ${esc(dayLabel(r.upcoming.date))}</span>`
        : !r.current && r.upcoming
          ? `<span class="jf-sc-soon"><span data-i18n="jf.fromDate">from</span> ${esc(dayLabel(r.upcoming.date))}</span>`
          : `<span class="jf-sc-soon"><span data-i18n="jf.sinceDate">since</span> ${esc(dayLabel(shown.date))}</span>`;
      const hist = r.history.length > 1
        ? `<details class="jf-sc-hist"><summary data-i18n="jf.history">History</summary><ul>${r.history
            .slice()
            .reverse()
            .map((h) => `<li><span>${esc(dayLabel(h.date))}</span><span>${localMoney(h.amount, h.currency)}</span></li>`)
            .join('')}</ul></details>`
        : '';
      const src = (shown.url || s.url)
        ? ` · <a href="${esc(shown.url || s.url)}" rel="noopener nofollow" target="_blank" data-i18n="${s.how === 'typed' ? 'jf.announcement' : 'jf.source'}">${s.how === 'typed' ? 'Announcement' : 'Source'}</a>`
        : '';
      return `<tr class="app-home-row jf-sc-row" data-origin="${esc(slug(ORIGIN_SHORT(s.origin)))}">
  <td class="app-home-td app-home-td--rank">${i + 1}</td>
  <td class="app-home-td app-home-td--name">
    <div class="app-home-region-label"><span class="app-home-region-country">${esc(s.airline)}</span><span class="app-home-region-place-row"><span class="app-home-region-place">${esc(r.route.replace(/^Japan-/, 'Japan–'))} · <span data-i18n="jf.fromPlace">from</span> ${esc(ORIGIN_SHORT(s.origin))}${src}</span></span></div>${hist}
  </td>
  <td class="app-home-td app-home-td--price">${money(shown.amount, shown.currency, usdRates)}${
        shown.currency === 'USD' ? '' : `<span class="jf-sc-local">${localMoney(shown.amount, shown.currency)}</span>`
      }${soon}</td>
  <td class="app-home-td app-home-td--chg">${changeHtml(r.current, r.previous)}</td>
</tr>`;
    })
    .join('\n');

  const tabs = [['all', 'All'], ...origins.map((o) => [slug(o), o])]
    .map(([k, label], i) => `<button type="button" role="tab" class="app-home-fuel-tab${i === 0 ? ' app-home-fuel-tab--active' : ''}" data-sc-origin="${esc(k)}" aria-selected="${i === 0}"${k === 'all' ? ' data-i18n="table.all"' : ''}>${esc(label)}</button>`)
    .join('');

  return `<section class="jf-sc" id="surcharges" aria-labelledby="jf-sc-title">
  <h2 class="jf-sc-title" id="jf-sc-title" data-i18n="jf.scTitle">Airline fuel surcharges</h2>
  <p class="jf-sc-lede" data-i18n="jf.scLede">What airlines add to each ticket for fuel — one way, per passenger, per flight — from each airline's own announcements, biggest first. Amounts follow the currency in Settings; the small figure is what the airline charges.</p>
  <nav class="app-home-fuel-tabs jf-sc-tabs" aria-label="Where the journey starts" role="tablist">
    <div class="app-home-fuel-tabs-scroll" role="presentation">${tabs}</div>
  </nav>
  <div class="app-home-table-outer ev-table-outer">
  <table class="app-home-table jf-sc-table" aria-label="Airline fuel surcharges">
    <thead><tr>
      <th class="app-home-th app-home-th--rank" scope="col">#</th>
      <th class="app-home-th app-home-th--name" scope="col" data-i18n="jf.airlineRoute">Airline · route</th>
      <th class="app-home-th app-home-th--price" scope="col" data-i18n="jf.oneWay">One way</th>
      <th class="app-home-th app-home-th--chg" scope="col" data-i18n="jf.change">Change</th>
    </tr></thead>
    <tbody id="jf-sc-tbody">
${body}
    </tbody>
  </table>
  </div>
</section>
<style>
/* Same geometry as the airport table above: the heading block takes the page
   inset, the table spans the band and app.css insets its cells. */
.jf-sc{margin:32px 0 0}
.jf-sc-title,.jf-sc-lede,.jf-sc-tabs{margin-left:var(--ppx-dsh-page-inset,20px);margin-right:var(--ppx-dsh-page-inset,20px)}
.jf-sc-title{margin-top:0;margin-bottom:0;font-size:17px;font-weight:600}
.jf-sc-lede{margin-top:4px;margin-bottom:12px;font-size:13px;color:var(--muted);max-width:70ch;line-height:1.5}
.jf-sc-tabs{margin-bottom:6px}
.jf-sc-tabs .app-home-fuel-tab--active{box-shadow:inset 0 -2px 0 var(--orange,#ff6a00)}
.jf-sc-table .app-home-region-place a{color:inherit}
.jf-sc-local,.jf-sc-soon{display:block;font-weight:400;font-size:11px;color:var(--muted);white-space:nowrap}
.jf-sc-soon .ppx-price-val{font-weight:500}
.jf-sc-hist{margin-top:2px;font-size:12px;color:var(--muted)}
.jf-sc-hist summary{cursor:pointer}
.jf-sc-hist ul{list-style:none;margin:4px 0 0;padding:0;max-width:260px}
.jf-sc-hist li{display:flex;justify-content:space-between;gap:12px;font-variant-numeric:tabular-nums}
</style>
<script>
(function(){
  var tabs=document.querySelectorAll('[data-sc-origin]'),rows=document.querySelectorAll('.jf-sc-row');
  tabs.forEach(function(t){t.addEventListener('click',function(){
    var k=t.getAttribute('data-sc-origin'),n=0;
    tabs.forEach(function(x){var on=x===t;x.classList.toggle('app-home-fuel-tab--active',on);x.setAttribute('aria-selected',on?'true':'false');});
    rows.forEach(function(r){var show=k==='all'||r.getAttribute('data-origin')===k;r.hidden=!show;if(show){var c=r.querySelector('.app-home-td--rank');if(c)c.textContent=++n;}});
  });});
})();
</script>`;
}
