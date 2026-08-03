/**
 * Summary tier must be indistinguishable from the full bundle for every number
 * the dashboard puts on screen. The table's change columns are the contract:
 * spot, 1W, 1M, 3M, YTD and 1Y all resolve through `homeFindValueAtOrBefore`,
 * so this replays that lookup against both tiers and demands the same answer.
 *
 * Fixtures only — no network, no env. This runs inside `npm run build`, where a
 * test that reaches for the live bundle would fail the deploy on a slow day.
 */
import assert from 'node:assert/strict';
import { summarizeSheetCsv, summarizeBundle } from '../api/_lib/bundle-summary.js';

const MS_DAY = 86400000;

function iso(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function parseMs(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text).trim());
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
}

function rowsOf(csv) {
  const lines = String(csv).split('\n').filter((l) => l.trim());
  const cells = (l) => l.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
  return { header: cells(lines[0]), body: lines.slice(1).map(cells) };
}

/** The client's lookup, verbatim: newest row at or before `target` holding a number. */
function findAtOrBefore(series, col, target) {
  for (let i = series.length - 1; i >= 0; i--) {
    const t = parseMs(series[i][0]);
    if (!Number.isFinite(t) || t > target) continue;
    const raw = series[i][col];
    const v = Number(raw);
    if (raw !== '' && Number.isFinite(v)) return v;
  }
  return null;
}

/** Every change column of every series, both tiers, must agree. */
function assertSameStats(name, fullCsv, slimCsv, { keyed }) {
  const full = rowsOf(fullCsv);
  const slim = rowsOf(slimCsv);
  assert.deepEqual(slim.header, full.header, `${name}: header preserved`);

  const keys = keyed ? [...new Set(full.body.map((r) => r[1]))] : [null];
  const firstPriceCol = keyed ? 2 : 1;
  let compared = 0;

  for (const key of keys) {
    const fs = keyed ? full.body.filter((r) => r[1] === key) : full.body;
    const ss = keyed ? slim.body.filter((r) => r[1] === key) : slim.body;
    const latest = Math.max(...fs.map((r) => parseMs(r[0])).filter(Number.isFinite));
    const targets = [
      Infinity,
      latest - 7 * MS_DAY,
      latest - 30 * MS_DAY,
      latest - 90 * MS_DAY,
      Date.UTC(new Date(latest).getUTCFullYear(), 0, 1),
      latest - 365 * MS_DAY,
    ];
    for (let col = firstPriceCol; col < full.header.length; col++) {
      for (const target of targets) {
        assert.equal(
          findAtOrBefore(ss, col, target),
          findAtOrBefore(fs, col, target),
          `${name}: series ${key ?? '-'} col ${col} at ${target === Infinity ? 'latest' : iso(target)}`,
        );
        compared += 1;
      }
    }
  }
  return compared;
}

/** Daily national series across three years — the shape most markets have. */
function nationalCsv(days) {
  const end = Date.UTC(2026, 6, 27);
  const lines = ['"date","regular","premium","diesel"'];
  for (let i = days; i >= 0; i--) {
    const d = end - i * MS_DAY;
    const base = 1.5 + (i % 37) / 100;
    lines.push(`"${iso(d)}","${base.toFixed(3)}","${(base + 0.2).toFixed(3)}","${(base - 0.1).toFixed(3)}"`);
  }
  return lines.join('\n');
}

/** Regions reporting on different days, one of which went quiet months ago. */
function regionalCsv() {
  const end = Date.UTC(2026, 6, 27);
  const lines = ['"date","state","regular","diesel"'];
  for (let i = 900; i >= 0; i -= 3) {
    lines.push(`"${iso(end - i * MS_DAY)}","North","${(2 + (i % 11) / 50).toFixed(2)}","${(1.8 + (i % 7) / 50).toFixed(2)}"`);
  }
  /* South stopped publishing 200 days ago: its own 1W/1M anchors are old rows. */
  for (let i = 900; i >= 200; i -= 5) {
    lines.push(`"${iso(end - i * MS_DAY)}","South","${(2.1 + (i % 9) / 50).toFixed(2)}","${(1.9 + (i % 5) / 50).toFixed(2)}"`);
  }
  return lines.join('\n');
}

/** A grade the market stopped quoting, while the others carried on. */
function retiredGradeCsv() {
  const end = Date.UTC(2026, 6, 27);
  const lines = ['"date","regular","kerosene"'];
  for (let i = 700; i >= 0; i -= 7) {
    const kerosene = i >= 120 ? `"${(0.9 + (i % 13) / 100).toFixed(2)}"` : '""';
    lines.push(`"${iso(end - i * MS_DAY)}","${(1.4 + (i % 17) / 100).toFixed(2)}",${kerosene}`);
  }
  return lines.join('\n');
}

let checks = 0;

/* 1. A plain daily national series keeps every number and loses most rows. */
{
  const full = nationalCsv(1000);
  const slim = summarizeSheetCsv(full);
  checks += assertSameStats('national', full, slim, { keyed: false });
  assert.ok(slim.length < full.length * 0.25, 'national: payload cut to under a quarter');
}

/* 2. Per-region anchors: a laggard region must keep its own reference rows. */
{
  const full = regionalCsv();
  const slim = summarizeSheetCsv(full);
  checks += assertSameStats('regional', full, slim, { keyed: true });
  assert.ok(slim.length < full.length, 'regional: something was dropped');
}

/* 3. Per-column anchors: a retired grade's last real reading survives. */
{
  const full = retiredGradeCsv();
  const slim = summarizeSheetCsv(full);
  checks += assertSameStats('retired grade', full, slim, { keyed: false });
  const lastKerosene = rowsOf(full).body.filter((r) => r[2] !== '').pop()[0];
  assert.ok(slim.includes(lastKerosene), `retired grade: last kerosene row (${lastKerosene}) kept`);
}

/* 4. Anything that is not a dated series is passed through untouched. */
{
  const registry = '"group","market","fx_rate","live"\n"sea","malaysia","0.244","Yes"\n"eu","germany","1.08","Yes"';
  assert.equal(summarizeSheetCsv(registry), registry, 'registry untouched');
  assert.equal(summarizeSheetCsv('{"error":"upstream"}'), '{"error":"upstream"}', 'error blob untouched');
  assert.equal(summarizeSheetCsv(''), '', 'empty untouched');
  assert.equal(summarizeSheetCsv(null), null, 'null untouched');
  const short = '"date","regular"\n"2026-07-27","1.5"';
  assert.equal(summarizeSheetCsv(short), short, 'two-line sheet untouched');
}

/* 5. A series with nothing to drop comes back as the same string, not a rebuild. */
{
  const tiny = nationalCsv(5);
  assert.equal(summarizeSheetCsv(tiny), tiny, 'short history returned as-is');
}

/* 6. The bundle wrapper labels the tier and names the tabs it trimmed. */
{
  const bundle = {
    my: '[{"date":"2026-07-27","ron95":2.05}]',
    sheets: {
      Germany: nationalCsv(1000),
      overview: '"group","market"\n"eu","germany"',
      Broken: null,
    },
  };
  const slim = summarizeBundle(bundle);
  assert.equal(slim.tier, 'summary', 'tier labelled');
  assert.deepEqual(slim.partial, ['Germany'], 'only trimmed tabs listed');
  assert.equal(slim.my, bundle.my, 'Malaysia payload passes through');
  assert.equal(slim.sheets.overview, bundle.sheets.overview, 'registry passes through');
  assert.equal(slim.sheets.Broken, null, 'non-string tab passes through');
  assert.equal(bundle.sheets.Germany, nationalCsv(1000), 'input not mutated');
}

console.log(`bundle-summary: all checks passed (${checks} anchor comparisons)`);
