/**
 * Sync provider logos from simple-icons into assets/vendor/ai-logos/ for static
 * hosting — the same pattern as copy-flag-icons.js, because on `/ai-prices` the
 * provider logo sits in the slot the market flag occupies on the dashboard.
 *
 * simple-icons ships CC0-licensed single-colour paths, which is exactly the
 * industrial look DESIGN.md asks for and means we redistribute nothing we are
 * not licensed to. Providers it does not carry (OpenAI and xAI were withdrawn
 * from the set; Amazon and Cohere were never in it) fall back to a monogram
 * chip in the page builder — never a hand-drawn approximation of a trademark.
 *
 * To add a real mark later: drop an official SVG at
 * assets/vendor/ai-logos/<slug>.svg and this script leaves it alone.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const destRoot = path.join(root, 'assets', 'vendor', 'ai-logos');

/** provider slug in data/ai-models-registry.json → simple-icons export name. */
const ICONS = {
  anthropic: 'siAnthropic',
  google: 'siGooglegemini',
  deepseek: 'siDeepseek',
  qwen: 'siQwen',
  mistral: 'siMistralai',
  moonshot: 'siMoonshotai',
  meta: 'siMeta',
  perplexity: 'siPerplexity',
};

let icons;
try {
  icons = require('simple-icons');
} catch (_) {
  process.stderr.write('copy-ai-logos: skip (npm install simple-icons first)\n');
  process.exit(0);
}

fs.mkdirSync(destRoot, { recursive: true });

const written = [];
const missing = [];
for (const [slug, exportName] of Object.entries(ICONS)) {
  const icon = icons[exportName];
  if (!icon || !icon.path) {
    missing.push(slug);
    continue;
  }
  const dest = path.join(destRoot, `${slug}.svg`);
  /* currentColor, not the brand hex: the chip inherits row colour so the table
     stays monochrome in both themes. The brand hex is kept in the registry for
     surfaces that want it. */
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" role="img" ' +
    `aria-label="${icon.title}"><title>${icon.title}</title>` +
    `<path fill="currentColor" d="${icon.path}"/></svg>\n`;
  fs.writeFileSync(dest, svg);
  written.push(slug);
}

process.stdout.write(
  `copy-ai-logos: wrote ${written.length} marks to assets/vendor/ai-logos` +
    (missing.length ? ` (no icon for: ${missing.join(', ')})` : '') +
    '\n',
);
