import JSON5 from 'json5'
import { validateBranch } from './categories'
import type { Entry } from './model'
export const categoryFile = 'src/lib/category-settings.mjs'
const pattern = /(export const categorySettings\s*=\s*)(\{[\s\S]*?\});/
type Fields = { label?: string; slug?: string; tab?: string; order?: number }
export type Options = Record<string, Fields>
type Docs = Pick<Entry, 'categories'>[]
export function parseSettings(raw: string): Options {
  const config = JSON5.parse(raw.match(pattern)?.[2] || '')
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('無法讀取分類設定')
  return config
}
export function categoryNames(docs: Docs, data: Options) {
  const paths = [...docs.map((d) => d.categories), ...Object.keys(data).map((k) => k.split('/'))]
  return [...new Set(paths.flatMap((p) => p.map((_, i) => p.slice(0, i + 1).join('/'))))].sort(
    (a, b) => {
      const x = a.split('/'),
        y = b.split('/')
      for (let i = 0; i < Math.min(x.length, y.length); i++) {
        if (x[i] === y[i]) continue
        const rank = (p: string[]) =>
          data[p.slice(0, i + 1).join('/')]?.order ?? Number.MAX_SAFE_INTEGER
        return rank(x) - rank(y) || x[i].localeCompare(y[i], 'zh-Hant')
      }
      return x.length - y.length
    },
  )
}
export function planCategories(
  raw: string,
  docs: Docs,
  from: string,
  to: string,
  options: Fields,
  remove = false,
  order?: string[],
) {
  const old = parseSettings(raw)
  const names = categoryNames(docs, old)
  const within = (p: string) => !!from && (from === p || p.startsWith(from + '/'))
  const replace = (p: string) => (within(p) ? to + p.slice(from.length) : p)
  const reserved = ['Fragments', 'Fiction']
  if (
    from &&
    (!names.includes(from) ||
      (!order && from.split('/').slice(0, -1).join('/') !== to.split('/').slice(0, -1).join('/')))
  )
    throw Error('請一次調整同一層的名稱')
  if (order && from !== to) {
    if (within(to)) throw Error('不能移到自己的子分類')
    if (
      reserved.some(
        (name) =>
          to.split('/')[0] !== from.split('/')[0] &&
          [to.split('/')[0], from.split('/')[0]].includes(name),
      )
    )
      throw Error('特殊分類之間請從文章設定變更版型')
  }
  if ((remove || to !== from) && reserved.includes(from)) throw Error('特殊分類請改用顯示名稱')
  if (
    remove &&
    (docs.some((d) => within(d.categories.join('/'))) || names.some((p) => within(p) && p !== from))
  )
    throw Error('僅可移除空分類')
  if (!remove && to !== from && names.includes(to)) throw Error('已有同名分類')
  if (to.split('/').some((x) => ['__proto__', 'prototype', 'constructor', '.', '..'].includes(x)))
    throw Error('無效的分類名稱')
  const data: Options = Object.fromEntries(
    Object.entries(old)
      .filter(([n]) => !remove || n !== from)
      .map(([n, v]) => [replace(n), v]),
  )
  if (!remove) {
    const row: Fields = { ...old[from] }
    for (const key of ['slug', 'label', 'tab'] as const) {
      const val = options[key]?.trim()
      if (val) row[key] = val
      else delete row[key]
    }
    data[to] = row
  }
  if (order) {
    const parent = (p: string) => p.split('/').slice(0, -1).join('/')
    const siblings = names.filter((n) => parent(n) === parent(to) && n !== from).concat(to)
    if (
      order.length !== siblings.length ||
      new Set(order).size !== order.length ||
      !siblings.every((n) => order.includes(n))
    )
      throw Error('分類清單已變更，請重新整理')
    order.forEach((n, i) => {
      data[n] = { ...data[n], order: i }
    })
  }
  const seen = new Set<string>(),
    entries: Docs = []
  for (const key of categoryNames(
    docs.map((d) => ({
      categories: d.categories.length ? replace(d.categories.join('/')).split('/') : [],
    })),
    data,
  )) {
    const categories = validateBranch(key.split('/'), entries)
    entries.push({ categories })
    const route = categories
      .map((name, i) => {
        const slug = data[categories.slice(0, i + 1).join('/')]?.slug
        if (slug && !/^[\p{L}\p{N}_-]+$/u.test(slug)) throw Error('網址請使用文字、數字、連字號或底線')
        return slug || (name === 'C++' ? 'C-plus-plus' : name.replace(/\s+/g, '-'))
      })
      .join('/')
      .normalize('NFC')
      .toLowerCase()
    if (seen.has(route)) throw Error('重複的分類網址 · ' + route)
    seen.add(route)
  }
  return {
    data,
    raw: raw.replace(
      pattern,
      (_, prefix) =>
        prefix +
        JSON.stringify(data, null, 2).replace(/\n/g, raw.includes('\r\n') ? '\r\n' : '\n') +
        ';',
    ),
  }
}
