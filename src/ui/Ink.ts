import { localOrigin } from '../shared/site-origin'
import { Decoration, EditorView, hoverTooltip } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint'
import { Facet, type EditorState } from '@codemirror/state'
import type { BlockModule } from '../shared/appearance-schema'
import { moduleLookup, formatModuleTitle } from '../shared/module-rules'

import katex from 'katex'
import 'katex/dist/katex.min.css'
import { pageURL, type Entry } from '../shared/model'
export const moduleCommands = Facet.define<BlockModule[], ReturnType<typeof moduleLookup>>({
  combine: (items) => moduleLookup(items[0] ?? []),
})
type Span = { from: number; to: number; kind: string; value?: string }
const voidTags = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' '),
)
const skip = new Set([
  'InlineCode',
  'CodeBlock',
  'FencedCode',
  'URL',
  'Autolink',
  'LinkTitle',
  'CommentBlock',
  'Comment',
  'Escape',
])
const memo = new WeakMap<EditorState, ReturnType<typeof read>>()
function read(state: EditorState) {
  const src = state.doc.toString(),
    spans: Span[] = [],
    errors: Diagnostic[] = []
  const masked = src.split('')
  function hide(from: number, to: number) {
    for (let i = from; i < to; i++) if (masked[i] !== '\n') masked[i] = ' '
  }
  function mark(from: number, to: number, kind: string, value?: string) {
    if (to > from) spans.push({ from, to, kind, value })
  }
  function warn(from: number, to: number, message: string) {
    errors.push({ from, to, severity: 'warning', message })
  }
  syntaxTree(state).iterate({
    enter: (n) => {
      if (n.name === 'Image') {
        const url = n.node.getChild('URL')
        if (url) mark(n.from, n.to, 'image', src.slice(url.from, url.to))
      }
      if (n.name === 'QuoteMark') mark(n.from, n.to, 'token')
      if (n.name === 'InlineCode') mark(n.from, n.to, 'inline')
      if (n.name === 'Strikethrough') mark(n.from, n.to, 'strike')
      if (n.name === 'EmphasisMark' || n.name === 'StrikethroughMark') hide(n.from, n.to)
      if (skip.has(n.name)) {
        hide(n.from, n.to)
        return false
      }
    },
  })
  // Preserve offsets including astral characters. Skip code, URLs and escaped delimiters.
  let math: { at: number; size: number } | undefined
  for (const m of masked.join('').matchAll(/\\[$*]|\${1,2}|\n/g)) {
    const at = m.index!,
      tag = m[0]
    if (tag.startsWith('\\')) {
      hide(at, at + 2)
      continue
    }
    if (tag === '\n') {
      if (math?.size === 1) {
        warn(math.at, math.at + 1, '行內公式缺少結尾 $')
        math = undefined
      }
      continue
    }
    if (!math) {
      math = { at, size: tag.length }
      continue
    }
    if (tag.length !== math.size) continue
    mark(
      math.at,
      at + tag.length,
      tag.length === 1 ? 'math' : 'display',
      src.slice(math.at + tag.length, at),
    )
    hide(math.at, at + tag.length)
    math = undefined
  }
  if (math) warn(math.at, math.at + math.size, '公式未閉合，請補上 ' + '$'.repeat(math.size))
  const containers: Span[] = [],
    html: Span[] = [],
    em: Span[] = []
  const text = masked.join('')
  for (const m of text.matchAll(
    /^[ \t>]*(:{3,})[ \t]*([^\n]*)|<!--[\s\S]*?-->|<\/?[A-Za-z][\w:-]*(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>|\*+|~~|\n[ \t]*\n/gm,
  )) {
    const token = m[0],
      from = m.index!,
      to = from + token.length
    if (m[1]) {
      const start = from + token.indexOf(':')
      if (m[2].trim()) {
        containers.push({ from: start, to: start + m[1].length, kind: m[1] })
        const command = m[2].trim().split(/\s+/)[0]
        const at = to - m[2].length + m[2].indexOf(command)
        if (/^[a-z][a-z0-9_-]*$/i.test(command)) mark(at, at + command.length, 'token', command)
      } else if ((containers.at(-1)?.kind.length ?? Infinity) <= m[1].length) containers.pop()
      else warn(start, start + m[1].length, '找不到對應的容器開頭')
      mark(start, to, 'token')
    } else if (token.startsWith('<!--')) continue
    else if (token[0] === '<') {
      const name = token.match(/^<\/?([\w:-]+)/)![1].toLowerCase()
      if (voidTags.has(name) || token.endsWith('/>')) continue
      if (!token.startsWith('</')) html.push({ from, to, kind: name })
      else if (html.at(-1)?.kind === name) html.pop()
      else warn(from, to, '找不到相符的 <' + name + '> 或 HTML 巢狀順序不符')
    } else if (token.startsWith('\n')) flush()
    else {
      const before = src[from - 1] || ' ',
        after = src[to] || ' '
      const line = state.doc.lineAt(from).text
      if (
        /^\s*(?:\*\s*){3,}$/.test(line) ||
        (/\s/.test(before) && /\s/.test(after)) ||
        (/\d/.test(before) && /\d/.test(after))
      )
        continue
      if (em.at(-1)?.kind === token && !/\s/.test(before)) em.pop()
      else em.push({ from, to, kind: token })
    }
  }
  function flush() {
    for (const t of em) warn(t.from, t.to, '未配對的 ' + t.kind + '，若為文字可用反斜線跳脫')
    em.length = 0
  }
  flush()
  for (const t of containers) warn(t.from, t.to, '容器缺少結尾 ' + t.kind)
  for (const t of html) warn(t.from, t.to, 'HTML 缺少 </' + t.kind + '>')
  return { spans, errors }
}
function scan(state: EditorState) {
  let result = memo.get(state)
  if (!result) {
    result = read(state)
    memo.set(state, result)
  }
  return result
}
export function ink(doc: Entry, site = localOrigin) {
  return [
    EditorView.decorations.compute(['doc'], (state) =>
      Decoration.set(
        scan(state).spans.map((s) => Decoration.mark({ class: 'md-' + s.kind }).range(s.from, s.to)),
        true,
      ),
    ),
    linter(
      (v) => {
        const { errors, spans } = scan(v.state)
        const lookup = v.state.facet(moduleCommands)
        const issues = errors.slice()
        for (const span of spans) {
          if (span.kind !== 'token' || !span.value || lookup(span.value)) continue
          issues.push({
            from: span.from,
            to: span.to,
            severity: 'warning',
            message:
              '未登錄的區塊指令「' + span.value + '」。請輸入 / 搜尋，或在「主題設計與功能」新增模組。',
          })
        }
        return issues
      },
      {
        delay: 450,
        needsRefresh: (u) => u.startState.facet(moduleCommands) !== u.state.facet(moduleCommands),
      },
    ),
    lintGutter(),
    hoverTooltip(
      async (view, pos) => {
        const span = scan(view.state).spans.find(
          (s) => s.value !== undefined && pos >= s.from && pos < s.to,
        )
        if (!span) return null
        const dom = document.createElement('div')
        dom.className = 'hoverExample'
        if (span.kind === 'token') {
          const hit = view.state.facet(moduleCommands)(span.value!)
          if (!hit) return null
          const { rule } = hit
          const name = document.createElement('strong')
          name.textContent = rule.name + ' · ::: ' + rule.command
          const label = document.createElement('div')
          label.textContent = '預設標題　' + rule.label
          dom.append(name, label)
          if (rule.numbering !== 'none') {
            const example = document.createElement('div')
            example.textContent =
              (rule.numbering === 'plus' ? '加 ＋ 編號' : '自動編號') +
              '　' +
              formatModuleTitle(rule, rule.start, '')
            dom.append(example)
          }
        } else if (span.kind === 'image') {
          try {
            if (/^data:image\/(?:png|webp|gif|jpeg);base64,/i.test(span.value!)) {
              const img = document.createElement('img')
              img.alt = '內嵌圖片'
              img.src = span.value!
              dom.append(img)
              return { pos: span.from, end: span.to, above: true, create: () => ({ dom }) }
            }
            const prefix = pageURL(doc)
            const url = new URL(span.value!.replace(/^<|>$/g, ''), site + prefix)
            if (url.origin !== site) return null
            const file = decodeURIComponent(url.pathname),
              global = file.startsWith('/img/')
            if (!global && !file.startsWith(decodeURIComponent(prefix))) return null
            const name = file.slice(global ? 5 : decodeURIComponent(prefix).length)
            const img = document.createElement('img')
            img.src = await window.studio.invoke('image', { path: doc.path, global, name })
            img.alt = name
            dom.append(img, document.createTextNode(name))
          } catch {
            dom.textContent = '找不到本機圖片'
          }
        } else {
          try {
            katex.render(span.value!, dom, {
              displayMode: span.kind === 'display',
              throwOnError: false,
              trust: false,
              maxExpand: 500,
              maxSize: 20,
            })
          } catch {
            dom.textContent = '無法解析公式'
          }
        }
        return { pos: span.from, end: span.to, above: true, create: () => ({ dom }) }
      },
      { hoverTime: 330 },
    ),
  ]
}
