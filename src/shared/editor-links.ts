import type { Entry } from './model'
import { article, pageURL } from './model'
import { canLink, type NoteSection } from './notes'
import { localOrigin } from './site-origin'

export type EditorLink = { raw: string; image: boolean; wiki?: boolean }
export type ImageTarget = { kind: 'image'; name: string; global: boolean; inline?: string }
export type LinkTarget =
  | ImageTarget
  | { kind: 'entry'; entry: Entry; section: string; wiki: boolean }
  | { kind: 'browser'; url: URL }
  | { kind: 'error'; reason: 'invalid' | 'missing' | 'site' | 'image' }

export function wikiAt(text: string, pos: number) {
  for (const match of text.matchAll(/!?\[\[([^\]#|]+)(?:#([^|\]]+))?(?:\|[^\]]*)?\]\]/g)) {
    const from = match.index,
      to = from + match[0].length
    if (from > pos) break
    if (pos >= to || /(?:^|[^\\])(?:\\\\)*\\$/.test(text.slice(0, from))) continue
    return { from, to, raw: match[1] + (match[2] ? '#' + match[2] : ''), wiki: true, image: false }
  }
}
export function linkedSection(rows: NoteSection[], section: string, wiki: boolean) {
  if (wiki)
    return (
      rows.find((r) => r.type === 'heading' && (r.id === section || r.text === section)) ??
      rows.find((r) => r.type === 'math' && r.key === section)
    )
  return rows.find((r) => r.id === section)
}

export function linkTarget(
  link: EditorLink,
  doc: Entry,
  entries: Entry[],
  site: string,
  base = '/',
): LinkTarget {
  if (link.wiki) {
    const [slug, section = ''] = link.raw.split('#', 2)
    const matches = entries.filter((e) => e.slug === slug && canLink(doc, e))
    return matches.length === 1
      ? { kind: 'entry', entry: matches[0], section, wiki: true }
      : { kind: 'error', reason: 'missing' }
  }
  const raw = link.raw.replace(/^<|>$/g, '')
  if (link.image && /^data:image\/(?:png|gif|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(raw))
    return { kind: 'image', name: '', global: false, inline: raw }
  try {
    if (!raw || /[\\\x00-\x1f]/.test(raw)) throw Error()
    const url = new URL(raw, site + pageURL(doc))
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw Error()
    if (url.origin === site) {
      let path = decodeURIComponent(url.pathname)
      if (base !== '/' && path.startsWith(base) && /^(?:https?:)?\//i.test(raw))
        path = path.slice(base.length - 1)
      path = path.replace(/^\/\d{4}\/\d{2}\/\d{2}\//, '/')
      const prefix = decodeURIComponent(pageURL(doc))
      const global = path.startsWith('/img/')
      const local = article(doc.kind) && path.startsWith(prefix)
      if ((link.image || /\.(?:png|jpe?g|gif|webp)$/i.test(path)) && (global || local)) {
        const name = path.slice(global ? 5 : prefix.length)
        if (
          !name.split('/').every((part) => part && !part.startsWith('.') && !/[\\\x00-\x1f]/.test(part))
        )
          return { kind: 'error', reason: 'image' }
        return { kind: 'image', name, global }
      }
      if (!link.image) {
        const route = path.replace(/\/$/, '')
        const section = decodeURIComponent(url.hash.slice(1))
        if (route === prefix.replace(/\/$/, '') && doc.path.endsWith('.md'))
          return { kind: 'entry', entry: doc, section, wiki: false }
        const matches = entries.filter(
          (e) =>
            (article(e.kind) || e.kind === 'page') &&
            decodeURIComponent(pageURL(e)).replace(/\/$/, '') === route,
        )
        if (matches.length === 1) return { kind: 'entry', entry: matches[0], section, wiki: false }
        if (matches.length > 1) return { kind: 'error', reason: 'missing' }
      }
    }
    if (url.origin === localOrigin) return { kind: 'error', reason: 'site' }
    return { kind: 'browser', url }
  } catch {
    return { kind: 'error', reason: 'invalid' }
  }
}
