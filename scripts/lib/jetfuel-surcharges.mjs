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

/**
 * @param schedules  output of buildSurcharges
 * @param opts.usdRates  { CCY: USD per 1 unit } for the display-currency paint
 * @returns the section's HTML, or '' when there is nothing to show
 */
export function renderSurchargeSection(schedules, { usdRates = {}, today = null } = {}) {
  if (!Array.isArray(schedules) || !schedules.length) return '';
  const cards = schedules.map((s) => {
    const latest = s.routes
      .flatMap((r) => r.history)
      .filter((r) => !today || r.date <= today)
      .reduce((m, r) => (r.date > m ? r.date : m), '');
    const ref = s.routes.map((r) => (r.current || r.upcoming).reference).find(Boolean);
    const rows = s.routes
      .map((r) => {
        const shown = r.current || r.upcoming;
        const soon = r.current && r.upcoming
          ? `<span class="jf-sc-soon">→ ${money(r.upcoming.amount, r.upcoming.currency, usdRates)} from ${esc(dayLabel(r.upcoming.date))}</span>`
          : !r.current && r.upcoming
            ? `<span class="jf-sc-soon">from ${esc(dayLabel(r.upcoming.date))}</span>`
            : '';
        const hist = r.history.length > 1
          ? `<details class="jf-sc-hist"><summary>History</summary><ul>${r.history
              .slice()
              .reverse()
              .map((h) => `<li><span>${esc(dayLabel(h.date))}</span><span>${localMoney(h.amount, h.currency)}</span></li>`)
              .join('')}</ul></details>`
          : '';
        return `<tr>
          <td class="jf-sc-route">${esc(r.route.replace(/^Japan-/, 'Japan–'))}${hist}</td>
          <td class="jf-sc-amt">${money(shown.amount, shown.currency, usdRates)}<span class="jf-sc-local">${localMoney(shown.amount, shown.currency)}</span>${soon}</td>
          <td class="jf-sc-chg">${changeHtml(r.current, r.previous)}</td>
        </tr>`;
      })
      .join('');
    return `<article class="jf-sc-card">
      <header class="jf-sc-head">
        <h3 class="jf-sc-airline">${esc(s.airline)}</h3>
        <span class="jf-sc-origin">Journey starts in: ${esc(s.origin)}</span>
      </header>
      ${s.notes ? `<p class="jf-sc-note">${esc(s.notes)}</p>` : ''}
      ${ref ? `<p class="jf-sc-note">Based on: ${esc(ref)}</p>` : ''}
      <table class="jf-sc-table">
        <thead><tr><th scope="col">Route</th><th scope="col">One way</th><th scope="col">Change</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="jf-sc-src">${latest ? `In force since ${esc(dayLabel(latest))} · ` : ''}${
        s.url ? `<a href="${esc(s.url)}" rel="noopener nofollow" target="_blank">Source</a>` : ''
      }${s.how === 'typed' ? ' · typed from the airline\'s announcement' : ''}</p>
    </article>`;
  });

  return `<section class="jf-sc" id="surcharges" aria-labelledby="jf-sc-title">
  <h2 class="jf-sc-title" id="jf-sc-title">Airline fuel surcharges</h2>
  <p class="jf-sc-lede">What airlines add to each ticket for fuel, one way, per passenger, per flight — from each airline's own announcements. Amounts follow the currency in Settings; the small figure under each is what the airline charges.</p>
  <div class="jf-sc-grid">
    ${cards.join('\n    ')}
  </div>
</section>
<style>
.jf-sc{margin:28px var(--ppx-dsh-page-inset,20px) 0}
.jf-sc-title{margin:0;font-size:17px;font-weight:600}
.jf-sc-lede{margin:4px 0 14px;font-size:13px;color:var(--muted);max-width:70ch;line-height:1.5}
.jf-sc-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(320px,1fr))}
.jf-sc-card{padding:14px 16px;border:1px solid color-mix(in srgb,var(--line) 72%,transparent);border-radius:12px;background:var(--surface,transparent)}
.jf-sc-head{display:flex;flex-direction:column;gap:2px}
.jf-sc-airline{margin:0;font-size:15px;font-weight:600}
.jf-sc-origin,.jf-sc-note,.jf-sc-src{font-size:12px;color:var(--muted)}
.jf-sc-note{margin:6px 0 0;line-height:1.45}
.jf-sc-src{margin:8px 0 0}
.jf-sc-src a{color:inherit}
.jf-sc-table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}
.jf-sc-table th{white-space:nowrap;text-align:left;font-size:11px;font-weight:500;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);padding:0 0 6px}
.jf-sc-table th:nth-child(2),.jf-sc-table th:nth-child(3),.jf-sc-amt,.jf-sc-chg{text-align:right}
.jf-sc-table td{padding:8px 0;border-top:1px solid color-mix(in srgb,var(--line) 72%,transparent);vertical-align:top}
.jf-sc-route{padding-right:10px!important;line-height:1.35}
.jf-sc-amt{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.jf-sc-chg{padding-left:10px!important;white-space:nowrap}
.jf-sc-local{display:block;font-weight:400;font-size:11px;color:var(--muted)}
.jf-sc-table th:nth-child(2){padding-left:10px}
.jf-sc-table th:nth-child(3){padding-left:12px}
.jf-sc-soon{display:block;font-weight:400;font-size:11px;color:var(--muted)}
.jf-sc-soon .ppx-price-val{font-weight:500}
.jf-sc-hist{margin-top:4px;font-size:12px;color:var(--muted)}
.jf-sc-hist summary{cursor:pointer}
.jf-sc-hist ul{list-style:none;margin:4px 0 0;padding:0}
.jf-sc-hist li{display:flex;justify-content:space-between;gap:12px;font-variant-numeric:tabular-nums}
</style>`;
}
