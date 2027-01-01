import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import semver from 'semver'
import { z } from 'zod'

const repo = 'r3xdj/asterquire-studio'
const root = 'https://github.com/' + repo + '/releases'
const source = 'https://api.github.com/repos/' + repo + '/releases?per_page=100'
const asset = z.object({
  name: z.string(),
  browser_download_url: z.string(),
  digest: z.string().nullish(),
  size: z.number().int().positive(),
  state: z.literal('uploaded'),
})
const release = z.object({
  draft: z.literal(false),
  prerelease: z.boolean(),
  tag_name: z.string(),
  body: z.string().nullish(),
  assets: z.array(z.unknown()),
})
export type Install = 'windows' | 'appimage' | 'dmg' | 'pacman' | 'deb' | 'rpm' | 'source' | 'unknown'
export function selectRelease(rows: unknown, current: string, install: Install, arch: string) {
  if (!Array.isArray(rows) || !semver.valid(current)) throw Error('format')
  const allowBeta = !!semver.prerelease(current)
  const candidates = rows.flatMap((row) => {
    const r = release.safeParse(row)
    if (!r.success) return []
    const { tag_name: tag, prerelease, body, assets } = r.data
    const version = tag.slice(1)
    if (tag[0] !== 'v' || semver.valid(version) !== version || !semver.gt(version, current)) return []
    if (!allowBeta && (prerelease || semver.prerelease(version))) return []
    const expected =
      install === 'windows'
        ? 'Asterquire-Studio-' + version + '-windows-x64-setup.exe'
        : install === 'appimage'
          ? 'Asterquire-Studio-' + version + '-linux-x64.AppImage'
          : install === 'dmg'
            ? 'Asterquire-Studio-' + version + '-macos-arm64.dmg'
            : ''
    const files = assets.flatMap((a) => {
      const parsed = asset.safeParse(a)
      if (!parsed.success || arch !== (install === 'dmg' ? 'arm64' : 'x64') || !expected) return []
      const f = parsed.data
      return f.name === expected &&
        f.browser_download_url === root + '/download/' + tag + '/' + expected
        ? [f]
        : []
    })
    return [
      {
        version,
        url: root + '/tag/' + tag,
        notes: (body || '').slice(0, 65_536),
        // Keep DMG downloads in the browser so macOS handles first-open checks.
        installerReady: files.length === 1,
        file: install !== 'dmg' && files.length === 1 ? files[0] : undefined,
      },
    ]
  })
  return candidates.sort((a, b) => semver.rcompare(a.version, b.version))[0] as
    (typeof candidates)[number] | undefined
}
type FileInfo = z.infer<typeof asset>
const max = 1024 ** 3
export async function cacheAsset(file: FileInfo, folder: string, request = fetch) {
  if (
    !file.digest?.match(/^sha256:[a-f0-9]{64}$/) ||
    file.size > max ||
    path.basename(file.name) !== file.name
  )
    throw Error('unverified')
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  const target = path.join(folder, file.name)
  const part = path.join(folder, randomUUID() + '.part')
  let url = new URL(file.browser_download_url)
  if (!url.href.startsWith(root + '/download/')) throw Error('source')
  try {
    const signal = AbortSignal.timeout(300000)
    for (let i = 0; i < 4; i++) {
      const res = await request(url, { redirect: 'manual', signal })
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = res.headers.get('location')
        await res.body?.cancel()
        if (!location) throw Error('redirect')
        url = new URL(location, url)
        if (
          url.origin !== 'https://release-assets.githubusercontent.com' ||
          url.username ||
          url.password
        )
          throw Error('redirect')
        continue
      }
      if (res.status !== 200 || !res.body) throw Error('download')
      const hash = createHash('sha256')
      let size = 0
      await pipeline(
        Readable.fromWeb(res.body as any),
        new Transform({
          transform(chunk, _, cb) {
            size += chunk.length
            if (size > file.size) return cb(Error('length'))
            hash.update(chunk)
            cb(null, chunk)
          },
        }),
        fs.createWriteStream(part, { flags: 'wx', mode: 0o600 }),
        { signal },
      )
      if (size !== file.size || 'sha256:' + hash.digest('hex') !== file.digest) throw Error('corrupt')
      fs.renameSync(part, target)
      return target
    }
    throw Error('redirect')
  } finally {
    fs.rmSync(part, { force: true })
  }
}

const settings = z.object({
  schema: z.literal(1),
  skip: z.string(),
  // Read older files but never carry an old deferral into the next launch.
  snooze: z.number().transform(() => 0),
  lastAvailable: z.string().default(''),
  automatic: z.boolean(),
})
export type Action =
  'start' | 'status' | 'check' | 'skip' | 'unskip' | 'toggle' | 'download' | 'show' | 'open'
export class Updates {
  private latest?: ReturnType<typeof selectRelease>
  private options = { schema: 1 as const, skip: '', snooze: 0, lastAvailable: '', automatic: false }
  private state = 'unchecked'
  private downloaded = ''
  private busy = false
  private prefs: string
  private readonly folder: string
  private readOnly = false
  constructor(
    dir: string,
    private current: string,
    private install: Install,
    private arch: string,
    private request = fetch,
  ) {
    this.prefs = path.join(dir, 'updates.json')
    this.folder = path.join(dir, 'updates')
    if (fs.existsSync(this.prefs))
      try {
        const obj = JSON.parse(fs.readFileSync(this.prefs, 'utf8'))
        if (obj.schema === 0) this.options.skip = typeof obj.skipped === 'string' ? obj.skipped : ''
        else this.options = settings.parse(obj)
      } catch {
        this.readOnly = true
      }
  }
  private save(changes: Partial<typeof this.options>) {
    if (this.readOnly) throw Error('settings')
    const next = { ...this.options, ...changes }
    const tmp = this.prefs + '.' + randomUUID()
    try {
      fs.writeFileSync(tmp, JSON.stringify(next), { flag: 'wx', mode: 0o600 })
      fs.renameSync(tmp, this.prefs)
      this.options = next
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  }
  private async download() {
    const file = this.latest?.file
    if (!file) return
    this.state = 'downloading'
    try {
      this.downloaded = await cacheAsset(file, this.folder, this.request)
      this.state = 'saved'
    } catch {
      this.state = 'failed'
    }
  }
  snapshot() {
    const ignored = semver.valid(this.options.skip)
    // A cached version can remind, but it cannot supply a download or a URL.
    const version = semver.valid(this.options.lastAvailable)
    const cached = !this.latest && ['rate', 'offline'].includes(this.state) &&
      version && semver.gt(version, this.current) &&
      (!semver.prerelease(version) || semver.prerelease(this.current))
      ? { version, url: root + '/tag/v' + version, installerReady: false, file: undefined, notes: '' }
      : undefined
    const available = this.latest ?? cached
    return {
      current: this.current,
      install: this.install,
      arch: this.arch,
      state: this.state,
      available,
      readOnly: this.readOnly,
      automatic: this.options.automatic,
      ignored,
      cached: !!cached,
      downloaded: !!this.downloaded,
      busy: this.busy,
      notify:
        !!available &&
        (this.install !== 'dmg' || available.installerReady || !!cached) &&
        available.version !== ignored,
    }
  }
  async run(action: Action, open: (url: string) => Promise<void>, show: (p: string) => void) {
    if (this.busy || action === 'status') return this.snapshot()
    this.busy = true
    try {
      if (action === 'check' || action === 'start') {
        if (action === 'start' && this.state !== 'unchecked') return { ...this.snapshot(), busy: false }
        this.state = 'checking'
        const res = await this.request(source, {
          redirect: 'error',
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(10000),
        })
        if (!res.ok)
          this.state = [403, 429].includes(res.status)
            ? 'rate'
            : res.status === 404
              ? 'empty'
              : 'offline'
        else {
          const result = selectRelease(await res.json(), this.current, this.install, this.arch)
          if (
            this.latest?.file?.digest !== result?.file?.digest ||
            this.latest?.version !== result?.version
          )
            this.downloaded = ''
          this.latest = result
          const lastAvailable = result && (this.install !== 'dmg' || result.installerReady)
            ? result.version : ''
          if (!this.readOnly && this.options.lastAvailable !== lastAvailable) {
            try {
              this.save({ lastAvailable })
            } catch {
              // A read-only profile must not suppress a successful check.
              this.readOnly = true
            }
          }
          this.state = !result
            ? 'current'
            : this.downloaded
              ? 'saved'
              : result.installerReady || !['windows', 'appimage', 'dmg'].includes(this.install)
                ? 'available'
                : 'waiting'
          if (
            this.options.automatic &&
            this.snapshot().notify &&
            result?.file?.digest &&
            !this.downloaded
          )
            await this.download()
        }
      } else if (action === 'skip') {
        const available = this.snapshot().available
        if (available) this.save({ skip: available.version })
      } else if (action === 'unskip') this.save({ skip: '' })
      else if (action === 'toggle') this.save({ automatic: !this.options.automatic })
      else if (action === 'download') await this.download()
      else if (action === 'show' && this.downloaded) show(this.downloaded)
      else if (action === 'open') await open(this.snapshot().available?.url || root)
    } catch {
      this.state = ['start', 'check'].includes(action) ? 'offline' : 'error'
    } finally {
      this.busy = false
    }
    return this.snapshot()
  }
}
