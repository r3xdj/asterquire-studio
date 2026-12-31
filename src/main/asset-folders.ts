import fs from 'node:fs'
import path from 'node:path'
import { assetDir, article, locked } from '../shared/model'
import type { Workspace } from './workspace'

export function folderName(input = '') {
  if (!input) return ''
  const parts = input.split('/')
  if (
    parts.length > 10 ||
    input.length > 180 ||
    parts.some(
      (p) =>
        !/^[\p{L}\p{N}_-][\p{L}\p{M}\p{N}_.-]{0,59}$/u.test(p) ||
        p.endsWith('.') ||
        /^(?:con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p) ||
        p === 'node_modules',
    )
  )
    throw Error('請使用中文、英文、數字、底線或連字號。最多十層，不能使用系統保留名稱。')
  return input
}
export function assetFolders(w: Workspace, file: string, global: boolean, create?: string) {
  const entry = file ? w.require(file) : undefined
  if (!global && (!entry || !article(entry.kind))) throw Error('此頁請使用全站素材')
  const root = global ? 'source/img' : assetDir(file)
  const rows: string[] = []
  function scan(relative: string, depth: number) {
    const dir = w.store.file(root + (relative ? '/' + relative : ''))
    if (!fs.existsSync(dir) || depth >= 10) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('.')) continue
      const child = relative ? relative + '/' + entry.name : entry.name
      try {
        folderName(child)
      } catch {
        continue
      }
      rows.push(child)
      scan(child, depth + 1)
    }
  }
  if (create !== undefined) {
    w.authorize()
    if (!create || (entry && global && locked(entry.kind))) throw Error('請確認素材儲存位置')
    const dest = w.store.file(root + '/' + folderName(create))
    const parent = path.dirname(dest)
    if (
      fs.existsSync(parent) &&
      fs
        .readdirSync(parent)
        .some(
          (n) =>
            n.normalize('NFC').toLowerCase() === path.basename(dest).normalize('NFC').toLowerCase(),
        )
    )
      throw Error('此名稱已存在')
    if (!fs.existsSync(parent) && create.includes('/')) throw Error('請先建立上層資料夾')
    fs.mkdirSync(dest, { recursive: true })
  }
  scan('', 0)
  return rows.sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true }))
}
