import { isMap, isScalar, isSeq, Scalar, type YAMLMap } from 'yaml'
import { parseYAML, siteText } from './model'
import { stickies } from './schema'

type Board = ReturnType<typeof stickies.parse>
type Note = Board['notes'][number]
type Choice = 'local' | 'remote' | 'both'
export type StickyConflict = { key: string; id: string; field: string; both: boolean }
type Resolve = (id: string, field: string, both: boolean) => Choice | undefined

const invalid = '便利貼格式無效或含不支援的欄位，已停止合併。'
const fields = ['date', 'state', 'text', 'title', 'label', 'pinned', 'color'] as const
const equal = (a: Note, b: Note) => fields.every((field) => a[field] === b[field])
const same = (a: Board, b: Board) =>
  a.intro === b.intro &&
  a.notes.length === b.notes.length &&
  a.notes.every((note, i) => note.id === b.notes[i].id && equal(note, b.notes[i]))

function read(raw: string) {
  const { doc, fields } = parseYAML(raw)
  const data = stickies.parse(fields)
  const seq = doc.get('notes', true)
  if (doc.warnings.length || !isSeq(seq)) throw Error(invalid)
  const byId = new Map<string, Note>()
  const nodes = new Map<string, YAMLMap>()
  data.notes.forEach((note, i) => {
    const node = seq.items[i]
    if (!isMap(node)) throw Error(invalid)
    byId.set(note.id, note)
    nodes.set(note.id, node)
  })
  return { raw, doc, data, seq, byId, nodes }
}
// Only an explicit comparison may reveal the selected field. Do not include
// these values in the ordinary conflict summary or error messages.
export function stickyValue(raw: string, conflict: StickyConflict): string | null {
  try {
    const { data, byId } = read(raw)
    const { id, field } = conflict
    if (!id) return field === 'intro' ? data.intro : data.notes.map((n) => n.id).join('\n')
    const note = byId.get(id)
    if (!note) return null
    const key = fields.find((k) => k === field)
    if (!key) return JSON.stringify(note, null, 2)
    return note[key] === undefined ? null : String(note[key])
  } catch {
    throw Error(invalid)
  }
}
type Parsed = ReturnType<typeof read>

// Keep the original scalar styles and comments where possible. Verify that YAML
// aliases or a structural change didn't affect any other field before returning.
function write(board: Board, local: Parsed, remote: Parsed) {
  if (same(local.data, board)) return local.raw
  if (same(remote.data, board)) return remote.raw
  const { doc, seq } = local
  doc.set('intro', board.intro)
  seq.items = board.notes.map((note) => {
    const node = local.nodes.get(note.id) ?? remote.nodes.get(note.id)
    if (!node) {
      const copy = doc.createNode(note)
      // Keep the date a string even in readers using YAML 1.1.
      const date = copy.get('date', true)
      if (isScalar(date)) date.type = Scalar.QUOTE_DOUBLE
      return copy
    }
    for (const key of fields) {
      if (note[key] === undefined) node.delete(key)
      else if (node.get(key) !== note[key]) node.set(key, note[key])
    }
    return node
  })
  const raw = siteText(local.raw, doc)
  if (!same(read(raw).data, board)) throw Error(invalid)
  return raw
}

// Keep the order of common IDs from the side that reordered them. Insert the
// other side's new IDs immediately before their next surviving common neighbor.
function ordered(
  base: Parsed,
  local: Parsed,
  remote: Parsed,
  kept: Map<string, Note>,
  resolve: Resolve,
) {
  const ids = (source: Parsed) => [...source.byId.keys()].filter((id) => kept.has(id))
  const left = ids(local)
  const right = ids(remote)
  const common = (id: string) => local.byId.has(id) && remote.byId.has(id)
  const before = ids(base).filter(common).join(',')
  const l = left.filter(common).join(',')
  const r = right.filter(common).join(',')
  let primary = l === before ? right : left
  let secondary = primary === left ? right : left
  let conflict = l !== r && l !== before && r !== before
  const positions = new Map(primary.map((id, i) => [id, i]))
  let previous = -1,
    inserting = false
  for (const id of secondary) {
    const index = positions.get(id)
    if (index === undefined) inserting = true
    else {
      if (inserting && index < previous) conflict = true
      previous = index
      inserting = false
    }
  }
  if (conflict) {
    primary = resolve('', 'order', false) === 'remote' ? right : left
    secondary = primary === left ? right : left
  }
  const runs = new Map<string, string[]>()
  let pending: string[] = []
  for (const id of secondary) {
    if (!common(id)) pending.push(id)
    else if (pending.length) {
      runs.set(id, pending)
      pending = []
    }
  }
  return primary.flatMap((id) => [...(runs.get(id) ?? []), id]).concat(pending)
}

function copyId(id: string, reserved: Set<string>) {
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? '-copy' : '-copy-' + i
    const next = id.slice(0, 64 - suffix.length) + suffix
    if (reserved.has(next)) continue
    reserved.add(next)
    return next
  }
}

// On any unresolved conflict, raw remains byte-for-byte local. Callers must
// retain all three inputs and re-run with choices before allowing a write.
export function mergeStickies(
  base: string,
  local: string,
  remote: string,
  choices: Record<string, Choice> = {},
): { raw: string; conflicts: StickyConflict[] } {
  try {
    const old = read(base),
      left = read(local),
      right = read(remote)
    const conflicts: StickyConflict[] = []
    const keyOf = (id: string, field: string) => (id ? id + ':' + field : field)
    const pick = (key: string) => (Object.hasOwn(choices, key) ? choices[key] : undefined)
    const resolve: Resolve = (id, field, both) => {
      const key = keyOf(id, field)
      const choice = pick(key)
      if (choice === 'local' || choice === 'remote' || (choice === 'both' && both)) return choice
      conflicts.push({ key, id, field, both })
      return undefined
    }

    let intro = left.data.intro
    if (intro === old.data.intro) intro = right.data.intro
    else if (right.data.intro !== old.data.intro && right.data.intro !== intro) {
      if (resolve('', 'intro', false) === 'remote') intro = right.data.intro
    }

    const keys = new Set([...old.byId.keys(), ...left.byId.keys(), ...right.byId.keys()])
    const reserved = new Set(keys)
    const kept = new Map<string, Note>()
    const copies = new Map<string, Note>()
    for (const id of keys) {
      const before = old.byId.get(id),
        l = left.byId.get(id),
        r = right.byId.get(id)
      if (!l && !r) continue
      if (!l || !r) {
        const survivor = (l ?? r)!
        if (!before) kept.set(id, survivor)
        else if (!equal(before, survivor)) {
          const choice = resolve(id, 'deleted', false)
          if (choice === (l ? 'local' : 'remote')) kept.set(id, survivor)
        }
        continue
      }
      // "Both" is a note-level choice even when offered on an individual
      // field: preserve each complete version once, never publish the copy.
      const chooseNote = (choice: Choice | undefined) => {
        if (choice === 'both') {
          copies.set(id, { ...l, id: copyId(id, reserved), state: 'draft' })
        }
        kept.set(id, choice === 'local' ? l : r)
      }
      if (!before) {
        chooseNote(resolve(id, 'added', true))
        continue
      }
      // Publication on one side is not consent to publish material added to
      // a draft or archived note on the other side. Decide the entire note.
      const unpublished = l.state === 'public' ? r : l
      const published = unpublished === l ? r : l
      if (
        before.state !== 'public' &&
        published.state === 'public' &&
        unpublished.state !== 'public' &&
        fields.some(
          (k) => k !== 'state' && before[k] !== unpublished[k] && unpublished[k] !== published[k],
        )
      ) {
        chooseNote(resolve(id, 'publication', true))
        continue
      }
      const overlap = fields.filter((k) => l[k] !== r[k] && l[k] !== before[k] && r[k] !== before[k])
      if (overlap.some((k) => pick(keyOf(id, k)) === 'both')) {
        chooseNote('both')
        continue
      }
      const merged = { ...l }
      for (const k of fields) {
        if (l[k] === r[k] || r[k] === before[k]) continue
        if (l[k] !== before[k] && resolve(id, k, true) !== 'remote') continue
        if (r[k] === undefined) delete merged[k]
        else Object.assign(merged, { [k]: r[k] })
      }
      kept.set(id, merged)
    }
    const order = ordered(old, left, right, kept, resolve)
    if (conflicts.length) return { raw: local, conflicts }
    const notes = order.flatMap((id) => {
      const copy = copies.get(id)
      return copy ? [kept.get(id)!, copy] : [kept.get(id)!]
    })
    return { raw: write(stickies.parse({ intro, notes }), left, right), conflicts }
  } catch {
    // Parser and schema exceptions can include YAML fragments and input values.
    throw Error(invalid)
  }
}
