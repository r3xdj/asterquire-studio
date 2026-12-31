import type { Entry } from './model'

// Mirror src/lib/site-links.mjs, including the historical C++ alias.
export function categoryParts(text: string) {
  return text.trim() ? text.split('/').map((x) => x.trim()) : []
}
const slug = (label: string) => (label === 'C++' ? 'C-plus-plus' : label.trim().replace(/\s+/g, '-'))
const key = (text: string) => text.normalize('NFC').toLowerCase()
export function categoryRoute(parts: string[]) {
  return (
    '/categories/' +
    (parts.length ? parts.map((name) => encodeURIComponent(slug(name))).join('/') + '/' : '')
  )
}
type Path = Pick<Entry, 'categories'>
export function choices(entries: Path[], parent: string[]) {
  return [
    ...new Set(
      entries.flatMap(({ categories }) =>
        categories.length > parent.length && parent.every((s, i) => s === categories[i])
          ? [categories[parent.length]]
          : [],
      ),
    ),
  ].sort((a, b) => a.localeCompare(b, 'zh-Hant'))
}
export function validateBranch(parts: string[], entries: Path[]) {
  const seen = new Set<string>()
  for (const [level, label] of parts.entries()) {
    if (!label.trim()) throw Error('分類中間和頭尾不能留空，請檢查斜線')
    if (
      label !== label.trim() ||
      /[\\/\x00-\x1f<>:"|?*]/.test(label) ||
      /\.$/.test(label) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(label)
    )
      throw Error('分類名稱「' + label + '」無法用於跨平台的網站目錄')
    if (seen.has(key(label))) throw Error('分類路徑重複了「' + label + '」')
    seen.add(key(label))
    const collision = choices(entries, parts.slice(0, level)).find(
      (other) => other !== label && key(slug(other)) === key(slug(label)),
    )
    if (collision)
      throw Error('「' + label + '」與既有分類「' + collision + '」會產生相同網址，請沿用原名或改名')
  }
  return parts
}
