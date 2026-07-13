#!/usr/bin/env node
/** Convert @media (prefers-color-scheme: X) blocks to html[data-theme="X"] selectors. */
import fs from 'fs';

function findMatchingBrace(css, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < css.length; i++) {
    const c = css[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error('Unbalanced braces at ' + openIdx);
}

function splitRules(body) {
  const rules = [];
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i++;
    if (i >= body.length) break;
    if (body[i] === '/' && body[i + 1] === '*') {
      const end = body.indexOf('*/', i + 2);
      if (end === -1) throw new Error('Unclosed comment');
      rules.push({ type: 'comment', text: body.slice(i, end + 2) });
      i = end + 2;
      continue;
    }
    const selStart = i;
    while (i < body.length && body[i] !== '{') i++;
    if (i >= body.length) {
      const trail = body.slice(selStart).trim();
      if (trail) rules.push({ type: 'raw', text: trail });
      break;
    }
    const selector = body.slice(selStart, i).trim();
    const open = i;
    const close = findMatchingBrace(body, open);
    const decls = body.slice(open + 1, close);
    rules.push({ type: 'rule', selector, decls });
    i = close + 1;
  }
  return rules;
}

export function convertPrefers(css) {
  const re = /@media\s*\(\s*prefers-color-scheme:\s*(dark|light)\s*\)\s*\{/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(css))) {
    out += css.slice(last, m.index);
    const scheme = m[1];
    const openBrace = m.index + m[0].length - 1;
    const closeBrace = findMatchingBrace(css, openBrace);
    const body = css.slice(openBrace + 1, closeBrace);
    const rules = splitRules(body);
    const parts = [];
    for (const r of rules) {
      if (r.type === 'comment') {
        parts.push(r.text);
        continue;
      }
      if (r.type === 'raw') {
        parts.push(r.text);
        continue;
      }
      if (r.selector === ':root' || r.selector === 'html') {
        parts.push(`html[data-theme="${scheme}"] {${r.decls}\n    }`);
      } else {
        const sels = r.selector.split(',').map((s) => s.trim()).filter(Boolean);
        const prefixed = sels
          .map((s) => {
            if (/^html\b/.test(s)) return s.replace(/^html\b/, `html[data-theme="${scheme}"]`);
            if (/^:root\b/.test(s)) return s.replace(/^:root\b/, `html[data-theme="${scheme}"]`);
            return `html[data-theme="${scheme}"] ${s}`;
          })
          .join(',\n      ');
        parts.push(`${prefixed} {${r.decls}\n    }`);
      }
    }
    out += parts.join('\n\n    ');
    last = closeBrace + 1;
    re.lastIndex = last;
  }
  out += css.slice(last);
  return out;
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Usage: node scripts/rewrite-theme-media.mjs <css...>');
  process.exit(1);
}
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  if (!/@media\s*\(\s*prefers-color-scheme/.test(src)) {
    console.log('skip (already converted):', file);
    continue;
  }
  const next = convertPrefers(src);
  const left = (next.match(/@media\s*\(\s*prefers-color-scheme/g) || []).length;
  fs.writeFileSync(file, next);
  console.log(file, 'media left:', left, 'data-theme:', (next.match(/data-theme=/g) || []).length);
}
