#!/usr/bin/env node
/**
 * Fail the build if any HTML page, partial or page template points at a static
 * asset that does not exist in the repo. Catches the class of bug where assets
 * are moved and a reference is missed: the page still renders, so nothing fails
 * except a broken <img> for anyone whose browser has not cached the old path.
 *
 * Only file references are checked (paths ending in a static extension), so
 * route-shaped hrefs handled by vercel.json rewrites are left alone.
 */
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const ASSET_EXT = new Set([
  '.svg', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.ico',
  '.css', '.js', '.mjs', '.json', '.webmanifest',
  '.woff', '.woff2', '.ttf', '.otf',
  '.mp4', '.webm', '.mp3', '.zip', '.csv',
]);

/* Never in the repo: built during deploy (see .gitignore) or served by Vercel. */
const NOT_IN_REPO = ['og/', 'assets/fuel-surcharge-data.json', '_vercel/'];

const files = execSync(
  "git ls-files '*.html' '*.webmanifest' 'scripts/lib/*-page.mjs'",
  { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }
)
  .split('\n')
  .filter(Boolean);

const REF = /(?:src|href)\s*=\s*(?:"([^"]+)"|'([^']+)')/g;
const bad = [];

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const seen = new Set();
  for (const match of text.matchAll(REF)) {
    const raw = match[1] ?? match[2];
    if (seen.has(raw)) continue;
    seen.add(raw);
    if (/^(?:[a-z]+:|\/\/|#|\?)/i.test(raw)) continue;
    if (raw.includes('${') || raw.includes('{{')) continue;

    const url = raw.split(/[?#]/)[0];
    if (!url || !ASSET_EXT.has(path.extname(url).toLowerCase())) continue;

    const target = url.startsWith('/')
      ? url.slice(1)
      : path.posix.normalize(path.posix.join(path.posix.dirname(file), url));
    if (NOT_IN_REPO.some((prefix) => target.startsWith(prefix))) continue;
    if (fs.existsSync(target)) continue;

    bad.push(`${file} → ${raw} (resolves to /${target})`);
  }
}

if (bad.length) {
  console.error('validate-asset-refs: references to missing files:\n');
  for (const msg of bad) console.error(`  • ${msg}`);
  process.exit(1);
}

console.log(`validate-asset-refs: ok (${files.length} files)`);
