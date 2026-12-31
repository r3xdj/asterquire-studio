import { localOrigin } from '../shared/site-origin'
import { bodyLinksSpanned, targetRange } from '@osdlc/markdown-link'
import { parse, postprocess, preprocess } from 'micromark'
import { math } from 'micromark-extension-math'
import { isMap, isScalar, parseDocument } from 'yaml'
import { article, locked, noteSlug, pageURL, split, type Entry } from '../shared/model'
import { htmlURLs } from './media-ranges'

type Rename = { before: Entry; after: Entry }
const label = (title: string) => title.replace(/[\\\[\]]/g, '\\$&').replace(/[\r\n]+/g, ' ')
const htmlLabel = (title: string) =>
  title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const mdLabel = (title: string) => htmlLabel(label(title))
const excluded = /^(?:code|pre|script|style|textarea)$/i

// Match the Blog's slug-first resolution. Only use unpublished notes as a
// fallback for links being prepared before publication. Ambiguity is never a
// reason to replace another author's text.
function wikiIndex(entries: Entry[]) {
  const drafts = new Map<string, Entry | null>()
  const slugs = new Map<string, Entry | null>(),
    titles = new Map<string, Entry | null>()
  function add(map: Map<string, Entry | null>, key: string, e: Entry) {
    map.set(key, map.has(key) ? null : e)
  }
  for (const e of entries) {
    if (
      e.error ||
      !article(e.kind) ||
      locked(e.kind) ||
      e.kind === 'work'
    )
      continue
    if (e.unpublished || e.kind === 'draft') {
      add(drafts, noteSlug(e), e)
      if (e.title !== noteSlug(e)) add(drafts, e.title, e)
      continue
    }
    add(slugs, noteSlug(e), e)
    add(titles, e.title, e)
  }
  return (key: string) =>
    slugs.has(key) ? slugs.get(key) : titles.has(key) ? titles.get(key) : drafts.get(key)
}

// All edits refer to source offsets in the original file. Never reserialize
// Markdown/YAML or run a sequence of replacements over another rename.
export function rewriteArticleLinks(
  raw: string,
  from: Entry,
  changes: Rename[],
  entries: Entry[],
  site = localOrigin,
): string {
  if (from.error || (!article(from.kind) && from.kind !== 'page') || !changes.length) return raw
  if (
    !raw.includes('%') &&
    !changes.some(({ before }) => raw.includes(before.slug) || raw.includes(before.title))
  )
    return raw
  let parts: ReturnType<typeof split>
  try {
    parts = split(raw)
  } catch {
    return raw
  }
  const { header, body, yaml, prefix } = parts
  const byPath = new Map(changes.map((c) => [c.before.path, c]))
  const edits = new Map<number, { end: number; text: string }>()
  function replace(start: number, end: number, text: string) {
    if (raw.slice(start, end) !== text) edits.set(start, { end, text })
  }
  const base = site + pageURL(from)
  function rewriteURL(at: number, value: string) {
    const path = value.split(/[?#]/, 1)[0]
    if (!path || path.includes('\\') || /%(?:2f|5c)/i.test(path)) return
    let resolved: string
    try {
      const u = new URL(path, base)
      if (u.origin !== site || u.username || u.password) return
      resolved = decodeURIComponent(u.pathname).replace(/^\/\d{4}\/\d{2}\/\d{2}\//, '/')
    } catch {
      return
    }
    for (const c of changes) {
      const old = noteSlug(c.before),
        next = noteSlug(c.after)
      const direct = resolved === '/' + old || resolved === '/' + old + '/'
      if (!direct && !resolved.startsWith('/' + old + '/')) continue
      // Only replace an explicit slug segment. A bare asset filename
      // relative to the renamed article remains correct after the move.
      if (old !== next) {
        const segments = path.split('/')
        const count = resolved.slice(old.length + 1).split('/').length - 1
        const i = segments.length - count - 1
        let written: string
        try {
          written = decodeURIComponent(segments[i])
        } catch {
          return
        }
        if (written !== c.before.slug) continue
        const route = next.split('/')
        segments.splice(
          i,
          1,
          ...route.map((s) => (written === segments[i] ? s : encodeURIComponent(s))),
        )
        replace(at, at + path.length, segments.join('/'))
      }
      if (direct) return c
    }
  }
  // These are the URL-bearing fields in the article schema. In particular,
  // a novel's "next" and a work's "title" are human-written descriptions.
  const doc = parseDocument(yaml)
  if (doc.errors.length) return raw
  function field(v: unknown) {
    if (!isScalar(v) || !v.range || typeof v.value !== 'string' || v.type?.startsWith('BLOCK')) return
    const [a, b] = v.range
    const pad = /["']/.test(yaml[a]) ? 1 : 0
    if (yaml.slice(a + pad, b - pad) === v.value) rewriteURL(prefix.length + a + pad, v.value)
  }
  field(doc.get('cover', true))
  const links = doc.getIn(['work', 'links'], true)
  if (isMap(links)) for (const item of links.items) field(item.value)

  const events = postprocess(
    parse({ extensions: [math()] })
      .document()
      .write(preprocess()(body, undefined, true)),
  )
  const wikiText: { start: number; end: number }[] = []
  let htmlCode = 0,
    anchor = 0,
    depth = 0
  // Reference definitions may follow the link. Retain the definition ID
  // even when a shortcut label needs to become a full reference.
  const references: { start: number; end: number; id: string; text: string }[] = []
  const definitions = new Map<string, Rename | undefined>()
  const normalized = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
  let definition = ''
  let link: { start: number; end: number } | undefined
  const forbidden = new Set([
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
  for (const [phase, t] of events) {
    const start = t.start.offset,
      end = t.end.offset
    if (forbidden.has(t.type)) depth += phase === 'enter' ? 1 : -1
    if (phase !== 'enter') continue
    const text = body.slice(start, end)
    if (t.type === 'htmlText') {
      const tag = /^<(\/?)([A-Za-z]+)\b/.exec(text)
      if (tag && excluded.test(tag[2])) htmlCode = Math.max(0, htmlCode + (tag[1] ? -1 : 1))
      if (tag && tag[2].toLowerCase() === 'a') anchor = Math.max(0, anchor + (tag[1] ? -1 : 1))
    }
    if (htmlCode) continue
    if (t.type === 'htmlText' || t.type === 'htmlFlow') {
      const blocked: { startOffset: number; endOffset: number }[] = []
      htmlURLs(
        text,
        start,
        (at, v) => {
          if (blocked.some((r) => at - start >= r.startOffset && at - start < r.endOffset)) return
          const c = rewriteURL(header.length + at, v)
          if (!c || c.before.title === c.after.title) return
          const tag = body.slice(body.lastIndexOf('<', at), at)
          if (!/^<a\s/i.test(tag) || !/\shref\s*=\s*['"]?$/i.test(tag)) return
          const i = body.indexOf('>', at + v.length) + 1
          const shown = body.startsWith(htmlLabel(c.before.title) + '</a>', i)
            ? htmlLabel(c.before.title)
            : c.before.title
          if (i && body.startsWith(shown + '</a>', i) && !shown.includes('<')) {
            replace(header.length + i, header.length + i + shown.length, htmlLabel(c.after.title))
          }
        },
        (node) => {
          if (excluded.test(node.tagName) && node.sourceCodeLocation)
            blocked.push(node.sourceCodeLocation)
        },
      )
    }
    if (t.type === 'definitionLabelString') definition = normalized(text)
    if (t.type === 'link') {
      link = { start, end }
      const ref = /^\[([^\[\]\n]+)\](?:\[([^\[\]\n]*)\])?$/.exec(text)
      if (ref) references.push({ start, end, id: ref[2] || ref[1], text: ref[1] })
    }
    if (
      t.type === 'resourceDestinationString' ||
      t.type === 'definitionDestinationString' ||
      t.type === 'autolinkProtocol'
    ) {
      const c = rewriteURL(header.length + start, text)
      if (t.type === 'definitionDestinationString' && !definitions.has(definition))
        definitions.set(definition, c)
      if (
        c &&
        t.type === 'resourceDestinationString' &&
        link &&
        start < link.end &&
        c.before.title !== c.after.title
      ) {
        const old = body.startsWith('[' + mdLabel(c.before.title) + '](', link.start)
          ? mdLabel(c.before.title)
          : label(c.before.title)
        if (body.startsWith('[' + old + '](', link.start))
          replace(
            header.length + link.start + 1,
            header.length + link.start + 1 + old.length,
            mdLabel(c.after.title),
          )
      }
    }
    if (!depth && !anchor && t.type === 'data') {
      const previous = wikiText.at(-1)
      if (previous && previous.end === start) previous.end = end
      else wikiText.push({ start, end })
    }
  }
  for (const ref of references) {
    const c = definitions.get(normalized(ref.id))
    if (
      c &&
      c.before.title !== c.after.title &&
      [label(c.before.title), mdLabel(c.before.title)].includes(ref.text)
    ) {
      replace(
        header.length + ref.start,
        header.length + ref.end,
        '[' + mdLabel(c.after.title) + '][' + ref.id + ']',
      )
    }
  }
  if (body.includes('[[')) {
    const lookup = wikiIndex(entries)
    const after = wikiIndex(
      entries.map((e) => byPath.get(e.path)?.after ?? e),
    )
    for (const { start, end } of wikiText) {
      const text = body.slice(start, end)
      if (!text.includes('[[')) continue
      for (const r of bodyLinksSpanned(text)) {
        if (r.kind !== 'wikilink' && r.kind !== 'embed') continue
        const range = targetRange(r.raw)
        if (!range) continue
        const key = r.target.replace(/\.md$/, '')
        const entry = lookup(key)
        const c = entry && byPath.get(entry.path)
        if (!c) continue
        const title = c.after.title
        const keepTitle =
          key !== noteSlug(c.before) &&
          !/[#|[\]\r\n*~$<>]/.test(title) &&
          !title.endsWith('.md') &&
          after(title)?.path === c.after.path
        const next = keepTitle ? title : noteSlug(c.after)
        const at = header.length + start + r.start + (r.kind === 'embed' ? 3 : 2) + range.start
        if (raw.slice(at, at + key.length) === key) replace(at, at + key.length, next)
      }
    }
  }
  let out = '',
    cursor = 0
  for (const [at, edit] of [...edits].sort((a, b) => a[0] - b[0])) {
    if (at < cursor) continue
    out += raw.slice(cursor, at) + edit.text
    cursor = edit.end
  }
  return out + raw.slice(cursor)
}
