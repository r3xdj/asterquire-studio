import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import pkg from '../package.json' with { type: 'json' }

const [folder, platform] = process.argv.slice(2)
assert.ok(['windows', 'linux', 'macos'].includes(platform))
const arch = platform === 'macos' ? 'arm64' : 'x64'
const suffix = platform + '-' + arch
const { version } = pkg
const filename =
  'Asterquire-Studio-' +
  version +
  (platform === 'macos'
    ? '-macos-arm64.dmg'
    : platform === 'windows'
      ? '-windows-x64-setup.exe'
      : '-linux-x64.AppImage')
const file = (name) => path.join(folder, name)
const read = (name) => fs.readFileSync(file(name), 'utf8')
const digest = async (name) => {
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(file(name))) hash.update(chunk)
  return hash.digest('hex')
}
const meta = 'update-' + suffix + '.json'
const manifest = JSON.parse(read(meta))
const sha = await digest(filename)
assert.equal(manifest.arch, arch)
assert.ok(fs.lstatSync(file(filename)).isFile() && manifest.size > 0)
assert.equal(manifest.version, version)
assert.equal(manifest.platform, platform)
assert.equal(manifest.name, filename)
assert.equal(manifest.size, fs.statSync(file(filename)).size)
assert.equal(manifest.sha256, sha)
assert.equal(
  manifest.url,
  'https://github.com/r3xdj/asterquire-studio/releases/download/v' + version + '/' + filename,
)
const list = read('SHA256SUMS-' + suffix + '.txt')
  .trim()
  .split(/\r?\n/)
for (const name of [filename, meta]) assert.ok(list.includes((await digest(name)) + '  ' + name))
console.log(filename, sha)
