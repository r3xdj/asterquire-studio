import { shelf } from './reservations'
import { assignNumbers, vacant } from '../shared/reservations'
import { categoryParts, validateBranch } from '../shared/categories'
import fs from 'node:fs'
import type { Workspace } from './workspace'
import { hash, passwd, read, version, type Change } from './store'
import {
  article,
  assetDir,
  locked,
  updateFields,
  validate,
  type Entry,
  type Fields,
} from '../shared/model'
import { audit } from './audit'
import type { Input } from '../shared/api'

export function articleFiles(w: Workspace, e: Entry) {
  const dir = assetDir(e.path)
  const files: string[] = []
  function visit(folder: string) {
    const full = w.store.file(folder)
    if (!fs.existsSync(full)) return
    for (const item of fs.readdirSync(full, { withFileTypes: true })) {
      const file = folder + '/' + item.name
      if (file === e.path) continue
      if (
        item.isSymbolicLink() ||
        item.name.startsWith('.') ||
        ['node_modules', 'dist'].includes(item.name) ||
        (!item.isFile() && !item.isDirectory())
      )
        throw Error('素材夾有隱藏檔、連結或特殊項目，請先核對 ' + file)
      if (item.isDirectory()) visit(file)
      else {
        if (file.endsWith('.md')) throw Error('素材夾中還有其他文件，請先移出 ' + file)
        files.push(file)
      }
    }
  }
  visit(dir)
  return files.sort()
}
export function removePasswords(w: Workspace, slugs: string[]): Change {
  const file = w.store.file(passwd)
  const before = version(file)
  if (!before) throw Error('密碼表不存在，請先修復')
  const data = JSON.parse(read(file))
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('密碼表格式錯誤')
  for (const slug of slugs) {
    if (!Object.hasOwn(data, slug)) throw Error('密碼表缺少對應鍵，請先修復')
    delete data[slug]
  }
  return { path: passwd, before, bytes: Buffer.from(JSON.stringify(data, null, 2) + '\n') }
}
function references(w: Workspace, paths: string[]) {
  const report = audit(w)
  const owners = new Set(paths)
  const refs = report.edges
    .filter((r) => owners.has(r.to) && !owners.has(r.from))
    .map((r) => r.from + ' · ' + r.line)
  for (const item of report.media)
    if (!owners.has(item.path) && paths.some((p) => item.file.startsWith(assetDir(p) + '/')))
      refs.push(item.path + ' · ' + item.line)
  return [...new Set(refs)]
}
export function impact(w: Workspace, name: string) {
  const e = w.require(name)
  if (!article(e.kind)) throw Error('只能移動文章')
  const deps = references(w, [name])
  const assets = articleFiles(w, e)
  const fingerprint = hash(
    JSON.stringify([
      name,
      version(w.store.file(e.path)),
      assets.map((f) => [f, version(w.store.file(f))]),
      deps,
      version(w.store.file(passwd)),
    ]),
  )
  return { assets, deps, fingerprint }
}
export function batch(w: Workspace, input: Input['batch']) {
  w.authorize()
  const { paths, operation, values } = input
  const detach = input.detach || []
  const all = [...paths, ...detach]
  if (detach.length && (operation !== 'series' || !values.trim())) throw Error('只能從指定系列解除關聯')
  if (new Set(all).size !== all.length) throw Error('請勿重複選擇同一份原稿')
  const snapshot =
    operation === 'series'
      ? w
          .scan()
          .filter((e) => article(e.kind) && !locked(e.kind) && e.series === values.trim() && !!e.series)
      : []
  for (const p of detach)
    if (!snapshot.some((e) => e.path === p)) throw Error('原系列已變更，請重新整理')
  const plans =
    operation === 'series' && values.trim()
      ? shelf(w).plans.find((p) => p.name === values.trim())?.slots || []
      : []
  const reserved = vacant(plans, snapshot).map((v) => v.order)
  const numbers = assignNumbers(input.start, paths.length, reserved)
  const taken = snapshot.find(
    (e) => !all.includes(e.path) && e.order !== undefined && numbers.includes(e.order),
  )
  if (taken)
    throw Error('篇序 ' + taken.order + ' 已由「' + taken.title + '」使用，請在星圖與系列中一起調整')
  if (operation === 'categories')
    validateBranch(
      categoryParts(values),
      w.list().filter((e) => article(e.kind) && !all.includes(e.path)),
    )
  const refs = operation === 'trash' ? references(w, paths) : []
  const changes: Change[] = [],
    ids: Record<string, string> = {},
    secrets: string[] = []
  const summary: { path: string; before: string; after: string }[] = []
  const label = { trash: '回收文章', categories: '調整分類', series: '編排系列' }[operation]
  for (const [i, name] of all.entries()) {
    const e = w.open(name)
    if (!article(e.kind)) throw Error('只能選擇文章')
    ids[name] = e.id
    if (operation === 'trash') {
      changes.push({ path: name, before: e.version, bytes: null })
      if (locked(e.kind)) secrets.push(e.slug)
      const assets = articleFiles(w, e)
      for (const file of assets)
        changes.push({ path: file, before: version(w.store.file(file)), bytes: null })
      summary.push({
        path: name,
        before: e.title,
        after:
          '移至本機回收桶 · ' + assets.length + ' 個素材' + (locked(e.kind) ? ' · 移除密碼鍵' : ''),
      })
    } else {
      if (operation === 'series' && locked(e.kind)) throw Error('Blog 不顯示保護頁的系列')
      const categories = categoryParts(values)
      if (operation === 'categories' && e.fragment && categories[0] !== 'Fragments')
        throw Error('碎片的第一層分類需為 Fragments')
      if (operation === 'categories' && !categories.length) throw Error('請指定分類')
      const series = i >= paths.length ? undefined : values.trim() || undefined
      const order = series ? numbers[i] : undefined
      const fields: Fields = operation === 'categories' ? { categories } : { series, order }
      if (
        operation === 'categories' &&
        categories.length === e.categories.length &&
        categories.every((name, index) => name === e.categories[index])
      )
        continue
      const raw = updateFields(e.raw, fields)
      if (e.raw === raw) continue
      validate(name, e.kind, raw)
      const old =
        operation === 'categories' ? e.categories.join(' / ') : [e.series, e.order].join(' ').trim()
      const next =
        operation === 'categories' ? categories.join(' / ') : [series, order].join(' ').trim()
      changes.push({ path: name, before: e.version, bytes: Buffer.from(raw) })
      summary.push({ path: name, before: old || '未設定', after: next || '移除系列' })
    }
  }
  if (secrets.length) changes.push(removePasswords(w, secrets))
  const fingerprint = hash(
    JSON.stringify([
      operation,
      reserved,
      snapshot.map((e) => [e.path, e.version]),
      all,
      detach,
      summary,
      refs,
      changes.map((c) => [c.path, c.before, c.bytes && hash(c.bytes)]),
    ]),
  )
  const files = changes.map((c) => c.path)
  if (input.confirm) {
    if (input.confirm !== fingerprint) throw Error('原稿、素材或引用已變更，請重新預覽')
    if (!changes.length) throw Error('沒有需要套用的變更')
    w.commitEdits(label + ' · ' + summary.length + ' 篇', changes, ids)
    w.scan()
  }
  return { summary, refs, files, fingerprint }
}
