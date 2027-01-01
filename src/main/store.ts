import fs from 'node:fs'
import { z } from 'zod'
import os from 'node:os'
import path from 'node:path'
import { randomUUID, createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { lockSync } from 'proper-lockfile'

export const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')
export const read = (file: string) => fs.readFileSync(file, 'utf8')
export function mkdir(file: string) {
  const created = fs.mkdirSync(file, { recursive: true, mode: 0o700 })
  if (!created || process.platform === 'win32') return
  // The file fsync does not persist newly created parent entries.
  const start = path.resolve(created)
  let dir = path.resolve(file)
  while (true) {
    const parent = path.dirname(dir)
    flushDirectory(parent)
    if (dir === start || parent === dir) break
    dir = parent
  }
}
export const real = (root: string) => fs.realpathSync.native(root)
export const passwd = 'source/_protected/.post-passwords.json'
export interface Vault {
  seal?: (v: string) => string
  open: (v: string) => string
}
export type Change = { path: string; before: string | null; bytes: Buffer | null }
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const delta = z.object({
  path: z.string().min(1),
  before: digest.nullable(),
  after: digest.nullable(),
  stage: z.uuid().optional(),
})
const moveInfo = z.object({ from: z.string().min(1), to: z.string().min(1), buffer: digest })
const moveMarker = 'pending-move.json'
const transaction = z.object({
  id: z.string().min(1),
  time: z.number().int().nonnegative(),
  files: z.array(delta).min(1),
  label: z.string(),
  ids: z.record(z.string(), z.string()).optional(),
  move: moveInfo.optional(),
})
type Delta = z.infer<typeof delta>
type Journal = z.infer<typeof transaction>

function temporary(dir: string, stage: string) {
  return path.join(dir, '.asterquire-' + stage + '.tmp')
}

export function storageError(error: unknown) {
  const code = (error as NodeJS.ErrnoException)?.code
  if (code === 'ELOCKED')
    return Error('這份 Blog 已在另一個工作室開啟。若剛才意外退出，請等候約 15 秒再試。')
  if (code === 'ENOSPC' || code === 'EDQUOT')
    return Error('磁碟空間不足。請保留編輯中的分頁，釋放空間後再試。')
  return error
}

export function inside(root: string, relative: string) {
  const parts = relative.split('/')
  if (
    parts.some(
      (p) =>
        !p ||
        p === '.' ||
        p === '..' ||
        /[\\:*?"<>|\x00-\x1f]|[. ]$/.test(p) ||
        /^(\.git|node_modules|\.astro|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p),
    )
  )
    throw Error('拒絕無效的相對路徑')
  let cursor = root
  for (const part of parts) {
    cursor = path.join(cursor, part)
    const info = fs.lstatSync(cursor, { throwIfNoEntry: false })
    if (info?.isSymbolicLink()) throw Error('不可存取連結路徑 ' + relative)
  }
  return cursor
}
export function version(file: string) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return null
  if (!stat.isFile()) throw Error('目標必須是一般檔案')
  return hash(fs.readFileSync(file))
}
function flushDirectory(folder: string) {
  if (process.platform === 'win32') return
  const fd = fs.openSync(folder, 'r')
  try {
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}
class BusyFile extends Error {}
export class RolledBackBusyWrite extends Error {}

// A Windows indexer may briefly hold a handle without FILE_SHARE_DELETE.
// Keep the original in place and verify the expected version again on every attempt.
export function retryTransient<T>(action: () => T, label = '存取工作區鎖'): T {
  const waits =
    process.platform === 'win32'
      ? [12, 24, 48, 96, 160, 240, 320, 480, 560, 720]
      : [12, 24, 48, 96, 160]
  for (let i = 0; ; i++) {
    try {
      return action()
    } catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes((error as NodeJS.ErrnoException).code || ''))
        throw error
      if (i >= waits.length)
        throw new BusyFile(
          label +
            '失敗（' +
            (error as NodeJS.ErrnoException).code +
            '）。檔案仍被占用或無寫入權限。請保留未存稿，解除占用後再試。',
        )
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waits[i])
    }
  }
}
// Electron on Windows can descend through a junction in a recursive remove.
// Never remove trees recursively via the runtime. Unlink the dependency
// junction first, and never enumerate children outside the temporary folder.
export function discardTemporary(
  parent: string,
  dir: string,
  type: 'state' | 'preview' | 'diagnostic' | 'Asterquire' | '.asterquire-ci',
) {
  const name = path.basename(dir)
  if (
    path.dirname(dir) !== parent ||
    !name.startsWith(type + '-') ||
    !/^[A-Za-z0-9]{6}$/.test(name.slice(type.length + 1))
  )
    throw Error('拒絕清理非工作室暫存目錄')
  const base = path.join(real(parent), name)
  const node = fs.lstatSync(base, { throwIfNoEntry: false })
  if (!node) return
  if (node.isSymbolicLink() || !node.isDirectory() || path.relative(base, real(base)) !== '')
    throw Error('暫存目錄已改變')
  const unlink = (entry: string) => retryTransient(() => fs.unlinkSync(entry), '移除暫存檔或連結')
  if (type === 'preview' || type === 'diagnostic') {
    const mods = path.join(base, 'node_modules')
    const st = fs.lstatSync(mods, { throwIfNoEntry: false })
    if (st) {
      if (!st.isSymbolicLink()) throw Error('暫存相依套件連結已改變')
      unlink(mods)
    }
  }
  function empty(folder: string) {
    if (path.relative(folder, real(folder)) !== '' || fs.lstatSync(folder).isSymbolicLink())
      throw Error('暫存子目錄已改變')
    for (const file of fs.readdirSync(folder)) {
      const target = path.join(folder, file)
      const info = fs.lstatSync(target, { throwIfNoEntry: false })
      if (!info) continue
      if (info.isSymbolicLink() || !info.isDirectory()) unlink(target)
      else empty(target)
    }
    retryTransient(() => fs.rmdirSync(folder), '移除暫存目錄')
  }
  empty(base)
}
export function atomic(
  file: string,
  bytes: string | Buffer,
  expected?: string | null,
  ensure?: () => void,
  label = '寫入檔案',
  applied?: () => void,
  stage: string = randomUUID(),
) {
  const dir = path.dirname(file)
  mkdir(dir)
  const tmp = temporary(dir, stage)
  const fd = retryTransient(
    () => fs.openSync(tmp, 'wx', fs.statSync(file, { throwIfNoEntry: false })?.mode ?? 0o600),
    '建立暫存檔',
  )
  let pin: number | undefined
  try {
    try {
      fs.writeFileSync(fd, bytes)
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    // Keep the staged file open across link and unlink on Windows. Closing
    // the last handle between the two can leave the new name readable but
    // intermittently impossible to replace on the first edit (EPERM).
    if (process.platform === 'win32' && expected === null)
      pin = retryTransient(() => fs.openSync(tmp, 'r'), '開啟暫存檔')
    retryTransient(() => {
      ensure?.()
      if (expected !== undefined && version(file) !== expected)
        throw Error('檔案已由外部修改，請重新讀取或比較差異')
      if (expected === null) {
        fs.linkSync(tmp, file)
      } else fs.renameSync(tmp, file)
    }, label)
    applied?.()
    flushDirectory(dir)
  } finally {
    try {
      if (fs.existsSync(tmp)) {
        retryTransient(() => fs.unlinkSync(tmp), '清理暫存檔')
        flushDirectory(dir)
      }
    } finally {
      if (pin !== undefined) fs.closeSync(pin)
    }
  }
}

// proper-lockfile still owns acquisition, expiry, heartbeats and release. Check the
// directory identity between heartbeats as well, including every retry after a busy handle.
function workspaceLock(folder: string, onLoss: (error: Error) => void) {
  const file = folder + '.lock'
  let identity: string | undefined
  let stamp: bigint | undefined
  let expected: Date | undefined
  const inspect = () => {
    const st = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false })
    if (!st) throw Error('工作區鎖已不存在')
    const id = [st.dev, st.ino, st.birthtimeNs].join('/')
    if (!st.isDirectory() || (identity !== undefined && id !== identity)) throw Error('工作區鎖已替換')
    return { id, mtime: st.mtimeNs }
  }
  const ensure = () =>
    retryTransient(() => {
      const st = inspect()
      if (stamp !== undefined && st.mtime !== stamp) throw Error('工作區鎖時間已變更')
    })
  const adapter = {
    ...fs,
    mkdirSync: (p: string) => {
      fs.mkdirSync(p)
      identity = inspect().id
    },
    statSync: (p: string) =>
      retryTransient(() => {
        const stat = fs.statSync(p)
        if (identity !== undefined) {
          const { mtime } = inspect()
          // Keep the library's millisecond timestamp only for the exact native timestamp we wrote.
          if (expected && stamp === mtime) return { mtime: expected }
        }
        return stat
      }),
    utimesSync: (p: string, at: Date, mt: Date) =>
      retryTransient(() => {
        ensure()
        fs.utimesSync(p, at, mt)
        stamp = inspect().mtime
        expected = mt
      }),
    rmdirSync: (p: string) =>
      retryTransient(() => {
        if (identity !== undefined) ensure()
        fs.rmdirSync(p)
      }),
  }
  const release = lockSync(folder, {
    realpath: false,
    stale: 15000,
    update: 4000,
    fs: adapter,
    onCompromised: onLoss,
  })
  return { release, ensure }
}

function workspaceKey(root: string) {
  const canonical = real(root)
  return hash(process.platform === 'win32' ? canonical.toLowerCase() : canonical)
}

// Theme installers run before a profile is attached. They must contend for
// the same local writer lock as an editor using any other profile.
function writerLock(root: string, onLoss: (error: Error) => void) {
  try {
    return workspaceLock(
      path.join(real(os.tmpdir()), 'asterquire-writer-' + workspaceKey(root)),
      onLoss,
    )
  } catch (error) {
    throw storageError(error)
  }
}

export async function withThemeWriter<T>(root: string, run: () => Promise<T>) {
  let lost = false
  const lock = writerLock(root, () => { lost = true })
  try {
    lock.ensure()
    const result = await run()
    if (lost) throw Error('工作區鎖已失效或無法更新')
    lock.ensure()
    return result
  } finally {
    if (!lost) lock.release()
  }
}

export class Store {
  readonly folder: string
  root: string
  private release: () => void
  private closed = false
  private lost = false
  private lockProblem = ''
  private ensure: () => void
  private journal: string
  private recoveryChange = 0
  // An async maintenance scan yields to the UI. Never collect a backup
  // that acquired a new owner while the scan was yielding.
  watchRecovery() {
    const initial = this.recoveryChange
    return () => {
      if (this.lost) throw Error('工作區已關閉')
      this.ensure()
      if (this.recoveryChange !== initial) throw Error('工作區資料已變更，請重新預覽')
    }
  }
  flushLocalDirectory(name: 'history' | 'objects') {
    this.ensure()
    flushDirectory(this.data(name))
  }
  constructor(
    root: string,
    userDir: string,
    private vault?: Vault,
    allowRecovery = true,
  ) {
    this.root = real(root)
    this.folder = path.join(userDir, 'workspaces', workspaceKey(this.root))
    mkdir(this.folder)
    const onLoss = (error: Error) => {
      this.lost = true
      this.lockProblem = error.message.includes('threshold')
        ? '工作區鎖的時間戳記已變更'
        : '工作區鎖已失效或無法更新'
    }
    // The profile guard is kept for older Studios. A second guard is keyed
    // by the real repository path, independent of Electron's user-data-dir.
    let profile: ReturnType<typeof workspaceLock>
    try {
      profile = workspaceLock(this.folder, onLoss)
    } catch (error) {
      throw storageError(error)
    }
    let host: ReturnType<typeof workspaceLock>
    try {
      host = writerLock(this.root, onLoss)
    } catch (error) {
      profile.release()
      throw error
    }
    this.ensure = () => {
      if (this.lost) throw Error(this.lockProblem || '此工作區已關閉')
      try {
        profile.ensure()
        host.ensure()
      } catch (error) {
        // Don't re-acquire a missing lease while another process could be writing.
        if (error instanceof Error && error.message.startsWith('工作區鎖')) onLoss(error)
        throw error
      }
    }
    this.release = () => {
      try {
        profile.release()
      } finally {
        host.release()
      }
    }
    this.journal = path.join(this.folder, 'pending.json')
    try {
      if (!allowRecovery && (fs.existsSync(this.journal) || fs.existsSync(this.data(moveMarker))))
        throw Error('尚有未完成的交易，請透過可信任的工作區進行復原')
      this.recover()
    } catch (error) {
      this.close()
      throw error
    }
  }
  close() {
    if (!this.closed) {
      this.closed = true
      this.lost = true
      try {
        this.release()
      } catch (error) {
        if (
          !(error instanceof Error && error.message.startsWith('工作區鎖')) &&
          !['ERELEASED', 'ENOTACQUIRED'].includes((error as NodeJS.ErrnoException).code || '')
        )
          throw error
      }
    }
  }
  file(name: string) {
    return inside(this.root, name)
  }
  data(name: string) {
    return inside(this.folder, name)
  }
  load<T>(key: string, fallback: T): T {
    const file = this.data(key)
    return fs.existsSync(file) ? JSON.parse(read(file)) : fallback
  }
  save(key: string, value: unknown) {
    if (this.lost) throw Error(this.lockProblem || '此工作區已關閉')
    this.ensure()
    const file = this.data(key)
    const json = JSON.stringify(value)
    if (fs.existsSync(file) && retryTransient(() => read(file), '讀取工作室本機資料') === json) return
    if (['buffers.json', 'copies.json', 'prefs.json'].includes(key)) this.recoveryChange++
    atomic(file, json, undefined, this.ensure, '更新工作室本機資料')
  }
  // The Blog itself remains editable Markdown. This key protects only local
  // recovery objects and never participates in the Blog's reader password flow.
  private localVault() {
    const keyFile = this.data('recovery.key')
    if (!fs.existsSync(keyFile)) atomic(keyFile, randomBytes(32), null, this.ensure)
    const key = fs.readFileSync(keyFile)
    if (key.length !== 32) throw Error('本機復原資料金鑰損壞，請保留設定資料夾')
    const prefix = 'local-' + hash(key).slice(0, 20) + '-'
    return { key, prefix }
  }
  private put(name: string, bytes: Buffer) {
    this.recoveryChange++
    const id = hash(bytes)
    const local = name.startsWith('source/_protected/') ? this.localVault() : undefined
    const file = this.data('objects/' + (local?.prefix ?? '') + id)
    if (!fs.existsSync(file)) {
      let data = bytes
      if (local) {
        const iv = randomBytes(12)
        const cipher = createCipheriv('aes-256-gcm', local.key, iv)
        const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()])
        data = Buffer.concat([iv, cipher.getAuthTag(), encrypted])
      }
      atomic(file, data, undefined, this.ensure, '儲存歷程備份')
    }
    return id
  }
  private get(name: string, id: string) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw Error('未知備份')
    let bytes: Buffer
    if (name.startsWith('source/_protected/')) {
      const local = this.localVault()
      const file = this.data('objects/' + local.prefix + id)
      if (fs.existsSync(file)) {
        const data = fs.readFileSync(file)
        const cipher = createDecipheriv('aes-256-gcm', local.key, data.subarray(0, 12))
        cipher.setAuthTag(data.subarray(12, 28))
        bytes = Buffer.concat([cipher.update(data.subarray(28)), cipher.final()])
      } else {
        // Only older installations made OS-bound snapshots. Do not require
        // safeStorage when opening, saving, or recovering new documents.
        const old = this.data('objects/sealed-' + id)
        if (!fs.existsSync(old)) throw Error('找不到這份本機備份，請核對完整的工作室設定資料夾')
        try {
          if (!this.vault) throw Error()
          bytes = Buffer.from(this.vault.open(read(old)), 'base64')
        } catch {
          throw Error('這份舊版備份需要原裝置的金鑰圈。可繼續編輯目前的 Markdown。')
        }
      }
    } else bytes = fs.readFileSync(this.data('objects/' + id))
    if (hash(bytes) !== id) throw Error('備份損壞，已停止還原')
    return bytes
  }
  private apply(
    file: string,
    before: string | null,
    bytes: Buffer | null,
    applied?: () => void,
    stage?: string,
  ) {
    this.ensure()
    if (bytes === null) {
      retryTransient(() => {
        this.ensure()
        if (version(file) !== before) throw Error('檔案版本不一致')
        fs.unlinkSync(file)
      }, '移除工作區檔案')
      applied?.()
      flushDirectory(path.dirname(file))
    } else atomic(file, bytes, before, this.ensure, '寫入工作區檔案', applied, stage)
  }
  assertSettled() {
    if (this.lost) throw Error(this.lockProblem || '此工作區已關閉')
    this.ensure()
    if (fs.existsSync(this.journal) || fs.existsSync(this.data(moveMarker)))
      throw Error('發現未完成交易，請重新開啟以復原')
  }
  private recover(touched?: Set<string>) {
    if (!fs.existsSync(this.journal)) return
    let record: Journal
    try {
      record = transaction.parse(JSON.parse(read(this.journal)))
    } catch {
      throw Error('未完成交易的紀錄無法讀取，已停止復原。請保留本機工作室資料夾。')
    }
    const seen = new Set<string>()
    const restore: Delta[] = []
    // Validate every participating path and recovery object before the first
    // rollback. A stale editor on the last path must not cause a partial undo.
    for (const item of record.files) {
      const { path: name, before, after } = item
      const key = name.toLowerCase().normalize('NFC')
      if (seen.has(key) || before === after) throw Error('未完成交易紀錄有重複路徑或版本，已停止復原')
      seen.add(key)
      if (touched && !touched.has(name)) continue
      const current = version(this.file(name))
      if (current === before) continue
      if (current !== after) throw Error('復原途中偵測到額外變更，已保留交易備份 ' + name)
      if (before !== null) this.get(name, before)
      restore.push(item)
    }
    // The random stage is reserved in the journal before opening a temp file.
    // Do not glob a workspace for temporary files or clean any legacy guesses.
    if (!touched)
      for (const { path: name, stage } of record.files) {
        if (!stage) continue
        const tmp = temporary(path.dirname(this.file(name)), stage)
        const info = fs.lstatSync(tmp, { throwIfNoEntry: false })
        if (!info) continue
        if (!info.isFile() || info.isSymbolicLink()) throw Error('復原暫存路徑已被替換，已停止復原')
        retryTransient(() => {
          this.ensure()
          fs.unlinkSync(tmp)
          flushDirectory(path.dirname(tmp))
        }, '清理交易暫存檔')
      }
    for (const { path: name, before, after, stage } of restore.reverse()) {
      this.apply(
        this.file(name),
        after,
        before === null ? null : this.get(name, before),
        undefined,
        stage,
      )
    }
    retryTransient(() => {
      this.ensure()
      this.clearMove(record.id)
      fs.unlinkSync(this.journal)
    }, '清理交易紀錄')
    flushDirectory(this.folder)
  }
  private clearMove(id: string) {
    const file = this.data(moveMarker)
    if (!fs.existsSync(file)) return
    if (this.load(moveMarker, '') !== id) throw Error('移動紀錄不符，請保留工作室復原資料')
    this.ensure()
    retryTransient(() => fs.unlinkSync(file), '完成移動紀錄')
    flushDirectory(this.folder)
  }
  // A move is committed by the journal rename, before Workspace has written
  // either copy of the identity ledger. Keep an idempotent receipt until both
  // ledgers and the exact consumed buffer have been reconciled.
  committedMove() {
    if (fs.existsSync(this.journal)) throw Error('發現未完成交易，請重新開啟以復原')
    if (!fs.existsSync(this.data(moveMarker))) return
    const invalid = () => {
      throw Error('移動紀錄損壞，請保留本機工作室資料夾')
    }
    const ref = z.uuid().safeParse(this.load<unknown>(moveMarker, null))
    if (!ref.success) return invalid()
    const id = ref.data
    const tx = transaction.safeParse(this.load<unknown>('history/' + id + '.json', null))
    if (!tx.success || tx.data.id !== id || !tx.data.move) return invalid()
    const { from, to, buffer } = tx.data.move
    const source = tx.data.files.find((f) => f.path === from)
    const target = tx.data.files.find((f) => f.path === to)
    const identity = z.uuid().safeParse(tx.data.ids?.[from])
    if (
      !identity.success ||
      !source?.before ||
      source.after !== null ||
      !target?.after ||
      target.before !== null
    )
      return invalid()
    return {
      from,
      to,
      buffer,
      identity: identity.data,
      before: source.before,
      after: target.after,
      finish: () => this.clearMove(id),
    }
  }
  commit(
    label: string,
    edits: Change[],
    ids?: Record<string, string>,
    move?: z.infer<typeof moveInfo>,
  ) {
    this.assertSettled()
    const unique = new Set<string>()
    const pending: Change[] = []
    const files: Delta[] = []
    for (const edit of edits) {
      const name = edit.path,
        file = this.file(name),
        key = name.toLowerCase().normalize('NFC')
      if (unique.has(key)) throw Error('重複修改同一路徑')
      unique.add(key)
      const prev = fs.existsSync(file) ? fs.readFileSync(file) : null
      const before = prev ? hash(prev) : null,
        after = edit.bytes ? hash(edit.bytes) : null
      if (before !== edit.before) throw Error('檔案已由外部修改，未覆蓋 ' + name)
      if (before === after) continue
      if (prev) {
        this.put(name, prev)
        this.get(name, before!)
      }
      const stage = randomUUID()
      if (fs.lstatSync(temporary(path.dirname(file), stage), { throwIfNoEntry: false }))
        throw Error('無法保留交易暫存檔名')
      files.push({ path: name, before, after, stage })
      pending.push(edit)
    }
    if (!files.length) return
    this.recoveryChange++
    const record: Journal = { id: randomUUID(), time: Date.now(), files, label, ids, move }
    const saved = this.data('history/' + record.id + '.json')
    mkdir(path.dirname(saved))
    this.ensure()
    const touched = new Set<string>()
    atomic(this.journal, JSON.stringify(record), null, this.ensure, '建立交易紀錄')
    try {
      if (move) this.save(moveMarker, record.id)
      for (const [i, edit] of pending.entries())
        this.apply(
          this.file(edit.path),
          edit.before,
          edit.bytes,
          () => touched.add(edit.path),
          files[i].stage,
        )
      for (const { path: name, after } of files) {
        if (version(this.file(name)) !== after) throw Error('完成交易前偵測到外部修改 · ' + name)
      }
      retryTransient(() => {
        this.ensure()
        fs.renameSync(this.journal, saved)
      }, '完成交易紀錄')
    } catch (error) {
      try {
        this.recover(touched)
      } catch (recovery) {
        if (['ENOSPC', 'EDQUOT'].includes((recovery as NodeJS.ErrnoException).code || ''))
          throw Error('磁碟空間不足，交易尚未復原。請先釋放空間，再重新連接工作區。')
        throw recovery
      }
      // An asynchronous retry is safe only after the entire transaction was undone.
      if (error instanceof BusyFile) throw new RolledBackBusyWrite(error.message)
      if (['ENOSPC', 'EDQUOT'].includes((error as NodeJS.ErrnoException).code || ''))
        throw Error('磁碟空間不足 (disk full)，已回復本次寫入。請釋放空間再儲存。')
      throw error
    }
    flushDirectory(path.dirname(saved))
    flushDirectory(this.folder)
    return record.id
  }
  history() {
    const dir = this.data('history')
    return !fs.existsSync(dir)
      ? []
      : fs
          .readdirSync(dir)
          .filter((n) => n.endsWith('.json'))
          .map((n) => JSON.parse(read(this.data('history/' + n))) as Journal)
          .sort((a, b) => b.time - a.time)
  }
  undo(id: string, ids?: Record<string, string>) {
    const tx = this.history().find((t) => t.id === id)
    if (!tx) throw Error('找不到歷史版本')
    this.commit(
      '還原 ' + tx.label,
      tx.files.map((f) => ({
        path: f.path,
        before: f.after,
        bytes: f.before === null ? null : this.get(f.path, f.before),
      })),
      ids,
    )
    return tx.ids || {}
  }
  previous(id: string, name: string) {
    const item = this.history()
      .find((t) => t.id === id)
      ?.files.find((f) => f.path === name)
    if (!item?.before || name === passwd) throw Error('這個版本沒有可顯示的原稿')
    return this.get(name, item.before).toString('utf8')
  }
  backup(name: string, text: string) {
    const id = this.put(name, Buffer.from(text))
    // Object files are reused by content hash. Never point a newer manifest
    // at an existing object that has since been damaged or truncated.
    this.get(name, id)
    return id
  }
  restore(name: string, id: string) {
    return this.get(name, id).toString('utf8')
  }
}
