import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { BlogGit } from '../src/main/git'
import { inspectAccess, readFailure, type Access } from '../src/main/git-access'
import { downloadProblem, localOrigin, sourceIdentity } from '../src/main/source-sync'
import { hash, Store } from '../src/main/store'
import type { RemoteReview, ReviewReason } from '../src/shared/api'
import { temporary, word } from './temporary'

function setup(t: TestContext) {
  const home = temporary(t)
  const root = path.join(home, word())
  const peer = path.join(home, word())
  const saved = process.env
  process.env = {
    ...Object.fromEntries(
      Object.entries(saved).filter(([key]) => !/^(?:GIT_|GH_|GITHUB_|SSH_|GCM_)/i.test(key)),
    ),
    HOME: home,
    USERPROFILE: home,
    GIT_CONFIG_GLOBAL: path.join(home, 'config'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_ALLOW_PROTOCOL: 'file',
    GIT_TERMINAL_PROMPT: '0',
  }
  t.after(() => {
    process.env = saved
  })
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, {
      cwd,
      env: process.env,
      windowsHide: true,
      encoding: 'utf8',
      stdio: 'pipe',
      timeout: 12000,
    }).trim()
  fs.writeFileSync(
    path.join(home, 'config'),
    '[user]\nname = ' + word() + '\nemail = ' + randomUUID() + '@example.invalid\n',
  )
  const commit = (cwd: string, file = word()) => {
    fs.writeFileSync(path.join(cwd, file), randomUUID())
    git(cwd, 'add', '--', file)
    git(cwd, 'commit', '-m', word())
    return git(cwd, 'rev-parse', 'HEAD')
  }
  git(home, 'init', '--template=', '-b', 'main', peer)
  const head = commit(peer)
  git(home, 'clone', '--local', '--no-hardlinks', peer, root)
  const remote = git(root, 'remote', 'get-url', 'origin')
  const tip = commit(peer)
  const store = new Store(root, path.join(home, 'profile'))
  t.after(() => store.close())
  // Simulate GitHub identity metadata only. Every real transport uses the temporary peer.
  const access: Access = {
    remote,
    same: true,
    head,
    tip,
    read: 'ok',
    relation: 'changed',
    gh: 'verified',
    account: randomUUID(),
    kind: 'https',
    login: '',
    viaCli: false,
    write: 'denied',
    rule: 'unknown',
    visibility: 'private',
    repositoryId: randomUUID(),
    mismatch: false,
    appMode: false,
    commit: true,
    fingerprint: hash(randomUUID()),
  }
  const permission = (receive: boolean) =>
    store.save('source-sync.json', {
      schemaVersion: 1,
      binding: sourceIdentity(access).binding,
      drafts: false,
      locked: false,
      receive,
    })
  const client = new BlogGit(root, store, async () => access)
  const untouched = () => {
    assert.equal(git(root, 'rev-parse', 'HEAD'), head)
    assert.equal(git(root, 'rev-parse', 'origin/main'), head)
    assert.ok(!fs.existsSync(path.join(root, '.git', 'FETCH_HEAD')))
  }
  return { root, peer, git, commit, store, access, client, permission, untouched }
}
const pull = (r: RemoteReview) => ({
  operation: 'pull' as const,
  expectedHead: r.head,
  expectedRemote: r.remote,
  expectedTip: r.tip,
  expectedAccess: r.access,
})

test('only GitHub CLI-mode HTTPS credentials get the HTTPS repair action', async (t) => {
  const root = temporary(t)
  const login = randomUUID(),
    repo = login + '/' + randomUUID(),
    secret = randomUUID()
  const host = 'https://github.com/' + repo
  const probe = (url: string, error?: object) =>
    inspectAccess(root, async (exe, args) => {
      if (exe === 'gh') {
        if (args[0] === 'config' || args[1] === 'user') return login
        return JSON.stringify({ full_name: repo, id: 1, private: true, visibility: 'private' })
      }
      if (exe === 'ssh') return ''
      if (args.includes('get-url')) return url
      if (args.includes('ls-remote')) {
        if (error) throw error
        return hash(login) + '\trefs/heads/main'
      }
      return ''
    })
  const missing = {
    stderr: "could not read Username for 'https://github.com': terminal prompts disabled " + secret,
  }
  for (const [error, failure, reason] of [
    [missing, 'https', 'https'],
    [{ stderr: 'Authentication failed' }, 'https', 'https'],
    [{ stderr: 'repository not found' }, 'unknown', 'access'],
    [{ stderr: 'requested URL returned error: 403' }, 'unknown', 'access'],
    [{ stderr: 'could not resolve host' }, 'network', 'offline'],
    [{ stderr: 'connection timed out' }, 'timeout', 'offline'],
    [{ ...missing, killed: true }, 'timeout', 'offline'],
  ] as const) {
    const access = await probe(host, error)
    assert.equal(access.readFailure, failure)
    assert.equal(downloadProblem(access), reason)
    assert.ok(!JSON.stringify(access).includes(secret))
  }
  assert.equal(readFailure(missing, false), 'unknown')
  assert.equal((await probe('git@github.com:' + repo, missing)).readFailure, 'unknown')
  assert.equal((await probe(host)).readFailure, undefined)
  assert.equal(downloadProblem(await probe(host)), 'history')
})

test('guided review checks read access and explicit per-device consent before fetching any object', async (t) => {
  const { root, git, store, access, client, permission, untouched } = setup(t)
  const blocked = async (reason: ReviewReason) => {
    assert.deepEqual(await client.guidedReview(), { ok: false, reason })
    assert.throws(() => git(root, 'cat-file', '-e', access.tip))
    untouched()
  }
  await blocked('history')
  assert.equal(store.load('source-sync.json', null), null)
  const empty = new BlogGit(root, store, async () => ({ ...access, tip: '' }))
  assert.deepEqual(await empty.guidedReview(), { ok: false, reason: 'remote' })
  permission(false)
  await blocked('history')
  await assert.rejects(client.review(), /完整 Git 歷史/)
  await assert.rejects(client.act({ operation: 'fetch' }), /完整 Git 歷史/)
  permission(true)
  const saved = store.load('source-sync.json', null)
  for (const [change, reason] of [
    [{ visibility: 'unknown' }, 'access'],
    [{ repositoryId: '' }, 'access'],
    [{ read: 'denied' }, 'access'],
    [{ read: 'offline' }, 'offline'],
    [{ gh: 'unavailable' }, 'offline'],
    [{ gh: 'signedOut' }, 'account'],
    [{ mismatch: true }, 'account'],
    [{ same: false }, 'remote'],
    [{ account: randomUUID() }, 'history'],
    [{ repositoryId: randomUUID() }, 'history'],
    [{ visibility: 'public' }, 'history'],
  ] as const) {
    const next = { ...access, ...change }
    assert.equal(downloadProblem(next, store), reason)
  }
  const identity = access.account
  access.account = randomUUID()
  await blocked('history')
  access.account = identity
  assert.deepEqual(await client.guidedReview(() => false), { ok: false, reason: 'changed' })
  assert.throws(() => git(root, 'cat-file', '-e', access.tip))
  assert.deepEqual(store.load('source-sync.json', null), saved)
  // Simulate a revocation between the first consent check and the final
  // pre-spawn guard, including the time an App token refresh would take.
  let checks = 0
  const revoked = await client.guidedReview(() => {
    if (++checks === 2) permission(false)
    return true
  })
  assert.deepEqual(revoked, { ok: false, reason: 'history' })
  assert.throws(() => git(root, 'cat-file', '-e', access.tip))
  permission(true)
  const result = await client.guidedReview()
  assert.ok(result.ok && result.review)
  assert.equal(result.review.tip, access.tip)
  assert.equal(result.review.base, access.head)
  assert.equal(result.review.dirty, false)
  untouched()
  store.save('buffers.json', { [word()]: randomUUID() })
  await assert.rejects(client.act(pull(result.review)), /未存稿/)
  store.save('buffers.json', {})
  permission(false)
  await assert.rejects(client.act(pull(result.review)), /完整 Git 歷史/)
  assert.deepEqual(await client.guidedReview(), { ok: false, reason: 'history' })
  untouched()
  permission(true)
  await client.act(pull(result.review))
  assert.equal(git(root, 'rev-parse', 'HEAD'), access.tip)
})

test('a disconnected path allows ordinary review, fast-forward and explicit rebase', async (t) => {
  const { root, peer, git, commit, store, untouched } = setup(t)
  const client = new BlogGit(root, store)
  const dirty = path.join(root, word())
  fs.writeFileSync(dirty, randomUUID())
  const first = await client.guidedReview()
  assert.ok(first.ok && first.review?.dirty)
  untouched()
  await assert.rejects(client.act(pull(first.review)), /Stash/)
  fs.unlinkSync(dirty)
  const clean = await client.guidedReview()
  assert.ok(clean.ok && clean.review && !clean.review.dirty)
  await client.act(pull(clean.review))
  assert.deepEqual(await client.guidedReview(), { ok: true, review: null })
  const local = commit(root)
  assert.deepEqual(await client.guidedReview(), { ok: true, review: null })
  const tip = commit(peer)
  const fork = await client.guidedReview()
  assert.ok(fork.ok && fork.review)
  assert.notEqual(fork.review.base, local)
  assert.equal(fork.review.tip, tip)
  await assert.rejects(client.act(pull(fork.review)), /安全快轉/)
  await client.act({ ...pull(fork.review), rebase: true })
  assert.equal(git(root, 'rev-parse', 'HEAD^'), tip)
  git(peer, 'switch', '--orphan', 'other')
  commit(peer)
  git(peer, 'branch', '-M', 'main')
  assert.deepEqual(await client.guidedReview(), { ok: false, reason: 'diverged' })
})

test('preflight identifies branch, conflicts, invalid origins, drift and safe fetch failure', async (t) => {
  const { root, peer, git, store, client, access, permission, untouched } = setup(t)
  permission(true)
  const reason = async (reason: ReviewReason) => {
    assert.deepEqual(await client.guidedReview(), { ok: false, reason })
  }
  git(root, 'switch', '-c', 'topic')
  await reason('branch')
  git(root, 'switch', 'main')
  const marker = path.join(root, '.git', 'CHERRY_PICK_HEAD')
  fs.writeFileSync(marker, access.head)
  await reason('operation')
  fs.unlinkSync(marker)
  for (const url of [
    '//host/share',
    '\\\\host\\share',
    'file:///dir',
    'other:repo',
    'https://example.invalid/repo',
  ])
    assert.equal(localOrigin(url), false)
  git(root, 'remote', 'set-url', 'origin', 'other:repo')
  await reason('remote')
  git(root, 'remote', 'set-url', 'origin', access.remote)
  const secret = randomUUID()
  const broken = new BlogGit(root, store, async () => {
    throw Error(secret)
  })
  assert.deepEqual(await broken.guidedReview(), { ok: false, reason: 'failed' })
  const moved = new BlogGit(root, store, async () => {
    git(root, 'remote', 'set-url', 'origin', path.join(root, secret))
    return access
  })
  assert.deepEqual(await moved.guidedReview(), { ok: false, reason: 'changed' })
  git(root, 'remote', 'set-url', 'origin', access.remote)
  assert.throws(() => git(root, 'cat-file', '-e', access.tip))
  fs.renameSync(peer, peer + '-away')
  await reason('failed')
  fs.renameSync(peer + '-away', peer)
  let calls = 0
  const drift = new BlogGit(root, store, async () =>
    calls++ ? { ...access, tip: access.head } : access,
  )
  assert.deepEqual(await drift.guidedReview(), { ok: false, reason: 'changed' })
  untouched()
})
