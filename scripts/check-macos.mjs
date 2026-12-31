import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const require = createRequire(import.meta.url)
const manifest = require('../package.json')
const lock = require('../package-lock.json')
assert.equal(manifest.version, lock.version)
for (const arch of ['arm64', 'x64']) {
  for (const pkg of ['@esbuild/darwin-', '@resvg/resvg-js-darwin-']) {
    const entry = lock.packages['node_modules/' + pkg + arch]
    assert.ok(entry.os.includes('darwin') && entry.cpu.includes(arch) && entry.integrity)
  }
}
if (process.platform !== 'darwin') {
  console.log('macOS lockfile structure checked. Native checks skipped on ' + process.platform + '.')
} else {
  assert.ok(['x64', 'arm64'].includes(process.arch))
  assert.equal(process.versions.node.split('.')[0], '24', 'Select Node.js 24 before starting Studio.')
  for (const tool of ['node', 'npm', 'git', 'gh']) {
    const version = execFileSync(tool, ['--version'], { encoding: 'utf8', timeout: 8000 })
    console.log(tool, version.split('\n')[0])
  }
  require('esbuild').transformSync('export {}')
  assert.equal(typeof require('@resvg/resvg-js').Resvg, 'function')
  fs.accessSync(require('electron'), fs.constants.X_OK)
  console.log(
    'Native tools available for ' +
      process.arch +
      '. Run npm test and node tests/startup.cjs, then check input and preview in npm start.',
  )
}
