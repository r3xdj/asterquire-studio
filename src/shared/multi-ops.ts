import type { Designer, DesignBlock as Block } from './appearance-schema'
import { boxFor, type Box } from './box-layout'
import { withBox, arrangeRow } from './frame-ops'
import { isFree } from './designer'
export function groupMembers(list: Block[], item: Block, mobile: boolean) {
  const group = boxFor(item, mobile).group
  return group ? list.filter((b) => boxFor(b, mobile).group === group) : [item]
}
// A member may be moved across lanes, removed or merged by a single-item edit.
export function cleanGroups(list: Block[]) {
  return list.map((item) => {
    let next = item
    for (const mobile of [false, true]) {
      const box = boxFor(item, mobile)
      if (box.group && groupMembers(list, item, mobile).length === 1)
        next = withBox(next, mobile, { ...box, group: undefined, groupName: undefined })
    }
    return next
  })
}
export function chosenBlocks(
  list: Block[],
  current: Block[],
  item: Block,
  mobile: boolean,
  anchor: string,
  keys: { range?: boolean; additive?: boolean; inside?: boolean },
) {
  if (keys.inside) return [item]
  const whole = groupMembers(list, item, mobile)
  const start = list.findIndex((b) => b.id === anchor),
    end = list.indexOf(item)
  if (keys.range && start >= 0) {
    const range = list.slice(Math.min(start, end), Math.max(start, end) + 1)
    const set = new Set(range.flatMap((b) => groupMembers(list, b, mobile)))
    return list.filter((b) => set.has(b) || (keys.additive && current.includes(b)))
  }
  if (!keys.additive) return whole
  const remove = whole.every((b) => current.includes(b))
  const next = list.filter((b) => (whole.includes(b) ? !remove : current.includes(b)))
  return next.length ? next : [item]
}
export function moveTogether(list: Block[], members: Block[], before: string) {
  const rest = list.filter((b) => !members.includes(b))
  const pos = before ? rest.findIndex((b) => b.id === before) : rest.length
  if (pos < 0) return list
  return [...rest.slice(0, pos), ...members, ...rest.slice(pos)]
}
export function nudgeSelection(list: Block[], members: Block[], mobile: boolean, up: boolean) {
  const step = up ? -1 : 1
  const ref = up ? members[0] : members[members.length - 1]
  const outside = list[list.indexOf(ref) + step]
  if (!outside) return list
  const neighbors = groupMembers(list, outside, mobile).filter((b) => !members.includes(b))
  const after = list
    .slice(list.indexOf(neighbors[neighbors.length - 1]) + 1)
    .find((b) => !members.includes(b))
  return moveTogether(list, members, up ? neighbors[0].id : after?.id || '')
}
function freshKey(list: Block[], mobile: boolean) {
  let n = 1
  while (
    list.some(
      (b) =>
        boxFor(b, mobile).group === 'bundle' + n ||
        boxFor(b, mobile).row?.startsWith('rbundle' + n + '_'),
    )
  )
    n++
  return { group: 'bundle' + n, groupName: '群組 ' + n }
}
export function duplicateSelection(d: Designer, list: Block[], members: Block[], mobile: boolean) {
  if (!members.every(isFree) || list.length + members.length > 32) return
  const all = [...d.main, ...d.sidebar]
  const used = new Set(all.map((b) => b.id))
  const group = freshKey(all, mobile)
  const copies = members.map((b) => {
    let i = 1
    while (used.has(b.kind + i)) i++
    const id = b.kind + i
    used.add(id)
    const box = boxFor(b, mobile)
    return withBox({ ...b, id, box: undefined, phone: undefined }, mobile, {
      ...box,
      ...group,
      row: box.row
        ? 'r' + group.group + '_' + members.findIndex((m) => boxFor(m, mobile).row === box.row)
        : undefined,
    })
  })
  const out = list.slice()
  out.splice(list.indexOf(members[members.length - 1]) + 1, 0, ...copies)
  return { list: out, ids: copies.map((b) => b.id) }
}

export function applySelection(
  list: Block[],
  members: Block[],
  mobile: boolean,
  op: string,
  value?: string | number,
) {
  const get = (b: Block) => boxFor(b, mobile)
  const change = (b: Block, patch: Box) => withBox(b, mobile, { ...get(b), ...patch })
  const map = (f: (b: Block, i: number) => Box) =>
    list.map((b) => (members.includes(b) ? change(b, f(b, members.indexOf(b))) : b))
  const first = members[0]
  if (!first || members.length < 2) return list
  if (op === 'up' || op === 'down') return nudgeSelection(list, members, mobile, op === 'up')
  if (op === 'group') {
    if (get(first).group && members.every((b) => get(b).group === get(first).group)) return list
    const key = freshKey(list, mobile)
    return map(() => key)
  }
  if (op === 'name')
    return map(() => ({
      groupName:
        String(value || '')
          .trim()
          .slice(0, 48) || '群組',
    }))
  if (op === 'ungroup') return map(() => ({ group: undefined, groupName: undefined }))
  if (op === 'horizontal' || op === 'vertical') {
    const n = members.length
    if (
      op === 'horizontal' &&
      (n > 4 || members.some((b) => b.kind === 'hero' || b.kind === 'feed' || b.id === 'content'))
    )
      return list
    const rest = list.filter((b) => !members.includes(b))
    rest.splice(list.indexOf(first), 0, ...members)
    const aligned = arrangeRow(
      rest,
      members,
      mobile,
      op === 'horizontal' ? members.map(() => 12 / n) : [],
    )
    return aligned.map((b) => {
      const i = members.findIndex((m) => m.id === b.id)
      if (i < 0) return b
      return change(
        b,
        op === 'horizontal'
          ? { width: 100, x: 0, gap: 0, alignY: 'start' }
          : { alignY: 'start', gap: i === 0 ? get(b).gap : Number(value ?? 0) },
      )
    })
  }

  if (['left', 'center', 'right'].includes(op))
    return map((b) => {
      const width = get(b).width ?? b.width ?? 100 - (get(b).x ?? 0)
      return { width, x: Math.round((100 - width) * (op === 'left' ? 0 : op === 'center' ? 0.5 : 1)) }
    })
  if (op === 'start' || op === 'middle' || op === 'end' || op === 'stretch') {
    const alignY = op === 'middle' ? 'center' : op
    return map(() => ({ alignY, gap: 0 }))
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (op === 'width') return map((b) => ({ width: value, x: Math.min(get(b).x ?? 0, 100 - value) }))
    if (op === 'height' || op === 'padding') return map(() => ({ [op]: value }))
  }
  return list
}
