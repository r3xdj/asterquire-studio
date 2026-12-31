import { parse, postprocess, preprocess } from 'micromark'
import { math } from 'micromark-extension-math'
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
import postcss from 'postcss'
import values from 'postcss-value-parser'
import { isMap, isSeq, isScalar, parseDocument } from 'yaml'
import { split, type Entry } from '../shared/model'

type Emit = (offset: number, value: string, type: string) => void

// Keep the source document intact. The ranges below point only at URL values,
// never at surrounding markup, alt text, comments or neighboring fields.
export function htmlURLs(
  raw: string,
  start: number,
  emit: Emit,
  visit?: (node: DefaultTreeAdapterMap['element']) => void,
) {
  const tree = parseFragment(raw, { sourceCodeLocationInfo: true })
  const nodes: DefaultTreeAdapterMap['node'][] = [tree]
  while (nodes.length) {
    const node = nodes.pop()!
    if ('childNodes' in node) nodes.push(...node.childNodes)
    if (!('attrs' in node)) continue
    visit?.(node)
    for (const attr of node.attrs) {
      const loc = node.sourceCodeLocation?.attrs?.[attr.name]
      if (!loc || !['src', 'poster', 'href'].includes(attr.name)) continue
      const from = loc.startOffset
      const src = raw.slice(from, loc.endOffset)
      const m = /^[^=\s]+\s*=\s*(["']?)(.*)\1$/s.exec(src)
      if (m && m[2])
        emit(
          start + loc.endOffset - m[1].length - m[2].length,
          m[2],
          node.tagName === 'img' ? 'HTML 圖片' : 'HTML 連結',
        )
    }
  }
}
function markdown(raw: string, start: number, emit: Emit) {
  const events = postprocess(
    parse({ extensions: [math()] })
      .document()
      .write(preprocess()(raw, undefined, true)),
  )
  let images = 0
  for (const [phase, t] of events) {
    if (t.type === 'image') images += phase === 'enter' ? 1 : -1
    if (phase !== 'enter') continue
    const at = t.start.offset
    const text = raw.slice(at, t.end.offset)
    if (t.type === 'resourceDestinationString' || t.type === 'definitionDestinationString')
      emit(
        start + at,
        text,
        t.type === 'definitionDestinationString'
          ? 'Markdown 參考定義'
          : images
            ? 'Markdown 圖片'
            : 'Markdown 連結',
      )
    if (t.type === 'htmlText' || t.type === 'htmlFlow') htmlURLs(text, start + at, emit)
  }
}
function yaml(raw: string, start: number, emit: Emit) {
  const doc = parseDocument(raw)
  if (doc.errors.length) throw Error('無法解析 YAML')
  function inspect(node: unknown, key: string) {
    if (isSeq(node)) for (const item of node.items) inspect(item, key)
    if (isMap(node)) for (const item of node.items) inspect(item.value, String(item.key))
    if (
      !isScalar(node) ||
      typeof node.value !== 'string' ||
      !node.range ||
      node.type?.startsWith('BLOCK')
    )
      return
    if (
      !/^(?:cover|avatar|image|photo|picture|thumbnail|poster|icon|background|href|src|url|logo|banner|img)$/i.test(
        key,
      )
    )
      return
    const [a, b] = node.range
    const text = raw.slice(a, b)
    const padding = text.startsWith("'") || text.startsWith('"') ? 1 : 0
    if (text.slice(padding, text.length - padding) === node.value)
      emit(start + a + padding, node.value, 'YAML · ' + key)
  }
  inspect(doc.contents, '')
}
export function cssURLs(raw: string, start: number, emit: Emit) {
  const sheet = postcss.parse(raw, { from: undefined })
  sheet.walkAtRules(/^import$/i, (rule) => {
    const ref = /^(?:url\(\s*)?["']?([^"'\s)]+)/i.exec(rule.params)?.[1]
    if (ref) emit(start, ref, 'CSS 樣式表')
  })
  css(raw, emit, sheet)
}
function css(raw: string, emit: Emit, sheet = postcss.parse(raw, { from: undefined })) {
  sheet.walkDecls((d) => {
    const start = d.source?.start?.offset
    if (start === undefined) return
    const base = start + d.prop.length + (d.raws.between || ':').length
    const value = d.raws.value?.raw ?? d.value
    if (raw.slice(base, base + value.length) !== value) return
    values(value).walk((item) => {
      if (item.type !== 'function' || item.value.toLowerCase() !== 'url') return
      const arg = item.nodes.find((i) => i.type === 'word' || i.type === 'string')
      if (arg) emit(base + arg.sourceIndex + (arg.type === 'string' ? 1 : 0), arg.value, 'CSS 圖片')
      return false
    })
  })
}
export function mediaRanges(entry: Entry, raw: string, emit: Emit) {
  if (entry.kind === 'data' || /\.ya?ml$/i.test(entry.path)) return yaml(raw, 0, emit)
  if (entry.path === 'src/lib/appearance.json') {
    const data = parseDocument(raw)
    if (!data.errors.length)
      for (const key of ['light', 'dark', 'logo']) {
        const value = data.getIn(['art', key], true)
        if (!isScalar(value) || !value.range || typeof value.value !== 'string') continue
        const [start, end] = value.range
        if (raw.slice(start + 1, end - 1) === value.value)
          emit(start + 1, value.value, '站台圖片 · ' + key)
      }
    return
  }
  if (entry.kind === 'code') {
    if (/\.html$/i.test(entry.path)) htmlURLs(raw, 0, emit)
    if (/\.css$/i.test(entry.path)) css(raw, emit)
    return
  }
  const { header, body, prefix, yaml: head } = split(raw)
  yaml(head, prefix.length, emit)
  markdown(body, header.length, emit)
}
