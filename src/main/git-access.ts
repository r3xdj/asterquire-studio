import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { gitEnvironment } from './git-env'
import { activeApp, appEnvironment, appTransport } from './app-session'
import { commitIdentity, githubAccount, unavailable, type Probe } from './startup'
import { hash } from './store'
import { scopeChanged } from './source-sync'

const run = promisify(execFile)
const probe: Probe = async (command, args, env, cwd) =>
  (
    await run(command, args, { env, cwd, windowsHide: true, timeout: 9000, maxBuffer: 1_000_000 })
  ).stdout.trim()

export function githubName(url: string) {
  const repo =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com(?::22)?\/)([\w-]+\/[\w.-]+?)\/?$/i
      .exec(url)?.[1]
      .replace(/\.git$/i, '')
  return repo && !/\/\.{1,2}$/.test(repo) ? repo : undefined
}

export function displayRemote(remote: string) {
  if (
    !/^[a-z]+:\/\//i.test(remote) ||
    /^ssh:\/\/git@github\.com(?::22)?\/[\w-]+\/[\w.-]+\/?$/i.test(remote)
  )
    return remote
  return remote.replace(/([a-z]+:\/\/)[^/\s]*@/gi, '$1').replace(/[?#].*$/s, '')
}

type Rule = 'pr' | 'restricted' | 'none' | 'unknown'
type Write = 'allowed' | 'denied' | 'unknown'
type Read = 'ok' | 'offline' | 'denied' | 'unknown'
export type ReadFailure = 'https' | 'timeout' | 'network' | 'unknown'

// Classify only, never include a transport diagnostic in IPC results. Permission
// denials and missing repositories are not evidence of missing HTTPS credentials.
export function readFailure(error: unknown, cliHttps: boolean): ReadFailure {
  const e = error as { stderr?: string; killed?: boolean; code?: string }
  const message = e.stderr || ''
  if (e.killed || e.code === 'ETIMEDOUT' || /timed out|timeout|deadline exceeded/i.test(message))
    return 'timeout'
  if (unavailable(e) || e.code === 'ENETUNREACH') return 'network'
  if (
    cliHttps &&
    /could not read (?:user(?:name)?|password)|terminal prompts disabled|authentication failed|invalid username or (?:password|token)|(?:http|error:)\s+401\b/i.test(
      message,
    )
  )
    return 'https'
  return 'unknown'
}
type Visibility = 'private' | 'public' | 'unknown'
type Relation = 'unborn' | 'changed' | 'diverged' | 'behind' | 'ahead' | 'equal' | 'unknown'

async function policy(
  repo: string,
  request: (suffix: string) => Promise<any>,
  appMode: boolean,
): Promise<{ write: Write; rule: Rule; visibility: Visibility; repositoryId: string }> {
  const [info, rules, branch] = await Promise.all([
    request(''),
    request('/rules/branches/main?per_page=100'),
    request('/branches/main'),
  ])
  const matched =
    typeof info?.full_name === 'string' && info.full_name.toLowerCase() === repo.toLowerCase()
  const write = !matched
    ? 'unknown'
    : info.archived || info.disabled || info.permissions?.push === false
      ? 'denied'
      : info.permissions?.push === true
        ? 'allowed'
        : 'unknown'
  const types = Array.isArray(rules) ? rules.map((r) => r?.type) : []
  const protection =
    !appMode && branch?.protected && !types.includes('pull_request')
      ? await request('/branches/main/protection')
      : null
  const rule =
    types.includes('pull_request') || protection?.required_pull_request_reviews
      ? 'pr'
      : branch?.protected || types.length
        ? 'restricted'
        : branch?.protected === false && Array.isArray(rules)
          ? 'none'
          : 'unknown'
  const identified = matched && Number.isSafeInteger(info.id) && info.id > 0
  const visibility = !identified
    ? 'unknown'
    : info.visibility === 'private' && info.private === true
      ? 'private'
      : info.visibility === 'public' && info.private === false
        ? 'public'
        : 'unknown'
  return { write, rule, visibility, repositoryId: identified ? String(info.id) : '' }
}

async function transport(
  url: string,
  repo: string | undefined,
  env: NodeJS.ProcessEnv,
  cwd: string,
  check: Probe,
  git: (...args: string[]) => Promise<string>,
) {
  const https = /^https:\/\//i.test(url)
  const ssh = /^(ssh:\/\/|git@)/i.test(url)
  if (repo && https) {
    // Do not call credential fill. An HTTPS helper can select a different account on push.
    const helper = await git('config', '--get-urlmatch', 'credential.helper', url).catch(() => '')
    const viaCli = /(?:^|[\\/! ])gh(?:\.exe)?["']?\s+auth git-credential\s*$/i.test(helper)
    return { kind: 'https', login: '', viaCli }
  }
  if (
    repo &&
    ssh &&
    !env.GIT_SSH &&
    !env.GIT_SSH_COMMAND &&
    !(await git('config', '--get', 'core.sshCommand').catch(() => ''))
  ) {
    // GitHub's SSH greeting is normally on stderr with status 1. Never accept a new key here.
    const args = [
      '-T',
      '-o',
      'BatchMode=yes',
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      'UpdateHostKeys=no',
      '-o',
      'ConnectTimeout=6',
    ]
    if (url.includes(':22/')) args.push('-p', '22')
    const greeting = await check('ssh', [...args, 'git@github.com'], env, cwd).catch((e) =>
      String(e.stderr || ''),
    )
    return {
      kind: 'ssh',
      login: /^Hi ([\w-]+)! You've successfully authenticated,/m.exec(greeting)?.[1] || '',
      viaCli: false,
    }
  }
  return { kind: https ? 'https' : ssh ? 'ssh' : 'other', login: '', viaCli: false }
}

// No fetch, ref update, commit or write probe. The Git transport and gh API are independent.
export async function inspectAccess(cwd: string, check = probe, session?: GhHelper) {
  const app = activeApp()
  const helper = !app && session?.active ? session : undefined
  const login = app?.login,
    userId = app?.userId
  function assertSession() {
    if (activeApp() !== app || app?.login !== login || app?.userId !== userId)
      throw Error('GitHub 登入方式或帳號已變更，請重新核對。')
  }
  const env = {
    ...(app ? appEnvironment(app) : gitEnvironment()),
    LC_ALL: 'C',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_LAZY_FETCH: '1',
    GH_PROMPT_DISABLED: '1',
    GH_HOST: 'github.com',
    GH_NO_UPDATE_NOTIFIER: '1',
    GIT_ASKPASS: '',
    SSH_ASKPASS_REQUIRE: 'never',
    GCM_INTERACTIVE: 'never',
  }
  const git = async (...args: string[]) => {
    const options =
      args[0] !== 'ls-remote'
        ? { args, env }
        : app
          ? await appTransport(cwd, args)
          : helper
            ? await helper.prepare(cwd, args)
            : { args, env }
    assertSession()
    return check(
      'git',
      ['-c', 'core.fsmonitor=false', '-c', 'credential.interactive=false', ...options.args],
      options.env,
      cwd,
    )
  }
  const local = (...args: string[]) => git(...args).catch(() => '')
  const [url, push, head, identity] = await Promise.all([
    local('remote', 'get-url', '--all', 'origin'),
    local('remote', 'get-url', '--push', '--all', 'origin'),
    local('rev-parse', '--verify', 'HEAD'),
    commitIdentity(cwd, false, check),
  ])
  const single = !!url && !/[\r\n]/.test(url)
  assertSession()
  const repo = single ? githubName(url) : undefined
  const same = single && url === push && url === displayRemote(url) && (!app || !!repo)
  if (helper && (!same || helper.remote !== url)) helper.active = false
  const remote = single ? displayRemote(url) : ''
  const request = async (suffix: string) => {
    try {
      if (app) return await app.api('/repos/' + repo + suffix)
      return JSON.parse(
        await check('gh', ['api', 'repos/' + repo + suffix, '--hostname', 'github.com'], env, cwd),
      )
    } catch {
      return null
    }
  }
  const [account, connection, rights, tip] = await Promise.all([
    repo ? githubAccount(cwd, check) : { state: 'unused' as const, login: '' },
    app
      ? { kind: 'https', login: app.login, viaCli: false }
      : helper?.active
        ? { kind: 'https', login: '', viaCli: true }
        : transport(url, repo, env, cwd, check, git),
    repo
      ? policy(repo, request, !!app)
      : {
          write: 'unknown' as const,
          rule: 'unknown' as const,
          visibility: 'unknown' as const,
          repositoryId: '',
        },
    (app ? same : single)
      ? git('ls-remote', '--refs', 'origin', 'refs/heads/main')
          .then((line) => {
            const oid = /^([a-f0-9]{40}|[a-f0-9]{64})\s+refs\/heads\/main$/.exec(line)?.[1] || ''
            if (app && line && !oid) throw Error()
            return { read: 'ok' as Read, oid }
          })
          .catch((e) => {
            const failure = readFailure(e, !app && !!repo && /^https:\/\//i.test(url))
            const read: Read =
              failure === 'network' || failure === 'timeout'
                ? 'offline'
                : failure === 'https' ||
                    /authenticat|permission denied|not found|access denied|could not read username|403|401/i.test(
                      e.stderr || '',
                    )
                  ? 'denied'
                  : 'unknown'
            return { read, oid: '', failure }
          })
      : { read: 'unknown' as Read, oid: '' },
  ])
  let relation: Relation = 'unknown'
  if (tip.read === 'ok') {
    if (!tip.oid) relation = 'unborn'
    else if (tip.oid === head) relation = 'equal'
    else if (head) {
      const base = await local('merge-base', head, tip.oid)
      relation = !base ? 'changed' : base === tip.oid ? 'ahead' : base === head ? 'behind' : 'diverged'
    }
  }
  const mismatch = !!(
    connection.login &&
    account.login &&
    connection.login.toLowerCase() !== account.login.toLowerCase()
  )
  const report = {
    appMode: !!app,
    remote,
    same,
    head,
    commit: identity.name && identity.email,
    read: tip.read,
    ...('failure' in tip && { readFailure: tip.failure }),
    relation,
    tip: tip.oid,
    gh: account.state,
    account: account.login,
    ...connection,
    ...(helper?.active ? { sessionHelper: true } : {}),
    ...rights,
    mismatch,
  }
  assertSession()
  return { ...report, fingerprint: hash(JSON.stringify([report, url, push, app?.userId])) }
}

export type Access = Awaited<ReturnType<typeof inspectAccess>>

export const helperTrialFailed =
  'GitHub CLI 未能試讀遠端。未修改 Git 設定，請檢查網路與 GitHub CLI 登入狀態後再試。'

export type GhHelper = {
  active: boolean
  remote: string
  prepare(cwd: string, args: string[]): Promise<{ args: string[]; env: NodeJS.ProcessEnv }>
}

// Git alone talks to the CLI helper. No credential or config is stored by Studio.
// Every invocation must still belong to the workspace and account that approved it.
export async function useGhHelper(
  root: string,
  expected: string,
  current: () => boolean,
  check = probe,
): Promise<{ report: Access; helper: GhHelper }> {
  const dot = path.join(root, '.git')
  function guard() {
    if (
      !current() ||
      activeApp() ||
      !fs.lstatSync(root).isDirectory() ||
      fs.realpathSync.native(root) !== root ||
      !fs.lstatSync(dot).isDirectory() ||
      fs.lstatSync(path.join(dot, 'commondir'), { throwIfNoEntry: false }) ||
      fs.lstatSync(path.join(dot, 'worktrees'), { throwIfNoEntry: false }) ||
      fs.lstatSync(path.join(dot, 'config.lock'), { throwIfNoEntry: false })
    )
      throw Error(scopeChanged)
    const file = fs.lstatSync(path.join(dot, 'config'))
    if (!file.isFile() || file.nlink !== 1) throw Error(scopeChanged)
    return [file.dev, file.ino, file.size, file.mtimeMs, file.ctimeMs].join(':')
  }
  try {
    const initial = guard()
    const before = await inspectAccess(root, check)
    const { remote, account, repositoryId } = before
    const repo = githubName(remote)
    if (
      before.fingerprint !== expected ||
      !before.same ||
      before.gh !== 'verified' ||
      !account ||
      before.mismatch ||
      before.readFailure !== 'https' ||
      !/^https:\/\/github\.com\//i.test(remote) ||
      !repo ||
      guard() !== initial
    )
      throw Error(scopeChanged)
    const helper: GhHelper = {
      active: true,
      remote,
      async prepare(cwd, args) {
        try {
          if (
            !helper.active ||
            cwd !== root ||
            guard() !== initial ||
            !['ls-remote', 'fetch', 'push'].includes(args[0]) ||
            !args.includes('origin')
          )
            throw Error(scopeChanged)
          const env: NodeJS.ProcessEnv = {
            ...gitEnvironment(),
            GH_HOST: 'github.com',
            GH_PROMPT_DISABLED: '1',
            GH_NO_UPDATE_NOTIFIER: '1',
            GIT_ASKPASS: '',
            SSH_ASKPASS_REQUIRE: 'never',
            GCM_INTERACTIVE: 'never',
            GIT_NO_LAZY_FETCH: '1',
            LC_ALL: 'C',
          }
          for (const name of Object.keys(env))
            if (/^(GIT_TRACE.*|GIT_CURL_VERBOSE|GH_DEBUG)$/i.test(name)) delete env[name]
          const identity = await githubAccount(root, check)
          if (identity.state === 'unavailable')
            throw Object.assign(Error(scopeChanged), { code: 'ENETUNREACH' })
          if (identity.state !== 'verified' || identity.login !== account) throw Error(scopeChanged)
          if (repositoryId) {
            const info = JSON.parse(
              await check('gh', ['api', 'repos/' + repo, '--hostname', 'github.com'], env, root),
            )
            if (
              String(info.id) !== repositoryId ||
              info.full_name?.toLowerCase() !== repo.toLowerCase()
            )
              throw Error(scopeChanged)
          }
          const git = (...params: string[]) => check('git', params, env, root)
          const [folder, directory, raw, url, push, keys] = await Promise.all([
            git('rev-parse', '--show-toplevel'),
            git('rev-parse', '--absolute-git-dir'),
            git('config', '--get-all', 'remote.origin.url'),
            git('remote', 'get-url', '--all', 'origin'),
            git('remote', 'get-url', '--push', '--all', 'origin'),
            git('config', '--local', '--null', '--list', '--name-only', '--no-includes'),
          ])
          if (
            fs.realpathSync.native(folder) !== root ||
            fs.realpathSync.native(directory) !== dot ||
            raw !== remote ||
            url !== remote ||
            push !== remote ||
            !helper.active ||
            guard() !== initial ||
            keys
              .split('\0')
              .some((k) =>
                /^(?:extensions\.worktreeconfig|remote\.origin\.(?:vcs|uploadpack)|trace2\.)/i.test(k),
              )
          )
            throw Error(scopeChanged)
          const key = 'credential.' + remote + '.'
          return {
            args: [
              '-c',
              'credential.interactive=false',
              '-c',
              'credential.helper=',
              '-c',
              key + 'useHttpPath=true',
              '-c',
              key + 'helper=',
              '-c',
              key + 'helper=!gh auth git-credential',
              '-c',
              'http.' + remote + '.followRedirects=false',
              '-c',
              'http.' + remote + '.sslVerify=true',
              ...args,
            ],
            env,
          }
        } catch (error) {
          if (unavailable(error) || (error as NodeJS.ErrnoException).code === 'ENETUNREACH')
            throw Object.assign(Error(scopeChanged), { code: 'ENETUNREACH' })
          helper.active = false
          throw Error(scopeChanged)
        }
      },
    }
    const report = await inspectAccess(root, check, helper)
    if (
      !helper.active ||
      guard() !== initial ||
      !report.same ||
      report.remote !== remote ||
      report.head !== before.head ||
      report.account !== account ||
      report.gh !== 'verified' ||
      report.repositoryId !== repositoryId ||
      report.visibility !== before.visibility
    )
      throw Error(scopeChanged)
    if (report.read !== 'ok' || !report.sessionHelper) throw Error(helperTrialFailed)
    const confirmed = await githubAccount(root, check)
    if (confirmed.state !== 'verified' || confirmed.login !== account || guard() !== initial)
      throw Error(scopeChanged)
    return { report, helper }
  } catch (error) {
    if (error instanceof Error && error.message === helperTrialFailed) throw Error(helperTrialFailed)
    throw Error(scopeChanged)
  }
}
export function requirePushAccess(p: Access, rewrite = false) {
  if (!p.same) throw Error('請核對 origin，抓取與推送必須是同一個不含登入資訊的網址。')
  if (p.appMode) {
    if (p.gh !== 'verified' || !p.account || p.mismatch || !p.repositoryId || p.write !== 'allowed')
      throw Error('GitHub App 帳號或倉庫寫入權限尚未核實，請重新登入並確認已授權此倉庫。')
    if (p.read !== 'ok') throw Error('GitHub App 無法讀取遠端，請檢查網路與倉庫授權。')
  }
  if (p.gh === 'signedOut') throw Error('請執行 gh auth login --hostname github.com 後重試。')
  if (p.gh === 'unavailable' || p.read === 'offline')
    throw Error('連線待驗，提交仍在本機。恢復連線後請重新檢查並確認推送。')
  if (p.read !== 'ok') throw Error('無法讀取遠端。請檢查 Git 的 SSH 金鑰、HTTPS 登入與讀取權限。')
  if (p.mismatch) throw Error('SSH 與 gh 帳號不同。請核對 SSH 金鑰或執行 gh auth switch 後再試。')
  if (p.write === 'denied') throw Error('此 gh 帳號無法寫入倉庫。請切換帳號或聯絡維護者。')
  if (p.rule === 'pr') throw Error('main 需要 Pull Request。請在外部 Git 工具建立分支，再提交 PR。')
  if (!rewrite && ['behind', 'changed', 'diverged'].includes(p.relation))
    throw Error('遠端 main 有新提交。請先查看遠端差異，整合變更後再重新推送。')
}
