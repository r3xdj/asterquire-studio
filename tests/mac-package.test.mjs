import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import pkg from '../package.json' with { type: 'json' }
import { macLayout, macConfig, requireArm64 } from '../scripts/mac-package.mjs'

test('DMG requires native Apple Silicon and no Apple signing account', () => {
  requireArm64('darwin', 'arm64')
  for (const [platform, arch] of [
    ['darwin', 'x64'],
    ['linux', 'arm64'],
    ['win32', 'x64'],
  ])
    assert.throws(() => requireArm64(platform, arch), /Apple Silicon/)
  const { mac, dmg } = macConfig(pkg)
  assert.equal(mac.identity, null)
  assert.equal(mac.notarize, false)
  assert.equal(dmg.sign, false)
  assert.equal(dmg.writeUpdateInfo, false)
  assert.match(mac.bundleShortVersion, /^\d+\.\d+\.\d+$/)
  const layout = macLayout('out', pkg)
  assert.equal(layout.app, path.join('out', 'mac-arm64', pkg.productName + '.app'))
  assert.equal(layout.filename, 'Asterquire-Studio-' + pkg.version + '-macos-arm64.dmg')
})

test('Verify staged Mac metadata and reject a changed download', (ctx) => {
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'studio-meta-'))
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const { filename: name, dmg } = macLayout(dir, pkg)
  const bytes = randomBytes(64)
  const hash = (value) => createHash('sha256').update(value).digest('hex')
  const sha256 = hash(bytes)
  const { version } = pkg
  const url = 'https://github.com/r3xdj/asterquire-studio/releases/download/v' + version + '/' + name
  const data = JSON.stringify({
    version,
    name,
    sha256,
    size: bytes.length,
    platform: 'macos',
    arch: 'arm64',
    url,
  })
  const meta = 'update-macos-arm64.json'
  fs.writeFileSync(dmg, bytes)
  fs.writeFileSync(path.join(dir, meta), data)
  fs.writeFileSync(
    path.join(dir, 'SHA256SUMS-macos-arm64.txt'),
    sha256 + '  ' + name + '\n' + hash(data) + '  ' + meta + '\n',
  )
  const check = () =>
    spawnSync(process.execPath, ['scripts/verify-release.mjs', dir, 'macos'], { encoding: 'utf8' })
  const ok = check()
  assert.equal(ok.status, 0, ok.stderr)
  bytes[0] ^= 1
  fs.writeFileSync(dmg, bytes)
  assert.equal(check().status, 1)
})
