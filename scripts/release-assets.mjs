import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import pkg from '../package.json' with { type: 'json' }
import semver from 'semver'

process.chdir(fileURLToPath(new URL('../out/', import.meta.url)))
const { version } = pkg
const mac = process.platform === 'darwin'
const arch = mac ? 'arm64' : 'x64'
if (
  semver.valid(version) !== version ||
  process.arch !== arch ||
  !['linux', 'win32', 'darwin'].includes(process.platform)
)
  throw Error('Unsupported version or platform')
const platform = mac ? 'macos' : process.platform === 'linux' ? 'linux' : 'windows'
const suffix = platform + '-' + arch
const base = 'Asterquire-Studio-' + version + '-' + suffix
const metadata = 'update-' + suffix + '.json'
const linux = platform === 'linux'
if (linux) execFileSync('bash', ['../scripts/linux-packages.sh'], { stdio: 'inherit' })
const sums = []
async function asset(extension) {
  const name = base + extension
  const stat = fs.lstatSync(name)
  if (!stat.isFile() || !stat.size) throw Error('Missing installer: ' + name)
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(name)) hash.update(chunk)
  const sha256 = hash.digest('hex')
  const url = 'https://github.com/r3xdj/asterquire-studio/releases/download/v' + version + '/' + name
  sums.push(sha256 + '  ' + name)
  return { name, size: stat.size, sha256, url }
}
const primary = await asset(mac ? '.dmg' : linux ? '.AppImage' : '-setup.exe')
const manifest = { version, platform, arch, ...primary }
if (linux) {
  manifest.packages = {
    pacman: await asset('.pkg.tar.zst'),
    deb: await asset('.deb'),
    rpm: await asset('.rpm'),
  }
}
const data = JSON.stringify(manifest, null, 2) + '\n'
sums.push(createHash('sha256').update(data).digest('hex') + '  ' + metadata)
const sum = sums.join('\n') + '\n'
fs.writeFileSync(metadata, data)
fs.writeFileSync('SHA256SUMS-' + suffix + '.txt', sum)
console.log(sum)
