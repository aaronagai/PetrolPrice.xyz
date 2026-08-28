/**
 * MCP server for PetrolPrice — Streamable HTTP transport, stateless, Node runtime.
 *
 * Exposes the read-only tools in api/_lib/mcp-tools.mjs over the Model Context
 * Protocol so ChatGPT (Apps SDK), Claude connectors, Cursor, and any MCP host can
 * query fuel prices. Endpoint: POST https://mcp.petrolprice.xyz
 *
 * Stateless by design: a fresh Server + transport per request, no session id. Tools
 * are read-only and return in one shot, so no server→client streaming is required —
 * which is exactly what makes this safe on serverless (nothing outlives the request).
 *
 * Auth runs before the transport handshake so an unkeyed caller gets a plain JSON 401
 * it can read, rather than a protocol-level error buried in a stream. Free OAuth
 * sessions get one year of history; paid tiers add deeper history and API keys. The
 * caller's key is handed to the tools when present, then forwarded upstream —
 * entitlement is decided once, by /api/v1/history, not re-implemented here. See
 * api/_lib/mcp-auth.mjs for why this does not reuse authenticateRequest().
 *
 * Verified: the tool logic (scripts/mcp-tools.test.mjs). Still to verify on deploy:
 * the transport handshake, with MCP Inspector, before submitting to OpenAI.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { TOOLS } from './_lib/mcp-tools.mjs';
import { authenticateMcp, WWW_AUTHENTICATE } from './_lib/mcp-auth.mjs';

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

export function buildServer(ctx) {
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
      return await t.handler(request.params.arguments || {}, ctx);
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
        error: {
          code: -32000,
          message:
            'Method not allowed — MCP uses POST. If you opened this in a browser, the setup ' +
            'instructions are at https://petrolprice.xyz/mcp',
          data: { docs: 'https://petrolprice.xyz/mcp' },
        },
      }),
    );
    return;
  }

  // Gate before the handshake. A 401 here is a readable JSON body; the same refusal
  // raised inside the transport would reach the customer as an opaque stream error.
  const auth = await authenticateMcp(req.headers);
  if (!auth.ok) {
    res.statusCode = auth.status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'private, no-store');
    // RFC 9728 — the header that lets a connector discover our OAuth endpoints and
    // start a sign-in on its own. Without it the client cannot know where to log in.
    if (auth.status === 401) {
      res.setHeader('WWW-Authenticate', WWW_AUTHENTICATE);
    }
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: auth.message, data: { reason: auth.code, docs: 'https://petrolprice.xyz/api' } },
      }),
    );
    return;
  }

  const server = buildServer({ apiKey: auth.key, oauthToken: auth.oauthToken, tier: auth.tier });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
