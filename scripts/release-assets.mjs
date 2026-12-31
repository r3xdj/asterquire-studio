import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import pkg from '../package.json' with { type: 'json' }
import semver from 'semver'
import { macLayout } from './mac-package.mjs'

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
const name = mac
  ? macLayout('.', pkg).filename
  : 'Asterquire-Studio-' + version + '-' + suffix + (platform === 'linux' ? '.AppImage' : '-setup.exe')
const metadata = 'update-' + suffix + '.json'
const stat = fs.lstatSync(name)
if (!stat.isFile() || !stat.size) throw Error('Missing installer')
const hash = createHash('sha256')
for await (const chunk of fs.createReadStream(name)) hash.update(chunk)
const sha256 = hash.digest('hex')
const url = 'https://github.com/r3xdj/asterquire-studio/releases/download/v' + version + '/' + name
const data =
  JSON.stringify({ version, platform, arch, name, size: stat.size, sha256, url }, null, 2) + '\n'
const sum =
  sha256 + '  ' + name + '\n' + createHash('sha256').update(data).digest('hex') + '  ' + metadata + '\n'
fs.writeFileSync(metadata, data)
fs.writeFileSync('SHA256SUMS-' + suffix + '.txt', sum)
console.log(sum)
