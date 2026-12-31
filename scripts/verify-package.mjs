import { handbookFiles } from './handbook.mjs'
import { languageFiles } from './language-runtime.mjs'
import { macLayout, requireArm64, verifyApp, verifyDmg } from './mac-package.mjs'
import { notices } from './notices.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const asar = require('@electron/asar')
const pkg = require('../package.json')
const mac = process.platform === 'darwin'
const dmg = process.argv.includes('--dmg')
if (dmg && !mac) throw Error('DMG verification requires macOS')
if (mac) requireArm64()
else if (!['linux', 'win32'].includes(process.platform) || process.arch !== 'x64')
  throw Error('Unsupported package platform')
const out = path.join(root, 'out')
const layout = mac && macLayout(out, pkg)
const folder = mac ? layout.folder : process.platform === 'win32' ? 'win-unpacked' : 'linux-unpacked'
const resources = mac
  ? path.join(layout.app, 'Contents', 'Resources')
  : path.join(out, folder, 'resources')
const archive = path.join(resources, 'app.asar')
const dist = path.join(root, 'dist')
const text = fs.readFileSync(path.join(dist, 'app.css'), 'utf8')
const assets = new Set(text.match(/(?:dawn|twilight)-\w+\.(?:svg|woff2)/g))
for (const prefix of ['dawn-', 'twilight-']) {
  assert.equal(
    [...assets].filter((file) => file.startsWith(prefix)).length,
    1,
    'Missing or duplicate asset: ' + prefix,
  )
}
const bundle = [
  'main.cjs',
  'preload.cjs',
  'app.js',
  'app.css',
  'asterquire.png',
  'asterquire.ico',
  'index.html',
  ...assets,
  ...handbookFiles(),
]
const files = asar.listPackage(archive).map((file) => file.replace(/^[/\\]/, ''))
assert.deepEqual(files.sort(), [...bundle, 'package.json'].sort(), 'Unexpected files in app.asar')
const manifest = JSON.parse(asar.extractFile(archive, 'package.json').toString('utf8'))
assert.equal(manifest.version, pkg.version)
assert.equal(manifest.name, pkg.name)
assert.equal(manifest.main, 'main.cjs')
for (const file of bundle) {
  const src = path.join(dist, file)
  assert.ok(
    asar.extractFile(archive, file).equals(fs.readFileSync(src)),
    'Packaged file differs: ' + file,
  )
}
const tools = path.join(path.dirname(archive), 'astro-tools')
assert.equal(
  fs.readFileSync(path.join(path.dirname(archive), 'THIRD-PARTY-NOTICES.txt'), 'utf8'),
  notices(),
)
const runtime = path.join(path.dirname(archive), 'runtime')
if (mac) {
  assert.ok(!fs.existsSync(runtime), 'macOS must use system Node.js')
  for (const name of ['LICENSE', 'LICENSES.chromium.html']) {
    const dest = name === 'LICENSE' ? 'LICENSE.electron.txt' : name
    const original = fs.readFileSync(path.join(root, 'node_modules/electron/dist', name))
    assert.ok(fs.readFileSync(path.join(resources, dest)).equals(original), 'Changed ' + name)
  }
  const hash = verifyApp(layout.app, pkg)
  if (dmg) verifyDmg(layout, pkg, hash)
} else {
  const windows = process.platform === 'win32'
  const nodeVersion = pkg.optionalDependencies[windows ? 'node-win-x64' : 'node-linux-x64']
  assert.equal(
    execFileSync(path.join(runtime, windows ? 'node.exe' : 'node'), ['-v'], {
      encoding: 'utf8',
    }).trim(),
    'v' + nodeVersion,
  )
  assert.ok(
    fs
      .readFileSync(path.join(runtime, 'LICENSE'))
      .equals(fs.readFileSync(path.join(root, 'scripts/licenses', 'node-' + nodeVersion + '.txt'))),
  )
}
const expected = languageFiles()
const actual = fs
  .readdirSync(tools, { recursive: true, withFileTypes: true })
  .filter((f) => !f.isDirectory())
assert.equal(actual.length, expected.size)
for (const [file, from] of expected)
  assert.ok(
    fs.readFileSync(path.join(tools, file)).equals(fs.readFileSync(from)),
    'Language tool differs ' + file,
  )
console.log(expected.size, 'language files verified')
console.log(folder, manifest.name, manifest.version, files.length, 'files verified')
