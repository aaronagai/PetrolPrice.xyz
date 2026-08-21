#!/usr/bin/env node
/**
 * Apply landing lt-header / lt-footer chrome to marketing subpages.
 * Source of truth: partials/lt-header.html + partials/lt-footer.html
 *
 * Usage: node scripts/apply-lt-shell.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const header = fs.readFileSync(path.join(root, 'partials/lt-header.html'), 'utf8').trimEnd() + '\n';
const footer = fs
  .readFileSync(path.join(root, 'partials/lt-footer.html'), 'utf8')
  .replace(
    /class="lt-easter"/,
    'class="lt-easter lt-easter--compact"'
  )
  .trimEnd() + '\n';

const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@600&family=Inter:wght@400;500;600&display=swap';

const PAGES = [
  { file: 'about/index.html', extraCss: [] },
  { file: 'faq/index.html', extraCss: [], keepCareersJs: true },
  { file: 'careers/index.html', extraCss: [], keepCareersJs: true },
  { file: 'privacy/index.html', extraCss: [] },
  { file: 'terms/index.html', extraCss: [] },
  { file: 'blog/index.html', extraCss: ['/assets/blog.css?v=1'] },
  { file: 'blog/pre-seed/index.html', extraCss: ['/assets/blog.css?v=1'] },
  { file: 'methodology/index.html', extraCss: [] },
  { file: 'brand/index.html', extraCss: ['/assets/brand.css?v=1'] },
  { file: 'tools/fuel-surcharge/index.html', extraCss: [] },
];

function assetHref(file, absPath) {
  const depth = file.split('/').length - 1;
  if (absPath.startsWith('/')) {
    if (depth <= 1) return absPath;
    // Keep root-absolute paths — they work from any depth on Vercel
    return absPath;
  }
  return absPath;
}

function patchPage(rel) {
  const filePath = path.join(root, rel.file);
  let html = fs.readFileSync(filePath, 'utf8');

  // Theme color → landing white
  html = html.replace(
    /content="#fafaf8" media="\(prefers-color-scheme: light\)"/g,
    'content="#ffffff" media="(prefers-color-scheme: light)"'
  );

  // Fonts → landing weights
  html = html.replace(
    /href="https:\/\/fonts\.googleapis\.com\/css2\?[^"]+"/g,
    `href="${FONT_HREF}"`
  );

  // Stylesheets: drop shared.css; ensure lt-shell + careers (+ extras)
  const cssBlock = [
    '  <link rel="stylesheet" href="/assets/lt-shell.css?v=2" />',
    '  <link rel="stylesheet" href="/assets/careers.css?v=7" />',
    ...rel.extraCss.map((href) => `  <link rel="stylesheet" href="${assetHref(rel.file, href)}" />`),
  ].join('\n');

  html = html.replace(
    /\s*<link rel="stylesheet" href="[^"]*shared(\.min)?\.css[^"]*"\s*\/?>/g,
    ''
  );
  html = html.replace(
    /\s*<link rel="stylesheet" href="[^"]*careers\.css[^"]*"\s*\/?>/g,
    ''
  );
  html = html.replace(
    /\s*<link rel="stylesheet" href="[^"]*mediakit\.css[^"]*"\s*\/?>/g,
    ''
  );
  html = html.replace(
    /\s*<link rel="stylesheet" href="[^"]*brand\.css[^"]*"\s*\/?>/g,
    ''
  );
  html = html.replace(
    /\s*<link rel="stylesheet" href="[^"]*blog\.css[^"]*"\s*\/?>/g,
    ''
  );
  html = html.replace(
    /\s*<link rel="stylesheet" href="[^"]*lt-shell\.css[^"]*"\s*\/?>/g,
    ''
  );

  // Insert CSS after fonts noscript block (or after last font link)
  if (/<\/noscript>/.test(html)) {
    html = html.replace(/<\/noscript>/, `</noscript>\n${cssBlock}`);
  } else {
    html = html.replace(
      /(<link[^>]*fonts\.googleapis[^>]*>)/,
      `$1\n${cssBlock}`
    );
  }

  // Body class
  html = html.replace(/<body(\s[^>]*)?>/, (m) => {
    if (/class=/.test(m)) {
      return m.replace(/class="([^"]*)"/, (mm, c) =>
        c.includes('lt-page') ? mm : `class="${c} lt-page"`
      );
    }
    return '<body class="lt-page">';
  });

  // Header swap — replace lt-shell chrome only, stop at <main>
  // so nested article <header>s are never eaten.
  if (!/<header\b[^>]*\blt-header\b/.test(html)) {
    throw new Error(`${rel.file}: no lt-header found`);
  }
  if (!/<main\b/.test(html)) {
    throw new Error(`${rel.file}: no <main> found (cannot safely swap header)`);
  }
  html = html.replace(
    /<header\b[^>]*\blt-header\b[^>]*>[\s\S]*?(?:<\/header>\s*)?(?=<main\b)/i,
    header
  );
  // Footer swap (old site-footer or existing lt-footer)
  if (/<!-- ── Footer/.test(html)) {
    html = html.replace(/<!-- ── Footer[\s\S]*?<\/footer>\s*/, footer + '\n');
  } else if (/<footer class="site-footer"/.test(html)) {
    html = html.replace(/<footer class="site-footer"[\s\S]*?<\/footer>\s*/, footer + '\n');
  } else if (/<footer class="lt-footer"/.test(html)) {
    html = html.replace(
      /<footer class="lt-footer"[\s\S]*?<\/footer>\s*(?:<p class="lt-easter[\s\S]*?<\/p>\s*)?/,
      footer + '\n'
    );
  } else {
    throw new Error(`${rel.file}: no footer found`);
  }

  // Ensure lt-shell.js before </body>; keep careers.js if needed
  html = html.replace(/\s*<script[^>]*lt-shell\.js[^>]*><\/script>/g, '');
  const scripts = [];
  if (rel.keepCareersJs && !/careers\.js/.test(html)) {
    scripts.push('  <script defer src="/assets/careers.js?v=2"></script>');
  }
  scripts.push('  <script defer src="/assets/lt-shell.js?v=1"></script>');
  // Normalize careers.js path to absolute
  html = html.replace(
    /<script defer src="[^"]*careers\.js[^"]*"><\/script>/g,
    '<script defer src="/assets/careers.js?v=2"></script>'
  );
  if (!/lt-shell\.js/.test(html)) {
    html = html.replace(/<\/body>/, `${scripts.filter((s) => !html.includes(s.trim()) || s.includes('lt-shell')).join('\n')}\n</body>`);
  }
  // Simpler: always append lt-shell.js once before </body>
  if (!html.includes('lt-shell.js')) {
    html = html.replace(
      /<\/body>/,
      '  <script defer src="/assets/lt-shell.js?v=1"></script>\n</body>'
    );
  }

  fs.writeFileSync(filePath, html);
  console.log('updated', rel.file);
}

for (const page of PAGES) {
  patchPage(page);
}
