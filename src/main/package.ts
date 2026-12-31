import fs from 'node:fs'
import path from 'node:path'
import { dependencies } from './package-assets'
import { crc32 } from 'node:zlib'
import { randomUUID } from 'node:crypto'
import { open, type Entry as ZipEntry } from 'yauzl'
import { type Workspace } from './workspace'
import { type Change, version, hash } from './store'
import {
  newLayout,
  renderPage,
  changeNavigation,
  parseNavigation,
  navigationFile,
} from '../shared/composer'
import { checkSlug } from '../shared/model'

const maxFiles = 4000,
  maxBytes = 200 * 1024 * 1024,
  maxFile = 64 * 1024 * 1024
export type Package = Map<string, Buffer>
function clean(name: string) {
  const segments = name.split('/')
  if (
    name.length > 420 ||
    segments.some(
      (x) =>
        !x ||
        x.startsWith('.') ||
        /[\\:*?"<>|\x00-\x1f]|[. ]$/.test(x) ||
        /^(con|prn|aux|nul|com\d|lpt\d|node_modules|_protected|_drafts)(\.|$)/i.test(x),
    ) ||
    /\.(env|pem|key|crt|pfx|sqlite|git|kdbx|exe|cmd|bat|ps1|sh)$/i.test(name)
  )
    throw Error('含不支援的路徑或私人檔案 ' + name)
  return name.normalize('NFC')
}
function collector() {
  const files: Package = new Map(),
    names = new Map<string, string>(),
    dirs = new Map<string, string>()
  let size = 0
  function check(n: number) {
    if (files.size >= maxFiles || n < 0 || n > maxFile || n + size > maxBytes)
      throw Error('網站包限制 4000 檔、總計 200 MB、單檔 64 MB')
  }
  function add(file: string, b: Buffer) {
    check(b.length)
    size += b.length
    const name = clean(file),
      key = name.toLowerCase()
    const parts = name.split('/')
    for (let i = 1; i < parts.length; i++) {
      const dir = parts.slice(0, i).join('/'),
        lower = dir.toLowerCase()
      if (names.has(lower) || (dirs.has(lower) && dirs.get(lower) !== dir))
        throw Error('路徑大小寫或檔案與目錄相撞 ' + file)
      dirs.set(lower, dir)
    }
    if (dirs.has(key) || names.has(key)) throw Error('檔名重複或大小寫相撞 ' + file)
    names.set(key, name)
    files.set(name, b)
  }
  return { files, check, add }
}
export function folderFiles(root: string) {
  const { files, check, add } = collector()
  function visit(dir: string, prefix: string) {
    const list = fs.readdirSync(dir, { withFileTypes: true })
    for (const f of list) {
      const name = prefix + f.name,
        src = path.join(dir, f.name)
      if (f.isSymbolicLink()) throw Error('不支援連結檔案 ' + name)
      if (f.name === '.DS_Store' || f.name === 'Thumbs.db') continue
      clean(name)
      if (f.isDirectory()) visit(src, name + '/')
      else if (f.isFile()) {
        check(fs.statSync(src).size)
        add(name, fs.readFileSync(src))
      } else throw Error('只允許一般檔案')
    }
  }
  if (fs.lstatSync(root).isSymbolicLink()) throw Error('請選取實體資料夾')
  visit(root, '')
  return files
}
export function zipFiles(filename: string) {
  const { files, check, add } = collector()
  return new Promise<Package>((resolve, reject) =>
    open(
      filename,
      { lazyEntries: true, strictFileNames: true, validateEntrySizes: true },
      (err, zip) => {
        if (err || !zip) {
          reject(err || Error('找不到 ZIP'))
          return
        }
        const fail = (e: unknown) => {
          zip.close()
          reject(e)
        }
        if (zip.entryCount > maxFiles) {
          fail(Error('ZIP 包含太多項目'))
          return
        }
        zip.on('error', fail)
        zip.on('end', () => resolve(files))
        zip.on('entry', (entry: ZipEntry) => {
          try {
            if (entry.isEncrypted() || ((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000)
              throw Error('不接受加密壓縮檔或符號連結')
            clean(entry.fileName.replace(/\/$/, ''))
            if (entry.fileName.endsWith('/')) {
              zip.readEntry()
              return
            }
            check(entry.uncompressedSize)
            zip.openReadStream(entry, (error, stream) => {
              if (error || !stream) {
                fail(error || Error('無法解壓縮'))
                return
              }
              const parts: Buffer[] = []
              let bytes = 0
              stream.on('error', fail)
              stream.on('data', (chunk: Buffer) => {
                bytes += chunk.length
                if (bytes > entry.uncompressedSize || bytes > maxFile) {
                  stream.destroy(Error('ZIP 資料長度不符'))
                  return
                }
                parts.push(chunk)
              })
              stream.on('end', () => {
                try {
                  const bytes = Buffer.concat(parts)
                  if (bytes.length !== entry.uncompressedSize || crc32(bytes) !== entry.crc32)
                    throw Error('ZIP 檔案內容損壞 ' + entry.fileName)
                  add(entry.fileName, bytes)
                  zip.readEntry()
                } catch (e) {
                  fail(e)
                }
              })
            })
          } catch (e) {
            fail(e)
          }
        })
        zip.readEntry()
      },
    ),
  )
}
export type Summary = {
  id: string
  route: string
  bytes: number
  added: string[]
  updated: string[]
  retained: string[]
  missing: string[]
  external: string[]
  linked: string[]
  issues: string[]
  count: number
}
function checkRoute(w: Workspace, route: string) {
  checkSlug(route, true)
  const lower = route.toLowerCase()
  if (route.split('/').at(-1)?.toLowerCase() === 'index') throw Error('請略去網址末尾的 index')
  let dir = w.store.file('source/public')
  for (const part of route.split('/')) {
    if (!fs.existsSync(dir)) break
    if (!fs.statSync(dir).isDirectory()) throw Error('同名的靜態檔案已存在')
    const collision = fs
      .readdirSync(dir)
      .find((n) => n.toLowerCase() === part.toLowerCase() && n !== part)
    if (collision) throw Error('路徑大小寫相撞 ' + collision)
    dir = path.join(dir, part)
    if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('不可使用連結目錄')
  }
  if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) throw Error('同名的靜態檔案已存在')
  if (
    w.list().some((e) => e.path.toLowerCase() === 'source/public/' + lower + '.html') ||
    fs.existsSync(w.store.file('source/public/' + route + '.html'))
  )
    throw Error('同網址已有靜態 HTML')
  if (
    w
      .list()
      .some(
        (e) =>
          e.path.toLowerCase() === 'source/public/' + lower + '/index.html' &&
          e.path !== 'source/public/' + route + '/index.html',
      )
  )
    throw Error('入口檔大小寫相撞')
  if (
    w.list().some((e) => !['code', 'data', 'page'].includes(e.kind) && e.slug.toLowerCase() === lower)
  )
    throw Error('已存在同網址文章')
  const aliases = [route, route + '/index'].map((x) => 'src/pages/' + x.toLowerCase() + '.astro')
  if (w.list().some((e) => aliases.includes(e.path.toLowerCase())))
    throw Error('已存在同網址 Astro 頁面')
}
function current(w: Workspace, route: string) {
  const dir = w.store.file('source/public/' + route)
  return fs.existsSync(dir) ? folderFiles(dir) : new Map<string, Buffer>()
}
export function installedPackage(w: Workspace, route: string) {
  w.authorize()
  checkRoute(w, route)
  const files = current(w, route)
  if (!files.has('index.html')) throw Error('找不到網站包入口，請先匯入')
  return files
}
export class ImportPlan {
  readonly edits: Change[] = []
  private before: Package
  readonly summary: Summary
  constructor(
    private w: Workspace,
    route: string,
    files: Package,
  ) {
    w.authorize()
    checkRoute(w, route)
    const first = files.keys().next().value?.split('/')[0] + '/'
    const strip =
      !files.has('index.html') && [...files.keys()].every((k) => k.startsWith(first)) ? first.length : 0
    const content = new Map([...files].map(([name, b]) => [clean(name.slice(strip)), b]))
    if (!content.has('index.html')) throw Error('網站包根目錄應包含 index.html')
    const prefix = 'source/public/' + route
    this.before = current(w, route)
    const existing = [...this.before.keys()]
    const merged = collector()
    for (const [name, bytes] of new Map([...this.before, ...content])) merged.add(name, bytes)
    for (const name of content.keys()) {
      const match = /^(.+?)(?:\/index)?\.html$/i.exec(name)
      if (match && name !== 'index.html') {
        const full = route + '/' + match[1]
        if (
          w
            .list()
            .some(
              (e) =>
                [full, full + '/index'].some(
                  (r) => e.path.toLowerCase() === 'src/pages/' + r.toLowerCase() + '.astro',
                ) ||
                (!['code', 'page', 'data'].includes(e.kind) &&
                  e.slug.toLowerCase() === full.toLowerCase()),
            )
        )
          throw Error('網站包內頁與既有網址相撞 ' + name)
        if (merged.files.has(match[1] + '.html') && merged.files.has(match[1] + '/index.html'))
          throw Error('網站包內有相同網址 ' + name)
      }
    }
    const names = new Map(existing.map((n) => [n.toLowerCase(), n]))
    const info: Summary = {
      id: randomUUID(),
      route,
      bytes: 0,
      count: content.size,
      added: [],
      updated: [],
      retained: existing.filter((n) => !content.has(n)),
      ...dependencies(route, merged.files),
    }
    for (const [name, bytes] of content) {
      const prev = names.get(name.toLowerCase())
      if (prev && prev !== name) throw Error('與現有檔案大小寫相撞 ' + name)
      const target = prefix + '/' + name,
        before = version(w.store.file(target))
      info.bytes += bytes.length
      if (before !== hash(bytes)) {
        this.edits.push({ path: target, before, bytes })
        if (before) info.updated.push(name)
        else info.added.push(name)
      }
    }
    this.summary = info
  }
  apply(id: string) {
    if (id !== this.summary.id) throw Error('匯入計畫已失效')
    this.w.authorize()
    checkRoute(this.w, this.summary.route)
    const latest = current(this.w, this.summary.route)
    if (
      latest.size !== this.before.size ||
      [...latest].some(([name, value]) => !this.before.get(name)?.equals(value))
    )
      throw Error('網站包已變更，請重新選擇並核對差異')
    if (!this.edits.length) return this.w.scan()
    this.w.store.commit('匯入網站包 ' + this.summary.route, this.edits)
    return this.w.scan()
  }
}
export function newPage(
  w: Workspace,
  route: string,
  title: string,
  options?: { navVersion?: string; wide?: boolean; noindex?: boolean },
) {
  w.authorize()
  checkRoute(w, route)
  if (fs.existsSync(w.store.file('source/public/' + route + '/index.html')))
    throw Error('已有同名網站包')
  const file = 'src/pages/' + route + '.astro'
  const raw = renderPage(route, {
    ...newLayout(route, title),
    wide: !!options?.wide,
    noindex: !!options?.noindex,
  })
  const edits: Change[] = [{ path: file, before: null, bytes: Buffer.from(raw) }]
  if (options?.navVersion) {
    const layoutFile = navigationFile(w.list())
    const layout = w.open(layoutFile)
    if (layout.version !== options.navVersion) throw Error('導覽已變更，請重新整理再試。')
    const updated = changeNavigation(layout.raw, [
      ...parseNavigation(layout.raw),
      ['/' + route + '/', title.trim()],
    ])
    edits.push({ path: layoutFile, before: layout.version, bytes: Buffer.from(updated) })
  }
  w.store.commit('新增獨立頁面 ' + route, edits)
  w.scan()
  return w.open(file)
}
