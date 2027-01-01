import { tr, isEnglish } from './i18n'
import { hoverTooltip } from '@codemirror/view'
import { webLinkAt } from '../shared/web-link'
import {
  linkTarget,
  linkedSection,
  wikiAt,
  type ImageTarget,
  type LinkTarget,
} from '../shared/editor-links'
import type { Studio } from './studio'
import { EditorImage } from './EditorImage'
import { clipType, installDropMarker } from './drop-marker'
import { imeKey } from './composition'
import type { Layout } from '../shared/writing-layout'
import { Compartment } from '@codemirror/state'
import { dropCursor, highlightTrailingWhitespace } from '@codemirror/view'
import { indentUnit } from '@codemirror/language'
import { highlightSelectionMatches, gotoLine } from '@codemirror/search'
import { embeddedImages } from './embedded-chip'
import { imageMarkdown } from '../shared/image-reference'
import { transferredFiles, isImage } from './image-input'
import { importWebDrop } from './image-drop'
import { menuQuery } from './menuQuery'
import {
  aliases,
  moduleSearch,
  moduleSnippet,
  type Block,
  containerBlock,
  codeBlock,
} from '../shared/blocks'
import type { BlockModule } from '../shared/appearance-schema'
import { useLayoutEffect, useRef, useState } from 'react'
import { EditorState, StateEffect, Prec, type Extension, Transaction } from '@codemirror/state'
import { EditorView, keymap, drawSelection, lineNumbers, highlightActiveLine } from '@codemirror/view'
import {
  defaultKeymap,
  history,
  invertedEffects,
  historyKeymap,
  indentWithTab,
  undo,
  redo,
  isolateHistory,
} from '@codemirror/commands'
import { openSearchPanel, searchKeymap } from '@codemirror/search'
import {
  autocompletion,
  closeCompletion,
  acceptCompletion,
  type CompletionContext,
} from '@codemirror/autocomplete'
import {
  syntaxTree,
  bracketMatching,
  syntaxHighlighting,
  defaultHighlightStyle,
  foldGutter,
  HighlightStyle,
} from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { oneDarkHighlightStyle } from '@codemirror/theme-one-dark'
import { ink, moduleCommands } from './Ink'
import { GFM } from '@lezer/markdown'
import { markdown } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { javascript } from '@codemirror/lang-javascript'
import { yaml } from '@codemirror/lang-yaml'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { json } from '@codemirror/lang-json'
import { canLink, citation, wikiAllowed } from '../shared/notes'
import { noteSlug, split, type Opened, type Entry } from '../shared/model'

const metadata = StateEffect.define<{ before: string; after: string }>()
const normalized = (text: string) => text.replace(/\r\n/g, '\n')
export function applyFormEdit(before: string, after: string, raw: boolean) {
  if (!active || before === after) return false
  if (raw) {
    if (active.state.doc.toString() !== normalized(before)) return false
    active.dispatch({
      changes: { from: 0, to: active.state.doc.length, insert: normalized(after) },
      annotations: isolateHistory.of('full'),
    })
  } else {
    const original = split(before),
      next = split(after)
    if (original.body !== next.body || active.state.doc.toString() !== normalized(original.body))
      return false
    active.dispatch({
      effects: metadata.of({ before: original.header, after: next.header }),
      annotations: isolateHistory.of('full'),
    })
  }
  return true
}
const cache = new Map<
  string,
  {
    state: EditorState
    scroll: number
    left: number
    page: number
    width: number
    height: number
    raw: string
  }
>()
const caretObservers = new Set<() => void>()
let caret = { line: 1, column: 1, selected: 0 }
function position(view: EditorView) {
  const {
    doc,
    selection: { main },
  } = view.state
  const row = doc.lineAt(main.head)
  caret = { line: row.number, column: main.head - row.from + 1, selected: main.to - main.from }
  for (const observer of caretObservers) observer()
}
export function watchCaret(observer: () => void) {
  caretObservers.add(observer)
  return () => {
    caretObservers.delete(observer)
  }
}
export const readCaret = () => caret
export function goToLine() {
  if (active) gotoLine(active)
}
export const focusEditor = () => active?.focus()
export const clearEditors = () => cache.clear()
let active: EditorView | undefined
let cancelRestore: (() => void) | undefined
let compositionView: EditorView | undefined
export const isComposing = () => !!active && (active === compositionView || active.composing)
export function editAction(key: string) {
  if (!active) return
  if (key === 'find' || key === 'replace') {
    openSearchPanel(active)
    active.dom.querySelector('.cm-search')?.classList.toggle('findOnly', key === 'find')
    return
  }
  const cmd = ({ undo, redo } as Record<string, (view: EditorView) => boolean>)[key]
  if (cmd) {
    cmd(active)
    active.focus()
  }
}
export const tools: Record<string, string[]> = {
  粗體: ['**', '**'],
  斜體: ['*', '*'],
  刪除線: ['~~', '~~'],
  標題: ['## ', ''],
  引用: ['> ', ''],
  行內程式: ['\u0060', '\u0060'],
  連結: ['[', '](https://)'],
  清單: ['- ', ''],
  任務: ['- [ ] ', ''],
  數學式: ['$', '$', ''],
  公式區塊: ['\n$$\n', '\n$$\n', ''],
  編號清單: ['1. ', ''],
  已勾選: ['- [x] ', ''],
  分隔線: ['\n---\n', '', ''],
  強制換行: ['  \n', '', ''],
  HTML摺疊: ['<details>\n<summary>說明</summary>\n\n', '\n\n</details>'],

  程式區塊: ['\n\u0060\u0060\u0060python main.py\n', '\n\u0060\u0060\u0060\n', 'print("Hello")'],
  表格: ['\n| 欄位 | 說明 |\n| --- | --- |\n| A | B |\n', '', ''],
  註腳: ['[^1]\n\n[^1]: ', '', '補充說明'],
}
export function insert(before: string, after = '', hint = '') {
  const view = active
  if (!view) return
  const { from, to } = view.state.selection.main
  const text = view.state.sliceDoc(from, to) || hint
  const start = from + before.length
  view.dispatch({
    changes: { from, to, insert: before + text + after },
    selection: { anchor: start, head: start + text.length },
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  })
  view.focus()
}
export function insertImage(url: string, alt: string) {
  insertImages([url], alt)
}
export function insertImages(urls: string[], alt = '') {
  if (!urls.length) return
  const view = active
  if (!view || view.state.readOnly) return
  const { from, to } = view.state.selection.main
  const syntax = urls.map((url) => imageMarkdown(url, alt)).join('\n\n')
  view.dispatch({
    changes: { from, to, insert: syntax },
    selection: { anchor: from + syntax.length },
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  })
  view.focus()
}
export function blockSelection(table = false) {
  const view = active
  if (!view || view.state.readOnly) return
  let { from, to } = view.state.selection.main
  const doc = view.state.doc
  if (table && from === to) {
    const tree = syntaxTree(view.state)
    for (const side of [-1, 1] as const) {
      let n = tree.resolveInner(from, side)
      while (n.parent && n.name !== 'Table') n = n.parent
      if (n.name === 'Table') {
        from = n.from
        to = n.to
        break
      }
    }
    // An unfinished HTML block can hide the table from the Markdown tree.
    // Only fall back to complete outer-pipe rows with a delimiter line.
    if (from === to) {
      let start = doc.lineAt(from).number,
        end = start
      const row = (i: number) => /^\s*\|.*\|\s*$/.test(doc.line(i).text)
      if (row(start)) {
        while (start > 1 && row(start - 1)) start--
        while (end < doc.lines && row(end + 1)) end++
        if (start < end && /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(doc.line(start + 1).text)) {
          from = doc.line(start).from
          to = doc.line(end).to
        }
      }
    }
  }
  return {
    text: view.state.sliceDoc(from, to),
    replace: (content: string) => {
      if (active !== view || doc !== view.state.doc || view.state.readOnly) return false
      view.dispatch({
        changes: { from, to, insert: content },
        selection: { anchor: from + content.length },
        annotations: isolateHistory.of('full'),
        scrollIntoView: true,
      })
      requestAnimationFrame(() => {
        if (active === view) view.focus()
      })
      return true
    },
  }
}
export function insertModule(module: BlockModule) {
  const selected = blockSelection()
  if (!selected) return
  if (selected.text) return selected.replace(containerBlock(selected.text, module, 'title', ''))
  const { before, after, body } = moduleSnippet(module)
  insert(before, after, body)
}
export function format(title: string) {
  const selected = blockSelection()
  if (selected?.text) {
    if (title === '程式區塊') return selected.replace(codeBlock(selected.text, 'python', 'main.py'))
  }
  const [a, b, c = '文字'] = tools[title]
  insert(a, b, c)
}
export function jump(n: number, column = 1, lastLine = n, lastColumn = column) {
  if (!active) return
  cancelRestore?.()
  const doc = active.state.doc
  const at = (n: number, c: number) => {
    const line = doc.line(Math.max(1, Math.min(n, doc.lines)))
    return line.from + Math.max(0, Math.min(line.length, c - 1))
  }
  const pos = at(n, column)
  active.dispatch({
    selection: { anchor: pos, head: at(lastLine, lastColumn) },
    effects: EditorView.scrollIntoView(pos, { y: 'center' }),
  })
  active.focus()
}
export function allowedEntries(doc: Entry, list: Entry[]) {
  return list.filter((e) => canLink(doc, e))
}
const appearance = new Compartment()
const commandConfig = new Compartment()
function options(p: Layout): Extension[] {
  return [
    p.numbers ? lineNumbers() : [],
    p.activeLine ? highlightActiveLine() : [],
    p.wrap ? EditorView.lineWrapping : [],
    p.folding ? foldGutter() : [],
    p.trailing ? highlightTrailingWhitespace() : [],
    p.matches ? highlightSelectionMatches({ minSelectionLength: 2 }) : [],
    EditorState.tabSize.of(p.tab),
    indentUnit.of(' '.repeat(p.tab)),
  ]
}
type Props = {
  studio: Studio
  site: string
  layout: Layout
  modules: BlockModule[]
  doc: Opened
  value: string
  editable: boolean
  raw: boolean
  light: boolean
  templates: import('../shared/templates').Template[]
  entries: Entry[]
  change: (v: string, header?: string) => void
  images: (f: File[], active: () => boolean) => Promise<string>
  locatePicture?: (path: string) => void
  openImages: () => void
  openBlock: (which: Block) => void
}
// Running Markdown inside a Markdown example would promote sample headings,
// links and emphasis to real document formatting.
const codeLanguages = languages.filter((language) => language.name !== 'Markdown')
function mode(p: Props): Extension {
  const ext = p.doc.path.split('.').pop()
  if (ext === 'md') return markdown({ extensions: GFM, codeLanguages })
  if (ext === 'json') return json()
  if (ext === 'yml' || ext === 'yaml') return yaml()
  if (ext === 'astro' || ext === 'html') return html()
  if (ext === 'css') return css()
  if (ext === 'txt') return []
  return javascript({
    typescript: /^(?:[cm]?ts|tsx)$/.test(ext || ''),
    jsx: ext === 'jsx' || ext === 'tsx',
  })
}

function editorLink(v: EditorView, pos: number, p: Props) {
  const line = v.state.doc.lineAt(pos)
  if (p.doc.path.endsWith('.md')) {
    const tree = syntaxTree(v.state)
    let literal = false
    for (const bias of [-1, 1] as const) {
      let node: import('@lezer/common').SyntaxNode | null = tree.resolveInner(pos, bias)
      while (node) {
        if (['InlineCode', 'FencedCode', 'CodeBlock'].includes(node.name)) literal = true
        if (['Link', 'Image', 'Autolink'].includes(node.name)) {
          const url = node.getChild('URL')
          if (url)
            return {
              raw: v.state.sliceDoc(url.from, url.to),
              from: node.from,
              to: node.to,
              image: node.name === 'Image',
            }
        }
        node = node.parent
      }
    }
    if (!literal) {
      const wiki = wikiAt(line.text, pos - line.from)
      if (wiki) return { ...wiki, from: wiki.from + line.from, to: wiki.to + line.from }
    }
  }
  const match = webLinkAt(line.text, pos - line.from)
  if (match) return { ...match, from: match.from + line.from, to: match.to + line.from, image: false }
}
function linkHint(p: () => Props) {
  return hoverTooltip(
    (view, pos, side) => {
      const props = p()
      const link = editorLink(view, pos, props)
      if (!link || (pos === link.from && side < 0) || (pos === link.to && side > 0)) return null
      const target = linkTarget(link, props.doc, props.entries, props.site, props.studio.siteBase)
      if (target.kind === 'error') return null
      return {
        pos: link.from,
        end: link.to,
        above: true,
        create() {
          const dom = document.createElement('div')
          dom.className = 'linkHint'
          const label = document.createElement('strong')
          const en = isEnglish()
          const key = window.studio.mac ? '⌘' : 'Ctrl'
          const action =
            target.kind === 'browser'
              ? en
                ? 'open in browser'
                : '在瀏覽器開啟'
              : target.kind === 'image'
                ? en
                  ? 'preview image'
                  : '預覽圖片'
                : target.section
                  ? en
                    ? 'go to section'
                    : '前往章節'
                  : en
                    ? 'open in Studio'
                    : '在工作室開啟'
          label.textContent = en ? key + ' + click to ' + action : '按住 ' + key + ' 並點擊，' + action
          const address = document.createElement('span')
          address.dir = 'ltr'
          const display =
            target.kind === 'browser'
              ? target.url.origin + target.url.pathname
              : target.kind === 'image'
                ? target.name
                : target.entry.slug + (target.section ? '#' + target.section : '')
          address.textContent =
            display.slice(0, 125) +
            (display.length > 125 ||
            (target.kind === 'browser' && (target.url.search || target.url.hash))
              ? '…'
              : '')
          dom.append(label, address)
          return { dom }
        },
      }
    },
    { hoverTime: 350, hideOnChange: true },
  )
}

async function openEntry(target: Extract<LinkTarget, { kind: 'entry' }>, p: Props) {
  const s = p.studio,
    project = s.project
  const reading = () =>
    s.project === project && s.current === p.doc && s.view === 'edit' && !s.sheet && !isComposing()
  if (!reading()) return
  if (target.entry.id !== p.doc.id) await s.open(target.entry.path, undefined, reading)
  const doc = s.current
  if (!doc || doc.id !== target.entry.id || s.project !== project) return
  const raw = doc.raw,
    source = s.raw
  const current = () =>
    s.project === project &&
    s.current === doc &&
    s.view === 'edit' &&
    !s.sheet &&
    doc.raw === raw &&
    source === s.raw &&
    !isComposing()
  if (!target.section) {
    if (doc === p.doc) jump(1)
    return
  }
  const rows = await window.studio.invoke('editorSections', { raw, series: doc.series })
  if (!current()) return
  const found = linkedSection(rows, target.section, target.wiki)
  if (!found)
    throw Error(isEnglish() ? 'Section not found in the current text.' : '在目前內容找不到引用章節。')
  const offset = source ? 0 : split(raw).header.split('\n').length - 1
  requestAnimationFrame(() => {
    if (current()) jump(found.line - offset)
  })
}

function follow(ev: MouseEvent, v: EditorView, p: Props, preview: (image: ImageTarget) => void) {
  if (!(ev.ctrlKey || ev.metaKey) || ev.button !== 0 || !ev.isTrusted || isComposing()) return false
  const pos = v.posAtCoords(ev)
  if (pos === null) return false
  const link = editorLink(v, pos, p)
  if (!link) return false
  ev.preventDefault()
  const target = linkTarget(link, p.doc, p.entries, p.site, p.studio.siteBase)
  if (target.kind === 'entry') void openEntry(target, p).catch(p.studio.notice)
  else if (target.kind === 'image') preview(target)
  else if (target.kind === 'browser')
    void window.studio.invoke('browse', target.url.href).catch(p.studio.notice)
  else {
    const message = {
      site: [
        '找不到本站網址，請先設定 Astro 的 site 或 liveSite',
        'Set the site origin before opening this link.',
      ],
      missing: ['找不到唯一對應的站內文章，請檢查連結。', 'No unique article matches this link.'],
      image: ['無法辨識本機圖片路徑。', 'Invalid local image path.'],
      invalid: [
        '無法開啟此網址，僅支援網頁與本機文章圖片',
        'Only web links and local article images are supported.',
      ],
    }
    p.studio.notice(message[target.reason][isEnglish() ? 1 : 0])
  }
  return true
}
export function TextEditor(props: Props) {
  const [preview, setPreview] = useState<ImageTarget>()
  const [importing, setImporting] = useState(false)
  const [failure, setFailure] = useState<{ message: string; retry: () => void; dismiss: () => void }>()
  const root = useRef<HTMLDivElement>(null),
    current = useRef(props)
  current.current = props
  const last = useRef(props.layout)
  const previousModules = useRef(props.modules)
  const id = props.doc.id + (props.raw ? '-raw' : '-body')
  useLayoutEffect(() => {
    setPreview(undefined)
    setFailure(undefined)
    setImporting(false)
    const key = id + ':' + props.editable
    const cached = cache.get(key)
    const places = props.studio.editorPlaces
    let composing = false
    const menu = (ctx: CompletionContext) => {
      const { doc, entries } = current.current
      if (doc.kind === 'code' || doc.kind === 'data' || props.raw) return null
      if (ctx.view?.composing || composing) return null
      const query = menuQuery(ctx.state, ctx.pos)
      if (!query) return null
      const { from, trigger, term } = query
      const wiki = wikiAllowed(doc)
      const links = trigger === '@' ? allowedEntries(doc, entries) : []
      if (trigger === '@' && term.includes('#')) {
        const [hint, keyword] = term.split('#')
        const matches = links.filter((x) => noteSlug(x).toLowerCase() === hint)
        const candidates = matches.length
          ? matches
          : links.filter((x) => x.title.toLowerCase() === hint)
        if (candidates.length !== 1) return null
        const target = candidates[0]
        return window.studio
          .invoke('sections', target.path)
          .then((choices) => {
            if (ctx.aborted || composing || ctx.view?.composing) return null
            return {
              from,
              filter: false as const,
              options: choices
                .filter((c) => (c.text + ' ' + c.id).toLowerCase().includes(keyword))
                .map((c) => {
                  const style = wiki && c.key ? 'wiki' : 'markdown'
                  return {
                    label: c.text || c.id,
                    detail:
                      (style === 'markdown' ? 'Markdown · ' : '') +
                      (document.documentElement.lang === 'en'
                        ? 'Line ' + c.line
                        : '第 ' + c.line + ' 行'),
                    apply: citation(target, c, '', style),
                  }
                }),
            }
          })
          .catch(() => null)
      }
      type Suggestion = {
        label: string
        detail: string
        content: string
        search?: string
        builder?: Block
        cursor?: number
        module?: BlockModule
      }
      const entriesForMenu: Suggestion[] =
        trigger === '@'
          ? links.map((e) => ({
              label: e.title,
              detail: noteSlug(e),
              content: citation(e, undefined, '', wiki ? 'wiki' : 'markdown'),
            }))
          : [
              ...Object.entries(tools).map(([label, [a, b, c = '文字']]) => ({
                label: tr(label),
                detail: aliases[label]?.split(' ')[0] || '',
                search: [label, aliases[label]].join(' '),
                content: a + c + b,
                cursor: ['數學式', '公式區塊'].includes(label) ? a.length : undefined,
              })),
              ...current.current.modules.map((module) => ({
                label: module.name,
                detail: '::: ' + module.command,
                content: moduleSnippet(module).content,
                search: moduleSearch(module),
                module,
              })),
              ...current.current.templates.map((t) => ({
                label: t.name,
                detail: tr('範本'),
                content: t.body,
              })),
              { label: tr('插入圖片'), search: '插入圖片', detail: 'image', content: '' },
              {
                label: tr('設定程式語言和檔名'),
                search: '設定程式語言和檔名',
                detail: 'prism',
                content: '',
                builder: 'code',
              },
              {
                label: tr('設定定理與提示'),
                search: '設定定理與提示',
                detail: 'container',
                content: '',
                builder: 'container',
              },
              {
                label: tr('交換圖'),
                search: '交換圖',
                detail: 'tikzcd',
                content: '',
                builder: 'diagram',
              },
              {
                label: tr('嵌入 iframe'),
                search: '嵌入 iframe',
                detail: 'iframe embed',
                content: '',
                builder: 'iframe',
              },
            ]
      const exactModule = (item: Suggestion) =>
        Number(!!item.module && (item.module.command === term || item.module.aliases.includes(term)))
      return {
        from,
        filter: false,
        options: entriesForMenu
          .filter(({ label, detail, search }) =>
            [label, detail, search].join(' ').toLowerCase().includes(term),
          )
          .sort((a, b) => exactModule(b) - exactModule(a))
          .map(({ label, detail, content, builder, cursor, module }) => ({
            label,
            detail,
            apply: (v: EditorView, _: unknown, start: number, end: number) => {
              if (v.composing || composing || active !== v || v.state.readOnly) return
              if (
                module &&
                !current.current.modules.some((m) => m.id === module.id && m.command === module.command)
              )
                return
              const snippet = module && moduleSnippet(module)
              const anchor = start + (snippet?.before.length ?? cursor ?? content.length)
              v.dispatch({
                changes: { from: start, to: end, insert: content },
                selection: { anchor, head: anchor + (snippet?.body.length ?? 0) },
                userEvent: 'input.complete',
              })
              if (builder) current.current.openBlock(builder)
              else if (!content) current.current.openImages()
            },
          })),
      }
    }
    let sequence = Promise.resolve()
    type Target = { from: number; to: number; before: string }
    const anchors = new Set<Target>()
    let failed: Target | undefined
    let inserting = false
    const cancelFailure = () => {
      if (failed) anchors.delete(failed)
      failed = undefined
      setFailure(undefined)
    }
    const inComposition = () => composing || view.compositionStarted
    const queue = (pics: File[] | string, target: Target) => {
      const activeHere = () => active === view && current.current.doc.id === props.doc.id
      const valid = () =>
        activeHere() &&
        anchors.has(target) &&
        view.state.sliceDoc(target.from, target.to) === target.before
      anchors.add(target)
      sequence = sequence.then(async () => {
        try {
          if (!valid()) throw Error('分頁或選取範圍已變更，已取消匯入')
          let markup: string
          if (typeof pics === 'string') {
            const dest = props.doc.kind === 'page' ? '全站公開 /img/' : '本篇素材'
            setImporting(true)
            const file = await importWebDrop(pics, dest, valid)
            if (!file) return
            markup =
              'url' in file
                ? imageMarkdown(file.url, file.alt || '圖片')
                : await current.current.images([file], valid)
          } else markup = await current.current.images(pics, valid)
          if (!valid() || inComposition()) {
            window.dispatchEvent(
              new CustomEvent('notice', { detail: '素材已匯入原文件，請從素材庫插入' }),
            )
            return
          }
          const sel = view.state.selection.main
          const follow = sel.from === target.from && sel.to === target.to
          anchors.delete(target)
          inserting = true
          view.dispatch({
            changes: { from: target.from, to: target.to, insert: markup },
            selection: follow ? { anchor: target.from + markup.length } : undefined,
            scrollIntoView: follow,
            annotations: isolateHistory.of('full'),
            userEvent: 'input.paste',
          })
        } catch (error) {
          const message = String((error as Error).message)
            .split('Error: ')
            .at(-1)!
          if (!valid()) {
            window.dispatchEvent(
              new CustomEvent('notice', { detail: '分頁或選取範圍已變更，已取消匯入' }),
            )
            return
          }
          if (failed) anchors.delete(failed)
          failed = target
          setFailure({
            message,
            dismiss: cancelFailure,
            retry: () => {
              if (failed !== target || !activeHere()) return
              cancelFailure()
              queue(pics, target)
            },
          })
        } finally {
          if (typeof pics === 'string' && activeHere()) setImporting(false)
          if (failed !== target) anchors.delete(target)
          inserting = false
        }
      })
    }
    const files = (data: DataTransfer | null, at?: number) => {
      const pics = transferredFiles(data).filter(isImage)
      if (!pics.length) return false
      // An image-only paste must never fall back to replacing a selection with ''.
      if (inComposition() || !props.editable) return true
      if (props.raw) return !data?.getData('text/plain') && !data?.getData('text/uri-list')
      const sel = view.state.selection.main
      const from = at ?? sel.from,
        to = at ?? sel.to
      queue(pics, { from, to, before: view.state.sliceDoc(from, to) })
      return true
    }
    const extensions: Extension[] = [
      EditorState.phrases.of(
        document.documentElement.lang === 'en'
          ? {}
          : {
              'Go to line': '跳至行號',
              go: '前往',
              Find: '尋找',
              Replace: '取代',
              next: '下一筆',
              previous: '上一筆',
              all: '全選',
              'match case': '區分大小寫',
              regexp: '正規表示式',
              'by word': '整字匹配',
              replace: '取代',
              'replace all': '全部取代',
              close: '關閉',
            },
      ),
      EditorState.readOnly.of(!props.editable),
      EditorView.editable.of(props.editable),
      EditorView.contentAttributes.of({
        'aria-label': props.raw ? '原始碼編輯區' : '文章正文編輯區',
        'aria-description': '先按 Esc 再按 Tab 移出編輯區，按 F6 切換工作區域。',
        'aria-keyshortcuts': 'F6 Shift+F6',
        tabindex: '0',
      }),
      history(),
      invertedEffects.of((tr) =>
        tr.effects.flatMap((effect) =>
          effect.is(metadata)
            ? [metadata.of({ before: effect.value.after, after: effect.value.before })]
            : [],
        ),
      ),
      appearance.of(options(props.layout)),
      commandConfig.of(moduleCommands.of(props.modules)),
      drawSelection(),
      dropCursor(),
      bracketMatching(),
      mode(props),
      ...(props.doc.path.endsWith('.md') && !props.raw
        ? [embeddedImages, ...ink(props.doc, props.site)]
        : []),
      syntaxHighlighting(props.light ? defaultHighlightStyle : oneDarkHighlightStyle),
      syntaxHighlighting(
        HighlightStyle.define([
          { tag: tags.heading, fontWeight: 'bold', fontSize: '1.18em', color: 'var(--accent)' },
          { tag: tags.strong, fontWeight: 'bold' },
          { tag: tags.emphasis, fontStyle: 'italic' },
          { tag: tags.link, color: 'var(--green)' },
        ]),
      ),
      autocompletion({
        override: [menu],
        activateOnTypingDelay: 40,
        interactionDelay: 0,
        tooltipClass: () => 'writerPop',
      }),
      Prec.highest(
        keymap.of(
          ['Enter', 'Tab'].map((key) => ({
            key,
            run: (v) => !composing && !v.composing && acceptCompletion(v),
          })),
        ),
      ),
      keymap.of([...historyKeymap, ...searchKeymap, indentWithTab, ...defaultKeymap]),
      // Escape can be consumed by the selection or completion keymap before
      // CodeMirror's fallback handler gets a chance to let Tab leave the editor.
      EditorView.domEventObservers({
        keydown: (e, v) => {
          if (e.key === 'Escape' && !composing && !v.composing && !imeKey(e)) v.setTabFocusMode(2000)
        },
      }),
      linkHint(() => current.current),
      Prec.highest(
        EditorView.domEventHandlers({
          mousedown: (ev, v) => follow(ev, v, current.current, setPreview),
        }),
      ),
      EditorView.domEventHandlers({
        // Keep composition handling independent from modifier-click navigation.
        compositionstart: (_, v) => {
          compositionView = v
          composing = true
          closeCompletion(v)
          return false
        },
        compositionend: () => {
          compositionView = undefined
          composing = false
          return false
        },
        blur: () => {
          compositionView = undefined
          composing = false
          return false
        },
        paste: (e) => files(e.clipboardData),
      }),
      EditorView.updateListener.of((v) => {
        if (v.selectionSet || v.docChanged) position(v.view)
        if (v.docChanged)
          for (const a of anchors) {
            const empty = a.from === a.to
            a.from = v.changes.mapPos(a.from, empty && !inserting ? -1 : 1)
            a.to = empty ? a.from : Math.max(a.from, v.changes.mapPos(a.to, -1))
          }
        for (const tr of v.transactions)
          for (const effect of tr.effects)
            if (effect.is(metadata)) {
              current.current.change(v.state.doc.toString(), effect.value.after)
              return
            }
        if (
          v.docChanged &&
          !v.transactions.some(
            (t) => t.annotation(Transaction.addToHistory) === false && t.isUserEvent('sync'),
          )
        )
          current.current.change(v.state.doc.toString())
      }),
    ]
    // Save All may change only updated: while this tab is in the background.
    // Keep its selection, but never replay undo metadata against another header.
    const sameText = cached && cached.state.doc.toString() === normalized(props.value)
    const saved = !sameText ? places.get(props.doc, props.raw) : undefined
    const valid =
      saved && Math.max(saved.anchor, saved.head) <= normalized(props.value).length ? saved : undefined
    const state =
      sameText && cached.raw === props.doc.raw
        ? cached.state.update({ effects: StateEffect.reconfigure.of(extensions) }).state
        : EditorState.create({
            doc: props.value,
            extensions,
            selection:
              sameText && !props.raw
                ? cached.state.selection
                : valid
                  ? { anchor: valid.anchor, head: valid.head }
                  : undefined,
          })
    const view = new EditorView({ parent: root.current!, state })
    const removeMarker = installDropMarker(view, props.raw, inComposition, (data, at, source) => {
      if (source) {
        queue(source, { from: at, to: at, before: '' })
        return
      }
      const raw = data.getData(clipType)
      if (!raw) return files(data, at)
      try {
        const clip = JSON.parse(raw)
        if (
          clip.path === props.doc.path &&
          Array.isArray(clip.names) &&
          clip.names.length > 0 &&
          clip.names.every((name: unknown) => typeof name === 'string' && !/[\r\n]/.test(name))
        ) {
          view.dispatch({ selection: { anchor: at } })
          insertImages(clip.names)
        }
      } catch {}
      return true
    })
    // CodeMirror's search panel handles Enter itself, before window shortcuts.
    const candidateKey = (e: KeyboardEvent) => {
      if (imeKey(e) && e.target instanceof Element && e.target.closest('.cm-search'))
        e.stopPropagation()
    }
    view.dom.addEventListener('keydown', candidateKey, true)
    active = view
    last.current = props.layout
    position(view)
    view.focus()
    // The outer pane scrolls the title and the document together. CodeMirror's
    // own scroller alone cannot restore a long draft after switching tabs.
    const page = view.dom.closest<HTMLElement>('.edit')!
    const capture = () => {
      const { anchor, head } = view.state.selection.main
      places.set(props.doc, {
        raw: props.raw,
        anchor,
        head,
        page: page.scrollTop,
        scroll: view.scrollDOM.scrollTop,
        left: view.scrollDOM.scrollLeft,
        width: page.clientWidth,
        height: page.clientHeight,
      })
    }
    places.capture = capture
    const restore = sameText ? cached : valid
    const stop = new AbortController()
    cancelRestore = () => stop.abort()
    if (restore) {
      const state = view.state
      const scroll = () => {
        if (
          stop.signal.aborted ||
          view.state.doc !== state.doc ||
          !view.state.selection.eq(state.selection)
        )
          return
        view.scrollDOM.scrollTop = restore.scroll
        view.scrollDOM.scrollLeft = restore.left
        page.scrollTop = restore.page
      }
      for (const event of ['wheel', 'pointerdown', 'keydown', 'beforeinput'])
        page.addEventListener(event, cancelRestore, { capture: true, signal: stop.signal })
      // CodeMirror measures long, wrapped text after its first layout.
      scroll()
      requestAnimationFrame(() => {
        scroll()
        requestAnimationFrame(() => {
          scroll()
          stop.abort()
        })
      })
    } else page.scrollTop = 0
    let width = restore?.width ?? page.clientWidth,
      height = restore?.height ?? page.clientHeight
    const resize = new ResizeObserver(() => {
      if (width === page.clientWidth && height === page.clientHeight) return
      stop.abort()
      width = page.clientWidth
      height = page.clientHeight
      if (view.hasFocus && !inComposition() && !view.scrollDOM.classList.contains('imageDrop')) {
        const main = view.state.selection.main
        view.dispatch({ effects: EditorView.scrollIntoView(main.empty ? main : main.head) })
      }
    })
    resize.observe(page)
    return () => {
      stop.abort()
      cancelRestore = undefined
      capture()
      places.capture = undefined
      view.dom.removeEventListener('keydown', candidateKey, true)
      resize.disconnect()
      removeMarker()
      if (places === props.studio.editorPlaces)
        cache.set(key, {
          state: view.state,
          scroll: view.scrollDOM.scrollTop,
          left: view.scrollDOM.scrollLeft,
          page: page.scrollTop,
          width,
          height,
          raw: props.doc.raw,
        })
      if (cache.size > 40) cache.delete(cache.keys().next().value!)
      if (view === compositionView) compositionView = undefined
      active = undefined
      view.destroy()
    }
  }, [id, props.light, props.editable, props.studio.editorPlaces])
  useLayoutEffect(() => {
    if (active && previousModules.current !== props.modules) {
      previousModules.current = props.modules
      closeCompletion(active)
      active.dispatch({ effects: commandConfig.reconfigure(moduleCommands.of(props.modules)) })
    }
  }, [props.modules])
  useLayoutEffect(() => {
    if (active && last.current !== props.layout) {
      active.dispatch({ effects: appearance.reconfigure(options(props.layout)) })
      last.current = props.layout
    }
  }, [props.layout])
  useLayoutEffect(() => {
    if (!active) return
    const before = active.state.doc.toString(),
      after = normalized(props.value)
    if (before === after) return
    // Map selections and history through the modified header only.
    let from = 0,
      tail = 0
    while (from < Math.min(before.length, after.length) && before[from] === after[from]) from++
    while (
      tail < Math.min(before.length, after.length) - from &&
      before.at(-tail - 1) === after.at(-tail - 1)
    )
      tail++
    active.dispatch({
      changes: { from, to: before.length - tail, insert: after.slice(from, after.length - tail) },
      annotations: [Transaction.addToHistory.of(false), Transaction.userEvent.of('sync')],
    })
  }, [props.value])
  return (
    <>
      {importing && <small role="status">正在準備圖片，匯入後會插入原本拖放的位置。</small>}
      {failure && (
        <div className="row imageFailure" role="alert">
          <span className="grow">{failure.message}</span>
          <button onClick={failure.retry}>重試匯入</button>
          <button onClick={failure.dismiss}>取消</button>
        </div>
      )}
      <div ref={root} id="bodyText" />
      {preview && (
        <EditorImage
          image={preview}
          path={props.doc.path}
          close={() => setPreview(undefined)}
          locate={props.locatePicture}
        />
      )}
    </>
  )
}
