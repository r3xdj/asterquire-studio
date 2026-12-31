import fs from 'node:fs'
import path from 'node:path'
import MarkdownIt from 'markdown-it'
import hljs from 'highlight.js'
import anchor from 'markdown-it-anchor'
import { slugify, workspaceModules, workspaceModuleSettings } from './outline'
import { imageSize } from 'image-size'
import {
  article,
  assetDir,
  noteSlug,
  split,
  parseYAML,
  locked,
  pageURL,
  type Entry,
  type Patch,
} from '../shared/model'
import type { Input } from '../shared/api'
import { buildNumberedCodeHtml, preprocessHexoTags } from './hexo-pdf'
import { localOrigin } from '../shared/site-origin'
import type { Workspace } from './workspace'
import { resolveModules, type BlockModule } from '../shared/appearance-schema'
import { moduleLookup, moduleHeading, nextModuleNumber } from '../shared/module-rules'
import { remoteImage } from './remote-image'
import { atomic, version } from './store'
import { printDocument } from './export-book'
import { dialog, type BrowserWindow } from 'electron'
declare const __PRINT_CSS__: string
const parser = (modules: BlockModule[]) => {
  const lookup = moduleLookup(modules)
  return new MarkdownIt({ html: false, breaks: true, linkify: true })
    .use(require('markdown-it-container'), 'math', { validate: (s: string) => !!lookup(s) })
    .use(require('markdown-it-footnote'))
    .use(require('markdown-it-task-lists'))
}
const escape = new MarkdownIt().utils.escapeHtml
export function pdfSections(body: string, modules = resolveModules()) {
  const lines = body.split(/\r?\n/)
  const tokens = parser(modules).parse(body, {})
  const list: { start: number; level: number; title: string }[] = []
  tokens.forEach((t, i) => {
    if (t.type === 'heading_open' && t.map && t.level === 0)
      list.push({ start: t.map[0], level: Number(t.tag[1]), title: tokens[i + 1].content })
  })
  if (!list.length || lines.slice(0, list[0].start).join('').trim())
    list.unshift({ start: 0, level: 0, title: list.length ? '前言' : '全文' })
  return list
}
function source(w: Workspace, patch: Patch) {
  const entry = w.require(patch.path)
  if (!article(entry.kind) && entry.kind !== 'page') throw Error('僅可匯出 Markdown 文章或頁面')
  if (entry.version !== patch.version) throw Error('檔案已更新，請關閉後重新匯出')
  const { body, yaml } = split(patch.raw)
  const title = String(parseYAML(yaml).fields.title || entry.title)
  return { entry, body, title }
}
export function inspectArticle(w: Workspace, patch: Patch) {
  const { body, title } = source(w, patch)
  return { title, sections: pdfSections(body, workspaceModules(w)) }
}
function legacy(text: string, warnings: string[], modules: BlockModule[]) {
  if (!text.includes('{%')) return text
  const lines = text.split('\n'),
    blocks: string[] = []
  for (const token of parser(modules).parse(text, {}).reverse()) {
    if (['fence', 'code_block'].includes(token.type) && token.map) {
      const [start, end] = token.map
      const content = lines.slice(start, end).join('\n')
      lines.splice(start, end - start, '\u0000CODE' + blocks.push(content) + '\u0000')
    }
  }
  return preprocessHexoTags(lines.join('\n'), warnings).replace(
    /\u0000CODE(\d+)\u0000/g,
    (_, i) => blocks[+i - 1] || '',
  )
}
function localBytes(w: Workspace, e: Entry, url: string) {
  if (/^data:image\/(?:png|gif|jpeg|webp);base64,/i.test(url))
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
  const ref = decodeURIComponent(url.split(/[?#]/)[0]).replace(/^\.\//, '')
  if (
    !/\.(png|gif|jpe?g|webp)$/i.test(ref) ||
    /[\\:\0]/.test(ref) ||
    ref.split('/').some((k) => k.startsWith('.'))
  )
    return
  const own = '/' + noteSlug(e) + '/'
  const rel = ref.startsWith(own) ? ref.slice(own.length) : ref
  const choices = rel.startsWith('/')
    ? [...(rel.startsWith('/img/') ? ['source' + rel] : []), 'source/public' + rel, 'assets' + rel]
    : [
        assetDir(e.path) + '/' + rel,
        path.posix.dirname(e.path) + '/' + rel,
        'source/img/' + rel,
        'source/images/' + rel,
      ]
  for (const name of choices) {
    const file = w.store.file(name)
    const stat = fs.statSync(file, { throwIfNoEntry: false })
    if (stat?.isFile() && stat.size <= 24 * 1024 * 1024) return fs.readFileSync(file)
  }
}
export async function renderArticle(w: Workspace, arg: Input['exportArticle']) {
  const { entry, body, title } = source(w, arg.patch)
  if (locked(entry.kind) && !arg.disclose) throw Error('請確認匯出未加密副本')
  const warnings: string[] = []
  const { modules, blocks } = workspaceModuleSettings(w)
  const lookup = moduleLookup(modules)
  const sections = pdfSections(body, modules),
    lines = body.split(/\r?\n/)
  const included = new Set(arg.starts)
  // Keep source line numbers so omitted chapters still contribute their counter
  // increments, but never include their text, images or URLs in the export.
  let include = false
  const starts = new Set(sections.map((s) => s.start))
  const selected = lines
    .map((line, i) => {
      if (starts.has(i)) include = included.has(i)
      return include ? line : ''
    })
    .join('\n')
  if (!selected.trim()) throw Error('請至少選一段有內容的章節')
  const md = parser(modules)
  if (arg.math)
    md.use(require('@neilsustc/markdown-it-katex'), {
      strict: false,
      throwOnError: false,
      trust: false,
      maxSize: 20,
    })
  md.use(anchor, { slugify, level: [1, 2, 3, 4, 5, 6] })
  const env = {}
  const counters = new Map<string, number>()
  const numbers = new Map<number, number>()
  const text = legacy(selected, warnings, modules)
  const tokens = md.parse(text, env)
  const all = selected === body ? tokens : md.parse(legacy(body, [], modules), {})
  for (const token of all) {
    if (token.type !== 'container_math_open' || !token.map) continue
    const meta = lookup(token.info)
    if (!meta) continue
    const n = nextModuleNumber(meta.rule, meta.title, counters)
    if (n !== undefined) numbers.set(token.map[0], n)
  }
  const urls = new Set<string>()
  for (const t of tokens)
    for (const c of t.children || []) if (c.type === 'image') urls.add(String(c.attrGet('src') || ''))
  const images = new Map<string, string>()
  let total = 0,
    remoteCount = 0
  for (const url of urls) {
    try {
      const external = /^https:\/\//i.test(url)
      if (external && (!arg.remote || ++remoteCount > 20)) throw Error()
      const buf = external ? Buffer.from(await remoteImage(url)) : localBytes(w, entry, url)
      if (!buf || total + buf.length > 96 * 1024 * 1024) throw Error()
      const { width, height, type } = imageSize(buf.subarray(0, 131072))
      if (
        !type ||
        !['jpg', 'png', 'gif', 'webp'].includes(type) ||
        !width ||
        !height ||
        width * height > 40000000
      )
        throw Error()
      total += buf.length
      images.set(
        url,
        'data:image/' + (type === 'jpg' ? 'jpeg' : type) + ';base64,' + buf.toString('base64'),
      )
    } catch {
      warnings.push(
        '圖片未嵌入 · ' + (url.startsWith('data:') ? '內嵌圖片' : url.split(/[?#]/)[0].slice(0, 140)),
      )
    }
  }
  md.renderer.rules.image = (ts, i) => {
    const t = ts[i],
      src = images.get(String(t.attrGet('src') || '')),
      alt = escape(t.content)
    return src
      ? '<img alt="' + alt + '" src="' + src + '">'
      : '<em>〔' + (alt || '圖片未嵌入') + '〕</em>'
  }
  md.renderer.rules.link_open = (ts, i) => {
    const href = String(ts[i].attrGet('href') || '')
    let url = ''
    try {
      const u = new URL(href, w.info.siteOrigin + pageURL(entry))
      if (['https:', 'http:', 'mailto:'].includes(u.protocol))
        url = href.startsWith('#') || u.origin === localOrigin ? href : u.href
    } catch {}
    return '<a href="' + escape(url) + '">'
  }
  const stack: BlockModule[] = []
  md.renderer.rules.container_math_open = (ts, i) => {
    const { rule, title } = lookup(ts[i].info)!
    stack.push(rule)
    const heading = moduleHeading(
      rule,
      title,
      numbers.get(ts[i].map?.[0] ?? -1),
      (value) => md.renderInline(value),
      escape,
    )
    const css = rule.kind === 'proof' ? 'proof' : rule.id
    // The PDF uses white paper. Only use validated light colours and fixed
    // border styles; never insert arbitrary workspace CSS into the print window.
    const b = blocks[rule.id]
    const ink = b?.light || '#526c97'
    let style = b?.light ? 'border-color:' + ink + ';' : ''
    if (b?.shape && b.shape !== 'original') {
      style = 'border:0;background:none;'
      if (b.shape === 'line') style += 'border-left:3px solid ' + ink + ';'
      if (b.shape === 'outline') style += 'border:1px solid ' + ink + ';'
    }
    if (
      b &&
      (b.fill != null || b.shape === 'tint' || (b.light && (!b.shape || b.shape === 'original')))
    )
      style += 'background:color-mix(in srgb,' + ink + ' ' + (b.fill ?? 9) + '%,white);'
    const attr = style ? ' style="' + style + '"' : ''
    const label = b?.light ? '<b style="color:' + ink + '">' : '<b>'
    return (
      '<section class="' + escape(css) + '"' + attr + '>' + (heading ? label + heading + '</b>' : '')
    )
  }
  md.renderer.rules.container_math_close = () => {
    const rule = stack.pop()
    const ending = rule?.ending ? '<div style="text-align:right">' + escape(rule.ending) + '</div>' : ''
    return ending + '</section>'
  }
  md.renderer.rules.fence = (ts, i) => {
    const t = ts[i],
      lang = t.info.trim().split(/\s/)[0]
    const code =
      lang && hljs.getLanguage(lang) && t.content.length < 250000
        ? hljs.highlight(t.content, { language: lang, ignoreIllegals: true }).value
        : escape(t.content)
    return (
      (t.info ? '<div class="caption">' + escape(t.info) + '</div>' : '') +
      '<pre><code>' +
      (arg.numbers ? buildNumberedCodeHtml(code).html : code) +
      '</code></pre>'
    )
  }
  const html = md.renderer.render(tokens, md.options, env)
  if (html.includes('katex-error')) warnings.push('有數學式無法渲染，請核對原稿')
  const content =
    '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';font-src data:;img-src data:"><title>' +
    escape(title) +
    '</title><style>' +
    __PRINT_CSS__ +
    'body{font-size:' +
    arg.size +
    'pt}</style></head><body>' +
    (arg.title ? '<header>' + escape(title) + '</header>' : '') +
    html +
    '</body></html>'
  return { content, warnings }
}
export async function exportArticle(win: BrowserWindow, w: Workspace, arg: Input['exportArticle']) {
  const { entry } = source(w, arg.patch)
  const { filePath, canceled } = await dialog.showSaveDialog(win, {
    defaultPath: entry.slug.replaceAll('/', '-') + '.pdf',
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  })
  if (canceled || !filePath) return ''
  if (path.extname(filePath).toLowerCase() !== '.pdf') throw Error('請使用 .pdf 副檔名')
  const expected = version(filePath)
  const { content, warnings } = await renderArticle(w, arg)
  if (warnings.length) {
    const choice = await dialog.showMessageBox(win, {
      icon: path.join(__dirname, 'asterquire.png'),
      type: 'warning',
      message: '有 ' + warnings.length + ' 項需要核對',
      detail: warnings.slice(0, 8).join('\n'),
      buttons: ['取消', '仍要匯出'],
      cancelId: 0,
      defaultId: 0,
    })
    if (!choice.response) return ''
  }
  const bytes = await printDocument(content, arg.paper, arg.footer)
  atomic(filePath, bytes, expected)
  return filePath
}
