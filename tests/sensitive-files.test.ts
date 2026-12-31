import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { stringify } from 'yaml'
import {
  checkProtectedTree,
  checkGroup,
  classifySelection,
  inventory,
  sensitiveHistory,
} from '../src/main/sensitive-files'
import { temporary, word } from './temporary'

const board = 'source/stickies/stickies.yml'
const lock = 'source/_protected/'
const table = lock + '.post-passwords.json'
const drafts = 'source/_drafts/'
const empty = { drafts: false, locked: false, stickyDrafts: false }
function repo(t: TestContext) {
  const home = temporary(t),
    root = path.join(home, word())
  fs.mkdirSync(root)
  const saved = process.env
  process.env = {
    ...saved,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, 'cfg'),
    HOME: home,
    USERPROFILE: home,
    GIT_ALLOW_PROTOCOL: '',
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
      encoding: 'utf8',
      stdio: 'pipe',
      windowsHide: true,
    }).trim()
  git('init', '-b', 'main')
  git('config', 'user.name', word())
  git('config', 'user.email', randomUUID() + '@example.invalid')
  git('config', 'core.autocrlf', 'false')
  const put = (file: string, value: string | object) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const drop = (file: string) => fs.unlinkSync(path.join(root, file))
  const commit = () => {
    git('add', '-A', '-f', '--', '.')
    git('commit', '-m', word())
    return git('rev-parse', 'HEAD')
  }
  return { root, put, git, commit, drop }
}
const mark = (content = word()) => '---\n' + stringify({ title: word() }) + '---\n' + content
const notes = (draft: boolean) =>
  stringify({
    intro: word(),
    notes: [
      {
        id: 'n' + randomUUID(),
        date: new Date().toISOString().slice(0, 10),
        text: word(),
        state: draft ? 'draft' : 'public',
      },
    ],
  })

test('inventory separates ignored, untracked, staged, committed and removed files without index writes', async (t) => {
  const { root, put, git, commit, drop } = repo(t)
  const file = drafts + word() + '.md',
    other = lock + word() + '.md'
  put('.gitignore', drafts + '\n')
  put(file, mark())
  put(other, mark())
  put(board, notes(false))
  const first = await inventory(root)
  assert.deepEqual(first.history, empty)
  assert.deepEqual(
    first.files.map((f) => f.path),
    [file, other],
  )
  assert.ok(first.files[0].ignored && !first.files[0].tracked && !first.files[1].ignored)
  git('add', '-f', '--', file)
  const state = git('ls-files', '--stage')
  const staged = await inventory(root)
  assert.equal(git('ls-files', '--stage'), state)
  assert.deepEqual(staged.files[0], {
    path: file,
    ignored: false,
    tracked: true,
    staged: true,
    committed: false,
  })
  commit()
  drop(file)
  git('add', '-u')
  const gone = await inventory(root)
  assert.deepEqual(gone.files[0], {
    path: file,
    ignored: false,
    tracked: false,
    staged: true,
    committed: true,
  })
  assert.deepEqual(gone.history, { ...empty, drafts: true, locked: true })
})

test('history uses all revisions including deleted originals and sticky drafts, and honors ranges', async (t) => {
  const { root, put, drop, commit } = repo(t)
  const a = drafts + word() + '.md'
  put(board, notes(false))
  const base = commit()
  assert.deepEqual(await sensitiveHistory(root, 'HEAD'), empty)
  put(a, mark())
  put(table, { [word()]: word() })
  put(board, notes(true))
  const mixed = commit()
  drop(a)
  drop(table)
  put(board, notes(false))
  const removed = commit()
  put(board, notes(false))
  const tip = commit()
  const both = { drafts: true, locked: true, stickyDrafts: true }
  for (const rev of ['HEAD', base + '..' + removed, mixed + '..' + removed])
    assert.deepEqual(await sensitiveHistory(root, rev), both)
  assert.deepEqual(await sensitiveHistory(root, removed + '..' + tip), empty)
  assert.deepEqual((await inventory(root)).files, [])
  await assert.rejects(sensitiveHistory(root, randomUUID()))
  await assert.rejects(sensitiveHistory(root, '--all'))
})

test('sticky drafts in the index, worktree or parent are sensitive and malformed data fails closed', async (t) => {
  const { root, put, commit, git, drop } = repo(t)
  put(board, notes(false))
  commit()
  const classify = () => classifySelection(root, [board])
  assert.deepEqual(await classify(), empty)
  put(board, notes(true))
  git('add', '--', board)
  put(board, notes(false))
  assert.ok((await classify()).stickyDrafts)
  await assert.rejects(checkGroup(root, [board]))
  put(board, notes(true))
  commit()
  drop(board)
  assert.ok((await classify()).stickyDrafts)
  const secret = randomUUID()
  put(board, secret)
  commit()
  for (const work of [() => inventory(root), () => sensitiveHistory(root, 'HEAD'), classify]) {
    await assert.rejects(work(), (e) => !String(e).includes(secret))
  }
})

test('protected draft, asset, promotion and renamed post must be a complete group with valid passwords', async (t) => {
  const { root, put, drop, commit } = repo(t)
  const slug = word(),
    name = word(),
    image = word() + '.png',
    password = randomUUID()
  const a = lock + '_drafts/' + slug,
    b = lock + '_posts/' + word() + '/' + name
  const original = a + '.md',
    asset = a + '/' + image,
    next = b + '.md',
    moved = b + '/' + image
  const body = mark('![](' + image + ')')
  put('.gitignore', lock + '\n')
  put(original, body)
  put(asset, randomUUID())
  put(table, { [slug]: password })
  const group = [original, asset, table]
  assert.deepEqual(await classifySelection(root, group), { ...empty, locked: true })
  for (const f of group)
    await assert.rejects(
      checkGroup(
        root,
        group.filter((x) => x !== f),
      ),
    )
  await checkGroup(root, group)
  put(table, { [slug]: password, [word()]: randomUUID() })
  await assert.rejects(checkGroup(root, group), (e) => !String(e).includes(password))
  put(table, { [slug]: password })
  commit()
  put(original, mark())
  await checkGroup(root, [original])
  put(asset, randomUUID())
  await assert.rejects(checkGroup(root, [original]))
  await checkGroup(root, [asset, original])
  drop(original)
  drop(asset)
  put(next, body)
  put(moved, randomUUID())
  put(table, { [name]: password })
  const move = [original, asset, next, moved, table]
  for (const f of move)
    await assert.rejects(
      checkGroup(
        root,
        move.filter((x) => x !== f),
      ),
    )
  await checkGroup(root, move)
  commit()
  drop(moved)
  await assert.rejects(checkGroup(root, [moved]))
  drop(next)
  put(table, {})
  await checkGroup(root, [moved, next, table])
})

test('ordinary drafts, private pages, orphaned attachments and changes to a shared password table', async (t) => {
  const { root, put, commit, drop } = repo(t)
  const slug = word(),
    draft = drafts + slug + '.md',
    image = drafts + slug + '/' + word() + '.jpg'
  put(draft, mark())
  put(image, word())
  await assert.rejects(checkGroup(root, [draft]))
  await checkGroup(root, [draft, image])
  const name = word() + '/' + word(),
    page = lock + name + '/index.md'
  put(page, mark())
  put(table, { [name]: randomUUID() })
  await checkGroup(root, [page, table])
  commit()
  put(table, { [name]: randomUUID() })
  await checkGroup(root, [table])
  put(page, mark())
  await assert.rejects(checkGroup(root, [page]))
  await checkGroup(root, [page, table])
  drop(draft)
  await assert.rejects(checkGroup(root, [draft]))
  await assert.rejects(checkGroup(root, ['../' + draft]))
  const wrong = lock + word() + '/' + word() + '.png'
  put(wrong, word())
  await assert.rejects(checkGroup(root, [wrong]))
})

test('unstaged and staged renames cannot be committed one side at a time', async (t) => {
  const { root, put, git, commit } = repo(t)
  const a = drafts + word() + '.md',
    b = drafts + word() + '.md'
  put(a, mark())
  commit()
  fs.renameSync(path.join(root, a), path.join(root, b))
  for (const staged of [false, true]) {
    if (staged) git('add', '-A')
    await assert.rejects(checkGroup(root, [a]))
    await assert.rejects(checkGroup(root, [b]))
    await checkGroup(root, [a, b])
  }
})

test('missing referenced media, conflicting publication state and malformed password files stop safely', async (t) => {
  const { root, put } = repo(t)
  const slug = word(),
    file = lock + '_posts/' + slug + '.md',
    secret = randomUUID()
  const verify = () =>
    assert.rejects(checkGroup(root, [file, table]), (e) => !String(e).includes(secret))
  put(table, { [slug]: secret })
  put(file, mark('![](' + randomUUID() + '.png)'))
  await verify()
  put(file, mark().replace('title:', 'draft: true\ntitle:'))
  await verify()
  put(file, mark())
  put(table, secret)
  await verify()
})
test('a protected Git snapshot cannot borrow a password table or attachment from the working copy', async (t) => {
  const { root, put, commit, drop } = repo(t)
  const slug = word(),
    dir = lock + '_drafts/' + slug,
    image = word() + '.png'
  put(dir + '.md', mark('![](' + image + ')'))
  const noTable = commit()
  put(table, { [slug]: word() })
  const noImage = commit()
  put(dir + '/' + image, randomUUID())
  const valid = commit()
  await assert.rejects(checkProtectedTree(root, noTable))
  await assert.rejects(checkProtectedTree(root, noImage))
  drop(table)
  drop(dir + '/' + image)
  await checkProtectedTree(root, valid)
})
