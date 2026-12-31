import MarkdownIt from 'markdown-it'
import anchor from 'markdown-it-anchor'
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
import {
  resolveModules,
  appearanceSchema,
  type Appearance,
  type BlockModule,
} from '../shared/appearance-schema'
import { moduleHeading, moduleLookup, nextModuleNumber } from '../shared/module-rules'
import type { Workspace } from './workspace'
import { custom } from '../shared/site-settings'
import { type NoteSection } from '../shared/notes'
import { split } from '../shared/model'
type MarkdownParser = InstanceType<typeof MarkdownIt>
type Token = ReturnType<MarkdownParser['parse']>[number]
function title(tokens: { type: string; content: string }[]) {
  return tokens
    .filter((c) => ['text', 'code_inline', 'math_inline'].includes(c.type))
    .map((c) => c.content)
    .join('')
}
export const slugify = (s: string) =>
  s
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-') || 'section'

const defaults = resolveModules()
const builtin = new Map(defaults.map((rule) => [rule.id, rule]))
const cache = new WeakMap<
  Workspace,
  { raw: string; modules: BlockModule[]; blocks: Appearance['blocks'] }
>()
// Parse only data files from a workspace. Never load a site's renderer in Electron.
export function workspaceModules(w: Workspace) {
  return workspaceModuleSettings(w).modules
}
export function workspaceModuleSettings(w: Workspace): {
  modules: BlockModule[]
  blocks: Appearance['blocks']
} {
  if (!w.list?.().some((entry) => entry.path === custom)) return { modules: defaults, blocks: {} }
  const { raw } = w.open(custom)
  const cached = cache.get(w)
  if (cached?.raw === raw) return cached
  let settings
  try {
    settings = appearanceSchema.parse(JSON.parse(raw))
  } catch {
    throw Error('無法解析 appearance.json，請先核對主題設計與模組設定。')
  }
  const modules = resolveModules(settings)
  const result = { raw, modules, blocks: settings.blocks }
  cache.set(w, result)
  return result
}
export function makeMarkdown(modules: BlockModule[]) {
  const lookup = moduleLookup(modules)
  const md = new MarkdownIt({ html: true, breaks: true, linkify: true, typographer: false })
    .use(require('@neilsustc/markdown-it-katex'), { strict: false, throwOnError: false })
    .use(require('markdown-it-footnote'))
    .use(require('markdown-it-task-lists'), { label: true })
    .use(require('markdown-it-container'), 'math', { validate: (s: string) => !!lookup(s) })
    .use(anchor, { slugify, level: [1, 2, 3, 4, 5, 6], getTokensText: title })
  // Table cell inline tokens have no source map. Retain the containing
  // row for image, link and equation diagnostics, including quoted tables.
  md.core.ruler.after('block', 'studio-table-lines', ({ tokens }) => {
    let row: Token['map'] = null
    for (const token of tokens) {
      if (token.type === 'tr_open') row = token.map
      if (token.type === 'tr_close') row = null
      if (row && token.type === 'inline' && !token.map) token.map = [row[0], row[1]]
    }
  })
  md.inline.ruler.before('link', 'note-brackets', (state, silent) => {
    const start = state.pos
    if (!state.src.startsWith('[[', start)) return false
    const end = state.src.indexOf(']]', start + 2)
    if (end < 0 || end + 2 > state.posMax || state.src.slice(start, end).includes('\n')) return false
    if (!silent) state.pending += state.src.slice(start, end + 2)
    state.pos = end + 2
    return true
  })

  return md
}
export const md = makeMarkdown(defaults)
const parsers = new WeakMap<BlockModule[], MarkdownParser>([[defaults, md]])
function markdownFor(modules: BlockModule[]) {
  const cached = parsers.get(modules)
  if (cached) return cached
  const parser = makeMarkdown(modules)
  parsers.set(modules, parser)
  return parser
}
function plain(node: DefaultTreeAdapterMap['node']): string {
  if ('value' in node) return node.value
  return 'childNodes' in node ? node.childNodes.map(plain).join('') : ''
}
// Hidden headings and proofs are deliberately absent from the Blog's .math-label sequence.
export function sectionsFor(tokens: Token[], offset: number, modules = defaults) {
  const sections: NoteSection[] = []
  const lookup = moduleLookup(modules)
  const counters = new Map<string, number>()
  const legacyCounters = new Map<string, number>()
  const parser = markdownFor(modules)
  let block = 0
  for (const [i, t] of tokens.entries()) {
    const line = (t.map?.[0] ?? 0) + offset
    if (t.type === 'heading_open') {
      const text = title(tokens[i + 1]?.children || [])
      const id = String(t.attrGet('id'))
      sections.push({ type: 'heading', text, id, line, level: Number(t.tag[1]), key: id })
    } else if (t.type === 'container_math_open') {
      const match = lookup(t.info)
      if (!match || match.title === '-') continue
      const { rule, title } = match
      const original = builtin.get(rule.id)
      const legacyNumber = original && nextModuleNumber(original, title, legacyCounters)
      if (rule.kind === 'proof') continue
      // Convert exactly the HTML in the Blog label, not raw pattern syntax.
      let cached: string | undefined
      const inline = (value: string) => (cached ??= parser.renderInline(value))
      const asText = (m: BlockModule, n: number | undefined) =>
        plain(parseFragment(moduleHeading(m, title, n, inline, parser.utils.escapeHtml))).trim()
      const text = asText(rule, nextModuleNumber(rule, title, counters))
      const legacy = original && original.kind === 'box' ? asText(original, legacyNumber) : undefined
      sections.push({
        type: 'math',
        text,
        id: 'note-block-' + block++,
        key: text,
        line,
        level: 0,
        ...(legacy && legacy !== text ? { legacy } : {}),
      })
    }
  }
  const used = new Set<string>()
  // notes.ts checks heading text and id before trying the first math label.
  for (const section of sections.filter((s) => s.type === 'heading')) {
    if (used.has(section.id)) section.key = used.has(section.text) ? '' : section.text
    used.add(section.id)
    used.add(section.text)
  }
  for (const section of sections.filter((s) => s.type === 'math')) {
    if (used.has(section.text) || /[\[\]|#\r\n]/.test(section.text)) section.key = ''
    used.add(section.text)
  }
  return sections
}
export function indexedBody(raw: string, series: string, modules = defaults) {
  const { header, body, yaml } = split(raw)
  const legacy = series
    ? body.match(/^\s*# 系列文章目錄\r?\n\r?\n(?:第[一二三]篇：\[[^\n]+\n)+/)?.[0] || ''
    : ''
  const offset = (header + legacy).split('\n').length
  const source = body.slice(legacy.length)
  const tokens = markdownFor(modules).parse(source, {})
  return { header, yaml, offset, source, tokens, sections: sectionsFor(tokens, offset, modules) }
}
