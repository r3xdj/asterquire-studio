import {
  locked,
  publicationFlags,
  type Entry,
  type Opened,
  parseYAML,
  split,
  categories,
} from './model'
export function libraryFilters() {
  return {
    query: '',
    path: '',
    category: '',
    series: '',
    from: '',
    until: '',
    issue: '',
    group: '',
    sort: 'new',
    more: false,
  }
}
export type Filters = ReturnType<typeof libraryFilters>
export const foldText = (x: string) => x.trim().normalize('NFC').toLowerCase()
export function articleView(entry: Entry, tab?: Opened): Entry {
  if (!tab) return entry
  try {
    const { fields } = parseYAML(split(tab.raw).yaml)
    return {
      ...entry,
      ...publicationFlags(entry.kind, fields, entry.respectsLockedDrafts),
      pinned: fields.pinned === true,
      title: String(fields.title || entry.title),
      categories: categories(fields.categories),
      series: String(fields.series || ''),
      date: String(fields.date || ''),
    }
  } catch {
    return entry
  }
}
export function categoryOptions(entries: Pick<Entry, 'categories'>[]) {
  const paths = new Set<string>()
  for (const e of entries)
    for (let i = 1; i <= e.categories.length; i++) paths.add(e.categories.slice(0, i).join(' / '))
  return [...paths].sort((a, b) => a.localeCompare(b, 'zh-Hant'))
}
export function inCategory(e: Entry, category: string) {
  return (e.categories.join(' / ') + ' / ').startsWith(category + ' / ')
}
export function matchingArticles(
  entries: Entry[],
  f: Filters,
  status: string,
  options: {
    hits: ReadonlyMap<string, unknown>
    issues: ReadonlyMap<string, unknown>
    pins: string[]
    recent: string[]
    dirty: Set<string>
  },
) {
  const { pins, recent, hits, issues, dirty } = options
  const q = foldText(f.query),
    prefix = foldText(f.path).replaceAll('\\', '/')
  const filtered = entries.filter((e) => {
    if (
      status !== 'all' &&
      !(status === 'locked'
        ? locked(e.kind)
        : status === 'draft'
          ? e.kind === 'draft' || e.kind === 'locked-draft'
          : status === 'hidden'
            ? e.unpublished && e.kind !== 'draft' && e.kind !== 'locked-draft'
            : status === 'post'
              ? (e.kind === 'post' || e.kind === 'locked') && !e.unpublished
              : e.kind === status)
    )
      return false
    if (
      (f.group === 'pins' && !pins.includes(e.id)) ||
      (f.group === 'recent' && !recent.includes(e.id)) ||
      (f.group === 'pending' && !dirty.has(e.id))
    )
      return false
    if (f.issue && !issues.has(e.path)) return false
    if (prefix && !foldText(e.path).includes(prefix)) return false
    if (f.category && !inCategory(e, f.category)) return false
    if (f.series && e.series !== f.series) return false
    const day = e.date.slice(0, 10)
    if ((f.from || f.until) && (!day || (f.from && day < f.from) || (f.until && day > f.until)))
      return false
    return (
      !q ||
      hits.has(e.path) ||
      [e.title, e.path, e.series, e.categories.join(' / ')].some((text) => foldText(text).includes(q))
    )
  })
  return filtered.sort((a, b) => {
    if (f.sort === 'recent')
      return (
        (recent.includes(a.id) ? recent.indexOf(a.id) : Infinity) -
          (recent.includes(b.id) ? recent.indexOf(b.id) : Infinity) || b.date.localeCompare(a.date)
      )
    if (f.sort === 'title')
      return a.title.localeCompare(b.title, 'zh-Hant') || a.path.localeCompare(b.path)
    if (!a.date || !b.date) return Number(!a.date) - Number(!b.date)
    return (f.sort === 'old' ? 1 : -1) * a.date.localeCompare(b.date)
  })
}
