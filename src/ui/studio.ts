import { tr, isEnglish } from './i18n'
import { accessSummary } from './access-summary'
import { paintStudio } from './studio-colors'
import { readLayout, readLayouts, type Layout, type Layouts } from '../shared/writing-layout'
import { flushSync } from 'react-dom'
import { askStudio, askToClose, askPull } from './Confirm'
import { hasComposition } from './composition'
import { validateBatch } from './image-input'
import { availableTemplates } from '../shared/templates'
import { reviewQueue, type ReviewDates } from '../shared/article-reviews'
import { retentionDays } from '../shared/retention'
import { autosaveConfig, inScope, type Autosave, type Skip } from '../shared/autosave'
import { categoryRoute } from '../shared/categories'
import { resolveAuthor } from '../shared/author'
import { appearanceSchema, resolveModules, type Appearance } from '../shared/appearance-schema'
import { codePreview, custom, intros } from '../shared/site-settings'
import { libraryFilters } from '../shared/library'
import { mapLink } from '../shared/notes'
import { editPlan, PlanHistory, reconnect, type PlanRequest, type Card } from '../shared/planning'
export type { Card } from '../shared/planning'
import { same, type SyncStatus } from '../shared/state'
import { useSyncExternalStore } from 'react'
import type { Project, GitInfo, Input, Results } from '../shared/api'
import {
  articlePath,
  publicationFlags,
  type Entry,
  type Opened,
  type Patch,
  type Fields,
  split,
  article,
  locked,
  updateFields,
  stamped,
  bodyEdit,
  parseYAML,
  pageURL,
} from '../shared/model'
import { applyFormEdit, clearEditors, isComposing } from './TextEditor'
import { EditorPlaces, type EditorResume } from './editor-places'

function keepRecent(path?: string) {
  return !!path && !/^source\/(?:about|stickies|_protected\/stickies)\//.test(path)
}
export const api = window.studio.invoke
export function previewRoutes(doc: Entry): Record<string, string> {
  if (doc.path === intros)
    return {
      全文: '/library/',
      時間書架: '/library/timeline/',
      小說: '/categories/fiction/',
      分類: '/categories/',
      歸檔: '/archives/',
      星圖: '/map/',
      友站: '/links/',
      資源: '/resources/',
      找不到頁面: '/404.html',
    }
  if (doc.kind === 'work')
    return { 全文: '/library/preview/' + encodeURIComponent(doc.slug) + '/', 文庫: '/library/' }
  return {
    全文: codePreview(doc),
    首頁: '/',
    分類: categoryRoute(doc.categories),
    文章星圖: mapLink(doc),
  }
}
export const labels = {
  work: '作品集限定',
  post: '已發布',
  draft: '草稿',
  locked: '上鎖內容',
  'locked-draft': '上鎖草稿',
  'private-page': '獨立上鎖頁',
  page: '固定頁面',
  data: '網站資料',
  code: '原始碼',
}
export const modes: Record<string, string> = {
  poem: '新詩',
  essay: '散文',
  photo: '照片日記',
  carousel: '翻頁碎片',
  postcard: '明信片',
}
export function describe(e: Entry) {
  return modes[e.fragment || ''] || labels[e.kind]
}
export type View =
  | 'home'
  | 'list'
  | 'edit'
  | 'board'
  | 'search'
  | 'git'
  | 'check'
  | 'website'
  | 'settings'
  | 'collections'
  | 'series'
  | 'history'
  | 'files'
  | 'assets'
  | 'pages'
  | 'categories'
export type Sheet =
  | 'pdf'
  | 'table'
  | 'credits'
  | 'new'
  | 'artwork'
  | 'attributes'
  | 'palette'
  | 'tools'
  | 'block'
  | 'link'
  | 'photo'
  | 'password'
  | 'move'
  | 'rename'
  | 'idea'
  | 'keys'
  | 'layout'
  | 'statistics'
  | 'connect'
  | 'outline'
  | 'captureTemplate'
  | 'duplicate'
  | 'conflict'
  | 'compare'
  | 'compose'
  | 'fields'
  | ''
export type Prefs = {
  layout: Layout
  layouts: Layouts
  actions?: import('../shared/state').ActionId[]
  restoreSlot?: 'a' | 'b'
  retention: number
  autosave: Autosave
  hiddenNav?: string[]
  sideWidth?: number
  categoryOrder?: string[]
  webImages?: import('../shared/image-reference').ImageReference[]
  recent: string[]
  pins: string[]
  light: boolean
  previousTemplates?: import('../shared/templates').Template[]
  articleReviews?: ReviewDates
  quickDrafts?: string[]
  templates: import('../shared/templates').Template[]
  dismissed: string[]
  handledRequests?: string[]
  cards: Card[]
  font: number
  spacing: number
  activeId: string
  editorResume?: EditorResume
  rawTabs: string[]
  open: string[]
  notes: Record<string, string>
}
const defaults = (): Prefs => ({
  layout: readLayout(null),
  layouts: [],
  retention: 0,
  autosave: autosaveConfig(),
  recent: [],
  pins: [],
  light: false,
  templates: [],
  dismissed: [],
  cards: [],
  font: 16,
  spacing: 1.95,
  activeId: '',
  rawTabs: [],
  open: [],
  notes: {},
})
const patch = ({ path, version, raw }: Opened) => ({ path, version, raw })
function sourceState() {
  return {
    expanded: new Set(['src/']),
    query: '',
    filter: '',
    busy: false,
    stamp: '',
    revision: 0,
    report: undefined as Results['diagnose'] | undefined,
  }
}
export class Studio {
  collectionFocus?: { slug: string; quote: string }
  library = libraryFilters()
  fullText = ''
  source = sourceState()
  sourcePatches() {
    return this.pending.filter((d) => d.kind === 'code').map(patch)
  }
  stateLink: SyncStatus = { message: '未啟用', pending: 0, conflicts: [] }
  private readonly aboutPath = 'source/about/index.md'
  private aboutVersion = ''
  private aboutFields: Record<string, unknown> = {}
  private diskIdentity?: Appearance['identity']
  private readAppearance(raw: string) {
    const config = appearanceSchema.parse(JSON.parse(raw))
    this.diskModules = resolveModules(config)
    this.diskIdentity = config.identity
  }
  private async loadProfile() {
    const project = this.project
    const version = this.entries.find((e) => e.path === this.aboutPath)?.version
    if (!project?.trusted || !version) {
      this.aboutVersion = ''
      this.aboutFields = {}
      return
    }
    if (version === this.aboutVersion) return
    try {
      const doc = await api('read', this.aboutPath)
      if (
        this.project !== project ||
        this.entries.find((e) => e.path === this.aboutPath)?.version !== doc.version
      )
        return
      this.aboutFields = parseYAML(split(doc.raw).yaml).fields
      this.aboutVersion = doc.version
    } catch {
      /* Keep the current project's last valid About. */
    }
  }
  get profile() {
    const doc = this.tabs.find((t) => t.path === this.aboutPath)
    if (doc && doc.raw !== this.base.get(doc.id)) {
      try {
        return parseYAML(split(doc.raw).yaml).fields
      } catch {
        /* editing */
      }
    }
    return this.aboutFields
  }
  get identity() {
    const doc = this.tabs.find((t) => t.path === custom)
    let identity = this.diskIdentity
    if (doc && doc.raw !== this.base.get(doc.id)) {
      try {
        identity = appearanceSchema.parse(JSON.parse(doc.raw)).identity
      } catch {
        /* editing */
      }
    }
    return resolveAuthor(identity, this.profile)
  }
  private moduleVersion = ''
  private diskModules = resolveModules()
  private draftModules?: { raw: string; list: ReturnType<typeof resolveModules> }
  private async loadModules() {
    const file = this.entries.find((e) => e.path === custom)
    if (!file || !this.project?.trusted) {
      this.moduleVersion = ''
      this.diskModules = resolveModules()
      this.diskIdentity = undefined
      this.draftModules = undefined
      return
    }
    if (file.version === this.moduleVersion) return
    const project = this.project
    try {
      const setting = await api('read', custom)
      if (
        project !== this.project ||
        this.entries.find((e) => e.path === custom)?.version !== setting.version
      )
        return
      this.readAppearance(setting.raw)
      this.moduleVersion = setting.version
    } catch {
      /* Keep last valid config */
    }
  }
  get modules() {
    const doc = this.tabs.find((t) => t.path === custom)
    if (!doc || doc.raw === this.base.get(doc.id)) return this.diskModules
    if (this.draftModules?.raw === doc.raw) return this.draftModules.list
    try {
      this.draftModules = {
        raw: doc.raw,
        list: resolveModules(appearanceSchema.parse(JSON.parse(doc.raw))),
      }
      return this.draftModules.list
    } catch {
      return this.diskModules
    }
  }
  get templates() {
    return availableTemplates(this.prefs.templates, this.stateLink.templates)
  }
  syncing = false
  online = navigator.onLine
  githubPending = false
  private syncTimer?: number
  private retries = 0
  nextSync?: number
  private cancelCloudTimer() {
    clearTimeout(this.syncTimer)
    this.syncTimer = undefined
    this.nextSync = undefined
  }
  connectivity(online: boolean) {
    this.online = online
    this.cancelCloudTimer()
    if (online) this.queueCloud(1200)
    if (online && this.view !== 'git') void this.checkAccess().catch(this.notice)
    this.update()
  }
  private queueCloud(delay = 15000) {
    const status = this.stateLink
    if (
      !this.online ||
      !status.config?.auto ||
      !this.editable ||
      status.conflicts.length ||
      status.blocked
    )
      return this.cancelCloudTimer()
    // Local UI activity must not perpetually postpone pending work or reset retry backoff.
    if (this.syncTimer !== undefined) return
    this.nextSync = Date.now() + delay
    const project = this.project
    this.syncTimer = window.setTimeout(() => {
      this.cancelCloudTimer()
      if (
        !this.online ||
        this.project !== project ||
        this.closing ||
        this.switching ||
        this.stateLink.conflicts.length ||
        this.stateLink.blocked ||
        !this.stateLink.config?.auto
      )
        return
      if (this.syncing) {
        this.queueCloud(5000)
        return
      }
      void this.sync().catch(this.notice)
    }, delay)
  }
  private syncIdle = Promise.resolve()
  exitPending = false
  private closing?: AbortController
  async requestClose() {
    if (document.querySelector('dialog.localDrafts[open]')) {
      window.dispatchEvent(new Event('asterquire:close-local-drafts'))
      return
    }
    if (this.closing) return
    if (this.switching) return this.notice('正在切換工作區，請稍後再關閉。')
    if (hasComposition() || isComposing()) return this.notice('正在組字，請先完成選字再關閉。')
    const controller = (this.closing = new AbortController())
    const { signal } = controller
    const cancel = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
      controller.abort()
    }
    // Keep writing responsive during the optional network round trip. Any
    // continued input withdraws this request, including IME and pasted text.
    const activity = ['keydown', 'pointerdown', 'beforeinput', 'compositionstart', 'paste', 'drop']
    for (const name of activity) window.addEventListener(name, cancel, { capture: true, signal })
    const show = window.setTimeout(() => {
      this.exitPending = true
      this.update()
    }, 250)
    let deadline: number | undefined
    let prompted = false
    try {
      await this.waitForWrites()
      if (signal.aborted) return
      await this.flush()
      await this.finishPreferences()
      if (signal.aborted) return
      const interrupted = new Promise<void>((resolve) => {
        signal.addEventListener('abort', () => resolve(), { once: true })
        deadline = window.setTimeout(resolve, 5000)
      })
      await Promise.race([this.syncOnExit(signal).catch(this.notice), interrupted])
      if (signal.aborted) return
      // Also cover edits completed asynchronously, such as image imports.
      await this.waitForWrites()
      if (signal.aborted) return
      await this.saveEditorPlaces()
      await this.finishPreferences()
      if (signal.aborted) return
      await api('quit', null)
    } catch (e) {
      if (signal.aborted) return
      prompted = true
      controller.abort()
      const reason =
        String(e instanceof Error ? e.message : e)
          .split('Error: ')
          .at(-1) || '備份失敗'
      clearTimeout(show)
      this.exitPending = false
      this.update()
      const pending = this.pending.map(patch)
      const problem = reason.includes('工作區鎖')
        ? '工作區鎖已失效。為避免覆寫其他視窗的工作，已停止寫入。請關閉後重新開啟工作區。'
        : reason
      const detail = pending.length
        ? '還有 ' +
          pending.length +
          ' 份未存原稿。可先另存純文字副本（上鎖原稿也會以明文匯出），或取消並複製內容。直接關閉可能遺失修改。'
        : '沒有未存的原稿分頁。最近的設定、表單和分頁位置可能無法保留。'
      let rescue = false
      const exit = await askStudio(
        detail,
        'exitFailed',
        problem,
        pending.length
          ? () => {
              rescue = true
            }
          : undefined,
      )
      try {
        if (rescue) {
          const folder = await api('rescueDrafts', pending)
          if (folder) this.notice('原稿已另存至 ' + folder + '。確認副本後可再次關閉。')
        } else if (exit) {
          if (JSON.stringify(this.pending.map(patch)) !== JSON.stringify(pending))
            return this.notice('原稿有新變更，請重新確認關閉。')
          await api('quit', null)
        }
      } catch (error) {
        this.notice(error)
      }
      return
    } finally {
      const cancelled = signal.aborted && !prompted
      controller.abort()
      clearTimeout(show)
      clearTimeout(deadline)
      this.exitPending = false
      this.closing = undefined
      if (cancelled) this.notice('已取消關閉，可以繼續編輯。')
      else this.update()
    }
  }
  private async syncOnExit(signal: AbortSignal) {
    this.cancelCloudTimer()
    const inProgress = this.syncing
    await this.syncIdle
    if (signal.aborted) return
    if (
      this.stateLink.config &&
      this.editable &&
      !this.stateLink.conflicts.length &&
      !this.stateLink.blocked &&
      (!inProgress || this.stateLink.pending)
    )
      await this.sync()
  }
  async sync(input: Input['stateSync'] = { action: 'run' }) {
    if (this.syncing || !this.editable) return
    if (input.action === 'run' && !this.online) return
    this.cancelCloudTimer()
    this.syncing = true
    let done!: () => void
    this.syncIdle = new Promise<void>((finish) => {
      done = finish
    })
    this.update()
    const project = this.project
    try {
      await this.finishPreferences()
      if (project !== this.project) return
      const data = await api('stateSync', input)
      if (project !== this.project) return
      if (input.action === 'pair' || input.action === 'disable') this.planHistory = new PlanHistory()
      this.cancelCloudTimer()
      this.stateLink = data.status
      if (input.action === 'template') {
        if (data.status.config?.auto && data.status.pending) {
          this.queueCloud()
        }
        this.notice(data.status.pending ? '已儲存到本機待同步清單' : '已更新範本清單')
      } else if (data.prefs && !this.preferencesWrite) {
        Object.assign(this.prefs, data.prefs)
        this.prefs.layout = readLayout(this.prefs.layout)
        this.prefs.layouts = readLayouts(this.prefs.layouts)
        document.body.classList.toggle('light', this.prefs.light)
      }
      if (input.action !== 'template') {
        if (data.status.retry)
          this.queueCloud(Math.min(300000, 15000 * 2 ** Math.min(5, this.retries++)))
        else {
          this.retries = 0
          if (data.status.pending && !data.status.blocked) this.queueCloud()
        }
      }
      if (this.stateLink.conflicts.length && this.view !== 'settings')
        this.notice(tr('私人設定庫有衝突，請到設定選擇版本'))
      return true
    } catch (error) {
      // A cancelled settings change must not cancel delivery for the existing pairing.
      if (this.project === project && (this.stateLink.pending || this.stateLink.retry))
        this.queueCloud()
      throw error
    } finally {
      this.syncing = false
      done()
      this.update()
    }
  }
  project?: Project
  editorPlaces = new EditorPlaces()
  siteBase = '/'
  prefs = defaults()
  entries: Entry[] = []
  tabs: Opened[] = []
  selected = ''
  pageState = new Map<string, unknown>()
  trail: { v: View; filter: string; batch: boolean; id: string }[] = []
  private returning = false
  returnOnCancel = false
  private routeId = ''
  back() {
    while (this.trail.length) {
      const t = this.trail.pop()!
      if (t.v === 'edit' && !this.tabs.some((d) => d.id === t.id)) continue
      if (this.tabs.some((d) => d.id === t.id)) this.focus = t.id
      this.returning = true
      this.go(t.v, t.filter, t.batch)
      return
    }
    this.go('home')
  }
  focus = ''
  view: View = 'home'
  filter = 'all'
  designStart = false
  sheet: Sheet = ''
  base = new Map<string, string>()
  conflict = new Set<string>()
  get raw() {
    const d = this.current
    return !!d && (d.kind === 'data' || d.kind === 'code' || this.prefs.rawTabs.includes(d.id))
  }
  set raw(value: boolean) {
    const id = this.focus
    if (!id) return
    this.prefs.rawTabs = this.prefs.rawTabs.filter((x) => x !== id)
    if (value) this.prefs.rawTabs.push(id)
  }
  batchMode = false
  writingFocus = false
  toggleWritingFocus() {
    if (this.view !== 'edit') return
    this.drawer = false
    this.writingFocus = !this.writingFocus
    this.update()
  }
  private panel = true
  compact = false
  drawer = false
  get side() {
    return !this.writingFocus && (this.compact ? this.drawer : this.panel)
  }
  set side(value: boolean) {
    if (value) this.writingFocus = false
    if (this.compact) this.drawer = value
    else this.panel = value
  }
  showPreview = true
  detached = false
  private readerKey = ''
  excludedFromPreview(doc: Opened) {
    if (doc.kind === 'work' || this.preview.draft) return false
    if (!['全文', '文章星圖'].includes(this.preview.mode)) return false
    const hidden =
      doc.kind === 'post' && doc === this.current && this.base.get(doc.id) !== doc.raw
        ? publicationFlags(doc.kind, this.fields, this.project?.respectsLockedDrafts).unpublished
        : doc.unpublished
    return !!hidden
  }
  previewURL(doc: Entry, isNovel?: boolean) {
    const v = this.preview
    if (doc.kind === 'work')
      return (
        v.url +
        (previewRoutes(doc)[v.mode] || previewRoutes(doc).全文) +
        '?studio-chapter=' +
        v.chapter +
        (v.mode === '全文' && v.chapter ? '#chapter-' + v.chapter : '')
      )
    const author = locked(doc.kind) && v.mode === '全文' && v.testReader !== doc.id && v.author
    const fiction =
      isNovel ??
      (!locked(doc.kind) &&
        doc === this.current &&
        this.project?.schema.includes('小說') &&
        !!this.fields.novel)
    if (fiction && v.mode === '分類') return v.url + '/categories/fiction/'
    const suffix =
      fiction && v.mode === '全文'
        ? '?studio-chapter=' + v.chapter + (v.chapter ? '#chapter-' + v.chapter : '')
        : ''
    return (
      v.url + (author ? author + pageURL(doc) : previewRoutes(doc)[v.mode] || pageURL(doc)) + suffix
    )
  }
  private syncReader(open = false) {
    if (!this.detached) return
    const v = this.preview,
      doc = this.current
    const excluded = doc && this.excludedFromPreview(doc)
    const url = doc && v.url && !excluded ? this.previewURL(doc) : ''
    const key = url ? JSON.stringify([url, v.reader, v.revision]) : ''
    if (key === this.readerKey && !open) return
    this.readerKey = key
    void api('reader', url ? { action: open ? 'open' : 'sync', url } : { action: 'suspend' }).catch(
      (err) => {
        if (this.readerKey !== key || !this.detached) return
        this.detached = false
        void api('reader', { action: 'close' })
        this.notice(err)
      },
    )
  }
  toggleReader() {
    if (this.detached) {
      void api('reader', { action: 'close' })
      this.detached = false
    } else if (this.preview.url && this.current) {
      this.detached = true
      this.syncReader(true)
    }
    this.update()
  }
  template = ''
  git?: GitInfo
  deployment?: Results['trackedDeployment']
  access?: Results['gitAccess']
  accessAt=0
  private lastNotification=''
  gitGuide?: { target: 'access'|'scope'; remote:string }
  private accessRequest = 0
  async checkAccess(useHelper?:string) {
    const project = this.project
    if (!project?.git || !this.editable || window.studio.practice) return
    const id = ++this.accessRequest
    this.access = undefined
    this.update()
    const report = useHelper ? await api('useGhHelper',{root:project.root,expected:useHelper}) : await api('gitAccess', null)
    if (this.project !== project || id !== this.accessRequest) return
    this.access = report
    this.accessAt=Date.now()
    if(['behind','changed','diverged'].includes(report.relation)&&report.tip&&report.tip!==this.lastNotification&&this.view!=='home'&&this.view!=='git'){
      this.lastNotification=report.tip
      this.notice(tr('遠端 main 有更新，可在 Git 同步中心查看差異或拉取。'))
    }
    this.update()
    return report
  }
  gitOutput = ''
  note = ''
  comparing = ''
  building = false
  log = ''
  preview = {
    chapter: 0,
    author: '',
    testReader: '',
    width: 3,
    customWidth: 1024,
    mode: '全文',
    reader: 0,
    failed: false,
    success: '',
    url: '',
    busy: false,
    status: '尚未啟動',
    auto: false,
    draft: true,
    writing: false,
    revision: 0,
  }
  private nextPreview = 0
  private memory?: number
  private delay?: number
  private timer?: number
  private uid = 0
  private listeners = new Set<() => void>()
  observe = (f: () => void) => {
    this.listeners.add(f)
    return () => {
      this.listeners.delete(f)
    }
  }
  version = () => this.uid
  update() {
    this.syncReader()
    const { accent, face, tracking, measure } = this.prefs.layout
    const body = document.body
    if (body.dataset.accent !== accent) body.dataset.accent = accent
    if (body.dataset.face !== face) body.dataset.face = face
    const family = this.prefs.layout.family
    if (family)
      body.style.setProperty(
        '--author-family',
        JSON.stringify(family) + ', var(--paper-face, monospace)',
      )
    else body.style.removeProperty('--author-family')
    body.toggleAttribute('data-author-family', !!family)
    paintStudio(this.prefs.layout.colors, this.prefs.light)
    body.style.setProperty('--paper-tracking', tracking / 100 + 'em')
    body.style.setProperty('--paper-width', measure ? measure * this.prefs.font + 'px' : '100%')
    document.documentElement.style.setProperty('--author-size', this.prefs.font + 'px')
    document.documentElement.style.setProperty('--author-lines', String(this.prefs.spacing))
    this.uid++
    for (const fn of this.listeners) fn()
  }
  get current() {
    return this.tabs.find((d) => d.id === this.focus)
  }
  get editable() {
    return !!this.project?.trusted && this.project.writable
  }
  get articles() {
    return this.entries.filter((e) => article(e.kind))
  }
  get pending() {
    return this.tabs.filter((d) => d.raw !== this.base.get(d.id))
  }
  get fields(): Fields {
    const d = this.current
    if (!d || d.kind === 'code') return {}
    try {
      return parseYAML(d.kind === 'data' ? d.raw : split(d.raw).yaml).fields
    } catch {
      return {}
    }
  }
  notice = (msg: unknown) => {
    this.note = String(msg instanceof Error ? msg.message : msg).replace(
      /^Error invoking remote method .*?Error: /,
      '',
    )
    this.update()
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => {
      this.note = ''
      this.update()
    }, 6000)
  }
  blockMode: import('../shared/blocks').Block = 'code'
  block(mode: import('../shared/blocks').Block) {
    this.blockMode = mode
    this.show('block')
  }
  assetTarget = ''
  trashTarget = ''
  forgetRecent(id?: string) {
    this.prefs.recent = id ? this.prefs.recent.filter((x) => x !== id) : []
    this.persist()
  }
  pinned(d: Entry) {
    const t = this.tabs.find((t) => t.id === d.id)
    if (t && article(t.kind))
      try {
        return parseYAML(split(t.raw).yaml).fields.pinned === true
      } catch {}
    return !!d.pinned
  }
  async togglePin(d: Entry) {
    if (!this.editable || !article(d.kind) || d.kind === 'private-page' || d.kind === 'work') return
    const had = this.pinned(d)
    await this.open(d.path)
    if (this.current?.id !== d.id || this.current.error || this.conflict.has(d.id))
      return this.notice('請先解決原稿問題')
    const dirty = this.pending.includes(this.current)
    this.attrs({ pinned: had ? undefined : true })
    if (dirty) return this.notice('已調整首頁釘選，請與原稿一起儲存')
    await this.write()
  }
  async articleKey(doc: Entry, key: string) {
    if (!this.editable || !article(doc.kind) || doc.kind === 'private-page' || this.sheet) return
    if (key === 'Delete') {
      this.library = libraryFilters()
      this.go('list', 'all', true)
      this.trashTarget = doc.path
      this.update()
    } else if (key === 'F2') {
      const from = this.view !== 'edit' || this.focus !== doc.id
      await this.open(doc.path)
      this.returnOnCancel = from
      if (this.current?.id !== doc.id || this.view !== 'edit') return
      this.show('rename')
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#moveSlug')?.select())
    }
  }
  showAsset(path: string, name: string) {
    if (this.current?.path !== path) return
    this.go('assets')
    this.assetTarget = name
    this.update()
  }
  publishingAs?: 'work' | 'post' | 'draft' | 'locked-draft' | 'locked'
  show(name: Sheet, publication?: 'work' | 'post' | 'draft' | 'locked-draft' | 'locked') {
    if (name !== 'compose') this.designStart = false
    if (!name) this.endOverlay()
    if (!name && this.returnOnCancel) {
      this.returnOnCancel = false
      this.sheet = ''
      this.back()
      return
    }
    this.publishingAs = publication
    if (name) this.note = ''
    if (name) this.drawer = false
    this.sheet = name
    this.update()
  }
  private endOverlay() {
    if (!this.overlay) return
    const { id, focus, fresh } = this.overlay
    this.overlay = undefined
    if (this.focus === id) this.focus = focus
    if (fresh && !this.pending.some((t) => t.id === id)) {
      this.tabs = this.tabs.filter((t) => t.id !== id)
      this.base.delete(id)
    }
  }
  go(v: View, filter = 'all', batch = false) {
    this.endOverlay()
    if(v!=='git') this.gitGuide=undefined
    const old = this.view + '|' + this.filter + '|' + this.batchMode,
      newKey = v + '|' + filter + '|' + batch
    if (old !== newKey || (v === 'edit' && this.focus !== this.routeId)) {
      const pane = document.querySelector<HTMLElement>('#stage .page')
      if (pane) this.pageState.set('scroll' + old, pane.scrollTop)
      if (!this.returning) {
        this.trail.push({ v: this.view, filter: this.filter, batch: this.batchMode, id: this.routeId })
        if (this.trail.length > 80) this.trail.shift()
      }
      if (v !== 'edit')
        requestAnimationFrame(() => {
          const box = document.querySelector<HTMLElement>('#stage .page')
          if (!box || this.view !== v || this.filter !== filter) return
          const scroll =
            v === 'settings' && filter === 'cloud'
              ? 0
              : Number(this.pageState.get('scroll' + newKey) || 0)
          box.scrollTop = scroll
          if (box.scrollTop >= scroll - 1) return
          // A shelf, history or search can populate after the first paint.
          const observer = new MutationObserver(() => {
            if (this.view !== v || this.filter !== filter || !box.isConnected) {
              stop()
              return
            }
            box.scrollTop = scroll
            if (box.scrollTop >= scroll - 1) stop()
          })
          const stop = () => {
            observer.disconnect()
            for (const event of ['wheel', 'pointerdown', 'keydown'])
              box.removeEventListener(event, stop, true)
          }
          observer.observe(box, { childList: true, subtree: true })
          for (const event of ['wheel', 'pointerdown', 'keydown'])
            box.addEventListener(event, stop, true)
          setTimeout(stop, 2500)
        })
    }
    this.routeId = this.focus
    this.returnOnCancel = false
    this.returning = false
    this.trashTarget = ''
    this.assetTarget = ''
    this.batchMode = v === 'list' && this.editable && batch
    if (v !== 'edit') this.writingFocus = false
    this.drawer = false
    this.sheet = ''
    this.view = v
    this.filter = filter
    this.update()
  }
  async connect(root: string, trust: boolean) {
    this.closing?.abort()
    this.switching = true
    try {
      await this.waitForWrites()
      await this.saveEditorPlaces()
      await this.finishPreferences()
      await this.attach(root, trust)
    } finally {
      this.switching = false
    }
  }
  private async attach(root: string, trust: boolean) {
    if (this.pending.length) await this.flush()
    clearTimeout(this.memory)
    clearTimeout(this.delay)
    this.nextPreview++
    const project = await api('attach', { root, trust })
    this.detached = false
    this.planHistory = new PlanHistory()
    this.planRequest = undefined
    this.boardFocus = ''
    this.openRequestedCard = ''
    this.tabs = []
    this.focus = ''
    this.base.clear()
    this.conflict.clear()
    clearEditors()
    this.editorPlaces = new EditorPlaces()
    this.gitGuide = undefined
    this.deployment = undefined
    this.git = undefined
    this.access = undefined
    this.gitOutput = ''
    this.cancelCloudTimer()
    this.library = libraryFilters()
    this.fullText = ''
    this.source = sourceState()
    this.pageState.clear()
    this.trail = []
    this.selected = ''
    this.returning = true
    this.closedTabs = []
    this.project = project
    this.retries = 0
    this.stateLink = project.sync
    this.log = ''
    this.entries = project.entries
    this.moduleVersion = ''
    this.draftModules = undefined
    this.diskModules = resolveModules()
    this.aboutFields = {}
    this.aboutVersion = ''
    this.diskIdentity = undefined
    await Promise.all([this.loadModules(), this.loadProfile(), this.loadSiteBase()])
    this.prefs = {
      ...defaults(),
      ...project.preferences,
      layout: readLayout(project.preferences.layout),
      layouts: readLayouts(project.preferences.layouts),
      retention: retentionDays(project.preferences.retention),
      autosave: autosaveConfig(project.preferences.autosave),
    }
    this.prefs.recent = this.prefs.recent.filter((id) =>
      keepRecent(this.entries.find((e) => e.id === id)?.path),
    )
    this.held.clear()
    this.manualIssues.clear()
    this.autoResult = { skips: [] }
    reconnect(this.prefs.cards, this.entries, this.prefs.pins, this.prefs.dismissed)
    Object.assign(this.preview, {
      chapter: 0,
      author: '',
      testReader: '',
      url: '',
      mode: '全文',
      writing: false,
      reader: 0,
      failed: false,
      success: '',
      auto: false,
      busy: false,
      status: '尚未啟動',
    })
    const byId = new Map(this.entries.map((e) => [e.id, e]))
    const toOpen = new Set([
      ...this.prefs.open.map((id) => byId.get(id)?.path),
      ...project.buffers.map((p) => p.path),
    ])
    for (const path of toOpen) {
      if (!path || !this.entries.some((e) => e.path === path)) continue
      const file = await api('read', path),
        saved = project.buffers.find((p) => p.path === path)
      this.base.set(file.id, file.raw)
      if (saved && saved.raw !== file.raw) {
        if (saved.version !== file.version) {
          this.conflict.add(file.id)
          file.version = saved.version
          if (saved.original !== undefined) this.base.set(file.id, saved.original)
          else this.base.delete(file.id)
        }
        this.held.add(file.id)
        file.raw = saved.raw
      }
      if (file.error && !this.prefs.rawTabs.includes(file.id)) this.prefs.rawTabs.push(file.id)
      this.tabs.push(file)
    }
    project.buffers = project.buffers.filter((p) => !this.entries.some((e) => e.path === p.path))
    this.focus = this.tabs.find((d) => d.id === this.prefs.activeId)?.id || this.tabs.at(-1)?.id || ''
    document.body.classList.toggle('light', this.prefs.light)
    const resume = this.editable && await this.editorPlaces.load(
      this.prefs.editorResume, this.tabs, this.pending, this.conflict,
    )
    this.go(resume && resume.id === this.focus ? 'edit' : 'home')
    if (project.unavailableBackups.length)
      this.notice('有舊版備份無法讀取，已保留在版本紀錄。本機原稿仍可編輯。')
    else if (this.pending.length) this.notice('已找回 ' + this.pending.length + ' 篇未儲存內容')
    else if (this.editable && !this.note && this.prefs.articleReviews) {
      const due = reviewQueue(this.entries, this.prefs.articleReviews).filter((item) => item.due).length
      if (due)
        this.notice(isEnglish() ? 'Reviews due in the article library · ' + due : '文章庫有 ' + due + ' 篇文章到期，請開啟「文章複查」。')
    }
    if (project.buffers.some((p) => !this.entries.some((e) => e.path === p.path)))
      this.notice('有原稿在磁碟上消失，可至版本紀錄找回未存稿')
    if (this.editable && project.sync.config && !project.sync.blocked)
      void this.sync().catch(this.notice)
    if (this.editable && project.git) void this.checkOnOpen(project).catch(this.notice)
  }
  private async checkOnOpen(project: Project) {
    if (!(await this.gitAction('status')) || this.project !== project || window.studio.practice) return
    const access = await this.checkAccess()
    if (!access || this.project !== project || this.switching || this.closing || !this.editable) return
    if (!this.git?.remote || this.git.branch !== 'main' || this.git.rebasing || this.git.inProgress)
      return
    if (access.read !== 'ok') {
      if (!this.note)
        this.notice(tr('暫時無法檢查遠端。可繼續編輯，稍後再到 Git 同步中心拉取。'))
      return
    }
    if (!['changed','behind','diverged'].includes(access.relation) || access.head !== this.git.head || access.remote !== this.git.remote) return
    const update = { head: access.head, remote: access.remote, dirty: !!this.git.changes.length }
    // A slow network response must not interrupt writing or another dialog.
    if (
      this.view !== 'home' ||
      this.sheet ||
      document.querySelector('dialog[open]') ||
      hasComposition() ||
      isComposing()
    ) {
      this.notice(tr('遠端 main 有更新，可在 Git 同步中心查看差異或拉取。'))
      return
    }
    if (update.dirty || this.pending.length || project.buffers.length) {
      this.notice(tr('遠端 main 有更新。可到 Git 同步中心查看差異，處理未存稿和本機變更後再拉取。'))
      return
    }
    await this.gitAction('pull', undefined, undefined, update)
  }
  async refresh() {
    if (this.log && !this.building) this.log = '檔案已重新讀取，請重新建置以確認最新版本。'
    const workspace = this.project,
      entries = await api('index', null)
    if (workspace !== this.project) return
    this.entries = entries
    await Promise.all([this.loadModules(), this.loadProfile()])
    if (workspace !== this.project || this.entries !== entries) return
    if (reconnect(this.prefs.cards, this.entries, this.prefs.pins, this.prefs.dismissed)) this.persist()
    for (const tab of [...this.tabs]) {
      const found = this.entries.find((e) => e.id === tab.id)
      if (!found || found.version !== tab.version) {
        if (!found || this.pending.includes(tab)) this.conflict.add(tab.id)
        else {
          const open = await api('read', found.path)
          if (workspace !== this.project || this.entries !== entries) return
          if (this.pending.includes(tab)) {
            this.conflict.add(tab.id)
            continue
          }
          this.conflict.delete(tab.id)
          Object.assign(tab, open)
          this.base.set(tab.id, open.raw)
        }
      } else {
        if (!this.base.has(tab.id)) {
          const prior = await api('read', found.path)
          if (workspace !== this.project || this.entries !== entries) return
          if (prior.version !== tab.version) {
            this.conflict.add(tab.id)
            continue
          }
          this.base.set(tab.id, prior.raw)
        }
        Object.assign(tab, found)
        this.conflict.delete(tab.id)
      }
    }
    // The book reader refreshes explicitly. A delayed watcher event for its own
    // catalogue save must not invalidate an in-flight Astro preview.
    if (this.view !== 'collections') this.schedule()
    this.update()
  }
  private preferencesWrite?: Promise<void>
  private async loadSiteBase() {
    this.siteBase = '/'
    const path = 'src/lib/services.json'
    if (!this.entries.some((entry) => entry.path === path)) return
    try {
      const { base } = JSON.parse((await api('read', path)).raw)
      if (typeof base === 'string' && /^\/(?:[\w-]+\/)*$/.test(base)) this.siteBase = base
    } catch {
      // Legacy and partially configured sites use the root route.
    }
  }
  private async saveEditorPlaces() {
    if (!this.editable || this.overlay) return
    const active = this.view === 'edit' ? this.focus : ''
    this.prefs.editorResume = await this.editorPlaces.save(
      this.tabs, active, this.pending, this.conflict,
    )
    this.prefs.open = this.tabs.map((doc) => doc.id)
    this.prefs.activeId = this.focus
    void this.savePreferences().catch(this.notice)
  }
  async finishPreferences() {
    // Each request contains the entire local settings snapshot. Retry the
    // newest failed write once before switching, syncing, or leaving.
    while (this.preferencesWrite) {
      const latest: Promise<void> = this.preferencesWrite
      try {
        await latest
      } catch {
        if (this.preferencesWrite === latest) await this.savePreferences()
      }
    }
  }
  persist() {
    this.closing?.abort()
    this.prefs.open = this.tabs.map((t) => t.id)
    this.prefs.activeId = this.focus
    this.prefs.rawTabs = this.prefs.rawTabs.filter((id) => this.prefs.open.includes(id))
    void this.savePreferences().catch(this.notice)
    this.update()
  }
  private savePreferences() {
    const project = this.project
    const writing: Promise<void> = api('preferences', this.prefs).then((status) => {
      if (this.preferencesWrite !== writing) return
      this.preferencesWrite = undefined
      if (project !== this.project || !status) return
      this.stateLink = status
      if (status.pending && !this.syncing) this.queueCloud()
      this.update()
    })
    this.preferencesWrite = writing
    return writing
  }
  async flush() {
    clearTimeout(this.memory)
    if (!this.editable) return
    const pending = this.pending
    await api(
      'backup',
      pending.map((d) => ({ ...patch(d), original: this.base.get(d.id) })),
    )
  }
  async lockSticky(entry: Opened, id: string, password: string) {
    await this.waitForWrites()
    if (this.current !== entry || this.conflict.has(entry.id)) throw Error('看板已變動，請重開')
    const snapshot = patch(entry)
    const result = await api('stickyLock', { patch: snapshot, id, password })
    if (this.current !== entry || entry.raw !== snapshot.raw) throw Error('操作中看板已變更，請先比對')
    const saved = await api('read', entry.path)
    Object.assign(entry, saved)
    this.base.set(entry.id, saved.raw)
    this.held.delete(entry.id)
    this.conflict.delete(entry.id)
    this.pageState.delete('stickiesId')
    await this.flush()
    await this.refresh()
    await this.open(result.path)
  }
  async unlockSticky() {
    const doc = this.current
    const board = this.entries.find((t) => t.path === 'source/stickies/stickies.yml')
    if (!doc || !board || this.pending.some((t) => t.id === doc.id || t.id === board.id))
      throw Error('請先儲存便利貼和看板')
    if (
      !(await askStudio(
        '移除這張便利貼的閱讀密碼，放回看板的「暫存」。正文會以明文保存在本機，須另行選擇公開。',
        'unlock',
        doc.title,
      ))
    )
      return
    if (doc !== this.current || this.pending.some((t) => t.id === doc.id || t.id === board.id)) return
    const id = await api('stickyUnlock', { patch: patch(doc), boardVersion: board.version })
    this.pageState.set('stickiesId', id)
    this.pageState.set('stickyScope', 'draft')
    this.pageState.set('stickySearch', '')
    await this.close(doc.id)
    await this.refresh()
    await this.stickies()
  }
  async stickies() {
    const path = 'source/stickies/stickies.yml'
    if (!this.entries.some((e) => e.path === path)) {
      this.show('')
      this.notice('這份 Blog 還沒有便利貼，請更新 Blog 原始碼後再試。')
      return
    }
    try {
      await this.open(path)
      if (this.current?.path === path) {
        this.preview.mode = '全文'
        this.update()
        requestAnimationFrame(() => document.getElementById('stickyBody')?.focus())
      }
    } catch (err) {
      this.notice(err)
    }
  }
  // A transient form never navigates to the source editor on cancel.
  private overlay?: { focus: string; id: string; fresh: boolean }
  async open(path: string, form?: 'fields' | 'compose' | 'attributes', stillHere?: () => boolean) {
    const origin = this.view,
      originalFocus = this.focus
    const fresh = !this.tabs.some((t) => t.path === path)
    let doc = this.tabs.find((t) => t.path === path)
    if (!doc) {
      const project = this.project
      const loaded = await api('read', path)
      if (project !== this.project || (stillHere && !stillHere())) return
      doc = this.tabs.find((t) => t.id === loaded.id)
      if (!doc) {
        doc = loaded
        this.base.set(doc.id, doc.raw)
        this.tabs.push(doc)
      }
    }
    if (form && origin !== 'edit') {
      if (this.view !== origin || this.focus !== originalFocus || this.overlay) return
      this.overlay = { focus: this.focus, id: doc.id, fresh }
      this.focus = doc.id
      this.show(form)
      return
    }
    if (this.focus !== doc.id) {
      this.preview.chapter = 0
      this.preview.testReader = ''
      if (locked(doc.kind)) this.preview.mode = '全文'
    }
    if (!Object.hasOwn(previewRoutes(doc), this.preview.mode)) this.preview.mode = '全文'
    this.focus = doc.id
    if (doc.kind === 'work') this.preview.mode = '全文'
    if (doc.error) this.raw = true
    if (keepRecent(path))
      this.prefs.recent = [doc.id, ...this.prefs.recent.filter((id) => id !== doc!.id)].slice(0, 30)
    this.persist()
    this.go('edit')
    if (form) this.show(form)
  }
  async locateOnMap(doc: Entry) {
    await this.open(doc.path)
    if (this.current?.id !== doc.id) return
    this.writingFocus = false
    this.preview.mode = '文章星圖'
    this.showPreview = true
    this.preview.reader++
    if (doc.unpublished && !this.preview.draft) {
      this.preview.draft = true
      this.preview.url = ''
      this.schedule()
    }
    this.update()
    if (this.editable && !this.preview.url && !this.preview.busy) await this.runPreview()
  }
  private closedTabs: string[] = []
  async reopen() {
    const project = this.project
    while (this.closedTabs.length) {
      const id = this.closedTabs.pop()!
      if (this.tabs.some((d) => d.id === id)) continue
      const file = this.entries.find((d) => d.id === id)
      if (!file) continue
      try {
        await this.open(file.path)
      } catch (error) {
        if (this.project === project) {
          this.closedTabs.unshift(id)
          this.notice(error)
        }
      }
      return
    }
    this.notice('沒有可重新開啟的分頁')
  }
  async close(id: string) {
    if (this.saving) await this.waitForWrites()
    const tab = this.tabs.find((d) => d.id === id)
    if (!tab) return
    const dirty = this.pending.includes(tab)
    if (dirty) {
      const raw = tab.raw
      const choice = await askToClose(tab.title)
      if (choice === 'cancel' || !this.tabs.includes(tab) || tab.raw !== raw) return
      if (choice === 'save') {
        // The tab being closed can be in the background. A failed save,
        // conflict or further edit must leave it open.
        await this.write(false, tab)
        if (!this.tabs.includes(tab) || this.pending.includes(tab)) return
      }
    }
    this.closedTabs = [...this.closedTabs.filter((t) => t !== id).slice(-19), id]
    this.tabs = this.tabs.filter((d) => d.id !== id)
    this.held.delete(id)
    this.manualIssues.delete(id)
    this.autoResult.skips = this.autoResult.skips.filter((item) => item.path !== tab.path)
    if (!this.pending.length) this.autoResult.error = undefined
    this.base.delete(id)
    this.conflict.delete(id)
    if (dirty) this.schedule()
    await this.flush()
    if (this.focus === id) {
      const next = this.tabs.at(-1)
      if (this.view !== 'edit') {
        this.focus = next?.id || ''
        this.routeId = this.focus
      } else if (next) await this.open(next.path)
      else {
        this.focus = ''
        this.go('home')
      }
    }
    this.persist()
  }
  change(raw: string) {
    if (!this.editable || !this.current) return
    if (this.current.raw === raw) return
    this.held.delete(this.current.id)
    if (raw === this.base.get(this.current.id)) this.manualIssues.delete(this.current.id)
    this.closing?.abort()
    this.current.raw = raw
    if (this.current.kind === 'code') this.source.revision++
    this.edits++
    if (this.log && !this.building) this.log = '編輯內容已變更，請儲存後重新檢查最新版本。'
    this.schedule()
    this.update()
    clearTimeout(this.memory)
    this.memory = window.setTimeout(() => void this.flush().catch(this.notice), 350)
  }
  formEdit(value: string) {
    const doc = this.current
    if (!doc || !this.editable) return
    if (this.overlay) {
      this.overlay = undefined
      // Mount CodeMirror with the unchanged buffer so applying the form is one undoable edit.
      flushSync(() => this.go('edit'))
    }
    if (!applyFormEdit(doc.raw, value, this.raw)) this.change(value)
  }
  type(value: string, header?: string) {
    const d = this.current
    if (!d) return
    if (header !== undefined) this.change(header + split(d.raw).body)
    else
      this.change(
        this.raw
          ? value.replace(/\r?\n/g, d.raw.includes('\r\n') ? '\r\n' : '\n')
          : bodyEdit(d.raw, value),
      )
  }
  attrs(fields: Fields) {
    const d = this.current!
    this.formEdit(updateFields(d.raw, fields))
    this.show('')
  }
  manualIssues = new Map<string, string>()
  private saving?: Promise<void>
  get changingWorkspace() {
    return this.switching || !!this.closing
  }
  private switching = false
  private held = new Set<string>()
  autoResult: { time?: string; error?: string; skips: Skip[] } = { skips: [] }
  autoBusy = false
  holdAutowrite(id: string) {
    this.held.add(id)
  }
  async waitForWrites() {
    if (this.saving) await this.saving
  }
  private async applySave(edits: Patch[], entries: Entry[]) {
    // Keep an open page's unsaved body when saving just its companion YAML.
    for (const page of entries) {
      if (!page.stampedFrom || !page.updated) continue
      const tab = this.tabs.find((t) => t.id === page.id)
      const base = this.base.get(page.id)
      if (!tab || !base || tab.version !== page.stampedFrom || this.conflict.has(page.id)) continue
      try {
        const saved = stamped(base, page.updated)
        tab.raw = tab.raw === base ? saved : stamped(tab.raw, page.updated)
        this.base.set(page.id, saved)
        Object.assign(tab, page)
      } catch {
        this.conflict.add(page.id)
      }
    }
    this.entries = entries
    for (const p of edits) {
      if (p.path === this.aboutPath) {
        try {
          this.aboutFields = parseYAML(split(p.raw).yaml).fields
          this.aboutVersion = entries.find((e) => e.path === this.aboutPath)?.version || ''
        } catch {
          /* keep last valid profile */
        }
      }
      if (p.path === custom) {
        try {
          this.readAppearance(p.raw)
          this.moduleVersion = entries.find((e) => e.path === custom)?.version || ''
          this.draftModules = undefined
        } catch {
          /* Keep last valid config */
        }
      }
      const e = this.entries.find((x) => x.path === p.path)!
      const tab = this.tabs.find((t) => t.id === e.id)
      const saved =
        e.updated && (article(e.kind) || e.kind === 'page') && e.kind !== 'private-page'
          ? stamped(p.raw, e.updated)
          : p.raw
      if (tab) {
        if (tab.raw === p.raw) tab.raw = saved
        else if (saved !== p.raw && e.updated) {
          // A second keystroke may arrive while the save request is in flight.
          try {
            tab.raw = stamped(tab.raw, e.updated)
          } catch {
            /* keep partially typed YAML */
          }
        }
        // Retain the old version until refresh loads the rewritten document.
        // New keystrokes during the save are protected by refresh's conflict check.
        if (!e.relinked) Object.assign(tab, e)
      }
      this.held.delete(e.id)
      this.manualIssues.delete(e.id)
      this.base.set(e.id, saved)
    }

    this.autoResult.skips = this.autoResult.skips.filter((x) => !edits.some((p) => p.path === x.path))
    if (!this.pending.length) this.autoResult.error = undefined
    if (entries.some((e) => e.relinked)) await this.refresh()
    this.update()
  }
  async autosave() {
    const config = this.prefs.autosave
    if (
      !config.enabled ||
      !this.editable ||
      this.switching ||
      this.saving ||
      this.sheet ||
      this.building
    )
      return
    const docs = this.pending.filter((t) => inScope(config.scope, t.kind))
    if (!docs.length) return
    const project = this.project
    const skips: Skip[] = []
    const edits: Patch[] = []
    for (const d of docs) {
      const message = this.conflict.has(d.id)
        ? '磁碟上的原稿已變更，請比較後手動儲存'
        : this.held.has(d.id)
          ? '復原或合併後請先核對原稿，再手動儲存或繼續編輯'
          : d === this.current && (isComposing() || hasComposition())
            ? '正在組字，稍後重試'
            : ''
      if (message) skips.push({ path: d.path, message })
      else edits.push(patch(d))
    }
    this.autoResult = { time: this.autoResult.time, skips }
    if (!edits.length) {
      this.update()
      return
    }
    this.autoBusy = true
    this.update()
    const task = (async () => {
      const result = await api('autosave', edits)
      if (this.project !== project) return
      for (const issue of result.skipped) {
        const doc = docs.find((d) => d.path === issue.path)
        if (issue.conflict && doc) this.conflict.add(doc.id)
      }
      this.autoResult.skips = [...skips, ...result.skipped]
      if (result.entries) {
        await this.applySave(
          edits.filter((p) => result.saved.includes(p.path)),
          result.entries,
        )
        this.autoResult.time = new Date().toLocaleTimeString('zh-TW', { hour12: false })
        await this.flush()
      }
    })()
    this.saving = task
    try {
      await task
    } catch (e) {
      this.autoResult.error = String((e as Error).message)
        .split('Error: ')
        .at(-1)!
    } finally {
      this.autoBusy = false
      this.saving = undefined
      this.update()
    }
  }
  async write(all = false, target = this.current) {
    if (this.saving) await this.saving.catch(() => {})
    if (this.switching || !this.editable || this.saving) return
    const selected = all ? this.pending : this.pending.filter((e) => e === target)
    if (!selected.length) {
      this.notice('沒有尚未儲存的變更')
      return
    }
    const blocked = selected.find((e) => this.conflict.has(e.id))
    if (blocked) {
      await this.open(blocked.path)
      this.show('conflict')
      return
    }
    const edits = selected.map(patch)
    const task = (async () => {
      await this.flush()
      const result = await api('save', edits)
      await this.applySave(edits, result)
      await this.flush()
      const count = result.filter((e) => e.relinked).length
      this.notice(
        '已儲存到 Blog · ' +
          edits.length +
          ' 份文件' +
          (count ? ' · 自動更新引用 ' + count + ' 份' : ''),
      )
    })()
    this.saving = task
    try {
      await task
    } catch (error) {
      this.notice(error)
      for (const doc of selected)
        if (this.pending.includes(doc)) this.manualIssues.set(doc.id, this.note)
      this.update()
    } finally {
      this.saving = undefined
    }
  }
  planHistory = new PlanHistory()
  planRequest?: PlanRequest
  boardFocus = ''
  openRequestedCard = ''
  addPlan(c: Card) {
    this.planHistory.change(this.prefs, c.id, () => this.prefs.cards.push(c))
    this.boardFocus = c.id
    this.persist()
    this.go('board')
  }
  planFor(doc: Entry) {
    const existing = this.prefs.cards.find((c) => c.articleId === doc.id)
    if (existing) {
      this.boardFocus = existing.id
      this.go('board')
      return
    }
    this.addPlan({
      id: crypto.randomUUID(),
      title: doc.title,
      articleId: doc.id,
      stage: 1,
      target: 0,
      date: '',
      notes: '',
    })
  }
  async create(input: Input['create']) {
    const req = this.planRequest,
      project = this.project
    if (
      req &&
      !same(
        req.base,
        this.prefs.cards.find((c) => c.id === req.base.id),
      )
    )
      throw Error('計畫卡已變更，請回到看板確認')
    if (req && input.kind !== 'draft' && input.kind !== 'locked-draft')
      throw Error('從計畫建立的原稿需先存為草稿')
    const next = await api('create', input)
    if (project !== this.project) return
    if (req) {
      this.planRequest = undefined
      try {
        editPlan(
          this.prefs,
          this.planHistory,
          req.base,
          { ...req.pending, articleId: next.id },
          req.destination,
          true,
        )
        this.boardFocus = req.base.id
        this.persist()
      } catch {
        this.notice('草稿已建立。原計畫剛有更新，請從調整計畫連結這份草稿。')
      }
    }
    await this.refresh()
    await this.open(next.path)
  }
  reservation?: import('../shared/reservations').Slot
  continueSeries = ''
  newDoc(
    template = '',
    series = '',
    plan?: PlanRequest,
    reservation?: import('../shared/reservations').Slot,
  ) {
    this.reservation = reservation
    this.continueSeries = series
    this.template = template
    this.planRequest = plan
    this.show('new')
  }
  async move(
    kind: Input['move']['kind'],
    slug: string,
    date: string,
    fingerprint: string,
    password?: string,
    disclose = false,
  ) {
    const d = this.current!
    if (this.conflict.has(d.id)) throw Error('請先處理檔案衝突')
    const inPlace = articlePath(kind, slug, date, this.fields) === d.path
    if (
      !(await askStudio(
        inPlace
          ? '儲存新的發布時間及本篇未存變更。'
          : (locked(d.kind) && !locked(kind)
              ? kind === 'draft'
                ? '將移除密碼，保留在草稿區。'
                : '公開後讀者將可以直接閱讀全文和圖片。'
              : locked(kind)
                ? '閱讀密碼和單篇圖片會隨文章移動。'
                : '原稿和單篇圖片將一起移動。') + '會一併更新可辨識的站內引用，舊網址不會自動轉址。',
        inPlace
          ? 'date'
          : locked(d.kind) && !locked(kind)
            ? 'unlock'
            : d.unpublished && (kind === 'post' || kind === 'locked')
              ? 'publish'
              : 'move',
        d.path + '\n' + articlePath(kind, slug, date, this.fields),
      ))
    )
      return
    const confirmed = patch(d)
    await this.flush()
    if (
      d !== this.current ||
      d.path !== confirmed.path ||
      d.raw !== confirmed.raw ||
      d.version !== confirmed.version ||
      this.conflict.has(d.id)
    )
      throw Error('原稿已變更，請再次確認移動')
    const changed = await api('move', {
      patch: confirmed,
      kind,
      slug,
      date,
      fingerprint,
      password,
      disclose,
    })
    this.returnOnCancel = false
    Object.assign(d, changed)
    this.base.set(d.id, d.raw)
    await this.flush()
    await this.refresh()
    await this.open(changed.path)
  }
  async imageBytes(file: File) {
    if (file.size > 24 * 1024 * 1024) throw Error('圖片上限為 24 MB')
    try {
      const bitmap = await createImageBitmap(file)
      bitmap.close()
    } catch {
      throw Error('無法解碼圖片，請確認原檔完整')
    }
    return new Uint8Array(await file.arrayBuffer())
  }
  async decodeImages(files: File[], active: () => boolean) {
    validateBatch(files)
    const pending: Uint8Array<ArrayBuffer>[] = []
    for (const [index, f] of files.entries()) {
      try {
        pending.push(await this.imageBytes(f))
      } catch (e) {
        throw Error('第 ' + (index + 1) + ' 張圖 · ' + (e as Error).message)
      }
      if (!active()) throw Error('原稿已切換，已取消匯入')
    }
    return pending
  }
  async images(files: File[], global = false, cover = false, active = () => true, directory?: string) {
    const doc = this.current
    if (!doc || !active()) throw Error('原稿已切換，已取消匯入')
    const { path, id } = doc
    const project = this.project
    const pending = await this.decodeImages(
      files,
      () => this.current === doc && doc.path === path && this.project === project && active(),
    )
    const result = await api('upload', { path, files: pending, owner: id, global, cover, directory })
    window.dispatchEvent(new Event('studio-assets'))
    return result
  }
  locate(message: string) {
    const match = / · (.+?)(?: 第 (\d+) 行)?$/.exec(message)
    if (!match || !this.entries.some((e) => e.path === match[1])) return
    return { path: match[1], line: Number(match[2] || 1) }
  }
  private edits = 0
  schedule() {
    const v = this.preview
    if (!v.auto) return
    clearTimeout(this.delay)
    this.nextPreview++
    v.failed = false
    v.status = v.busy ? '建置中 · 已排入最新修改' : '等待更新…'
    if (!v.busy) this.delay = window.setTimeout(() => void this.runPreview().catch(this.notice), 500)
  }
  async runPreview() {
    if (this.preview.busy || this.building) return
    clearTimeout(this.delay)
    const workspace = this.project
    const v = this.preview,
      rev = ++this.nextPreview
    Object.assign(v, { failed: false, busy: true, auto: true, status: '正在建置 Astro…' })
    this.update()
    try {
      const { url, author } = await api('preview', {
        patches: this.pending.map(patch),
        draft: v.draft,
        writing: v.writing,
      })
      if (workspace === this.project && rev === this.nextPreview)
        Object.assign(v, {
          url,
          author,
          status: '已更新',
          revision: rev,
          success: new Date().toLocaleTimeString('zh-TW', { hour12: false }),
        })
    } catch (err) {
      if (workspace === this.project && v.auto) v.url = ''
      if (workspace === this.project && rev === this.nextPreview) {
        v.failed = true
        v.status = String((err as Error).message)
          .split('Error: ')
          .at(-1)!
      }
    } finally {
      if (workspace === this.project) {
        v.busy = false
        if (rev !== this.nextPreview && v.auto) this.schedule()
        this.update()
      }
    }
  }
  async stop() {
    this.nextPreview++
    clearTimeout(this.delay)
    Object.assign(this.preview, {
      url: '',
      auto: false,
      failed: false,
      success: '',
      status: '預覽已停止',
    })
    this.update()
    await api('stop', null)
  }
  async check() {
    if (this.building) return
    if (this.pending.length) throw Error('請先儲存全部變更，再檢查正式輸出')
    this.building = true
    const edits = this.edits
    this.log = '正在隔離副本中執行 npm run build…'
    try {
      await this.stop()
      const result = await api('check', null)
      this.log = edits === this.edits ? result : '建置期間編輯內容已變更，請儲存後重新檢查最新版本。'
    } catch (e) {
      this.log = (e as Error).message.split('Error: ').at(-1)!
    } finally {
      this.building = false
      this.update()
    }
  }
  async gitAction(
    operation: Input['git']['operation'],
    files?: string[],
    message?: string,
    incoming?: Results['incoming'] | 'review',
  ) {
    const project = this.project
    const reset = operation === 'resetSoft' ? this.git?.resetTarget : undefined
    const readOnly = ['status', 'diff'].includes(operation)
    const target = operation === 'pull' || operation === 'push' ? this.git : undefined
    let confirmed = incoming === 'review' ? null : incoming
    let expectedTip: string | undefined
    let review: Results['pushReview'] | undefined
    let expectedScope:string|undefined, reviewedAccess:string|undefined, rebase=false
    let access: Results['gitAccess'] | undefined
    if (!readOnly) {
      if (this.pending.length && incoming !== 'review')
        throw Error('請先儲存全部文件，避免 Git 操作與未存稿衝突')
      if (operation === 'push') {
        access = await this.checkAccess()
        if (!access || project !== this.project || this.switching || this.closing) return false
        if (target?.remote !== access.remote || target.head !== access.head)
          throw Error(tr('本機提交或遠端已變更，請重新核對'))
        const { warning } = accessSummary(access)
        if (warning) throw Error(warning)
        review = await (await import('./PushReview')).reviewPush(this, access)
        if (!review?.approval) return false
      }
      const scope=operation==='commit'&&files?await api('commitScope',{files}):null
      expectedScope=scope?.stamp
      if(project!==this.project||this.switching||this.closing)return false
      const approval =
        operation === 'pull'
          ? await askPull(
              (project?.name || 'Blog') + ' · origin/main',
              this.git?.remote ?? '',
              !!confirmed,
              {
                expanded: incoming === 'review',
                repair: (to) => {
                  if (!project || this.project!==project || this.switching || this.closing || this.sheet || this.git?.remote!==target?.remote) return
                  if(to==='account'){
                    void import('./RepairLink').then(({openRepair})=>{if(this.project===project)return openRepair('account')}).catch(this.notice)
                    return
                  }
                  this.gitGuide=to==='git'?undefined:{target:to, remote:target?.remote??''}
                  if(this.view!=='git')this.go('git')
                  else this.update()
                  if(to==='git')requestAnimationFrame(()=>document.querySelector('.gitBar')?.scrollIntoView({block:'start'}))
                },
                blocked: !!this.pending.length || !!project?.buffers.length,
              },
            )
          : await askStudio(
              [
                {
                  resetSoft: tr('本機 main 退回第一個父提交。保留暫存和檔案，遠端不變。'),
                  push: tr('將 main 的提交推送到遠端。未提交的檔案不會送出。'),
                  commit: '建立一筆本機提交，之後可另外推送。',
                  fetch: '取得遠端最新紀錄。',
                  stash: '暫存目前的修改。',
                  pop: '套用最近一次暫存。',
                  continue: '繼續尚未完成的 rebase。',
                  abort: '取消這次 rebase，回到開始前的狀態。',
                  status: '',
                  diff: '',
                }[operation],
                reset ? reset.head.slice(0, 12) + ' → ' + reset.parent.slice(0, 12) : this.git?.remote,
                ...(operation === 'push' && target
                  ? [
                      'main · ' + target.head?.slice(0, 10),
                      review && (isEnglish() ? 'References checked in ' + review.articles + ' articles.' : '已檢查 ' + review.articles + ' 篇文章的引用。'),
                      access && accessSummary(access).confirmation,
                      target.tracked
                        ? tr('依本機追蹤紀錄，待推送提交') + ' · ' + target.ahead
                        : tr('尚無遠端追蹤紀錄，無法估算提交數。'),
                      ...(target.outgoing ?? []).map((c) => c.id + '  ' + c.title),
                      target.ahead > 10 && tr('僅列出最近 10 筆提交。'),
                    ]
                  : []),
                scope?.drafts&&(isEnglish()?'Includes draft files.':'包含一般草稿檔案。'),
                scope?.locked&&(isEnglish()?'Protected sources and assets. A password table change includes the whole file.':'含上鎖原稿或素材。密碼表若有變更，會納入整份檔案。'),
                scope?.stickyDrafts&&(isEnglish()?'Includes the entire board and sticky drafts.':'包含整份便利貼及其中的草稿。'),
                !!scope?.untracked.length&&((isEnglish()?'First commit for these paths':'首次納入這些路徑')+' ('+scope.untracked.length+')\n'+scope.untracked.join('\n')),
                reset?.subject,
                reset && this.git?.remote && tr('已推送的提交仍在遠端，再次拉取時可能重新出現。'),
                message,
                files?.length ? '本次選取 ' + files.length + ' 個檔案' : '',
                ...(files || []),
              ]
                .filter(Boolean)
                .join('\n'),
              operation === 'push' ? 'push' : 'git',
              (this.project?.name || 'Blog') + ' · git ' + (reset ? 'reset --soft HEAD^' : operation),
            )
      if (!approval) return false
      if (typeof approval === 'object') {
        confirmed = approval
        expectedTip = approval.tip
        reviewedAccess=approval.access
        rebase=approval.base!==approval.head
      }
      if (project !== this.project || this.switching || this.closing) return false
      if (this.pending.length) throw Error('請先儲存全部文件，避免 Git 操作與未存稿衝突')
      await this.stop()
    }
    try {
      if (project !== this.project) return false
      if (!readOnly && this.pending.length) throw Error('請先儲存全部文件，避免 Git 操作與未存稿衝突')
      const result = await api('git', {
        operation,
        files,
        message,
        expectedHead: reset?.head ?? confirmed?.head ?? target?.head,
        expectedRemote: confirmed?.remote ?? target?.remote,
        expectedReview: review?.approval,
        expectedScope,rebase,expectedAccess: reviewedAccess??access?.fingerprint,
        expectedTip,
      })
      if (this.project !== project) return false
      this.git = result
      this.gitOutput = this.git.output || ''
      if (result.pushed||operation==='pull') void this.checkAccess().catch(this.notice)
      if (!readOnly) {
        await this.refresh()
        this.notice(result.pushed === 'updated' ? (isEnglish() ? 'Remote main updated.' : '遠端已接受 main 推送。') :
          result.pushed === 'unchanged' ? (isEnglish() ? 'Already up to date. No write performed.' : '遠端已是最新版本，本次未寫入。') :
          reset ? tr('已撤回上次提交，保留暫存與本機檔案') : 'Git ' + operation + ' 已完成')
      }
      return true
    } catch (e) {
      if(operation==='push'&&this.project===project)void this.checkAccess().catch(this.notice)
      if (!readOnly && this.project === project) {
        const current = await api('git', { operation: 'status' })
        if (this.project === project) {
          this.git = current
          if (confirmed && current?.rebasing) this.go('git')
        }
      }
      throw e
    } finally {
      this.update()
    }
  }
}
export const app = new Studio()
window.addEventListener('online', () => app.connectivity(true))
window.addEventListener('focus', () => {
  if (app.git?.remote && !document.querySelector('dialog[open]'))
    void app.checkAccess().catch(app.notice)
})
window.addEventListener('offline', () => app.connectivity(false))
export function useStudio() {
  useSyncExternalStore(app.observe, app.version)
  return app
}
window.addEventListener('unhandledrejection', (e) => {
  e.preventDefault()
  app.notice(e.reason)
})
window.addEventListener('notice', (e) => app.notice((e as CustomEvent).detail))
let deploymentRequest = 0
window.studio.onChange(async (name) => {
  if (name === 'deployment') {
    const project = app.project
    if (!project || window.studio.practice) return
    const id = ++deploymentRequest
    const report = await api('trackedDeployment', { root: project.root }).catch(() => null)
    if (id === deploymentRequest && project === app.project) {
      app.deployment = report
      app.update()
    }
    return
  }
  if (name === 'readerClosed') {
    app.detached = false
    app.update()
  }
  if (name === 'disk') await app.refresh()
  if (name === 'restarting') {
    app.preview.url = ''
    app.update()
  }
  if (name === 'stopped' && app.preview.auto) {
    app.preview.url = ''
    if (!app.preview.failed) app.preview.status = '本機預覽已停止'
    app.update()
  }
  if (name === 'closing') await app.requestClose()
  if (name === 'cleanupError') app.notice('預覽副本仍被佔用，下次開啟時將重試清理')
  if (name === 'watchError') app.notice('無法監看檔案，請手動重新讀取')
})
