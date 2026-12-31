import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { SaxesParser } from 'saxes'
import { article, locked, noteSlug, type Entry } from '../shared/model'
import { inside } from './store'

type FilePath = (name: string) => string
type Row = { link: string; summary: string; content: boolean }
type Index = Map<string, Row>
const roots = {
  rss: ['rss', 'rss/channel/item', 'link', 'description'],
  feed: ['feed', 'feed/entry', 'link', 'summary'],
  sitemapindex: ['sitemapindex', 'sitemapindex/sitemap', 'loc', ''],
  urlset: ['urlset', 'urlset/url', 'loc', ''],
} as const

function route(raw: string, file: string, base?: string) {
  try {
    const u = new URL(raw, base)
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) throw Error()
    return decodeURIComponent(u.pathname).normalize('NFC').replace(/\/$/, '') || '/'
  } catch {
    throw Error(file + ' 的網址格式不符')
  }
}

// Only consume the expected direct children. No entity declarations or parser
// diagnostics containing arbitrary article text leave this check.
function xml(file: FilePath, name: string, kind: keyof typeof roots, base: string) {
  const [root, entry, url, desc] = roots[kind]
  const stack: string[] = []
  const rows: Index = new Map()
  const parser = new SaxesParser()
  let row: Row | undefined
  let channel = false
  function collect(value: string) {
    if (!row) return
    const key = stack.join('/')
    if (key === entry + '/' + url && kind !== 'feed') row.link += value
    if (key === entry + '/' + desc) row.summary += value
  }
  parser.on('doctype', () => {
    throw Error()
  })
  parser.on('opentag', (tag) => {
    if (!stack.length && root !== tag.name) throw Error()
    stack.push(tag.name)
    const key = stack.join('/')
    if (key === 'rss/channel') channel = true
    if (key === entry) row = { link: '', summary: '', content: false }
    if (!row) return
    if (
      kind === 'feed' &&
      key === entry + '/link' &&
      (!tag.attributes.rel || tag.attributes.rel === 'alternate')
    )
      row.link = tag.attributes.href
    if (
      (kind === 'rss' || kind === 'feed') &&
      (stack.length > entry.split('/').length + 1 ||
        /^(?:content(?::encoded)?|encoded)$/.test(tag.name))
    )
      row.content = true
  })
  parser.on('text', collect)
  parser.on('cdata', collect)
  parser.on('closetag', () => {
    if (stack.join('/') === entry && row) {
      const full = route(row.link.trim(), name)
      if (base !== '/' && full !== base.slice(0, -1) && !full.startsWith(base)) throw Error()
      const key = full === base.slice(0, -1) ? '/' : '/' + full.slice(base.length)
      if (rows.has(key)) throw Error()
      rows.set(key, row)
      row = undefined
    }
    stack.pop()
  })
  try {
    parser.write(fs.readFileSync(file(name), 'utf8')).close()
    if (kind === 'rss' && !channel) throw Error()
  } catch {
    throw Error(name + ' 格式、連結或項目重複，請檢查產生的 XML')
  }
  return rows
}

function searchIndex(file: FilePath) {
  const results = new Map<string, { kind: string[]; visibility: string[] }>()
  try {
    const config = JSON.parse(fs.readFileSync(file('pagefind/pagefind-entry.json'), 'utf8'))
    if (!config.languages || !Object.keys(config.languages).length) throw Error()
    let expected = 0
    for (const language of Object.values(config.languages) as { hash: string; page_count: number }[]) {
      if (
        !/^[a-z\d_-]+$/i.test(language.hash) ||
        !Number.isSafeInteger(language.page_count) ||
        !fs.statSync(file('pagefind/pagefind.' + language.hash + '.pf_meta')).size
      )
        throw Error()
      expected += language.page_count
    }
    for (const name of fs.readdirSync(file('pagefind/fragment'))) {
      if (!name.endsWith('.pf_fragment')) continue
      const bytes = fs.readFileSync(file('pagefind/fragment/' + name))
      const raw = gunzipSync(bytes, { maxOutputLength: 32 * 1024 * 1024 }).toString('utf8')
      const marker = 'pagefind_dcd'
      if (!raw.startsWith(marker)) throw Error()
      const data = JSON.parse(raw.slice(marker.length))
      if (typeof data.url !== 'string' || !data.url.startsWith('/') || typeof data.content !== 'string')
        throw Error()
      const key = route(data.url, 'Pagefind', 'https://local.invalid')
      if (results.has(key)) throw Error()
      results.set(key, { kind: data.filters?.kind, visibility: data.filters?.visibility })
    }
    if (expected !== results.size) throw Error()
  } catch {
    throw Error('Pagefind 索引不完整、損毀或版本格式不符，請確認 pagefind-entry.json 和搜尋分片')
  }
  return results
}

// Same date eligibility as the Blog's src/lib/post-date.ts.
function dated(date: string) {
  const iso = date.trim().replace(' ', 'T')
  return (
    !!iso &&
    Number.isFinite(
      Date.parse(
        iso.length === 10
          ? iso + 'T00:00:00+08:00'
          : /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso)
            ? iso
            : iso + '+08:00',
      ),
    )
  )
}

export function verifyIndexes(dir: string, entries: Entry[], base = '/', english = false) {
  const file = (name: string) => inside(dir, name)
  const rss = xml(file, 'rss.xml', 'rss', base),
    atom = xml(file, 'atom.xml', 'feed', base)
  const shards = xml(file, 'sitemap-index.xml', 'sitemapindex', base)
  const maps = fs.readdirSync(dir).filter((n) => /^sitemap-\d+\.xml$/.test(n))
  if (!maps.length || shards.size !== maps.length || maps.some((name) => !shards.has('/' + name)))
    throw Error('Sitemap 分頁與 sitemap-index.xml 不一致')
  const pages = new Set<string>()
  for (const name of maps)
    for (const slug of xml(file, name, 'urlset', base).keys()) {
      if (pages.has(slug)) throw Error('Sitemap 出現重複網址')
      pages.add(slug)
    }
  const search = searchIndex(file)
  for (const e of entries.filter((e) => article(e.kind))) {
    const slug = '/' + noteSlug(e).normalize('NFC')
    const fail = (reason: string) => {
      throw Error(reason + ' · ' + e.path)
    }
    const active = !e.unpublished && e.kind !== 'draft' && e.kind !== 'work'
    const listed = active && (e.kind === 'post' || e.kind === 'locked')
    const inFeed = listed && dated(e.date)
    for (const [label, records, placeholder] of [
      [
        'RSS',
        rss,
        english
          ? 'Visit the website to unlock this article.'
          : '此文章有密碼保護，請到網站輸入密碼閱讀。',
      ],
      ['Atom', atom, english ? 'Enter the password to read this article.' : '輸入文章密碼後可閱讀。'],
    ] as const) {
      const row = records.get(slug)
      if (!!row !== inFeed) fail(label + (inFeed ? ' 缺少文章' : ' 包含不應收錄的文章'))
      if (row && locked(e.kind) && (row.content || row.summary.trim() !== placeholder))
        fail(label + ' 保護頁僅能公開密碼提示')
      records.delete(slug)
    }
    const inMap = active && e.kind === 'post'
    if (pages.has(slug) !== inMap) fail(inMap ? 'Sitemap 缺少文章' : 'Sitemap 包含不應收錄的文章')
    const filters = search.get(slug)
    if (active && !locked(e.kind)) {
      if (!filters) fail('Pagefind 缺少文章')
      if (
        !Array.isArray(filters?.kind) ||
        !filters.kind.includes('article') ||
        !Array.isArray(filters.visibility) ||
        filters.visibility.length !== 1 ||
        filters.visibility[0] !== 'public'
      )
        fail('Pagefind 文章類別或可見性不符')
    } else if (filters) fail('Pagefind 包含草稿或保護頁')
    search.delete(slug)
  }
  if (rss.size || atom.size) throw Error('RSS 或 Atom 包含無對應原稿的文章')
  if ([...search.values()].some((f) => f.kind?.includes('article')))
    throw Error('Pagefind 包含無對應原稿的文章')
}
