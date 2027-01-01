import path from 'node:path'
import { setImmediate as yieldToWindow } from 'node:timers/promises'
import { bodyLinksSpanned, targetRange } from '@osdlc/markdown-link'
import { parse, postprocess, preprocess } from 'micromark'
import { math } from 'micromark-extension-math'
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
import { isScalar, isSeq, isMap } from 'yaml'
import { appearanceSchema, resolveModules } from '../shared/appearance-schema'
import { parseYAML, split } from '../shared/model'
import { localOrigin } from '../shared/site-origin'
import type { NoteSection } from '../shared/notes'
import { indexedBody, slugify } from './outline'
import { blobs, records, scalar, repository } from './sensitive-files'
import { hash } from './store'

export type PushIssue = {
  kind:
    'link' | 'anchor' | 'image' | 'cover' | 'wikilink' | 'embed' | 'project' | 'metadata' | 'duplicate'
  path: string
  title: string
  line: number
  existing: boolean
  blocking: boolean
  hash: string
  /** UTF-16 offsets in committed text after CRLF → LF, preserving a BOM. -1 disables patching. */
  from: number
  to: number
  target: string
  suggestions: string[]
}
export type PushReview = { head: string; base: string; articles: number; issues: PushIssue[] }
type Span = { at: number; value: string }
type Ref = Span & {
  kind: Exclude<PushIssue['kind'], 'anchor' | 'metadata' | 'duplicate'>
  section?: Span
  line: number
}
type Doc = {
  path: string
  slug: string
  title: string
  hash: string
  refs: Ref[]
  sections: NoteSection[]
  ids: Set<string>
  problem?: 'metadata' | 'duplicate'
  work?: boolean
}
type Index = {
  docs: Doc[]
  posts: Map<string, Doc>
  titles: Map<string, Doc | null>
  routes: Set<string>
  images: Set<string>
  files: Set<string>
  hidden: Set<string>
  origin: string
  base: string
}
const project = 'source/projects/projects.yml'
const services = 'src/lib/services.json'
const design = 'src/lib/appearance.json'
const library = 'source/_collections/library.json'
const hex = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const bad = '無法完整檢查待推送的文章引用。請確認本機提交完整後重試。'
const stale = '核對期間工作區已切換，請重新檢查。'
const fold = (s: string) => s.normalize('NFC').toLowerCase()
const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
const unsafe =
  /[\x00-\x1f\x7f]|(?:^|\/)(?:_drafts|_protected|\.git|\.env|\.post-passwords\.json)(?:\/|$)|-----BEGIN |github_pat_|gh[pousr]_|(?:password|passwd|secret|token|api[_-]?key|authorization|private[_-]?key)\s*["']?\s*[:=]|:\/\/[^/\s]*@|(?:[a-z]:[\\/]|\/(?:Users|home)\/)/i
const safe = (s: string) => s.length <= 500 && !unsafe.test(s) && !unsafe.test(decode(s))
const visible = (s: string) => !s.split('/').some((x) => /^[._]/.test(x))
const isPost = (file: string) =>
  file.startsWith('source/_posts/') && file.endsWith('.md') && visible(file.slice(14))
const isWork = (file: string) =>
  /^source\/_works\/(?:essays|fiction|poetry)\/[^._/][^/]*\.md$/.test(file)
const imageFile = /\.(?:png|jpe?g|webp|gif|avif|svg|bmp|ico)$/i
const builtin = new Set(
  'library about projects links goals resources map archives categories tags 404 stickies'.split(' '),
)
const utility = /^(?:archives|categories|tags|page|library|map|pagefind|_astro|_locked|vendor)\//
const fullRoute = (slug: string) => '/' + slug.split('/').map(encodeURIComponent).join('/') + '/'

function lineNumbers(raw: string) {
  const breaks: number[] = []
  for (let i = raw.indexOf('\n'); i !== -1; i = raw.indexOf('\n', i + 1)) breaks.push(i)
  return (at: number) => {
    let a = 0,
      b = breaks.length
    while (a < b) {
      const mid = (a + b) >>> 1
      if (breaks[mid] < at) a = mid + 1
      else b = mid
    }
    return a + 1
  }
}

function scalarRef(
  raw: string,
  offset: number,
  node: unknown,
  kind: 'cover' | 'project',
  line: (n: number) => number,
): Ref | undefined {
  if (!isScalar(node) || !node.range || typeof node.value !== 'string' || !node.value.trim()) return
  const [start, end] = node.range
  const quote = /['"]/.test(raw[offset + start]) ? 1 : 0
  const at = offset + start + quote
  const exact = !node.type?.startsWith('BLOCK') && raw.slice(at, offset + end - quote) === node.value
  return { kind, at: exact ? at : -1, line: line(at), value: node.value }
}

function references(source: string, offset: number, line: (n: number) => number, doc: Doc) {
  const { refs, ids } = doc
  function add(kind: 'image' | 'link', start: number, value: string, exact = true) {
    refs.push({ kind, at: exact ? offset + start : -1, value, line: line(offset + start) })
  }
  function notes(start: number, end: number) {
    const text = source.slice(start, end)
    if (!text.includes('[[')) return
    for (const r of bodyLinksSpanned(text)) {
      if (r.kind !== 'wikilink' && r.kind !== 'embed') continue
      const pos = start + r.start + (r.kind === 'embed' ? 3 : 2)
      const span = targetRange(r.raw)
      const at = span ? pos + span.start : -1
      const ref: Ref = {
        kind: r.kind,
        line: line(offset + pos),
        value: r.target,
        at: at >= 0 && source.startsWith(r.target, at) ? offset + at : -1,
      }
      if (r.heading) {
        const mark = r.raw.indexOf('#', span?.end ?? 0)
        const h = mark < 0 ? -1 : r.raw.indexOf(r.heading, mark + 1)
        ref.section = { value: r.heading, at: h < 0 ? -1 : offset + pos + h }
      }
      refs.push(ref)
    }
  }
  const skip = /^(?:code|pre|script|style|textarea)$/i
  function markup(raw: string, start: number) {
    function visit(node: DefaultTreeAdapterMap['node'], inAnchor = false) {
      if ('attrs' in node) {
        if (skip.test(node.tagName)) return
        inAnchor ||= node.tagName === 'a'
        for (const attr of node.attrs) {
          if (attr.name === 'id' || (node.tagName === 'a' && attr.name === 'name')) ids.add(attr.value)
          const link = node.tagName === 'a' && attr.name === 'href'
          const image = node.tagName === 'img' && attr.name === 'src'
          const loc = node.sourceCodeLocation?.attrs?.[attr.name]
          if ((!link && !image) || !loc) continue
          const original = raw.slice(loc.startOffset, loc.endOffset)
          const field = /^[^=\s]+\s*=\s*(["']?)(.*)\1$/s.exec(original)
          if (field)
            add(
              image ? 'image' : 'link',
              start + loc.endOffset - field[1].length - field[2].length,
              attr.value,
              field[2] === attr.value,
            )
        }
      }
      if (!inAnchor && node.nodeName === '#text' && node.sourceCodeLocation)
        notes(start + node.sourceCodeLocation.startOffset, start + node.sourceCodeLocation.endOffset)
      if ('childNodes' in node) for (const child of node.childNodes) visit(child, inAnchor)
    }
    visit(parseFragment(raw, { sourceCodeLocationInfo: true }))
  }
  // Micromark offsets point into original source, unlike rendered Markdown tokens.
  const events = postprocess(
    parse({ extensions: [math()] })
      .document()
      .write(preprocess()(source, undefined, true)),
  )
  const ignored = new Set([
    'link',
    'image',
    'definition',
    'codeText',
    'codeFenced',
    'codeIndented',
    'mathText',
    'mathFlow',
    'autolink',
  ])
  const ranges: { start: number; end: number }[] = []
  const labels = new Map<string, 'image' | 'link'>()
  const definitions = new Map<string, Span>()
  const normalize = (s: string) => fold(s.trim().replace(/\s+/g, ' '))
  let depth = 0,
    images = 0,
    code = 0,
    anchor = 0,
    definition = ''
  for (const [phase, t] of events) {
    const start = t.start.offset,
      end = t.end.offset
    if (ignored.has(t.type)) depth += phase === 'enter' ? 1 : -1
    if (t.type === 'image') images += phase === 'enter' ? 1 : -1
    if (phase !== 'enter') continue
    const text = source.slice(start, end)
    if (t.type === 'htmlText') {
      const tag = /^<(\/?)([a-z]+)\b/i.exec(text)
      if (tag && skip.test(tag[2])) code = Math.max(0, code + (tag[1] ? -1 : 1))
      if (tag && tag[2].toLowerCase() === 'a') anchor = Math.max(0, anchor + (tag[1] ? -1 : 1))
    }
    if (code) continue
    if (t.type === 'htmlFlow' || t.type === 'htmlText') markup(text, start)
    if (t.type === 'link' || t.type === 'image') {
      const m = /^!?\[([^\]]+)\](?:\[([^\]]*)\])?$/.exec(text)
      if (m) labels.set(normalize(m[2] || m[1]), images ? 'image' : 'link')
    }
    if (t.type === 'definitionLabelString') definition = normalize(text)
    if (t.type === 'definitionDestinationString' && !definitions.has(definition))
      definitions.set(definition, { value: text, at: start })
    if (t.type === 'resourceDestinationString' || t.type === 'autolinkProtocol')
      add(images ? 'image' : 'link', start, text)
    if (!depth && !anchor && t.type === 'data') {
      const last = ranges.at(-1)
      if (last && last.end === start) last.end = end
      else ranges.push({ start, end })
    }
  }
  for (const [key, kind] of labels) {
    const dest = definitions.get(key)
    if (dest) add(kind, dest.at, dest.value)
  }
  for (const range of ranges) notes(range.start, range.end)
}

function parseDoc(file: string, raw: string, modules: ReturnType<typeof resolveModules>) {
  const slug = path.posix.basename(file, '.md')
  const doc: Doc = {
    path: file,
    title: path.posix.basename(file),
    slug,
    hash: hash(raw),
    refs: [],
    sections: [],
    ids: new Set(),
    work: isWork(file),
  }
  const line = lineNumbers(raw)
  try {
    if (file === project) {
      const { doc: yaml } = parseYAML(raw)
      const groups = yaml.get('groups', true)
      if (isSeq(groups))
        for (const group of groups.items) {
          const items = isMap(group) && group.get('items', true)
          if (isSeq(items))
            for (const item of items.items) {
              const list = isMap(item) && item.get('relatedArticles', true)
              if (isSeq(list))
                for (const node of list.items) {
                  const ref = scalarRef(raw, 0, node, 'project', line)
                  if (ref) doc.refs.push(ref)
                }
            }
        }
      return doc
    }
    const parts = split(raw)
    const { fields, doc: yaml } = parseYAML(parts.yaml)
    if (fields.draft || fields.published === false || fields.password != null || fields.encrypt) return
    if (typeof fields.title === 'string' && fields.title.trim()) {
      if (safe(fields.title)) doc.title = fields.title
    } else doc.problem = 'metadata'
    const cover = scalarRef(raw, parts.prefix.length, yaml.get('cover', true), 'cover', line)
    if (cover) doc.refs.push(cover)
    const { source, sections } = indexedBody(raw, String(fields.series ?? ''), modules)
    doc.sections = sections
    for (const section of sections) doc.ids.add(section.id)
    references(source, raw.length - source.length, line, doc)
  } catch {
    doc.problem = 'metadata'
  }
  return doc
}

async function snapshot(
  root: string,
  revision: string,
  ensure: () => void,
  cache: Map<string, Doc | null>,
) {
  const files = new Map<string, string>()
  if (revision) {
    if (!hex.test(revision) || (await scalar(root, ['cat-file', '-t', revision])) !== 'commit')
      throw Error(bad)
    await records(
      root,
      [
        'ls-tree',
        '-rz',
        revision,
        '--',
        services,
        design,
        library,
        project,
        'src/pages',
        'assets',
        'source/_posts',
        'source/_works',
        'source/_protected',
        'source/_drafts',
        'source/public',
        'source/img',
      ],
      (row) => {
        const m = /^100(?:644|755) blob ([a-f0-9]+)\t(.+)$/s.exec(row)
        if (m && hex.test(m[1]) && safe(m[2])) files.set(m[2], m[1])
        // Keep only the route of a locked post. Never read protected blobs or suggest these names.
        if (m && /^source\/_(?:protected|drafts)\//.test(m[2]) && m[2].endsWith('.md'))
          files.set(m[2], '')
        if (files.size > 150000) throw Error(bad)
      },
    )
  }
  ensure()
  const index: Index = {
    origin: localOrigin,
    base: '/',
    docs: [],
    posts: new Map(),
    titles: new Map(),
    routes: new Set(builtin),
    images: new Set(),
    files: new Set([
      '/404.html',
      '/rss.xml',
      '/atom.xml',
      '/sitemap.xml',
      '/sitemap-index.xml',
      '/sitemap-0.xml',
      '/robots.txt',
      '/constellations.svg',
    ]),
    hidden: new Set(),
  }
  const data = new Map<string, string>()
  async function read(names: string[]) {
    const ids = new Set(
      names.map((name) => files.get(name)).filter((id): id is string => !!id && !data.has(id)),
    )
    const order = ids.values()
    let bytes = 0
    await blobs(root, ids, (raw) => {
      ensure()
      bytes += Buffer.byteLength(raw)
      if (bytes > 64 * 1024 * 1024) throw Error(bad)
      data.set(order.next().value!, raw.replace(/\r\n/g, '\n'))
    })
  }
  await read([services, design, library])
  const json = (file: string) =>
    JSON.parse((data.get(files.get(file) ?? '') ?? '{}').replace(/^\uFEFF/, ''))
  if (files.has(services)) {
    const config = json(services)
    const url = new URL(config.siteUrl || localOrigin)
    if (!url.username && !url.password && /^https?:$/.test(url.protocol)) index.origin = url.origin
    if (/^\/(?:[a-z0-9_-]+\/)*$/i.test(config.base)) index.base = config.base
  }
  const appearance = appearanceSchema.safeParse(json(design))
  const modules = resolveModules(appearance.success ? appearance.data : undefined)
  const publishedWorks = new Set<string>()
  for (const book of json(library).books ?? [])
    if (book.visibility === 'public')
      for (const section of book.sections)
        for (const item of section.works) if (!item.hidden) publishedWorks.add(item.slug)
  const names = new Set<string>()
  const media = new Map<string, Doc>()
  const documents: string[] = []
  for (const file of files.keys()) {
    if (
      isPost(file) ||
      file === project ||
      (isWork(file) && publishedWorks.has(path.posix.basename(file, '.md')))
    )
      documents.push(file)
    if (
      file.startsWith('source/_drafts/') ||
      (isWork(file) && !publishedWorks.has(path.posix.basename(file, '.md')))
    )
      index.hidden.add(path.posix.basename(file, '.md'))
    if (file.startsWith('source/_protected/')) {
      const name = file.slice('source/_protected/'.length)
      const listed = name.startsWith('_posts/') && visible(name.slice(7))
      if (listed || (visible(name) && name.endsWith('/index.md'))) {
        const slug = listed ? path.posix.basename(file, '.md') : path.posix.dirname(name)
        index.routes.add(slug)
        index.hidden.add(slug)
        names.add(fold(slug))
      }
    }
    if (
      /^src\/pages\/[^[]+\.astro$/.test(file) ||
      (file.startsWith('source/public/') && file.endsWith('.html'))
    ) {
      index.routes.add(
        file
          .replace(/^(?:src\/pages|source\/public)\//, '')
          .replace(/\.(astro|html)$/, '')
          .replace(/(^|\/)index$/, ''),
      )
    }
  }
  // Only tracked Markdown, selected public works, and known data files can enter cat-file.
  const key = (file: string) => [files.get(design), file, files.get(file)].join('\0')
  await read(documents.filter((file) => !cache.has(key(file))))
  let tick = Date.now()
  for (const file of documents) {
    if (Date.now() - tick > 18) {
      await yieldToWindow()
      ensure()
      tick = Date.now()
    }
    const id = key(file)
    if (!cache.has(id)) cache.set(id, parseDoc(file, data.get(files.get(file)!)!, modules) ?? null)
    const parsed = cache.get(id)
    if (!parsed) {
      index.hidden.add(path.posix.basename(file, '.md'))
      continue
    }
    const doc = { ...parsed }
    index.docs.push(doc)
    if (file === project) continue
    const { slug, title } = doc
    if (names.has(fold(slug)) || builtin.has(fold(slug)) || index.routes.has(slug))
      doc.problem = 'duplicate'
    names.add(fold(slug))
    media.set(file.slice(0, -3), doc)
    if (doc.work) continue
    index.routes.add(slug)
    index.posts.set(slug, doc)
    index.titles.set(title, index.titles.has(title) ? null : doc)
  }
  for (const file of files.keys()) {
    let url = ''
    if (file.startsWith('assets/')) url = '/' + file.slice(7)
    else if (file.startsWith('source/public/')) url = '/' + file.slice('source/public/'.length)
    else if (file.startsWith('source/img/')) url = file.slice('source'.length)
    else if (/^source\/_(?:posts|works)\//.test(file)) {
      for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) {
        const doc = media.get(dir)
        if (!doc) continue
        if (!doc.work || imageFile.test(file)) url = '/' + doc.slug + file.slice(dir.length)
        break
      }
    }
    if (
      !url ||
      /(?:^|\/)(?:\.|node_modules\/|_works\/)|\.(?:map|pem|key|log|bak|tmp|md|mdx|env|sqlite)$/i.test(
        url,
      )
    )
      continue
    index.files.add(url)
    if (imageFile.test(url)) index.images.add(url)
  }
  return index
}

// Compare occurrences, not line numbers. Inserting a paragraph must not turn
// an old warning into a new failure. A removed target is checked at every source.
type Problem = Omit<PushIssue, 'existing' | 'suggestions'> & { key: string; suggest: () => string[] }
function problems(index: Index, prior?: Index) {
  const output: Problem[] = []
  const slugs = [...index.posts.keys()].filter((x) => !index.hidden.has(x))
  // Never use ambiguous or private display names as proposed replacements.
  const wikiNames = [
    ...new Set([
      ...slugs,
      ...[...index.titles].flatMap(([title, post]) =>
        post && !index.posts.has(title) && !index.hidden.has(title) && !title.endsWith('.md')
          ? [title]
          : [],
      ),
    ]),
  ]
  const images = new Map<string, string[]>()
  for (const image of index.images) {
    const name = path.posix.basename(image)
    const list = images.get(name) ?? []
    list.push(image)
    images.set(name, list)
  }
  const imageNames = [...images.keys()]
  const routes = [...new Set([...slugs, ...builtin])]
  const redirects = new Map<string, string>()
  if (prior) {
    const byHash = new Map<string, string | null>()
    for (const p of index.posts.values()) byHash.set(p.hash, byHash.has(p.hash) ? null : p.slug)
    for (const p of prior.posts.values()) {
      const next = index.posts.get(p.slug) ?? index.titles.get(p.title)
      const slug = next?.slug ?? byHash.get(p.hash)
      if (slug && !index.hidden.has(slug)) {
        redirects.set(p.slug, slug)
        if (prior.titles.get(p.title) === p) redirects.set(p.title, slug)
      }
    }
  }
  function nearest(input: string, options: string[], prefer?: string) {
    const query = fold(input).slice(0, 96)
    const ranked: { name: string; score: number }[] = []
    if (prefer && options.includes(prefer)) ranked.push({ name: prefer, score: -1 })
    for (const name of options) {
      if (name === prefer || !safe(name)) continue
      const option = fold(name)
      const limit = Math.min(6, Math.max(1, Math.ceil(query.length * 0.34)))
      if (Math.abs(option.length - query.length) > limit) continue
      const row = Array.from({ length: query.length + 1 }, (_, i) => i)
      for (let j = 1; j <= option.length; j++) {
        let last = row[0]
        row[0] = j
        for (let i = 1; i <= query.length; i++) {
          const prev = row[i]
          row[i] = Math.min(row[i - 1] + 1, prev + 1, last + Number(query[i - 1] !== option[j - 1]))
          last = prev
        }
      }
      if (row[query.length] <= limit) ranked.push({ name, score: row[query.length] })
    }
    return ranked
      .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
      .slice(0, 3)
      .map((x) => x.name)
  }
  for (const doc of index.docs) {
    function issue(
      kind: PushIssue['kind'],
      line: number,
      identity: unknown,
      span?: Span,
      suggest = () => [] as string[],
      blocking = true,
    ) {
      const exact =
        span &&
        span.at >= 0 &&
        span.value &&
        safe(span.value) &&
        !index.hidden.has(span.value) &&
        !index.hidden.has(
          decode(span.value)
            .replace(/^\/?(?:\.\.\/)*|\/$/g, '')
            .split('/')[0],
        )
      const from = span && exact ? span.at : -1
      const target = span && exact ? span.value : ''
      const key = JSON.stringify([doc.path === project ? project : doc.slug, kind, identity])
      output.push({
        key,
        kind,
        path: doc.path,
        title: doc.title,
        line,
        hash: doc.hash,
        from,
        to: from + target.length,
        target,
        blocking,
        suggest: exact ? suggest : () => [],
      })
      if (output.length > 5000) throw Error(bad)
    }
    if (doc.problem) issue(doc.problem, 1, doc.path)
    for (const ref of doc.refs) {
      const { kind, value, line, at } = ref
      if (kind === 'project' || kind === 'wikilink' || kind === 'embed') {
        const name = kind === 'project' ? value.trim() : value.replace(/\.md$/, '')
        const article =
          index.posts.get(name) ?? (kind !== 'project' ? index.titles.get(name) : undefined)
        if (!article) {
          const literal = name && value.startsWith(name) ? { at, value: name } : ref
          issue(kind, line, name, literal, () =>
            nearest(name, kind === 'project' ? slugs : wikiNames, redirects.get(name)).filter(
              (n) => !/[#|[\]"']/.test(n),
            ),
          )
        } else if (ref.section) {
          const heading = ref.section.value
          const valid =
            article.sections.some(
              (s) => s.text === heading || (s.type === 'heading' && s.id === heading),
            ) || article.sections.filter((s) => s.legacy === heading).length === 1
          if (!valid)
            issue(kind, line, [name, heading], ref.section, () =>
              nearest(heading, article.sections.map((s) => s.key).filter(Boolean)),
            )
        }
        continue
      }

      if (
        !value ||
        /^(?:data:|mailto:|tel:|javascript:)|^(?:[a-z0-9-]+\.)+(?:com|org|net|edu|io|dev)$/i.test(value)
      )
        continue
      let url: URL
      try {
        url = new URL(value, index.origin + fullRoute(doc.slug))
      } catch {
        continue
      }
      if (url.origin !== index.origin || url.username || url.password) continue
      const address = value.split(/[?#]/, 1)[0]
      const rawPath = address.replace(/^(?:https?:)?\/\/[^/]+/i, '')
      const span = { at: at < 0 ? -1 : at + address.length - rawPath.length, value: rawPath }
      const prefixed = index.base !== '/' && url.pathname.startsWith(index.base)
      const pathname = decode(prefixed ? '/' + url.pathname.slice(index.base.length) : url.pathname)
      if (index.files.has(pathname)) continue
      const route = pathname
        .replace(/^\/(?:\d{4}\/\d{2}\/\d{2}\/)?/, '')
        .replace(/(?:^|\/)index\.html$|\/$/, '')
      const article = index.posts.get(route)
      if (kind === 'image' || kind === 'cover' || imageFile.test(pathname)) {
        issue(kind, line, pathname, span, () => {
          return nearest(path.posix.basename(pathname), imageNames)
            .flatMap((name) => images.get(name) ?? [])
            .sort(
              (a, b) =>
                Number(!a.startsWith('/' + doc.slug + '/')) -
                Number(!b.startsWith('/' + doc.slug + '/')),
            )
            .slice(0, 3)
            .map((p) => {
              if (!rawPath.startsWith('/') && p.startsWith('/' + doc.slug + '/'))
                p = p.slice(doc.slug.length + 2)
              else if (prefixed) p = index.base + p.slice(1)
              return p.split('/').map(encodeURIComponent).join('/')
            })
        })
      } else if (route && !index.routes.has(route) && !utility.test(route)) {
        // A route present in the compared commit is not merely an unknown dynamic page.
        const removed = prior?.routes.has(route) || prior?.files.has(pathname)
        const uncertain =
          !removed && (route.includes('/') || route.includes('.') || !rawPath.startsWith('/'))
        issue(
          'link',
          line,
          route,
          span,
          () =>
            nearest(route, routes, redirects.get(route)).map(
              (s) => (prefixed ? index.base : '/') + encodeURIComponent(s) + '/',
            ),
          !uncertain,
        )
      } else if (article && url.hash) {
        const id = decode(url.hash.slice(1))
        const key = fold(slugify(decode(id)))
        if (
          article.ids.has(id) ||
          /^(?:main|top|comments|fn(?:ref)?\d+(?::\d+)?)$/.test(id) ||
          article.sections.filter((s) => s.type === 'heading' && fold(s.id) === key).length === 1
        )
          continue
        const start = value.indexOf('#') + 1
        issue(
          'anchor',
          line,
          [route, id],
          { at: at < 0 || !start ? -1 : at + start, value: value.slice(start) },
          () => nearest(key, [...article.ids]).map(encodeURIComponent),
        )
      }
    }
  }
  return output
}

export async function pushReview(
  root: string,
  head: string,
  base: string | undefined,
  current: () => boolean = () => true,
): Promise<PushReview> {
  const ensure = () => {
    if (!current()) throw Error(stale)
  }
  try {
    ensure()
    if (!hex.test(head) || (base && !hex.test(base))) throw Error(bad)
    if ((await scalar(root, ['rev-parse', '--is-bare-repository'])) !== 'true') await repository(root)
    const cache = new Map<string, Doc | null>()
    const before = base ? await snapshot(root, base, ensure, cache) : undefined
    const next = await snapshot(root, head, ensure, cache)
    const known = new Map<string, number>()
    if (before)
      for (const issue of problems(before)) known.set(issue.key, (known.get(issue.key) ?? 0) + 1)
    const issues: PushIssue[] = []
    let tick = Date.now()
    for (const { key, suggest, ...issue } of problems(next, before)) {
      if (Date.now() - tick > 18) {
        await yieldToWindow()
        ensure()
        tick = Date.now()
      }
      const count = known.get(key) ?? 0
      if (count) known.set(key, count - 1)
      const suggestions = [...new Set(suggest())].filter((s) => s !== issue.target && safe(s))
      issues.push({ ...issue, existing: count > 0, suggestions })
    }
    ensure()
    issues.sort(
      (a, b) =>
        Number(a.existing) - Number(b.existing) ||
        a.path.localeCompare(b.path) ||
        a.line - b.line ||
        a.from - b.from,
    )
    return { head, base: base ?? '', articles: next.posts.size, issues }
  } catch {
    ensure()
    throw Error(bad)
  }
}
