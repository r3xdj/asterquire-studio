import { z } from 'zod'
import type { Kind } from './model'
export const intervals = [5, 10, 15, 30, 60, 120, 300, 600] as const
const config = z.strictObject({
  enabled: z.boolean(),
  seconds: z.number().refine((value) => intervals.some((n) => n === value)),
  scope: z.enum(['articles', 'content', 'all']),
})
export type Autosave = z.infer<typeof config>
export function autosaveConfig(input?: unknown): Autosave {
  const parsed = config.safeParse(input)
  return parsed.success ? parsed.data : { enabled: false, seconds: 30, scope: 'articles' }
}
export const inScope = (scope: Autosave['scope'], kind: Kind) =>
  kind === 'code'
    ? scope === 'all'
    : ['page', 'data', 'private-page'].includes(kind)
      ? scope !== 'articles'
      : true
export const intervalName = (n: number) => (n >= 60 ? n / 60 + ' 分鐘' : n + ' 秒')
export type Skip = { path: string; message: string; conflict?: boolean }
