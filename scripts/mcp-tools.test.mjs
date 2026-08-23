/**
 * Smoke test for the MCP tool logic (api/_lib/mcp-tools.mjs).
 *
 * Validates the tool handlers' shapes and behaviour against real data; the MCP transport
 * itself is validated separately (mcp-server / mcp-http tests, and MCP Inspector).
 */
/*
 * Runs against **staging**, not production. These tests exercise tool logic against real
 * data, and since 2026-08-23 production enforces API keys — a keyless call there returns
 * 401 and every assertion below fails for a reason that has nothing to do with the tools.
 * Staging is deliberately left unenforced so it stays testable keyless (see CLAUDE.md) and
 * reads the same KV bundle, so the data is identical. Override with PPX_MCP_BASE.
 */
process.env.PPX_MCP_BASE = process.env.PPX_MCP_BASE || 'https://staging.petrolprice.xyz';

import assert from 'node:assert';

// Dynamic: a static import is hoisted above the env assignment above, so the module
// would capture the default base URL before we can point it at staging.
const { TOOLS, _resetRegistryCache } = await import('../api/_lib/mcp-tools.mjs');

const tool = (name) => {
  const t = TOOLS.find((x) => x.name === name);
  assert.ok(t, `tool ${name} exists`);
  return t;
};

let passed = 0;
const ok = (msg) => { console.log('  ✓', msg); passed++; };

console.log('MCP tools smoke test (base:', process.env.PPX_MCP_BASE || 'https://petrolprice.xyz', ')\n');

// --- get_fuel_prices ---
{
  const t = tool('get_fuel_prices');
  const byCode = await t.handler({ market: 'GB' });
  assert.ok(!byCode.isError, 'GB not an error');
  assert.equal(byCode.structuredContent.country_code, 'GB');
  assert.equal(byCode.structuredContent.currency, 'GBP');
  assert.ok(byCode.structuredContent.prices && typeof byCode.structuredContent.prices === 'object', 'has prices');
  assert.ok(byCode.structuredContent.updated_at, 'has updated_at');
  assert.ok(byCode.content[0].text.includes('United Kingdom'), 'narration names market');
  ok('get_fuel_prices("GB") → GBP prices + updated_at');

  _resetRegistryCache();
  const byName = await t.handler({ market: 'Germany' });
  assert.equal(byName.structuredContent.country_code, 'DE', 'resolves name → DE');
  ok('get_fuel_prices("Germany") resolves name to DE');

  const bad = await t.handler({ market: 'Narnia' });
  assert.ok(bad.isError, 'unknown market is an error');
  ok('get_fuel_prices("Narnia") → graceful error');
}

// --- list_fuel_markets ---
{
  const t = tool('list_fuel_markets');
  const r = await t.handler({});
  assert.ok(r.structuredContent.count >= 150, `count sane (${r.structuredContent.count})`);
  assert.equal(r.structuredContent.markets.length, r.structuredContent.count, 'count matches array');
  assert.ok(r.structuredContent.markets[0].country_code, 'markets have codes');
  ok(`list_fuel_markets → ${r.structuredContent.count} markets`);
}

// --- get_brent_crude ---
{
  const t = tool('get_brent_crude');
  const r = await t.handler({});
  assert.ok(typeof r.structuredContent.latest_usd_per_bbl === 'number', 'latest is a number');
  assert.ok(r.structuredContent.series_recent.length > 0, 'has recent series');
  assert.ok(r.content[0].text.includes('Brent'), 'narration mentions Brent');
  ok(`get_brent_crude → $${r.structuredContent.latest_usd_per_bbl}/bbl`);
}

// --- metadata sanity (what the MCP server will advertise) ---
for (const t of TOOLS) {
  assert.ok(/^[a-z_]+$/.test(t.name), `${t.name} is snake_case`);
  assert.ok(t.description.length > 20, `${t.name} has a real description`);
  assert.ok(t.inputSchema && t.inputSchema.type === 'object', `${t.name} has object inputSchema`);
  assert.ok(t.annotations.readOnlyHint === true, `${t.name} annotated read-only`);
}
ok(`all ${TOOLS.length} tools have valid, read-only metadata`);

console.log(`\n${passed} checks passed.`);
