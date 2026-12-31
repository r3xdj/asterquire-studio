import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'

export function menuQuery(state: EditorState, pos: number) {
  const line = state.doc.lineAt(pos)
  const text = state.sliceDoc(line.from, pos)
  // A separator is intentional. A slash inside prose, a path or email is literal.
  const match = /(?:^|[\s（(，。！？：、])([/@])([\p{L}\p{N}_.+#-]{0,120})$/u.exec(text)
  if (!match) return null
  const from = pos - match[2].length - 1
  const tree = ensureSyntaxTree(state, pos, 12)
  if (!tree) return null
  // Use the outer Markdown tree even when the cursor is inside an embedded language.
  for (let node = tree.resolve(from, 1); node; node = node.parent!) {
    if (/Code|Link|URL|HTML|Image|Autolink/.test(node.name)) return null
  }
  const prefix = text.slice(0, from - line.from)
  if (/^(?: {4}|\t)|(?:^|\s)https?:\/\/\S*$/i.test(prefix)) return null
  if ((prefix.match(/(?<!\\)\x60+/g)?.length ?? 0) % 2) return null
  if (/\[[^\]]*$|\]\([^)]*$|<[^>]*$/.test(prefix)) return null
  // Ignore escaped delimiters, inline code and fenced examples when determining math scope.
  const before = state.sliceDoc(0, from)
  let display = false,
    inline = false
  for (const m of before.matchAll(/\$+/g)) {
    const offset = m.index!
    let back = offset
    while (back && before[back - 1] === '\\') back--
    if ((offset - back) % 2) continue
    let skip = false
    for (let node = tree.resolve(offset, 1); node; node = node.parent!)
      if (/Code|HTML|URL/.test(node.name)) {
        skip = true
        break
      }
    if (skip) continue
    if (m[0].length === 2) {
      display = !display
      inline = false
    } else if (!display && offset >= line.from) inline = !inline
  }
  if (display || inline) return null
  return { from, trigger: match[1], term: match[2].toLowerCase() }
}
