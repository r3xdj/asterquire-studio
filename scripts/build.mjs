import './icons.mjs'
import { interfaceCopy } from './interface-copy.mjs'
import { manual } from './handbook.mjs'
import { build } from 'esbuild'
import fs from 'node:fs'
const formula = fs
  .readFileSync('node_modules/katex/dist/katex.min.css', 'utf8')
  .replace(
    /url\((fonts\/[\w-]+\.woff2)\) format\("woff2"\)[^;}]+/g,
    (_, name) =>
      'url(data:font/woff2;base64,' +
      fs.readFileSync('node_modules/katex/dist/' + name).toString('base64') +
      ') format("woff2")',
  )
const node = {
  define: {
    __STUDIO_HANDLES__: JSON.stringify(fs.readFileSync('src/shared/box-handles.ts', 'utf8')),
    __PRINT_CSS__: JSON.stringify(
      formula + '\n' + fs.readFileSync('src/main/article-print.css', 'utf8'),
    ),
  },
  bundle: true,
  loader: { '.txt': 'text' },
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  external: ['electron'],
  sourcemap: false,
}
await build({
  ...node,
  entryPoints: ['src/main/main.ts', 'src/main/preload.ts'],
  outdir: 'dist',
  outExtension: { '.js': '.cjs' },
})
await build({
  entryPoints: ['src/ui/index.tsx'],
  bundle: true,
  platform: 'browser',
  plugins:[interfaceCopy],
  format: 'iife',
  target: 'chrome138',
  jsx: 'automatic',
  minify: true,
  loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file', '.png': 'file', '.svg': 'file' },
  outfile: 'dist/app.js',
  define: {
    __STUDIO_MANUAL__: JSON.stringify(manual((src, name) => fs.copyFileSync(src, 'dist/' + name))),
    __STUDIO_VERSION__: JSON.stringify(JSON.parse(fs.readFileSync('package.json', 'utf8')).version),
    'process.env.NODE_ENV': '"production"',
  },
})
fs.copyFileSync('src/ui/index.html', 'dist/index.html')
const tests = fs
  .readdirSync('tests')
  .filter((f) => f.endsWith('.test.ts') || f==='preview.ts')
  .map((f) => 'tests/' + f)
if (tests.length)
  await build({ ...node, entryPoints: tests, outdir: 'dist/tests', outExtension: { '.js': '.cjs' } })
