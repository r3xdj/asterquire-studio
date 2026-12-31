import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { z } from 'zod'
import { discardTemporary } from './store'
import type { Workspace } from './workspace'
import type { Patch } from '../shared/model'

const positive = z.number().int().positive()
const schema = z.object({
  checked: positive,
  generated: z.boolean(),
  total: z.number().int().nonnegative(),
  issues: z
    .array(
      z.object({
        path: z.string(),
        level: positive.max(3),
        code: z.string(),
        message: z.string().max(1200),
        line: positive,
        column: positive,
        lastLine: positive,
        lastColumn: positive,
      }),
    )
    .max(500),
})
export type Report = z.infer<typeof schema>
function run(dir: string, signal: AbortSignal): Promise<Report> {
  const script = __dirname.endsWith('app.asar')
    ? path.join(process.resourcesPath, 'astro-tools', 'astro-check.cjs')
    : path.resolve(
        __dirname,
        path.basename(__dirname) === 'tests' ? '../../scripts' : '../scripts',
        'astro-check.cjs',
      )
  return new Promise((resolve, reject) => {
    const env = { ...process.env }
    delete env.NODE_OPTIONS
    delete env.NODE_PATH
    const check = spawn('node', [script], {
      env,
      cwd: dir,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    let data: unknown,
      timeout = false
    const stop = () => {
      check.kill()
    }
    const timer = setTimeout(() => {
      timeout = true
      stop()
    }, 120000)
    signal.addEventListener('abort', stop, { once: true })
    check.once('message', (msg) => {
      data = msg
    })
    check.once('error', () => {
      /* close follows spawn failure */
    })
    check.once('close', (status) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      if (signal.aborted || timeout) return reject(Error(timeout ? '語意檢查逾時' : '已取消語意檢查'))
      const parsed = schema.safeParse(data)
      if (status !== 0 || !parsed.success)
        return reject(Error('Astro 語意檢查失敗，請確認 Node 24、專案相依套件和 tsconfig 的檔案範圍'))
      resolve(parsed.data)
    })
  })
}
export async function diagnose(w: Workspace, patches: Patch[], signal: AbortSignal) {
  w.authorize()
  signal.throwIfAborted()
  const edits = w.sourceEdits(patches)
  const folder = w.store.folder
  const dir = fs.mkdtempSync(path.join(folder, 'diagnostic-'))
  const files = new Map<string, string>()
  try {
    const mods = path.join(w.root, 'node_modules')
    const st = fs.lstatSync(mods, { throwIfNoEntry: false })
    if (st) {
      if (st.isSymbolicLink() || !st.isDirectory()) throw Error('無法使用連結的 node_modules')
      fs.symlinkSync(
        mods,
        path.join(dir, 'node_modules'),
        process.platform === 'win32' ? 'junction' : 'dir',
      )
    }
    for (const e of w.list()) {
      if (e.kind !== 'code' || e.path.startsWith('source/')) continue
      const doc = w.open(e.path)
      if (doc.version !== e.version) throw Error('原始碼已變更，請重新讀取')
      const target = path.join(dir, e.path)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, edits.get(e.path) ?? doc.raw, { flag: 'wx' })
      files.set(e.path, e.version)
    }
    const report = await run(dir, signal)
    for (const [file, v] of files)
      if (w.open(file).version !== v) throw Error('檢查期間原始碼已變更，請重新檢查')
    report.issues = report.issues.filter((row) => files.has(row.path))
    return report
  } finally {
    discardTemporary(folder, dir, 'diagnostic')
  }
}
