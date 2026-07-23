/**
 * MCP server for PetrolPrice — Streamable HTTP transport, stateless, Node runtime.
 *
 * Exposes the read-only tools in api/_lib/mcp-tools.mjs over the Model Context
 * Protocol so ChatGPT (Apps SDK), Claude connectors, Cursor, and any MCP host can
 * query fuel prices. Endpoint: POST https://petrolprice.xyz/api/mcp
 *
 * Stateless by design: a fresh Server + transport per request, no session id. Tools
 * are read-only and return in one shot, so no server→client streaming is required —
 * which is exactly what makes this safe on serverless (nothing outlives the request).
 *
 * Verified: the tool logic (scripts/mcp-tools.test.mjs). Still to verify on deploy:
 * the transport handshake, with MCP Inspector, before submitting to OpenAI.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { TOOLS } from './_lib/mcp-tools.mjs';

const SERVER_INFO = { name: 'petrolprice', version: '1.0.0' };

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version',
  );
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
}

export function buildServer() {
  const server = new Server(SERVER_INFO, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: t.annotations,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const t = TOOLS.find((x) => x.name === request.params.name);
    if (!t) {
      return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${request.params.name}` }] };
    }
    try {
      return await t.handler(request.params.arguments || {});
    } catch (err) {
      const msg = err && err.message ? err.message : 'unknown error';
      return { isError: true, content: [{ type: 'text', text: `Tool error: ${msg}` }] };
    }
  });

  return server;
}

export default async function handler(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST, OPTIONS');
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: 'Method not allowed. MCP uses POST to this endpoint.' },
      }),
    );
    return;
  }

  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
