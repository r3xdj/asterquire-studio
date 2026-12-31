import fs from 'node:fs'
import path from 'node:path'
import { atomic, hash, real } from './store'
import type { Workspace } from './workspace'
import type { Prefs } from '../ui/studio'
import { autosaveConfig } from '../shared/autosave'
import { retentionDays } from '../shared/retention'
import { same } from '../shared/state'
import {
  fileSchema,
  groups,
  maxProfileBytes,
  type Group,
  type ProfileRequest,
  type SettingsFile,
} from '../shared/profile'

const localSlot = 'settings-backup.json'
type Slot = 'local' | 'previous'
const available = (data: SettingsFile) => groups.filter((g) => data[g] !== undefined)
const token = (a: unknown) => hash(JSON.stringify(a))
const readPrefs = (w: Workspace) => w.store.load<Partial<Prefs>>('prefs.json', {})
const links = (w: Workspace) => new Map(w.list().map((e) => [e.id, e.planKey || e.localKey!]))

export function makeSettings(w: Workspace, selection: Group[], p = readPrefs(w)) {
  w.authorize(true)
  const keys = links(w)
  const refs: Record<string, string> = {}
  function remember(id: string) {
    const key = keys.get(id) ?? (id.startsWith('missing-') ? id.slice(8) : undefined)
    if (key) refs[id] = key
    return id
  }
  const data: SettingsFile = {
    format: 'asterquire-settings',
    version: 1,
    created: new Date().toISOString(),
    refs,
  }
  if (selection.includes('appearance'))
    data.appearance = { font: p.font ?? 16, spacing: p.spacing ?? 1.95, light: p.light ?? false }
  if (selection.includes('writing'))
    data.writing = { autosave: autosaveConfig(p.autosave), retention: retentionDays(p.retention) }
  if (selection.includes('pins')) data.pins = (p.pins ?? []).map(remember)
  if (selection.includes('templates')) data.templates = p.templates ?? []
  if (selection.includes('planning'))
    data.planning = {
      // A portable file never grants permission to publish a plan to a remote.
      cards: (p.cards ?? []).map(({ shared, syncTitle, shareRepo, ...card }) => {
        if (card.articleId) remember(card.articleId)
        return card
      }),
      dismissed: (p.dismissed ?? []).map(remember),
    }
  const parsed = fileSchema.safeParse(data)
  if (!parsed.success) throw Error('所選設定無法備份，請檢查計畫卡、範本及偏好格式')
  if (Buffer.byteLength(JSON.stringify(parsed.data)) > maxProfileBytes)
    throw Error('設定超過 24 MiB，請分組匯出')
  return parsed.data
}

function parse(text: string) {
  if (Buffer.byteLength(text) > maxProfileBytes) throw Error('備份檔超過 24 MiB')
  try {
    return fileSchema.parse(JSON.parse(text.replace(/^\uFEFF/, '')))
  } catch {
    throw Error('不支援的設定備份，請選 Asterquire Studio 匯出的第 1 版 JSON')
  }
}
function get(w: Workspace, slot: Slot) {
  const marker = readPrefs(w).restoreSlot
  if (slot === 'previous' && marker !== 'a' && marker !== 'b') return
  const f = w.store.data(slot === 'previous' ? 'settings-before-' + marker + '.json' : localSlot)
  if (!fs.existsSync(f)) return
  if (fs.statSync(f).size > maxProfileBytes) throw Error('備份檔超過 24 MiB')
  return parse(fs.readFileSync(f, 'utf8'))
}
function describe(data?: SettingsFile) {
  return data && { created: data.created, groups: available(data), version: token(data) }
}
function list(w: Workspace) {
  return { local: describe(get(w, 'local')), previous: describe(get(w, 'previous')) }
}

export function writeSettings(
  w: Workspace,
  dest: string,
  data: SettingsFile | import('../shared/templates').Template[],
) {
  w.authorize(true)
  const parent = real(path.dirname(dest))
  const file = path.join(parent, path.basename(dest))
  if (!/^[^.:/\\][^:/\\]*\.json$/i.test(path.basename(file))) throw Error('請選擇 JSON 檔名')
  for (const root of [w.root, path.resolve(w.store.folder, '../..')]) {
    const rel = path.relative(real(root), file)
    if (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))
      throw Error('請選 Blog 及工作室資料目錄以外的私人資料夾')
  }
  if (fs.existsSync(file)) throw Error('檔案已存在，請另取新檔名')
  atomic(file, JSON.stringify(data), null)
}

function buildRestore(w: Workspace, data: SettingsFile, selection: Group[]) {
  const current = readPrefs(w)
  const keys = links(w)
  const lookup = new Map<string, string | null>()
  for (const [id, key] of keys) lookup.set(key, lookup.has(key) ? null : id)
  let missing = 0
  function link(id: string) {
    const key = data.refs[id]
    // Stable workspace IDs survive a rename. Only fall back to the portable
    // key when opening a different clone or rebuilding a lost index.
    if (keys.has(id)) return id
    const match = key && lookup.get(key)
    if (match) return match
    missing++
    return key ? 'missing-' + key : id
  }
  const selected = available(data).filter((g) => selection.includes(g))
  const prefs: Partial<Prefs> = {}
  if (selected.includes('appearance')) Object.assign(prefs, data.appearance)
  if (selected.includes('writing')) Object.assign(prefs, data.writing)
  if (selected.includes('templates')) prefs.templates = data.templates
  if (selected.includes('pins')) prefs.pins = [...new Set(data.pins!.map(link))]
  if (selected.includes('planning')) {
    const prior = new Map(current.cards?.map((c) => [c.id, c]))
    const binding = w.store.load<{ active?: boolean; config?: { board?: boolean } }>(
      'state-link.json',
      {},
    )
    const fullBoard = binding.active && binding.config?.board
    prefs.cards = data.planning!.cards.map((c) => {
      const articleId = c.articleId ? link(c.articleId) : undefined
      const old = prior.get(c.id)
      const shared = !!(old?.shared && articleId && old.articleId === articleId)
      return {
        ...c,
        ...(fullBoard && (!old || old.localOnly) ? { localOnly: true } : {}),
        articleId,
        shared,
        ...(shared && old?.shareRepo ? { shareRepo: old.shareRepo } : {}),
        ...(shared && old?.syncTitle ? { syncTitle: old.syncTitle } : {}),
      }
    })
    prefs.dismissed = [...new Set(data.planning!.dismissed.map(link))]
  }
  const preview = token([w.store.folder, data, selected, current, prefs, [...keys]])
  const previous = selected.length ? makeSettings(w, selected, current) : undefined
  const target = selected.length ? makeSettings(w, selected, prefs) : undefined
  const changed = selected.filter((g) => !same(previous?.[g], target?.[g]))
  return { current, selected, prefs, preview, missing, changed, previous }
}
export async function profileBackup(
  w: Workspace,
  req: ProfileRequest,
  choose?: () => Promise<string | undefined>,
) {
  w.authorize(true)
  if (req.action === 'list') return { kind: 'list' as const, ...list(w) }
  if (req.action === 'export') {
    const data = makeSettings(w, req.groups)
    const file = await choose?.()
    if (file) writeSettings(w, file, data)
    return { kind: 'export' as const, saved: !!file }
  }
  if (req.action === 'local') {
    if (describe(get(w, 'local'))?.version !== req.replace) throw Error('本機備份已改變，請重新核對')
    w.store.save(localSlot, makeSettings(w, req.groups))
    return { kind: 'list' as const, ...list(w) }
  }
  const data = req.source === 'file' ? parse(req.data ?? '') : get(w, req.source)
  if (!data) throw Error('找不到這份備份')
  const { current, selected, prefs, preview, missing, changed, previous } = buildRestore(
    w,
    data,
    req.groups,
  )
  if (!req.confirm)
    return {
      kind: 'preview' as const,
      created: data.created,
      available: available(data),
      selected,
      prefs,
      preview,
      missing,
      changed,
    }
  if (!previous || !changed.length || preview !== req.confirm)
    throw Error('設定或備份已變更，請重新預覽')
  // Save the prior groups first. A write failure leaves the active prefs untouched.
  prefs.restoreSlot = current.restoreSlot === 'a' ? 'b' : 'a'
  w.store.save('settings-before-' + prefs.restoreSlot + '.json', previous)
  w.store.save('prefs.json', { ...current, ...prefs })
  return { kind: 'applied' as const, prefs }
}
