import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomInt, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { appTransport, setApp } from '../src/main/app-session'
import { monitorMain } from '../src/main/deployment'
import { inspectAccess, requirePushAccess } from '../src/main/git-access'
import { verify, withStateRepo } from '../src/main/state-repo'
import { temporary } from './temporary'

function scenario(t: TestContext) {
  const dir = temporary(t)
  const previous = process.env
  process.env = {
    ...Object.fromEntries(
      Object.entries(previous).filter(([name]) => !/^(?:GH_|GIT_|GITHUB_|SSH_|GCM_)/i.test(name)),
    ),
    HOME: dir,
    USERPROFILE: dir,
    GIT_ALLOW_PROTOCOL: 'file',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(dir, 'empty'),
    GIT_TERMINAL_PROMPT: '0',
  }
  t.after(() => {
    setApp(undefined)
    process.env = previous
  })
  const git = (cwd: string, args: string[], env = process.env) =>
    execFileSync('git', args, { cwd, env, encoding: 'utf8', windowsHide: true, stdio: 'pipe' }).trim()
  const login = randomUUID(),
    userId = randomInt(1, 1000000),
    repo = login + '/' + randomUUID()
  const url = 'https://github.com/' + repo + '.git',
    token = randomUUID(),
    node_id = randomUUID()
  const sha = randomUUID().replaceAll('-', '') + randomUUID().slice(0, 8)
  const calls: string[] = []
  const response = {
    user: { id: userId, login },
    repo: {
      full_name: repo,
      private: true,
      visibility: 'private',
      node_id: node_id as string,
      id: randomInt(1, 1000000),
      permissions: { admin: true, push: true as boolean | undefined },
      archived: false,
    },
    branch: { protected: false },
    rules: [] as { type: string }[],
    tip: { object: { sha } },
    fail: false,
  }
  const app = {
    enabled: true,
    authenticated: true,
    login,
    userId,
    token: async () => token,
    async api(endpoint: string) {
      calls.push(endpoint)
      if (response.fail) throw Object.assign(Error(token), { stderr: token })
      if (endpoint === '/user') return response.user
      const prefix = '/repos/' + repo
      if (endpoint === prefix) return response.repo
      if (endpoint === prefix + '/branches/main') return response.branch
      if (endpoint === prefix + '/rules/branches/main?per_page=100') return response.rules
      if (endpoint === prefix + '/git/ref/heads/main') return response.tip
      throw Error('Unexpected request')
    },
  }
  setApp(app as unknown as Parameters<typeof setApp>[0])
  return { dir, git, login, repo, url, node_id, token, sha, calls, response, app }
}
test('App access resolves SSH-shaped origin via HTTPS, keeps CLI and SSH idle, and requires verified write access', async (t) => {
  const { dir, git, login, repo, url, token, sha, calls, response } = scenario(t)
  git(dir, ['init', '-q', '--initial-branch=main', '--template='])
  const ssh = 'git@github.com:' + repo + '.git'
  git(dir, ['remote', 'add', 'origin', ssh])
  let refused = false
  const commands = new Set<string>()
  const report = () =>
    inspectAccess(dir, async (exe, args, env, cwd) => {
      commands.add(exe)
      if (exe !== 'git') throw Error('Unexpected tool')
      if (args.includes('ls-remote')) {
        // Resolve the effective URL in Git without opening a network connection.
        assert.equal(git(cwd, ['remote', 'get-url', 'origin'], env), url)
        assert.equal(env.GIT_ALLOW_PROTOCOL, 'https')
        if (refused) throw { stderr: 'permission denied ' + token }
        return sha + '\trefs/heads/main'
      }
      if (args.includes('rev-parse')) return sha
      if (!args.includes('get-url')) throw Error('Unexpected probe')
      return git(cwd, args, env)
    })
  const result = await report()
  assert.equal(result.appMode, true)
  assert.equal(result.kind, 'https')
  assert.equal(result.remote, ssh)
  assert.equal(result.account, login)
  assert.equal(result.repositoryId, String(response.repo.id))
  assert.equal(result.read, 'ok')
  assert.equal(result.relation, 'equal')
  assert.equal(result.commit, true)
  assert.equal(result.rule, 'none')
  requirePushAccess(result)
  assert.equal(git(dir, ['remote', 'get-url', 'origin']), ssh)
  response.branch.protected = true
  assert.equal((await report()).rule, 'restricted')
  response.rules = [{ type: 'pull_request' }]
  const pr = await report()
  assert.equal(pr.rule, 'pr')
  assert.throws(() => requirePushAccess(pr))
  response.rules = []
  response.branch.protected = false
  for (const write of [false, undefined]) {
    response.repo.permissions.push = write
    const denied = await report()
    assert.throws(() => requirePushAccess(denied))
    assert.throws(() => requirePushAccess(denied, true))
  }
  response.repo.permissions.push = true
  response.user.login = randomUUID()
  const stale = await report()
  assert.equal(stale.gh, 'signedOut')
  assert.throws(() => requirePushAccess(stale))
  response.user.login = login
  refused = true
  const denied = await report()
  assert.equal(denied.read, 'denied')
  assert.throws(() => requirePushAccess(denied))
  assert.ok(!JSON.stringify(denied).includes(token))
  assert.deepEqual([...commands], ['git'])
  assert.ok(calls.every((path) => !path.includes('/protection')))
})
test('a private admin settings repository uses its GraphQL node ID and rejects ownership or visibility changes', async (t) => {
  const { dir, repo, url, node_id, token, app, response } = scenario(t)
  const remote = await verify(repo)
  assert.deepEqual(remote, { id: node_id, url })
  const original = response.repo
  for (const override of [
    { full_name: randomUUID() + '/' + randomUUID() },
    { node_id: '' },
    { visibility: 'public' },
    { private: false },
    { permissions: { admin: false, push: true } },
    { archived: true },
  ]) {
    response.repo = { ...original, ...override }
    await assert.rejects(verify(repo))
  }
  response.repo = { ...original, node_id: randomUUID() }
  assert.notEqual((await verify(repo)).id, remote.id)
  response.fail = true
  await assert.rejects(verify(repo), (e) => e instanceof Error && !e.message.includes(token))
  app.userId++
  await assert.rejects(withStateRepo(dir, remote, async () => {}))
  setApp(undefined)
  await assert.rejects(withStateRepo(dir, remote, async () => {}))
  assert.equal(fs.readdirSync(dir).length, 0)
})
test('settings transport verifies HTTPS for each command, then exchanges synthetic preferences only with a local bare repository', async (t) => {
  const { dir, repo, git, url, token } = scenario(t)
  const remote = await verify(repo)
  const bare = path.join(dir, randomUUID())
  git(dir, ['init', '--bare', '-q', '--initial-branch=main', '--template=', bare])
  const steps = new Set<string>()
  const isolated: typeof appTransport = async (cwd, args) => {
    steps.add(args[0])
    const options = await appTransport(cwd, args)
    assert.equal(git(cwd, ['remote', 'get-url', 'origin'], options.env), url)
    assert.equal(options.env.GIT_ALLOW_PROTOCOL, 'https')
    assert.ok(!args.join(' ').includes(token))
    // Drop the App environment entirely. The only allowed test transport is file://.
    return {
      args: args.map((x) => (x === 'origin' ? bare : x)),
      env: { ...process.env, GIT_ALLOW_PROTOCOL: 'file' },
    }
  }
  const workspace = randomUUID()
  const settings = { settings: { font: 17 } }
  const head = await withStateRepo(dir, remote, (r) => r.push(workspace, settings), isolated)
  await withStateRepo(
    dir,
    remote,
    async (r) => {
      assert.equal(r.head, head)
      assert.equal(r.workspace, workspace)
      assert.deepEqual(r.data, settings)
    },
    isolated,
  )
  assert.deepEqual(steps, new Set(['ls-remote', 'fetch', 'push']))
  assert.equal(git(bare, ['log', '-1', '--format=%an']), 'Asterquire Studio')
  await assert.rejects(
    withStateRepo(
      dir,
      remote,
      async () => {},
      async () => {
        throw { stderr: token }
      },
    ),
    (e) => e instanceof Error && !e.message.includes(token),
  )
  assert.deepEqual(fs.readdirSync(dir), [path.basename(bare)])
})
test('minimal App access reports the main revision without requesting Actions, Checks or gh', async (t) => {
  const { repo, sha, calls, token, response } = scenario(t)
  let fallback = false
  const monitor = () =>
    monitorMain(repo, async () => {
      fallback = true
      throw Error()
    })
  const result = await monitor()
  assert.equal(result.appMode, true)
  assert.equal(result.sha, sha)
  assert.equal(result.actions, null)
  assert.equal(result.pages, null)
  assert.deepEqual(calls, ['/repos/' + repo + '/git/ref/heads/main'])
  response.fail = true
  await assert.rejects(monitor(), (e) => e instanceof Error && !e.message.includes(token))
  assert.equal(fallback, false)
})
