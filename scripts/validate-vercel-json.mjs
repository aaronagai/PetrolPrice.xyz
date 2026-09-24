#!/usr/bin/env node
/**
 * Fail the build if vercel.json uses :path* catch-all patterns that trigger
 * Vercel ColonToken errors. Non-capturing (?:…) groups are allowed (see e630336).
 *
 * Also counts the Node (serverless) functions under api/: the Hobby plan
 * refuses a deployment with more than 12 (`exceeded_serverless_functions_per_deployment`)
 * — after a full build, so the failure otherwise shows up minutes late and only
 * on Vercel. Edge functions (`runtime: 'edge'`) do not count; the gas cron was
 * the 13th and moved to the edge (2026-09-24).
 */
import fs from 'fs';
import path from 'path';

const configPath = path.join(process.cwd(), 'vercel.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const rules = [
  ...(config.headers || []),
  ...(config.rewrites || []),
  ...(config.redirects || []),
];

const bad = [];
for (const rule of rules) {
  const source = rule.source;
  if (typeof source !== 'string') continue;
  if (/:path/.test(source)) {
    bad.push(`${source} — use a regex like /api/(.*) instead of :path*`);
  }
}

const HOBBY_NODE_FUNCTION_LIMIT = 12;
function functionFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!e.name.startsWith('_')) out.push(...functionFiles(p));
    } else if (/\.(m?js|ts)$/.test(e.name) && !e.name.startsWith('_')) {
      out.push(p);
    }
  }
  return out;
}
const apiDir = path.join(process.cwd(), 'api');
const nodeFunctions = fs.existsSync(apiDir)
  ? functionFiles(apiDir).filter((f) => !/runtime:\s*['"]edge['"]/.test(fs.readFileSync(f, 'utf8')))
  : [];
if (nodeFunctions.length > HOBBY_NODE_FUNCTION_LIMIT) {
  bad.push(
    `${nodeFunctions.length} Node functions under api/ — the Hobby plan deploys at most ` +
      `${HOBBY_NODE_FUNCTION_LIMIT}. Make one edge (\`export const config = { runtime: 'edge' }\`) or merge routes:\n    ` +
      nodeFunctions.map((f) => path.relative(process.cwd(), f)).join('\n    '),
  );
}

if (bad.length) {
  console.error('validate-vercel-json: problems found:\n');
  for (const msg of bad) console.error(`  • ${msg}`);
  process.exit(1);
}

console.log('validate-vercel-json: ok');
