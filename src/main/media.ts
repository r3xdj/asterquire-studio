import fs from 'node:fs'
import path from 'node:path'
import { assetDir, noteSlug, pageURL, locked, validate, type Entry } from '../shared/model'
import type { Input } from '../shared/api'
import { hash, type Change } from './store'
import { folderName } from './asset-folders'
import { mediaRanges } from './media-ranges'
import type { Workspace } from './workspace'

type Hit = { path: string; line: number; type: string; manual: boolean }
const decode = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
// Resolve against the referring document's published URL, not its source folder.
// Only compare local paths. No network requests are involved.
function resolveURL(url: string, entry: Entry, site: string) {
  if (!url || url.includes('\\')) return
  let base = '/'
  if (entry.path.startsWith('source/public/') || entry.path.startsWith('assets/')) {
    base =
      '/' +
      entry.path
        .replace(/^(?:source\/public|assets)\//, '')
        .split('/')
        .map(encodeURIComponent)
        .join('/')
  } else if (entry.kind !== 'code' && entry.kind !== 'data') {
    base = pageURL(entry)
  } else if (!/^(?:\/|https:\/\/)/i.test(url)) {
    // Generic YAML and source code don't necessarily have a public base path.
    return
  }
  try {
    const resolved = new URL(url, site + base)
    if (resolved.origin !== site || resolved.username || resolved.password) return
    return decode(resolved.pathname).replace(/^\/\d{4}\/\d{2}\/\d{2}\//, '/')
  } catch {
    return
  }
}
export function manageAsset(w: Workspace, input: Input['media']) {
  const { global, path: document, name, rename, keep, confirm } = input
  if (confirm) w.authorize()
  const entries = w.scan()
  const owner = global ? (entries.find((e) => e.path === document) ?? entries[0]) : w.require(document)
  if (!owner) throw Error('尚未收錄任何文件')
  const asset = w.assets(owner.path, global).find((a) => a.name === name)
  if (!asset || asset.size > 24 * 1024 * 1024) throw Error('素材不存在或超過 24 MB')
  const root = global ? 'source/img' : assetDir(owner.path)
  const file = root + '/' + name
  const source = w.store.file(file)
  const bytes = fs.readFileSync(source)
  const ext = path.posix.extname(name)
  const old = path.posix.basename(name)
  const link = '/' + (global ? 'img' : noteSlug(owner)) + '/' + name
  const next = rename?.trim() || old
  const dir =
    input.directory === undefined
      ? name.slice(0, -old.length)
      : folderName(input.directory) + (input.directory ? '/' : '')
  const dest = root + '/' + dir + next
  const moving = dest !== file
  const relocating = dir !== name.slice(0, -old.length)
  const replacement = relocating ? dir + next : next
  if (input.trash && moving) throw Error('回收時不可同時改名')
  if (confirm && !moving && !input.trash) throw Error('請輸入新的檔名')
  if (moving) {
    if (
      !/^[\p{L}\p{N}_-][\p{L}\p{M}\p{N}._-]{0,119}$/u.test(next) ||
      /^(?:con|prn|aux|nul|com\d|lpt\d)\./i.test(next) ||
      path.posix.extname(next) !== ext ||
      Buffer.byteLength(next) > 240
    )
      throw Error('檔名限中英文、數字、底線、連字號及句點，需保留原副檔名')
    const target = w.store.file(dest)
    const fold = (v: string) => v.normalize('NFC').toLowerCase()
    if (!fs.existsSync(path.dirname(target))) throw Error('目的資料夾已不存在')
    if (fs.readdirSync(path.dirname(target)).some((n) => fold(n) === fold(next)))
      throw Error('已有同名素材，請另選檔名')
    if (
      global &&
      ['source/public/img', 'assets/img'].some((d) =>
        fs.existsSync(w.store.file(d + dest.slice(root.length))),
      )
    )
      throw Error('其他公開素材目錄已有相同輸出路徑')
  }
  const refs: Hit[] = []
  const changes: Change[] = []
  const versions: string[] = []
  let unknown = 0
  const keys = [...new Set([old, encodeURIComponent(old)])]
  for (const entry of entries) {
    const own = !global && entry.path === document
    if (!own && !global && locked(owner.kind)) continue
    const { raw, version } = w.open(entry.path)
    if (
      !keys.some((k) => raw.includes(k)) &&
      !(raw.includes('%') && (raw.includes(ext) || /%2e/i.test(raw)))
    )
      continue
    const replacements = new Map<number, number>()
    const manualLines = new Set<number>()
    const knownEnds = new Set<number>()
    const lineStarts = [0]
    for (let i = raw.indexOf('\n'); i !== -1; i = raw.indexOf('\n', i + 1)) lineStarts.push(i + 1)
    function lineOf(at: number) {
      let left = 0,
        right = lineStarts.length
      while (left < right) {
        const mid = (left + right) >>> 1
        if (lineStarts[mid] <= at) left = mid + 1
        else right = mid
      }
      return left
    }
    const hit = (at: number, type: string, manual: boolean) => {
      const line = lineOf(at)
      if (manual) manualLines.add(line)
      refs.push({ path: entry.path, line, type: locked(entry.kind) ? '上鎖文件' : type, manual })
      if (manual) unknown++
    }
    const before = refs.length
    try {
      mediaRanges(entry, raw, (at, value, type) => {
        const url = value.split(/[?#]/)[0]
        if (!url || resolveURL(url, entry, w.info.siteOrigin) !== link) return
        const last = relocating
          ? url.split('/').slice(-name.split('/').length).join('/')
          : url.slice(url.lastIndexOf('/') + 1)
        if (
          decode(last) !== (relocating ? name : old) ||
          raw.slice(at, at + url.length) !== url ||
          entry.error
        ) {
          hit(at, type, true)
          return
        }
        const start = at + url.length - last.length
        knownEnds.add(at + url.length)
        if (replacements.has(start)) return
        hit(start, type, false)
        replacements.set(start, last.length)
      })
    } catch {
      if (own || raw.includes(link) || raw.includes(encodeURI(link))) hit(0, '格式需確認', true)
    }
    // Only report unresolved literal candidates. Never rewrite code, examples,
    // comments or computed URLs by doing a blind substring replacement.
    const candidates = own ? keys : [link, encodeURI(link), ...(global ? ['img/' + name] : [])]
    for (const key of new Set(candidates)) {
      let pos = raw.indexOf(key)
      while (pos !== -1) {
        if (!knownEnds.has(pos + key.length) && !manualLines.has(lineOf(pos)))
          hit(pos, '其他文字或程式碼', true)
        pos = raw.indexOf(key, pos + key.length)
      }
    }
    if (refs.length !== before) versions.push(entry.path, version)
    if (!moving || !replacements.size) continue
    let after = '',
      last = 0
    for (const [pos, len] of [...replacements].sort((a, b) => a[0] - b[0])) {
      const original = raw.slice(pos, pos + len)
      after +=
        raw.slice(last, pos) +
        (original.includes('%')
          ? replacement.split('/').map(encodeURIComponent).join('/')
          : replacement)
      last = pos + len
    }
    after += raw.slice(last)
    validate(entry.path, entry.kind, after)
    changes.push({ path: entry.path, before: version, bytes: Buffer.from(after) })
  }
  const copy = !!keep || unknown > 0
  const token = hash(JSON.stringify([file, hash(bytes), dest, copy, refs, versions, !!input.trash]))
  const result = { file, dest, copy, token, refs, unknown, changed: changes.length }
  if (confirm) {
    if (confirm !== token) throw Error('圖片或引用已改動，請先重新預覽')
    if (input.trash) {
      if (refs.length) throw Error('請先解除所有引用再回收素材')
      if (w.buffers().length) throw Error('請先儲存或處理未存稿，再回收素材')
      w.commitEdits('回收素材 · ' + name, [{ path: file, before: hash(bytes), bytes: null }])
      w.scan()
      return result
    }
    if (w.buffers().some((b) => changes.some((c) => c.path === b.path)))
      throw Error('引用文件有未儲存內容，請先儲存')
    w.commitEdits(copy ? '複製素材與更新引用' : '素材改名與更新引用', [
      { path: dest, before: null, bytes },
      ...changes,
      ...(!copy ? [{ path: file, before: hash(bytes), bytes: null }] : []),
    ])
    w.scan()
  }
  return result
}
