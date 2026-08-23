/**
 * HTTP transport test for api/mcp.js — the closest local approximation of Vercel.
 *
 * Wraps the exported default handler in a plain Node HTTP server, pre-parsing the
 * JSON body into req.body exactly as Vercel's Node runtime does, then drives it with
 * the SDK's real StreamableHTTPClientTransport over the loopback. Verifies the full
 * HTTP MCP round-trip (POST initialize → tools/list → tools/call) end-to-end.
 *
 * MCP is a paid surface as of 2026-08-23, so this covers both halves: an unkeyed
 * caller must be refused before the handshake, and a keyed one must get all the way
 * through to real data. Network-dependent (the tools call the live v1 API), which is
 * why it stays out of the deploy build — see package.json.
 */
/*
 * Runs against **staging**, not production. These tests exercise tool logic against real
 * data, and since 2026-08-23 production enforces API keys — a keyless call there returns
 * 401 and every assertion below fails for a reason that has nothing to do with the tools.
 * Staging is deliberately left unenforced so it stays testable keyless (see CLAUDE.md) and
 * reads the same KV bundle, so the data is identical. Override with PPX_MCP_BASE.
 */
process.env.PPX_MCP_BASE = process.env.PPX_MCP_BASE || 'https://staging.petrolprice.xyz';

import http from 'node:http';
import assert from 'node:assert';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

let passed = 0;
const ok = (m) => { console.log('  ✓', m); passed++; };
console.log('MCP HTTP transport test (loopback, Vercel-style req.body)\n');

/* ---------- in-memory Upstash stand-in, passing real HTTPS through ---------- */

const KV_URL = 'https://kv.test';
const store = new Map();
const realFetch = globalThis.fetch;

globalThis.fetch = async (url, init) => {
  // Only intercept the KV REST calls; the MCP tools' own HTTPS calls must go out.
  if (typeof url !== 'string' || !url.startsWith(KV_URL)) return realFetch(url, init);
  const [cmd, key, value] = JSON.parse(init.body);
  let result = null;
  if (cmd === 'GET') result = store.has(key) ? store.get(key) : null;
  else if (cmd === 'SET') { store.set(key, value); result = 'OK'; }
  else if (cmd === 'INCR') { const n = Number(store.get(key) || 0) + 1; store.set(key, String(n)); result = n; }
  else if (cmd === 'EXPIRE') result = 1;
  return { ok: true, json: async () => ({ result }) };
};

process.env.KV_REST_API_URL = KV_URL;
process.env.KV_REST_API_TOKEN = 'tok';

const handler = (await import('../api/mcp.js')).default;
const { hashKey, kvKeyForHash } = await import('../api/_lib/api-auth.js');

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8');
    try { req.body = raw ? JSON.parse(raw) : undefined; } catch { req.body = undefined; }
    Promise.resolve(handler(req, res)).catch((e) => {
      if (!res.headersSent) { res.statusCode = 500; res.end(String(e)); }
    });
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address();
const endpoint = `http://127.0.0.1:${port}/api/mcp`;

const rpc = (body, headers) =>
  realFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(headers || {}) },
    body: JSON.stringify(body),
  });

const INIT = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
};

try {
  /* ---------- the gate ---------- */

  const anon = await rpc(INIT);
  assert.equal(anon.status, 401, 'an unkeyed caller must be refused');
  assert.match(anon.headers.get('www-authenticate') || '', /Bearer/, 'must advertise bearer auth');
  const anonBody = await anon.json();
  assert.equal(anonBody.error.data.reason, 'authorization_required');
  // The header that lets a connector discover OAuth and sign the user in unaided.
  assert.match(
    anon.headers.get('www-authenticate') || '',
    /resource_metadata="https:\/\/mcp\.petrolprice\.xyz\/\.well-known\/oauth-protected-resource"/,
    'must point at the protected-resource metadata',
  );
  ok('unkeyed initialize → 401 advertising the OAuth discovery document');

  const junk = await rpc(INIT, { Authorization: 'Bearer not-a-key' });
  assert.equal(junk.status, 401);
  assert.equal((await junk.json()).error.data.reason, 'invalid_token');
  ok('malformed credential → 401 invalid_token');

  // The bypass that used to work on /api/v1/*: an Origin header is not a key.
  const forged = await rpc(INIT, { Origin: 'https://petrolprice.xyz' });
  assert.equal(forged.status, 401, 'a forged Origin must not stand in for a key on MCP');
  ok('forged Origin → 401 (no first-party bypass on MCP)');

  // A real key on a tier without MCP is a different refusal: 403, not 401.
  const freeKey = 'pp_live_' + 'f'.repeat(24);
  store.set(kvKeyForHash(await hashKey(freeKey)), { customerId: 'cus_free', tier: 'free', status: 'active' });
  const freeRes = await rpc(INIT, { Authorization: `Bearer ${freeKey}` });
  assert.equal(freeRes.status, 403, 'Free is website-only');
  assert.equal((await freeRes.json()).error.data.reason, 'mcp_not_included');
  ok('Free-tier key → 403 mcp_not_included');

  /* ---------- the happy path ---------- */

  const proKey = 'pp_live_' + 'p'.repeat(24);
  store.set(kvKeyForHash(await hashKey(proKey)), { customerId: 'cus_pro', tier: 'pro', status: 'active' });

  const client = new Client({ name: 'http-test-client', version: '1.0.0' }, { capabilities: {} });
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: { headers: { Authorization: `Bearer ${proKey}` } },
  });

  try {
    await client.connect(transport);
    ok('keyed HTTP initialize handshake completed');

    const { tools } = await client.listTools();
    assert.equal(tools.length, 4, 'four tools over HTTP');
    assert.ok(tools.some((t) => t.name === 'get_price_history'), 'history tool must be exposed');
    ok(`HTTP tools/list → ${tools.length} tools, including get_price_history`);

    const r = await client.callTool({ name: 'get_brent_crude', arguments: {} });
    assert.ok(!r.isError, 'get_brent_crude ok over HTTP');
    assert.ok(typeof r.structuredContent.latest_usd_per_bbl === 'number', 'structuredContent survives HTTP');
    ok(`HTTP tools/call get_brent_crude → $${r.structuredContent.latest_usd_per_bbl}/bbl`);
  } finally {
    await client.close().catch(() => {});
  }
} finally {
  server.close();
  globalThis.fetch = realFetch;
}

console.log(`\n${passed} checks passed.`);
