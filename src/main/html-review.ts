import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
import { contentHTML } from './content-html.mjs'

// Compare author markup with the bundled Theme policy. Do not import a site's
// JavaScript, execute HTML, fetch resources or return manuscript text.
function elements(source: string) {
  const queue: DefaultTreeAdapterMap['childNode'][] = parseFragment(source, {
    sourceCodeLocationInfo: true,
  })
    .childNodes.slice()
    .reverse()
  const result: DefaultTreeAdapterMap['element'][] = []
  while (queue.length) {
    const el = queue.pop()!
    if (!('tagName' in el)) continue
    if (el.sourceCodeLocation?.startTag) result.push(el)
    for (let i = el.childNodes.length - 1; i >= 0; i--) queue.push(el.childNodes[i])
  }
  return result
}

export function htmlReview(raw: string, allowEmbed: boolean) {
  const filtered = contentHTML(raw, allowEmbed)
  const lines = new Map<number, 'tag' | 'attribute'>()
  if (filtered === raw) return lines
  const kept = new Map<string, ReturnType<typeof elements>>()
  for (const el of elements(filtered).reverse()) {
    let group = kept.get(el.tagName)
    if (!group) kept.set(el.tagName, (group = []))
    group.push(el)
  }
  for (const el of elements(raw)) {
    const loc = el.sourceCodeLocation!
    const result = kept.get(el.tagName)?.pop()
    if (!result) lines.set(loc.startLine, 'tag')
    else
      for (const a of el.attrs) {
        // A standalone approved embed defers src until the reader selects a theme.
        const key = el.tagName === 'iframe' && a.name === 'src' ? 'data-light' : a.name
        const attr = result.attrs.find((b) => b.name === key)
        if (
          !attr ||
          (a.value !== attr.value && !['open', 'controls', 'allowfullscreen'].includes(a.name))
        ) {
          const at = loc.attrs?.[a.name]?.startLine || loc.startLine
          if (!lines.has(at)) lines.set(at, 'attribute')
        }
      }
  }
  return lines
}
