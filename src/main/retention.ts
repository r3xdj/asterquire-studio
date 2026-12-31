import fs from 'node:fs'
import { setImmediate as yieldTurn } from 'node:timers/promises'
import { z } from 'zod'
import { day, expiredSaves, retentionDays } from '../shared/retention'
import { hash, passwd, read, version, type Store } from './store'
import type { Workspace } from './workspace'

const digest = z.string().regex(/^[0-9a-f]{64}$/)
const buffer = z.object({
  path: z.string(),
  object: digest,
  original: digest.optional(),
  version: digest,
})
const copy = z.object({ path: z.string(), object: digest })
const journal = z.object({
  id: z.uuid(),
  label: z.string(),
  time: z.number().int().positive(),
  files: z
    .array(z.object({ path: z.string().min(1), before: digest.nullable(), after: digest.nullable() }))
    .min(1),
})
const stale = '版本紀錄或復原資料已變更，請重新預覽'
const active = new WeakSet<Store>()
const maxRecords = 300
const maxObjects = 900
type Review = { confirm?: string }

// Only committed history journals, the two manifests below and an unfinished
// transaction can own objects. Fail closed on incomplete or unfamiliar input.
// Keep the legacy OS-bound backups even when the old keyring cannot be read.
export async function retention(w: Workspace, request: Review) {
  w.authorize(true)
  const s = w.store
  if (active.has(s)) throw Error('正在整理版本紀錄')
  active.add(s)
  try {
    const check = s.watchRecovery()
    const days = retentionDays(s.load<{ retention?: unknown }>('prefs.json', {}).retention)
    if (!days) throw Error('目前永久保留，請先設定保留期限')
    const now = Date.now()
    const refs = new Set<string>()
    const pending = s.data('pending.json')
    const guard = () => {
      check()
      if (fs.existsSync(pending) || fs.existsSync(s.data('pending-move.json')))
        throw Error('尚有未完成交易，請重新連接工作區')
    }
    guard()
    const input = (name: string) => version(s.data(name))
    const manifests = () => JSON.stringify([input('buffers.json'), input('copies.json')])
    const before = manifests()
    const buffers = z.record(z.string(), buffer).safeParse(s.load('buffers.json', {}))
    const copies = z.array(copy).safeParse(s.load('copies.json', []))
    if (!buffers.success || !copies.success) throw Error('未存稿或副本清單格式不符，停止清理')
    for (const b of Object.values(buffers.data)) {
      refs.add(b.object)
      refs.add(b.version)
      if (b.original) refs.add(b.original)
    }
    for (const c of copies.data) refs.add(c.object)
    const list = (folder: string) => {
      const dir = s.data(folder)
      return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []
    }
    const historyFiles = () => list('history').filter((file) => file.endsWith('.json'))
    const names = historyFiles()
    const logs = []
    for (const file of names) {
      const text = read(s.data('history/' + file))
      const parsed = journal.safeParse(JSON.parse(text))
      if (!parsed.success || file !== parsed.data.id + '.json')
        throw Error('版本紀錄格式不符，停止清理')
      const tx = parsed.data
      logs.push({
        ...tx,
        paths: tx.files.map((f) => f.path),
        size: Buffer.byteLength(text),
        hash: hash(text),
      })
      if (logs.length % 128 === 0) {
        await yieldTurn()
        guard()
      }
    }
    const expired = expiredSaves(logs, days, now)
    const eligible = logs
      .filter(
        (t) => expired.has(t.id) && t.files.every((f) => f.path !== passwd && f.before && f.after),
      )
      .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id))
    const drop = eligible.slice(0, maxRecords)
    const ids = new Set(drop.map((t) => t.id))
    for (const t of logs)
      if (!ids.has(t.id))
        for (const f of t.files) {
          if (f.before) refs.add(f.before)
          if (f.after) refs.add(f.after)
        }
    const objects: { name: string; fingerprint: string; size: number }[] = []
    const stat = (name: string) => {
      const st = fs.lstatSync(s.data('objects/' + name))
      if (!st.isFile() || st.nlink !== 1) throw Error('備份檔案或連結異常，已停止清理')
      return {
        name,
        size: st.size,
        mtime: st.mtimeMs,
        fingerprint: [st.dev, st.ino, st.size, st.mtimeMs, st.ctimeMs].join(':'),
      }
    }
    let scanned = 0,
      more = eligible.length > drop.length
    const key = input('recovery.key')
    for (const name of list('objects')) {
      if (++scanned % 128 === 0) {
        await yieldTurn()
        guard()
      }
      const m = /^(?:local-([0-9a-f]{20})-)?([a-f0-9]{64})$/.exec(name)
      if (!m || (m[1] && m[1] !== key?.slice(0, 20)) || refs.has(m[2])) continue
      const info = stat(name)
      if (info.mtime >= now - days * day) continue
      if (objects.length === maxObjects) {
        more = true
        break
      }
      objects.push(info)
    }
    guard()
    if (
      before !== manifests() ||
      input('recovery.key') !== key ||
      JSON.stringify(names) !== JSON.stringify(historyFiles())
    )
      throw Error(stale)
    const token = hash(
      JSON.stringify([
        s.folder,
        days,
        before,
        key,
        logs.map((t) => t.hash),
        drop.map((t) => t.id),
        objects,
      ]),
    )
    const result = {
      token,
      days,
      ids: [...ids],
      objects: objects.length,
      more,
      bytes: drop.reduce((n, t) => n + t.size, 0) + objects.reduce((n, o) => n + o.size, 0),
    }
    if (!request.confirm) return result
    if (request.confirm !== token) throw Error(stale)
    if (!drop.length && !objects.length) throw Error('沒有可清理的版本')
    // Revalidate targets, then retire journals before any objects. If interrupted,
    // all surviving records remain usable. Orphans can be collected next time.
    for (const t of drop) if (input('history/' + t.id + '.json') !== t.hash) throw Error(stale)
    for (const o of objects) if (stat(o.name).fingerprint !== o.fingerprint) throw Error(stale)
    let removed = 0
    try {
      for (const t of drop) {
        guard()
        fs.unlinkSync(s.data('history/' + t.id + '.json'))
        removed++
      }
      if (drop.length) s.flushLocalDirectory('history')
      for (const o of objects) {
        guard()
        if (stat(o.name).fingerprint !== o.fingerprint) throw Error(stale)
        fs.unlinkSync(s.data('objects/' + o.name))
        removed++
      }
      if (objects.length) s.flushLocalDirectory('objects')
    } catch (error) {
      if (!removed) throw error
      throw Error('清理中斷，已移除 ' + removed + ' 個本機檔案。保留的版本仍可使用，請重新預覽。')
    }
    return result
  } finally {
    active.delete(s)
  }
}
