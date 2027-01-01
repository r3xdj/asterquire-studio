import { relinkEdits, type Rename } from './link-edits'
import { siteText } from '../shared/model'
import { legacyTimeline, projects, stickies } from '../shared/schema'
import { folderName } from './asset-folders'
import { topics } from '../shared/model'
import { autosaveConfig, inScope, type Skip } from '../shared/autosave'
import { legacyTitle } from '../shared/reservations'
import { newWorkSlot, relinkWorks } from './collections'
import { validateBranch } from '../shared/categories'
import { articleFiles, removePasswords } from './batch'
import path from 'node:path'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import {
  type Kind,
  type Entry,
  type Patch,
  type Opened,
  type Fields,
  article,
  articlePath,
  publicationFlags,
  words,
  assetDir,
  categories,
  locked,
  validate,
  parseYAML,
  split,
  makeMarkdown,
  updateFields,
  taipeiNow,
  stamped,
  fixedFiles,
} from '../shared/model'
import {
  RolledBackBusyWrite,
  Store,
  hash,
  read,
  inside,
  real,
  passwd,
  version,
  type Change,
  type Vault,
} from './store'

import { configPath } from '../shared/site-dates'
import {
  inspect,
  checkSchema,
  schemaVersion,
  supportsTimelineGroups,
  supportsTimelineFilters,
  supportsProjectIcons,
  supportsProjectArticles,
} from './contract'
import { hasTimelineFilters } from '../shared/topics'
export { inspect } from './contract'
export function walk(root: string, dir: string): string[] {
  const folder = inside(root, dir)
  if (!fs.existsSync(folder)) return []
  const result: string[] = []
  for (const child of fs.readdirSync(folder, { withFileTypes: true })) {
    if (
      child.isSymbolicLink() ||
      child.name.startsWith('.') ||
      ['node_modules', 'dist'].includes(child.name)
    )
      continue
    const name = dir + '/' + child.name
    if (child.isDirectory()) result.push(...walk(root, name))
    if (child.isFile()) result.push(name)
  }
  return result
}
import { isDraft } from '../shared/model'
export function kindOf(file: string): Kind | undefined {
  if (Object.hasOwn(fixedFiles, file)) return file.endsWith('.md') ? 'page' : 'data'
  if (/^source\/_protected\/(?!_)(?:[^/.][^/]*\/)+index\.md$/.test(file)) return 'private-page'
  const m =
    /^source\/(_protected\/_posts|_protected\/_drafts|_drafts|_posts)\/(?:[^._/][^/]*\/)*[^._/][^/]*\.md$/.exec(
      file,
    )
  if (/^source\/_works\/(poetry|essays|fiction)\/[^._/][^/]*\.md$/.test(file)) return 'work'
  if (m)
    return (
      {
        _posts: 'post',
        _drafts: 'draft',
        '_protected/_posts': 'locked',
        '_protected/_drafts': 'locked-draft',
      } as const
    )[m[1] as '_posts']
  if (
    (/^(?:src|assets|scripts|source\/public)\/(?!.*\/\.)(?!.*(?:secret|password|\.env|credential)).+\.(?:astro|[cm]?[jt]s|[jt]sx|css|html|yml|yaml|json|md|txt)$/i.test(
      file,
    ) &&
      !file.split('/').some((p) => p.startsWith('.'))) ||
    ['astro.config.mjs', 'package.json', 'tsconfig.json', 'jsconfig.json'].includes(file)
  )
    return 'code'
}
const slugOf = (file: string, kind: Kind) =>
  kind === 'private-page'
    ? file.slice('source/_protected/'.length, -9)
    : path.posix.basename(file, '.md')
const fold = (s: string) => s.normalize('NFC').toLowerCase()
export type Creation = {
  edition?: { id: string; section: number; rev: string | null }
  kind: Kind
  slug: string
  fields: Fields
  body: string
  password?: string
  artwork?: Uint8Array
}
export type BufferRef = {
  id?: string
  path: string
  version: string
  object: string
  original?: string
}
type Ids = Record<string, { id: string; version: string }>
const ledger = 'identity-v1.json'
// Pre-removal workspaces keep these IDs for history only. Never index them or
// use them as rename candidates for active articles.
function retiredDemo(name: string) {
  return (
    /^source\/_demo\/(?:[^._/\\][^/\\]*\/)*[^._/\\][^/\\]*\.md$/.test(name) &&
    !/[:\u0000-\u001f]/.test(name)
  )
}
function identities(store: Store): Ids {
  const invalid: string[] = []
  for (const file of [ledger, 'ids.json']) {
    if (!fs.existsSync(store.data(file))) continue
    try {
      const record = store.load<Ids>(file, {})
      const unique = new Set<string>()
      if (
        record &&
        typeof record === 'object' &&
        !Array.isArray(record) &&
        Object.entries(record).every(([name, item]) => {
          if (
            (!kindOf(name) && !retiredDemo(name)) ||
            !item ||
            typeof item.id !== 'string' ||
            !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.id) ||
            typeof item.version !== 'string' ||
            !/^[a-f0-9]{64}$/.test(item.version) ||
            unique.has(item.id)
          )
            return false
          unique.add(item.id)
          return true
        })
      )
        return record
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
    invalid.push(file)
  }
  if (invalid.length)
    throw Error(
      '本機識別紀錄損壞，已保留檔案。請從備份還原 ' + invalid.join(' 或 ') + ' 至 ' + store.folder,
    )
  return {}
}
const maxBytes = 8 * 1024 * 1024
export class Workspace {
  readonly info: ReturnType<typeof inspect>
  readonly store: Store
  readonly unavailableBackups = new Set<string>()
  private readonly retired: Ids
  private ids: Ids
  private known = new Map<string, string>()
  private catalog = new Map<string, Entry>()
  constructor(
    root: string,
    userDir: string,
    vault?: Vault,
    private trusted = false,
  ) {
    this.info = inspect(root)
    this.store = new Store(this.info.root, userDir, vault, trusted && this.info.writable)
    try {
      const records = Object.entries(identities(this.store))
      this.retired = Object.fromEntries(records.filter(([name]) => retiredDemo(name)))
      this.ids = Object.fromEntries(records.filter(([name]) => !retiredDemo(name)))
      this.scan()
    } catch (e) {
      this.close()
      throw e
    }
  }
  close() {
    this.store.close()
  }
  get root() {
    return this.info.root
  }
  canEdit() {
    return this.trusted && this.info.writable
  }
  authorize(local = false) {
    if (!local) this.store.assertSettled()
    if (!local && this.canEdit() && !checkSchema(this.root))
      throw Error('Blog 內容定義已變更，請重新核對 src/content.config.ts')
    if (!this.trusted || !this.info.writable) throw Error('工作區唯讀，請先確認信任並檢查版本與權限')
  }
  list() {
    return [...this.catalog.values()].sort(
      (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
    )
  }
  private collect() {
    const candidates = [
      ...walk(this.root, 'source'),
      ...walk(this.root, 'src'),
      ...walk(this.root, 'scripts'),
      ...walk(this.root, 'assets'),
      'astro.config.mjs',
      'package.json',
      ...['tsconfig.json', 'jsconfig.json'].filter((name) => fs.existsSync(this.store.file(name))),
    ].filter((f) => kindOf(f))
    const missing = new Map<string, string[]>()
    const present = new Set(candidates)
    // Never transfer a card or an unsaved buffer across privacy boundaries.
    const signature = (file: string, v: string) => kindOf(file) + '/' + v
    for (const [f, v] of Object.entries(this.ids))
      if (!present.has(f)) {
        const key = signature(f, v.version)
        missing.set(key, [...(missing.get(key) || []), v.id])
      }
    const incoming = new Map<string, Entry[]>()
    const catalog = new Map<string, Entry>()
    for (const f of candidates) {
      const kind = kindOf(f)!,
        file = this.store.file(f)
      if (fs.statSync(file).size > maxBytes) continue
      const raw = read(file),
        version = hash(raw)
      const id = this.ids[f]?.id ?? randomUUID()
      const slug = slugOf(f, kind)
      let data: Fields = {},
        error: string | undefined
      try {
        data = validate(f, kind, raw)
      } catch (e) {
        error = (e as Error).message
      }
      catalog.set(f, {
        id,
        path: f,
        kind,
        version,
        slug,
        // Local backup matching for entries intentionally excluded from remote sync.
        localKey: article(kind) && !locked(kind) ? undefined : hash('local/' + kind + '/' + f),
        planKey: article(kind) && !locked(kind) ? hash('article/' + slug) : undefined,
        title: String(data.title || fixedFiles[f] || path.posix.basename(f)),
        categories: categories(data.categories),
        ...(article(kind) && !locked(kind) && data.tags
          ? {
              postTags: (Array.isArray(data.tags) ? data.tags : [data.tags]).map(String),
            }
          : {}),
        date: String(data.date || ''),
        updated: typeof data.updated === 'string' ? data.updated : undefined,
        series: String(data.series || ''),
        pendingChapter:
          kind === 'post' && data.series && !error ? legacyTitle(split(raw).body) : undefined,
        pinned: data.pinned === true,
        ...(/\/(goals|timeline|stickies)\.yml$/.test(f) ? { topicTags: topics(data) } : {}),
        ...(typeof data.writtenAt === 'string' ? { writtenAt: data.writtenAt } : {}),
        fragment: String(data.fragment || ''),
        order: typeof data.order === 'number' ? data.order : undefined,
        words: article(kind) && !error ? words(split(raw).body) : undefined,
        respectsLockedDrafts: this.info.respectsLockedDrafts,
        ...publicationFlags(kind, data, this.info.respectsLockedDrafts),
        error,
      })
    }
    for (const e of catalog.values()) {
      if (this.ids[e.path]) continue
      const key = signature(e.path, e.version)
      if (!missing.has(key)) continue
      incoming.set(key, [...(incoming.get(key) || []), e])
    }
    for (const [key, entries] of incoming) {
      const old = missing.get(key)
      if (old?.length === 1 && entries.length === 1) entries[0].id = old[0]
    }
    return catalog
  }
  scan() {
    const move = this.store.committedMove()
    if (!move) return this.install(this.collect())
    const { from, to, identity, before, after, buffer } = move
    const source = kindOf(from),
      target = kindOf(to)
    if (!source || !target || !article(source) || !article(target)) throw Error('移動紀錄非有效文章')
    const match =
      !fs.existsSync(this.store.file(from)) &&
      version(this.store.file(to)) === after &&
      (!this.ids[to] || this.ids[to].id === identity) &&
      !Object.entries(this.ids).some(
        ([file, item]) => file !== from && file !== to && item.id === identity,
      )
    if (match) {
      this.ids[to] = { id: identity, version: after }
      delete this.ids[from]
    }
    const result = this.install(this.collect())
    const pending = this.store.load<Record<string, BufferRef>>('buffers.json', {})
    const edit = pending[from]
    if (match && edit && edit.id === identity && edit.version === before && edit.object === buffer) {
      delete pending[from]
      this.store.save('buffers.json', pending)
    }
    move.finish()
    return result
  }
  rebuild(confirm?: string) {
    this.authorize(true)
    const catalog = this.collect()
    const rows = [...catalog.values()]
    const token = hash(
      JSON.stringify([this.root, this.ids, rows.map((e) => [e.path, e.version]).sort()]),
    )
    const existing = new Set(Object.values(this.ids).map((e) => e.id))
    const retained = rows.filter((e) => existing.has(e.id)).length
    if (confirm !== undefined) {
      if (confirm !== token) throw Error('原稿或索引已變更，請重新預覽')
      this.install(catalog)
    }
    return {
      token,
      total: rows.length,
      retained,
      removed: existing.size - retained,
      added: rows.length - retained,
      errors: rows.filter((e) => e.error).map((e) => e.path),
    }
  }
  private install(catalog: Map<string, Entry>) {
    for (const e of catalog.values()) this.known.set(e.path, e.id)
    this.ids = Object.fromEntries(
      [...catalog.values()].map(({ path, id, version }) => [path, { id, version }]),
    )
    this.catalog = catalog
    const snapshot = { ...this.retired, ...this.ids }
    this.store.save(ledger, snapshot)
    this.store.save('ids.json', snapshot)
    return this.list()
  }
  require(file: string) {
    const entry = this.catalog.get(file)
    if (!entry) throw Error('未收錄或禁止存取的檔案')
    return entry
  }
  open(file: string): Opened {
    const e = this.require(file),
      raw = read(this.store.file(file))
    return { ...e, version: hash(raw), raw }
  }
  sourceEdits(patches: Patch[]) {
    const edits = new Map<string, string>()
    for (const p of patches) {
      if (this.require(p.path).kind !== 'code') throw Error('僅接受原始碼')
      if (this.open(p.path).version !== p.version) throw Error('原始碼已變更，請重新讀取')
      edits.set(p.path, p.raw)
    }
    return edits
  }
  search(query: string, source?: Patch[], live?: { patches: Patch[]; articles: boolean }) {
    const q = fold(query.trim())
    if (!q) return []
    const edits = source ? this.sourceEdits(source) : new Map<string, string>()
    for (const p of live?.patches || []) {
      const entry = this.require(p.path)
      if (live?.articles && !article(entry.kind)) continue
      edits.set(p.path, p.raw)
    }
    const results: import('../shared/api').Results['search'] = []
    for (const e of this.list()) {
      if ((source && e.kind !== 'code') || (live?.articles && !article(e.kind))) continue
      const raw = edits.get(e.path) ?? read(this.store.file(e.path))
      let start = 0,
        bodyStart = 0
      if (article(e.kind) || e.kind === 'page') {
        try {
          const { header } = split(raw)
          // Legacy inline credentials must not become search results or replacement previews.
          if (/^\s*["']?password["']?\s*:/im.test(header)) continue
          bodyStart = header.split('\n').length - 1
          if (live?.articles) start = bodyStart
        } catch {
          if (/^\s*["']?password["']?\s*:/im.test(raw)) continue
        }
      }
      const lines = raw.split(/\r?\n/)
      for (let i = start; i < lines.length; i++) {
        const idx = fold(lines[i]).indexOf(q)
        if (idx < 0) continue
        const column = lines[i].toLowerCase().indexOf(query.trim().toLowerCase())
        const limit = source || live?.articles ? 170 : 1000
        // Snapshot a few nearby lines from the same buffer as the hit.
        // Never cross the metadata boundary or send entire documents for context.
        const context: { line: number; text: string }[] = []
        if (live && !live.articles) {
          for (const step of [-1, 1]) {
            let count = 0
            const inBody = i >= bodyStart
            for (let offset = 1; offset <= 6 && count < 2; offset++) {
              const j = i + offset * step
              if (j < 0 || j >= lines.length || (inBody ? j < bodyStart : j >= bodyStart)) break
              const fragment = lines[j].trim()
              if (
                !fragment ||
                fragment === '---' ||
                /^["']?(password|secret|token)["']?\s*[:=]/i.test(fragment)
              )
                continue
              const text =
                fragment.length > 160
                  ? step === -1
                    ? '…' + fragment.slice(-159)
                    : fragment.slice(0, 159) + '…'
                  : fragment
              const nearby = { line: j + 1, text }
              if (step === -1) context.unshift(nearby)
              else context.push(nearby)
              count++
            }
          }
        }
        const extended = !!live && !live.articles && lines[i].length > limit
        const begin = extended ? Math.max(0, idx - 210) : Math.max(0, idx - 40)
        const end = extended ? idx + Math.min(520, q.length) + 210 : idx + 105
        results.push({
          ...(context.length ? { context } : {}),
          path: e.path,
          line: i + 1,
          column: column + 1,
          excerpt:
            lines[i].length <= limit
              ? lines[i]
              : (extended && begin ? '…' : '') +
                lines[i].slice(begin, end) +
                (extended && end < lines[i].length ? '…' : ''),
          long: lines[i].length > 1000,
        })
        // One excerpt per article, even if a previous article has hundreds of matches.
        if (live?.articles) break
        if (results.length >= 250) return results
      }
    }
    return results
  }
  // Stamp only confirmed edits. Previews and historical restores must retain the original bytes.
  commitEdits(label: string, edits: Change[], ids?: Record<string, string>) {
    this.store.commit(label, this.prepareEdits(edits), ids)
  }
  private prepareEdits(edits: Change[]) {
    this.authorize()
    const timeline = edits.find((e) => e.path === 'source/about/timeline.yml')
    const projectList = edits.find((e) => e.path === 'source/projects/projects.yml')
    if (timeline?.bytes || projectList?.bytes) {
      // Recheck the actual contract on save, including a pending change to that file.
      const schemaEdit = edits.find((e) => e.path === configPath)
      const schema = schemaEdit
        ? schemaVersion(schemaEdit.bytes?.toString('utf8') || '')
        : checkSchema(this.root)
      if (projectList?.bytes && !supportsProjectArticles(schema)) {
        const { fields } = parseYAML(projectList.bytes.toString('utf8'))
        const items = projects.parse(fields).groups.flatMap(g => g.items)
        if (items.some(item => item.relatedArticles !== undefined))
          throw Error('目前主題不支援專案文章關聯。請先升級主題，再重新連接網站。')
        if (!supportsProjectIcons(schema) && items.some(item => item.icon !== undefined))
          throw Error('目前主題不支援專案圖示。請先升級主題，再重新連接網站。')
      }
      if (timeline?.bytes) {
        const { fields } = parseYAML(timeline.bytes.toString('utf8'))
        if (!supportsTimelineFilters(schema) && hasTimelineFilters(fields))
          throw Error('目前主題不支援經歷篩選設定。請先升級主題，再重新連接網站。')
        if (!supportsTimelineGroups(schema) && !legacyTimeline.safeParse(fields).success)
          throw Error('目前主題不支援此經歷格式。請先升級主題，再重新連接網站。')
      }
    }
    const now = taipeiNow()
    return edits.map((edit) => {
      const entry = this.catalog.get(edit.path)
      if (
        !entry ||
        (!article(entry.kind) && entry.kind !== 'page') ||
        entry.kind === 'private-page' ||
        !edit.before ||
        !edit.bytes ||
        hash(edit.bytes) === edit.before
      )
        return edit
      return { ...edit, bytes: Buffer.from(stamped(edit.bytes.toString('utf8'), now)) }
    })
  }
  private documentChange(p: Patch) {
    const e = this.require(p.path)
    if (Buffer.byteLength(p.raw) > maxBytes - (article(e.kind) || e.kind === 'page' ? 64 : 0))
      throw Error('單篇文件超過可編輯大小上限 8 MiB')
    const data = validate(p.path, e.kind, p.raw)
    if (e.kind === 'code' && p.path === 'package.json') JSON.parse(p.raw)
    const next = categories(data.categories)
    const branch =
      article(e.kind) && JSON.stringify(next) !== JSON.stringify(e.categories) ? next : undefined
    const rename =
      article(e.kind) &&
      e.kind !== 'private-page' &&
      !e.error &&
      typeof data.title === 'string' &&
      data.title !== e.title
        ? { before: e, after: { ...e, title: data.title } }
        : undefined
    return { edit: { path: p.path, before: p.version, bytes: Buffer.from(p.raw) }, branch, rename }
  }
  async saveFromEditor(patches: Patch[]) {
    try {
      return this.save(patches)
    } catch (error) {
      if (!(error instanceof RolledBackBusyWrite)) throw error
      // Give pending filesystem callbacks a turn to release handles. Re-enter the
      // full save path once with the original versions, never a blind rename.
      await new Promise((resolve) => setTimeout(resolve, 250))
      return this.save(patches)
    }
  }
  // A saved list and its page timestamp form one undoable version. Only
  // stamp the disk version here, never an unsaved companion editor buffer.
  private prepareDocuments(edits: Change[], renames: Rename[]) {
    const linked = relinkEdits(this, edits, renames)
    const touched = new Set(
      edits
        .filter(
          (e) => e.bytes && hash(e.bytes) !== e.before && this.catalog.get(e.path)?.kind === 'data',
        )
        .map((e) => path.posix.dirname(e.path) + '/index.md'),
    )
    const stamps = new Map<string, string>()
    const now = taipeiNow()
    for (const name of touched) {
      const page = this.catalog.get(name)
      if (!page || page.kind !== 'page') continue
      const direct = edits.find((e) => e.path === name)
      if (direct && (!direct.bytes || hash(direct.bytes) !== direct.before)) continue
      const original = read(this.store.file(name))
      if (hash(original) !== page.version) throw Error('頁首已在其他地方修改，請重新讀取 ' + name)
      const bytes = Buffer.from(stamped(original, now))
      if (direct) direct.bytes = bytes
      else {
        edits.push({ path: name, before: page.version, bytes })
        stamps.set(name, page.version)
      }
    }
    return { linked, stamps }
  }
  private saveDocuments(label: string, edits: Change[], renames: Rename[]) {
    const { linked, stamps } = this.prepareDocuments(edits, renames)
    if (linked.size) label += ' · 更新引用 ' + linked.size + ' 份'
    this.commitEdits(label, edits)
    return this.scan().map((e) =>
      linked.has(e.path)
        ? { ...e, relinked: true }
        : stamps.has(e.path)
          ? { ...e, stampedFrom: stamps.get(e.path) }
          : e,
    )
  }
  private validateSave(patches: Patch[]) {
    this.authorize()
    const changes = new Map<string, string[]>()
    const renames: Rename[] = []
    const edits = patches.map((p) => {
      const { edit, branch, rename } = this.documentChange(p)
      if (rename) renames.push(rename)
      if (branch) changes.set(p.path, branch)
      return edit
    })
    if (changes.size) {
      const existing = this.list()
        .filter((e) => article(e.kind) && !changes.has(e.path))
        .map(({ categories }) => ({ categories }))
      for (const branch of changes.values()) {
        validateBranch(branch, existing)
        existing.push({ categories: branch })
      }
    }
    return { edits, renames }
  }
  // Freeze exactly what the editor would write, including linked references and timestamps.
  planReplacement(patches: Patch[]) {
    const { edits, renames } = this.validateSave(patches)
    this.prepareDocuments(edits, renames)
    return this.prepareEdits(edits)
  }
  save(patches: Patch[]) {
    const { edits, renames } = this.validateSave(patches)
    return this.saveDocuments('儲存 ' + patches.length + ' 份文件', edits, renames)
  }
  autosave(patches: Patch[]) {
    this.authorize()
    const { enabled, scope } = autosaveConfig(
      this.store.load<{ autosave?: unknown }>('prefs.json', {}).autosave,
    )
    const renames: Rename[] = []
    const skipped: Skip[] = [],
      saved: string[] = [],
      edits: Change[] = []
    const buffers = this.store.load<Record<string, BufferRef>>('buffers.json', {})
    const branches = new Map(
      this.list()
        .filter((e) => article(e.kind))
        .map((e) => [e.path, { categories: e.categories }]),
    )
    for (const p of patches) {
      const path = p.path
      const entry = this.catalog.get(path)
      if (!enabled || !entry || !inScope(scope, entry.kind)) {
        skipped.push({ path, message: '未啟用或不在儲存範圍' })
        continue
      }
      if (path === configPath) {
        skipped.push({ path, message: '內容定義請確認後手動儲存' })
        continue
      }
      try {
        if (entry.version !== p.version || version(this.store.file(path)) !== p.version) {
          skipped.push({ path, message: '磁碟上的原稿已變更，請比較後手動儲存', conflict: true })
          continue
        }
        if (hash(p.raw) === p.version) continue
        const { edit, branch, rename } = this.documentChange(p)
        if (branch) {
          validateBranch(
            branch,
            [...branches].filter(([name]) => name !== path).map(([, b]) => b),
          )
        }
        // A fast timer can beat the renderer's ordinary backup debounce.
        // Check per file so one unusable recovery object cannot block siblings.
        try {
          buffers[path] = this.bufferRef({ ...p, original: read(this.store.file(path)) }, buffers)
        } catch {
          skipped.push({
            path,
            message: '本機復原備份未完成，請保留分頁並檢查磁碟空間、權限與備份狀態',
          })
          continue
        }
        if (branch) branches.set(path, { categories: branch })
        if (rename) renames.push(rename)
        edits.push(edit)
        saved.push(path)
      } catch {
        skipped.push({ path, message: '請檢查原稿格式、分類與讀取權限' })
      }
    }
    // Validate and commit the eligible files together, using exactly the same persistence path as Ctrl+S.
    if (edits.length) {
      this.store.save('buffers.json', buffers)
      return {
        skipped,
        saved,
        entries: this.saveDocuments('自動儲存 ' + edits.length + ' 份文件', edits, renames),
      }
    }
    return { skipped, saved, entries: undefined }
  }
  restore(id: string) {
    this.authorize(true)
    const recovered = this.store.undo(
      id,
      Object.fromEntries(
        this.list()
          .filter((e) => article(e.kind))
          .map((e) => [e.path, e.id]),
      ),
    )
    for (const [name, identity] of Object.entries(recovered)) {
      const v = version(this.store.file(name))
      if (v) this.ids[name] = { id: identity, version: v }
    }
    return this.scan()
  }
  private available(name: string, slug: string, except?: string) {
    const routes = [slug, slug + '/index'].flatMap((r) => [
      'src/pages/' + r + '.astro',
      'source/public/' + r + '.html',
    ])
    const names = new Set(routes.map(fold))
    if (
      routes.some((r) => fs.existsSync(this.store.file(r))) ||
      this.list().some((e) => names.has(fold(e.path))) ||
      this.list().some((e) => e.path !== except && article(e.kind) && fold(e.slug) === fold(slug))
    )
      throw Error('網址已被使用')
    const folder = this.store.file(assetDir(name))
    if (
      fs.existsSync(this.store.file(name)) ||
      (fs.existsSync(folder) && (!fs.statSync(folder).isDirectory() || fs.readdirSync(folder).length))
    )
      throw Error('目的地或同名素材資料夾已存在')
  }
  private password(slug: string, value: string, oldSlug?: string): Change {
    if (!value.trim()) throw Error('請輸入非空白密碼')
    const f = this.store.file(passwd),
      before = version(f),
      data = before ? JSON.parse(read(f)) : {}
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('密碼表格式錯誤')
    if (oldSlug !== slug && Object.hasOwn(data, slug)) throw Error('已有同名密碼鍵')
    if (oldSlug) delete data[oldSlug]
    data[slug] = value
    return { path: passwd, before, bytes: Buffer.from(JSON.stringify(data, null, 2) + '\n') }
  }
  create(input: Creation) {
    this.authorize()
    const { kind, slug, fields, body } = input
    const date = String(fields.date || taipeiNow())
    const name = articlePath(kind, slug, date, fields)
    this.available(name, slug)
    const data: Fields = { ...fields }
    if (!isDraft(kind) && kind !== 'work') data.date = date
    const art = input.artwork ? this.imageChange(name, input.artwork, false, true) : undefined
    if (art) data.cover = art.url
    const raw = makeMarkdown(data, body)
    validate(name, kind, raw)
    validateBranch(
      categories(data.categories),
      this.list().filter((e) => article(e.kind)),
    )
    const edits: Change[] = [{ path: name, bytes: Buffer.from(raw), before: null }]
    if (art) edits.push(art.change)
    if (kind === 'work' && input.edition) edits.push(newWorkSlot(this, input.edition, slug))
    if (locked(kind)) {
      if (input.password && String(fields.message || '').includes(input.password))
        throw Error('提示不可含密碼')
      edits.push(this.password(slug, input.password || ''))
    }
    this.store.commit('新增 ' + name, edits)
    this.scan()
    return this.open(name)
  }
  lockNote(patch: Patch, id: string, password: string) {
    this.authorize()
    if (patch.path !== 'source/stickies/stickies.yml' || !password.trim())
      throw Error('請選擇便利貼並輸入密碼')
    const { doc, fields } = parseYAML(patch.raw)
    const board = stickies.parse(fields),
      i = board.notes.findIndex((n) => n.id === id)
    const n = board.notes[i]
    if (!n) throw Error('已找不到這張便利貼')
    const slug = 'stickies/n-' + randomUUID(),
      name = articlePath('private-page', slug)
    this.available(name, slug)
    const title = n.title?.trim() || '私人便利貼'
    if (title.includes(password)) throw Error('公開標題不能包含密碼')
    const raw = makeMarkdown(
      {
        title,
        date: n.date,
        pinned: n.pinned,
        ...(n.color ? { stickyColor: n.color } : {}),
        ...(n.label ? { stickyLabel: n.label } : {}),
      },
      n.text,
    )
    validate(name, 'private-page', raw)
    doc.deleteIn(['notes', i])
    const result = siteText(patch.raw, doc)
    const clean = stickies.parse(parseYAML(result).fields)
    if (clean.notes.some((v) => v.id === id) || clean.notes.length !== board.notes.length - 1)
      throw Error('未能移除原便利貼')
    this.store.commit('便利貼上鎖', [
      { path: name, before: null, bytes: Buffer.from(raw) },
      { path: patch.path, before: patch.version, bytes: Buffer.from(result) },
      this.password(slug, password),
    ])
    this.scan()
    return this.open(name)
  }
  unlockNote(patch: Patch, boardVersion: string) {
    this.authorize()
    const e = this.require(patch.path)
    if (e.kind !== 'private-page' || !/^stickies\/[^/]+$/.test(e.slug)) throw Error('請選擇上鎖便利貼')
    if (hash(patch.raw) !== patch.version) throw Error('請先儲存便利貼')
    if (fs.readdirSync(this.store.file(assetDir(e.path))).some((v) => v !== 'index.md'))
      throw Error('含私人附件，請先處理附件以免遺失或公開')
    const path = 'source/stickies/stickies.yml'
    const board = this.open(path)
    if (board.version !== boardVersion) throw Error('看板已更新，請重新讀取')
    const { doc, fields } = parseYAML(board.raw)
    const list = stickies.parse(fields).notes
    const data = parseYAML(split(patch.raw).yaml).fields
    const id = 'n-' + randomUUID()
    const note = {
      id,
      state: 'draft',
      title: e.title,
      text: split(patch.raw).body,
      date: e.date.slice(0, 10),
      pinned: !!data.pinned,
      color: data.stickyColor || 'rose',
      ...(data.stickyLabel ? { label: data.stickyLabel } : {}),
    }
    doc.addIn(['notes'], doc.createNode(note))
    const result = siteText(board.raw, doc)
    const check = stickies.safeParse(parseYAML(result).fields)
    if (
      !check.success ||
      check.data.notes.length !== list.length + 1 ||
      check.data.notes.at(-1)?.text !== note.text
    )
      throw Error('請先確認標題在 100 字內、正文在 5000 字內，日期有效')
    this.store.commit('便利貼解除上鎖，轉為暫存', [
      { path, before: board.version, bytes: Buffer.from(result) },
      { path: e.path, before: patch.version, bytes: null },
      removePasswords(this, [e.slug]),
    ])
    this.scan()
    return id
  }
  rotate(patch: Patch, password: string) {
    this.authorize()
    const e = this.require(patch.path)
    if (!locked(e.kind)) throw Error('僅能設定上鎖內容')
    const data = validate(e.path, e.kind, patch.raw)
    if (password && String(data.message || '').includes(password)) throw Error('提示不可含密碼')
    this.commitEdits('更新閱讀密碼', [
      this.password(e.slug, password, e.slug),
      { path: e.path, before: patch.version, bytes: Buffer.from(patch.raw) },
    ])
    return this.scan()
  }
  move(
    patch: Patch,
    kind: Kind,
    slug: string,
    requestedDate?: string,
    password?: string,
    disclose = false,
  ) {
    this.authorize()
    const e = this.require(patch.path)
    if (!article(e.kind) || !article(kind) || e.kind === 'private-page' || kind === 'private-page')
      throw Error('此轉換需要另行檢查公開狀態')
    if (
      locked(e.kind) &&
      !locked(kind) &&
      ((kind !== 'post' && !(e.kind === 'locked-draft' && kind === 'draft')) || !disclose)
    )
      throw Error('請明確確認將保護內容公開')
    const sameKind = e.kind === kind
    const date = requestedDate ?? (sameKind && e.date ? e.date : taipeiNow())
    const prior = validate(e.path, e.kind, patch.raw)
    const name = articlePath(kind, slug, date, prior)
    const inPlace = name === e.path
    if (!inPlace) this.available(name, slug, e.path)
    const edited = hash(patch.raw) !== patch.version ? stamped(patch.raw, taipeiNow()) : patch.raw
    const raw = sameKind
      ? isDraft(kind) || kind === 'work'
        ? edited
        : updateFields(edited, { date })
      : updateFields(edited, {
          date: isDraft(kind) ? undefined : kind === 'work' ? prior.date : date,
          ...(e.kind === 'work' && kind !== 'work' && !categories(prior.categories).length
            ? { categories: [prior.novel ? 'Fiction' : 'Fragments'] }
            : {}),
          draft: undefined,
          published: undefined,
          ...(locked(e.kind) && !locked(kind)
            ? { message: undefined, encrypt: undefined, password: undefined }
            : {}),
        })
    const fields = validate(name, kind, raw)
    const next = categories(fields.categories)
    if (JSON.stringify(next) !== JSON.stringify(e.categories))
      validateBranch(
        next,
        this.list().filter((other) => article(other.kind) && other.id !== e.id),
      )
    if ('password' in fields || (!locked(kind) && fields.encrypt))
      throw Error('請先移除不適用的保護欄位')
    const after = {
      ...e,
      kind,
      slug,
      path: name,
      title: String(fields.title || e.title),
      categories: next,
      date,
    }
    const renames =
      e.title !== after.title || slug !== e.slug || (kind === 'work') !== (e.kind === 'work')
        ? [{ before: e, after }]
        : []
    if (inPlace) {
      if (isDraft(kind) || kind === 'work' || fields.date === e.date)
        throw Error('目標路徑與發布時間皆未改變')
      const edits: Change[] = [{ path: name, before: patch.version, bytes: Buffer.from(raw) }]
      relinkEdits(this, edits, renames, true)
      this.store.commit('調整發布時間 ' + name, edits)
      this.scan()
      return this.open(name)
    }
    const edits: Change[] = [{ path: name, before: null, bytes: Buffer.from(raw) }]
    const oldDir = assetDir(e.path),
      newDir = assetDir(name)
    const moved: Change[] = []
    for (const f of articleFiles(this, e)) {
      const bytes = fs.readFileSync(this.store.file(f))
      edits.push({ path: newDir + f.slice(oldDir.length), before: null, bytes })
      moved.push({ path: f, before: hash(bytes), bytes: null })
    }
    if (locked(kind) && !locked(e.kind)) {
      if (password && String(fields.message || '').includes(password)) throw Error('提示不可含密碼')
      edits.push(this.password(slug, password || ''))
    } else if (locked(e.kind) && !locked(kind)) edits.push(removePasswords(this, [e.slug]))
    else if (locked(kind)) {
      const data = JSON.parse(read(this.store.file(passwd)))
      if (!Object.hasOwn(data, e.slug) || !data[e.slug]) throw Error('請先在文章設定補上閱讀密碼')
      if (slug !== e.slug) edits.push(this.password(slug, data[e.slug] || '', e.slug))
    }
    edits.push(...relinkWorks(this, e.slug, slug))
    const linked = relinkEdits(this, edits, renames, true)
    this.store.commit(
      '移動 ' + e.path + ' → ' + name + (linked.size ? ' · 更新引用 ' + linked.size + ' 份' : ''),
      [...edits, ...moved, { path: e.path, before: patch.version, bytes: null }],
      { [e.path]: e.id },
      { from: e.path, to: name, buffer: hash(patch.raw) },
    )
    // Remove only the empty directories left by a successful move.
    for (const dir of [...new Set([...moved.map((m) => path.posix.dirname(m.path)), oldDir])].sort(
      (a, b) => b.length - a.length,
    )) {
      try {
        fs.rmdirSync(this.store.file(dir))
      } catch {
        /* Existing hidden files stay in place. */
      }
    }
    this.scan()
    return this.open(name)
  }

  assets(file: string, global = false) {
    if (!global && !article(this.require(file).kind)) throw Error('此頁請使用全站素材')
    const dir = global ? 'source/img' : assetDir(file)
    return walk(this.root, dir)
      .filter((n) => /\.(png|jpe?g|gif|webp)$/i.test(n))
      .map((n) => {
        const meta = fs.statSync(this.store.file(n))
        return { name: n.slice(dir.length + 1), size: meta.size, modified: meta.mtimeMs, global }
      })
  }
  image(file: string, name: string, global: boolean) {
    if (!this.assets(file, global).some((a) => a.name === name && a.size <= 24 * 1024 * 1024))
      throw Error('此素材無法預覽')
    const data = fs.readFileSync(this.store.file((global ? 'source/img' : assetDir(file)) + '/' + name))
    return (
      'data:image/' +
      path.extname(name).slice(1).replace(/jpg/i, 'jpeg') +
      ';base64,' +
      data.toString('base64')
    )
  }
  importImage(file: string, bytes: Uint8Array, global = false, cover = false) {
    return this.importImages(file, [bytes], global, cover)[0]
  }
  importImages(
    file: string,
    files: Uint8Array[],
    global = false,
    cover = false,
    owner?: string,
    directory = '',
  ) {
    this.authorize()
    const e = global && !file ? undefined : this.require(file)
    if ((!global && (!e || !article(e.kind))) || (global && e && locked(e.kind)))
      throw Error('素材位置不符合文章的可見性')
    if (owner && (!e || owner !== e.id || version(this.store.file(file)) !== e.version))
      throw Error('原稿已有變動，請重新核對素材位置')
    if (
      !files.length ||
      files.length > 32 ||
      files.reduce((n, b) => n + b.byteLength, 0) > 96 * 1024 * 1024
    )
      throw Error('每次最多匯入 32 張圖，合計 96 MB')
    if (cover && files.length !== 1) throw Error('一次只能指定一張配圖')
    const reserved = new Set<string>()
    const items = files.map((bytes) =>
      this.imageChange(file, bytes, global, cover, reserved, folderName(directory)),
    )
    const urls = items.map((item) => item.url)
    this.store.commit(
      '匯入圖片 ' + urls[0] + (items.length > 1 ? ' 等 ' + items.length + ' 張' : ''),
      items.map((item) => item.change),
    )
    return urls
  }
  private imageChange(
    file: string,
    bytes: Uint8Array,
    global: boolean,
    cover: boolean,
    reserved = new Set<string>(),
    directory = '',
  ) {
    if (bytes.byteLength < 10 || bytes.byteLength > 24 * 1024 * 1024)
      throw Error('圖片大小不符，限制 24 MB')
    const b = Buffer.from(bytes)
    const ext =
      b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
        ? 'png'
        : b.subarray(0, 3).toString('hex') === 'ffd8ff'
          ? 'jpg'
          : /^GIF8[79]a/.test(b.toString('ascii', 0, 6))
            ? 'gif'
            : b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
              ? 'webp'
              : ''
    if (!ext) throw Error('請使用 PNG、JPEG、GIF 或 WebP')
    const dir = global ? 'source/img' : assetDir(file)
    const base = (cover ? 'cover' : 'image') + '-' + taipeiNow().slice(0, 10).replaceAll('-', '') + '-'
    let name = '',
      n = 0
    do {
      name = (directory ? directory + '/' : '') + base + String(++n).padStart(3, '0') + '.' + ext
    } while (reserved.has(name) || fs.existsSync(this.store.file(dir + '/' + name)))
    reserved.add(name)
    return {
      url: global ? '/img/' + name : name,
      change: { path: dir + '/' + name, before: null, bytes: b },
    }
  }
  private bufferRef(p: Patch & { original?: string }, previous: Record<string, BufferRef>): BufferRef {
    const known = this.catalog.get(p.path)
    if (!kindOf(p.path) || (!known && !this.known.has(p.path) && !previous[p.path]))
      throw Error('不接受未知的未存檔案')
    // Never use a newer disk version as the common ancestor of a recovered edit.
    const previousBase = previous[p.path]?.original
    let original = previousBase === p.version ? previousBase : undefined
    if (!original && p.original !== undefined && hash(p.original) === p.version) {
      original = this.store.backup(p.path, p.original)
    }
    return {
      original,
      path: p.path,
      id: known?.id || this.known.get(p.path) || previous[p.path]?.id,
      version: p.version,
      object: this.store.backup(p.path, p.raw),
    }
  }
  backup(patches: (Patch & { original?: string })[]) {
    this.authorize(true)
    const manifest: Record<string, BufferRef> = {}
    const previous = this.store.load<Record<string, BufferRef>>('buffers.json', {})
    for (const p of Object.values(previous)) {
      if (!this.catalog.has(p.path) && !this.list().some((e) => e.id === p.id)) manifest[p.path] = p
    }
    for (const p of patches) {
      manifest[p.path] = this.bufferRef(p, previous)
    }
    this.store.save('buffers.json', manifest)
  }
  buffers() {
    return Object.values(this.store.load<Record<string, BufferRef>>('buffers.json', {})).flatMap(
      (p) => {
        const match = this.list().find((e) => e.id === p.id)
        const file = match && locked(match.kind) === locked(kindOf(p.path)!) ? match.path : p.path
        let raw: string
        try {
          raw = this.store.restore(p.path, p.object)
        } catch (error) {
          if (!p.path.startsWith('source/_protected/')) throw error
          // Preserve the old reference as a separate copy before the next edit
          // replaces buffers.json. Never overwrite the old encrypted object.
          const copies = this.copies()
          if (!copies.some((c) => c.path === p.path && c.object === p.object)) {
            this.store.save('copies.json', [
              { id: randomUUID(), time: Date.now(), path: p.path, object: p.object },
              ...copies,
            ])
          }
          this.unavailableBackups.add(p.path)
          return []
        }
        let original: string | undefined
        if (p.original && p.original === p.version) {
          try {
            original = this.store.restore(p.path, p.original)
          } catch {
            /* Retain the edit even if the optional ancestor is unavailable. */
          }
        }
        return [{ path: file, version: p.version, raw, original }]
      },
    )
  }
  // Copies are local objects, never a new public route or a Git change.
  private copies() {
    return this.store.load<{ id: string; time: number; path: string; object: string }[]>(
      'copies.json',
      [],
    )
  }
  keepCopy(path: string, raw: string) {
    this.authorize(true)
    const kind = kindOf(path)
    if (
      !kind ||
      (!this.catalog.has(path) &&
        !this.known.has(path) &&
        !this.store.history().some((t) => t.files.some((f) => f.path === path && f.before)))
    )
      throw Error('無法識別副本來源')
    const object = this.store.backup(path, raw)
    if (this.store.restore(path, object) !== raw) throw Error('副本核對失敗，請先保留編輯區內容')
    const items = this.copies()
    const existing = items.find((item) => item.path === path && item.object === object)
    if (existing) return existing.id
    const copy = { id: randomUUID(), time: Date.now(), path, object }
    this.store.save('copies.json', [copy, ...items])
    return copy.id
  }
  history() {
    this.authorize(true)
    const operations = this.store.history().map(({ id, time, label, files }) => ({
      id,
      time,
      label,
      copy: false,
      paths: files.filter((f) => f.path !== passwd).map((f) => f.path),
      previews: files.filter((f) => f.before && kindOf(f.path)).map((f) => f.path),
    }))
    return operations
      .concat(
        this.copies().map(({ id, time, path }) => ({
          id,
          time,
          label: '保留的本機副本',
          copy: true,
          paths: [path],
          previews: [path],
        })),
      )
      .sort((a, b) => b.time - a.time)
  }
  snapshot(id: string, path: string) {
    this.authorize(true)
    if (!kindOf(path)) throw Error('不支援此檔案的文字預覽')
    const copy = this.copies().find((x) => x.id === id && x.path === path)
    if (copy) return this.store.restore(path, copy.object)
    const text = this.store.previous(id, path)
    if (text.includes('\0') || Buffer.byteLength(text) > maxBytes) throw Error('此版本過大或不是文字檔')
    return text
  }
  // A new draft receives the current local assets, never an article URL, protection settings or a series slot.
  draftCopy(
    sourceVersion: string | { raw: string; version: string; title: string },
    path: string,
    slug: string,
    confirm?: string,
  ) {
    this.authorize()
    const source = this.require(path)
    if (!article(source.kind) || locked(source.kind)) throw Error('只可將非保護文章另存為草稿')
    const name = articlePath('draft', slug)
    this.available(name, slug)
    const current = typeof sourceVersion !== 'string'
    if (current && this.open(path).version !== sourceVersion.version)
      throw Error('磁碟原稿已變更，請先核對分頁再複製')
    const saved = current ? sourceVersion.raw : this.snapshot(sourceVersion, path)
    validate(path, source.kind, saved)
    const raw = updateFields(saved, {
      ...(current ? { title: sourceVersion.title.trim() } : {}),
      slug: undefined,
      permalink: undefined,
      date: undefined,
      updated: undefined,
      series: undefined,
      order: undefined,
      draft: undefined,
      published: undefined,
      encrypt: undefined,
      message: undefined,
    })
    const fields = validate(name, 'draft', raw)
    validateBranch(
      categories(fields.categories),
      this.list().filter((e) => article(e.kind)),
    )
    const assets = articleFiles(this, source)
    const edits: Change[] = [{ path: name, before: null, bytes: Buffer.from(raw) }]
    for (const f of assets) {
      edits.push({
        path: assetDir(name) + f.slice(assetDir(path).length),
        before: null,
        bytes: fs.readFileSync(this.store.file(f)),
      })
    }
    const token = hash(
      JSON.stringify([
        this.root,
        current ? [sourceVersion.version, hash(saved)] : sourceVersion,
        path,
        edits.map((e) => [e.path, hash(e.bytes!)]),
      ]),
    )
    if (confirm !== undefined) {
      if (token !== confirm) throw Error('來源或素材已變更，請重新預覽')
      this.store.commit('另存草稿副本 ' + name, edits)
      this.scan()
    }
    return { name, assets, raw, token }
  }
  recoverBuffer(name: string) {
    this.authorize()
    const kind = kindOf(name)
    const saved = this.buffers().find((b) => b.path === name)
    if (!kind || !saved || this.catalog.has(name) || version(this.store.file(name)))
      throw Error('原稿已存在或沒有未存備份，請重新讀取')
    if (
      article(kind) &&
      this.list().some((e) => article(e.kind) && fold(e.slug) === fold(slugOf(name, kind)))
    )
      throw Error('已存在同名文章，請先核對')
    validate(name, kind, saved.raw)
    this.store.commit('找回未儲存原稿 ' + name, [
      { path: name, before: null, bytes: Buffer.from(saved.raw) },
    ])
    const manifest = this.store.load<Record<string, BufferRef>>('buffers.json', {})
    const id = manifest[name]?.id
    if (id) this.ids[name] = { id, version: hash(saved.raw) }
    delete manifest[name]
    this.store.save('buffers.json', manifest)
    this.scan()
    return this.open(name)
  }
}
