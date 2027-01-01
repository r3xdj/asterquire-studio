import fs from 'node:fs'
import path from 'node:path'
import { activeApp } from './app-session'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { real } from './store'
import { inspect } from './contract'
import { gitEnvironment } from './git-env'
import { tool } from './git'
import satisfies from 'semver/functions/satisfies'

const exec = promisify(execFile)
export async function gitLocation(root: string, expected: boolean) {
  const env = { ...gitEnvironment(), GIT_OPTIONAL_LOCKS: '0' }
  try {
    const { stdout } = await exec(
      'git',
      ['-c', 'core.fsmonitor=false', 'rev-parse', '--show-toplevel'],
      { cwd: root, env, windowsHide: true, timeout: 4000 },
    )
    if (real(stdout.trim()) !== root) return 'parent'
    return expected ? 'ready' : 'invalid'
  } catch {
    return expected ? 'invalid' : 'absent'
  }
}
// Never create a nested repository or reinterpret an existing worktree.
export async function initializeGit(
  root: string,
  authorize: () => void,
  confirm: () => Promise<boolean>,
) {
  const check = () => {
    authorize()
    if (real(root) !== root) throw Error('工作區已切換')
    for (let p = root; ; p = path.dirname(p)) {
      if (
        fs.lstatSync(path.join(p, '.git'), { throwIfNoEntry: false }) ||
        (fs.existsSync(path.join(p, 'HEAD')) && fs.existsSync(path.join(p, 'objects')))
      )
        throw Error('已有版本庫，無法初始化 Git。')
      if (path.dirname(p) === p) break
    }
  }
  check()
  if (!(await confirm())) return false
  check()
  await exec('git', ['init', '--template=', '--initial-branch=main'], {
    cwd: root,
    env: gitEnvironment(),
    timeout: 10000,
    windowsHide: true,
  }).catch(() => {
    throw Error('無法初始化 Git，請確認目錄與 Git 版本。')
  })
  return (await gitLocation(root, true)) === 'ready'
}

export async function environment(root: string, trust: boolean) {
  const info = inspect(root)
  const [node, npm, gitVersion, gh] = await Promise.all([
    tool('node'),
    tool('npm'),
    tool('git'),
    activeApp() ? '' : tool('gh'),
  ])
  const gitState = info.gitLinked
    ? 'linked'
    : gitVersion === '未找到'
      ? 'missing'
      : !trust || !info.writable
        ? 'readonly'
        : await gitLocation(info.root, info.git)
  return {
    ...info,
    appMode: !!activeApp(),
    git: gitState === 'ready',
    gitState,
    node,
    npm,
    gh,
    gitVersion,
    nodeMatches: satisfies(node, info.required),
  }
}
