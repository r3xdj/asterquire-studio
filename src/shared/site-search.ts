import { z } from 'zod'

export const hitLimit = 250
const singleLine = z
  .string()
  .max(1000)
  .regex(/^[^\r\n\0]*$/u)
export const searchOptions = z.strictObject({
  query: singleLine.refine((s) => s.length > 0),
  regex: z.boolean(),
  exact: z.boolean(),
  code: z.boolean(),
  private: z.boolean(),
  replacement: singleLine.nullable(),
})
export type SearchOptions = z.infer<typeof searchOptions>
export type Match = {
  line: number
  column: number
  offset: number
  text: string
  before: string
  after: string
  insert?: string
  context: { line: number; text: string }[]
}
export type Hit = Match & { path: string; sensitive: boolean }
export type SearchPage = { token?: string; hits: Hit[]; truncated: boolean }
export type Review = {
  token: string
  files: { path: string; lines: { line: number; added: boolean; text: string }[] }[]
}
export const selection = z.strictObject({
  token: z.uuid(),
  indices: z
    .array(
      z
        .int()
        .min(0)
        .max(hitLimit - 1),
    )
    .min(1)
    .max(hitLimit),
})
