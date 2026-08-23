/**
 * Tests for the paid-agent-access gate.
 *
 * Two things are worth real money here and both were broken or absent before 2026-08-23:
 *
 *  1. `/api/v1/history` used to treat any request carrying `Origin: petrolprice.xyz` as
 *     first-party and hand back the entire archive, publicly cacheable. That header is
 *     forgeable from curl, so the paywall was decorative.
 *  2. `/api/mcp` had no authentication at all.
 *
 * Pure logic only — no network, no live KV. Runs under plain `node`.
 * Deliberately reads no ambient env: Vercel's build sets VERCEL_ENV and the KV vars, and
 * an env-defaulted assertion passes locally then fails the deploy (see CLAUDE.md).
 */
import assert from 'node:assert/strict';

const ok = (m) => console.log(`  ✓ ${m}`);

const { TIERS } = await import('../api/_lib/api-auth.js');
const { grantedHistoryDays } = await import('../api/v1/history.js');
const { extractKeyFromNodeHeaders } = await import('../api/_lib/mcp-auth.mjs');

/* ---------- history entitlement ---------- */

const keyedAs = (tier) => ({ mode: 'keyed', headers: { 'X-PetrolPrice-Tier': tier } });

assert.equal(grantedHistoryDays({ mode: 'anonymous-shadow', headers: {} }), 0);
assert.equal(grantedHistoryDays(keyedAs('free')), 0);
assert.equal(grantedHistoryDays(keyedAs('starter')), 1_095);
assert.equal(grantedHistoryDays(keyedAs('pro')), 3_650);
assert.equal(grantedHistoryDays(keyedAs('enterprise')), Number.POSITIVE_INFINITY);
ok('history depth follows the tier on the key');

// The regression that matters: a forged Origin must not buy the archive.
assert.equal(
  grantedHistoryDays({ mode: 'first-party', headers: { 'X-PetrolPrice-Auth': 'first-party' } }),
  0,
  'first-party must NOT unlock history — Origin is forgeable from any server',
);
ok('first-party origin grants no history (the 2026-08-23 bypass stays closed)');

// An unknown tier name must fall back to nothing, never to everything.
assert.equal(grantedHistoryDays(keyedAs('max')), 0, 'a retired tier name must not grant depth');
assert.equal(grantedHistoryDays({ mode: 'keyed', headers: {} }), 0);
ok('unknown or missing tier fails closed');

// KV down: serve a valid-looking key, but only at the lower paid depth.
assert.equal(grantedHistoryDays({ mode: 'keyed-degraded', headers: {} }), TIERS.starter.historyDays);
assert.ok(
  grantedHistoryDays({ mode: 'keyed-degraded', headers: {} }) < TIERS.pro.historyDays,
  'a degraded read must not be a free upgrade to Pro',
);
ok('degraded mode fails open to Starter depth, not Pro');

/* ---------- MCP key extraction ---------- */

assert.equal(extractKeyFromNodeHeaders({ authorization: 'Bearer pp_live_abc' }), 'pp_live_abc');
assert.equal(extractKeyFromNodeHeaders({ authorization: 'bearer pp_live_abc' }), 'pp_live_abc');
assert.equal(extractKeyFromNodeHeaders({ 'x-api-key': 'pp_live_xyz' }), 'pp_live_xyz');
assert.equal(extractKeyFromNodeHeaders({ 'x-api-key': ['pp_live_arr'] }), 'pp_live_arr');
assert.equal(extractKeyFromNodeHeaders({}), null);
assert.equal(extractKeyFromNodeHeaders(null), null);
assert.equal(extractKeyFromNodeHeaders({ authorization: 'Basic pp_live_abc' }), null);
assert.equal(extractKeyFromNodeHeaders({ authorization: 'Bearer   ' }), null);
ok('MCP key extraction handles both headers, array values, and rejects non-bearer schemes');

// MCP must never honour an Origin — an agent is not a browser.
assert.equal(
  extractKeyFromNodeHeaders({ origin: 'https://petrolprice.xyz' }),
  null,
  'an Origin header must not stand in for a key on MCP',
);
ok('MCP ignores Origin entirely');

/* ---------- the tier gate MCP applies ---------- */

assert.equal(TIERS.free.mcp, false, 'Free is website-only — this is the whole business model');
for (const t of ['starter', 'pro', 'enterprise']) {
  assert.equal(TIERS[t].mcp, true, `${t} must include MCP`);
}
ok('free has no MCP; every paid tier does');

/* ---------- OAuth tokens are a first-class credential ---------- */

const { WWW_AUTHENTICATE } = await import('../api/_lib/mcp-auth.mjs');
assert.match(
  WWW_AUTHENTICATE,
  /resource_metadata="https:\/\/mcp\.petrolprice\.xyz\/\.well-known\/oauth-protected-resource"/,
  'the 401 challenge must name the discovery document, or a connector cannot sign in',
);
ok('the 401 challenge advertises OAuth discovery (RFC 9728)');

console.log('mcp-auth: all checks passed');
