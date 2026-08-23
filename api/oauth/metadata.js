/**
 * OAuth discovery documents. One handler, two documents, chosen by path.
 *
 *   /.well-known/oauth-protected-resource   (RFC 9728) — served on mcp.petrolprice.xyz
 *   /.well-known/oauth-authorization-server (RFC 8414) — served on petrolprice.xyz
 *
 * This is the whole reason a connector can "just log in". Claude or ChatGPT hits the
 * MCP server with no token, gets a 401 whose `WWW-Authenticate` names the resource
 * metadata URL, reads that to find the authorization server, reads the AS metadata to
 * find /authorize, /token and /register, registers itself, and opens a browser. No
 * human ever pastes anything.
 *
 * Both are public, cacheable, and contain no secrets.
 */
import { AS_ISSUER, RESOURCE } from '../_lib/oauth-store.mjs';

const PROTECTED_RESOURCE = {
  resource: RESOURCE,
  authorization_servers: [AS_ISSUER],
  scopes_supported: ['mcp'],
  bearer_methods_supported: ['header'],
  resource_documentation: 'https://petrolprice.xyz/mcp',
};

const AUTHORIZATION_SERVER = {
  issuer: AS_ISSUER,
  authorization_endpoint: `${AS_ISSUER}/oauth/authorize`,
  token_endpoint: `${AS_ISSUER}/oauth/token`,
  registration_endpoint: `${AS_ISSUER}/oauth/register`,
  scopes_supported: ['mcp'],
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  // PKCE S256 only. "plain" is in the RFC for legacy clients and is not a defence.
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  service_documentation: 'https://petrolprice.xyz/mcp',
};

export default function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, MCP-Protocol-Version');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const path = String(req.url || '').split('?')[0];
  const body = path.includes('oauth-protected-resource') ? PROTECTED_RESOURCE : AUTHORIZATION_SERVER;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.end(JSON.stringify(body, null, 2));
}
