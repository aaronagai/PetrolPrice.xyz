/**
 * Pure logic for /ai-prices — no fetching, no filesystem, so it can be tested
 * without a network. See INTELLIGENCE-PRICE-PLAN.md for the locked basket.
 *
 * Headline = USD per million tokens, blended 3 input : 1 output, list price,
 * no caching, no batch, standard context. The blend ratio is fixed and public;
 * once the series is published it cannot move without breaking every history
 * row behind it.
 */

/** Locked. Do not retune without versioning the whole series. */
export const BASKET = Object.freeze({ input: 3, output: 1 });

/** 750 words ≈ 1000 tokens; a 300-page book ≈ 82,500 words. */
export const BOOK_TOKENS = 110000;

const MS_DAY = 86400000;

export function blendedPerMillion(inputPerM, outputPerM) {
  if (!Number.isFinite(inputPerM) || !Number.isFinite(outputPerM)) return null;
  const { input, output } = BASKET;
  return (inputPerM * input + outputPerM * output) / (input + output);
}

function perMillion(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n * 1e6;
}

/**
 * Registry + aggregator feed → one row per tracked model.
 *
 * A model in the registry the feed does not carry comes back with `missing:
 * true` rather than being dropped: a tracked model that silently vanishes from
 * the table looks the same as one that was never tracked, and the first is a
 * problem we want to see.
 */
export function rowsFromFeed(registry, feed) {
  const byFeedId = new Map();
  for (const m of (feed && feed.data) || []) {
    if (m && m.id) byFeedId.set(m.id, m);
  }

  const rows = [];
  for (const entry of registry.models || []) {
    if (entry.status === 'retired') continue;
    const provider = (registry.providers || {})[entry.provider] || {};
    const model = byFeedId.get(entry.feed_id);
    const pricing = (model && model.pricing) || {};
    const input = perMillion(pricing.prompt);
    const output = perMillion(pricing.completion);
    const blended = blendedPerMillion(input, output);

    rows.push({
      id: entry.id,
      provider: entry.provider,
      providerName: provider.name || entry.provider,
      model: entry.model,
      grade: entry.grade,
      input,
      output,
      cacheRead: perMillion(pricing.input_cache_read),
      cacheWrite: perMillion(pricing.input_cache_write),
      context: (model && model.context_length) || null,
      blended,
      missing: !model || blended == null,
    });
  }
  return rows;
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
 * Percent change against the newest history row at or before `target`.
 *
 * Same shape as the fuel table's change columns, and the same rule: a price
 * that fell is good news. Returns null when there is no row old enough — which
 * is every model on day one, and must read as "no data", never as 0%.
 */
export function pctChange(history, modelId, latest, days) {
  if (!Array.isArray(history) || !Number.isFinite(latest)) return null;
  const target = Date.now() - days * MS_DAY;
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

/** Six decimals: enough for a $0.015 model, short of float noise like 0.06562499999999999. */
const round6 = (n) => (Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : '');

/** One CSV row per model per day. Append-only; the archive is the asset. */
export function historyRows(rows, dateIso) {
  return rankRows(rows).map((r) => ({
    date: dateIso,
    model_id: r.id,
    input: round6(r.input),
    output: round6(r.output),
    blended: round6(r.blended),
    context: r.context || '',
  }));
}

export const HISTORY_HEADER = 'date,model_id,input,output,blended,context';

export function toCsvLine(row) {
  return [row.date, row.model_id, row.input, row.output, row.blended, row.context].join(',');
}

export function parseHistoryCsv(text) {
  const out = [];
  const lines = String(text || '').split('\n');
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const [date, model_id, input, output, blended, context] = line.split(',');
    out.push({ date, model_id, input: +input, output: +output, blended: +blended, context });
  }
  return out;
}
