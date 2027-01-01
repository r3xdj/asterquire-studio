import { activeApp } from './app-session'
import { syncedRequests } from '../shared/continue-writing'
import { standard } from '../shared/writing-layout'
import { wantsPreferences } from '../shared/state'
import { randomUUID } from 'node:crypto'
import type { Workspace } from './workspace'
import type { Card, Prefs } from '../ui/studio'
import { hash } from './store'
import { locked } from '../shared/model'
import { sharedLibrary, templateProblem, type TemplateChange, type Library } from '../shared/templates'
import { RemoteChanged, SettingsRepoProblem, verify, withStateRepo } from './state-repo'
import {
  actionIds,
  merge,
  same,
  snapshot,
  type Snapshot,
  type Choices,
  type SyncStatus,
  type SyncConfig,
} from '../shared/state'

type Binding = {
  config: SyncConfig
  remoteId: string
  templates?: Library
  issue?: string
  paused?: boolean
  workspace?: string
  last?: string
  verifiedAt?: number
  base: Snapshot
  pausedPlans?: Snapshot['plans']
  sparse?: Record<string, string>
  active: boolean
}
const file = 'state-link.json'
type Local = Pick<
  Prefs,
  'pins' | 'cards' | 'font' | 'light' | 'spacing' | 'actions' | 'hiddenNav' | 'categoryOrder'
> &
  Partial<Pick<Prefs, 'layout' | 'layouts'>>
const defaults: Local = { pins: [], cards: [], font: 16, light: false, spacing: 1.95 }
function local(w: Workspace) {
  return { ...defaults, ...w.store.load<Partial<Prefs>>('prefs.json', {}) }
}
// Only fields actually applied to this device may serve as a three-way merge base.
// Treat newly selected groups as a first import, even for bindings saved by older versions.
function appliedBase(data: Snapshot, scope: SyncConfig): Snapshot {
  const settings = data.settings ? { ...data.settings } : undefined
  if (settings) {
    if (!scope.settings) delete settings.light
    if (!(scope.typography ?? scope.settings)) {
      delete settings.font
      delete settings.spacing
    }
    if (!scope.paper) delete settings.layout
    if (!scope.presets) delete settings.layouts
  }
  if (settings && !scope.actions) delete settings.actions
  if (settings && !scope.layout) {
    delete settings.categoryOrder
    delete settings.hiddenNav
  }
  return {
    ...(scope.templates && data.templates ? { templates: data.templates } : {}),
    ...(wantsPreferences(scope) && settings ? { settings } : {}),
    ...(scope.pins && data.pins ? { pins: data.pins } : {}),
    ...(scope.plans && data.plans ? { plans: data.plans } : {}),
  }
}
function articleMap(w: Workspace) {
  return new Map(
    w
      .list()
      .filter((e) => !!e.planKey)
      .map((e) => [e.id, e.planKey!]),
  )
}
// A sparse card has no cloud caption. Its local display may be a manuscript
// title or a placeholder. Only an edit in full-board mode can opt that text in.
const displayHash = (card: Card) => hash(JSON.stringify([card.title, card.notes, card.category ?? '']))
function priorPlans(b: Binding) {
  return { ...b.pausedPlans, ...b.base.plans }
}
function projectBinding(w: Workspace, p: Local, b: Binding) {
  const prior = { ...b.base, plans: priorPlans(b) }
  return project(w, p, b.config, prior, b.templates, b.sparse)
}
export function project(
  w: Workspace,
  p: Local,
  c: SyncConfig,
  base: Snapshot,
  templates?: Library,
  sparse: Record<string, string> = {},
): Snapshot {
  const keys = articleMap(w)
  const out: Snapshot = {}
  if (c.templates) out.templates = templates ?? base.templates ?? {}
  if (wantsPreferences(c)) {
    out.settings = {}
    if (c.settings) out.settings.light = p.light
    if (c.typography ?? c.settings) {
      out.settings.font = p.font
      out.settings.spacing = p.spacing
    }
    if (c.paper) out.settings.layout = p.layout ?? standard
    if (c.presets) out.settings.layouts = p.layouts ?? []
  }
  if (c.layout && out.settings) {
    out.settings.categoryOrder = p.categoryOrder ?? []
    out.settings.hiddenNav = p.hiddenNav ?? []
  }
  if (c.actions && out.settings)
    out.settings.actions = actionIds.filter((id) => p.actions?.includes(id))
  if (c.pins) {
    const known = new Set(keys.values())
    out.pins = [
      ...new Set([
        ...p.pins.map((id) => keys.get(id)).filter((n): n is string => !!n),
        ...(base.pins || []).filter((key) => !known.has(key)),
      ]),
    ].sort()
  }
  if (c.plans) {
    out.plans = {}
    const blocked = new Set(
      w
        .list()
        .filter((e) => locked(e.kind))
        .map((e) => e.id),
    )
    let lastRank = -1
    let previousRank: number | undefined
    for (const card of p.cards) {
      if (card.localOnly || (card.shareRepo && card.shareRepo !== c.repo)) continue
      if (c.board ? card.auto && !card.shared : !card.shared) continue
      if (card.articleId && blocked.has(card.articleId)) continue
      const prior = base.plans?.[card.id]
      const key = card.articleId ? keys.get(card.articleId) || prior?.article : undefined
      // Never convert an unresolved or protected article into a public idea.
      if (!key && (card.articleId || !c.board || card.stage !== 0)) continue
      const full =
        c.board &&
        (!key ||
          !prior ||
          prior.caption !== undefined ||
          (card.title !== '原稿待拉取' && sparse[card.id] && sparse[card.id] !== displayHash(card)))
      const tie = prior && prior.rank === previousRank
      let rank = tie ? lastRank : Math.max(lastRank + 1, prior?.rank ?? 0)
      if (!Number.isSafeInteger(rank)) {
        rank = 0
        for (const row of Object.values(out.plans)) row.rank = rank++
      }
      previousRank = prior?.rank
      lastRank = rank
      out.plans[card.id] = {
        ...(key ? { article: key } : {}),
        ...(full ? { caption: card.title } : {}),
        ...(full && (card.notes || prior?.memo !== undefined) ? { memo: card.notes || '' } : {}),
        ...(full && (card.category || prior?.category !== undefined)
          ? { category: card.category || '' }
          : {}),
        ...(card.syncTitle ? { title: card.syncTitle } : {}),
        stage: card.stage,
        due: card.date,
        priority: card.priority || 0,
        target: card.target,
        rank,
      }
    }
  }
  return snapshot.parse(out)
}
function keepLocal({ shared, shareRepo, syncTitle, ...card }: Card): Card {
  return { ...card, localOnly: true }
}
function absorb(
  w: Workspace,
  p: ReturnType<typeof local>,
  c: SyncConfig,
  data: Snapshot,
  base: Snapshot,
  excluded: ReadonlySet<string>,
) {
  const keys = articleMap(w)
  const ids = new Map<string, string | undefined>()
  for (const [id, key] of keys) ids.set(key, ids.has(key) ? undefined : id)
  const next = structuredClone(p)
  if (wantsPreferences(c) && data.settings) Object.assign(next, appliedBase(data, c).settings)
  if (c.pins) {
    const selected = (data.pins || []).map((k) => ids.get(k)).filter((id): id is string => !!id)
    next.pins = [
      ...new Set([...p.pins.filter((i) => !keys.has(i) || selected.includes(i)), ...selected]),
    ]
  }
  if (c.plans) {
    const upcoming: Card[] = []
    const byId = new Map(w.list().map((e) => [e.id, e]))
    const existing = new Map(p.cards.map((card) => [card.id, card]))
    for (const [id, row] of Object.entries(data.plans || {}).sort((a, b) => a[1].rank - b[1].rank)) {
      const articleId = row.article ? ids.get(row.article) : undefined
      const entry = articleId ? byId.get(articleId) : undefined
      let original = existing.get(id)
      // A remote edit can race a decision to keep a card on this device.
      // Give the private copy its own ID so accepting the remote card neither
      // overwrites the note nor queues a deletion for the following sync.
      const linked = original?.articleId ? byId.get(original.articleId) : undefined
      if (original && (original.localOnly || (linked && locked(linked.kind)))) {
        const copy = { ...keepLocal(original), id: randomUUID() }
        existing.delete(id)
        existing.set(copy.id, copy)
        original = undefined
      }
      const auto = p.cards.find(
        (card) =>
          articleId &&
          card.articleId === articleId &&
          card.auto &&
          !card.shared &&
          !card.localOnly &&
          (!card.shareRepo || card.shareRepo === c.repo) &&
          !card.notes,
      )
      if (auto) existing.delete(auto.id)
      const card = original || auto
      const { syncTitle: priorAlias, articleId: oldLink, category: oldCategory, ...other } = card ?? {}
      const category = row.caption === undefined ? oldCategory : row.category
      const keepName = card?.title && card.title !== '原稿待拉取' && card.title !== priorAlias
      upcoming.push({
        ...other,
        id,
        ...(row.article ? { articleId: articleId || 'missing-' + row.article } : {}),
        title: row.caption ?? (keepName ? card!.title : row.title || entry?.title || '原稿待拉取'),
        ...(row.title ? { syncTitle: row.title } : {}),
        notes: row.memo ?? (row.caption === undefined ? (card?.notes ?? '') : ''),
        ...(category !== undefined ? { category } : {}),
        shared: true,
        shareRepo: c.repo,
        auto: false,
        stage: row.stage,
        date: row.due,
        priority: row.priority,
        target: row.target,
      })
    }
    const combined: Card[] = []
    for (const card of existing.values()) {
      if (excluded.has(card.id)) {
        combined.push(card)
        continue
      }
      if (c.board && base.plans?.[card.id]?.caption !== undefined && !data.plans?.[card.id]) {
        // Retain a card explicitly moved to local-only or attached to a protected file.
        if (card.localOnly || (card.articleId && byId.has(card.articleId) && !keys.has(card.articleId)))
          combined.push({ ...card, shared: false, shareRepo: undefined, syncTitle: undefined })
        continue
      }
      if (!card.shared && !data.plans?.[card.id]) {
        combined.push(card)
        continue
      }
      if (
        (!base.plans?.[card.id] || card.notes || !keys.has(card.articleId || '')) &&
        !data.plans?.[card.id]
      )
        combined.push(keepLocal(card))
      const n = upcoming.shift()
      if (n) combined.push(n)
    }
    next.cards = [...combined, ...upcoming]
  }
  return next
}
export class StateSync {
  private config?: Binding
  private conflicts: SyncStatus['conflicts'] = []
  private review?: string
  private message = ''
  private running = false
  private closed = false
  constructor(
    private w: Workspace,
    private verifyRemote = verify,
  ) {
    this.config = w.store.load<Binding | undefined>(file, undefined)
    if (this.config) this.config.base = appliedBase(this.config.base, this.config.config)
  }
  close() {
    this.closed = true
  }
  status(): SyncStatus {
    const b = this.config
    if (!b?.active) return { pending: 0, message: '未啟用', conflicts: [] }
    let state: Snapshot
    try {
      state = projectBinding(this.w, local(this.w), b)
    } catch {
      return {
        config: b.config,
        last: b.last,
        verifiedAt: b.verifiedAt,
        pending: 1,
        blocked: true,
        conflicts: [],
        message:
          '同步暫停 · 請檢查卡片或分類中的敏感字串、本機路徑、長度與數量。備忘上限 50,000 字，可將該卡設為只留本機。',
      }
    }
    const pending = (['settings', 'pins', 'plans', 'templates'] as const).filter(
      (k) =>
        (k === 'settings' ? wantsPreferences(b.config) : b.config[k]) && !same(state[k], b.base[k]),
    )
    // Only counts cross IPC. No card text, paths or template contents are needed for the queue.
    const changes = pending.map((k) => {
      const group = {
        settings: '偏好設定',
        pins: '釘選',
        plans: b.config.board ? '靈感與計畫' : '計畫卡',
        templates: '範本',
      }[k]
      const entries = (snapshot: Snapshot) =>
        k === 'pins'
          ? Object.fromEntries((snapshot.pins ?? []).map((pin) => [pin, true]))
          : (snapshot[k] ?? {})
      const before = entries(b.base),
        after = entries(state)
      const keys = Object.keys(after)
      return {
        group,
        added: keys.filter((key) => !Object.hasOwn(before, key)).length,
        edited: keys.filter(
          (key) =>
            Object.hasOwn(before, key) && !same(Reflect.get(before, key), Reflect.get(after, key)),
        ).length,
        removed: Object.keys(before).filter((key) => !Object.hasOwn(after, key)).length,
      }
    })
    const paused = b.paused ?? !!b.issue?.includes('完整看板')
    return {
      config: b.config,
      last: b.last,
      verifiedAt: b.verifiedAt,
      pending: pending.length,
      changes,
      ...(b.last && b.config.plans && b.config.board ? { requests: syncedRequests(b.base.plans) } : {}),
      pendingGroups: changes.map((c) => c.group),
      retry: !!b.issue && !this.conflicts.length && !paused,
      blocked: paused,
      recheck: paused,
      message:
        this.running || this.conflicts.length
          ? this.message
          : b.issue || (pending.length ? '有變更待同步' : this.message || '已配對'),
      ...(b.config.templates
        ? { templates: state.templates, templateBase: b.base.templates ?? {} }
        : {}),
      conflicts: this.conflicts,
      review: this.review,
    }
  }
  queueTemplate(change: TemplateChange) {
    this.w.authorize()
    const b = this.config
    if (
      !b?.active ||
      this.closed ||
      this.running ||
      !b.config.templates ||
      b.config.repo !== change.repo
    )
      throw Error('範本同步尚未配對，或設定庫已變更。')
    if (this.conflicts.length) throw Error('請先處理設定庫衝突。')
    const current = b.templates ?? b.base.templates ?? {}
    if (!same(current[change.id] ?? null, change.previous)) throw Error('範本已更新，請重新核對。')
    const next = { ...current }
    if (change.value) {
      const message = templateProblem(change.value)
      if (message) throw Error(message)
      next[change.id] = change.value
    } else delete next[change.id]
    const parsed = sharedLibrary.safeParse(next)
    if (!parsed.success) throw Error('同步範本格式不正確或超過 100 份。')
    const binding = { ...b, templates: parsed.data }
    this.w.store.save(file, binding)
    this.config = binding
    this.message = ''
    this.review = undefined
    return this.status()
  }
  disable() {
    if (this.running) throw Error('請等目前的設定同步結束')
    if (this.config) {
      const inactive = {
        ...this.config,
        active: false,
        pausedPlans: priorPlans(this.config),
        base: { ...this.config.base, plans: undefined },
      }
      this.w.store.save(file, inactive)
      this.config = inactive
    }
    this.conflicts = []
    return this.status()
  }
  async enable(config: SyncConfig, expected?: string) {
    this.w.authorize()
    if (this.running) throw Error('設定同步進行中')
    if (config.board && !config.plans) throw Error('請先啟用寫作計畫')
    if (!wantsPreferences(config) && !config.plans && !config.pins && !config.templates)
      throw Error('請選擇要同步的項目')
    const remote = await this.verifyRemote(config.repo)
    if (expected && expected !== remote.id) throw Error('設定庫識別已變更')
    if (this.closed) throw Error('工作區已關閉')
    const prev = this.config
    if (prev?.config.repo.toLowerCase() === config.repo.toLowerCase() && prev.remoteId !== remote.id)
      throw Error('遠端識別已改變')
    if (
      prev?.config.templates &&
      (!config.templates || prev.remoteId !== remote.id) &&
      !same(prev.templates ?? {}, prev.base.templates ?? {})
    )
      throw Error('原私人庫有尚未送出的範本，請先配回原庫同步或撤銷範本變更。')
    if (prev && prev.config.repo !== config.repo) {
      const prefs = local(this.w)
      const cards = prefs.cards.map((card) => {
        if (prev.remoteId === remote.id) {
          // A renamed repo still owns its cards. Remove the obsolete name until
          // absorb records the verified new name, including after an offline retry.
          if (card.shareRepo === prev.config.repo) {
            const { shareRepo, ...approved } = card
            return approved
          }
        } else if (card.shared || card.shareRepo || (prev.config.board && !card.auto)) {
          // Clearing "shared" alone is not enough for full-board mode.
          return keepLocal(card)
        }
        return card
      })
      if (!same(cards, prefs.cards)) this.w.store.save('prefs.json', { ...prefs, cards })
    }
    const binding = {
      ...(prev?.remoteId === remote.id ? prev : {}),
      templates: config.templates && prev?.remoteId === remote.id ? prev.templates : undefined,
      issue: undefined,
      paused: undefined,
      base: prev?.remoteId === remote.id ? appliedBase(prev.base, config) : {},
      // Preserve the previously agreed wire shape while plans are off, but
      // re-import from a fresh merge base when this group is selected again.
      pausedPlans:
        prev?.remoteId === remote.id ? (config.plans ? prev.pausedPlans : priorPlans(prev)) : undefined,
      config,
      remoteId: remote.id,
      active: true,
    }
    this.w.store.save(file, binding)
    this.config = binding
    this.conflicts = []
    this.review = undefined
    return this.run()
  }
  async run(choices: Choices = {}, review?: string) {
    this.w.authorize()
    const b = this.config
    if (!b?.active || this.closed || this.running) return this.status()
    const status = this.status()
    if (status.blocked && !status.recheck) return status
    this.running = true
    this.message = '同步中'
    try {
      // Leave a durable notice even if Electron is closed during gh, fetch or push.
      this.w.store.save(file, { ...b, issue: '上次同步未獲遠端確認，已保留本機變更。請重新同步。' })
      for (let attempt = 0; ; attempt++) {
        try {
          const remote = await this.verifyRemote(b.config.repo)
          if (remote.id !== b.remoteId)
            throw new SettingsRepoProblem('設定庫識別已變更，請核對配對位置。')
          await withStateRepo(this.w.store.folder, remote, async (repo) => {
            if (this.closed) throw Error()
            if (b.workspace && repo.workspace !== b.workspace)
              throw new SettingsRepoProblem('工作區識別與上次同步不同，請核對私人庫。')
            if (
              b.config.plans &&
              !b.config.board &&
              Object.values(repo.data.plans ?? {}).some((row) => row.caption !== undefined)
            ) {
              throw new SettingsRepoProblem(
                '此庫含完整看板。請重新配對並勾選完整看板，或停用計畫同步。',
              )
            }
            const before = local(this.w)
            const working = projectBinding(this.w, before, b)
            // Absence from a device's scope is not a deletion. Mask excluded
            // cards during merge, then restore their untouched remote values.
            const excludedIds = (p: Local, projected: Snapshot) =>
              b.config.plans
                ? p.cards.filter((card) => !projected.plans?.[card.id]).map((card) => card.id)
                : []
            const excluded = new Set(excludedIds(before, working))
            const unchanged = (p: Local) => {
              const latest = projectBinding(this.w, p, b)
              return same(working, latest) && same([...excluded], excludedIds(p, latest))
            }
            const participating = (data: Snapshot) => {
              if (!b.config.plans || !data.plans || !excluded.size) return data
              return {
                ...data,
                plans: Object.fromEntries(
                  Object.entries(data.plans).filter(([id]) => !excluded.has(id)),
                ),
              }
            }
            const stamp = hash(JSON.stringify([working, repo.head, b.last, [...excluded]]))
            const { result, conflicts } = merge(
              participating(b.base),
              working,
              participating(repo.data),
              b.config,
              stamp === review ? choices : {},
              repo.deletedPlans,
            )
            this.review = stamp
            this.conflicts = conflicts
            if (conflicts.length) {
              this.message = '請選擇衝突欄位的版本'
              b.paused = undefined
              b.issue = this.message
              this.w.store.save(file, b)
              return
            }
            const workspace = repo.workspace || randomUUID()
            const checked = await this.verifyRemote(b.config.repo)
            if (this.closed) throw Error()
            if (checked.id !== b.remoteId || checked.url !== remote.url)
              throw new SettingsRepoProblem('設定庫識別已變更，請核對配對位置。')
            if (!unchanged(local(this.w))) throw Error()
            const next = structuredClone(result)
            if (b.config.plans)
              for (const id of excluded) {
                const row = repo.data.plans?.[id]
                if (row) (next.plans ??= {})[id] = row
              }
            const head = await repo.push(workspace, next)
            if (this.closed) throw Error()
            const current = local(this.w)
            if (!unchanged(current)) throw Error()
            const prior = priorPlans(b)
            const updated = absorb(
              this.w,
              current,
              b.config,
              result,
              { ...b.base, plans: prior },
              excluded,
            )
            if (!same(updated, current)) this.w.store.save('prefs.json', updated)
            const committed = {
              ...b,
              last: head,
              verifiedAt: Date.now(),
              workspace,
              base: appliedBase(result, b.config),
              pausedPlans: b.config.plans
                ? Object.fromEntries(Object.entries(prior).filter(([id]) => excluded.has(id)))
                : b.pausedPlans,
              sparse: b.config.plans
                ? Object.fromEntries(
                    updated.cards
                      .filter(
                        (card) =>
                          (result.plans?.[card.id] && result.plans[card.id].caption === undefined) ||
                          (excluded.has(card.id) && b.sparse?.[card.id]),
                      )
                      .map((card) => [card.id, displayHash(card)]),
                  )
                : b.sparse,
              issue: undefined,
              paused: undefined,
              templates: b.config.templates ? result.templates : undefined,
            }
            this.w.store.save(file, committed)
            this.config = committed
            this.message = '私人設定庫已同步'
            this.review = undefined
          })
          break
        } catch (error) {
          if (!(error instanceof RemoteChanged) || attempt || this.closed) throw error
          // Fetch once more and recompute from the common base, without stale conflict choices.
          choices = {}
          review = undefined
        }
      }
    } catch (error) {
      const problem =
        error instanceof SettingsRepoProblem
          ? error.message
          : error instanceof SyntaxError || (error instanceof Error && error.name === 'ZodError')
            ? '設定庫資料格式無法讀取，請核對版本與內容。'
            : undefined
      this.message =
        problem ??
        (activeApp()
          ? '同步未完成，已保留本機變更。請確認 GitHub App 已獲准存取私人設定庫。'
          : '同步未完成，已保留本機變更。請檢查私人設定庫、SSH、gh 或網路後重試。')
      this.conflicts = []
      this.review = undefined
      if (!this.closed && this.config === b) {
        b.paused = !!problem
        b.issue = this.message
        this.w.store.save(file, b)
      }
    } finally {
      this.running = false
    }
    return this.status()
  }
}
