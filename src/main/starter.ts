import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { z } from 'zod'
import { gt, gte } from 'semver'
import { reviewTheme } from './theme-review'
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
  compatibility?: ReturnType<typeof reviewTheme>['report']
  token?: string
}
function target(root: string) {
  if (!path.isAbsolute(root)) throw Error('請用「瀏覽」選取新站存放位置，或貼上完整路徑。')
  let directory: string
  try {
    directory = real(path.dirname(root))
    if (!fs.statSync(directory).isDirectory()) throw Error()
  } catch {
    throw Error('找不到新站存放位置。請選擇已存在的上層資料夾，新資料夾名稱另外填寫。')
  }
  let dest: string
  try {
    dest = inside(directory, path.basename(root))
  } catch {
    throw Error('無法使用這個新資料夾名稱。請改用一般名稱，避開系統保留字、特殊符號與連結。')
  }
  if (fs.lstatSync(dest, { throwIfNoEntry: false }))
    throw Error('此路徑已存在。請另取名稱，或在下方連接既有網站。原有檔案未變更。')
  try {
    fs.accessSync(directory, fs.constants.W_OK)
  } catch {
    throw Error('無法寫入新站存放位置，請另選有寫入權限的資料夾。')
  }
  return dest
}

function starterSource(source: string) {
  if (!path.isAbsolute(source)) throw Error('請用「瀏覽」選取主題資料夾，或貼上完整路徑。')
  let folder: string
  try {
    folder = real(source)
    if (!fs.statSync(folder).isDirectory()) throw Error()
  } catch {
    throw Error('找不到主題資料夾。請選取已解壓縮的 Asterquire Theme 根目錄。')
  }
  if (fs.lstatSync(inside(folder, 'theme.lock.json'), { throwIfNoEntry: false }))
    throw Error('這是已建立的網站。請在下方連接它，或改選原始 Asterquire Theme 資料夾來建立新站。')
  if (
    !['theme.files.json', 'scripts/create.mjs', 'package-lock.json'].every((name) =>
      fs.statSync(inside(folder, name), { throwIfNoEntry: false })?.isFile(),
    )
  )
    throw Error(
      '主題資料夾需包含 theme.files.json、scripts/create.mjs 和 package-lock.json。請選擇完整的 Asterquire Theme 根目錄。',
    )
  return folder
}
// Execution is only allowed after a native trust prompt. Inspecting metadata alone
// must never launch the selected project's scripts, install packages or contact Git.
export async function starter(
  input: Input['starter'],
  confirm: (detail: string) => Promise<boolean>,
): Promise<StarterResult> {
  const { action } = input
  const create = action === 'example' || action === 'blank'
  const source =
    action === 'rollback'
      ? undefined
      : inspectTheme(create ? starterSource(input.source) : input.source)
  const current = create ? undefined : inspectTheme(input.root)
  const root = current?.root ?? target(input.root)
  // A 0.1 site's bundled installer rejects 0.2. The trusted 0.2+ checkout can
  // target that site explicitly. Rollback still belongs to the installed site.
  const external = !create && source && gte(source.themeVersion, '0.2.0-beta')
  const cwd = (create || external ? source : current)!.root
  const siteArgs = external ? ['--site', root] : []
  const script = inside(cwd, create ? 'scripts/create.mjs' : 'scripts/theme.mjs')
  if (!fs.statSync(script, { throwIfNoEntry: false })?.isFile()) throw Error('缺少相容的主題工具')
  if (
    source &&
    (root === source.root ||
      root.startsWith(source.root + path.sep) ||
      source.root.startsWith(root + path.sep))
  )
    throw Error('網站與主題不可互相包含。請把新站放在主題資料夾的上一層。')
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
    const plan = report.parse(await invoke(['plan', source!.root, ...siteArgs]))
    const review = reviewTheme(current!, source!, plan)
    // The same paths may have different bytes in two local checkouts, especially without Git.
    const files = [...plan.added, ...plan.changed, ...plan.settings]
    const digests = files.map((name) => hash(fs.readFileSync(inside(source!.root, name))))
    const lock = hash(fs.readFileSync(inside(root, 'theme.lock.json')))
    const token = hash(JSON.stringify([root, source!.root, plan, lock, digests, review.stamp]))
    if (action === 'plan')
      return { root, version: current!.themeVersion, plan, token, compatibility: review.report }
    if (input.token !== token || plan.conflicts.length || review.report.blocked)
      throw Error('檔案或版本已變動，請先處理衝突並重新預覽')
    await withThemeWriter(root, () => invoke(['apply', source!.root, ...siteArgs]))
  }
  return { root, version: inspectTheme(root).themeVersion }
}
