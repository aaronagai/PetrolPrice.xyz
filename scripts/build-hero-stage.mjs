// Bundles the landing hero's stageshow demo (landing/stage/) into
// landing/hero-stage.min.js + .min.css. React is aliased to preact/compat to
// keep the bundle small. Run after editing anything in landing/stage/.
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const compat = path.join(root, 'node_modules/preact/compat')

await build({
  entryPoints: [path.join(root, 'landing/stage/entry.tsx')],
  outfile: path.join(root, 'landing/hero-stage.min.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['es2020', 'safari15', 'chrome100', 'firefox100'],
  jsx: 'automatic',
  jsxImportSource: 'preact',
  alias: {
    react: compat,
    'react-dom': compat,
    'react-dom/client': path.join(compat, 'client'),
    'react/jsx-runtime': path.join(root, 'node_modules/preact/jsx-runtime'),
  },
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
  logLevel: 'info',
})
