/**
 * Summary tier for `/api/home-bundle`.
 *
 * The dashboard's first paint needs the latest price per market plus the five
 * anchor readings its change columns compare against (1W / 1M / 3M / YTD / 1Y).
 * It does not need ten years of history — but that history is what the bundle
 * is: 50k rows and 4 MB of JSON, all of it downloaded and parsed before the
 * table can appear, growing with every backfill.
 *
 * This keeps the rows those numbers are computed from and drops the rest, so
 * first paint stops scaling with history depth. Depth is still one request away
 * (`?tier=full`, the default), and the client fetches it in the background once
 * the table is up.
 *
 * The rule mirrors `homeFindValueAtOrBefore` in `assets/app-home-core.js`: a
 * change is measured against the newest row at or before the target date whose
 * cell for that fuel actually holds a number. So the anchor is chosen per
 * series *and per column* — Vietnam stopped quoting kerosene in May while its
 * petrol columns run to last week, and a date-based rule would have dropped the
 * only kerosene rows on the sheet.
 */

const MS_PER_DAY = 86400000;

/** Recent rows kept whole, so the table and its freshness badges read exactly as before. */
const RECENT_WINDOW_DAYS = 14;

/** The change columns. YTD is derived per series, not a fixed offset. */
const ANCHOR_OFFSET_DAYS = [7, 30, 90, 365];

/** Cells of a simple quoted CSV line. These sheets never quote a comma inside a field. */
function cells(line) {
  const out = line.split(',');
  for (let i = 0; i < out.length; i++) {
    out[i] = out[i].trim().replace(/^"|"$/g, '');
  }
  return out;
}

function isNumeric(text) {
  return text !== '' && Number.isFinite(Number(text));
}

/** `YYYY-MM-DD` at UTC midnight — the only date shape these sheets emit. */
function parseRowDateMs(text) {
  if (typeof text !== 'string') return NaN;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3]);
}

function yearStartUtcMs(ms) {
  return Date.UTC(new Date(ms).getUTCFullYear(), 0, 1);
}

/**
 * Trim one sheet's CSV to the rows the dashboard computes from.
 *
 * Anything that does not look like a dated series — the `overview` registry,
 * an error blob, a tab whose first column stops parsing as a date — is returned
 * untouched. Guessing wrong should cost bytes, never data.
 */
export function summarizeSheetCsv(csv) {
  if (typeof csv !== 'string' || !csv) return csv;
  const lines = csv.split('\n');
  if (lines.length < 3) return csv;

  /* Column 1 is a series key (state, province, provider) when it is text; a
     price when it is not. Anchors are per series: the dashboard computes each
     state's 1M change from that state's own rows, and a market whose regions
     report on different days would otherwise lose the laggard's anchor. */
  const rows = [];
  let dated = 0;
  let body = 0;
  let keyed = 0;
  let width = 0;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    body += 1;
    const c = cells(line);
    const ms = parseRowDateMs(c[0]);
    if (!Number.isFinite(ms)) continue;
    dated += 1;
    if (c[1] && !isNumeric(c[1])) keyed += 1;
    if (c.length > width) width = c.length;
    rows.push({ i, ms, cells: c });
  }
  /* Undated tab (registry, error text, unknown schema): not ours to trim. */
  if (!rows.length || dated < body * 0.9) return csv;

  const grouped = keyed >= dated * 0.9;
  const firstPriceCol = grouped ? 2 : 1;
  const series = new Map();
  for (const row of rows) {
    const key = grouped ? row.cells[1] : '';
    let list = series.get(key);
    if (!list) {
      list = [];
      series.set(key, list);
    }
    list.push(row);
  }

  const keepRow = new Set();
  for (const list of series.values()) {
    list.sort((a, b) => a.ms - b.ms);
    const latest = list[list.length - 1].ms;

    const cutoff = latest - RECENT_WINDOW_DAYS * MS_PER_DAY;
    for (const row of list) {
      if (row.ms >= cutoff) keepRow.add(row.i);
    }

    /* `Infinity` is the spot price: the newest reading in that column, which for
       a grade a market stopped quoting (Vietnam's kerosene) is nowhere near the
       recent window. The rest are the change columns. */
    const targets = [Infinity, ...ANCHOR_OFFSET_DAYS.map((d) => latest - d * MS_PER_DAY), yearStartUtcMs(latest)];
    for (let col = firstPriceCol; col < width; col++) {
      for (const target of targets) {
        /* Exactly the row `homeFindValueAtOrBefore` would land on: newest at or
           before the target whose cell in this column actually holds a number. */
        for (let i = list.length - 1; i >= 0; i--) {
          const row = list[i];
          if (row.ms > target) continue;
          if (!isNumeric(row.cells[col])) continue;
          keepRow.add(row.i);
          break;
        }
      }
    }
  }

  /* Nothing to gain — hand back the original string rather than a rebuilt copy. */
  if (keepRow.size === rows.length) return csv;

  const out = [lines[0]];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    /* Unparseable row inside a dated tab: keep it, we cannot place it. */
    if (keepRow.has(i) || !Number.isFinite(parseRowDateMs(cells(line)[0]))) out.push(line);
  }
  return out.join('\n');
}

/**
 * Summary-tier copy of a bundle. `partial` names the tabs that lost rows, so
 * the client knows which sheets it must refetch before drawing a deep chart.
 */
export function summarizeBundle(bundle) {
  if (!bundle || !bundle.sheets) return bundle;
  const sheets = {};
  const partial = [];
  for (const tab of Object.keys(bundle.sheets)) {
    const csv = bundle.sheets[tab];
    if (typeof csv !== 'string') {
      sheets[tab] = csv;
      continue;
    }
    const slim = summarizeSheetCsv(csv);
    sheets[tab] = slim;
    if (slim !== csv) partial.push(tab);
  }
  return { ...bundle, sheets, tier: 'summary', partial };
}

export const SUMMARY_TUNING = Object.freeze({
  RECENT_WINDOW_DAYS,
  ANCHOR_OFFSET_DAYS,
});
