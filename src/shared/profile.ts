import { z } from 'zod'
import { intervals } from './autosave'
import { retentionDays } from './retention'
import { settings } from './state'
import { templateList } from './templates'

export const groupNames = {
  appearance: '外觀與字體',
  writing: '定時儲存與版本期限',
  pins: '釘選',
  planning: '寫作計畫與私人備忘',
  templates: '正文範本與片段',
}
export type Group = keyof typeof groupNames
export const groups = Object.keys(groupNames) as Group[]
const selection = z
  .array(z.enum(groups))
  .min(1)
  .max(groups.length)
  .refine((a) => new Set(a).size === a.length)
export const maxProfileBytes = 24 * 1024 * 1024
export const backupRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('local'), groups: selection, replace: z.string().optional() }),
  z.strictObject({ action: z.literal('export'), groups: selection }),
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({
    action: z.literal('restore'),
    source: z.enum(['local', 'previous', 'file']),
    data: z.string().max(maxProfileBytes).optional(),
    groups: selection,
    confirm: z.string().optional(),
  }),
])
export type ProfileRequest = z.infer<typeof backupRequest>

const sha = z.string().regex(/^[0-9a-f]{64}$/)
const identity = z.union([z.uuid(), z.string().regex(/^missing-[a-f0-9]{64}$/)])
const references = z
  .array(identity)
  .max(20000)
  .refine((ids) => new Set(ids).size === ids.length)
const card = z.strictObject({
  id: z.uuid(),
  title: z.string().max(8192),
  notes: z.string().max(1000000),
  date: z.union([z.literal(''), z.iso.date()]),
  stage: z.number().int().min(0).max(3),
  auto: z.boolean().optional(),
  localOnly: z.boolean().optional(),
  priority: z.number().int().min(0).max(2).optional(),
  target: z.number().int().min(0).max(100000000),
  articleId: identity.optional(),
  category: z.string().max(8192).optional(),
})
export const fileSchema = z
  .strictObject({
    format: z.literal('asterquire-settings'),
    version: z.literal(1),
    created: z.iso.datetime(),
    refs: z.record(identity, sha),
    appearance: settings.optional(),
    writing: z
      .strictObject({
        autosave: z.strictObject({
          enabled: z.boolean(),
          seconds: z.number().refine((n) => intervals.some((i) => i === n)),
          scope: z.enum(['articles', 'content', 'all']),
        }),
        retention: z.number().refine((n) => retentionDays(n) === n),
      })
      .optional(),
    templates: templateList.optional(),
    pins: references.optional(),
    planning: z
      .strictObject({
        cards: z
          .array(card)
          .max(10000)
          .refine((cards) => new Set(cards.map((c) => c.id)).size === cards.length),
        dismissed: references,
      })
      .optional(),
  })
  .refine((a) => groups.some((k) => a[k] !== undefined))
export type SettingsFile = z.infer<typeof fileSchema>
