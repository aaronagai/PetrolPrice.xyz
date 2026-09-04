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
const { TOOLS, _resetCaches } = await import('../api/_lib/mcp-tools.mjs');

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

  _resetCaches();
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

// --- offline paths: resolving a market must cost no round trip -----------
{
  // The registry is a build-time constant now, so anything that only needs a lookup must
  // work with the network unplugged. A throwing fetch turns a regression into a failure
  // here rather than into a silent extra hop in production.
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('network used on an offline path'); };
  try {
    const prices = tool('get_fuel_prices');

    const unknownCode = await prices.handler({ market: 'XX' });
    assert.ok(unknownCode.isError, 'unknown ISO code is an error');
    assert.match(unknownCode.content[0].text, /not a market this API serves/);

    const unknownName = await prices.handler({ market: 'Narnia' });
    assert.ok(unknownName.isError, 'unknown name is an error');

    const hist = await tool('get_price_history').handler({ market: 'XX' });
    assert.ok(hist.isError, 'history refuses an unknown code without calling out');

    const markets = await tool('list_fuel_markets').handler({});
    assert.ok(markets.structuredContent.count >= 150, 'registry served from the module');
  } finally {
    globalThis.fetch = realFetch;
  }
  ok('unknown markets + list_fuel_markets resolve with zero network calls');
}

// --- billing invariant: a metered credential is never short-circuited -----
{
  // `/api/v1/prices` counts every `pp_live_…` request against the account's monthly
  // allowance (api-auth.js:333). Reading KV directly for a keyed caller would spend quota
  // without recording it, so this asserts the fast path stays off for them — and that an
  // OAuth caller, whom v1 does not meter, does take it.
  const realFetch = globalThis.fetch;
  const prevUrl = process.env.KV_REST_API_URL;
  const prevTok = process.env.KV_REST_API_TOKEN;
  process.env.KV_REST_API_URL = 'https://kv.invalid';
  process.env.KV_REST_API_TOKEN = 'test-token';

  let calls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('kv.invalid')) {
      return new Response(JSON.stringify({ result: null }), { status: 200 });
    }
    return new Response(JSON.stringify({
      updated_at: '2026-01-01',
      data: [{
        country: 'United Kingdom', country_code: 'GB', currency: 'GBP',
        prices: { RON95: 1.5 }, updated_at: '2026-01-01',
      }],
    }), { status: 200 });
  };

  const restoreEnv = () => {
    if (prevUrl === undefined) delete process.env.KV_REST_API_URL;
    else process.env.KV_REST_API_URL = prevUrl;
    if (prevTok === undefined) delete process.env.KV_REST_API_TOKEN;
    else process.env.KV_REST_API_TOKEN = prevTok;
  };

  try {
    const prices = tool('get_fuel_prices');

    _resetCaches();
    calls = [];
    await prices.handler({ market: 'GB' }, { apiKey: 'pp_live_test' });
    assert.ok(!calls.some((u) => u.includes('kv.invalid')), 'keyed caller never reads KV directly');
    assert.ok(calls.some((u) => u.includes('/api/v1/prices')), 'keyed caller goes through metered v1');

    _resetCaches();
    calls = [];
    const viaOauth = await prices.handler({ market: 'GB' }, { oauthToken: 'ppx_at_test' });
    assert.ok(calls.some((u) => u.includes('kv.invalid')), 'oauth caller tries the KV fast path');
    assert.ok(calls.some((u) => u.includes('/api/v1/prices')), 'a bundle miss falls back to v1');
    assert.equal(viaOauth.structuredContent.country_code, 'GB', 'fallback still returns a record');
  } finally {
    globalThis.fetch = realFetch;
    restoreEnv();
    _resetCaches();
  }
  ok('pp_live_ keys stay on the metered route; oauth takes the KV fast path');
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
