import { same } from './state'
import type { Entry } from './model'

export type Card = {
  id: string
  title: string
  stage: number
  date: string
  notes: string
  localOnly?: boolean
  shared?: boolean
  syncTitle?: string
  shareRepo?: string
  auto?: boolean
  priority?: number
  category?: string
  articleId?: string
  target: number
}
type Board = { cards: Card[]; dismissed: string[] }
export const stages = ['靈感', '草稿', '校稿', '待發布']
export type Destination = { stage: number; before?: string }
export type PlanRequest = { base: Card; pending: Card; destination: Destination }

export function place(cards: Card[], id: string, where: Destination) {
  const i = cards.findIndex((c) => c.id === id)
  if (i < 0 || where.before === id || !Number.isInteger(where.stage) || !stages[where.stage]) return
  const before = cards.find((c) => c.id === where.before)
  if (where.before && before?.stage !== where.stage) return
  const [item] = cards.splice(i, 1)
  item.stage = where.stage
  const j = before ? cards.indexOf(before) : cards.length
  cards.splice(j, 0, item)
}

export function due(card: Card, today: string) {
  return !card.date
    ? 'unscheduled'
    : card.date < today
      ? 'late'
      : card.date === today
        ? 'now'
        : 'future'
}
export function filtered(
  cards: Card[],
  entries: Entry[],
  query: string,
  status: string,
  today: string,
) {
  const byId = new Map(entries.map((e) => [e.id, e]))
  const q = query.trim().toLowerCase()
  return cards.filter((c) => {
    const linked = byId.get(c.articleId || '')
    const matched = [
      c.title,
      c.notes,
      c.category,
      linked?.title,
      linked?.slug,
      ...(linked?.categories || []),
    ]
      .join(' ')
      .toLowerCase()
      .includes(q)
    if (!matched || !status) return matched
    if (status === 'urgent') return c.priority === 2
    if (status === 'missing') return !!c.articleId && !linked
    if (status === 'soon') return ['late', 'now'].includes(due(c, today))
    return String(c.stage) === status || due(c, today) === status
  })
}

// Keep generated draft cards subordinate to explicit plans. Never erase edited cards.
export function reconcile(board: Board, entries: Entry[], uuid: () => string) {
  const retained = new Set(
    board.cards.filter((c) => !c.auto || c.shared || c.notes).map((c) => c.articleId),
  )
  const drafts = new Map(
    entries.filter((e) => e.kind === 'draft' || e.kind === 'locked-draft').map((e) => [e.id, e]),
  )
  let changed = false
  const result = board.cards.filter((c) => {
    const id = c.articleId
    if (!id || !c.auto || c.shared || c.notes) return true
    if (retained.has(id) || board.dismissed.includes(id)) {
      changed = true
      return false
    }
    retained.add(id)
    const e = drafts.get(id)
    if (e && c.title !== e.title) {
      c.title = e.title
      changed = true
    }
    return true
  })
  for (const e of drafts.values()) {
    if (retained.has(e.id) || board.dismissed.includes(e.id)) continue
    result.push({
      id: uuid(),
      articleId: e.id,
      title: e.title,
      stage: 1,
      auto: true,
      notes: '',
      date: '',
      target: 0,
    })
    changed = true
  }
  if (changed) board.cards = result
  return changed
}
function capture(board: Board, id: string) {
  const index = board.cards.findIndex((c) => c.id === id)
  return {
    card: index < 0 ? undefined : { ...board.cards[index] },
    index,
    prev: board.cards[index - 1]?.id,
    next: index < 0 ? undefined : board.cards[index + 1]?.id,
  }
}
type Snapshot = ReturnType<typeof capture>
type Change = {
  id: string
  from: Snapshot
  to: Snapshot
  flags: { id: string; from: boolean; to: boolean }[]
}
function setFlag(board: Board, id: string, value: boolean) {
  board.dismissed = board.dismissed.filter((x) => x !== id)
  if (value) board.dismissed.push(id)
}
export class PlanHistory {
  private past: Change[] = []
  private future: Change[] = []
  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }
  change(board: Board, id: string, run: () => void, keepLink = false) {
    const from = capture(board, id),
      old = new Set(board.dismissed)
    run()
    const to = capture(board, id)
    if (same(from, to)) return
    // Undoing a move that created a draft never unlinks the new manuscript.
    if (keepLink && from.card && to.card?.articleId) from.card = { ...to.card, stage: from.card.stage }
    const flags = [...new Set([...old, ...board.dismissed])]
      .map((id) => ({ id, from: old.has(id), to: board.dismissed.includes(id) }))
      .filter((f) => f.from !== f.to)
    this.past.push({ id, from, to, flags })
    if (this.past.length > 100) this.past.shift()
    this.future = []
  }
  step(board: Board, redo = false) {
    const stack = redo ? this.future : this.past
    const action = stack.at(-1)
    if (!action) return
    const { id, flags } = action
    const start = redo ? action.from : action.to,
      end = redo ? action.to : action.from
    const now = capture(board, id)
    const incoming = end.card && { ...end.card }
    if (start.card && end.card && now.card) {
      // Preserve changes from a later article refresh or a settings sync to unrelated fields.
      const keys = new Set([
        ...Object.keys(start.card),
        ...Object.keys(end.card),
        ...Object.keys(now.card),
      ] as (keyof Card)[])
      for (const k of keys) {
        if (start.card[k] === end.card[k]) {
          if (Object.hasOwn(now.card, k)) Reflect.set(incoming!, k, now.card[k])
          else Reflect.deleteProperty(incoming!, k)
        } else if (start.card[k] !== now.card[k])
          throw Error('這張計畫已在其他地方更新，未覆蓋較新的內容')
      }
    } else if (!same(start.card, now.card)) throw Error('卡片已變動，未覆蓋其他版本')
    const moved = start.index !== end.index || start.card?.stage !== end.card?.stage
    if (now.index >= 0) board.cards.splice(now.index, 1)
    if (incoming) {
      const anchor = board.cards.findIndex((c) => c.id === end.next)
      const prior = board.cards.findIndex((c) => c.id === end.prev)
      const slot = !moved ? now.index : anchor >= 0 ? anchor : prior >= 0 ? prior + 1 : end.index
      board.cards.splice(Math.max(0, slot), 0, incoming)
    }
    for (const flag of flags) setFlag(board, flag.id, redo ? flag.to : flag.from)
    stack.pop()
    ;(redo ? this.past : this.future).push(action)
    return id
  }
}
export function editPlan(
  board: Board,
  history: PlanHistory,
  base: Card,
  edited?: Card,
  where?: Destination,
  keepLink = false,
) {
  const live = board.cards.find((c) => c.id === base.id)
  if (!live || !same(base, live)) throw Error('計畫已更新，請重新開啟後再修改')
  if (edited?.stage && !edited.articleId) throw Error('請先建立或連結原稿')
  history.change(
    board,
    base.id,
    () => {
      if (base.articleId !== edited?.articleId && base.articleId) setFlag(board, base.articleId, true)
      if (!edited) {
        board.cards.splice(board.cards.indexOf(live), 1)
        return
      }
      if (edited.articleId) setFlag(board, edited.articleId, false)
      Object.assign(live, edited, { auto: false })
      if (where || edited.stage !== base.stage) {
        const dest = where ?? { stage: edited.stage }
        place(
          board.cards,
          base.id,
          dest.before && !board.cards.some((c) => c.id === dest.before && c.stage === dest.stage)
            ? { stage: edited.stage }
            : dest,
        )
      }
    },
    keepLink,
  )
}

export function reconnect(cards: Card[], entries: Entry[], ...collections: string[][]) {
  let changed = false
  const available = new Map<string, Entry | null>()
  for (const e of entries) {
    const key = e.planKey || e.localKey
    if (key) available.set(key, available.has(key) ? null : e)
  }
  for (const ids of collections) {
    const next = new Set<string>()
    for (const id of ids) {
      const match = id.startsWith('missing-') ? available.get(id.slice(8)) : null
      next.add(match?.id ?? id)
      if (match) changed = true
    }
    if (changed) ids.splice(0, ids.length, ...next)
  }
  for (const card of cards) {
    if (!card.articleId?.startsWith('missing-')) continue
    const e = available.get(card.articleId.slice(8))
    if (!e) continue
    card.articleId = e.id
    if (card.title === '原稿待拉取') card.title = e.title
    changed = true
  }
  return changed
}
