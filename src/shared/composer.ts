import JSON5 from 'json5'
import { z } from 'zod'
export const layoutFile = 'src/layouts/BaseLayout.astro'
export const menuFile = 'src/lib/navigation.json'
export const navigationFile = (files: readonly { path: string }[]) =>
  files.some((e) => e.path === menuFile) ? menuFile : layoutFile
export const paginationFile = 'src/lib/article-pagination.ts'
const safeLink = (url: string) =>
  /^\/(?!\/)[^\s\\]*$/.test(url) || /^https?:\/\/[^\s\\]+$/i.test(url) || /^#[^\s]*$/.test(url)
const blocks = z
  .array(
    z.strictObject({
      type: z.enum(['paragraph', 'heading', 'image', 'link', 'quote', 'rule']),
      text: z.string(),
      url: z.string(),
    }),
  )
  .max(300)
const page = z.strictObject({
  title: z.string().trim().min(1),
  description: z.string(),
  noindex: z.boolean(),
  wide: z.boolean(),
  blocks,
})
export type Page = z.infer<typeof page>
export type Block = Page['blocks'][number]
const navRE = /^const menu = (\[[\s\S]*?\]);[ \t]*\r?$/m
const json = (obj: unknown) => JSON.stringify(obj).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e')
export function parseNavigation(raw: string) {
  const expr = raw.trimStart().startsWith('[') ? raw : raw.match(navRE)?.[1]
  if (!expr || /\/\*|^\s*\/\//m.test(expr)) throw Error('無法辨識原有導覽，請用原始碼編輯')
  return z.array(z.tuple([z.string(), z.string()])).parse(JSON5.parse(expr))
}
export function validNavigationUrl(value: string) {
  if (!value || /[\s\\<>"\x00-\x1f\x7f]/.test(value)) return false
  if (/^\/(?!\/)/.test(value) || /^#.+/.test(value)) return true
  if (!/^https?:\/\/[^/]/i.test(value)) return false
  try {
    const url = new URL(value)
    return !!url.hostname && !url.username && !url.password
  } catch {
    return false
  }
}
export function navKey(value: string) {
  if (!validNavigationUrl(value)) return value
  if (value.startsWith('#')) return value
  const internal = value.startsWith('/')
  const url = new URL(value, 'https://studio.invalid')
  return (internal ? '' : url.origin) + (url.pathname.replace(/\/$/, '') || '/') + url.search + url.hash
}
export function changeNavigation(raw: string, items: string[][]) {
  const before = parseNavigation(raw)
  if (
    (!items.length &&
      !raw.trimStart().startsWith('[') &&
      !raw.includes('const visibleMenu = [...navigation,')) ||
    new Set(items.map((i) => navKey(i[0]))).size !== items.length
  )
    throw Error('導覽網址不可重複或全部移除')
  if (items.some(([url, title]) => !title.trim() || !validNavigationUrl(url)))
    throw Error('請填寫導覽名稱與站內路徑或 HTTP 網址')
  if (JSON.stringify(before) === JSON.stringify(items)) return raw
  if (raw.trimStart().startsWith('['))
    return (JSON.stringify(items, null, 2) + '\n').replaceAll(
      '\n',
      raw.includes('\r\n') ? '\r\n' : '\n',
    )
  return raw.replace(navRE, (line, old: string) => line.replace(old, () => json(items)))
}
export function changePageSize(raw: string, home: number, archive: number) {
  for (const [key, v] of [
    ['homePageSize', home],
    ['archivePageSize', archive],
  ] as const) {
    if (!Number.isSafeInteger(v) || v < 1) throw Error('每頁篇數需為正整數')
    const rule = new RegExp('(export const ' + key + ' = )([0-9]+)(;)', 'g')
    if ([...raw.matchAll(rule)].length !== 1) throw Error('分頁設定已更動，請直接編輯原始碼')
    raw = raw.replace(rule, (_, pre, old, post) => pre + String(v) + post)
  }
  return raw
}
export function newLayout(route: string, title: string): Page {
  return {
    title,
    description: '',
    noindex: false,
    wide: false,
    blocks: [{ type: 'paragraph', text: '', url: '' }],
  }
}
export function renderPage(route: string, source: Page) {
  const data = page.parse(source)
  for (const block of data.blocks)
    if (['image', 'link'].includes(block.type) && !safeLink(block.url))
      throw Error('請填寫有效的圖片或連結網址')
  const layout = '../'.repeat(route.split('/').length) + 'layouts/BaseLayout.astro'
  return [
    '---',
    "import BaseLayout from '" + layout + "';",
    'const studioPage = ' + json(data) + ';',
    '---',
    '<BaseLayout title={studioPage.title} description={studioPage.description} noindex={studioPage.noindex}>',
    '  <section class="prose studio-page" class:list={{wide: studioPage.wide}}>',
    '    <h1>{studioPage.title}</h1>',
    '    {studioPage.blocks.map(b => b.type === "heading" ? <h2>{b.text}</h2>',
    '      : b.type === "quote" ? <blockquote>{b.text}</blockquote>',
    '      : b.type === "link" ? <p><a href={b.url}>{b.text}</a></p>',
    '      : b.type === "image" ? <figure><img src={b.url} alt={b.text} loading="lazy" /></figure>',
    '      : b.type === "rule" ? <hr /> : <p>{b.text}</p>)}',
    '  </section>',
    '</BaseLayout>',
    '<style>',
    '  .studio-page{width:min(92%,760px);margin:4rem auto;line-height:2;overflow-wrap:anywhere}',
    '  .studio-page.wide{width:min(92%,1120px)}',
    '  .studio-page p,.studio-page blockquote{white-space:pre-wrap}',
    '  .studio-page img{max-width:100%;height:auto}',
    '</style>',
    '',
  ].join('\n')
}
export function decodePage(route: string, raw: string) {
  const source = raw.replaceAll('\r\n', '\n')
  const found = source.match(/^const studioPage = (.*);$/m)
  if (!found) throw Error('此檔案需使用原始碼模式')
  const data = page.parse(JSON.parse(found[1]))
  if (source !== renderPage(route, data)) throw Error('已有手動修改，請沿用原始碼模式以保留自訂內容')
  return data
}
