import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { gitEnvironment } from './git-env'
import { activeApp, appEnvironment, appTransport } from './app-session'
import { commitIdentity, githubAccount, unavailable, type Probe } from './startup'
import { hash } from './store'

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
export async function inspectAccess(cwd: string, check = probe) {
  const app = activeApp()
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
      app && args[0] === 'ls-remote' && args.includes('origin')
        ? await appTransport(cwd, args)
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
          .catch((e) => ({
            read: (unavailable(e)
              ? 'offline'
              : /authenticat|permission denied|not found|access denied|could not read username|403|401/i.test(
                    e.stderr || '',
                  )
                ? 'denied'
                : 'unknown') as Read,
            oid: '',
          }))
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
    relation,
    tip: tip.oid,
    gh: account.state,
    account: account.login,
    ...connection,
    ...rights,
    mismatch,
  }
  assertSession()
  return { ...report, fingerprint: hash(JSON.stringify([report, url, push, app?.userId])) }
}

export type Access = Awaited<ReturnType<typeof inspectAccess>>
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
