import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { randomUUID } from 'node:crypto'
import { Workspace } from '../src/main/workspace'
import { applyText, cancelText, findText, previewText, undoText } from '../src/main/site-search'
import { scanLines } from '../src/main/search-worker'
import { searchOptions, selection, type SearchOptions } from '../src/shared/site-search'
import { project, word } from './temporary'

const options: SearchOptions = {
  query: 'Orchid',
  regex: false,
  exact: true,
  private: false,
  code: true,
  replacement: 'rose',
}
const a = 'src/a.txt',
  b = 'src/b.txt'
function fixture(t: TestContext, trusted = true) {
  const data = project(t)
  data.put(a, '🌸 Orchid Orchid\r\nnext\r\n')
  data.put(b, 'Orchid')
  const w = new Workspace(data.root, data.profile, undefined, trusted)
  t.after(() => w.close())
  return { w, ...data }
}

test('review one same-line occurrence and a second file, commit once and undo both byte for byte', async (t) => {
  const { w } = fixture(t)
  const before = [w.open(a).raw, w.open(b).raw]
  const page = await findText(w, options, [])
  assert.deepEqual(
    page.hits.map((r) => [r.path, r.column]),
    [
      [a, 4],
      [a, 11],
      [b, 1],
    ],
  )
  assert.deepEqual(page.hits[1].context, [{ line: 2, text: 'next' }])
  const review = previewText(w, page.token!, [2, 1])
  assert.deepEqual(
    review.files.find((f) => f.path === a)?.lines.map((l) => l.text),
    ['🌸 Orchid Orchid', '🌸 Orchid rose'],
  )
  assert.equal(w.open(a).raw, before[0])
  assert.throws(() => applyText(w, page.token!))
  const receipt = applyText(w, review.token)
  assert.equal(w.open(a).raw, '🌸 Orchid rose\r\nnext\r\n')
  assert.equal(w.open(b).raw, 'rose')
  assert.equal(w.store.history()[0].files.length, 2)
  assert.throws(() => applyText(w, review.token))
  undoText(w, receipt)
  assert.deepEqual([w.open(a).raw, w.open(b).raw], before)
  assert.throws(() => undoText(w, receipt))
})

test('regex groups, literal metacharacters, line offsets, deletion and limits', async () => {
  const scan = (raw: string, override: Partial<SearchOptions>) =>
    scanLines(
      { ...options, ...override },
      [{ raw, path: a, bodyStart: 0 }],
      new AbortController().signal,
    )
  const [hit] = await scan('a\r\nOrchid-23', {
    query: '(?<flower>orchid)-(\\d+)',
    regex: true,
    exact: false,
    replacement: '$2 $<flower> $$ $&',
  })
  assert.deepEqual([hit.line, hit.column, hit.offset, hit.insert], [2, 1, 3, '23 Orchid $ Orchid-23'])
  assert.equal((await scan('.*+', { query: '.*+', replacement: '$1' }))[0].insert, '$1')
  assert.equal((await scan('Orchid', { replacement: '' }))[0].insert, '')
  assert.equal((await scan('Orchid' + 'a'.repeat(1000), {}))[0].insert, undefined)
  await assert.rejects(scan('x', { regex: true, query: '(' }), /SEARCH_PATTERN/)
  await assert.rejects(scan('x', { regex: true, query: '^' }), /SEARCH_EMPTY/)
  assert.equal(searchOptions.safeParse({ ...options, query: 'a\nb' }).success, false)
  assert.equal(selection.safeParse({ token: randomUUID(), indices: [250] }).success, false)
})

test('catastrophic patterns are terminated and a subsequent search still works', async (t) => {
  const { w } = fixture(t)
  await assert.rejects(
    scanLines(
      { ...options, regex: true, query: '^(a+)+$' },
      [{ path: a, bodyStart: 0, raw: 'a'.repeat(10000) + '!' }],
      new AbortController().signal,
      120,
    ),
    /SEARCH_TIMEOUT/,
  )
  const replaced = findText(w, options, [])
  const next = findText(w, options, [])
  await assert.rejects(replaced, /SEARCH_CANCELLED/)
  assert.equal((await next).hits.length, 3)
})

test('stale results, changed selection and external writes cannot authorize an old batch', async (t) => {
  const { w, put } = fixture(t)
  const first = await findText(w, options, [])
  const page = await findText(w, options, [])
  assert.throws(() => previewText(w, first.token!, [0]))
  assert.throws(() => previewText(w, page.token!, [4]))
  const old = previewText(w, page.token!, [0])
  const review = previewText(w, page.token!, [0, 2])
  assert.throws(() => applyText(w, old.token))
  put(b, 'external')
  assert.throws(() => applyText(w, review.token))
  assert.match(w.open(a).raw, /Orchid Orchid/)
  assert.equal(w.open(b).raw, 'external')
  assert.throws(() => previewText(w, page.token!, [2]))
})

test('undo never overwrites later edits or partially reverts', async (t) => {
  const { w, put } = fixture(t)
  const page = await findText(w, options, [])
  const id = applyText(w, previewText(w, page.token!, [0, 2]).token)
  put(b, 'external')
  assert.throws(() => undoText(w, id))
  assert.match(w.open(a).raw, /rose Orchid/)
  assert.equal(w.open(b).raw, 'external')
})

test('private originals opt in, legacy credentials stay hidden, unsaved buffers are read-only', async (t) => {
  const { w, put } = fixture(t)
  const slug = word()
  const draft = w.create({ kind: 'draft', slug, fields: { title: word() }, body: 'Orchid' })
  put('src/example.txt', 'Orchid\nAPI_TOKEN = ' + randomUUID())
  w.scan()
  const settings = { ...options, code: false, private: true }
  assert.equal((await findText(w, options, [])).hits.length, 3)
  assert.equal((await findText(w, settings, [])).hits[0].sensitive, true)
  const date = new Date().toISOString().slice(0, 10)
  const post = w.move(draft, 'post', slug, date)
  const secret = randomUUID()
  const locked = w.move(post, 'locked', slug, date, secret)
  assert.equal((await findText(w, options, [])).hits.length, 3)
  assert.equal((await findText(w, { ...settings, query: secret }, [])).hits.length, 0)
  const pending = { ...locked, raw: locked.raw.replace('Orchid', 'unsaved') }
  const result = await findText(w, { ...settings, query: 'unsaved' }, [pending])
  assert.equal(result.hits.length, 1)
  assert.equal(result.token, undefined)
  const page = await findText(w, settings, [])
  const review = previewText(w, page.token!, [0])
  w.backup([pending])
  assert.throws(() => applyText(w, review.token), /SEARCH_PENDING/)
  assert.equal(w.open(locked.path).raw, locked.raw)
})

test('lock and write authorization are required even with a valid review', async (t) => {
  const { w } = fixture(t)
  const page = await findText(w, options, [])
  const review = previewText(w, page.token!, [1])
  w.close()
  assert.throws(() => applyText(w, review.token))
  const { w: reader } = fixture(t, false)
  const readOnly = await findText(reader, options, [])
  assert.equal(readOnly.token, undefined)
  assert.throws(() => previewText(reader, page.token!, [0]))
})

test('bounded results and invalid document structure block unsafe writes', async (t) => {
  const { w, put } = fixture(t)
  put(a, 'Orchid\n'.repeat(251))
  w.scan()
  const page = await findText(w, options, [])
  assert.equal(page.hits.length, 250)
  assert.equal(page.truncated, true)
  const draft = w.create({ kind: 'draft', slug: word(), fields: { title: word() }, body: 'Orchid' })
  const invalid = await findText(
    w,
    { ...options, private: true, code: false, query: '---', replacement: '' },
    [],
  )
  assert.throws(() => previewText(w, invalid.token!, [0]), /SEARCH_INVALID/)
  assert.equal(w.open(draft.path).raw, draft.raw)
})

test('cancel invalidates a reviewed batch and article timestamps are part of the visible diff', async (t) => {
  const { w } = fixture(t)
  const slug = word()
  const draft = w.create({ kind: 'draft', slug, fields: { title: word() }, body: 'Orchid Orchid' })
  const post = w.move(draft, 'post', slug, new Date().toISOString().slice(0, 10))
  const find = async () => {
    const page = await findText(w, { ...options, code: false, replacement: '' }, [])
    assert.throws(() => previewText(w, page.token!, [1, 1]))
    return previewText(w, page.token!, [1])
  }
  const cancelled = await find()
  cancelText(w)
  assert.throws(() => applyText(w, cancelled.token))
  const review = await find()
  assert.equal(review.files[0].path, post.path)
  const id = applyText(w, review.token)
  const saved = w.open(post.path).raw
  assert.match(saved, /Orchid (?:\n|$)/)
  for (const row of review.files[0].lines.filter((l) => l.added))
    assert.equal(saved.split('\n')[row.line - 1], row.text)
  undoText(w, id)
  assert.equal(w.open(post.path).raw, post.raw)
})
