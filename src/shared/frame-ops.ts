import type { Designer, DesignBlock } from './appearance-schema'
import { boxFor, orderFor, isHidden, type Box } from './box-layout'
import { zones } from './designer'
export function deviceView(base: Designer, mobile: boolean): Designer {
  if (!mobile) return base
  const lane = (blocks: DesignBlock[]) =>
    orderFor(blocks, true).map((b) => ({ ...b, hidden: isHidden(b, true) }))
  return {
    ...base,
    main: lane(base.main),
    sidebar: lane(base.sidebar),
    side: base.phoneSide ?? (base.side === 'top' ? 'top' : 'bottom'),
  }
}
// Match by id so a phone reorder never overwrites the desktop order.
export function commitPhone(base: Designer, view: Designer, next: Designer) {
  const result: Designer = {
    ...next,
    side: base.side,
    phoneSide: view.side !== next.side ? (next.side === 'top' ? 'top' : 'bottom') : base.phoneSide,
  }
  for (const z of zones) {
    const ordered = next[z]
    const different =
      ordered.some((b) => b.phone?.group || b.phone?.row) ||
      ordered.length !== view[z].length ||
      ordered.some((b, i) => b.id !== view[z][i].id)
    const items = ordered.map((b, i) => {
      const original = base[z].find((a) => a.id === b.id)
      const phone = { ...b.phone }
      if (different) phone.order = i
      if (!original || b.hidden !== isHidden(original, true)) phone.hidden = b.hidden
      return {
        ...b,
        hidden: original?.hidden ?? true,
        phone: Object.keys(phone).length ? phone : undefined,
      }
    })
    const ids = base[z].map((b) => b.id)
    result[z] = [
      ...ids.map((id) => items.find((b) => b.id === id)!).filter(Boolean),
      ...items.filter((b) => !ids.includes(b.id)),
    ]
  }
  return result
}
export function withBox(b: DesignBlock, mobile: boolean, box: Box): DesignBlock {
  return {
    ...b,
    [mobile ? 'phone' : 'box']: Object.values(box).some((v) => v != null) ? box : undefined,
  }
}
export function rowOf(list: DesignBlock[], b: DesignBlock, mobile: boolean) {
  const key = boxFor(b, mobile).row
  if (!key) return [b]
  let i = list.indexOf(b),
    j = i
  while (i > 0 && boxFor(list[i - 1], mobile).row === key) i--
  while (j + 1 < list.length && boxFor(list[j + 1], mobile).row === key) j++
  return list.slice(i, j + 1)
}
export function arrangeRow(
  list: DesignBlock[],
  members: DesignBlock[],
  mobile: boolean,
  spans: number[],
) {
  let n = 1
  while (list.some((b) => boxFor(b, mobile).row === 'row' + n)) n++
  return list.map((b) => {
    const i = members.indexOf(b)
    if (i < 0) return b
    return withBox(b, mobile, {
      ...boxFor(b, mobile),
      row: spans.length ? 'row' + n : undefined,
      span: spans[i],
    })
  })
}
export function splitRow(
  d: Designer,
  zone: 'main' | 'sidebar',
  b: DesignBlock,
  mobile: boolean,
  n: number,
) {
  const list = [...d[zone]],
    members = [b]
  if (list.length + n - 1 > 32) return
  for (let i = 1; i < n; i++) {
    let k = 1
    while ([...list, ...d.main, ...d.sidebar].some((t) => t.id === 'text' + k)) k++
    const item: DesignBlock = {
      id: 'text' + k,
      kind: 'text',
      title: '第 ' + (i + 1) + ' 欄',
      tone: 'panel',
      hidden: false,
    }
    members.push(item)
    list.splice(list.indexOf(b) + i, 0, item)
  }
  return arrangeRow(
    list,
    members,
    mobile,
    members.map(() => 12 / n),
  )
}

// Join compatible notes only after an explicit confirmation. Never silently discard
// a URL, HTML, hidden item, or content that only one breakpoint should show.
export function mergedNotes(list: DesignBlock[], members: DesignBlock[]) {
  const first = members[0]
  if (
    !first ||
    members.length < 2 ||
    members.some(
      (b) =>
        b.kind !== 'text' ||
        b.hidden ||
        isHidden(b, true) ||
        b.href ||
        b.link ||
        (b.format ?? 'plain') !== (first.format ?? 'plain') ||
        b.format === 'html',
    )
  )
    return
  const text = members
    .flatMap((b, i) => {
      const title =
        b.title && i
          ? first.format === 'markdown'
            ? '### ' + b.title.replace(/[\\`*_{}[\]()#+.!<>~-]/g, '\\$&')
            : b.title
          : undefined
      return [title, b.text].filter(Boolean)
    })
    .join('\n\n')
  if (text.length > 12000 || (!text && !first.title)) return
  const clean = (box?: Box) => (box ? { ...box, row: undefined, span: undefined } : undefined)
  return list.flatMap((b) =>
    b === first
      ? [{ ...b, text, box: clean(b.box), phone: clean(b.phone) }]
      : members.includes(b)
        ? []
        : [b],
  )
}
