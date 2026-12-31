import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Input } from '../shared/api'
import {
  localDraftFile,
  type LocalDraft,
  type LocalDraftResult,
  type LocalSummary,
} from '../shared/local-drafts'
import { categoryParts } from '../shared/categories'
import { makeMarkdown, split, validate } from '../shared/model'
import { atomic, hash, real } from './store'
import type { Workspace } from './workspace'

// A local draft is a title and Markdown text. Never create an article identity,
// plan, attachment directory, recovery object or Git edit until explicit export.
const folder = 'local-drafts'
const maxFile = 8 * 1024 * 1024
const fileName = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.json$/
function fail(reason: string): never {
  throw Error('LOCAL_DRAFT_' + reason)
}
function checkLocation(w: Workspace) {
  w.store.assertSettled()
  // A junction between per-site folders must not merge their draft libraries.
  if ([w.store.folder, path.dirname(w.store.folder)].some((p) => fs.lstatSync(p).isSymbolicLink()))
    fail('LOCATION')
  const base = real(w.store.folder)
  const relative = path.relative(real(w.root), base)
  if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))
    fail('LOCATION')
  // A profile inside a parent checkout can be tracked even if outside w.root.
  // Check for both ordinary and linked Git worktrees.
  const dir = w.store.data(folder)
  if (fs.existsSync(dir) && path.relative(path.join(base, folder), real(dir)) !== '') fail('LOCATION')
  let current = path.join(base, folder)
  while (true) {
    if (fs.lstatSync(path.join(current, '.git'), { throwIfNoEntry: false })) fail('LOCATION')
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return dir
}
function readSingle(file: string) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat?.isFile() || stat.nlink !== 1 || stat.size > maxFile) fail('INVALID')
  const bytes = fs.readFileSync(file)
  return {
    raw: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
    version: hash(bytes),
  }
}
function open(w: Workspace, id: string, expected?: string): LocalDraft {
  const { raw, version } = readSingle(w.store.data(folder + '/' + id + '.json'))
  if (expected && version !== expected) fail('STALE')
  let record
  try {
    record = localDraftFile.parse(JSON.parse(raw))
  } catch {
    fail('INVALID')
  }
  if (record.id !== id) fail('INVALID')
  return { ...record, version }
}
function save(
  w: Workspace,
  content: Pick<LocalDraft, 'title' | 'body'>,
  previous?: LocalDraft,
  archived = false,
) {
  const { title, body } = content
  if (previous && previous.title === title && previous.body === body && previous.archived === archived)
    return previous
  const id = previous?.id ?? randomUUID()
  const result = localDraftFile.safeParse({ format: 1, id, title, body, archived, updated: Date.now() })
  if (!result.success) fail('INVALID')
  const bytes = JSON.stringify(result.data)
  const dest = w.store.data(folder + '/' + id + '.json')
  atomic(dest, bytes, previous?.version ?? null, () => {
    checkLocation(w)
    if (previous) open(w, id, previous.version)
  })
  return { ...result.data, version: hash(bytes) }
}
export function localDraft(w: Workspace, input: Input['localDraft']): LocalDraftResult {
  if (input.root !== w.root) fail('WORKSPACE')
  w.authorize()
  const dir = checkLocation(w)
  switch (input.action) {
    case 'list': {
      const items: LocalSummary[] = []
      let skipped = 0
      for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
        if (!fileName.test(name)) continue
        try {
          const { body: _, ...summary } = open(w, name.slice(0, -5))
          items.push(summary)
        } catch {
          // Isolate unreadable and future formats, never silently replace them.
          skipped++
        }
      }
      return { items: items.sort((a, b) => b.updated - a.updated), skipped }
    }
    case 'open':
      return { draft: open(w, input.ref.id, input.ref.version) }
    case 'save': {
      const previous = input.ref && open(w, input.ref.id, input.ref.version)
      if (previous?.archived) fail('STALE')
      return { draft: save(w, input, previous) }
    }
    case 'archive': {
      const previous = open(w, input.ref.id, input.ref.version)
      return { draft: save(w, previous, previous, input.archived) }
    }
    case 'import': {
      if (!input.copy || w.require(input.path).kind !== 'draft') fail('SOURCE')
      const { raw, version } = readSingle(w.store.file(input.path))
      if (version !== input.version) fail('STALE')
      let fields
      try {
        fields = validate(input.path, 'draft', raw)
      } catch {
        fail('SOURCE')
      }
      if (typeof fields.title !== 'string' || fields.encrypt || fields.locked) fail('SOURCE')
      return { draft: save(w, { title: fields.title, body: split(raw).body }) }
    }
    case 'export': {
      const draft = open(w, input.ref.id, input.ref.version)
      if (!input.copy || draft.archived) fail('STALE')
      const fields = { title: draft.title, categories: categoryParts(input.category) }
      if (!fields.categories.length || Buffer.byteLength(makeMarkdown(fields, draft.body)) > maxFile)
        fail('INVALID')
      // Re-index before checking slug collisions, including same-slug posts
      // created outside Studio. Workspace.create also guards the final write.
      w.scan()
      checkLocation(w)
      open(w, input.ref.id, input.ref.version)
      const file = w.create({ kind: 'draft', slug: input.slug, fields, body: draft.body })
      return { exported: file.path }
    }
  }
}
