import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { z } from 'zod'
import { gt } from 'semver'
import { inside, real, hash, withThemeWriter } from './store'
import { inspectTheme } from './contract'
import type { Input } from '../shared/api'

const run = promisify(execFile)
const list = z.array(z.string())
const report = z.object({
  commit: z.string().nullable(),
  from: z.string(),
  to: z.string(),
  added: list,
  changed: list,
  removed: list,
  conflicts: list,
  settings: list,
})
type Plan = z.infer<typeof report>
export type StarterResult = {
  root: string
  version: string
  plan?: Plan
  token?: string
}
function target(root: string) {
  if (!path.isAbsolute(root)) throw Error('請指定完整的資料夾路徑')
  const directory = real(path.dirname(root))
  const dest = inside(directory, path.basename(root))
  if (fs.lstatSync(dest, { throwIfNoEntry: false }))
    throw Error('此路徑已存在，請改用全新的資料夾名稱')
  return dest
}
// Execution is only allowed after a native trust prompt. Inspecting metadata alone
// must never launch the selected project's scripts, install packages or contact Git.
export async function starter(
  input: Input['starter'],
  confirm: (detail: string) => Promise<boolean>,
): Promise<StarterResult> {
  const { action } = input
  const create = action === 'example' || action === 'blank'
  const source = action === 'rollback' ? undefined : inspectTheme(input.source)
  const current = create ? undefined : inspectTheme(input.root)
  const root = current?.root ?? target(input.root)
  const cwd = (create ? source : current)!.root
  const script = inside(cwd, create ? 'scripts/create.mjs' : 'scripts/theme.mjs')
  if (!fs.statSync(script).isFile()) throw Error('缺少相容的主題工具')
  if (
    source &&
    (root === source.root ||
      root.startsWith(source.root + path.sep) ||
      source.root.startsWith(root + path.sep))
  )
    throw Error('網站與主題必須使用不同且互不包含的資料夾')
  if (current && source && gt(current.themeVersion, source.themeVersion))
    throw Error('較舊的版本請使用回退功能')
  const detail = [
    action + ' · ' + root,
    source && 'Theme ' + source.themeVersion + ' · ' + source.root,
    'Node.js · ' + script,
  ]
    .filter(Boolean)
    .join('\n')
  if (!(await confirm(detail))) throw Error('已取消操作')
  async function invoke(args: string[]) {
    try {
      const { stdout } = await run('node', [script, ...args], {
        cwd,
        windowsHide: true,
        maxBuffer: 1_000_000,
        timeout: 120000,
      })
      return JSON.parse(stdout) as unknown
    } catch (error) {
      const stderr = (error as { stderr?: string }).stderr
      throw Error(
        stderr?.trim().slice(-900) || '主題工具失敗。請檢查路徑與目前的檔案，完成核對後再重試。',
      )
    }
  }
  if (create) {
    await invoke([target(root), ...(action === 'blank' ? ['--blank'] : [])])
  } else if (action === 'rollback') {
    await withThemeWriter(root, () => invoke(['rollback']))
  } else {
    const plan = report.parse(await invoke(['plan', source!.root]))
    // The same paths may have different bytes in two local checkouts, especially without Git.
    const files = [...plan.added, ...plan.changed, ...plan.settings]
    const digests = files.map((name) => hash(fs.readFileSync(inside(source!.root, name))))
    const lock = hash(fs.readFileSync(inside(root, 'theme.lock.json')))
    const token = hash(JSON.stringify([root, source!.root, plan, lock, digests]))
    if (action === 'plan') return { root, version: current!.themeVersion, plan, token }
    if (input.token !== token || plan.conflicts.length)
      throw Error('檔案或版本已變動，請先處理衝突並重新預覽')
    await withThemeWriter(root, () => invoke(['apply', source!.root]))
  }
  return { root, version: inspectTheme(root).themeVersion }
}
