/**
 * In-process MCP protocol test for the PetrolPrice server (api/mcp.js).
 *
 * Drives the real Server via a linked in-memory transport with a real MCP Client, so
 * it exercises the initialize handshake, tools/list, and tools/call end-to-end — the
 * MCP wiring, not just the tool handlers (those are in mcp-tools.test.mjs). The HTTP
 * transport on Vercel is validated separately with MCP Inspector.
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
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
// Dynamic: a static import is hoisted above the env assignment above.
const { buildServer } = await import('../api/mcp.js');

let passed = 0;
const ok = (m) => { console.log('  ✓', m); passed++; };

console.log('MCP server protocol test (in-memory)\n');

const server = buildServer();
const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
await server.connect(serverTransport);

const client = new Client({ name: 'petrolprice-test-client', version: '1.0.0' }, { capabilities: {} });
await client.connect(clientTransport); // performs the initialize handshake
ok('client ↔ server initialize handshake completed');

// tools/list
const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
assert.deepEqual(names, ['get_brent_crude', 'get_fuel_prices', 'get_price_history', 'list_fuel_markets']);
assert.ok(tools.every((t) => t.inputSchema && t.inputSchema.type === 'object'), 'every tool advertises an object inputSchema');
assert.ok(tools.every((t) => t.annotations && t.annotations.readOnlyHint === true), 'every tool advertises read-only');
ok(`tools/list → ${tools.length} tools, all read-only with schemas`);

// tools/call — get_fuel_prices
const priced = await client.callTool({ name: 'get_fuel_prices', arguments: { market: 'GB' } });
assert.ok(!priced.isError, 'get_fuel_prices not an error');
assert.equal(priced.structuredContent.country_code, 'GB');
assert.ok(priced.content[0].text.includes('United Kingdom'), 'narration present');
ok('tools/call get_fuel_prices("GB") → GB structuredContent + narration');

// tools/call — unknown tool is a clean error, not a throw
const bad = await client.callTool({ name: 'does_not_exist', arguments: {} });
assert.ok(bad.isError, 'unknown tool → isError');
ok('tools/call unknown tool → clean isError result');

await client.close();
await server.close();
console.log(`\n${passed} checks passed.`);
