import fs from 'node:fs'
import { isScalar } from 'yaml'
import type { LinkChecks } from './link-checks'
import { pageLinks } from './page-links'
import { setImmediate as yieldToWindow } from 'node:timers/promises'
import { PublicationReview, type ReviewCategory } from './publication-review'
import { htmlURLs } from './media-ranges'
import { indexedBody, makeMarkdown, workspaceModules, sectionsFor, slugify } from './outline'
import type { NoteSection } from '../shared/notes'
import { bodyLinksSpanned } from '@osdlc/markdown-link'
import {
  article,
  assetDir,
  ignoredDraftWarning,
  locked,
  noteSlug,
  pageURL,
  split,
  parseYAML,
  type Entry,
} from '../shared/model'
import { passwd, read } from './store'
import type { Workspace } from './workspace'

type Issue = {
  category?: 'missing-image' | 'broken-link' | ReviewCategory
  path: string
  line: number
  message: string
  blocking: boolean
}
type Edge = {
  from: string
  to: string
  line: number
  embed: boolean
  section?: string
  targetLine?: number
  invalid?: boolean
}
type Ref = {
  from: Entry
  target: string
  section?: string
  line: number
  embed: boolean
  href?: boolean
}
function decode(s: string) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
function linkTarget(site: string, e: Entry, href: string, line: number): Ref | undefined {
  if (!href) return
  try {
    const url = new URL(href, site + pageURL(e))
    if (url.origin !== site) return
    const target = decode(url.pathname)
      .replace(/^\/\d{4}\/\d{2}\/\d{2}\//, '/')
      .replace(/^\/|\/$/g, '')
    if (!target || (target === noteSlug(e) && !url.hash)) return
    return {
      from: e,
      target,
      line,
      section: decode(url.hash.slice(1)) || undefined,
      href: true,
      embed: false,
    }
  } catch {
    return
  }
}
const fold = (s: string) => s.normalize('NFC').toLowerCase()
// The lightweight check is also used inside synchronous edit transactions.
export function audit(w: Workspace) {
  const steps = scan(w, false)
  for (;;) {
    const result = steps.next()
    if (result.done) return result.value
  }
}
// The inspector additionally reads image headers and validates KaTeX.
// Allow IPC and the window to respond between batches, without letting an
// older workspace or an overlapping inspection replace the current result.
export async function publicationAudit(w: Workspace, current = () => true, checks?: LinkChecks) {
  const steps = scan(w, true, checks)
  let nextBreak = 0
  for (;;) {
    const result = steps.next()
    if (result.done) return result.value
    if (performance.now() >= nextBreak) {
      await yieldToWindow()
      if (!current()) throw Error('這次檢查已由新的工作區或檢查取代')
      nextBreak = performance.now() + 16
    }
  }
}
function* scan(w: Workspace, detailed: boolean, checks?: LinkChecks) {
  const site = w.info.siteOrigin
  const review = detailed ? new PublicationReview(add, checks, site) : undefined
  const anchors = new Map<string, Set<string>>()
  const repaired: { path: string; line: number }[] = []
  const entries = w.scan()
  const modules = workspaceModules(w)
  const md = makeMarkdown(modules)
  const issues: Issue[] = [],
    edges: Edge[] = [],
    refs: Ref[] = []
  const headings: Record<string, string[]> = Object.create(null)
  const sections: Record<string, NoteSection[]> = Object.create(null)
  const media: { path: string; file: string; line: number }[] = []
  const routes = new Map<string, Entry>(),
    orders = new Map<string, Entry>()
  const notes = entries.filter((e) => article(e.kind))
  const passwords = (() => {
    try {
      return JSON.parse(read(w.store.file(passwd))) as Record<string, unknown>
    } catch {
      return {}
    }
  })()
  function add(
    e: Entry,
    line: number,
    message: string,
    blocking = false,
    category?: Issue['category'],
  ) {
    issues.push({
      path: e.path,
      line,
      message,
      category,
      blocking: blocking && (!e.unpublished || e.kind !== 'draft'),
    })
  }
  for (const e of entries) {
    if (e.error) add(e, Number(/^第 (\d+) 行/.exec(e.error)?.[1] || 1), e.error, true)
    if (!article(e.kind)) {
      if ((checks || review) && !e.error && (e.kind === 'data' || e.kind === 'page')) {
        yield
        pageLinks(checks, e, w.open(e.path).raw, md, review)
      }
      continue
    }
    const key = fold(noteSlug(e))
    const other = routes.get(key)
    if (other) {
      add(e, 1, '文章網址重複', true)
      add(other, 1, '文章網址重複', true)
    }
    routes.set(key, e)
    if (e.error) continue
    if (e.kind !== 'work' && e.series && e.order !== undefined && !e.unpublished) {
      const slot = JSON.stringify([e.series, e.order])
      if (orders.has(slot)) {
        add(e, 1, '系列章號重複')
        add(orders.get(slot)!, 1, '系列章號重複')
      }
      orders.set(slot, e)
    }
    if (detailed) yield
    const { raw, version } = w.open(e.path)
    if (version !== e.version) throw Error('原稿已變更，請重新檢查')
    const { header, body, yaml } = split(raw)
    const { fields, doc } = parseYAML(yaml)
    if (fields.encrypt && !locked(e.kind)) add(e, 1, '需要保護的文章請移入專用資料夾', true)
    if ('password' in fields) add(e, 1, '請移除文章標頭內的密碼，使用獨立密碼表', true)
    if (locked(e.kind)) {
      if (e.ignoredDraft) add(e, 1, ignoredDraftWarning, true)
      const password = passwords && Object.hasOwn(passwords, e.slug) && passwords[e.slug]
      if (typeof password !== 'string' || !password) add(e, 1, '缺少有效的閱讀密碼', true)
      else if (String(fields.message || '').includes(password)) add(e, 1, '提示含有閱讀密碼', true)
    }
    function image(src: string, line: number, cover = false) {
      if (!src || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(src)) return
      const url = decode(src.split(/[?#]/)[0])
      const rel = url.startsWith('/' + noteSlug(e) + '/') ? url.slice(noteSlug(e).length + 2) : url
      const owner = notes.find(
        (n) => !n.unpublished && !locked(n.kind) && rel.startsWith('/' + noteSlug(n) + '/'),
      )
      const candidates = owner
        ? [assetDir(owner.path) + rel.slice(noteSlug(owner).length + 1)]
        : rel.startsWith('/')
          ? [
              ...(rel.startsWith('/img/') ? ['source' + rel] : []),
              'source/public' + rel,
              'assets' + rel,
            ]
          : [assetDir(e.path) + '/' + rel.replace(/^\.\//, '')]
      const found = candidates.find((f) => {
        try {
          return fs.statSync(w.store.file(f)).isFile()
        } catch {
          return false
        }
      })
      const file = found || candidates[0]
      media.push({ path: e.path, file: locked(e.kind) ? '上鎖文件內的圖片' : file, line })
      if (found) {
        if (review) review.asset(e, line, w.store.file(found), found, cover)
        return
      }
      add(
        e,
        line,
        locked(e.kind) ? '找不到受保護的文章圖片' : '找不到圖片 · ' + url,
        locked(e.kind) && !rel.startsWith('/'),
        'missing-image',
      )
    }
    if (typeof fields.cover === 'string') {
      const at = Math.max(1, header.split('\n').findIndex((l) => /^cover:/.test(l)) + 1)
      image(fields.cover, at, true)
      review?.link(e, at, fields.cover, true)
    }
    // Review cards render source links outside of the Markdown body.
    if (review && !locked(e.kind) && e.categories[0] === 'Fragments' && fields.work) {
      const links = (fields.work as { links?: Record<string, string> }).links
      for (const [name, href] of Object.entries(links ?? {})) {
        const node = doc.getIn(['work', 'links', name], true)
        const start = isScalar(node) ? node.range?.[0] : undefined
        if (typeof href === 'string')
          review.link(e, start === undefined ? 1 : yaml.slice(0, start).split('\n').length + 1, href)
      }
    }
    let offset = header.split('\n').length
    const ids = new Set<string>()
    const markup = (line: number) => (node: import('parse5').DefaultTreeAdapterMap['element']) => {
      const at = line + (node.sourceCodeLocation?.startLine ?? 1) - 1
      const id = node.attrs.find(
        (a) => a.name === 'id' || (node.tagName === 'a' && a.name === 'name'),
      )?.value
      if (id) ids.add(id)
      if (node.tagName === 'img' && !node.attrs.some((a) => a.name === 'alt')) review?.alt(e, at)
      if (review)
        for (const attr of node.attrs) {
          const embedded =
            node.tagName === 'iframe' &&
            (attr.name === 'data-light' || attr.name === 'data-dark') &&
            node.attrs.some((a) => a.name === 'class' && a.value.split(/\s+/).includes('theme-embed'))
          if (attr.name === 'href' || attr.name === 'src' || embedded)
            review.link(
              e,
              at,
              attr.value,
              node.tagName === 'img',
              node.tagName === 'img' || node.tagName === 'a',
            )
        }
    }
    if (locked(e.kind)) {
      // Only inspect local targets. Keep protected headings, labels, source URLs
      // and body text out of public search, the graph and diagnostic messages.
      function inspectTarget(src: string, line: number, link = false) {
        if (!src || src.startsWith('#')) return
        let url: URL
        try {
          url = new URL(src, site + '/' + noteSlug(e) + '/')
        } catch {
          return
        }
        if (url.origin !== site) return
        const pathname = decode(url.pathname).replace(/^\/\d{4}\/\d{2}\/\d{2}\//, '/')
        const local = pathname.startsWith('/' + noteSlug(e) + '/')
        if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(pathname)) {
          if (!link && local) add(e, line, '受保護的圖片格式無法封裝', true)
          return
        }
        if (!local) add(e, line, '上鎖文件引用公開素材，圖片不會上鎖')
        image(url.pathname.replace(/^\/\d{4}\/\d{2}\/\d{2}\//, '/'), line)
      }
      const tokens = md.parse(body, {})
      // Match LockedPost's case-insensitive lookup without returning private
      // titles or headings to the graph, search or diagnostics.
      anchors.set(e.path, new Set(sectionsFor(tokens, offset, modules).map((h) => h.id.toLowerCase())))
      if (review) yield* review.markdown(e, tokens, body, offset)
      for (const t of tokens) {
        let line = offset + (t.map?.[0] || 0)
        for (const c of t.children || [t]) {
          if (review) yield
          if (c.type === 'image') inspectTarget(String(c.attrGet('src') || ''), line)
          if (c.type === 'link_open') inspectTarget(String(c.attrGet('href') || ''), line, true)
          if (c.type === 'html_inline' || c.type === 'html_block')
            htmlURLs(
              c.content,
              0,
              (at, value, type) =>
                inspectTarget(
                  value,
                  line + c.content.slice(0, at).split('\n').length - 1,
                  type !== 'HTML 圖片',
                ),
              markup(line),
            )
          line +=
            c.type === 'softbreak' || c.type === 'hardbreak' ? 1 : c.content.split('\n').length - 1
        }
      }
      continue
    }
    const index = indexedBody(raw, e.series, modules)
    offset = index.offset
    if (review) yield* review.markdown(e, index.tokens, index.source, offset)
    anchors.set(e.path, ids)
    sections[e.path] = index.sections
    headings[e.path] = index.sections.filter((s) => s.type === 'heading').map((s) => s.text)
    for (const t of index.tokens) {
      let line = (t.map?.[0] || 0) + offset
      if (t.type !== 'inline' && t.type !== 'html_block') continue
      let insideLink = false
      for (const c of t.children || [t]) {
        if (review) yield
        if (c.type === 'image') image(String(c.attrGet('src') || ''), line)
        if (c.type === 'link_open') {
          insideLink = true
          const ref = linkTarget(site, e, String(c.attrGet('href') || ''), line)
          if (ref) refs.push(ref)
        }
        if (c.type === 'html_block' || c.type === 'html_inline')
          htmlURLs(
            c.content,
            0,
            (at, value, type) => {
              if (type === 'HTML 圖片') {
                image(value, line + c.content.slice(0, at).split('\n').length - 1)
                return
              }
              const tag = c.content.slice(c.content.lastIndexOf('<', at), at)
              if (!/^<a\s/i.test(tag) || !/\shref\s*=\s*['"]?$/i.test(tag)) return
              const ref = linkTarget(
                site,
                e,
                value,
                line + c.content.slice(0, at).split('\n').length - 1,
              )
              if (ref) refs.push(ref)
            },
            markup(line),
          )
        if (c.type === 'link_close') insideLink = false
        if (c.type === 'text' && !insideLink && c.content.includes('[[')) {
          for (const r of bodyLinksSpanned(c.content)) {
            if (r.kind !== 'wikilink' && r.kind !== 'embed') continue
            const standalone = t.content.trim() === c.content.slice(r.start, r.end)
            if (r.kind === 'embed' && !standalone) add(e, line, '嵌入須獨立成段，否則只會顯示連結')
            refs.push({
              from: e,
              target: r.target.replace(/\.md$/, ''),
              section: r.heading || undefined,
              line,
              embed: standalone && r.kind === 'embed',
            })
          }
        }
        if (c.type === 'softbreak' || c.type === 'hardbreak') line++
        else line += c.content.split('\n').length - 1
      }
    }
  }
  if (detailed) {
    const now = new Map(
      w
        .list()
        .filter((e) => article(e.kind))
        .map((e) => [e.path, e.version]),
    )
    if (now.size !== notes.length || notes.some((e) => now.get(e.path) !== e.version))
      throw Error('原稿已變更，請重新檢查')
  }
  review?.finish()
  for (const r of refs) {
    const { from, target, line, embed } = r
    const pool = notes.filter(
      (n) =>
        !n.error &&
        !n.unpublished &&
        n.kind === 'post',
    )
    const byTitle = pool.filter((n) => n.title === target)
    const to = r.href
      ? routes.get(fold(target))
      : (pool.find((n) => noteSlug(n) === target) ?? (byTitle.length === 1 ? byTitle[0] : undefined))
    if (!to) {
      if (r.href) {
        // Report unknown post-style paths, without claiming static or generated routes are broken.
        const slug = target
        if (
          slug &&
          !/[./\\]/.test(slug) &&
          ![
            'categories',
            'archives',
            'page',
            'img',
            'map',
            'library',
            '_locked',
            'pagefind',
          ].includes(slug) &&
          !entries.some(
            (e) =>
              e.path === 'src/pages/' + target + '.astro' ||
              e.path === 'src/pages/' + target + '/index.astro' ||
              e.path.startsWith('source/public/' + target + '/') ||
              e.path === 'source/public/' + target + '.html',
          )
        )
          add(from, line, '找不到站內文章或頁面 · /' + target + '/', false, 'broken-link')
      } else
        add(
          from,
          line,
          byTitle.length > 1 ? '同名文章，請改用網址代稱' : '找不到可引用的文章，請確認網址及公開狀態',
          true,
          'broken-link',
        )
      continue
    }
    if (
      r.href &&
      from.path !== to.path &&
      (to.unpublished ||
        to.kind === 'work' ||
        to.kind === 'private-page')
    ) {
      add(
        from,
        line,
        to.kind === 'work'
          ? '這篇已改為作品集限定，請改連收錄它的文集'
          : '連結指向草稿或獨立保護頁',
        false,
        'broken-link',
      )
      edges.push({ from: from.path, to: to.path, line, embed: false, invalid: true })
      continue
    }
    if (r.href && noteSlug(to) !== target) {
      add(from, line, '文章網址大小寫不符', false, 'broken-link')
      edges.push({ from: from.path, to: to.path, line, embed: false, invalid: true })
      continue
    }
    let section: NoteSection | undefined
    if (r.section) {
      const all = sections[to.path] || []
      if (r.href) {
        section = all.find((x) => x.id === r.section)
        // connectNotes repairs old hashes only for a single matching
        // heading on a listed, readable, published post.
        if (!section && !to.unpublished && !locked(to.kind)) {
          const key = slugify(decode(r.section)).toLowerCase()
          const matches = all.filter((h) => h.type === 'heading' && h.id.toLowerCase() === key)
          if (matches.length === 1) {
            section = matches[0]
            repaired.push({ path: from.path, line })
          }
        }
      } else {
        section =
          all.find((x) => x.type === 'heading' && (x.text === r.section || x.id === r.section)) ??
          all.find((x) => x.type === 'math' && x.text === r.section)
        if (!section) {
          const old = all.filter((x) => x.type === 'math' && x.legacy === r.section)
          if (old.length === 1) section = old[0]
        }
      }
      if (
        !section &&
        !(r.href && anchors.get(to.path)?.has(locked(to.kind) ? r.section.toLowerCase() : r.section))
      )
        add(from, line, '找不到指定章節或定理標題', false, 'broken-link')
    }
    const invalid = !!r.section && !section && !r.href
    if (from.path !== to.path || embed)
      edges.push({
        from: from.path,
        to: to.path,
        line,
        embed,
        section: section?.text,
        targetLine: section?.line,
        invalid,
      })
  }
  const graph = new Map<string, string[]>()
  for (const e of edges)
    if (e.embed && !e.invalid) graph.set(e.from, [...(graph.get(e.from) || []), e.to])
  for (const e of edges.filter((e) => e.embed && !e.invalid)) {
    const seen = new Set<string>(),
      stack = [e.to]
    while (stack.length) {
      const key = stack.pop()!
      if (key === e.from) {
        issues.push({
          path: e.from,
          line: e.line,
          message: '循環嵌入，請將其中一處改成連結',
          category: 'broken-link',
          blocking: true,
        })
        break
      }
      if (seen.has(key)) continue
      seen.add(key)
      stack.push(...(graph.get(key) || []))
    }
  }
  return { issues, edges, headings, sections, media, repaired, count: notes.length }
}
export type Audit = ReturnType<typeof audit>
