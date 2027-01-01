import { isMap, isNode, isScalar, isSeq, visit, parseDocument, stringify } from 'yaml'
import * as schemas from './schema'

export type Kind =
  | 'work'
  | 'draft'
  | 'locked-draft'
  | 'post'
  | 'locked'
  | 'private-page'
  | 'page'
  | 'data'
  | 'code'
export type Fields = Record<string, unknown>
export type Entry = {
  id: string
  path: string
  version: string
  kind: Kind
  title: string
  slug: string
  categories: string[]
  date: string
  updated?: string
  stampedFrom?: string
  /** Transient save receipt. Refresh open buffers from the final transaction. */
  relinked?: boolean
  series: string
  pendingChapter?: string
  order?: number
  topicTags?: string[]
  postTags?: string[]
  pinned?: boolean
  writtenAt?: string
  fragment?: string
  words?: number
  planKey?: string
  localKey?: string
  unpublished?: boolean
  respectsLockedDrafts?: boolean
  ignoredDraft?: boolean
  error?: string
}
export type Opened = Entry & { raw: string }
export type Patch = { path: string; version: string; raw: string }
export type Asset = { name: string; size: number; global: boolean; modified?: number }
export const fixedFiles: Record<string, string> = {
  'source/stickies/stickies.yml': '便利貼',
  'source/about/index.md': '關於我',
  'source/about/timeline.yml': '個人經歷',
  'source/projects/index.md': '專案介紹',
  'source/projects/projects.yml': '專案',
  'source/goals/index.md': '目標介紹',
  'source/goals/goals.yml': '目標',
  'source/links/index.md': '友站介紹',
  'source/links/friends.yml': '友情連結',
  'source/resources/index.md': '資源介紹',
  'source/resources/resources.yml': '學習資源',
}
const dataSchemas: Record<string, (typeof schemas)[keyof typeof schemas]> = {
  stickies: schemas.stickies,
  timeline: schemas.timeline,
  projects: schemas.projects,
  goals: schemas.goals,
  resources: schemas.resources,
  friends: schemas.links,
}
export const words = (text: string) => (text.match(/\p{Script=Han}|[a-zA-Z0-9]+/gu) || []).length
export const article = (k: Kind) => !['page', 'data', 'code'].includes(k)
export const privateDiff = (file: string) =>
  /(^|\/)(?:_drafts\/|stickies\/stickies\.yml$|_protected\/|\.post-passwords\.json$|\.env(?:\.|$))/i.test(file)
export const isDraft = (k?: Kind) => k === 'draft' || k === 'locked-draft'
export const locked = (k: Kind) => k === 'locked-draft' || k === 'locked' || k === 'private-page'
export function publicationFlags(kind: Kind, fields: Fields, respectsLockedDrafts = false) {
  const hidden = fields.draft === true || fields.published === false
  return {
    unpublished: isDraft(kind) || ((!locked(kind) || respectsLockedDrafts) && hidden),
    ignoredDraft: !isDraft(kind) && locked(kind) && !respectsLockedDrafts && hidden,
  }
}
export const ignoredDraftWarning = '上鎖內容的草稿標記無效。網站仍會產生加密頁面，標題等資訊可能公開。'
export const categories = (x: unknown) =>
  Array.isArray(x) ? x.map(String) : typeof x === 'string' && x ? [x] : []
export const isPrivatePagePath = (file: string) =>
  /^source\/_protected\/(?!_)(?:[^/.][^/]*\/)+index\.md$/.test(file)
// A post or draft named index.md owns index/, never its month or the entire draft folder.
export const assetDir = (path: string) =>
  isPrivatePagePath(path) ? path.slice(0, -9) : path.slice(0, -3)
export const noteSlug = (e: Entry) => e.slug
export function pageURL(e: Entry) {
  let name = e.slug
  if (e.kind === 'data' || e.kind === 'page') name = e.path.split('/')[1]
  if (e.kind === 'code')
    name = e.path
      .replace(/^(source\/public|src\/pages)\//, '')
      .replace(/\.(astro|html)$/, '')
      .replace(/(^|\/)index$/, '')
  return '/' + name.split('/').filter(Boolean).map(encodeURIComponent).join('/') + (name ? '/' : '')
}
export function parseYAML(text: string, offset = 0) {
  const doc = parseDocument(text, { prettyErrors: false, uniqueKeys: true, version: '1.2' })
  if (doc.errors.length)
    throw Error(
      '第 ' + (offset + text.slice(0, doc.errors[0].pos[0]).split('\n').length) + ' 行 · YAML 格式錯誤',
    )
  const obj = doc.toJS({ maxAliasCount: 24 })
  if (!isMap(doc.contents) || !obj) throw Error('YAML 頂層需為物件')
  return { doc, fields: obj as Fields }
}
export function split(raw: string) {
  const m = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---[ \t]*(?:\r?\n|$))/.exec(raw)
  if (!m) throw Error('文章缺少完整的 YAML 標頭')
  return { header: m[0], prefix: m[1], yaml: m[2], suffix: m[3], body: raw.slice(m[0].length) }
}
export function bodyEdit(raw: string, body: string) {
  const { header, body: before } = split(raw)
  if (before.replace(/\r\n/g, '\n') === body) return raw
  return (
    header +
    (!header.endsWith('\n') ? '\n' : '') +
    body.replace(/\r?\n/g, header.includes('\r\n') ? '\r\n' : '\n')
  )
}
export type SiteDoc = ReturnType<typeof parseYAML>['doc']
export function siteText(raw: string, doc: SiteDoc) {
  // Preserve original scalar styles, comments, flow arrays and whitespace around the edit.
  const old = parseYAML(raw).doc
  const diff: { start: number; end: number; text: string }[] = []
  const original = new Map<number, unknown>()
  visit(old, {
    Scalar(_, node) {
      if (node.range) original.set(node.range[0], node.value)
    },
  })
  visit(doc, {
    Scalar(_, node) {
      const range = node.range
      if (!range || Object.is(original.get(range[0]), node.value)) return
      if (node.type === 'BLOCK_FOLDED' || node.type === 'BLOCK_LITERAL' || node.anchor || node.tag)
        return
      const text = JSON.stringify(node.value)
      if (text !== undefined) diff.push({ start: range[0], end: range[1], text })
    },
  })
  const wanted = JSON.stringify(doc.toJS({ maxAliasCount: 24 }))
  const same = (s: string) => JSON.stringify(parseYAML(s).fields) === wanted
  let candidate = raw
  for (const { start, end, text } of diff.sort((a, b) => b.start - a.start))
    candidate = candidate.slice(0, start) + text + candidate.slice(end)
  try {
    if (same(candidate)) return candidate
  } catch {
    /* structural edit */
  }
  let value = doc.toString({ lineWidth: 0 })
  if (raw.startsWith('\uFEFF')) value = '\uFEFF' + value
  if (raw.includes('\r\n')) value = value.replace(/\r?\n/g, '\r\n')
  if (!raw.endsWith('\n') && same(value.trimEnd())) value = value.trimEnd()
  if (!same(value)) throw Error('轉換後欄位內容有變，請改用原始碼編輯')
  return value
}
// Change only the fields exposed by a form. Keep user-defined keys and comments.
export function updateFields(raw: string, patch: Fields) {
  const { prefix, yaml, suffix, body } = split(raw)
  const { doc, fields } = parseYAML(yaml)
  function assign(path: string[], value: unknown) {
    const old = doc.getIn(path, true)
    if (value === undefined) {
      doc.deleteIn(path)
      return
    }
    if (isSeq(old) && Array.isArray(value) && value.every((v) => typeof v === 'string')) {
      const pool = [...old.items]
      old.items.splice(
        0,
        old.items.length,
        ...value.map((v) => {
          const j = pool.findIndex((n) => isScalar(n) && n.value === v)
          if (j >= 0) return pool.splice(j, 1)[0]
          const i = pool.findIndex((n) => isScalar(n) && !value.includes(String(n.value)))
          const prev = pool[i]
          if (isScalar(prev)) {
            pool.splice(i, 1)
            prev.value = v
            return prev
          }
          return doc.createNode(v)
        }),
      )
    } else if (isMap(old) && value && typeof value === 'object' && !Array.isArray(value)) {
      const obj = value as Fields
      // work.links is an ordered list of user-defined labels. A removed label is intentional.
      if (path.join('.') === 'work.links') {
        for (const pair of [...old.items])
          if (isScalar(pair.key) && !Object.hasOwn(obj, String(pair.key.value)))
            old.delete(pair.key.value)
      }
      if (path.length === 1 && path[0] === 'novel' && !Object.hasOwn(obj, 'next')) old.delete('next')
      if (path.length === 1 && path[0] === 'work' && !Object.hasOwn(obj, 'creator'))
        old.delete('creator')
      for (const [k, v] of Object.entries(obj)) assign([...path, k], v)
      if (path.join('.') === 'work.links') {
        const keys = Object.keys(obj)
        old.items.sort((a, b) => keys.indexOf(String(a.key)) - keys.indexOf(String(b.key)))
      }
    } else if (isScalar(old) && typeof value !== 'object') doc.setIn(path, value)
    else {
      const node = doc.createNode(value)
      if (path.length === 1 && path[0] === 'updated' && isScalar(node) && typeof value === 'string')
        node.type = 'QUOTE_DOUBLE'
      if (isNode(old)) {
        node.comment = old.comment
        node.commentBefore = old.commentBefore
      }
      doc.setIn(path, node)
    }
  }
  let changed = false
  for (const [key, value] of Object.entries(patch)) {
    if (!/^[A-Za-z][\w-]*$/.test(key)) throw Error('不接受的欄位')
    if (JSON.stringify(fields[key]) === JSON.stringify(value)) continue
    assign([key], value)
    changed = true
  }
  if (!changed) return raw
  const next = doc.toJS({ maxAliasCount: 24 })
  for (const key of Object.keys(fields))
    if (!Object.hasOwn(patch, key) && JSON.stringify(fields[key]) !== JSON.stringify(next[key]))
      throw Error('其他欄位也會連動，請先在原稿檢查 YAML 別名')
  const result = siteText(yaml, doc)
  return prefix + result + suffix + body
}
export function makeMarkdown(fields: Fields, body = '') {
  return '---\n' + stringify(fields, { lineWidth: 0 }) + '---\n' + body
}
export function validate(path: string, kind: Kind, raw: string) {
  if (kind === 'code') return {}
  const { fields, doc } = parseYAML(kind === 'data' ? raw : split(raw).yaml, Number(kind !== 'data'))
  const schema =
    kind === 'data'
      ? dataSchemas[path.split('/').at(-1)!.split('.')[0]]
      : kind === 'page'
        ? path.includes('/about/')
          ? schemas.about
          : schemas.pages
        : schemas.articleSchema
  const result = schema.safeParse(fields)
  if (!result.success) {
    const source = kind === 'data' ? raw : split(raw).yaml
    throw Error(
      result.error.issues
        .slice(0, 4)
        .map((i) => {
          const path = i.path.slice()
          let node = doc.getIn(path, true)
          while (!node && path.length) {
            path.pop()
            node = doc.getIn(path, true)
          }
          const off =
            node && typeof node === 'object' && 'range' in node && Array.isArray(node.range)
              ? node.range[0]
              : 0
          const at = source.slice(0, off).split('\n').length + Number(kind !== 'data')
          return (
            '第 ' +
            at +
            ' 行 · 請檢查欄位 ' +
            i.path.join('.') +
            (i.code === 'custom' || i.message === '不可空白' ? ' · ' + i.message : '')
          )
        })
        .join('、'),
    )
  }
  if (article(kind) && Object.hasOwn(fields, 'password'))
    throw Error('閱讀密碼不可放入 Markdown，請使用閱讀密碼設定')
  if (kind !== 'data' && !String(fields.title || '').trim()) throw Error('請填入標題')
  if (article(kind) && categories(fields.categories).some((v) => !v.trim() || v.includes('/')))
    throw Error('請逐層填寫分類')
  return fields
}
export const reserved = new Set(
  'library about projects links goals resources map archives categories tags 404 stickies page rss atom _locked pagefind'.split(
    ' ',
  ),
)
export function checkSlug(slug: string, nested = false) {
  const parts = slug.split('/')
  if (
    (!nested && parts.length !== 1) ||
    reserved.has(parts[0].toLowerCase()) ||
    parts.some(
      (s) =>
        !/^[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]*$/u.test(s) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s),
    )
  )
    throw Error('網址已保留或格式錯誤，請使用中英文字、數字、底線或連字號')
}
// Store the Taipei wall clock in the Markdown itself. Adding a key via a YAML
// re-serializer would also reflow unrelated lists and comments on older posts.
export function stamped(raw: string, value: string) {
  const { prefix, yaml, suffix, body } = split(raw)
  const { doc, fields } = parseYAML(yaml)
  const node = doc.get('updated', true)
  // Astro treats plain YAML timestamps as Date objects. Quote the wall time
  // so sites with a string-only page schema can still build.
  if (fields.updated === value && isScalar(node) && node.type !== 'PLAIN') return raw
  let next: string
  if (!Object.hasOwn(fields, 'updated') && isMap(doc.contents) && !doc.contents.flow) {
    // Insert before the first field so that block scalars at EOF retain their exact bytes.
    const from = doc.contents.range?.[0] ?? 0
    const indent = yaml.slice(yaml.lastIndexOf('\n', from - 1) + 1, from)
    if (!/^[ \t]*$/.test(indent)) return updateFields(raw, { updated: value })
    next =
      yaml.slice(0, from) +
      'updated: ' +
      JSON.stringify(value) +
      (prefix.endsWith('\r\n') ? '\r\n' : '\n') +
      indent +
      yaml.slice(from)
  } else if (
    isScalar(node) &&
    node.range &&
    !node.anchor &&
    !node.tag &&
    node.range[1] > node.range[0] &&
    ['PLAIN', 'QUOTE_SINGLE', 'QUOTE_DOUBLE'].includes(node.type || '')
  ) {
    const q = node.type === 'QUOTE_SINGLE' ? "'" : '"'
    next = yaml.slice(0, node.range[0]) + q + value + q + yaml.slice(node.range[1])
  } else return updateFields(raw, { updated: value })
  if (parseYAML(next).fields.updated !== value) throw Error('無法更新 updated，請檢查文章標頭')
  return prefix + next + suffix + body
}
export function taipeiNow() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei',
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date())
}
// The site treats a time without an offset as Asia/Taipei. Check the
// calendar independently of the machine's locale or DST normalization.
export function publicationDate(date: string) {
  const parts =
    /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.exec(
      date,
    )
  if (
    !parts ||
    parts[1] === '0000' ||
    new Date(date.slice(0, 10) + 'T00:00:00Z').getUTCDate() !== Number(parts[3])
  )
    throw Error('請指定有效的發布時間，格式為 YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss')
  return date
}
export function workGenre(fields: Fields) {
  if (fields.novel || categories(fields.categories)[0] === 'Fiction') return 'fiction'
  return fields.fragment === 'poem' ? 'poetry' : 'essays'
}
export function articlePath(kind: Kind, slug: string, date = taipeiNow(), fields: Fields = {}) {
  // The board owns the root route. Only individual protected cards may live beneath it.
  if (kind === 'private-page' && slug.startsWith('stickies/')) checkSlug(slug.slice('stickies/'.length))
  else checkSlug(slug, kind === 'private-page')
  if (kind === 'work') return 'source/_works/' + workGenre(fields) + '/' + slug + '.md'
  if (kind === 'locked-draft') return 'source/_protected/_drafts/' + slug + '.md'
  if (kind === 'draft') return 'source/_drafts/' + slug + '.md'
  if (!['post', 'locked', 'private-page'].includes(kind)) throw Error('文章類型無效')
  publicationDate(date)
  if (kind === 'private-page') return 'source/_protected/' + slug + '/index.md'
  return (
    'source/' +
    (kind === 'locked' ? '_protected/' : '') +
    '_posts/' +
    date.slice(0, 7) +
    '/' +
    slug +
    '.md'
  )
}

export function topics(data: unknown): string[] {
  const names = new Set<string>()
  const seen = new WeakSet<object>()
  function walk(node: unknown) {
    if (!node || typeof node !== 'object' || seen.has(node)) return
    seen.add(node)
    const item = node as Fields
    if (
      typeof item.label === 'string' &&
      typeof item.state === 'string' &&
      typeof item.text === 'string' &&
      item.label.trim()
    )
      names.add(item.label.trim())
    const values = (node as Fields).tags
    if (Array.isArray(values))
      for (const t of values) if (typeof t === 'string' && t.trim()) names.add(t.trim())
    for (const val of Object.values(node)) walk(val)
  }
  walk(data)
  return [...names]
}
