/**
 * The benchmark card on /jet-fuel: US Gulf Coast jet fuel against Brent crude,
 * monthly averages since 1990, and the gap between them (the "jet crack").
 *
 * Both series are USD per barrel on one axis — the same unit, so one scale is
 * honest. It is the one place the page leaves litres: the comparison is with
 * crude, and crude trades per barrel. Jet fuel carries the accent (it is what
 * the page is about); Brent is the recessive context line.
 *
 * Pure: `monthlyFromDaily` and `renderBenchmarkCard` take data, return data/HTML.
 */

const GALLONS_PER_BARREL = 42;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** FRED CSV text → [[iso, value]…], skipping FRED's "." gaps. */
export function parseFredCsv(csv) {
  const out = [];
  for (const line of String(csv || '').trim().split(/\r?\n/).slice(1)) {
    const [d, v] = line.split(',');
    const x = parseFloat(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(x)) out.push([d, x]);
  }
  return out;
}

/** Daily points → { 'YYYY-MM': mean }. */
function monthlyMeans(points, scale = 1) {
  const acc = new Map();
  for (const [d, v] of points) {
    const k = d.slice(0, 7);
    const a = acc.get(k) || [0, 0];
    a[0] += v * scale;
    a[1] += 1;
    acc.set(k, a);
  }
  return new Map([...acc].map(([k, [s, n]]) => [k, s / n]));
}

/**
 * Join the two daily series into months both cover.
 * @param jetDaily   [[iso, USD/gal]]  (FRED DJFUELUSGULF)
 * @param brentDaily [[iso, USD/bbl]]  (FRED DCOILBRENTEU)
 * @returns [{ m: 'YYYY-MM', jet, brent }] USD/bbl, oldest first
 */
export function monthlyFromDaily(jetDaily, brentDaily) {
  const jet = monthlyMeans(jetDaily, GALLONS_PER_BARREL);
  const brent = monthlyMeans(brentDaily);
  return [...jet.keys()]
    .filter((k) => brent.has(k))
    .sort()
    .map((m) => ({ m, jet: +jet.get(m).toFixed(2), brent: +brent.get(m).toFixed(2) }));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (m) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;

/**
 * @param rows  output of monthlyFromDaily
 * @param opts.today  'YYYY-MM-DD'; the month it falls in is marked "to date"
 * @returns HTML for the card, or '' with too little data to draw
 */
export function renderBenchmarkCard(rows, { today = null } = {}) {
  if (!Array.isArray(rows) || rows.length < 24) return '';
  const W = 720;
  const H = 240;
  /* No left pad in the drawing: the y labels get their own fixed CSS column,
     so they keep their width on a phone while the plot narrows. */
  const pad = { l: 0, r: 4, t: 10, b: 24 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = Math.max(...rows.map((r) => Math.max(r.jet, r.brent)));
  const top = Math.ceil(max / 50) * 50;
  const x = (i) => pad.l + (i / (rows.length - 1)) * iw;
  const y = (v) => pad.t + ih - (v / top) * ih;
  const path = (key) =>
    rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r[key]).toFixed(1)}`).join('');

  /* Lines live in the SVG, which stretches to the card; labels are HTML laid
     over it by percentage, so they never stretch with it. */
  const grid = [];
  const labels = [];
  const yLabels = [];
  const pctX = (px) => ((px / W) * 100).toFixed(2);
  const pctY = (px) => ((px / H) * 100).toFixed(2);
  for (let v = 0; v <= top; v += 50) {
    grid.push(`<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="jf-grid"/>`);
    yLabels.push(`<span class="jf-axis jf-axis--y" style="top:${pctY(y(v))}%">${v}</span>`);
  }
  const firstYear = +rows[0].m.slice(0, 4);
  const lastYear = +rows[rows.length - 1].m.slice(0, 4);
  for (let yr = Math.ceil(firstYear / 5) * 5; yr <= lastYear; yr += 5) {
    const i = rows.findIndex((r) => r.m === `${yr}-01`);
    if (i < 0) continue;
    labels.push(`<span class="jf-axis jf-axis--x" style="left:${pctX(x(i))}%">${yr}</span>`);
  }

  const last = rows[rows.length - 1];
  const gap = last.jet - last.brent;
  const gapPct = (gap / last.brent) * 100;
  const avg = (from) => {
    const sel = rows.filter((r) => r.m >= from);
    return sel.reduce((s, r) => s + (r.jet - r.brent), 0) / sel.length;
  };
  const avg10 = avg(`${lastYear - 10}-01`);
  /* The record before the latest month: when the latest month IS the widest,
     "widest" would only repeat the first number. */
  const prior = rows.slice(0, -1);
  const peak = prior.reduce((b, r) => (r.jet - r.brent > b.jet - b.brent ? r : b), prior[0]);
  const record = gap > peak.jet - peak.brent;
  /* The current month is an average of the days so far, and says so. */
  const label = (m) => monthLabel(m) + (today && String(today).slice(0, 7) === m ? ' to date' : '');
  const fmt = (v) => `$${v.toFixed(v >= 100 ? 0 : 1)}`;

  const data = rows.map((r) => [r.m, r.jet, r.brent]);
  return `<section class="jf-bench" aria-labelledby="jf-bench-title">
  <div class="jf-bench-head">
    <h2 class="jf-bench-title" id="jf-bench-title" data-i18n="jf.benchTitle">Jet fuel vs Brent crude</h2>
    <p class="jf-bench-sub" data-i18n="jf.benchSub">US Gulf Coast jet fuel and Brent crude, monthly average, USD per barrel</p>
  </div>
  <div class="jf-bench-stats">
    <div><span class="jf-stat-val">${fmt(gap)}</span><span class="jf-stat-lab"><span data-i18n="jf.jetOverCrude">jet over crude</span>, ${esc(label(last.m))} (${gapPct >= 0 ? '+' : ''}${gapPct.toFixed(0)}%)</span></div>
    <div><span class="jf-stat-val">${fmt(avg10)}</span><span class="jf-stat-lab"><span data-i18n="jf.avgGapSince">average gap since</span> ${lastYear - 10}</span></div>
    <div><span class="jf-stat-val">${fmt(peak.jet - peak.brent)}</span><span class="jf-stat-lab"><span data-i18n="${record ? 'jf.prevWidest' : 'jf.widest'}">${record ? 'previous widest' : 'widest'}</span>, ${esc(label(peak.m))}</span></div>
  </div>
  <ul class="jf-legend" aria-hidden="true">
    <li><span class="jf-key jf-key--jet"></span><span data-i18n="jf.legendJet">Jet fuel (US Gulf Coast)</span></li>
    <li><span class="jf-key jf-key--brent"></span><span data-i18n="jf.legendBrent">Brent crude</span></li>
  </ul>
  <div class="jf-plot">
    ${yLabels.join('')}
    <div class="jf-area">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Line chart, ${esc(monthLabel(rows[0].m))} to ${esc(monthLabel(last.m))}: US Gulf Coast jet fuel ${fmt(last.jet)} and Brent ${fmt(last.brent)} a barrel in the latest month, a gap of ${fmt(gap)}.">
      ${grid.join('\n      ')}
      <path d="${path('brent')}" class="jf-line jf-line--brent"/>
      <path d="${path('jet')}" class="jf-line jf-line--jet"/>
      <line class="jf-cross" id="jf-cross" y1="${pad.t}" y2="${pad.t + ih}" x1="0" x2="0" hidden/>
      <rect class="jf-hit" x="${pad.l}" y="${pad.t}" width="${iw}" height="${ih}"/>
    </svg>
    ${labels.join('')}
    <div class="jf-tip" id="jf-tip" hidden></div>
    </div>
  </div>
  <p class="jf-bench-note" data-i18n="jf.benchNote">The gap is what refining crude into jet fuel is worth. It widens when refined fuel is scarcer than crude, as in 2022 and again in 2026. Source: EIA and FRED (DJFUELUSGULF, DCOILBRENTEU); a gallon is 1/42 of a barrel.</p>
</section>
<style>
.jf-bench{margin:0 var(--ppx-dsh-page-inset,20px) 18px;padding:14px 16px;border:1px solid color-mix(in srgb,var(--line) 72%,transparent);border-radius:12px;background:var(--surface,transparent)}
.jf-bench-title{margin:0;font-size:15px;font-weight:600}
.jf-bench-sub,.jf-bench-note{margin:2px 0 0;font-size:12px;color:var(--muted)}
.jf-bench-note{margin-top:10px}
.jf-bench-stats{display:flex;flex-wrap:wrap;gap:12px 24px;margin:12px 0 8px}
.jf-bench-stats>div{display:flex;flex-direction:column}
.jf-stat-val{font-family:var(--font-display,inherit);font-size:22px;font-weight:600;font-variant-numeric:tabular-nums}
.jf-stat-lab{font-size:12px;color:var(--muted)}
.jf-legend{display:flex;gap:16px;list-style:none;margin:0 0 6px;padding:0;font-size:12px;color:var(--muted)}
.jf-legend li{display:flex;align-items:center;gap:6px}
.jf-key{display:inline-block;width:14px;height:2px;border-radius:1px}
.jf-key--jet{background:var(--orange,#ff6a00)}
.jf-key--brent{background:var(--muted)}
.jf-plot{position:relative;padding-left:34px}
.jf-area{position:relative}
.jf-plot svg{display:block;width:100%;height:220px}
.jf-grid{stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke}
.jf-axis{position:absolute;color:var(--muted);font-size:11px;line-height:1;font-variant-numeric:tabular-nums;pointer-events:none}
.jf-axis--y{left:0;width:28px;text-align:right;transform:translateY(-50%)}
.jf-axis--x{bottom:0;transform:translateX(-50%)}
.jf-line{fill:none;stroke-width:2;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.jf-line--jet{stroke:var(--orange,#ff6a00)}
.jf-line--brent{stroke:var(--muted)}
.jf-cross{stroke:var(--text);stroke-width:1;opacity:.35;vector-effect:non-scaling-stroke}
.jf-hit{fill:transparent;cursor:crosshair}
.jf-tip{position:absolute;top:0;pointer-events:none;padding:6px 8px;border-radius:8px;border:1px solid color-mix(in srgb,var(--line) 72%,transparent);background:var(--bg,#fff);color:var(--text);font-size:12px;line-height:1.45;font-variant-numeric:tabular-nums;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.08)}
.jf-tip b{font-weight:600}
@media (max-width:480px){.jf-plot svg{height:180px}}
</style>
<script>
(function(){
  var D=${JSON.stringify(data)},W=${W},L=${pad.l},IW=${iw};
  var M=${JSON.stringify(MONTHS)};
  var svg=document.querySelector('.jf-plot svg'),tip=document.getElementById('jf-tip'),cross=document.getElementById('jf-cross'),hit=svg&&svg.querySelector('.jf-hit');
  if(!svg||!tip||!cross||!hit)return;
  function show(ev){
    var r=svg.getBoundingClientRect();if(!r.width)return;
    var vx=(ev.clientX-r.left)/r.width*W;
    var i=Math.round((vx-L)/IW*(D.length-1));i=Math.max(0,Math.min(D.length-1,i));
    var d=D[i],cx=L+i/(D.length-1)*IW;
    cross.setAttribute('x1',cx);cross.setAttribute('x2',cx);cross.removeAttribute('hidden');
    tip.innerHTML='<b>'+M[+d[0].slice(5,7)-1]+' '+d[0].slice(0,4)+'</b><br>Jet fuel $'+d[1].toFixed(2)+'<br>Brent $'+d[2].toFixed(2)+'<br>Gap $'+(d[1]-d[2]).toFixed(2);
    tip.hidden=false;
    var px=cx/W*r.width,tw=tip.offsetWidth;
    tip.style.left=Math.max(0,Math.min(r.width-tw,px+10>r.width-tw?px-tw-10:px+10))+'px';
  }
  function hide(){tip.hidden=true;cross.setAttribute('hidden','');}
  hit.addEventListener('pointermove',show);hit.addEventListener('pointerdown',show);hit.addEventListener('pointerleave',hide);
})();
</script>`;
}
