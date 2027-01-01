import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { stringify } from 'yaml'
import { publicationPlan } from '../src/main/publication-plan'
import { makeMarkdown } from '../src/shared/model'
import { libraryPath } from '../src/shared/collections'
import { temporary, word } from './temporary'

function site(t: TestContext) {
  const home = temporary(t)
  const root = path.join(home, word())
  fs.mkdirSync(root)
  const old = process.env
  process.env = {
    ...old,
    HOME: home,
    USERPROFILE: home,
    GIT_ALLOW_PROTOCOL: '',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, 'config'),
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
    process.env = old
  })
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe', windowsHide: true }).trim()
  git('init', '-b', 'main')
  git('config', 'user.name', word())
  git('config', 'user.email', randomUUID() + '@example.invalid')
  const put = (file: string, body: string) => {
    const full = path.join(root, file)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, body)
  }
  function commit() {
    git('add', '-A', '--', '.')
    git('commit', '-m', word())
    return git('rev-parse', 'HEAD')
  }
  return { root, put, git, commit }
}
const post = (slug: string) => 'source/_posts/' + slug + '.md'
const article = (title: string, raw = word(), fields = {}) => makeMarkdown({ title, ...fields }, raw)
const board = 'source/stickies/stickies.yml'
test('compares cached main, local commits and saved files independently without touching Git or leaking drafts', async (t) => {
  const { root, put, git, commit } = site(t)
  const [a, b, c, d, hidden] = Array.from({ length: 5 }, () => randomUUID())
  const secret = word()
  const notes = (state: string) =>
    stringify({
      intro: '',
      notes: [
        { state, id: a, text: secret, date: '2026-01-02' },
        { state: 'draft', id: hidden, text: secret, date: '2026-01-02' },
      ],
    })
  put(board, notes('public'))
  put(post(a), article(secret, secret))
  put(post(b), article(secret, secret))
  put(post(c), article(secret, secret, { draft: true }))
  put(post(hidden), article(secret, secret, { published: false }))
  put('source/_protected/.post-passwords.json', secret)
  put('source/_drafts/' + hidden + '.md', secret)
  const ignored = post(randomUUID())
  put('.gitignore', ignored + '\n')
  put(ignored, article(secret))
  const initial = await publicationPlan(root)
  assert.equal(initial.source, 'initial')
  assert.equal(initial.saved.length, 3)
  const base = commit()
  git('config', 'remote.origin.url', path.join(root, randomUUID()))
  git('update-ref', 'refs/remotes/origin/main', base)
  put(post(a), article(secret, secret + '\n' + secret))
  fs.unlinkSync(path.join(root, post(b)))
  put(post(c), article(secret, secret))
  put(board, notes('archived'))
  const head = commit()
  put(post(a), article(secret, secret, { draft: true }))
  put(post(d), article(secret, secret))
  git('add', post(d))
  put('source/public/' + randomUUID() + '/index.html', secret)
  const before = fs.readFileSync(path.join(root, '.git/index'))
  const plan = await publicationPlan(root)
  assert.equal(plan.source, 'cached')
  assert.equal(plan.base, base)
  assert.equal(plan.head, head)
  assert.equal(plan.pushed?.length, 4)
  const changed = plan.pushed!.find((x) => x.target === '/' + a + '/')!
  assert.equal(changed.action, 'changed')
  assert.equal(changed.from, 1)
  assert.equal(changed.to, 2)
  assert.equal(changed.metadata, false)
  assert.equal(plan.saved.length, 6)
  for (const slug of [a, b])
    assert.equal(plan.saved.find((r) => r.target === '/' + slug + '/')?.action, 'removed')
  for (const slug of [c, d])
    assert.equal(plan.saved.find((r) => r.target === '/' + slug + '/')?.action, 'added')
  assert.ok(plan.saved.some((r) => r.kind === 'note' && r.action === 'removed'))
  assert.ok(plan.saved.some((r) => r.kind === 'page' && r.action === 'added'))
  for (const text of [hidden, secret, root, 'passwords', '_protected'])
    assert.ok(!JSON.stringify(plan).includes(text))
  assert.deepEqual(fs.readFileSync(path.join(root, '.git/index')), before)
  assert.equal(git('rev-parse', 'HEAD'), head)
  assert.equal(git('rev-parse', 'refs/remotes/origin/main'), base)
  assert.ok(!fs.existsSync(path.join(root, '.git/FETCH_HEAD')))
})
test('only public books with visible works appear, missing and newer remote baselines are explicit', async (t) => {
  const { root, git, put, commit } = site(t)
  const slug = randomUUID(),
    id = 'v' + randomUUID(),
    secret = word()
  const catalog = (hidden: boolean) =>
    JSON.stringify({
      version: 1,
      notes: [],
      books: [
        {
          id,
          title: secret,
          author: secret,
          subtitle: '',
          type: 'poetry',
          visibility: 'public',
          status: 'ongoing',
          color: '#123456',
          font: 'pen',
          season: 'auto',
          atmosphere: 'auto',
          cover: '',
          back: '',
          dedication: '',
          preface: '',
          afterword: '',
          sections: [{ title: secret, works: [{ slug, hidden }] }],
        },
      ],
    })
  put('source/_works/poetry/' + slug + '.md', article(secret))
  put(libraryPath, catalog(true))
  const base = commit()
  put(libraryPath, catalog(false))
  const local = await publicationPlan(root)
  assert.equal(local.source, 'local')
  assert.equal(local.pushed, null)
  assert.deepEqual(
    local.saved.map((row) => row.target),
    ['/library/collections/' + id + '/'],
  )
  assert.ok(!JSON.stringify(local).includes(slug))
  const newer = commit()
  git('config', 'remote.origin.url', path.join(root, randomUUID()))
  git('update-ref', 'refs/remotes/origin/main', newer)
  git('switch', '--detach', base)
  assert.equal((await publicationPlan(root)).source, 'branch')
  git('branch', '-f', 'main', base)
  git('switch', 'main')
  const behind = await publicationPlan(root)
  assert.equal(behind.source, 'diverged')
  assert.equal(behind.pushed, null)
  assert.deepEqual(behind.saved, [])
})
test('malformed data returns no partial report or private diagnostic', async (t) => {
  const { root, put } = site(t)
  const secret = word()
  put(board, secret)
  await assert.rejects(
    publicationPlan(root),
    (e) => e instanceof Error && !e.message.includes(secret) && !e.message.includes(root),
  )
})
test('without Git only saved candidates are listed, not live additions', async (t) => {
  const root = temporary(t)
  const file = post(randomUUID())
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  fs.writeFileSync(path.join(root, file), article(word()))
  const result = await publicationPlan(root, [file, 'source/_protected/.post-passwords.json'])
  assert.equal(result.source, 'offline')
  assert.equal(result.saved.length, 1)
  assert.equal(result.pushed, null)
  assert.ok(!fs.existsSync(path.join(root, '.git')))
})
