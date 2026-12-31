import { isMap, isScalar, isSeq, type YAMLSeq } from 'yaml'
import type { Fields, SiteDoc } from './model'

export const legacyLists = ['certificate', 'competition', 'activity'] as const
type Legacy = (typeof legacyLists)[number]
export function editTags(doc: SiteDoc, key: (string | number)[], values: string[]) {
  const path = [...key, 'tags']
  const previous = doc.getIn(path, true)
  if (!isSeq(previous)) return doc.setIn(path, doc.createNode(values))
  const pool = [...previous.items]
  previous.items = values.map((value) => {
    const index = pool.findIndex((item) => isScalar(item) && item.value === value)
    return index < 0 ? doc.createNode(value) : pool.splice(index, 1)[0]
  })
}

type TimelineGroup = {
  source: Legacy | number
  title: string
  path: (string | number)[]
  seq: YAMLSeq
  rows: Fields[]
}

// Operate on original YAML nodes so a move also carries comments and unknown fields.
export function timelineLists(doc: SiteDoc, custom: boolean) {
  const data = doc.toJS({ maxAliasCount: 24 })
  const lists: TimelineGroup[] = []
  function add(source: Legacy | number, title: string, path: (string | number)[], rows: Fields[]) {
    const seq = doc.getIn(path, true)
    if (
      !isSeq(seq) ||
      !Array.isArray(rows) ||
      seq.items.some((node) => !isMap(node)) ||
      rows.some(
        (row) =>
          row.tags != null &&
          (!Array.isArray(row.tags) || row.tags.some((tag) => typeof tag !== 'string')),
      )
    )
      return false
    lists.push({ source, title, path, seq, rows })
    return true
  }
  if (doc.has('groups')) {
    const groups = doc.get('groups', true)
    if (!custom || !isSeq(groups)) return null
    for (const [i, node] of groups.items.entries()) {
      const group = data.groups[i]
      if (
        !isMap(node) ||
        typeof group.title !== 'string' ||
        !add(i, group.title, ['groups', i, 'items'], group.items)
      )
        return null
    }
  }
  for (const name of legacyLists) {
    if (custom && (!doc.has(name) || (Array.isArray(data[name]) && !data[name].length))) continue
    if (!add(name, '', [name], data[name])) return null
  }
  return lists
}

export function addTimelineGroup(doc: SiteDoc, title: string) {
  if (!doc.has('groups')) doc.set('groups', doc.createNode([]))
  const groups = doc.get('groups', true)
  if (!isSeq(groups)) throw Error('請先在原始碼修正清單')
  const group = doc.createNode({ title, items: [] })
  groups.add(group)
  const items = doc.getIn(['groups', groups.items.length - 1, 'items'], true)
  if (!isSeq(items)) throw Error('請先在原始碼修正清單')
  return items
}

export function moveTimelineEntry(from: YAMLSeq, index: number, to: YAMLSeq) {
  const entry = from.items[index]
  if (from === to || !isMap(entry)) return
  from.items.splice(index, 1)
  to.items.unshift(entry)
}
