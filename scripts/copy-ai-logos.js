/**
 * Sync provider marks into assets/vendor/ai-logos/ for static hosting — the same
 * pattern as copy-flag-icons.js, because on `/intelligence` the provider mark sits
 * in the slot the market flag occupies on the dashboard.
 *
 * Source is @lobehub/icons-static-svg (MIT): a set built for exactly this — AI
 * provider and model marks, monochrome variants, all ten of our providers in
 * one place. simple-icons, the obvious first choice, is missing OpenAI and xAI
 * (both withdrawn from that set) and never carried Cohere or Bedrock, which
 * left four of the ten on monogram fallbacks.
 *
 * The marks are consumed as CSS masks, not <img>, so only their alpha matters —
 * they take the row's own colour and follow the theme. See providerMark() in
 * scripts/build-intelligence.mjs.
 *
 * To override any mark with an official file: this script writes only the slugs
 * it knows, so an SVG dropped at assets/vendor/ai-logos/<slug>.svg under a slug
 * not listed here is left alone.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const destRoot = path.join(root, 'assets', 'vendor', 'ai-logos');
const srcRoot = path.join(root, 'node_modules', '@lobehub', 'icons-static-svg', 'icons');

/** provider slug on the workbook's Overview (see api/_lib/intelligence-sheet.js) → icon file in the set. */
const ICONS = {
  anthropic: 'anthropic.svg',
  openai: 'openai.svg',
  /* Google's AI brand is Gemini; the plain Google mark is the search wordmark. */
  google: 'gemini.svg',
  deepseek: 'deepseek.svg',
  qwen: 'qwen.svg',
  mistral: 'mistral.svg',
  moonshot: 'moonshot.svg',
  xai: 'xai.svg',
  /* Nova ships through Bedrock, which is the mark people recognise for it. */
  amazon: 'bedrock.svg',
  cohere: 'cohere.svg',
};

if (!fs.existsSync(srcRoot)) {
  process.stderr.write('copy-ai-logos: skip (npm install @lobehub/icons-static-svg first)\n');
  process.exit(0);
}

fs.mkdirSync(destRoot, { recursive: true });

const written = [];
const missing = [];
for (const [slug, file] of Object.entries(ICONS)) {
  const src = path.join(srcRoot, file);
  if (!fs.existsSync(src)) {
    missing.push(`${slug} (${file})`);
    continue;
  }
  /* Normalise the box: the set sizes marks in `em`, which a mask cannot use. */
  const svg = fs
    .readFileSync(src, 'utf8')
    .replace(/\s(height|width)="1em"/g, '')
    .replace('<svg ', '<svg width="24" height="24" ');
  fs.writeFileSync(path.join(destRoot, `${slug}.svg`), svg);
  written.push(slug);
}

process.stdout.write(
  `copy-ai-logos: wrote ${written.length} marks to assets/vendor/ai-logos` +
    (missing.length ? ` (missing: ${missing.join(', ')})` : '') +
    '\n',
);
