import { z } from 'zod'
export const template = z.strictObject({
  name: z.string().trim().min(1).max(80),
  body: z.string().min(1).max(50000),
})
// Layout defaults are for local authoring and explicit JSON exports only.
// The private repository contract still accepts just name and body.
const localTemplate = template.extend({
  preset: z
    .strictObject({
      category: z.string().trim().min(1).max(512),
      mode: z.enum(['', 'poem', 'essay', 'photo', 'postcard', 'carousel']),
    })
    .optional(),
})
export const templateList = z
  .array(localTemplate)
  .max(100)
  .refine((list) => new Set(list.map((i) => i.name)).size === list.length)
export type Template = z.infer<typeof localTemplate>

// Only explicitly reviewed Markdown can enter the separate settings repository.
// Reject recognizable credential, machine path and environment markers on both ends.
const privateMarker =
  /(?:\.post-passwords\.json|-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:github_pat_|gh[pousr]_|sk-)[a-z0-9_-]{12,}|\b(?:password|passwd|passphrase|access[_-]?token|authorization|api[_-]?key|secret|token|private[_-]?key)\b["']?\s*[:=]|(?:密碼|金鑰)\s*[：:=]|\bprocess\.env\b|\bimport\.meta\.env\b|(?:^|[\s('"\x60])(?:[a-z]:[\\/]|\/(?:Users|home)\/)|\x00)/im
export function templateProblem(t: Template) {
  if (!t.body.trim()) return '範本正文不可空白'
  if (
    /^\s*(?:export\s+)?[A-Z_][A-Z0-9_]{2,}=[^\n]+/m.test(t.body) ||
    privateMarker.test(t.name + '\n' + t.body)
  )
    return '疑似包含私人設定、憑證或本機路徑，請移除後再分享。'
  return ''
}
export const sharedTemplate = template.refine((t) => !templateProblem(t))
export const sharedLibrary = z
  .record(z.uuid(), sharedTemplate)
  .refine((items) => Object.keys(items).length <= 100)
export type Library = z.infer<typeof sharedLibrary>
export type TemplateChange = {
  id: string
  value: Template | null
  previous: Template | null
  repo: string
}
export function availableTemplates(local: Template[], shared: Library = {}) {
  if (!Object.keys(shared).length) return local
  const list = [...local]
  const used = new Set(local.map((t) => t.name))
  for (const [id, t] of Object.entries(shared).sort(([a], [b]) => a.localeCompare(b))) {
    if (list.some((v) => v.name === t.name && v.body === t.body)) continue
    let name = t.name
    if (used.has(name)) {
      name += ' · 同步 ' + id.slice(0, 6)
      while (used.has(name)) name += '⁺'
    }
    used.add(name)
    list.push({ ...t, name })
  }
  return list
}
