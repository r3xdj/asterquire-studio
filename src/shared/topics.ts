import { isMap, isScalar, isSeq, type YAMLSeq } from 'yaml'
import type { Fields, SiteDoc } from './model'

export const filterKeys = ['category', 'tag'] as const
type FilterKey = (typeof filterKeys)[number]

export function hasTimelineFilters(fields: Fields) {
  const has = ({ filters }: Fields) =>
    !!filters && filterKeys.some((key) => Object.hasOwn(filters, key))
  return has(fields) || (Array.isArray(fields.groups) && fields.groups.some(has))
}

function filterPath(group?: number) {
  return group === undefined ? ['filters'] : ['groups', group, 'filters']
}

export function timelineFilter(doc: SiteDoc, key: FilterKey, group?: number) {
  const read = (index?: number) => {
    const value = doc.getIn([...filterPath(index), key])
    return typeof value === 'boolean' ? value : undefined
  }
  const global = read() ?? true
  const local = group === undefined ? undefined : read(group)
  return { global, local, visible: local ?? global }
}

export function editTimelineFilter(
  doc: SiteDoc,
  key: FilterKey,
  value: boolean | undefined,
  group?: number,
) {
  const path = filterPath(group)
  const previous = doc.getIn(path, true)
  if (previous === undefined) {
    if (value !== undefined) doc.setIn(path, doc.createNode({ [key]: value }))
    return
  }
  if (!isMap(previous)) throw Error('請先在原始碼修正篩選設定')
  if (value === undefined) {
    previous.delete(key)
    if (!previous.items.length && !previous.comment && !previous.commentBefore && !previous.anchor)
      doc.deleteIn(path)
  } else previous.set(key, value)
}

export function editableTimelineFilters(doc: SiteDoc, group?: number) {
  const node = doc.getIn(filterPath(group), true)
  return (
    node === undefined ||
    (isMap(node) && filterKeys.every((key) => !node.has(key) || typeof node.get(key) === 'boolean'))
  )
}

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
