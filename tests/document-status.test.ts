import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { documentGit } from '../src/main/document-status'
import { hash } from '../src/main/store'
import type { Results } from '../src/shared/api'
import { checkedSource, documentState, remoteFreshness } from '../src/shared/document-status'
import { temporary, word } from './temporary'

function workspace(t: TestContext) {
  const root = temporary(t)
  const saved = process.env
  process.env = {
    ...Object.fromEntries(
      Object.entries(saved).filter(([key]) => !/^(GIT_|GH_|GITHUB_|SSH_|GCM_)/i.test(key)),
    ),
    HOME: root,
    USERPROFILE: root,
    GIT_CONFIG_GLOBAL: path.join(root, 'empty'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_ALLOW_PROTOCOL: '',
    GIT_TERMINAL_PROMPT: '0',
    GIT_AUTHOR_NAME: word(),
    GIT_AUTHOR_EMAIL: randomUUID() + '@example.invalid',
    GIT_COMMITTER_NAME: word(),
    GIT_COMMITTER_EMAIL: randomUUID() + '@example.invalid',
  }
  t.after(() => {
    process.env = saved
  })
  const git = (...args: string[]) =>
    execFileSync('git', ['--literal-pathspecs', ...args], {
      cwd: root,
      env: process.env,
      encoding: 'utf8',
      windowsHide: true,
      stdio: 'pipe',
    }).trim()
  git('init', '--template=', '-b', 'main')
  const remote = path.join(root, 'unused')
  const file = 'source/_posts/' + word() + ' [1].md'
  const second = 'source/_posts/' + word() + '.md'
  const write = (name = file, contents = randomUUID() as string) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), contents)
  }
  const commit = (...names: string[]) => {
    git('add', '--', ...names)
    git('commit', '-m', word())
    return git('rev-parse', 'HEAD')
  }
  const status = (name = file, tip?: string, url = remote) =>
    documentGit({
      root,
      path: name,
      version: hash(fs.readFileSync(path.join(root, name))),
      source: tip === undefined ? undefined : { remote: url, tip },
    })
  return { root, git, remote, file, second, write, commit, status }
}

test('active document distinguishes new, ignored, staged and saved files without touching the index', async (t) => {
  const { root, file, write, status, git, commit } = workspace(t)
  const draft = 'source/_drafts/' + word() + '.md'
  write('.gitignore', 'source/_drafts/\n')
  write(draft)
  write()
  assert.equal(await status(), 'new')
  assert.equal(await status(draft), 'ignored')
  git('add', '--', file)
  assert.equal(await status(), 'modified')
  const head = commit(file)
  assert.equal(await status(), 'noRemote')
  write()
  const index = path.join(root, '.git', 'index')
  const before = fs.readFileSync(index)
  assert.equal(await status(file, head), 'modified')
  assert.deepEqual(fs.readFileSync(index), before)
  assert.equal(await documentGit({ root, path: file, version: hash(randomUUID()) }), 'conflict')
  git('update-index', '--assume-unchanged', '--', file)
  assert.equal(await status(file, head), 'unknown')
})

test('only the current file is compared against the verified remote tip, not stale tracking refs', async (t) => {
  const { root, file, second, remote, write, status, git, commit } = workspace(t)
  write()
  write(second)
  const first = commit(file, second)
  git('remote', 'add', 'origin', remote)
  assert.equal(await status(), 'committed')
  assert.equal(await status(file, ''), 'unpushed')
  assert.equal(await status(file, first), 'synced')
  assert.equal(await status(file, first, randomUUID()), 'committed')
  write(second)
  assert.equal(await status(file, first), 'synced')
  const next = commit(second)
  git('update-ref', 'refs/remotes/origin/main', next)
  assert.equal(await status(file, first), 'sameAhead')
  assert.equal(await status(second, first), 'unpushed')
  assert.equal(await status(second, next), 'synced')
  git('switch', '-c', 'peer')
  assert.equal(await status(second, next), 'branch')
  write()
  const tip = commit(file)
  git('switch', 'main')
  assert.equal(await status(file, tip), 'behind')
  write(file)
  commit(file)
  assert.equal(await status(file, tip), 'diverged')
  assert.equal(await status(file, hash(randomUUID()).slice(0, 40)), 'remoteChanged')
  fs.writeFileSync(path.join(root, '.git', 'MERGE_HEAD'), tip)
  assert.equal(await status(file, tip), 'operation')
  assert.ok(!fs.existsSync(path.join(root, '.git', 'FETCH_HEAD')))
  assert.equal(git('rev-parse', 'origin/main'), next)
})

test('offline, stale and unverifiable checks never imply synchronization', () => {
  const now = Date.now()
  const access = {
    read: 'ok',
    gh: 'verified',
    same: true,
    mismatch: false,
    remote: randomUUID(),
    tip: hash(randomUUID()),
  } as Results['gitAccess']
  assert.deepEqual(checkedSource(access, now, true, now), { remote: access.remote, tip: access.tip })
  assert.equal(checkedSource(access, now - remoteFreshness, true, now), undefined)
  assert.equal(checkedSource(access, now, false, now), undefined)
  for (const change of [
    { read: 'offline' },
    { read: 'unknown' },
    { mismatch: true },
    { same: false },
    { gh: 'signedOut' },
    { gh: 'unavailable' },
    { tip: '' },
  ] as const) {
    assert.equal(checkedSource({ ...access, ...change }, now, true, now), undefined)
  }
  const current = { dirty: false, conflict: false, offline: false, git: true }
  assert.equal(documentState({ ...current, dirty: true }, 'synced'), 'unsaved')
  assert.equal(documentState({ ...current, git: false }, 'synced'), 'local')
  assert.equal(documentState({ ...current, offline: true }, 'synced'), 'offline')
  assert.equal(documentState({ ...current, offline: true }, 'modified'), 'modified')
  assert.equal(documentState({ ...current, conflict: true }, 'synced'), 'conflict')
})
