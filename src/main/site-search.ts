import { randomUUID } from 'node:crypto'
import { diffLines } from 'diff'
import { article, locked, privateDiff, split, type Entry, type Patch } from '../shared/model'
import {
  hitLimit,
  type Hit,
  type Review,
  type SearchOptions,
  type SearchPage,
} from '../shared/site-search'
import { scanLines } from './search-worker'
import type { Change } from './store'
import type { Workspace } from './workspace'

type Session = {
  controller: AbortController
  options: SearchOptions
  versions: Map<string, string>
  page?: SearchPage
  plan?: { token: string; changes: Change[]; check: () => void }
}
const sessions = new WeakMap<Workspace, Session>()
const receipts = new WeakMap<Workspace, string>()
const sensitive = (e: Entry) =>
  !!(locked(e.kind) || e.unpublished || e.ignoredDraft || privateDiff(e.path))
const permitted = (e: Entry, options: SearchOptions) =>
  (e.kind !== 'code' || options.code) &&
  (!sensitive(e) || options.private) &&
  !/(^|\/)(?:\.env(?:\.|$)|\.post-passwords\.json$)/i.test(e.path)
// Exclude the entire document, including context and any automatically updated references.
const credentials = (raw: string) =>
  /(?:^|[\s,{])["']?(?:[\w-]{0,64}[_-])?(?:password|passwd|secret|(?:access|refresh|auth)?token|api[_-]?key|private[_-]?key|authorization)["']?[ \t]*[:=]|-----BEGIN [ A-Z]*PRIVATE KEY-----/im.test(
    raw,
  )
const stale = (): never => {
  throw Error('SEARCH_STALE')
}

export function cancelText(w: Workspace) {
  sessions.get(w)?.controller.abort()
  sessions.delete(w)
}

export async function findText(
  w: Workspace,
  options: SearchOptions,
  patches: Patch[],
): Promise<SearchPage> {
  cancelText(w)
  const controller = new AbortController()
  const versions = new Map<string, string>()
  const state: Session = { controller, options, versions }
  sessions.set(w, state)
  const pending = new Map(patches.map((p) => [p.path, p.raw]))
  function* documents() {
    for (const entry of w.list()) {
      if (!permitted(entry, options)) continue
      const path = entry.path
      const edit = pending.get(path)
      const { raw, version } = edit === undefined ? w.open(path) : { raw: edit, version: entry.version }
      if (credentials(raw)) continue
      let bodyStart = 0
      if (article(entry.kind) || entry.kind === 'page') {
        try {
          const { header } = split(raw)
          if (!options.private && /^(?:draft:\s*true|published:\s*false)\b/im.test(header)) continue
          bodyStart = header.split('\n').length - 1
        } catch {
          // Keep malformed drafts searchable so they can be repaired.
        }
      }
      versions.set(path, version)
      yield { path, raw, bodyStart }
    }
  }
  const rows = await scanLines(options, documents(), controller.signal).catch((error) => {
    if (sessions.get(w) === state) sessions.delete(w)
    throw error
  })
  if (sessions.get(w) !== state) return stale()
  const hits = rows.slice(0, hitLimit).map((row) => {
    const entry = w.require(row.path)
    if (!permitted(entry, options) || versions.get(row.path) !== entry.version) return stale()
    return { ...row, sensitive: sensitive(entry) }
  })
  const token =
    w.canEdit() && options.replacement !== null && !patches.length ? randomUUID() : undefined
  const page = { hits, truncated: rows.length > hitLimit, token }
  if (token) state.page = page
  else sessions.delete(w)
  return page
}

function writable(w: Workspace) {
  w.authorize()
  if (Object.keys(w.store.load('buffers.json', {})).length) throw Error('SEARCH_PENDING')
}
function current(w: Workspace, path: string, version: string | null) {
  const doc = w.open(path)
  if (doc.version !== version || w.require(path).version !== version) return stale()
  return doc.raw
}

const batchLimit = 16 * 1024 * 1024
function changesFor(w: Workspace, state: Session, selected: number[]) {
  const groups = new Map<string, Hit[]>()
  if (new Set(selected).size !== selected.length) return stale()
  for (const index of selected) {
    const hit = state.page?.hits[index]
    if (!hit || hit.insert === undefined || hit.insert === hit.text) return stale()
    const list = groups.get(hit.path) ?? []
    list.push(hit)
    groups.set(hit.path, list)
  }
  if (!selected.length || groups.size > 100) throw Error('SEARCH_LARGE')
  const patches: Patch[] = []
  let size = 0
  for (const [path, hits] of groups) {
    const version = state.versions.get(path)!
    const original = current(w, path, version)
    size += Buffer.byteLength(original)
    if (size > batchLimit) throw Error('SEARCH_LARGE')
    let raw = '',
      cursor = 0
    for (const hit of hits.sort((a, b) => a.offset - b.offset)) {
      if (hit.offset < cursor || !original.startsWith(hit.text, hit.offset)) return stale()
      raw += original.slice(cursor, hit.offset) + hit.insert!
      cursor = hit.offset + hit.text.length
    }
    patches.push({ path, version, raw: raw + original.slice(cursor) })
  }
  try {
    return w.planReplacement(patches)
  } catch {
    // Schema/parser errors can quote private source.
    throw Error('SEARCH_INVALID')
  }
}

export function previewText(w: Workspace, token: string, indices: number[]): Review {
  const state = sessions.get(w)
  if (!state?.page?.token || token !== state.page.token) return stale()
  state.plan = undefined
  writable(w)
  const changes = changesFor(w, state, indices)
  const files: Review['files'] = []
  let size = 0,
    length = 0
  const deadline = Date.now() + 1500
  for (const edit of changes) {
    if (!edit.bytes || !permitted(w.require(edit.path), state.options)) throw Error('SEARCH_SCOPE')
    size += edit.bytes.length
    if (size > batchLimit || changes.length > 100 || Date.now() >= deadline) throw Error('SEARCH_LARGE')
    const before = current(w, edit.path, edit.before)
    const after = edit.bytes.toString('utf8')
    if (before === after) continue
    if (credentials(before) || credentials(after)) throw Error('SEARCH_SCOPE')
    const parts = diffLines(before, after, { maxEditLength: 2000, timeout: 150 })
    if (!parts) throw Error('SEARCH_LARGE')
    const lines: Review['files'][number]['lines'] = []
    let old = 1,
      next = 1
    for (const part of parts) {
      if (part.added || part.removed) {
        length += part.value.length
        if (length > 512_000) throw Error('SEARCH_LARGE')
        const added = !!part.added
        part.value
          .replace(/\n$/, '')
          .split('\n')
          .forEach((text, i) =>
            lines.push({ line: (added ? next : old) + i, added, text: text.replace(/\r$/, '') }),
          )
      }
      if (!part.added) old += part.count
      if (!part.removed) next += part.count
    }
    files.push({ path: edit.path, lines })
  }
  if (!files.length) throw Error('SEARCH_UNCHANGED')
  const review = randomUUID()
  state.plan = { token: review, changes, check: w.store.watchRecovery() }
  return { token: review, files }
}

// Only opaque, single-use review IDs cross IPC. Never accept edited bytes at apply time.
export function applyText(w: Workspace, token: string) {
  const plan = sessions.get(w)?.plan
  if (!plan || plan.token !== token) return stale()
  sessions.delete(w)
  writable(w)
  plan.check()
  for (const edit of plan.changes) current(w, edit.path, edit.before)
  const id = w.store.commit('跨檔取代', plan.changes)
  if (!id) return stale()
  receipts.set(w, id)
  w.scan()
  return id
}

export function undoText(w: Workspace, id: string) {
  if (receipts.get(w) !== id) return stale()
  writable(w)
  w.restore(id)
  receipts.delete(w)
  cancelText(w)
}
