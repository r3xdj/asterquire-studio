import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import pkg from '../package.json' with { type: 'json' }

const [folder, platform = process.platform === 'win32' ? 'windows' : process.platform] =
  process.argv.slice(2)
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
const sums = []
async function verify(name) {
  const stat = fs.lstatSync(file(name))
  assert.ok(stat.isFile() && stat.size > 0, name)
  const sha256 = await digest(name)
  sums.push(sha256 + '  ' + name)
  const url = 'https://github.com/r3xdj/asterquire-studio/releases/download/v' + version + '/' + name
  return { name, size: stat.size, sha256, url }
}
const expected = { version, platform, arch, ...(await verify(filename)) }
if (platform === 'linux') {
  const base = filename.slice(0, -'.AppImage'.length)
  expected.packages = {
    pacman: await verify(base + '.pkg.tar.zst'),
    deb: await verify(base + '.deb'),
    rpm: await verify(base + '.rpm'),
  }
}
assert.deepEqual(manifest, expected)
await verify(meta)
const list = read('SHA256SUMS-' + suffix + '.txt')
  .trimEnd()
  .split(/\r?\n/)
assert.deepEqual(list.sort(), sums.sort())
console.log(platform, version, 'verified', sums.length, 'files')
