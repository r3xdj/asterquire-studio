import { layout, saved, standard } from './writing-layout'
import { z } from 'zod'
import { sharedLibrary, templateProblem, type Library } from './templates'
export const actionNames = {
  home: '寫作台',
  library: '文章庫',
  drafts: '草稿',
  locked: '設定目前文章的閱讀密碼',
  batch: '批次整理',
  media: '素材庫',
  collections: '文庫編輯室',
  series: '星圖與系列',
  history: '版本紀錄',
  review: '發布前檢查',
  about: 'About 編輯室',
  games: '獨立頁面與遊戲',
  categories: '分類管理',
  cloud: 'Asterquire Cloud 私人同步',
  back: '上一頁',
  create: '新增文章',
  poem: '快速寫詩',
  sticky: '便利貼 · 隨手記',
  idea: '記下靈感',
  board: '寫作計畫',
  search: '全文搜尋',
  pages: '網站資料',
  website: '網站設定',
  settings: '工作室設定',
  source: '原始碼工作區',
  git: 'Git 同步中心',
  keys: '鍵盤操作',
  credits: '關於 Asterquire Studio',
} as const
export type ActionId = keyof typeof actionNames
export const actionIds = Object.keys(actionNames) as ActionId[]
export const syncTitle = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine((value) => !templateProblem({ name: value, body: value }))
const token = z.string().regex(/^[a-f0-9]{64}$/)
const reviewedText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !value.trim() || !templateProblem({ name: 'Asterquire', body: value }))
export const plan = z.strictObject({
  article: token.optional(),
  caption: reviewedText(8192).optional(),
  memo: reviewedText(50000).optional(),
  category: reviewedText(512).optional(),
  title: syncTitle.optional(),
  stage: z.number().int().min(0).max(3),
  due: z.string().regex(/^(?:\d{4}-\d\d-\d\d)?$/),
  priority: z.number().int().min(0).max(2),
  rank: z.number().int().nonnegative(),
  target: z.number().int().nonnegative(),
})
const revision = z.number().int().positive()
export const storedPlan = z.union([
  plan, // Accept older cards without creating a migration-only commit.
  plan.extend({ revision, deleted: z.literal(false) }),
  z.strictObject({ revision, deleted: z.literal(true) }),
])
export type StoredPlan = z.infer<typeof storedPlan>
export const manifest = z.strictObject({ schemaVersion: z.literal(1), workspace: z.uuid() })
export const settings = z.strictObject({
  actions: z
    .preprocess(
      (ids) => (Array.isArray(ids) ? ids.filter((id) => id !== 'demo') : ids),
      z.array(z.enum(actionIds as [ActionId, ...ActionId[]])).max(actionIds.length),
    )
    .refine((keys) => new Set(keys).size === keys.length)
    .optional(),
  hiddenNav: z.array(reviewedText(100)).max(100).optional(),
  categoryOrder: z.array(reviewedText(512)).max(2000).optional(),
  light: z.boolean().optional(),
  font: z.number().min(13).max(24).optional(),
  spacing: z.number().min(1.4).max(2.6).optional(),
  layout: layout.optional(),
  layouts: saved
    .refine((items) => items.every((x) => reviewedText(24).safeParse(x.name).success))
    .optional(),
})
function coherent(row: z.infer<typeof plan>) {
  return (
    !!(row.article || (row.caption?.trim() && row.stage === 0)) &&
    (row.caption !== undefined || (row.memo === undefined && row.category === undefined))
  )
}
export const snapshot = z.strictObject({
  settings: settings.optional(),
  pins: z.array(token).max(2000).optional(),
  plans: z
    .record(z.uuid(), plan)
    .refine((items) => Object.keys(items).length <= 2000 && Object.values(items).every(coherent))
    .optional(),
  templates: sharedLibrary.optional(),
})
export type Snapshot = z.infer<typeof snapshot>
export type SyncConfig = {
  repo: string
  actions?: boolean
  templates?: boolean
  board?: boolean
  layout?: boolean
  typography?: boolean
  paper?: boolean
  presets?: boolean
  plans: boolean
  pins: boolean
  settings: boolean
  auto: boolean
}
export function wantsPreferences(c: SyncConfig) {
  return !!(c.settings || c.typography || c.layout || c.actions || c.paper || c.presets)
}
export type Conflict = { key: string; local: string; remote: string }
export type SyncStatus = {
  requests?: Record<string, string>
  config?: SyncConfig
  last?: string
  verifiedAt?: number
  changes?: { group: string; added: number; edited: number; removed: number }[]
  pendingGroups?: string[]
  retry?: boolean
  blocked?: boolean
  recheck?: boolean
  pending: number
  message: string
  conflicts: Conflict[]
  review?: string
  templates?: Library
  templateBase?: Library
}
export type Choices = Record<string, 'local' | 'remote' | 'both'>
export const same = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b) || Object.keys(a).length !== Object.keys(b).length)
    return false
  return Object.keys(a).every((k) => Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
}
export function merge(
  base: Snapshot,
  local: Snapshot,
  remote: Snapshot,
  config: SyncConfig,
  choices: Choices = {},
  deletedPlans: ReadonlySet<string> = new Set(),
) {
  const conflicts: Conflict[] = []
  function field<T>(key: string, b: T, l: T, r: T): T {
    if (same(l, r) || same(b, r)) return l
    if (same(b, l)) return r
    if (choices[key] === 'local' || choices[key] === 'remote') return choices[key] === 'local' ? l : r
    conflicts.push({ key, local: JSON.stringify(l) ?? '刪除', remote: JSON.stringify(r) ?? '刪除' })
    return l
  }
  const result = structuredClone(remote)
  if (wantsPreferences(config) && local.settings) {
    const a = local.settings,
      b = base.settings,
      c = remote.settings
    result.settings = { ...c }
    function mergeSetting<K extends 'font' | 'spacing' | 'light' | 'layout' | 'layouts'>(k: K) {
      const here = a[k],
        before = b?.[k],
        there = c?.[k]
      if (here === undefined) return
      const first =
        before === undefined &&
        ((k === 'layout' && same(here, standard)) || (k === 'layouts' && same(here, [])))
      result.settings![k] = there === undefined ? here : first ? there : field(k, before, here, there)
    }
    if (config.settings) mergeSetting('light')
    if (config.typography ?? config.settings) {
      mergeSetting('font')
      mergeSetting('spacing')
    }
    if (config.paper) mergeSetting('layout')
    if (config.presets) mergeSetting('layouts')
    for (const k of ['hiddenNav', 'categoryOrder'] as const) {
      if (config.layout)
        result.settings[k] =
          !b?.[k] && !a[k]?.length ? (c?.[k] ?? []) : (field(k, b?.[k], a[k], c?.[k] ?? b?.[k]) ?? [])
      else if (c?.[k]) result.settings[k] = c[k]
    }
    if (config.actions)
      result.settings.actions = actionIds.filter((id) =>
        field(
          'action/' + id,
          !!b?.actions?.includes(id),
          !!a.actions?.includes(id),
          !!c?.actions?.includes(id),
        ),
      )
    else if (c?.actions) result.settings.actions = c.actions
  }
  if (config.pins) {
    const all = new Set([...(local.pins || []), ...(remote.pins || [])])
    result.pins = [...all]
      .filter((id) =>
        field(
          'pin/' + id,
          !!base.pins?.includes(id),
          !!local.pins?.includes(id),
          !!remote.pins?.includes(id),
        ),
      )
      .sort()
  }
  if (config.templates) {
    const templates: Library = {}
    for (const id of new Set([
      ...Object.keys(local.templates || {}),
      ...Object.keys(remote.templates || {}),
    ])) {
      const b = base.templates?.[id],
        l = local.templates?.[id],
        r = remote.templates?.[id]
      const key = 'templates/' + id
      if (l && r && choices[key] === 'both' && !same(l, r) && !same(l, b) && !same(r, b)) {
        templates[id] = r
        templates[crypto.randomUUID()] = l
      } else {
        const value = field(key, b, l, r)
        if (value) templates[id] = value
      }
    }
    result.templates = templates
  }
  if (config.plans) {
    const copies = new Map<string, z.infer<typeof plan>>()
    const plans: NonNullable<Snapshot['plans']> = {}
    for (const id of new Set([...Object.keys(local.plans || {}), ...Object.keys(remote.plans || {})])) {
      const b = base.plans?.[id],
        l = local.plans?.[id],
        r = remote.plans?.[id]
      if (!config.board && r?.caption !== undefined) {
        // A device sharing only plans has no authority to change a full card.
        plans[id] = { ...r }
        continue
      }
      if (!b && l && !r && deletedPlans.has(id)) {
        // A returning device without a base must not treat an offline edit
        // of a deleted card as an entirely new idea.
        const key = 'plans/' + id
        if (choices[key] === 'local') plans[id] = { ...l }
        else if (choices[key] !== 'remote')
          conflicts.push({ key, local: JSON.stringify(l), remote: '刪除' })
        continue
      }
      if (!l || !r) {
        const value = field('plans/' + id, b, l, r)
        if (value) plans[id] = { ...value }
      } else {
        // A whole-card copy preserves both coherent versions, including fields
        // that did not conflict. Only the explicitly enabled full board carries notes.
        if (
          Object.keys({ ...r, ...l }).some(
            (k) =>
              choices['plans/' + id + '/' + k] === 'both' && Reflect.get(l, k) !== Reflect.get(r, k),
          )
        ) {
          plans[id] = { ...r }
          copies.set(crypto.randomUUID(), { ...l })
          continue
        }
        const start = conflicts.length
        const v = { ...l }
        for (const k of Object.keys({ ...r, ...l }) as (keyof typeof l)[]) {
          const value = field('plans/' + id + '/' + k, b?.[k], l[k], r[k])
          if (value === undefined) Reflect.deleteProperty(v, k)
          else Reflect.set(v, k, value)
        }
        if (coherent(v)) plans[id] = v
        else {
          // Independent edits can unlink an article while moving it out of
          // stage 0. Pick complete cards instead of emitting an invalid hybrid.
          conflicts.splice(start)
          const key = 'plans/' + id + '/card'
          if (choices[key] === 'both') {
            plans[id] = { ...r }
            copies.set(crypto.randomUUID(), { ...l })
          } else plans[id] = { ...field(key, b, l, r)! }
        }
      }
    }
    const ordered = Object.entries(plans).sort(
      ([a, x], [b, y]) => x.rank - y.rank || a.localeCompare(b),
    )
    const groups = new Map<number, string[]>()
    for (const [id, p] of ordered) groups.set(p.rank, [...(groups.get(p.rank) || []), id])
    let rank = 0
    for (const [n, ids] of groups) {
      // Android ranks are timestamps. Keep gaps and existing ties intact on
      // read-only round trips, even after a deletion.
      const moved = (source: Snapshot) =>
        ids.some((id) => source.plans?.[id]?.rank === n && base.plans?.[id]?.rank !== n)
      const collision =
        ids.length > 1 &&
        moved(local) &&
        moved(remote) &&
        !ids.every((id) => local.plans?.[id]?.rank === n && remote.plans?.[id]?.rank === n)
      if (collision && !(config.board && ids.every((id) => !base.plans?.[id]))) {
        const key = 'rank/' + n
        const l = ids.filter((id) => local.plans?.[id]?.rank === n),
          r = ids.filter((id) => remote.plans?.[id]?.rank === n)
        if (!choices[key]) conflicts.push({ key, local: l.join(', '), remote: r.join(', ') })
        const top = choices[key] === 'remote' ? r : l
        ids.sort((a, b) => Number(top.includes(b)) - Number(top.includes(a)))
      }
      rank = Math.max(rank, n)
      for (const id of ids) {
        plans[id].rank = rank
        if (collision) rank++
      }
      if (!collision) rank++
    }
    for (const [id, row] of copies) plans[id] = { ...row, rank: rank++ }
    if (Object.values(plans).some((row) => !Number.isSafeInteger(row.rank))) {
      let index = 0
      for (const [id] of Object.entries(plans).sort(([, a], [, b]) => a.rank - b.rank))
        plans[id].rank = index++
    }
    result.plans = plans
  }
  return { result: snapshot.parse(result), conflicts }
}
