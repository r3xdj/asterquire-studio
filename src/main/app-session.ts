import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { GithubApp } from './github-app'

const emptyConfig = process.platform === 'win32' ? 'NUL' : os.devNull
const exec = promisify(execFile)
let current: GithubApp | undefined
export function setApp(value: GithubApp | undefined) {
  current = value
}
export function activeApp() {
  return current?.enabled ? current : undefined
}

export function appEnvironment(account: GithubApp): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!/^(?:GIT_|GH_|GITHUB_|SSH_|GCM_|CURL_|EMAIL$|SSL_CERT_|EDITOR$|VISUAL$)/i.test(k)) env[k] = v
  }
  const login = account.login
  const email = account.userId + '+' + login + '@users.noreply.github.com'
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: emptyConfig,
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: 'https',
    GIT_CONFIG_COUNT: '5',
    GIT_CONFIG_KEY_0: 'core.hooksPath',
    GIT_CONFIG_VALUE_0: emptyConfig,
    GIT_CONFIG_KEY_1: 'core.fsmonitor',
    GIT_CONFIG_VALUE_1: 'false',
    GIT_CONFIG_KEY_2: 'commit.gpgSign',
    GIT_CONFIG_VALUE_2: 'false',
    GIT_CONFIG_KEY_3: 'credential.helper',
    GIT_CONFIG_VALUE_3: '',
    GIT_CONFIG_KEY_4: 'credential.interactive',
    GIT_CONFIG_VALUE_4: 'false',
    GIT_AUTHOR_NAME: login,
    GIT_COMMITTER_NAME: login,
    GIT_AUTHOR_EMAIL: email,
    GIT_COMMITTER_EMAIL: email,
  }
}

export const invalidOrigin = 'GitHub App 只接受單一 github.com 來源，請檢查 origin 和 Git 設定。'
export const appDenied = '請重新登入 GitHub App，並確認已授權這個倉庫。'
export function repoName(url: string) {
  const name =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com(?::22)?\/)([\w-]+\/[\w.-]+?)\/?$/i
      .exec(url)?.[1]
      .replace(/\.git$/i, '')
  if (!name || /\/\.{0,2}$/.test(name)) throw Error(invalidOrigin)
  return name
}

// No user-level config, inherited traces or credentials. Only attach authentication to the
// selected HTTPS destination, for the lifetime of this one network command.
export async function appTransport(cwd: string, args: string[]) {
  const account = activeApp()
  if (!account?.login || !account.userId) throw Error(appDenied)
  if (!['ls-remote', 'fetch', 'push'].includes(args[0]) || !args.includes('origin'))
    throw Error(invalidOrigin)
  const env = appEnvironment(account)
  const git = async (...params: string[]) =>
    (
      await exec('git', params, {
        cwd,
        env,
        timeout: 6000,
        windowsHide: true,
        maxBuffer: 256_000,
      })
    ).stdout.trimEnd()
  const dot = path.join(cwd, '.git')
  if (!fs.lstatSync(dot).isDirectory() || !fs.lstatSync(path.join(dot, 'config')).isFile())
    throw Error(invalidOrigin)
  const [url, push, options] = await Promise.all([
    git('remote', 'get-url', '--all', 'origin'),
    git('remote', 'get-url', '--push', '--all', 'origin'),
    git('config', '--local', '--name-only', '--list', '--null', '--no-includes'),
  ]).catch(() => {
    throw Error(invalidOrigin)
  })
  const repo = repoName(url)
  if (
    push !== url ||
    /[\r\n]/.test(url) ||
    options
      .split('\0')
      .some((key) =>
        /^(?:url\.|http\.|https\.|credential\.|gpg\.|push\.gpgsign|include(?:if)?\.|protocol\.|trace2\.|extensions\.worktreeconfig|core\.(?:sshcommand|gitproxy|alternateRefsCommand)|remote\.origin\.(?!url$|fetch$)|fetch\.recursesubmodules|push\.recursesubmodules)/i.test(
          key,
        ),
      )
  )
    throw Error(invalidOrigin)
  const target = 'https://github.com/' + repo + '.git'
  const token = await account.token()
  if (account !== activeApp() || !token || account.login !== env.GIT_AUTHOR_NAME) throw Error(appDenied)
  const basic = Buffer.from('x-access-token:' + token).toString('base64')
  Object.assign(env, {
    GIT_CONFIG_COUNT: '10',
    GIT_CONFIG_KEY_5: 'http.followRedirects',
    GIT_CONFIG_VALUE_5: 'false',
    GIT_CONFIG_KEY_6: 'http.sslVerify',
    GIT_CONFIG_VALUE_6: 'true',
    GIT_CONFIG_KEY_7: 'maintenance.auto',
    GIT_CONFIG_VALUE_7: 'false',
    GIT_CONFIG_KEY_8: 'submodule.recurse',
    GIT_CONFIG_VALUE_8: 'false',
    GIT_CONFIG_KEY_9: 'http.' + target + '.extraHeader',
    GIT_CONFIG_VALUE_9: 'Authorization: Basic ' + basic,
  })
  // Preserve Git's normal refspec and tracking behaviour without editing an SSH origin.
  if (target !== url) {
    env.GIT_CONFIG_COUNT = '11'
    env.GIT_CONFIG_KEY_10 = 'url.' + target + '.insteadOf'
    env.GIT_CONFIG_VALUE_10 = url
  }
  return { args, env }
}
