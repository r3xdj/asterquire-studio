import { packageRoots, packageRoot, inertEntry } from './package-assets'
import { installAuthorPage } from './author'
import { dependencies } from './contract'
import { catalogue } from './collections'
import { verifyOutput } from './verify'
import { audit } from './audit'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { get } from 'node:http'
import { stripVTControlCharacters } from 'node:util'
import net from 'node:net'
import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import { type Patch, updateFields, taipeiNow } from '../shared/model'
import type { Workspace } from './workspace'
import { inside, atomic, hash, version, discardTemporary } from './store'

async function freePort() {
  const server = net.createServer()
  await new Promise<void>((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  const port = (server.address() as net.AddressInfo).port
  await new Promise<void>((ok) => server.close(() => ok()))
  return port
}
function terminate(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  try {
    if (process.platform === 'win32')
      execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
        windowsHide: true,
        timeout: 5000,
        stdio: 'ignore',
      })
    else process.kill(-child.pid, 'SIGTERM')
  } catch {
    child.kill()
  }
}
export function removeStalePreviews(w: Workspace) {
  for (const name of fs.readdirSync(w.store.folder)) {
    if (/^diagnostic-[a-zA-Z0-9]{6}$/.test(name))
      discardTemporary(w.store.folder, w.store.data(name), 'diagnostic')
    if (/^preview-[a-zA-Z0-9]{6}$/.test(name))
      discardTemporary(w.store.folder, w.store.data(name), 'preview')
  }
}
const roots = [
  'LICENSE',
  'scripts',
  'src',
  'source',
  'assets',
  'astro.config.mjs',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'jsconfig.json',
]
function* sourceFiles(root: string, tops = roots): Generator<string> {
  function* visit(name: string): Generator<string> {
    if (name === 'source/_demo') return // Archived examples are never mirrored or published.
    const target = inside(root, name)
    const st = fs.statSync(target)
    if (st.isDirectory()) {
      for (const entry of fs.readdirSync(target)) {
        if (!entry.startsWith('.') || entry === '.post-passwords.json') yield* visit(name + '/' + entry)
      }
    } else if (st.isFile()) yield name
  }
  for (const top of tops) if (fs.existsSync(inside(root, top))) yield* visit(top)
}
export function assertSourcesUnchanged(root: string, expected: ReadonlyMap<string, string>) {
  const remaining = new Set(expected.keys())
  const changed = (action: string, name: string) =>
    new Error('建置時來源已變更，請重新檢查 · ' + action + ' · ' + name)
  for (const name of sourceFiles(root)) {
    if (!remaining.delete(name)) throw changed('新增', name)
    if (expected.get(name) !== version(inside(root, name))) throw changed('修改', name)
  }
  for (const missing of remaining) throw changed('移除', missing)
}
// Astro may select another port after prepare/build. Only accept a server
// which serves the current copy's nonce, never a URL from arbitrary log text.
function probe(port: number, name: string, nonce: string, signal: AbortSignal) {
  return new Promise<boolean>((done) => {
    const req = get({ hostname: '127.0.0.1', port, path: '/' + name, agent: false, signal }, (res) => {
      if (res.statusCode !== 200) {
        res.destroy()
        done(false)
        return
      }
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => {
        body += chunk
        if (body.length > nonce.length) {
          res.destroy()
          done(false)
        }
      })
      res.on('error', () => done(false))
      res.on('end', () => done(body === nonce))
    })
    req.on('error', () => done(false))
  })
}
// The writing preview omits the production build. Verify a real SSR request
// before publishing its URL. A listening port alone cannot validate content.
function renderedHome(port: number, signal: AbortSignal) {
  return new Promise<boolean>((done) => {
    const req = get({ hostname: '127.0.0.1', port, path: '/', agent: false, signal }, (res) => {
      const html = res.statusCode === 200 && res.headers['content-type']?.startsWith('text/html')
      res.on('error', () => done(false))
      res.on('end', () => done(!!html && res.complete))
      res.resume()
    })
    req.on('error', () => done(false))
  })
}
declare const __STUDIO_HANDLES__: string
// Upgrade only the original Studio handle adapter in a disposable designer mirror.
// Leave custom versions, patches, ordinary previews and production builds untouched.
const bundledHandles = '31bc6363069612f8bc47cbc5d164dcc9ad406bf0cffe276711978d80a0445876'
function stamp(src: string, patch?: Patch) {
  if (patch) return hash(patch.raw)
  const st = fs.statSync(src, { bigint: true })
  return [st.ino, st.mtimeNs, st.ctimeNs, st.size].join(':')
}
// prepare.mjs reads public article front matter but does not use the body.
// Restrict the shortcut to the Blog's regular top-level and month folders.
// In particular, never skip sealing if a protected file or an image changed.
function onlyArticleText(name: string, prev: string, next: string) {
  if (!/^source\/_(?:drafts|posts)\/(?:\d{4}-\d{2}\/)?[^/._][^/]*\.md$/.test(name)) return false
  const front = (text: string) => /^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text)?.[0]
  const head = front(prev)
  return !!head && head === front(next)
}
const watched = (name: string) => name.startsWith('source/') || name.startsWith('assets/')
class PortConflict extends Error {}
type PreviewOptions = { designer?: boolean; port?: typeof freePort; timeout?: number }
export class Preview {
  private dir = ''
  private child?: ChildProcess
  private generation = 0
  private active?: symbol
  private draft = false
  private writing = false
  private base = ''
  private marker = ''
  author = ''
  get usingDependencies() {
    return !!(this.child || this.pending || this.active || this.dir)
  }
  get origin() {
    return this.base
  }
  private pending?: {
    resolve: (url: string) => void
    reject: (error: Error) => void
    timer: NodeJS.Timeout
    nonce: string
    log: string
    abort: AbortController
    ports: Set<number>
  }
  private mirror = new Map<string, string>()
  constructor(
    private w: Workspace,
    private notify: (message: string) => void,
    private options: PreviewOptions = {},
  ) {}
  // dev.mjs watches source and assets only. Restart on config edits, including
  // saved edits, deletions and undo/discard of an unsaved patch.
  private reusable(patches: Patch[], draft: boolean) {
    if (!this.child || !this.base || draft !== this.draft) return false
    const packages = packageRoots(sourceFiles(this.w.root, ['source/public']))
    const before = [...this.mirror]
      .filter(([, value]) => value === 'inert')
      .map(([name]) => name.slice(0, -10))
    if (before.length !== packages.size || before.some((name) => !packages.has(name))) return false
    const old = new Set([...this.mirror.keys()].filter((name) => !watched(name)))
    const edits = new Map(patches.map((p) => [p.path, p]))
    for (const name of sourceFiles(
      this.w.root,
      roots.filter((name) => !watched(name + '/')),
    )) {
      if (
        !old.delete(name) ||
        stamp(this.w.store.file(name), edits.get(name)) !== this.mirror.get(name)
      )
        return false
    }
    return old.size === 0
  }
  private copy(patches: Patch[], build = false, reuse?: { possible: boolean }, drafts = false) {
    const w = this.w
    const files = new Set<string>()
    const contents = new Map<string, string>()
    const indexed = build ? new Map(w.list().map((e) => [e.path, e.version])) : undefined
    const byPath = new Map(patches.map((p) => [p.path, p]))
    for (const p of patches) {
      w.require(p.path)
      if (version(w.store.file(p.path)) !== p.version) throw Error('原稿已有外部變動，請先比較版本')
    }
    const inputs = [...sourceFiles(w.root)]
    const dirs = build ? new Set<string>() : packageRoots(inputs)
    for (const original of inputs) {
      // Only the isolated draft preview exposes these entries to the author renderer.
      const name =
        drafts && !build
          ? original.replace(
              /^source\/_protected\/_drafts\//,
              'source/_protected/_posts/studio-drafts/',
            )
          : original
      if (files.has(name)) throw Error('草稿與文章路徑衝突：' + name)
      const packageDir = packageRoot(name, dirs)
      if (packageDir) {
        // Never serve executable import files from the Astro author origin.
        if (name.endsWith('/index.html')) {
          files.add(name)
          if (this.mirror.get(name) !== 'inert') {
            if (reuse) reuse.possible = false
            // Astro dev doesn't serve the directory URL for public index.html.
            // Only write a route in this disposable mirror, never in the Blog.
            const route = name.slice('source/public/'.length, -'/index.html'.length)
            const page = 'src/pages/' + route + '.astro'
            if (
              /^[\p{L}\p{M}\p{N}_\-/]+$/u.test(route) &&
              !inputs.includes(page) &&
              !inputs.includes('src/pages/' + route + '/index.astro')
            ) {
              atomic(inside(this.dir, page), inertEntry)
            } else atomic(inside(this.dir, name), inertEntry)
            this.mirror.set(name, 'inert')
          }
        }
        continue
      }
      files.add(name)
      const src = w.store.file(original)
      const dest = inside(this.dir, name)
      const patch = byPath.get(original)
      const key = stamp(src, patch)
      if (!build && this.mirror.get(name) === key) continue
      let before: string | undefined
      if (reuse?.possible) {
        if (
          this.mirror.has(name) &&
          /^source\/_(?:drafts|posts)\//.test(name) &&
          name.endsWith('.md')
        ) {
          before = fs.readFileSync(dest, 'utf8')
        } else reuse.possible = false
      }
      if (original !== name && name.endsWith('.md')) {
        // The protected feed expects a publication timestamp even in the preview mirror.
        const doc = w.open(original)
        atomic(
          dest,
          updateFields(patch?.raw ?? doc.raw, { date: doc.date || doc.updated || taipeiNow() }),
        )
      } else if (patch) atomic(dest, patch.raw)
      else if (
        !build &&
        this.options.designer &&
        name === 'src/lib/box-handles.ts' &&
        hash(fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n')) === bundledHandles
      )
        atomic(dest, __STUDIO_HANDLES__)
      else {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.copyFileSync(src, dest)
      }
      if (
        reuse?.possible &&
        before !== undefined &&
        !onlyArticleText(name, before, fs.readFileSync(dest, 'utf8'))
      )
        reuse.possible = false
      if (build) {
        const digest = version(dest)
        if (!digest || (indexed?.has(name) && digest !== indexed.get(name)))
          throw Error('來源與預檢版本不符，請重新檢查')
        contents.set(name, digest)
      }
      this.mirror.set(name, key)
    }
    for (const file of this.mirror.keys())
      if (!files.has(file)) {
        if (reuse) reuse.possible = false
        fs.unlinkSync(inside(this.dir, file))
        this.mirror.delete(file)
      }
    return contents
  }
  private init() {
    this.w.authorize()
    const deps = dependencies(this.w.root)
    if (deps.linked) throw Error('無法使用連結的 node_modules')
    if (!deps.installed)
      throw Error(
        '缺少相依套件 ' +
          deps.missing.slice(0, 4).join('、') +
          '，請先在 Blog 專案執行 ' +
          (this.w.info.hasLock ? 'npm ci' : 'npm install'),
      )
    this.dir = fs.mkdtempSync(path.join(this.w.store.folder, 'preview-'))
    const mods = path.join(this.w.root, 'node_modules')
    if (fs.lstatSync(mods).isSymbolicLink()) throw Error('無法使用連結的 node_modules')
    fs.symlinkSync(
      mods,
      path.join(this.dir, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir',
    )
  }
  private finish(error?: Error) {
    const pending = this.pending
    if (!pending) return
    this.pending = undefined
    pending.abort.abort()
    clearTimeout(pending.timer)
    if (error) pending.reject(error)
    else pending.resolve(this.base)
  }
  stop() {
    this.active = undefined
    this.release()
  }
  private release() {
    this.halt()
    const dir = this.dir
    this.dir = ''
    this.author = ''
    this.mirror.clear()
    if (dir) {
      try {
        discardTemporary(this.w.store.folder, dir, 'preview')
      } catch {
        this.notify('cleanupError')
      }
    }
  }
  private halt() {
    this.generation++
    this.finish(Error('預覽已停止'))
    const child = this.child
    this.child = undefined
    this.base = ''
    if (child) terminate(child)
  }
  private failure() {
    // Never forward command output, which may include passwords or private prose.
    const context = (this.pending?.log || '').replaceAll('\\', '/')
    if (/\bEADDRINUSE\b|port \d+ is already in use/i.test(context))
      return new PortConflict('本機預覽連接埠已被占用，請重試')
    if (/ERR_MODULE_NOT_FOUND|Cannot find (?:package|module)|MODULE_NOT_FOUND/.test(context))
      return Error('找不到專案相依套件或模組，請檢查套件安裝及 import 路徑')
    let location = ''
    let last = -1
    for (const e of this.w.list()) {
      const i = context.lastIndexOf(e.path)
      if (i <= last) continue
      const suffix = context.slice(i + e.path.length).match(/^:(\d{1,7})\b/)
      location = ' · ' + e.path + (suffix ? ' 第 ' + suffix[1] + ' 行' : '')
      last = i
    }
    return Error('Astro 建置或預覽失敗，請檢查相依套件、密碼表和內容格式' + location)
  }
  private output(text: string, build: boolean) {
    const pending = this.pending
    if (!pending) return
    pending.log = stripVTControlCharacters((pending.log + text).slice(-24000))
    if (build) return
    if (/Could not rebuild the article pages|build failed/i.test(pending.log)) {
      this.finish(this.failure())
      return
    }
    for (const m of pending.log.matchAll(
      /\bLocal\s*:?\s+http:\/\/(?:127\.0\.0\.1|localhost):(\d{1,5})\//gi,
    )) {
      const port = Number(m[1])
      if (!port || port > 65535 || pending.ports.has(port) || pending.ports.size >= 4) continue
      pending.ports.add(port)
      const signal = AbortSignal.any([pending.abort.signal, AbortSignal.timeout(3500)])
      void probe(port, this.marker, pending.nonce, signal)
        .then(async (valid) => {
          if (this.pending !== pending || !valid) return
          if (this.writing) {
            const ok = await renderedHome(port, pending.abort.signal)
            if (this.pending !== pending) return
            if (!ok) {
              this.finish(this.failure())
              return
            }
          }
          this.base = 'http://127.0.0.1:' + port
          this.finish()
        })
        .catch(() => {})
    }
  }
  private start(args: string[], phase: 'dev' | 'prepare' | 'build') {
    const build = phase === 'build'
    const direct = !build && this.writing
    const opt = {
      cwd: this.dir,
      windowsHide: true,
      detached: process.platform !== 'win32',
      env: {
        ...process.env,
        ASTRO_TELEMETRY_DISABLED: '1',
        // The isolated local origin hosts the site at its root.
        ...(!build ? {SITE_BASE:'/'} : {}),
        // Astro 7 can detach automatically in agent terminals. Studio must own
        // the foreground server so stop/restart also terminates draft previews.
        ASTRO_DEV_BACKGROUND: '0',
        ASTERQUIRE_LIBRARY: !build ? '1' : '0',
        ASTERQUIRE_DESIGN: !build && this.options.designer ? '1' : '0',
        BLOG_DEV_BUILD: direct ? '1' : '0',
        BLOG_PREVIEW_DRAFTS: direct && this.draft ? '1' : '0',
      },
    }
    const child =
      build && process.platform === 'win32'
        ? spawn('cmd.exe', ['/d', '/c', 'npm.cmd run build'], opt)
        : spawn(build ? 'npm' : 'node', args, opt)
    this.child = child
    const id = this.generation
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8')
      stream.on('data', (chunk: string) => {
        if (id === this.generation) this.output(chunk, phase !== 'dev')
      })
    }
    child.on('error', () => {
      if (id === this.generation) this.finish(Error('找不到 Node 或 npm'))
    })
    child.on('close', (status) => {
      if (id !== this.generation) return
      this.child = undefined
      if (phase !== 'dev' && status === 0) this.finish()
      else if (this.pending) this.finish(this.failure())
      else {
        this.release()
        this.notify('stopped')
      }
    })
  }
  private wait(run: () => void, nonce = '') {
    return new Promise<string>((resolve, reject) => {
      this.pending = {
        resolve,
        reject,
        nonce,
        log: '',
        abort: new AbortController(),
        ports: new Set(),
        timer: setTimeout(() => {
          this.finish(
            Error(this.pending?.ports.size ? '本機服務與本次預覽不符，請重試' : '建置逾時，請重試'),
          )
        }, this.options.timeout ?? 120000),
      }
      try {
        run()
      } catch (error) {
        this.finish(error as Error)
      }
    })
  }
  private async render(job: symbol, patches: Patch[], draft: boolean, writing: boolean) {
    const refresh = writing === this.writing && this.reusable(patches, draft)
    let port = 0
    if (!refresh) {
      if (this.base) this.notify('restarting')
      this.release()
      this.init()
      this.writing = writing
      this.draft = draft
      this.marker = 'asterquire-' + randomUUID() + '.txt'
      port = await (this.options.port || freePort)()
      if (this.active !== job) throw Error('預覽已取消')
    }
    // The Blog caches its article catalog and has no incremental article
    // loader. Refresh the process, keep the same loopback origin and Vite
    // cache. Never reuse the draft mirror for public or full preview.
    if (writing && refresh) {
      this.notify('restarting')
      port = Number(new URL(this.base).port)
      this.halt()
    }
    const reuse = { possible: writing && refresh }
    this.copy(patches, false, reuse, draft)
    if (
      this.w
        .list()
        .some(
          (e) =>
            e.kind === 'locked' || (draft && e.kind === 'locked-draft') || e.kind === 'private-page',
        )
    ) {
      this.author = installAuthorPage(this.dir, this.marker.slice('asterquire-'.length, -4))
    }
    const nonce = randomUUID()
    // prepare.mjs copies source/public into the dev asset directory. This file
    // also triggers a refresh for draft-only edits. It never enters a check().
    atomic(inside(this.dir, 'source/public/' + this.marker), nonce)
    if (writing) {
      const cache = path.join(this.dir, '.astro')
      const marker =
        reuse.possible && fs.lstatSync(cache, { throwIfNoEntry: false })?.isDirectory()
          ? inside(cache, (draft ? 'blog-drafts-assets/' : 'blog-dev-assets/') + this.marker)
          : undefined
      if (marker && fs.statSync(marker, { throwIfNoEntry: false })?.isFile()) atomic(marker, nonce)
      else await this.wait(() => this.start(['scripts/prepare.mjs'], 'prepare'))
      if (this.active !== job) throw Error('預覽已取消')
      return this.wait(
        () =>
          this.start(
            ['node_modules/astro/bin/astro.mjs', 'dev', '--host', '127.0.0.1', '--port', String(port)],
            'dev',
          ),
        nonce,
      )
    }
    return this.wait(() => {
      if (!refresh)
        this.start(
          [
            'scripts/dev.mjs',
            ...(draft ? ['--draft'] : ['--host', '127.0.0.1']),
            '--port',
            String(port),
          ],
          'dev',
        )
    }, nonce)
  }
  async open(patches: Patch[], draft: boolean, writing = false) {
    if (this.active) throw Error('上一次預覽尚未完成')
    const job = (this.active = Symbol())
    try {
      try {
        return await this.render(job, patches, draft, writing)
      } catch (err) {
        if (!(err instanceof PortConflict) || this.active !== job) throw err
        this.release()
        return await this.render(job, patches, draft, writing)
      }
    } catch (err) {
      if (this.active === job) this.release()
      throw err
    } finally {
      if (this.active === job) this.active = undefined
    }
  }
  async check() {
    if (this.active) throw Error('上一次預覽尚未完成')
    const report = audit(this.w)
    const errors = report.issues.filter((i) => i.blocking)
    if (errors.length)
      throw Error(
        '建置前請先修正 ' +
          errors.length +
          ' 個錯誤 · ' +
          errors[0].path +
          ' 第 ' +
          errors[0].line +
          ' 行',
      )
    this.stop()
    const job = (this.active = Symbol())
    try {
      this.init()
      const snapshot = this.copy([], true)
      await this.wait(() => this.start(['run', 'build'], 'build'))
      if (this.active !== job) throw Error('建置已取消')
      assertSourcesUnchanged(this.w.root, snapshot)
      return verifyOutput(
        path.join(this.dir, 'dist'),
        this.w.list(),
        this.w.list().some((e) => e.path === 'src/pages/[...slug].astro') &&
          this.w.open('src/pages/[...slug].astro').raw.includes('class="article-updated"'),
        fs.readFileSync(inside(this.dir, 'astro.config.mjs'), 'utf8'),
        snapshot,
        new Set(
          catalogue(this.w)
            .data.books.filter((b) => b.visibility === 'public')
            .flatMap((b) =>
              b.sections.flatMap((s) => s.works.filter((w) => !w.hidden).map((w) => w.slug)),
            ),
        ),
      )
    } finally {
      if (this.active === job) this.stop()
    }
  }
}
