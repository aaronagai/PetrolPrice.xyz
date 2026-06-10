#!/usr/bin/env node
/**
 * Fail the build if vercel.json uses :path* catch-all patterns that trigger
 * Vercel ColonToken errors. Non-capturing (?:…) groups are allowed (see e630336).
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

if (bad.length) {
  console.error('validate-vercel-json: invalid routing sources in vercel.json:\n');
  for (const msg of bad) console.error(`  • ${msg}`);
  process.exit(1);
}

console.log('validate-vercel-json: ok');
