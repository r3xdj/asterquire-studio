import { test, type TestContext } from 'node:test'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { type Probe } from '../src/main/startup'
import { appTransport, setApp } from '../src/main/app-session'
import { inspectAccess, helperTrialFailed, useGhHelper, type GhHelper } from '../src/main/git-access'
import { hash } from '../src/main/store'
import { temporary, word } from './temporary'

function workspace(t: TestContext) {
  const home = temporary(t)
  const root = path.join(home, word())
  const global = path.join(home, 'config')
  const previous = process.env
  process.env = {
    ...Object.fromEntries(
      Object.entries(previous).filter(([key]) => !/^(?:GH_|GIT_|GITHUB_|SSH_|GCM_)/i.test(key)),
    ),
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: home,
    GH_CONFIG_DIR: home,
    GIT_ALLOW_PROTOCOL: '',
    GIT_CONFIG_GLOBAL: global,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
  }
  t.after(() => {
    setApp(undefined)
    process.env = previous
  })
  fs.writeFileSync(
    global,
    '[user]\nname = ' + word() + '\nemail = ' + randomUUID() + '@example.invalid\n',
  )
  const local = (cwd: string, args: string[], env = process.env, input?: string) =>
    execFileSync('git', args, {
      cwd,
      env,
      input,
      encoding: 'utf8',
      windowsHide: true,
      stdio: 'pipe',
      timeout: 20000,
    }).trim()
  const git = (...args: string[]) => local(root, args)
  const login = randomUUID(),
    repo = login + '/' + randomUUID()
  const url = 'https://github.com/' + repo + '.git'
  local(home, ['init', '--template=', '-b', 'main', root])
  git('remote', 'add', 'origin', url)
  const state = {
    login: login as string,
    trial: true,
    repoId: 1,
    calls: 0,
    current: true,
    afterTrial: () => {},
  }
  const check: Probe = async (exe, args, env, cwd) => {
    assert.equal(cwd, root)
    if (exe === 'gh') {
      if (args[0] === 'config' || args[1] === 'user') return state.login
      return JSON.stringify({ full_name: repo, id: state.repoId, private: true, visibility: 'private' })
    }
    if (exe !== 'git') throw Error('Unexpected tool')
    if (!args.includes('ls-remote')) return local(cwd, args, env)
    const key = 'credential.' + url + '.helper='
    const trial = args.includes(key + '!gh auth git-credential')
    if (trial) {
      state.calls++
      assert.ok(args.includes('credential.helper=') && args.includes(key))
      assert.equal(env.GIT_TERMINAL_PROMPT, '0')
      assert.throws(() => git('config', '--local', '--get-all', 'credential.https://github.com.helper'))
      state.afterTrial()
    }
    if (trial && state.trial) return hash(login) + '\trefs/heads/main'
    throw { stderr: 'fatal: could not read Username for HTTPS' }
  }
  const fix = (expected: string) => useGhHelper(root, expected, () => state.current, check)
  const inspect = (helper?: GhHelper) => inspectAccess(root, check, helper)
  const config = () => fs.readFileSync(path.join(root, '.git', 'config'))
  return { root, home, global, git, local, login, url, state, fix, inspect, config }
}

test('a successful CLI trial is scoped to this open workspace and never writes Git settings', async (t) => {
  const { root, home, global, git, local, fix, inspect, state, config, url } = workspace(t)
  fs.appendFileSync(global, '[credential]\nhelper = store\n')
  git('config', '--local', 'credential.helper', word())
  const original = config()
  const other = path.join(home, word())
  local(home, ['init', '--template=', '-b', 'main', other])
  const otherPath = path.join(other, '.git', 'config')
  const otherBefore = fs.readFileSync(otherPath),
    userBefore = fs.readFileSync(global)
  const before = await inspect()
  assert.equal(before.readFailure, 'https')
  const { report: after, helper } = await fix(before.fingerprint)
  assert.equal(after.read, 'ok')
  assert.equal(after.viaCli, true)
  assert.equal(after.sessionHelper, true)
  assert.equal(state.calls, 1)
  assert.equal((await inspect(helper)).fingerprint, after.fingerprint)
  assert.equal((await inspect()).readFailure, 'https')
  for (const verb of ['fetch', 'push', 'ls-remote']) {
    const { args } = await helper.prepare(root, [verb, 'origin'])
    const scoped = 'credential.' + url + '.helper='
    assert.ok(args.indexOf('credential.helper=') >= 0)
    assert.ok(args.indexOf(scoped) > args.indexOf('credential.helper='))
    assert.ok(args.indexOf(scoped + '!gh auth git-credential') > args.indexOf(scoped))
    assert.deepEqual(args.slice(-2), [verb, 'origin'])
    assert.equal(
      local(root, [...args.slice(0, -2), 'config', '--get-urlmatch', 'credential.helper', url]),
      '!gh auth git-credential',
    )
    assert.notEqual(
      local(root, [
        ...args.slice(0, -2),
        'config',
        '--get-urlmatch',
        'credential.helper',
        url + '-other',
      ]),
      '!gh auth git-credential',
    )
  }
  state.current = false
  await assert.rejects(helper.prepare(root, ['fetch', 'origin']))
  assert.equal(helper.active, false)
  assert.deepEqual(config(), original)
  assert.deepEqual(fs.readFileSync(global), userBefore)
  assert.deepEqual(fs.readFileSync(otherPath), otherBefore)
})

test('failed trial, stale approval, linked worktree, lost lock or account change do not edit config', async (t) => {
  const { root, state, fix, inspect, config } = workspace(t)
  const saved = config(),
    expected = (await inspect()).fingerprint
  await assert.rejects(fix(hash(randomUUID())))
  const shared = path.join(root, '.git', 'worktrees')
  fs.mkdirSync(shared)
  await assert.rejects(fix(expected))
  fs.rmdirSync(shared)
  assert.equal(state.calls, 0)
  state.trial = false
  await assert.rejects(fix(expected), { message: helperTrialFailed })
  state.trial = true
  state.afterTrial = () => {
    state.login = randomUUID()
  }
  await assert.rejects(fix(expected))
  state.afterTrial = () => {
    state.current = false
  }
  await assert.rejects(fix((await inspect()).fingerprint))
  assert.deepEqual(config(), saved)
})

test('a changed account, repository, command or transport cannot inherit an approval', async (t) => {
  const { root, login, git, state, fix, inspect } = workspace(t)
  const grant = async () => (await fix((await inspect()).fingerprint)).helper
  const account = await grant()
  state.login = randomUUID()
  await assert.rejects(account.prepare(root, ['push', 'origin']))
  state.login = login
  await assert.rejects(account.prepare(root, ['push', 'origin']))
  const repository = await grant()
  state.repoId++
  await assert.rejects(repository.prepare(root, ['fetch', 'origin']))
  const other = await grant()
  await assert.rejects(other.prepare(root, ['ls-remote', 'other']))
  const changed = await grant()
  git('remote', 'set-url', '--push', 'origin', 'https://github.com/' + login + '/' + randomUUID())
  await assert.rejects(changed.prepare(root, ['push', 'origin']))
  await assert.rejects(grant())
})

test('App login supersedes any CLI approval and still rejects local credential overrides', async (t) => {
  const { root, login, git, fix, inspect } = workspace(t)
  const approved = await fix((await inspect()).fingerprint)
  setApp({ enabled: true, userId: 1, login, token: async () => randomUUID() } as unknown as Parameters<
    typeof setApp
  >[0])
  await assert.rejects(fix(approved.report.fingerprint))
  await assert.rejects(approved.helper.prepare(root, ['fetch', 'origin']))
  const prepare = () => appTransport(root, ['ls-remote', 'origin'])
  const { args } = await prepare()
  assert.deepEqual(args, ['ls-remote', 'origin'])
  git('config', '--local', 'credential.https://github.com.helper', '!gh auth git-credential')
  await assert.rejects(prepare())
})
