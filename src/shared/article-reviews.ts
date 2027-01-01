import { z } from 'zod'
import { article, type Entry } from './model'

// Keep article identity and dates in the local workspace, without a manuscript
// path, title or excerpt. An empty next date marks a completed one-off review.
const day = z.iso.date().refine((value) => !value.startsWith('0000'))
const record = z
  .strictObject({
    next: z.union([day, z.literal('')]),
    last: day.optional(),
    months: z.union([z.literal(6), z.literal(12)]).optional(),
  })
  .refine((value) => !!value.next || (!!value.last && !value.months))
export type ReviewSchedule = z.infer<typeof record>
export type ReviewDates = Record<string, ReviewSchedule>
export function localDay(now = new Date()) {
  return [
    String(now.getFullYear()).padStart(4, '0'),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
}
export function reviewAfter(start: string, months: 6 | 12) {
  // Advance from day one, then clamp at the end of the target month.
  const date = new Date(day.parse(start) + 'T00:00:00Z')
  const wanted = date.getUTCDate()
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0)
  date.setUTCDate(Math.min(date.getUTCDate(), wanted))
  return day.parse(date.toISOString().slice(0, 10))
}
export function reviewFor(reviews: unknown, id: string) {
  if (!reviews || typeof reviews !== 'object' || !Object.hasOwn(reviews, id)) return
  return record.safeParse((reviews as Record<string, unknown>)[id]).data
}
export function reviewQueue(entries: readonly Entry[], reviews: unknown, today = localDay()) {
  if (!reviews) return []
  const items: (ReviewSchedule & { entry: Entry; due: boolean })[] = []
  for (const entry of entries) {
    if (!article(entry.kind)) continue
    const item = reviewFor(reviews, entry.id)
    if (item?.next) items.push({ ...item, entry, due: item.next <= today })
  }
  return items.sort(
    (a, b) => a.next.localeCompare(b.next) || a.entry.title.localeCompare(b.entry.title),
  )
}
type Change =
  { action: 'schedule'; next: string; months?: 6 | 12 } | { action: 'complete' } | { action: 'remove' }
export function updateReview(
  reviews: ReviewDates | undefined,
  id: string,
  change: Change,
  today = localDay(),
): ReviewDates {
  const old = reviewFor(reviews, id)
  if (
    reviews !== undefined &&
    (!reviews ||
      typeof reviews !== 'object' ||
      Array.isArray(reviews) ||
      (Object.hasOwn(reviews, id) && !old))
  )
    throw Error('Unsupported review data')
  const result = { ...reviews }
  if (change.action === 'remove') delete result[id]
  else if (change.action === 'complete') {
    if (!old?.next) throw Error('No pending review')
    result[id] = record.parse(
      old.months
        ? { last: today, months: old.months, next: reviewAfter(today, old.months) }
        : { last: today, next: '' },
    )
  } else
    result[id] = record.parse({
      ...(old?.last ? { last: old.last } : {}),
      ...(change.months ? { months: change.months } : {}),
      next: day.parse(change.next),
    })
  return result
}
