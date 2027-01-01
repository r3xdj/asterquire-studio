export function webLinkAt(line: string, offset: number) {
  // Keep balanced parentheses in destinations such as Wikipedia URLs.
  for (const m of line.matchAll(/https?:\/\/[^\s<>"'\x60\\，。；！？「」『』（）【】]+/gi)) {
    const start = m.index
    if (start > offset) break
    if (offset > start + m[0].length) continue
    let end = m[0].length
    const unbalanced: Record<string, number> = { ')': 0, ']': 0, '}': 0 }
    for (const c of m[0]) {
      if (c === '(') unbalanced[')']--
      else if (c === '[') unbalanced[']']--
      else if (c === '{') unbalanced['}']--
      else if (Object.hasOwn(unbalanced, c)) unbalanced[c]++
    }
    while (end > 0) {
      const c = m[0][end - 1]
      if (unbalanced[c] > 0) unbalanced[c]--
      else if (!/[.,;:!]/.test(c)) break
      end--
    }
    if (offset <= start + end) return { raw: m[0].slice(0, end), from: start, to: start + end }
  }
}
