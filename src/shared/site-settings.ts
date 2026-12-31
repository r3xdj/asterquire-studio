import { serviceSchema } from './service-schema'
import postcss from 'postcss'
import { decodeXML, escapeText } from 'entities'
import { pageURL, type Entry } from './model'
export const siteConfig = 'src/lib/site.json'
export const custom = 'src/lib/appearance.json'
export const presentation = 'src/lib/presentation.json'
export const intros = 'src/lib/page-intros.json'
export const appearance = 'assets/twilight.css'
export const homepage = 'src/components/HomePage.astro'
export const services = 'src/lib/services.json'
export const rss = 'src/pages/rss.xml.ts'
export const atom = 'src/pages/atom.xml.ts'
export const titles: Record<string, string> = {
  [siteConfig]: '網站語言、標籤與頁面標題',
  [custom]: '主題設計與功能',
  [presentation]: '品牌、首頁與閱讀版面',
  [intros]: '頁面敘述',
  [homepage]: '首頁文案與 SEO',
  [appearance]: '淺色與深色主題',
  [services]: '正式網址、留言與貢獻圖',
  [rss]: 'RSS 訂閱',
  [atom]: 'Atom 訂閱',
}
export const hints: Record<string, string> = {
  [siteConfig]:
    '空白標題依網站語言與頁面原稿顯示。文章標籤只用於公開文章與本機草稿預覽，停用時保留 YAML。',
  [presentation]: '設定會隨 Blog 原始碼保存。可跨區調整後一次預覽差異。',
  [intros]:
    '純文字，可留空。首頁副標題在「首頁文案與 SEO」。關於、專案、目標與學習資源的介紹可直接編輯各頁 Markdown。',
  [homepage]:
    '首頁標題用於第一頁的瀏覽器分頁，封面標題顯示在主視覺上。頁尾署名、導覽品牌與其他頁標題後綴在「品牌、首頁與閱讀版面」。',
  [appearance]:
    '只改網站最末載入的 twilight.css 全域色票。頁首、星圖及部分卡片另有局部配色，請用實際網站預覽確認。',
  [services]:
    '站址只填網域與協定，子路徑前後都加斜線。留言的三個欄位須全部填入或全部清空。貢獻圖網址以 {theme} 代表 light 或 dark。留空即停用。',
  [rss]:
    '設定 RSS 預設值。若在「主題設計與功能」啟用共用標題或說明，會優先套用共用值。保護文章僅顯示提示，訂閱不含草稿。',
  [atom]:
    '設定 Atom 預設值。「主題設計與功能」中的共用標題與文章作者優先，清空共用欄位後會恢復這裡的設定。',
}
export function codePreview(e: Entry) {
  if (e.kind !== 'code') return pageURL(e)
  if (e.path === siteConfig || e.path === 'src/lib/navigation.json') return '/'
  if (e.path === intros) return '/library/'
  if (e.path === services) return '/about/'
  if (e.path === 'src/lib/article-pagination.ts') return '/'
  if (/^src\/pages\/(?:rss\.xml|atom\.xml|robots\.txt|sitemap\.xml)\.ts$/.test(e.path))
    return '/' + e.path.slice(10, -3)
  if (/^src\/pages\/[^[]+\.astro$/.test(e.path)) return pageURL(e)
  if (e.path.startsWith('source/public/'))
    return (
      '/' +
      e.path
        .slice('source/public/'.length)
        .split('/')
        .map(encodeURIComponent)
        .join('/')
        .replace(/(^|\/)index\.html$/, '$1')
    )
  return '/'
}
type Kind = 'color' | 'text' | 'flag' | 'number' | 'url'
export type SiteField = { key: string; label: string; value: string; kind: Kind; reset?: string }
type Token = SiteField & { from: number; to: number; write: (v: string) => string }
const colors = {
  paper: '底色',
  surface: '卡片',
  ink: '標題',
  body: '內文',
  muted: '次要文字',
  line: '分隔線',
  'line-soft': '淡分隔線',
  accent: '強調色',
  'accent-soft': '強調底色',
  sunset: '晚霞',
  star: '星光',
  haze: '薄霧',
}
const unsupported = '無法唯一辨識此版本的欄位，請改用原始碼編輯。'
const identity = (v: string) => v
function tokens(file: string, src: string): Token[] {
  const result: Token[] = []
  // Only edit literal ranges in the known Blog templates. Never execute page code.
  function field(
    key: string,
    label: string,
    pattern: RegExp,
    kind: Kind = 'text',
    write = identity,
    read = identity,
  ) {
    const matches = [...src.matchAll(new RegExp(pattern.source, 'gmd'))]
    const range = matches[0]?.indices?.[1]
    if (matches.length !== 1 || !range) throw Error(unsupported)
    result.push({ key, label, value: read(matches[0][1]), kind, from: range[0], to: range[1], write })
  }
  if (file === appearance) {
    const root = postcss.parse(src, { from: undefined })
    for (const [mode, selector] of [
      ['light', ':root'],
      ['dark', '[data-theme=dark]'],
    ]) {
      const rules = root.nodes.filter((r) => r.type === 'rule' && r.selector === selector)
      const rule = rules[0]
      if (rules.length !== 1 || rule?.type !== 'rule') throw Error(unsupported)
      for (const [key, label] of Object.entries(colors)) {
        const items = rule.nodes.filter((d) => d.type === 'decl' && d.prop === '--' + key)
        const d = items[0]
        if (
          items.length !== 1 ||
          d.type !== 'decl' ||
          !/^#[0-9a-f]{6}$/i.test(d.value) ||
          !d.source?.start ||
          d.important
        )
          throw Error(unsupported)
        const from = d.source.start.offset + d.prop.length + (d.raws.between || ':').length
        if (src.slice(from, from + 7) !== d.value) throw Error(unsupported)
        result.push({
          key: mode + '-' + key,
          label,
          value: d.value,
          kind: 'color',
          from,
          to: from + 7,
          write: identity,
        })
      }
    }
  } else if (file === homepage) {
    field('title', '首頁標題', /^<BaseLayout title=\{page === 1 \? '([^'\\\r\n]+)' : /)
    field('hero', '封面標題', /<h1 id="home-title">([^<>{}\r\n]+)<\/h1>/)
    field('description', '首頁搜尋摘要', /^<BaseLayout title=.*? description="([^"<>{}\r\n]+)">/)
    field('subtitle', '封面副標題', /<p class="hero-subtitle">([^<>{}\r\n]*)<\/p>/)
  } else if (file === rss) {
    field('title', '頻道標題', /^    title: '([^'\\\r\n]+)',/)
    field('description', '頻道說明', /^    description: '([^'\\\r\n]+)',/)
    field('language', '語言', /<language>([\w-]+)<\/language>/)
  } else if (file === atom) {
    if (src.includes('xml:lang=')) field('language', '語言', /<feed\b[^>]*\bxml:lang="([\w-]+)"/)
    field('title', '頻道標題', /<title>([^<$\x60\\\r\n]+)<\/title><id>/, 'text', escapeText, decodeXML)
    if (src.includes('const channelAuthor = ')) {
      field(
        'author',
        '作者（留空沿用網站作者）',
        /const channelAuthor = \x60([^<$\x60\\\r\n]*)\x60;/,
        'text',
        escapeText,
        decodeXML,
      )
    } else
      field(
        'author',
        '作者',
        /<author><name>([^<$\x60\\\r\n]+)<\/name><\/author>/,
        'text',
        escapeText,
        decodeXML,
      )
  } else throw Error(unsupported)
  return result
}
const pages: Record<string, string> = {
  articles: '文章',
  map: '文章地圖',
  library: '文庫',
  categories: '分類',
  archives: '歸檔',
  tags: '標籤',
  projects: '專案',
  goals: '目標',
  resources: '學習資源',
  about: '關於我',
  links: '友情連結',
  stickies: '便利貼',
  missing: '找不到頁面',
  novels: '小說',
  experience: '個人經歷',
  fields: '領域',
  skills: '技能與工具',
  contributions: 'GitHub 貢獻',
}
const copy: Record<string, string> = {
  homeTitle: '首頁標題（留空沿用品牌）',
  hero: '封面標題（留空沿用品牌）',
  subtitle: '封面副標題',
  description: '網站摘要',
  feedTitle: '訂閱標題',
  feedDescription: '訂閱摘要',
  feedAuthor: 'Atom 作者',
}
function readCore(src: string): SiteField[] {
  const data = JSON.parse(src)
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    (data.language !== undefined && !['en', 'zh-TW'].includes(data.language)) ||
    (data.tags !== undefined && typeof data.tags !== 'boolean') ||
    (data.titles !== undefined &&
      (!data.titles || typeof data.titles !== 'object' || Array.isArray(data.titles)))
  )
    throw Error(unsupported)
  const row = (key: string, label: string, value: unknown): SiteField => {
    if (value !== undefined && typeof value !== 'string') throw Error(unsupported)
    return { key, label, value: value ?? '', kind: 'text' }
  }
  return [
    row('language', '網站語言', data.language ?? 'zh-TW'),
    { key: 'tags', label: '啟用文章標籤', kind: 'flag', value: data.tags ? '1' : '0' },
    {
      key: 'homePageSize',
      label: '首頁每頁篇數',
      kind: 'number',
      value: String(data.homePageSize ?? 8),
    },
    {
      key: 'archivePageSize',
      label: '歸檔每頁篇數',
      kind: 'number',
      value: String(data.archivePageSize ?? 10),
    },
    ...Object.entries(copy).map(([k, label]) => row(k, label, data[k])),
    row('feedLanguage', '訂閱語言', data.feedLanguage),
    ...Object.entries(pages).map(([k, label]) => row('titles.' + k, label, data.titles?.[k])),
  ]
}
function updateCore(src: string, values: Record<string, string>, known: Record<string, string>) {
  const data = JSON.parse(src)
  let dirty = false
  for (const [k, value] of Object.entries(values)) {
    if (!Object.hasOwn(known, k) || typeof value !== 'string') throw Error(unsupported)
    if (known[k] === value) continue
    const v = value.trim()
    const page = k.startsWith('titles.')
    if (v.length > (page ? 80 : 300) || /[\u0000-\u001f\u007f]/.test(v))
      throw Error('請縮短欄位，並移除換行字元')
    if (k === 'feedLanguage' && v && !/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(v))
      throw Error('請使用 BCP 47 語言代碼')
    if (k === 'language' && !['en', 'zh-TW'].includes(v)) throw Error(unsupported)
    if (k === 'homePageSize' || k === 'archivePageSize') {
      if (!/^[1-9]\d*$/.test(v) || !Number.isSafeInteger(Number(v))) throw Error('每頁篇數需為正整數')
      data[k] = Number(v)
    } else if (page) {
      data.titles ??= {}
      if (v) data.titles[k.slice(7)] = v
      else delete data.titles[k.slice(7)]
    } else data[k] = k === 'tags' ? v === '1' : v
    dirty = true
  }
  return dirty
    ? (JSON.stringify(data, null, 2) + '\n').replaceAll('\n', src.includes('\r\n') ? '\r\n' : '\n')
    : src
}

const serviceFields: Record<string, string> = {
  siteUrl: '正式網址',
  base: '子路徑',
  icon: '網站圖示',
  'giscus.repo': '討論區儲存庫',
  'giscus.repoId': '儲存庫 ID',
  'giscus.categoryId': '討論分類 ID',
  'giscus.lang': '留言語言',
  'giscus.mapping': '討論串對應方式',
  contributions: '貢獻圖網址',
}
export function readSiteFields(file: string, src: string) {
  if (file === services) {
    const data = JSON.parse(src)
    return Object.entries(serviceFields).map(([key, label]): SiteField => {
      const value = key.startsWith('giscus.') ? data.giscus?.[key.slice(7)] : data[key]
      if (typeof value !== 'string') throw Error(unsupported)
      return { key, label, value, kind: key === 'siteUrl' ? 'url' : 'text' }
    })
  }
  if (file === siteConfig) return readCore(src)
  if (file === presentation) return lookFields(src)
  if (file === intros) {
    const rows = JSON.parse(src) as Record<string, { label: string; text: string; default: string }>
    if (!rows?.library || Array.isArray(rows)) throw Error(unsupported)
    return Object.entries(rows).map(([key, v]): SiteField => {
      if (!v || [v.text, v.label, v.default].some((s) => typeof s !== 'string'))
        throw Error(unsupported)
      return { key, label: v.label, value: v.text, kind: 'text', reset: v.default }
    })
  }
  const found = tokens(file, src)
  return found
    .filter((f) => f.key !== 'fallback')
    .map(({ key, label, value, kind }): SiteField => ({ key, label, value, kind }))
}
export function changeSiteFields(file: string, src: string, values: Record<string, string>) {
  const fields = readSiteFields(file, src)
  const known = Object.fromEntries(fields.map((f) => [f.key, f.value]))
  if (file === services) {
    const data = JSON.parse(src)
    let dirty = false
    for (const [key, value] of Object.entries(values)) {
      if (!Object.hasOwn(serviceFields, key) || typeof value !== 'string') throw Error(unsupported)
      if (known[key] === value) continue
      if (key.startsWith('giscus.')) data.giscus[key.slice(7)] = value.trim()
      else data[key] = value.trim()
      dirty = true
    }
    const validation = serviceSchema.safeParse(data)
    if (!validation.success)
      throw Error(validation.error.issues.map((i) => i.path.join('.') + ' · ' + i.message).join(' / '))
    if (
      data.giscus.repo &&
      known['giscus.repo'] &&
      data.giscus.repo !== known['giscus.repo'] &&
      (data.giscus.repoId === known['giscus.repoId'] ||
        data.giscus.categoryId === known['giscus.categoryId'])
    )
      throw Error('變更討論區儲存庫時請同步更新兩個 ID')
    return dirty
      ? (JSON.stringify(data, null, 2) + '\n').replaceAll('\n', src.includes('\r\n') ? '\r\n' : '\n')
      : src
  }
  if (file === siteConfig) return updateCore(src, values, known)
  if (file === presentation) {
    const data = JSON.parse(src)
    let dirty = false
    for (const [k, v] of Object.entries(values)) {
      if (!Object.hasOwn(known, k) || typeof v !== 'string') throw Error(unsupported)
      const updated = lookValue(k, v)
      if (data[k] !== updated) {
        data[k] = updated
        dirty = true
      }
    }
    return dirty
      ? (JSON.stringify(data, null, 2) + '\n').replaceAll('\n', src.includes('\r\n') ? '\r\n' : '\n')
      : src
  }
  if (file === intros) {
    const rows = JSON.parse(src)
    let dirty = false
    for (const [k, v] of Object.entries(values)) {
      if (!Object.hasOwn(known, k) || typeof v !== 'string') throw Error(unsupported)
      if (v === known[k]) continue
      if (v.length > 500 || /[\x00-\x1f\x7f\u2028\u2029]/.test(v))
        throw Error('每段敘述請使用 500 字內單行文字')
      rows[k].text = v
      dirty = true
    }
    return dirty
      ? (JSON.stringify(rows, null, 2) + '\n').replaceAll('\n', src.includes('\r\n') ? '\r\n' : '\n')
      : src
  }
  for (const [k, v] of Object.entries(values)) {
    if (!Object.hasOwn(known, k) || typeof v !== 'string') throw Error(unsupported)
    if (v === known[k]) continue
    if (file === homepage && k === 'subtitle' && v === '') continue
    if (file === atom && k === 'author' && v === '' && src.includes('const channelAuthor = ')) continue
    if (!v.trim() || /[\x00-\x1f\x7f\u2028\u2029]/.test(v)) throw Error('欄位不可空白或換行')
    if (file === appearance && !/^#[\da-f]{6}$/i.test(v)) throw Error('請用六位十六進位色碼')
    if (
      (file === homepage && /[\\<>{}'"&]/.test(v)) ||
      (file === rss && /['\\<>]/.test(v)) ||
      (file === atom && /[$\x60\\]/.test(v))
    )
      throw Error('含特殊語法，請改用原始碼或使用全形標點')
    if (k === 'language' && (file === rss || file === atom)) {
      try {
        if (Intl.getCanonicalLocales(v).length !== 1) throw Error()
      } catch {
        throw Error('請使用有效的語言代碼，例如 zh-TW、en 或 ja')
      }
    }
    if (
      k === 'language' &&
      file !== rss &&
      file !== atom &&
      !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(v)
    )
      throw Error('請使用 zh-TW 或 en 等語言代碼')
  }
  let output = src
  for (const t of tokens(file, src).sort((a, b) => b.from - a.from)) {
    const v = values[t.key === 'fallback' ? 'repo' : t.key]
    if (v !== undefined && v !== t.value)
      output = output.slice(0, t.from) + t.write(v) + output.slice(t.to)
  }
  const after = readSiteFields(file, output)
  if (after.some((f) => f.value !== (values[f.key] ?? known[f.key]))) throw Error(unsupported)
  return output
}

export type Option = {
  label: string
  max?: number
  range?: [number, number, number]
  choices?: Record<string, string>
  flag?: boolean
}
export const look: Record<string, Option> = {
  brand: { label: '導覽列品牌與分頁標題後綴', max: 36 },
  footer: { label: '頁尾署名', max: 100 },
  theme: { label: '初次造訪', choices: { system: '跟隨系統', light: '淺色', dark: '深色' } },
  sky: {
    label: '背景與封面',
    choices: { animated: '星空 · 動態', still: '星空 · 靜止', plain: '簡化背景' },
  },
  articleLink: { label: '閱讀文章', max: 28 },
  mapLink: { label: '文章地圖', max: 28 },
  fragmentsLink: { label: '碎片', max: 28 },
  libraryLink: { label: '文庫', max: 28 },
  sidebar: {
    label: '個人資訊卡位置',
    choices: { right: '文章右側', left: '文章左側', below: '文章下方' },
  },
  statistics: { label: '顯示統計，正式網域載入計數服務', flag: true },
  shelf: { label: '側欄碎片', flag: true },
  board: { label: '側欄便利貼', flag: true },
  autoplay: { label: '自動播放側欄輪播', flag: true },
  seconds: { label: '每則秒數', range: [5, 120, 1] },
  desktopSize: { label: '桌面字級（px）', range: [16, 24, 1] },
  mobileSize: { label: '手機字級（px）', range: [16, 22, 1] },
  lineHeight: { label: '行高', range: [1.5, 2.6, 0.05] },
  tracking: { label: '字距（%）', range: [0, 12, 0.5] },
  paragraphGap: { label: '段距（em）', range: [0.5, 2, 0.01] },
  articleWidth: { label: '正文欄寬上限（px）', range: [680, 1200, 10] },
  contentsWidth: { label: '目錄欄寬上限（px）', range: [200, 360, 5] },
}
function lookValue(k: string, v: string) {
  const o = look[k]
  const reject = () => {
    throw Error(
      '請核對「' +
        o.label +
        '」' +
        (o.range ? '，範圍為 ' + o.range[0] + ' 至 ' + o.range[1] : '的設定'),
    )
  }
  if (o.flag) return v === '1' ? true : v === '0' ? false : reject()
  if (o.range) {
    const n = Number(v)
    if (
      !/^\d+(?:\.\d+)?$/.test(v) ||
      n < o.range[0] ||
      n > o.range[1] ||
      (o.range[2] >= 1 && !Number.isInteger(n))
    )
      reject()
    return n
  }
  if (o.choices && !Object.hasOwn(o.choices, v)) reject()
  if (o.max && (v.length > o.max || /[\x00-\x1f\x7f]/.test(v) || (k === 'brand' && !v.trim()))) reject()
  return v.trim()
}
function lookFields(src: string) {
  const raw = JSON.parse(src)
  return Object.entries(look).map(([key, o]): SiteField => {
    const v = raw[key],
      value = typeof v === 'boolean' ? String(Number(v)) : String(v)
    if (lookValue(key, value) !== v) throw Error(unsupported)
    return { key, label: o.label, value, kind: o.flag ? 'flag' : o.range ? 'number' : 'text' }
  })
}
