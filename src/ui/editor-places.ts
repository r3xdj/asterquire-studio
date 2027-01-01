import type { Opened } from '../shared/model'

type Point = {
  raw: boolean
  anchor: number
  head: number
  page: number
  scroll: number
  left: number
  width: number
  height: number
}
type Saved = Point & { id: string; version: string; buffer?: string }
export type EditorResume = { active: string; places: Saved[] }

// Only numeric coordinates, opaque document IDs and revision checks enter
// local preferences. Never write text, paths or undo history into the snapshot.
async function fingerprint(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}
function valid(point: Saved) {
  return (
    typeof point.raw === 'boolean' &&
    [point.anchor, point.head].every((n) => Number.isSafeInteger(n) && n >= 0) &&
    [point.page, point.scroll, point.left, point.width, point.height].every(
      (n) => Number.isFinite(n) && n >= 0 && n <= 1e9,
    )
  )
}
export class EditorPlaces {
  capture?: () => void
  private marks = new WeakMap<Opened, { point: Point; text: string }>()
  set(doc: Opened, point: Point) {
    this.marks.set(doc, { point, text: doc.raw })
  }
  get(doc: Opened, raw: boolean) {
    const hit = this.marks.get(doc)
    return hit && hit.text === doc.raw && hit.point.raw === raw ? hit.point : undefined
  }
  async save(
    tabs: Opened[],
    active: string,
    changed: Opened[],
    conflicts: Set<string>,
  ): Promise<EditorResume> {
    this.capture?.()
    const dirty = new Set(changed)
    const places: Saved[] = []
    for (const doc of tabs) {
      const hit = this.marks.get(doc)
      if (!hit || hit.text !== doc.raw || conflicts.has(doc.id)) continue
      const entry: Saved = { id: doc.id, version: doc.version, ...hit.point }
      if (dirty.has(doc)) entry.buffer = await fingerprint(hit.text)
      places.push(entry)
    }
    return { active, places }
  }
  async load(
    snapshot: EditorResume | undefined,
    tabs: Opened[],
    changed: Opened[],
    conflicts: Set<string>,
  ) {
    if (!snapshot || !Array.isArray(snapshot.places)) return
    const opened = new Map(tabs.map((doc) => [doc.id, doc]))
    const dirty = new Set(changed)
    for (const point of snapshot.places.slice(0, tabs.length)) {
      const doc = opened.get(point?.id)
      if (!doc || conflicts.has(doc.id) || doc.version !== point.version || !valid(point)) continue
      if (point.buffer !== (dirty.has(doc) ? await fingerprint(doc.raw) : undefined)) continue
      const { raw, anchor, head, page, scroll, left, width, height } = point
      this.set(doc, { raw, anchor, head, page, scroll, left, width, height })
    }
    return opened.get(snapshot.active)
  }
}
