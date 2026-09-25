/**
 * Minify home-app-critical JS and site CSS for production (run before deploy).
 * Sources stay readable; HTML references *.min.js and cache-busted app.css.
 */
const fs = require('fs');
const path = require('path');
const { minify: minifyJs } = require('terser');
const CleanCSS = require('clean-css');

const root = path.join(__dirname, '..');
const assets = path.join(root, 'assets');

const JS_PAIRS = [
  ['app-home-core.js', 'app-home-core.min.js'],
  ['compare-engine.js', 'compare-engine.min.js'],
  ['app-compare.js', 'app-compare.min.js'],
  ['config.js', 'config.min.js'],
  ['market-sources.js', 'market-sources.min.js'],
  ['utils.js', 'utils.min.js'],
  ['home-parse-worker.js', 'home-parse-worker.min.js'],
  ['app-settings.js', 'app-settings.min.js'],
  ['app-nav-menu.js', 'app-nav-menu.min.js'],
  ['app-rail.js', 'app-rail.min.js'],
  ['overview.js', 'overview.min.js'],
  ['app-time-machine.js', 'app-time-machine.min.js'],
  ['posthog.js', 'posthog.min.js'],
  ['i18n.js', 'i18n.min.js'],
  ['a2hs.js', 'a2hs.min.js'],
  ['fuel-surcharge.js', 'fuel-surcharge.min.js'],
];

const CSS_PAIRS = [
  ['app.css', 'app.min.css'],
  ['app-rail.css', 'app-rail.min.css'],
  ['overview.css', 'overview.min.css'],
  ['shared.css', 'shared.min.css'],
  ['compare.css', 'compare.min.css'],
];

async function minifyOneJs(srcName, destName) {
  const srcPath = path.join(assets, srcName);
  const destPath = path.join(assets, destName);
  const code = fs.readFileSync(srcPath, 'utf8');
  const result = await minifyJs(code, {
    compress: { passes: 2 },
    mangle: true,
    format: { comments: false },
  });
  if (result.error) throw result.error;
  fs.writeFileSync(destPath, result.code);
  process.stdout.write(
    `minify: ${srcName} → ${destName} (${code.length} → ${result.code.length} bytes)\n`,
  );
}

function minifyOneCss(srcName, destName) {
  const srcPath = path.join(assets, srcName);
  const destPath = path.join(assets, destName);
  const src = fs.readFileSync(srcPath, 'utf8');
  const out = new CleanCSS({ level: 2 }).minify(src);
  if (out.errors && out.errors.length) {
    throw new Error(`${srcName}: ${out.errors.join('; ')}`);
  }
  fs.writeFileSync(destPath, out.styles);
  process.stdout.write(
    `minify: ${srcName} → ${destName} (${src.length} → ${out.styles.length} bytes)\n`,
  );
}

(async function main() {
  for (const [src, dest] of JS_PAIRS) {
    await minifyOneJs(src, dest);
  }
  for (const [src, dest] of CSS_PAIRS) {
    minifyOneCss(src, dest);
  }
})().catch(function (err) {
  process.stderr.write(String(err && err.stack ? err.stack : err) + '\n');
  process.exit(1);
});
