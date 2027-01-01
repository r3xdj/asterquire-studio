import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import { activeApp, appDenied, appEnvironment, appTransport, repoName } from './app-session'
import { discardTemporary, real } from './store'
import { gitLocation, initializeGit } from './environment'
import { inspectTheme } from './contract'

const run = promisify(execFile)
export type Repository = { name: string; id: number }
const repoUrl = (name: string) => 'https://github.com/' + name + '.git'
function writable(repo: any) {
  return (
    repo?.private === true &&
    repo.visibility === 'private' &&
    Number.isSafeInteger(repo.id) &&
    repo.id > 0 &&
    !repo.archived &&
    !repo.disabled &&
    repo.permissions?.push === true &&
    typeof repo.full_name === 'string' &&
    repoName(repoUrl(repo.full_name)) === repo.full_name
  )
}

export async function repositories() {
  const app = activeApp()
  if (!app) throw Error(appDenied)
  async function pages(endpoint: string, key: string) {
    const rows = []
    for (let i = 1; i <= 100; i++) {
      const data = await app!.api(endpoint + '?per_page=100&page=' + i)
      if (!Array.isArray(data?.[key])) throw Error(appDenied)
      rows.push(...data[key])
      if (rows.length >= data.total_count || data[key].length < 100) break
    }
    return rows
  }
  const repos: Repository[] = []
  for (const install of await pages('/user/installations', 'installations')) {
    if (
      install.suspended_at ||
      !Number.isSafeInteger(install.id) ||
      install.id <= 0 ||
      install.app_slug !== 'asterquire-studio' ||
      install.permissions?.contents !== 'write'
    )
      continue
    for (const r of await pages(
      '/user/installations/' + install.id + '/repositories',
      'repositories',
    )) {
      if (writable(r)) repos.push({ name: r.full_name, id: r.id })
    }
  }
  return repos.sort((a, b) => a.name.localeCompare(b.name))
}

const emptyRequired = '請選擇空白的私人倉庫，已有內容的站點請在連接頁下載。'
const localConflict = '已有遠端、工作樹不在 main 或位於其他 Git 倉庫，已停止連接。'
const incompatible = '請選擇含 Asterquire Theme 的 main 分支，且不得包含連結或子模組。'
const notConnected = 'GitHub App 連接失敗，請檢查私人庫權限、網路和本機資料夾。'

export async function connectRepository(
  repo: Repository,
  directory: string,
  mode: 'download' | 'link',
  authorize: () => void,
  transport = appTransport,
) {
  const app = activeApp()
  const user = app?.userId
  if (!app || !user || !repo.name || repoName(repoUrl(repo.name)) !== repo.name) throw Error(appDenied)
  const verify = async () => {
    const current = await app.api('/repos/' + repo.name)
    if (
      !writable(current) ||
      current.id !== repo.id ||
      current.full_name !== repo.name ||
      activeApp() !== app ||
      app.userId !== user
    )
      throw Error(appDenied)
    authorize()
  }
  const parent = real(directory)
  const url = repoUrl(repo.name)
  const git = async (cwd: string, ...args: string[]) => {
    const request = ['fetch', 'ls-remote'].includes(args[0])
      ? await transport(cwd, args)
      : { args, env: appEnvironment(app) }
    try {
      return (
        await run('git', request.args, {
          cwd,
          env: request.env,
          windowsHide: true,
          timeout: 180_000,
          maxBuffer: 16_000_000,
        })
      ).stdout.trim()
    } catch {
      throw Error(notConnected)
    }
  }
  await verify()
  if (mode === 'download' && (await gitLocation(parent, false)) !== 'absent') throw Error(localConflict)
  const dir = fs.mkdtempSync(path.join(parent, 'Asterquire-'))
  let keep = false
  try {
    await git(dir, 'init', '--initial-branch=main', '--template=')
    await git(dir, 'remote', 'add', 'origin', url)
    const heads = await git(dir, 'ls-remote', '--refs', 'origin')
    if (mode === 'download') {
      if (!/^[a-f0-9]{40}\s+refs\/heads\/main$/m.test(heads)) throw Error(incompatible)
      await git(
        dir,
        'fetch',
        '--no-recurse-submodules',
        '--no-tags',
        'origin',
        'refs/heads/main:refs/remotes/origin/main',
      )
      const tree = await git(dir, 'ls-tree', '-rz', 'origin/main')
      if (tree.split('\0').some((row) => row && !/^100(?:644|755) blob /.test(row)))
        throw Error(incompatible)
      await git(dir, 'checkout', '--no-recurse-submodules', '-b', 'main', '--track', 'origin/main')
      try {
        inspectTheme(dir)
      } catch {
        throw Error(incompatible)
      }
      await verify()
      keep = true
      return dir
    }
    if (heads) throw Error(emptyRequired)
    await verify()
    const exists = !!fs.lstatSync(path.join(parent, '.git'), { throwIfNoEntry: false })
    const location = await gitLocation(parent, exists)
    if (location === 'absent' && !exists) {
      authorize()
      if (!(await initializeGit(parent, authorize, async () => true))) throw Error(localConflict)
    } else if (location !== 'ready') throw Error(localConflict)
    if (
      (await git(parent, 'remote')) ||
      (await git(parent, 'symbolic-ref', 'HEAD')) !== 'refs/heads/main'
    )
      throw Error(localConflict)
    authorize()
    await git(parent, 'remote', 'add', 'origin', url)
    return parent
  } finally {
    if (!keep) discardTemporary(parent, dir, 'Asterquire')
  }
}
