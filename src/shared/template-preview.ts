import { article, locked, split, validate, type Opened } from './model'
import { templateProblem, type Template } from './templates'

export type Capture =
  | { ok: true; body: string }
  | { ok: false; reason: 'protected' | 'unavailable' | 'oversized' | 'sensitive' }
export function captureBody(doc: Pick<Opened, 'raw' | 'kind' | 'path'>): Capture {
  if (!article(doc.kind) || locked(doc.kind)) return { ok: false, reason: 'protected' }
  try {
    const fields = validate(doc.path, doc.kind, doc.raw)
    if (fields.encrypt || fields.locked) return { ok: false, reason: 'protected' }
    const { body } = split(doc.raw)
    if (!body.trim()) return { ok: false, reason: 'unavailable' }
    if (body.length > 50000) return { ok: false, reason: 'oversized' }
    if (templateProblem({ name: '', body })) return { ok: false, reason: 'sensitive' }
    return { ok: true, body }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}

// Select by display name, but freeze the exact version reviewed by the writer.
// A Cloud update may replace or remove a named template while the form is open.
export function templateSelection(templates: Template[], name: string) {
  const template = templates.find((item) => item.name === name)
  return { name, template: template && structuredClone(template) }
}
export function templateChanged(
  selection: ReturnType<typeof templateSelection>,
  templates: Template[],
) {
  if (!selection.name) return false
  const previous = selection.template
  const current = templates.find((item) => item.name === selection.name)
  return (
    !previous ||
    !current ||
    current.body !== previous.body ||
    current.preset?.mode !== previous.preset?.mode ||
    current.preset?.category !== previous.preset?.category
  )
}
