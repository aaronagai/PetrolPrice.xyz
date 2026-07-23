/**
 * HTTP transport test for api/mcp.js — the closest local approximation of Vercel.
 *
 * Wraps the exported default handler in a plain Node HTTP server, pre-parsing the
 * JSON body into req.body exactly as Vercel's Node runtime does, then drives it with
 * the SDK's real StreamableHTTPClientTransport over the loopback. Verifies the full
 * HTTP MCP round-trip (POST initialize → tools/list → tools/call) end-to-end.
 */
import http from 'node:http';
import assert from 'node:assert';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import handler from '../api/mcp.js';

let passed = 0;
const ok = (m) => { console.log('  ✓', m); passed++; };
console.log('MCP HTTP transport test (loopback, Vercel-style req.body)\n');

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
const url = new URL(`http://127.0.0.1:${port}/api/mcp`);

const client = new Client({ name: 'http-test-client', version: '1.0.0' }, { capabilities: {} });
const transport = new StreamableHTTPClientTransport(url);

try {
  await client.connect(transport); // POST initialize over HTTP
  ok('HTTP initialize handshake completed');

  const { tools } = await client.listTools();
  assert.equal(tools.length, 4, 'four tools over HTTP');
  ok(`HTTP tools/list → ${tools.length} tools`);

  const r = await client.callTool({ name: 'get_brent_crude', arguments: {} });
  assert.ok(!r.isError, 'get_brent_crude ok over HTTP');
  assert.ok(typeof r.structuredContent.latest_usd_per_bbl === 'number', 'structuredContent survives HTTP');
  ok(`HTTP tools/call get_brent_crude → $${r.structuredContent.latest_usd_per_bbl}/bbl`);
} finally {
  await client.close().catch(() => {});
  server.close();
}

console.log(`\n${passed} checks passed.`);
