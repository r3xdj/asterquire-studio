import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomInt, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { stringify } from 'yaml'
import { inspectAccess, requirePushAccess } from '../src/main/git-access'
import { sensitiveHistory } from '../src/main/sensitive-files'
import {
  deviceScope,
  requireDownload,
  requireScope,
  saveScope,
  scopeReport,
  selectionStamp,
  sourceIdentity,
  type Scope,
} from '../src/main/source-sync'
import { BlogGit } from '../src/main/git'
import { hash, Store } from '../src/main/store'
import { temporary, word } from './temporary'

const off: Scope = { drafts: false, locked: false, receive: false }
const on: Scope = { drafts: true, locked: true, receive: true }
const ordinary = { drafts: false, locked: false, stickyDrafts: false }
const drafts = { ...ordinary, drafts: true }
const locked = { ...ordinary, locked: true }
const sticky = { ...ordinary, stickyDrafts: true }

function scenario(t: TestContext) {
  const home = temporary(t),
    root = path.join(home, word())
  fs.mkdirSync(root)
  const saved = process.env
  process.env = {
    ...saved,
    HOME: home,
    USERPROFILE: home,
    GIT_ALLOW_PROTOCOL: '',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, 'cfg'),
    GIT_TERMINAL_PROMPT: '0',
  }
  for (const key of Object.keys(process.env))
    if (
      /^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|CONFIG_COUNT|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/i.test(
        key,
      )
    )
      delete process.env[key]
  t.after(() => {
    process.env = saved
  })
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      env: process.env,
      cwd: root,
      windowsHide: true,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim()
  git('init', '-b', 'main')
  git('config', 'user.name', word())
  git('config', 'user.email', randomUUID() + '@example.invalid')
  const put = (file: string, value: string) => {
    const target = path.join(root, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, value)
  }
  const commit = () => {
    git('add', '-f', '-A', '--', '.')
    git('commit', '-m', word())
    return git('rev-parse', 'HEAD')
  }

  const disk = new Map<string, unknown>()
  let busy = false
  const open = (): Pick<Store, 'save' | 'load' | 'assertSettled'> => ({
    load<T>(name: string, fallback: T): T {
      return disk.has(name) ? (structuredClone(disk.get(name)) as T) : fallback
    },
    save(name, value) {
      disk.set(name, structuredClone(value))
    },
    assertSettled() {
      if (busy) throw Error('Pending operation')
    },
  })
  const initial = {
    account: randomUUID() as string,
    repo: randomUUID() + '/' + randomUUID(),
    id: randomInt(1, 1_000_000),
    visibility: 'private',
    write: true as boolean | undefined,
    tip: hash(randomUUID()),
    head: hash(randomUUID()),
    offline: false,
    revoked: false,
    missing: false,
    otherPush: false,
    denied: false,
    pr: false,
  }
  const inspect = (overrides: Partial<typeof initial> = {}) => {
    const state = { ...initial, ...overrides }
    return inspectAccess(root, async (command, args) => {
      if (command === 'gh') {
        if (args[0] === 'config') return state.account
        if (state.offline) throw { stderr: 'could not resolve' }
        if (state.revoked) throw { stderr: 'permission denied' }
        if (args[1] === 'user') return state.account
        if (args[1].includes('/rules/'))
          return JSON.stringify(state.pr ? [{ type: 'pull_request' }] : [])
        if (args[1].endsWith('/main')) return JSON.stringify({ protected: state.pr })
        if (state.missing) throw { stderr: 'not found' }
        return JSON.stringify({
          id: state.id,
          full_name: state.repo,
          visibility: state.visibility,
          private: state.visibility === 'private',
          permissions: { push: state.write },
        })
      }
      if (command !== 'git') throw Error('Unexpected transport')
      if (args.includes('get-url'))
        return (
          'https://github.com/' +
          (state.otherPush && args.includes('--push') ? randomUUID() : state.repo)
        )
      if (args.includes('rev-parse')) return state.head
      if (args.includes('merge-base')) return state.tip
      if (args.includes('ls-remote')) {
        if (state.offline) throw { stderr: 'could not resolve' }
        if (state.denied) throw { stderr: 'access denied' }
        return state.tip + '\trefs/heads/main'
      }
      if (args.includes('user.email')) return state.account + '@example.invalid'
      if (args.includes('user.name')) return state.account
      return ''
    })
  }
  return {
    root,
    put,
    commit,
    inspect,
    initial,
    open,
    disk,
    setBusy: (v: boolean) => {
      busy = v
    },
  }
}

test('a new private connection offers ordinary drafts, never auto-grants locked files or complete history', async (t) => {
  const { root, open, inspect, disk } = scenario(t)
  const access = await inspect(),
    store = open()
  assert.deepEqual(deviceScope(access, store).selected, { ...off, drafts: true })
  requireScope(access, drafts, store)
  requireScope(access, sticky, store)
  assert.throws(() => requireScope(access, locked, store))
  assert.throws(() => requireDownload(access, store))
  const preview = await scopeReport(root, access, store)
  assert.equal(disk.size, 0)
  saveScope(store, access, preview, preview.fingerprint, { ...off, receive: true })
  const next = open()
  requireDownload(access, next)
  for (const flags of [drafts, sticky, locked]) assert.throws(() => requireScope(access, flags, next))
  const approved = await scopeReport(root, access, next)
  saveScope(next, access, approved, approved.fingerprint, { ...off, locked: true })
  requireScope(access, locked, open())
  assert.throws(() => requireScope(access, { ...locked, drafts: true }, open()))
  assert.throws(() => requireDownload(access, open()))
  assert.equal(disk.size, 1)
  assert.deepEqual(Object.keys([...disk.values()][0] as object).sort(), [
    'binding',
    'drafts',
    'locked',
    'receive',
    'schemaVersion',
  ])
})

test('disable and reopen is stable, and changing account, repository ID, URL or visibility cannot inherit consent', async (t) => {
  const { root, inspect, open, initial, disk } = scenario(t)
  const access = await inspect()
  const save = async (scope: Scope) => {
    const report = await scopeReport(root, access, open())
    saveScope(open(), access, report, report.fingerprint, scope)
  }
  await save(off)
  assert.deepEqual(deviceScope(await inspect(), open()).selected, off)
  await save(on)
  assert.deepEqual(
    deviceScope(await inspect({ account: initial.account.toUpperCase() }), open()).selected,
    on,
  )
  const original = structuredClone(disk)
  for (const change of [
    { account: randomUUID() },
    { id: initial.id + 1 },
    { repo: randomUUID() + '/' + randomUUID() },
    { visibility: 'public' },
  ]) {
    const changed = await inspect(change)
    const scope = deviceScope(changed, open())
    assert.ok(scope.changed)
    assert.deepEqual(scope.selected, off)
    assert.throws(() => requireScope(changed, locked, open()))
    assert.throws(() => requireDownload(changed, open()))
  }
  assert.deepEqual(disk, original)
  assert.deepEqual(deviceScope(access, open()).selected, on)
  disk.set([...disk.keys()][0], { schemaVersion: 2 })
  assert.deepEqual(deviceScope(access, open()).selected, off)
})

test('offline, mismatched, revoked or missing verification fails closed without clearing saved preferences', async (t) => {
  const { root, inspect, open, disk } = scenario(t)
  const verified = await inspect()
  const review = await scopeReport(root, verified, open())
  saveScope(open(), verified, review, review.fingerprint, on)
  const original = structuredClone(disk)
  for (const change of [
    { offline: true },
    { revoked: true },
    { missing: true },
    { denied: true },
    { otherPush: true },
    { visibility: 'unknown' },
    { id: 0 },
  ]) {
    const access = await inspect(change)
    assert.equal(sourceIdentity(access).verified, false)
    assert.deepEqual(deviceScope(access, open()).selected, off)
    assert.throws(() => requireDownload(access, open()))
    assert.throws(() => saveScope(open(), access, review, review.fingerprint, on))
    for (const flags of [drafts, sticky, locked])
      assert.throws(() => requireScope(access, flags, open()))
    requireScope(access, ordinary, open())
  }
  const mismatch = { ...verified, mismatch: true }
  assert.throws(() => requireDownload(mismatch, open()))
  assert.throws(() => requireScope(mismatch, drafts, open()))
  for (const change of [{ write: false }, { write: undefined }, { visibility: 'public' }]) {
    const access = await inspect(change)
    const current = await scopeReport(root, access, open())
    assert.equal(sourceIdentity(access).eligible, false)
    assert.throws(() => requireScope(access, drafts, open()))
    assert.throws(() => requireScope(access, locked, open()))
    assert.throws(() => saveScope(open(), access, current, current.fingerprint, on))
  }
  const restricted = await inspect({ pr: true })
  assert.throws(() => requirePushAccess(restricted))
  assert.deepEqual(disk, original)
  assert.deepEqual(deviceScope(await inspect(), open()).selected, on)
})

test('stale review, pending operation, changed selection, content or deletion invalidates approval', async (t) => {
  const { root, open, inspect, put, setBusy, disk } = scenario(t)
  const access = await inspect(),
    store = open()
  const file = 'source/_drafts/' + word() + '.md',
    second = 'source/_drafts/' + word() + '.md'
  const old = await scopeReport(root, access, store)
  put(file, word())
  put(second, word())
  const now = await scopeReport(root, access, store)
  assert.notEqual(now.fingerprint, old.fingerprint)
  assert.throws(() => saveScope(store, access, now, old.fingerprint, on))
  for (const change of [
    { tip: hash(randomUUID()) },
    { head: hash(randomUUID()) },
    { account: randomUUID() },
  ]) {
    const fresh = await inspect(change)
    const report = await scopeReport(root, fresh, store)
    assert.notEqual(report.fingerprint, now.fingerprint)
    assert.throws(() => saveScope(store, fresh, report, now.fingerprint, on))
    assert.throws(() => saveScope(store, fresh, now, now.fingerprint, on))
  }
  setBusy(true)
  assert.throws(() => saveScope(store, access, now, now.fingerprint, on))
  assert.equal(disk.size, 0)
  const stamp = (files = [file]) => selectionStamp(root, files, now)
  const first = stamp()
  assert.equal(stamp(), first)
  assert.notEqual(stamp([second]), first)
  assert.notEqual(stamp([file, second]), first)
  assert.notEqual(selectionStamp(root, [file], old), first)
  assert.throws(() => stamp([]))
  assert.throws(() => stamp([file, file]))
  assert.throws(() => stamp(['../' + file]))
  put(file, word())
  const changed = stamp()
  fs.unlinkSync(path.join(root, file))
  assert.equal(new Set([first, changed, stamp()]).size, 3)
})

test('ordinary fast-forward after a sensitive remote tip sends no new sensitive history', async (t) => {
  const { root, open, inspect, put, commit } = scenario(t)
  const file = 'source/_drafts/' + word() + '.md'
  put(file, word())
  put('source/_protected/.post-passwords.json', JSON.stringify({ [word()]: randomUUID() }))
  put(
    'source/stickies/stickies.yml',
    stringify({
      intro: word(),
      notes: [
        {
          id: 'n' + randomUUID(),
          date: new Date().toISOString().slice(0, 10),
          text: word(),
          state: 'draft',
        },
      ],
    }),
  )
  const tip = commit()
  put(word() + '.md', word())
  const head = commit()
  const access = await inspect({ tip, head, visibility: 'public' })
  assert.equal(access.relation, 'ahead')
  const all = await sensitiveHistory(root, 'HEAD')
  assert.deepEqual(all, { drafts: true, locked: true, stickyDrafts: true })
  assert.throws(() => requireScope(access, all, open()))
  for (const revision of [tip + '..HEAD', tip + '..' + head, head + '..HEAD']) {
    const outgoing = await sensitiveHistory(root, revision)
    assert.deepEqual(outgoing, ordinary)
    requireScope(access, outgoing, open())
  }
  put(file, word())
  commit()
  const outgoing = await sensitiveHistory(root, tip + '..HEAD')
  assert.deepEqual(outgoing, drafts)
  assert.throws(() => requireScope(access, outgoing, open()))
})
test(
  'ignored enrollment requires approval and a sensitive commit cannot outlive its selection or account',
  { timeout: 90000 },
  async (t) => {
    const { root, put, commit, inspect } = scenario(t)
    const config = 'source/_drafts/\n'
    put('.gitignore', config)
    const head = commit()
    const name = 'source/_drafts/' + word() + '.md'
    put(name, word())
    const store = new Store(root, path.join(path.dirname(root), word()))
    try {
      let account = randomUUID()
      const client = new BlogGit(root, store, () => inspect({ head, tip: head, account }))
      const review = await client.sourceScope({ action: 'review' })
      assert.ok(review.files.some((f) => f.ignored && f.path === name))
      const add = { action: 'include' as const, expected: review.fingerprint, files: [name] }
      await assert.rejects(client.sourceScope({ ...add, expected: word() }))
      assert.equal((await client.status()).changes.length, 0)
      await client.sourceScope(add)
      const draft = fs.readFileSync(path.join(root, name))
      const cancel = await client.undo(store, name)
      assert.equal(cancel.removed, false)
      await client.undo(store, name, cancel.token)
      assert.deepEqual(fs.readFileSync(path.join(root, name)), draft)
      assert.deepEqual((await client.status()).changes, [])
      await client.sourceScope(add)
      assert.equal(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), config)
      const prepare = async () => ({
        operation: 'commit' as const,
        files: [name],
        message: word(),
        expectedScope: (await client.commitScope([name]))!.stamp,
      })
      const first = await prepare()
      put(name, word())
      await assert.rejects(client.act(first))
      const second = await prepare()
      account = randomUUID()
      await assert.rejects(client.act(second))
      assert.equal((await client.status()).head, head)
      const result = await client.act(await prepare())
      assert.notEqual(result.head, head)
      assert.equal(result.changes.length, 0)
    } finally {
      store.close()
    }
  },
)
