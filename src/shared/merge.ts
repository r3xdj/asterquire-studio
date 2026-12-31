import { diff3Merge } from 'node-diff3'

export type Choice = 'local' | 'disk' | 'base' | 'both'
export type Divergence = { local: string; disk: string; base: string; line: number }
type Part = string | Divergence

// Capture separators in the tokens. No normalisation of Markdown hard breaks,
// final newlines, BOM, code indent or CRLF when selecting a whole side.
const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? []
export function threeWay(base: string | undefined, local: string, disk: string) {
  if (base === undefined || Math.max(base.length, local.length, disk.length) > 1_000_000) return
  const [a, o, b] = [local, base, disk].map(lines)
  // Bound Hunt–McIlroy's repeated-line matching cost on generated/long files.
  const counts = new Map<string, number>()
  for (const line of o) counts.set(line, (counts.get(line) ?? 0) + 1)
  let cost = 0
  for (const side of [a, b]) {
    for (const line of side) {
      cost += counts.get(line) ?? 0
      if (cost > 2_000_000) return
    }
  }
  const parts: Part[] = diff3Merge<string>(a, o, b).map((region) => {
    if (region.ok) return region.ok.join('')
    const c = region.conflict
    return { local: c.a.join(''), disk: c.b.join(''), base: c.o.join(''), line: c.oIndex + 1 }
  })
  const conflicts = parts.filter((part): part is Divergence => typeof part !== 'string')
  const eol = base.includes('\r\n') ? '\r\n' : '\n'
  function compose(choices: Readonly<Record<number, Choice>>) {
    let i = 0
    return parts
      .map((part) => {
        if (typeof part === 'string') return part
        const choice = choices[i++] ?? 'local'
        if (choice !== 'both') return part[choice]
        return (
          part.local + (part.local && part.disk && !part.local.endsWith('\n') ? eol : '') + part.disk
        )
      })
      .join('')
  }
  return { conflicts, compose }
}
