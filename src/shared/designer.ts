import type { ArticleLayout, Designer, DesignBlock } from './appearance-schema'

export type Zone = 'main' | 'sidebar'
export const zones: Zone[] = ['main', 'sidebar']
export const labels = {
  section: '頁面內容',
  hero: '封面',
  feed: '文章清單',
  profile: '個人介紹',
  shelf: '碎片字卡',
  board: '便利貼',
  text: '文字卡',
  divider: '分隔線',
}
export const variants: Record<ArticleLayout, [string, string]> = {
  article: ['經典', '保留網站的文章排版'],
  reading: ['沉浸', '窄欄置中，專注長文'],
  wide: ['寬幅', '為程式碼與大表格留白'],
  notebook: ['筆記', '帶有淡淡的筆記橫線'],
}
export const isFree = (b: DesignBlock) => b.kind === 'text' || b.kind === 'divider'
export function initialDesign(
  ui: { sidebar?: string; articleWidth?: number; lineHeight?: number },
  radius?: number,
): Designer {
  const block = (kind: DesignBlock['kind']) => ({ kind, id: kind, hidden: false })
  return {
    main: [block('hero'), block('feed')],
    sidebar: [block('profile'), block('board'), block('shelf')],
    side: ui.sidebar === 'left' ? 'left' : ui.sidebar === 'below' ? 'bottom' : 'right',
    tokens: {
      light: '#5b548c',
      dark: '#c5b3ff',
      gap: 24,
      radius: radius ?? 16,
      width: Math.min(1320, Math.max(620, ui.articleWidth ?? 1050)),
      leading: Math.max(1.4, Math.min(2.6, ui.lineHeight ?? 2)),
    },
    article: 'article',
    overrides: {},
    categories: {},
  }
}
export function locate(d: Designer, id: string) {
  return zones.find((z) => d[z].some((b) => b.id === id))
}
export function moveBlock(d: Designer, id: string, before: string, zone?: Zone) {
  const old = locate(d, id)
  if (!old || id === before) return d
  const to = before ? locate(d, before) : (zone ?? old)
  const b = d[old].find((b) => b.id === id)!
  if (
    !to ||
    (old !== to &&
      (b.kind === 'hero' ||
        b.kind === 'feed' ||
        d[to].length >= 32 ||
        (old === 'main' && !d[old].some((t) => !t.hidden && t.id !== id))))
  )
    return d
  const next = { ...d, [old]: d[old].filter((a) => a.id !== id) }
  const arr = [...next[to]]
  arr.splice(before ? arr.findIndex((i) => i.id === before) : arr.length, 0, b)
  return { ...next, [to]: arr }
}
export function insertBlock(d: Designer, zone: Zone, kind: 'divider' | 'text', from?: DesignBlock) {
  if (d[zone].length >= 32 || (from && !isFree(from))) return
  let n = 1
  while (locate(d, kind + n)) n++
  const id = kind + n
  const item: DesignBlock = from
    ? {
        ...from,
        id,
        box: from.box
          ? { ...from.box, row: undefined, span: undefined, group: undefined, groupName: undefined }
          : undefined,
        phone: undefined,
      }
    : {
        id,
        kind,
        hidden: false,
        align: 'center',
        tone: kind === 'text' ? 'panel' : 'plain',
        title: kind === 'divider' ? '✦' : '留一段話給讀者',
      }
  const rows = [...d[zone]]
  rows.splice(
    from
      ? rows.indexOf(from) + 1
      : zone === 'main'
        ? Math.max(
            0,
            rows.findIndex((i) => i.kind === 'feed' || i.id === 'content'),
          )
        : rows.length,
    0,
    item,
  )
  return { data: { ...d, [zone]: rows }, id }
}
export function inherited(d: Designer, path: string) {
  const parts = path.split('/').filter(Boolean)
  while (parts.length) {
    const key = parts.join('/')
    if (Object.hasOwn(d.categories, key)) return d.categories[key]
    parts.pop()
  }
  return d.article
}
export function resolveLayout(d: Designer, slug: string, path: string) {
  return slug && Object.hasOwn(d.overrides, slug) ? d.overrides[slug] : inherited(d, path)
}
