import { article, locked, noteSlug, pageURL, type Entry } from './model'

export type NoteSection = {
  type: 'heading' | 'math'
  legacy?: string
  text: string
  id: string
  key: string
  line: number
  level: number
}
export function compareChapters(a: Entry, b: Entry) {
  return (
    (a.order ?? Infinity) - (b.order ?? Infinity) ||
    a.date.slice(0, 10).localeCompare(b.date.slice(0, 10)) ||
    noteSlug(a).localeCompare(noteSlug(b))
  )
}
export function canLink(from: Entry, to: Entry) {
  return from.id !== to.id && !to.error && !to.unpublished && to.kind === 'post'
}
export function mapLink(e: Entry) {
  return (
    '/map/' +
    (article(e.kind) && e.kind !== 'private-page' ? '#article=' + encodeURIComponent(pageURL(e)) : '')
  )
}
export function wikiAllowed(e: Entry) {
  return article(e.kind) && !locked(e.kind)
}
export function citation(
  to: Entry,
  section: NoteSection | undefined,
  alias: string,
  style: 'wiki' | 'embed' | 'markdown',
) {
  const label =
    section?.type === 'heading' && section.text !== section.key && !/[\[\]|#\r\n]/.test(section.text)
      ? section.text
      : ''
  const name = alias.trim() || label
  if (style === 'markdown') {
    const label = (name || section?.text || to.title)
      .replace(/[\\\[\]]/g, '\\$&')
      .replace(/[\r\n]+/g, ' ')
    return (
      '[' + label + '](' + pageURL(to) + (section ? '#' + encodeURIComponent(section.id) : '') + ')'
    )
  }
  if ((section && !section.key) || /[\[\]|#\r\n]/.test(name) || /[\[\]|#\r\n]/.test(noteSlug(to)))
    throw Error('此標籤無法用雙括號準確指定，請選用 Markdown 連結')
  const text =
    '[[' + noteSlug(to) + (section ? '#' + section.key : '') + (name ? '|' + name : '') + ']]'
  return style === 'embed' ? '\n\n!' + text + '\n\n' : text
}
