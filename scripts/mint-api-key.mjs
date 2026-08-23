#!/usr/bin/env node
/**
 * Mint, list and revoke PetrolPrice API keys.
 *
 * Phase 1 has no Stripe and no self-serve dashboard on purpose — with a handful
 * of customers, this script *is* the billing system. Keys are stored in the same
 * Upstash instance the price bundle uses, as SHA-256 hashes: the plaintext key is
 * printed once here and is unrecoverable afterwards.
 *
 * Needs KV_REST_API_URL and KV_REST_API_TOKEN in the environment. Pull them with
 * `vercel env pull` — but see the note below about which project you are linked to.
 *
 *   node scripts/mint-api-key.mjs mint --email a@b.com --tier pro
 *   node scripts/mint-api-key.mjs list
 *   node scripts/mint-api-key.mjs usage --customer cus_ab12cd34
 *   node scripts/mint-api-key.mjs revoke --key-hash <hash>
 *
 * `.vercel/project.json` points at `petrol-price-xyz`, which is correct — the duplicate
 * `petrolprice-xyz` project that this warning used to be about was deleted 2026-08-20.
 *
 * Minting by hand grants access but **does not exercise the Stripe webhook**, which is
 * still the one unproven link in the payment path. If the goal is to prove the product
 * works end to end, buy the subscription and refund it instead.
 */
import { kvReady, kvGet, kvSMembers } from '../api/_lib/kv-rest.js';
import { TIERS, kvKeyForHash, kvKeyForUsage, usagePeriod } from '../api/_lib/api-auth.js';
import { mintKey, revokeByHash, INDEX_KEY } from '../api/_lib/api-keys.js';

function die(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    args[key] = !next || next.startsWith('--') ? true : (i += 1, next);
  }
  return args;
}

async function mint(args) {
  const email = args.email;
  const tier = args.tier || 'free';
  if (!email || email === true) die('--email is required');
  if (!TIERS[tier]) die(`--tier must be one of: ${Object.keys(TIERS).join(', ')}`);

  // Shared with the Stripe webhook so both write the same record shape.
  const { key, record } = await mintKey({
    email,
    tier,
    customerId: args.customer && args.customer !== true ? args.customer : undefined,
  });

  const limit = TIERS[tier].monthlyRequests;
  console.log('');
  console.log(`  key         ${key}`);
  console.log(`  customer    ${record.customerId}`);
  console.log(`  email       ${email}`);
  console.log(`  tier        ${tier} (${Number.isFinite(limit) ? `${limit.toLocaleString()} req/mo` : 'unlimited'})`);
  console.log('');
  console.log('  This key is shown once and cannot be recovered — only its hash is stored.');
  console.log('');
}

async function list() {
  const hashes = await kvSMembers(INDEX_KEY);
  if (!hashes.length) {
    console.log('no keys minted yet');
    return;
  }
  const period = usagePeriod();
  const rows = [];
  for (const hash of hashes) {
    const account = await kvGet(kvKeyForHash(hash));
    if (!account) continue;
    const used = await kvGet(kvKeyForUsage(account.customerId, period));
    rows.push({
      customer: account.customerId,
      email: account.email,
      tier: account.tier,
      status: account.status,
      last4: account.last4 || '????',
      [`used ${period}`]: Number(used) || 0,
      hash: `${hash.slice(0, 12)}…`,
    });
  }
  console.table(rows);
}

async function usage(args) {
  const customer = args.customer;
  if (!customer || customer === true) die('--customer is required');
  const period = args.period && args.period !== true ? args.period : usagePeriod();
  const used = await kvGet(kvKeyForUsage(customer, period));
  console.log(`${customer} used ${Number(used) || 0} requests in ${period}`);
}

async function revoke(args) {
  const hash = args['key-hash'];
  if (!hash || hash === true) die('--key-hash is required (see `list`)');

  const full = hash.length === 64
    ? hash
    : (await kvSMembers(INDEX_KEY)).find((h) => h.startsWith(hash.replace(/…$/, '')));
  if (!full) die(`no key matching ${hash}`);

  // Keeps the record so usage history survives; the auth layer rejects on status.
  const account = await revokeByHash(full);
  if (!account) die('key not found');
  console.log(`revoked ${account.customerId} (${account.email})`);
}

const [, , command, ...rest] = process.argv;
const args = parseArgs(rest);

if (!kvReady()) {
  die('KV credentials missing — set KV_REST_API_URL and KV_REST_API_TOKEN (see the header comment)');
}

switch (command) {
  case 'mint': await mint(args); break;
  case 'list': await list(); break;
  case 'usage': await usage(args); break;
  case 'revoke': await revoke(args); break;
  default:
    console.log('usage: node scripts/mint-api-key.mjs <mint|list|usage|revoke> [--email …] [--tier …] [--customer …] [--key-hash …]');
    process.exit(command ? 1 : 0);
}
