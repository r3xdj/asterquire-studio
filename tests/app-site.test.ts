import { initializeGit } from '../src/main/environment'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { test, type TestContext } from 'node:test'
import { project, temporary } from './temporary'
import { repositories, connectRepository } from '../src/main/app-repository'
import { appTransport, appEnvironment, setApp, repoName } from '../src/main/app-session'
import { startup, type Probe } from '../src/main/startup'
import type { GithubApp } from '../src/main/github-app'

function sandbox(t: TestContext) {
  const id = 123,
    login = 'u' + randomUUID().slice(0, 8),
    name = login + '/site'
  const secret = randomUUID()
  const info = {
    id,
    full_name: name,
    private: true,
    visibility: 'private',
    permissions: { push: true },
  }
  const install = { id: 1, app_slug: 'asterquire-studio', permissions: { contents: 'write' } }
  const app = {
    enabled: true,
    authenticated: true,
    userId: id,
    login,
    token: async () => secret,
    api: async (endpoint: string) => {
      if (endpoint === '/user') return { id, login }
      if (endpoint === '/repos/' + name) return info
      if (endpoint.startsWith('/user/installations?'))
        return { installations: [install, { ...install, id: 2, suspended_at: 'y' }] }
      if (endpoint.startsWith('/user/installations/1/repositories?'))
        return {
          repositories: [
            info,
            { ...info, private: false },
            { ...info, visibility: 'unknown' },
            { ...info, permissions: {} },
            { ...info, archived: true },
          ],
        }
      throw Error('unexpected endpoint')
    },
  } as unknown as GithubApp
  setApp(app)
  t.after(() => setApp(undefined))
  const dir = temporary(t),
    remote = path.join(dir, 'remote')
  const env = appEnvironment(app)
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', env, windowsHide: true, stdio: 'pipe' }).trim()
  const commit = (root: string) => {
    git(root, 'init', '--template=', '-b', 'main')
    git(root, 'add', '.')
    git(root, 'commit', '-qm', 'initial')
  }
  git(dir, 'init', '--bare', '--template=', '-b', 'main', remote)
  // Replace only the transport after validating the real destination and options.
  const local = async (cwd: string, args: string[]) => {
    const request = await appTransport(cwd, args)
    assert.ok(!JSON.stringify(request.args).includes(secret))
    const options = appEnvironment(app)
    options.GIT_ALLOW_PROTOCOL = 'file'
    options.GIT_CONFIG_COUNT = '6'
    options.GIT_CONFIG_KEY_5 = 'url.' + remote + '.insteadOf'
    options.GIT_CONFIG_VALUE_5 = 'https://github.com/' + name + '.git'
    return { args: request.args, env: options }
  }
  return { dir, login, remote, git, app, info, commit, local, repo: { id, name }, secret }
}

test('initialization confirms the target and rejects a stale lease or parent repository', async (t) => {
  const { git } = sandbox(t)
  const { root } = project(t)
  const child = path.join(root, 'source')
  assert.equal(
    await initializeGit(
      root,
      () => {},
      async () => false,
    ),
    false,
  )
  assert.ok(!fs.existsSync(path.join(root, '.git')))
  let writable = true
  await assert.rejects(
    initializeGit(
      root,
      () => {
        if (!writable) throw Error('changed')
      },
      async () => {
        writable = false
        return true
      },
    ),
  )
  assert.ok(!fs.existsSync(path.join(root, '.git')))
  assert.ok(
    await initializeGit(
      root,
      () => {},
      async () => true,
    ),
  )
  assert.equal(git(root, 'branch', '--show-current'), 'main')
  await assert.rejects(
    initializeGit(
      child,
      () => {},
      async () => true,
    ),
  )
  assert.ok(!fs.existsSync(path.join(child, '.git')))
})

test('App starts without CLI, global identity or SSH and keeps offline verification per account', async (t) => {
  const { dir, login, app } = sandbox(t)
  const probe: Probe = async (cmd) => {
    if (cmd === 'gh') assert.fail('unexpected CLI check')
    return cmd === 'node' ? 'v24.24.0' : 'installed'
  }
  const report = await startup(dir, '', false, probe)
  assert.ok(report.appMode && report.ready && report.identity.name && report.identity.email)
  app.api = async () => {
    throw Object.assign(Error(), { code: 'ENETUNREACH' })
  }
  assert.ok((await startup(dir, '', false, probe)).offline)
  Object.assign(app, { login: login + '2' })
  assert.equal((await startup(dir, '', false, probe)).ready, false)
})

test('only writable private sources are offered and an empty source is linked without uploading', async (t) => {
  const { repo, git, local, remote, info } = sandbox(t)
  const { root } = project(t)
  assert.deepEqual(await repositories(), [repo])
  const link = () => connectRepository(repo, root, 'link', () => {}, local)
  info.private = false
  await assert.rejects(link())
  assert.ok(!fs.existsSync(path.join(root, '.git')))
  info.private = true
  await assert.rejects(
    connectRepository(
      repo,
      root,
      'link',
      () => {
        throw Error('lease lost')
      },
      local,
    ),
  )
  assert.ok(!fs.existsSync(path.join(root, '.git')))
  await link()
  assert.equal(git(root, 'remote', 'get-url', 'origin'), 'https://github.com/' + repo.name + '.git')
  assert.equal(git(remote, 'for-each-ref').length, 0)
  await assert.rejects(link())
})

test('a private download keeps history, uses a fresh folder, and rejects linking a populated remote', async (t) => {
  const { repo, git, remote, commit, local, login } = sandbox(t)
  const site = project(t),
    parent = temporary(t)
  site.put('source/_posts/readme.md', 'sample')
  commit(site.root)
  const head = git(site.root, 'rev-parse', 'HEAD')
  assert.equal(
    git(site.root, 'log', '-1', '--format=%ae'),
    '123+' + login + '@users.noreply.github.com',
  )
  execFileSync('git', ['-C', site.root, 'push', remote, 'main'], {
    env: { ...appEnvironment({ login, userId: 123 } as GithubApp), GIT_ALLOW_PROTOCOL: 'file' },
    windowsHide: true,
    stdio: 'pipe',
  })
  const copy = await connectRepository(repo, parent, 'download', () => {}, local)
  assert.equal(path.dirname(copy), parent)
  assert.equal(git(copy, 'rev-parse', 'HEAD'), head)
  assert.equal(git(copy, 'status', '--porcelain'), '')
  const blank = project(t)
  await assert.rejects(connectRepository(repo, blank.root, 'link', () => {}, local))
  assert.ok(!fs.existsSync(path.join(blank.root, '.git')))
  assert.deepEqual(fs.readdirSync(parent), [path.basename(copy)])
})

test('use exact GitHub HTTPS destination without rewriting local SSH settings or exposing credentials', async (t) => {
  const { repo, app, git, secret, commit } = sandbox(t)
  const { root } = project(t)
  commit(root)
  const origin = 'git@github.com:' + repo.name + '.git'
  git(root, 'remote', 'add', 'origin', origin)
  const args = ['ls-remote', '--refs', 'origin']
  const request = await appTransport(root, args)
  assert.equal(
    execFileSync('git', ['remote', 'get-url', '--push', 'origin'], {
      cwd: root,
      env: request.env,
      windowsHide: true,
      encoding: 'utf8',
    }).trim(),
    'https://github.com/' + repo.name + '.git',
  )
  assert.equal(git(root, 'remote', 'get-url', 'origin'), origin)
  const encoded = Buffer.from('x-access-token:' + secret).toString('base64')
  for (const s of [
    JSON.stringify(request.args),
    JSON.stringify(appEnvironment(app)),
    fs.readFileSync(path.join(root, '.git/config'), 'utf8'),
  ]) {
    assert.ok(!s.includes(secret) && !s.includes(encoded))
  }
  assert.ok(request.env.GIT_CONFIG_VALUE_9?.endsWith(encoded))
  git(root, 'config', 'url.https://example.invalid/.insteadOf', 'https://github.com/')
  await assert.rejects(appTransport(root, args))
  for (const url of [
    'https://github.com.invalid/x/y',
    'file:///tmp/x',
    'git@github.com:a/..',
    'https://github.com/a/b?x',
    'ssh://github.com/a/b',
  ])
    assert.throws(() => repoName(url))
})
