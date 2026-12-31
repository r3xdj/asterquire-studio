import { libraryPath, librarySchema, type Catalogue, ideaSchema } from '../shared/collections'
import type { Input } from '../shared/api'
import { version, read, hash } from './store'
import type { Workspace } from './workspace'
import { z } from 'zod'
// Books saved by pre-theme projects remain unpublished. Never drop the
// author's original sections, metadata or notes while loading an older file.
function readCatalogue(file: string) {
  const raw = JSON.parse(read(file))
  if (Array.isArray(raw?.books))
    for (const book of raw.books) if (book?.visibility === 'demo') book.visibility = 'draft'
  return librarySchema.parse(raw)
}
export function catalogue(w: Workspace) {
  const file = w.store.file(libraryPath)
  const rev = version(file)
  const data: Catalogue = rev
    ? readCatalogue(file)
    : { version: 1, books: [], notes: [] }
  return { rev, data }
}
export function saveCatalogue(w: Workspace, { data, rev }: Input['bindBooks']) {
  w.authorize()
  const current = catalogue(w)
  if (current.rev !== rev) throw Error('文庫已從其他地方修改。請先保留這次內容，再重新載入。')
  if (JSON.stringify(data) !== JSON.stringify(current.data)) {
    w.store.commit('文庫 · 編排與手記', [
      { path: libraryPath, before: rev, bytes: Buffer.from(JSON.stringify(data, null, 2) + '\n') },
    ])
  }
  return catalogue(w)
}
export function newWorkSlot(
  w: Workspace,
  edition: NonNullable<Input['create']['edition']>,
  slug: string,
) {
  const { data, rev } = catalogue(w)
  const book = data.books.find((b) => b.id === edition.id)
  const part = book?.sections[edition.section]
  if (rev !== edition.rev || !book || !part) throw Error('書目已變更，請重新載入後再建立作品')
  if (book.sections.some((s) => s.works.some((a) => a.slug === slug)))
    throw Error('這本書已有相同代號，請換個作品代號')
  // A new manuscript cannot go live through an already published volume before review.
  part.works.push({ slug, hidden: book.visibility !== 'draft' })
  return {
    path: libraryPath,
    before: rev,
    bytes: Buffer.from(JSON.stringify(librarySchema.parse(data), null, 2) + '\n'),
  }
}
// Included in the same transaction as an article move, including undo.
export function relinkWorks(w: Workspace, from: string, to: string) {
  if (from === to) return []
  const { data, rev } = catalogue(w)
  if (!rev) return []
  const before = JSON.stringify(data)
  for (const b of data.books) {
    for (const part of b.sections) for (const work of part.works) if (work.slug === from) work.slug = to
    for (const key of ['cover', 'back'] as const) {
      const url = b[key]
      if (url.startsWith('/' + from + '/')) b[key] = '/' + to + url.slice(from.length + 1)
    }
  }
  for (const note of data.notes) if (note.slug === from) note.slug = to
  if (JSON.stringify(data) === before) return []
  if (!librarySchema.safeParse(data).success)
    throw Error('新網址已在文庫中使用，請先處理重複收錄或手記')
  return [{ path: libraryPath, before: rev, bytes: Buffer.from(JSON.stringify(data, null, 2) + '\n') }]
}
// Kept outside the source tree, the preview mirror and the cloud sync allowlist.
export function ideas(w: Workspace, { docId, plans }: Input['ideas']) {
  const key = 'novel-ideas/' + hash(docId) + '.json'
  if (plans) w.store.save(key, plans)
  return z.array(ideaSchema).parse(w.store.load(key, []))
}
