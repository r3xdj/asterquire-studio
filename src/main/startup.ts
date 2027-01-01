import { activeApp } from './app-session'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import satisfies from 'semver/functions/satisfies'
import { gitEnvironment } from './git-env'
import { atomic, hash } from './store'

const run = promisify(execFile)
export const requiredNode = '>=24.0.0 <25'
export type Probe = (
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  cwd: string,
) => Promise<string>

const probe: Probe = async (command, args, env, cwd) =>
  (
    await run(command, args, { cwd, env, timeout: 6500, windowsHide: true, maxBuffer: 64_000 })
  ).stdout.trim()

export function unavailable(error: unknown) {
  const e = error as { stderr?: string; killed?: boolean; code?: string }
  return (
    !!e.killed ||
    e.code === 'ETIMEDOUT' ||
    /connect(?:ion)? (?:timed out|refused|reset)|network is unreachable|unreachable network|no such host|temporary failure|could not resolve|unable to resolve|failed to connect|error connecting|timeout|context deadline exceeded|HTTP (?:429|50\d)|rate limit|dial tcp/i.test(
      e.stderr || '',
    )
  )
}

export async function githubAccount(cwd: string, check = probe) {
  const account = activeApp()
  if (account) {
    try {
      const user = await account.api('/user')
      if (user.id === account.userId && user.login === account.login)
        return { state: 'verified' as const, login: account.login }
    } catch (e) {
      if (account.authenticated && (e as NodeJS.ErrnoException).code === 'ENETUNREACH')
        return { state: 'unavailable' as const, login: account.login }
    }
    return { state: 'signedOut' as const, login: '' }
  }
  const env = {
    ...gitEnvironment(),
    GH_HOST: 'github.com',
    GH_PROMPT_DISABLED: '1',
    GH_NO_UPDATE_NOTIFIER: '1',
  }
  // The local CLI login is used only to bind offline access to the previously verified account.
  const local = await check('gh', ['config', 'get', 'user', '-h', 'github.com'], env, cwd).catch(
    () => '',
  )
  try {
    const login = await check(
      'gh',
      ['api', 'user', '--hostname', 'github.com', '--jq', '.login'],
      env,
      cwd,
    )
    if (/^[\w-]{1,100}$/.test(login)) return { state: 'verified' as const, login }
  } catch (e) {
    if (unavailable(e)) return { state: 'unavailable' as const, login: local }
  }
  return { state: 'signedOut' as const, login: '' }
}

export async function commitIdentity(cwd: string, global: boolean, check = probe) {
  const env = gitEnvironment()
  const app = activeApp()
  if (app) {
    const ok = !!app.userId && !!app.login
    return { name: ok, email: ok }
  }
  const option = global ? ['--global'] : []
  const [name, email] = await Promise.all(
    ['user.name', 'user.email'].map((key) =>
      check('git', ['config', ...option, '--get', key], env, cwd).catch(() => ''),
    ),
  )
  return {
    name: !!name.trim() && !/[<>\r\n]/.test(name),
    email: /^[^\s<>@]+@[^\s<>@]+$/.test(email),
  }
}

export async function startup(profile: string, systemPath: string, bundled: boolean, check = probe) {
  const env = gitEnvironment()
  const version = (exe: string, args = ['--version'], pathEnv = env) =>
    check(exe, args, pathEnv, profile)
      .then((x) => x.split(/\r?\n/)[0].slice(0, 120))
      .catch(() => '')
  const win = process.platform === 'win32'
  const app = activeApp()
  const node = version('node')
  const [activeNode, systemNode, npm, git, gh, identity, account] = await Promise.all([
    node,
    bundled ? version('node', ['--version'], { ...env, PATH: systemPath }) : node,
    win ? version('cmd.exe', ['/d', '/c', 'npm.cmd --version']) : version('npm'),
    version('git'),
    app ? '' : version('gh'),
    commitIdentity(profile, true, check),
    githubAccount(profile, check),
  ])
  const compatible = satisfies(activeNode, requiredNode)
  const tools = !!(compatible && npm && git && (app || gh) && identity.name && identity.email)
  const marker = path.join(profile, app ? 'setup-app-v1' : 'setup-v1')
  const fingerprint = hash('github.com/' + account.login.toLowerCase() + (app ? '/' + app.userId : ''))
  let cached = false
  try {
    cached = !!account.login && fs.readFileSync(marker, 'utf8') === fingerprint
  } catch {
    /* first launch */
  }
  const offline = account.state === 'unavailable' && cached
  const authenticated = account.state === 'verified' || offline
  let writable = true
  try {
    fs.accessSync(profile, fs.constants.W_OK)
    if (tools && account.state === 'verified' && !cached) atomic(marker, fingerprint)
    if (account.state === 'signedOut' && (gh || app) && fs.existsSync(marker)) fs.unlinkSync(marker)
  } catch {
    writable = false
  }
  return {
    appMode: !!app,
    win,
    mac: process.platform === 'darwin',
    activeNode,
    systemNode,
    bundled,
    compatible,
    requiredNode,
    npm,
    git,
    gh,
    identity,
    auth: account.state,
    authenticated,
    offline,
    writable,
    ready: tools && authenticated && writable,
  }
}
