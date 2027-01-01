import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { hash } from '../src/main/store'
import { pushReview } from '../src/main/push-review'
import { temporary, word } from './temporary'

function repo(t: TestContext) {
  const home = temporary(t),
    root = path.join(home, word())
  fs.mkdirSync(root)
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, 'config'),
    HOME: home,
    USERPROFILE: home,
    GIT_ALLOW_PROTOCOL: '',
    GIT_TERMINAL_PROMPT: '0',
  }
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: 'pipe',
      windowsHide: true,
      env,
    }).trim()
  git('init', '-b', 'main')
  git('config', 'user.name', word())
  git('config', 'user.email', word() + '@example.invalid')
  git('config', 'core.autocrlf', 'false')
  const put = (file: string, value: string | object) => {
    const dest = path.join(root, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, typeof value === 'string' ? value : JSON.stringify(value))
  }
  const commit = () => {
    git('add', '-Af', '--', '.')
    git('commit', '-m', word())
    return git('rev-parse', 'HEAD')
  }
  return { root, git, put, commit, drop: (file: string) => fs.unlinkSync(path.join(root, file)) }
}

const first = 'source/_posts/2026/first.md'
const second = 'source/_posts/second.md'
const board = 'source/projects/projects.yml'
const md = (title: string, body: string, fields = '') =>
  '---\ntitle: ' + title + '\n' + fields + '---\n' + body
const book = md('Guide', '## Beginning\n\nText')
const projects = (slug: string) =>
  'groups:\n  - id: g\n    items:\n      - title: Example\n        relatedArticles: ["' +
  slug +
  '"] # note\n'

test('reviews committed trees only and identifies new incoming damage from moved targets', async (t) => {
  const { put, drop, git, commit, root } = repo(t)
  const original = md(
    'First',
    '[old](/never/)\n\n[go](/second/?view=1#Beginning) [[second.md#Beginning|text]]\n\n![[second]]',
  )
  put(first, original)
  put(second, book)
  put(board, projects('second'))
  const base = commit()
  drop(second)
  put('source/_posts/renamed.md', book)
  put(first, original.replace('[old]', '\n[old]').concat('\n\n[old](/never/)'))
  const head = commit()
  // Index and untracked content must not add suggestions or satisfy references.
  put(first, 'unsaved')
  put(second, book)
  git('add', second)
  const before = git('status', '--porcelain')
  const result = await pushReview(root, head, base)
  assert.equal(git('status', '--porcelain'), before)
  assert.equal(result.articles, 2)
  assert.equal(result.base, base)
  assert.equal(result.head, head)
  assert.equal(result.issues.filter((i) => i.existing).length, 1)
  const moved = result.issues.filter((i) => i.target.includes('second'))
  assert.deepEqual(moved.map((i) => i.kind).sort(), ['embed', 'link', 'project', 'wikilink'])
  for (const i of moved) {
    assert(!i.existing && i.blocking)
    const raw = git('show', head + ':' + i.path)
    assert.equal(raw.slice(i.from, i.to), i.target)
    assert.equal(i.line, raw.slice(0, i.from).split('\n').length)
    assert.equal(i.suggestions[0], i.kind === 'link' ? '/renamed/' : 'renamed')
  }
  assert.equal(moved.find((i) => i.kind === 'project')?.line, 5)
})

test('LF coordinates preserve BOM, emoji, quotes, aliases, query and fragment delimiters', async (t) => {
  const { root, put, commit } = repo(t)
  const raw =
    '\uFEFF' +
    md(
      'Title',
      [
        '⭐🌐 [missing](/secon/?q=x#Beginning) [🟢](/second/#Begining)',
        '[[second#Begining|shown]] and ![[secon.md#Beginning|shown]]',
        '',
        '<div><img src="pictur.png" alt="test"><a href="/secon/">item</a></div>',
        '',
        '![sample][name]',
        '',
        '[name]: </img/mrk.svg>',
        '',
        '![sample](pictur.png)',
      ].join('\n'),
      'cover: "pictur.png" # not part of range\n',
    )
  put(first, raw.replaceAll('\n', '\r\n'))
  put(second, book)
  put('source/_posts/2026/first/picture.png', word())
  put('source/img/mark.svg', word())
  const head = commit()
  const { issues } = await pushReview(root, head, '')
  assert.deepEqual(
    issues.map((i) => i.kind),
    ['cover', 'link', 'anchor', 'wikilink', 'embed', 'image', 'link', 'image', 'image'],
  )
  const fixes: Record<string, string> = {
    'pictur.png': 'picture.png',
    '/secon/': '/second/',
    secon: 'second',
    Begining: 'Beginning',
    '/img/mrk.svg': '/img/mark.svg',
  }
  for (const issue of issues) {
    assert.equal(issue.hash, hash(raw))
    assert.equal(issue.title, 'Title')
    assert.equal(raw.slice(issue.from, issue.to), issue.target)
    assert.equal(issue.line, raw.slice(0, issue.from).split('\n').length)
    assert.equal(issue.suggestions[0], fixes[issue.target])
    assert(!issue.existing)
  }
  let fixed = raw
  for (const i of issues.toReversed())
    fixed = fixed.slice(0, i.from) + i.suggestions[0] + fixed.slice(i.to)
  put(first, fixed)
  assert.deepEqual((await pushReview(root, commit(), head)).issues, [])
})

test('valid title, legacy URL, math and code and external URLs do not generate errors', async (t) => {
  const { root, put, commit } = repo(t)
  put('src/lib/services.json', { siteUrl: 'https://example.org', base: '/notes/' })
  put(
    first,
    md(
      'First',
      [
        '[entry](https://example.org/notes/2020/01/02/second/#beginning) [[Guide#Beginning]]',
        '[link](../second/) [external](https://example.net/none/) [directory](/library/collections/sample/)',
        '<code>[[ignored]]</code> <a href="/second/">[[ignored]]</a>',
        '',
        '<pre><img src="missing.png">[[ignored]]</pre>',
        '',
        '~~~',
        '[[ignore]] [ignore](/none/)',
        '~~~',
        '',
        '$[[ignore]]$ and inline ' + String.fromCharCode(96) + '[[ignore]]' + String.fromCharCode(96),
        '',
        '[unused]: /missing/',
        '',
        '[page](/demo/) ![asset](/img/mark.svg)',
      ].join('\n'),
    ),
  )
  put(second, book)
  put('source/public/demo/index.html', word())
  put('source/img/mark.svg', word())
  assert.deepEqual((await pushReview(root, commit(), undefined)).issues, [])
})

test('private content, URLs, locked media and credentials never enter a repair or error', async (t) => {
  const { root, put, commit } = repo(t)
  const privateName = word()
  const secret = word()
  const hidden = md(secret, '[secret](/' + secret + '/)')
  put('source/_drafts/' + privateName + '.md', hidden)
  put('source/_protected/_posts/lock.md', hidden)
  put('source/_protected/.post-passwords.json', secret)
  put('source/_posts/hidden.md', md(secret, '[[bad]]', 'published: false\n'))
  put('source/_posts/secret.md', md(secret, '[[bad]]', 'password: ' + secret + '\n'))
  put('source/_works/poetry/never.md', hidden)
  put('src/pages/fixed.astro', 'throw new Error("workspace code must not run")')
  put('src/lib/services.json', { siteUrl: 'https://example.org', base: '/' })
  put(
    first,
    md(
      'Visible',
      [
        '[locked](/lock/) [website](/fixed/)',
        '[[lock]] [[' + privateName + ']] [[hidden]] [[secret]] [[never]]',
        '[bad](/unknown/?token=' +
          secret +
          ') [credentials](https://a:' +
          secret +
          '@example.org/another/)',
        '![image](/lock/photo.png)',
      ].join('\n'),
    ),
  )
  const result = await pushReview(root, commit(), undefined)
  assert.equal(result.articles, 1)
  assert.equal(result.base, '')
  assert(!JSON.stringify(result).includes(secret))
  assert(!JSON.stringify(result).includes(privateName))
  assert.equal(result.issues.length, 7)
  assert.equal(result.issues.filter((i) => i.target === '').length, 6)
  for (const issue of result.issues.filter((i) => i.target === '')) {
    assert.equal(issue.from, -1)
    assert.equal(issue.to, -1)
    assert.deepEqual(issue.suggestions, [])
  }
})

test('changing a heading or removing shared media breaks unchanged posts and published work only', async (t) => {
  const { root, put, commit, drop } = repo(t)
  put('source/_collections/library.json', {
    books: [{ visibility: 'public', sections: [{ works: [{ slug: 'poem' }] }] }],
  })
  put('source/_works/poetry/poem.md', md('Poem', '![[second#Beginning]]'))
  put('source/_works/poetry/other.md', md('Other', '[[missing]]'))
  put(
    first,
    md('First', '[link](/second/#Beginning) ![shared](/img/old.webp)', 'cover: /img/old.webp\n'),
  )
  put(second, book)
  put('source/img/old.webp', word())
  const base = commit()
  put(second, book.replace('Beginning', 'Beginnings'))
  drop('source/img/old.webp')
  const result = await pushReview(root, commit(), base)
  assert.deepEqual(result.issues.map((i) => i.kind).sort(), ['anchor', 'cover', 'embed', 'image'])
  assert(result.issues.every((i) => i.blocking && !i.existing))
  assert(
    result.issues
      .filter((i) => i.target === 'Beginning')
      .every((i) => i.suggestions.includes('Beginnings')),
  )
})

test('non-site repositories are empty, missing objects and cancelled reviews fail without Git output', async (t) => {
  const { root, put, commit, git } = repo(t)
  put('README.md', word())
  const head = commit()
  assert.deepEqual(await pushReview(root, head, ''), { head, base: '', issues: [], articles: 0 })
  const denied = /^Error: 無法完整檢查待推送的文章引用/
  for (const id of ['HEAD', '--help', '0'.repeat(40), git('rev-parse', 'HEAD^{tree}')])
    await assert.rejects(pushReview(root, id, ''), denied)
  await assert.rejects(pushReview(root, head, '1'.repeat(40)), denied)
  await assert.rejects(
    pushReview(root, head, '', () => false),
    /工作區已切換/,
  )
})

test('commit identity is not affected by Git replacements, duplicates and broken metadata have no edit', async (t) => {
  const { root, put, commit, git } = repo(t)
  put(first, md('First', '[[nothing]]'))
  const base = commit()
  put(first, md('First', '[ok](/)'))
  put('source/_posts/else/first.md', md('Duplicate', ''))
  put('source/_posts/invalid.md', '---\ntitle: [\n---\n')
  const head = commit()
  git('replace', head, base)
  const report = await pushReview(root, head, undefined)
  assert.deepEqual(report.issues.map((i) => i.kind).sort(), ['duplicate', 'metadata'])
  assert(report.issues.every((i) => i.from === -1 && i.to === -1 && !i.existing && i.blocking))
})
test('removed relative routes block, unknown dynamic routes only warn, and new ambiguous titles break wiki links', async (t) => {
  const { root, put, drop, commit } = repo(t)
  put(first, md('First', '[local](../second/) [[Guide]]'))
  put(second, book)
  const base = commit()
  drop(second)
  put('source/_posts/moved.md', book)
  put('source/_posts/another.md', md('Guide', 'Extra'))
  put(first, md('First', '[local](../second/) [[Guide]] [custom](/custom/branch/)'))
  const { issues } = await pushReview(root, commit(), base)
  assert.equal(issues.length, 3)
  assert.equal(issues.find((i) => i.target === '../second/')?.blocking, true)
  assert.equal(issues.find((i) => i.target === 'Guide')?.blocking, true)
  assert.equal(issues.find((i) => i.target === '/custom/branch/')?.blocking, false)
})
