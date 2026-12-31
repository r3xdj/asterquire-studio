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
export async function environment(root: string, trust: boolean) {
  const info = inspect(root)
  const [node, npm, gitVersion, gh] = await Promise.all([
    tool('node'),
    tool('npm'),
    tool('git'),
    tool('gh'),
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
    git: gitState === 'ready',
    gitState,
    node,
    npm,
    gh,
    gitVersion,
    nodeMatches: satisfies(node, info.required),
  }
}
