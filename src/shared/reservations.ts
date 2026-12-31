import { z } from 'zod'
import type { Entry } from './model'
const label = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .regex(/^[^\x00-\x1f]+$/)
const slot = z.object({ order: z.number().int().min(0).max(1000000), title: label }).strict()
export const plan = z.object({ name: label, slots: z.array(slot).max(1000) }).strict()
export const manifest = z
  .object({ version: z.literal(1), series: z.array(plan).max(1000) })
  .strict()
  .superRefine(({ series }, ctx) => {
    if (new Set(series.map((s) => s.name)).size !== series.length)
      ctx.addIssue({ code: 'custom', message: '系列名稱重複' })
    for (const { slots } of series)
      if (new Set(slots.map((s) => s.order)).size !== slots.length)
        ctx.addIssue({ code: 'custom', message: '預訂篇序重複' })
  })
export const planFile = 'src/lib/series-plan.json'
export const articleFile = 'src/pages/[...slug].astro'
export type Slot = z.infer<typeof slot>
export type Plan = z.infer<typeof plan>
export function legacyTitle(body: string) {
  const legacy = body.match(/^\s*# 系列文章目錄\r?\n\r?\n(?:第[一二三]篇：\[[^\n]+\n)+/)?.[0]
  return legacy?.match(/第三篇：\[([^\]]+)\]\(#系列文章目錄\)：撰寫中/)?.[1]
}
export function withLegacy(plans: Plan[], members: Entry[]) {
  const merged = new Map(plans.map((p) => [p.name, p]))
  for (const m of members) {
    if (m.kind !== 'post' || m.unpublished || !m.series || !m.pendingChapter || merged.has(m.series))
      continue
    merged.set(m.series, { name: m.series, slots: [{ order: 3, title: m.pendingChapter }] })
  }
  return [...merged.values()]
}
export const nextNumber = (members: Entry[], slots: Slot[]) =>
  Math.max(0, ...members.map((m) => m.order ?? 0), ...slots.map((s) => s.order)) + 1
export function vacant(slots: Slot[], members: Entry[]) {
  return slots.filter((slot) => !members.some((m) => m.order === slot.order))
}
export function assignNumbers(start: number, count: number, blocked: number[]) {
  const skip = new Set(blocked)
  let i = start
  return Array.from({ length: count }, () => {
    while (skip.has(i)) i++
    return i++
  })
}
