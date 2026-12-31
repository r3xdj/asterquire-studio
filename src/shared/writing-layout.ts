import { z } from 'zod'

const palette = z.partialRecord(
  z.enum(['bg', 'side', 'rail', 'line', 'text', 'mut', 'accent', 'sel', 'green']),
  z.string().regex(/^#[a-f\d]{6}$/i),
)
export const layout = z.strictObject({
  colors: z.strictObject({ light: palette.optional(), dark: palette.optional() }).optional(),
  accent: z.enum(['violet', 'lagoon', 'amber', 'rose', 'sky']),
  family: z
    .string()
    .min(1)
    .max(72)
    .regex(/^[\p{L}\p{M}\p{N} ._-]+$/u)
    .optional(),
  face: z.enum(['default', 'sans', 'serif', 'mono', 'ink']),
  measure: z.number().int().min(0).max(120),
  tracking: z.number().int().min(0).max(15),
  tab: z.union([z.literal(2), z.literal(4), z.literal(8)]),
  wrap: z.boolean(),
  numbers: z.boolean(),
  activeLine: z.boolean(),
  folding: z.boolean(),
  trailing: z.boolean(),
  matches: z.boolean(),
  hints: z.boolean(),
  media: z.boolean(),
  readingSpeed: z.number().int().min(100).max(1000),
})
export type Layout = z.infer<typeof layout>
export const standard: Layout = {
  accent: 'violet',
  face: 'default',
  measure: 0,
  tracking: 0,
  tab: 2,
  wrap: true,
  numbers: true,
  activeLine: true,
  folding: true,
  trailing: false,
  matches: false,
  hints: true,
  media: true,
  readingSpeed: 400,
}
export const styles: Record<string, Layout> = {
  預設: standard,
  技術筆記: { ...standard, accent: 'sky', face: 'mono', tab: 4, trailing: true, matches: true },
  詩與散文: {
    ...standard,
    accent: 'rose',
    face: 'ink',
    measure: 36,
    tracking: 7,
    numbers: false,
    activeLine: false,
    folding: false,
    hints: false,
    media: false,
  },
  長篇小說: {
    ...standard,
    accent: 'amber',
    face: 'serif',
    measure: 42,
    tracking: 4,
    numbers: false,
    hints: false,
    media: false,
  },
  校稿: {
    ...standard,
    accent: 'lagoon',
    face: 'sans',
    measure: 48,
    tracking: 3,
    trailing: true,
    matches: true,
    hints: false,
    media: false,
  },
}
export const saved = z
  .array(z.strictObject({ name: z.string().trim().min(1).max(24), layout }))
  .max(12)
  .refine((items) => new Set(items.map((x) => x.name)).size === items.length)
export type Layouts = z.infer<typeof saved>
export function readLayout(value: unknown) {
  return layout.safeParse(value).data ?? { ...standard }
}
export function readLayouts(value: unknown) {
  return saved.safeParse(value).data ?? []
}
