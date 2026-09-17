/**
 * Pure logic for /intelligence — no fetching, no filesystem, so it can be
 * tested without a network. See INTELLIGENCE-PRICE-PLAN.md for the locked basket.
 *
 * Headline = USD per million tokens, blended 3 input : 1 output, list price,
 * no caching, no batch, standard context. The blend ratio is fixed and public;
 * once the series is published it cannot move without breaking every history
 * row behind it.
 *
 * Since 2026-09-18 the record is the `IntelligencePrice.xyz` workbook, the same
 * way the fuel, electricity and water sheets are the record: the pipeline in
 * `~/Library/Application Support/PetrolPrice/intelligence/` reads the feed once
 * a day and appends a row to a provider's tab when a model's price moved. This
 * module turns that workbook (as the bundle `/api/intelligence-bundle` serves)
 * into the rows the page ranks.
 */

import {
  parseIntelligenceModels,
  parseIntelligenceOverview,
  parseIntelligencePriceCsv,
  INTELLIGENCE_MODELS_TAB,
  INTELLIGENCE_OVERVIEW_TAB,
} from '../../api/_lib/intelligence-sheet.js';

/** Locked. Do not retune without versioning the whole series. */
export const BASKET = Object.freeze({ input: 3, output: 1 });

/** 750 words ≈ 1000 tokens; a 300-page book ≈ 82,500 words. */
export const BOOK_TOKENS = 110000;

/** The grade ladder, in the order the tabs show it. The vendor's own tiers, mapped. */
export const GRADES = Object.freeze([
  { id: 'entry', label: 'Entry', blurb: 'small and fast tiers' },
  { id: 'regular', label: 'Regular', blurb: 'the standard workhorse' },
  { id: 'advanced', label: 'Advanced', blurb: 'flagship and reasoning tiers' },
]);

const MS_DAY = 86400000;

export function blendedPerMillion(inputPerM, outputPerM) {
  if (!Number.isFinite(inputPerM) || !Number.isFinite(outputPerM)) return null;
  const { input, output } = BASKET;
  return (inputPerM * input + outputPerM * output) / (input + output);
}

/**
 * Workbook bundle → { registry, rows, history }.
 *
 * `rows` is one per live model on a live provider: the row in force today
 * (the latest dated at or before `today`) with the model's registry fields.
 * A tracked model whose tab has no row yet comes back `missing: true` rather
 * than being dropped — a model that silently vanishes from the table looks the
 * same as one never tracked, and the first is a problem we want to see.
 *
 * `history` is every change point, oldest → latest, the shape `pctChange`
 * reads: a row is the price from its date until the next row for that model.
 */
export function rowsFromBundle(bundle, { today } = {}) {
  const cap = today || new Date().toISOString().slice(0, 10);
  const sheets = (bundle && bundle.sheets) || {};
  const providers = parseIntelligenceOverview(sheets[INTELLIGENCE_OVERVIEW_TAB] || sheets.overview || '');
  const models = parseIntelligenceModels(sheets[INTELLIGENCE_MODELS_TAB] || '');

  const history = [];
  const latest = new Map();
  for (const [key, p] of Object.entries(providers)) {
    if (!p.live) continue;
    const csv = sheets[key] || sheets[p.market] || '';
    for (const r of parseIntelligencePriceCsv(csv, { today: cap })) {
      history.push(r);
      const prev = latest.get(r.model_id);
      if (!prev || r.date >= prev.date) latest.set(r.model_id, r);
    }
  }
  history.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const rows = [];
  for (const m of models) {
    if (m.status === 'retired') continue;
    const p = providers[m.provider];
    if (!p || !p.live) continue;
    const cur = latest.get(m.id);
    rows.push({
      id: m.id,
      provider: m.provider,
      providerName: p.name || m.provider,
      model: m.model,
      grade: m.grade,
      source: m.source,
      reasoning: m.reasoning,
      input: cur ? cur.input : null,
      output: cur ? cur.output : null,
      cacheRead: cur ? cur.cache_read : null,
      context: cur ? cur.context : null,
      blended: cur ? cur.blended : null,
      since: cur ? cur.date : null,
      verified: cur ? cur.verified : null,
      missing: !cur || !Number.isFinite(cur.blended) || cur.blended <= 0,
    });
  }

  return {
    registry: {
      grades: GRADES.map((g) => ({ ...g })),
      providers: Object.fromEntries(Object.entries(providers).map(([k, p]) => [k, { name: p.name, group: p.group }])),
      models,
    },
    rows,
    history,
  };
}

/** Cheapest first — the ranking the dashboard table uses, for the same reason. */
export function rankRows(rows) {
  return rows
    .filter((r) => !r.missing)
    .slice()
    .sort((a, b) => a.blended - b.blended || a.model.localeCompare(b.model));
}

export function filterByGrade(rows, grade) {
  if (!grade || grade === 'all') return rows;
  return rows.filter((r) => r.grade === grade);
}

/**
 * Percent change against the price in force `days` ago: the newest history
 * row for the model dated at or before that day. Rows are change points, so
 * this is the step function, not the nearest reading — the same rule the
 * water and electricity pages moved to (a rise in January is not September's
 * change). Null when nothing that old exists, which is every model on day
 * one and must read as "no data", never as 0%. A price that fell is good news.
 */
export function pctChange(history, modelId, latest, days, today) {
  if (!Array.isArray(history) || !Number.isFinite(latest)) return null;
  const now = today ? Date.parse(today + 'T00:00:00Z') : Date.now();
  const target = now - days * MS_DAY;
  let best = null;
  for (const row of history) {
    if (row.model_id !== modelId) continue;
    const ms = Date.parse(row.date + 'T00:00:00Z');
    if (!Number.isFinite(ms) || ms > target) continue;
    if (!best || ms > best.ms) best = { ms, value: Number(row.blended) };
  }
  if (!best || !Number.isFinite(best.value) || best.value === 0) return null;
  return ((latest - best.value) / best.value) * 100;
}

/**
 * "$4.00" / "$0.030" — a fixed number of decimals per magnitude band, because
 * these sit in right-aligned columns and a stripped trailing zero leaves the
 * decimal points a digit out of line.
 */
export function formatPrice(value) {
  if (!Number.isFinite(value)) return '—';
  if (value >= 100) return '$' + value.toFixed(0);
  if (value >= 1) return '$' + value.toFixed(2);
  return '$' + value.toFixed(3);
}

/** The human anchor: what it costs to read, and to write, a 300-page book. */
export function bookCost(inputPerM, outputPerM) {
  const scale = BOOK_TOKENS / 1e6;
  return {
    read: Number.isFinite(inputPerM) ? inputPerM * scale : null,
    write: Number.isFinite(outputPerM) ? outputPerM * scale : null,
  };
}

export function formatBookCost(value) {
  if (!Number.isFinite(value)) return '—';
  if (value < 0.01) return '<1¢';
  if (value < 1) return Math.round(value * 100) + '¢';
  return '$' + value.toFixed(2);
}
