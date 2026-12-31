import { z } from 'zod'

const root = z.string().min(1).max(32768)
const version = z.string().regex(/^[0-9a-f]{64}$/)
const ref = z.strictObject({ id: z.uuid(), version })
const content = {
  title: z
    .string()
    .min(1)
    .max(240)
    .regex(/^[^\r\n\0]+$/)
    .refine((t) => !!t.trim()),
  body: z
    .string()
    .max(1_000_000)
    .refine((t) => !t.includes('\0')),
}
export const localDraftFile = z.strictObject({
  format: z.literal(1),
  id: z.uuid(),
  updated: z.number().int().nonnegative(),
  archived: z.boolean(),
  ...content,
})
export const localDraftRequest = z.discriminatedUnion('action', [
  z.strictObject({ root, action: z.literal('list') }),
  z.strictObject({ root, action: z.literal('open'), ref }),
  z.strictObject({ root, action: z.literal('save'), ref: ref.optional(), ...content }),
  z.strictObject({ root, action: z.literal('archive'), ref, archived: z.boolean() }),
  z.strictObject({
    root,
    action: z.literal('import'),
    path: z.string().max(4096),
    version,
    copy: z.literal(true),
  }),
  z.strictObject({
    root,
    action: z.literal('export'),
    ref,
    copy: z.literal(true),
    slug: z.string().trim().min(1).max(120),
    category: z.string().trim().min(1).max(500),
  }),
])
export type LocalDraft = z.infer<typeof localDraftFile> & { version: string }
export type LocalSummary = Omit<LocalDraft, 'body'>
export type LocalDraftResult =
  { items: LocalSummary[]; skipped: number } | { draft: LocalDraft } | { exported: string }
