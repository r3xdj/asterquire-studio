import {
  article,
  noteSlug,
  parseYAML,
  siteText,
  stamped,
  taipeiNow,
  validate,
  type Entry,
} from '../shared/model'
import { appearanceSchema } from '../shared/appearance-schema'
import { navigationFile, parseNavigation, changeNavigation } from '../shared/composer'
import type { Workspace } from './workspace'
import type { Change } from './store'
import { rewriteArticleLinks } from './article-links'

export type Rename = { before: Entry; after: Entry }

// Add dependent files to the caller's transaction. Never save another
// editor's pending work as a side-effect of renaming the current document.
export function relinkEdits(w: Workspace, edits: Change[], changes: Rename[], moving = false) {
  const touched = new Set<string>()
  if (!changes.length) return touched
  const entries = w.list()
  const pending = new Map(w.buffers().map((p) => [p.path, p.raw]))
  const direct = new Map(edits.map((e) => [e.path, e]))
  const renamed = new Map(changes.map((c) => [c.before.path, c.after]))
  const now = taipeiNow()
  const busy = (file: string) => {
    throw Error('引用文件有未儲存內容，請先儲存或使用全部儲存 · ' + file)
  }
  const check = (e: Entry, version: string) => {
    if (e.version !== version) throw Error('引用文件已在其他地方變更，請重新整理 · ' + e.path)
  }
  const projectRenames = new Map(
    changes.flatMap(({ before, after }) =>
      before.kind === 'post' &&
      after.kind === 'post' &&
      !before.unpublished &&
      !after.unpublished &&
      before.slug !== after.slug
        ? [[before.slug, after.slug] as const]
        : [],
    ),
  )
  function rewriteProjects(raw: string) {
    const { doc, fields } = parseYAML(raw)
    const groups = fields.groups as { items?: { relatedArticles?: unknown }[] }[]
    if (!Array.isArray(groups)) return raw
    let changed = false
    groups.forEach((group, i) => {
      if (!Array.isArray(group?.items)) return
      group.items.forEach((item, j) => {
        if (!Array.isArray(item?.relatedArticles)) return
        item.relatedArticles.forEach((slug, k) => {
          const next = projectRenames.get(slug)
          if (next) {
            doc.setIn(['groups', i, 'items', j, 'relatedArticles', k], next)
            changed = true
          }
        })
      })
    })
    return changed ? siteText(raw, doc) : raw
  }
  for (const from of entries) {
    const projectList =
      from.path === 'source/projects/projects.yml' && projectRenames.size > 0 && w.info.projectArticles
    if ((!projectList && !article(from.kind) && from.kind !== 'page') || from.kind === 'private-page')
      continue
    const target = renamed.get(from.path) || from
    const patch = direct.get(target.path)
    if (from.error && !patch) continue
    const disk = patch ? undefined : w.open(from.path)
    const raw = patch?.bytes?.toString('utf8') ?? disk?.raw
    if (raw === undefined) continue
    const rewrite = (text: string) =>
      projectList
        ? rewriteProjects(text)
        : rewriteArticleLinks(text, from, changes, entries, w.info.siteOrigin)
    const draft = pending.get(from.path)
    if (!patch && draft !== undefined && draft !== raw && rewrite(draft) !== draft) busy(from.path)
    const result = rewrite(raw)
    if (result === raw) continue
    if (disk) {
      check(from, disk.version)
      if (draft !== undefined && draft !== raw) busy(from.path)
    }
    validate(target.path, target.kind, result)
    const bytes = Buffer.from(moving && !projectList ? stamped(result, now) : result)
    if (bytes.length > 8 * 1024 * 1024) throw Error('更新引用後文件過大 · ' + target.path)
    if (patch) patch.bytes = bytes
    else edits.push({ path: target.path, before: from.version, bytes })
    touched.add(target.path)
  }
  function nextUrl(href: string, before: Entry, after: Entry, asset = false) {
    const base = w.info.siteOrigin
    if (!href || href.startsWith('#') || before.kind === 'work' || after.kind === 'work') return href
    const url = URL.parse(href, base)
    if (!url || url.origin !== base || url.username || url.password) return href
    const prefix = '/' + noteSlug(before)
    let route
    try {
      route = decodeURIComponent(url.pathname)
    } catch {
      return href
    }
    if (asset ? !route.startsWith(prefix + '/') : route !== prefix && route !== prefix + '/')
      return href
    const path = '/' + noteSlug(after) + route.slice(prefix.length)
    return (
      (href.startsWith('/') ? '' : base) +
      path.split('/').map(encodeURIComponent).join('/') +
      url.search +
      url.hash
    )
  }
  const layoutFile = navigationFile(entries)
  const layout = entries.find((e) => e.path === layoutFile)
  if (moving && layout) {
    const file = w.open(layout.path)
    let menu: string[][] = []
    try {
      menu = parseNavigation(file.raw)
    } catch {
      /* keep custom code intact */
    }
    if (menu.length) {
      const next = menu.map(([url, name]) => {
        for (const { before, after } of changes) {
          const href = nextUrl(url, before, after)
          if (href !== url) return [href, name === before.title ? after.title : name]
        }
        return [url, name]
      })
      if (JSON.stringify(menu) !== JSON.stringify(next)) {
        check(layout, file.version)
        if (pending.has(layoutFile)) busy(layoutFile)
        edits.push({
          path: layoutFile,
          before: file.version,
          bytes: Buffer.from(changeNavigation(file.raw, next)),
        })
        touched.add(layoutFile)
      }
    }
  }
  // Move design choices in the same transaction as the post and its assets.
  // A manual shelf can also point to a work that has no public post route.
  const config = entries.find((e) => e.path === 'src/lib/appearance.json')
  const key = (e: Entry) => (e.kind === 'work' ? 'work/' + e.slug : noteSlug(e))
  if (moving && config && changes.some((c) => key(c.before) !== key(c.after))) {
    const file = w.open(config.path)
    const data = JSON.parse(file.raw)
    const rules = data?.designer?.overrides
    const scoped = (k: string) => ['post', 'draft', 'locked', 'locked-draft'].includes(k)
    let changed = false
    for (const { before, after } of changes) {
      if (data.home?.story && before.kind === 'post' && data.home.story === before.slug) {
        data.home.story = after.slug
        changed = true
      }
      for (const link of data.home?.links ?? []) {
        const next = nextUrl(link.href, before, after, true)
        if (next !== link.href) {
          link.href = next
          changed = true
        }
      }
      for (const card of data.shelf?.cards ?? [])
        if (card.source === key(before)) {
          card.source = key(after)
          changed = true
        }
      for (const k of ['logo', 'light', 'dark']) {
        const value = data.art?.[k]
        if (!value) continue
        const next = nextUrl(value, before, after, true)
        if (value !== next) {
          data.art[k] = next
          changed = true
        }
      }
      const layouts = [data.designer, ...Object.values(data.designer?.pages ?? {})]
      for (const block of layouts.flatMap((layout) => [
        ...(layout?.main ?? []),
        ...(layout?.sidebar ?? []),
      ])) {
        if (!block.href) continue
        const next = nextUrl(block.href, before, after)
        if (block.href !== next) {
          block.href = next
          changed = true
        }
      }
      if (
        !rules ||
        before.slug === after.slug ||
        !scoped(before.kind) ||
        !scoped(after.kind) ||
        !Object.hasOwn(rules, before.slug)
      )
        continue
      if (Object.hasOwn(rules, after.slug))
        throw Error('新網址已有獨立版型，請先在設計器核對 · ' + after.slug)
      data.designer.overrides = { ...rules, [after.slug]: rules[before.slug] }
      delete data.designer.overrides[before.slug]
      changed = true
    }
    if (changed) {
      check(config, file.version)
      if (pending.has(config.path)) busy(config.path)
      appearanceSchema.parse(data)
      const eol = file.raw.includes('\r\n') ? '\r\n' : '\n'
      edits.push({
        path: config.path,
        before: file.version,
        bytes: Buffer.from(JSON.stringify(data, null, 2).replaceAll('\n', eol) + eol),
      })
      touched.add(config.path)
    }
  }
  return touched
}
