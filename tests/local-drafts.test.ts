import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { project, word } from './temporary'
import { Workspace } from '../src/main/workspace'
import { localDraft } from '../src/main/local-drafts'
import { localDraftRequest, type LocalDraft, type LocalDraftResult } from '../src/shared/local-drafts'
import { hash, read } from '../src/main/store'
import { makeMarkdown, split, validate } from '../src/shared/model'

const refOf = ({ id, version }: LocalDraft) => ({ id, version })
function saved(result: LocalDraftResult) {
  assert.ok('draft' in result)
  return result.draft
}
function workspace(t: TestContext) {
  const base = project(t)
  const w = new Workspace(base.root, base.profile, undefined, true)
  t.after(() => w.close())
  const run = (input: object) => localDraft(w, localDraftRequest.parse({ root: w.root, ...input }))
  return { ...base, w, run }
}

test('local drafts survive reopening, isolated from site files, identity and Cloud plans', (t) => {
  const { w, root, profile, run } = workspace(t)
  const title = word(),
    body = word()
  const before = fs.readdirSync(root, { recursive: true })
  const catalog = w.list()
  const draft = saved(run({ action: 'save', title, body }))
  assert.deepEqual(w.list(), catalog)
  assert.deepEqual(fs.readdirSync(root, { recursive: true }), before)
  assert.equal(fs.existsSync(w.store.data('plans')), false)
  const ref = refOf(draft)
  const listed = run({ action: 'list' })
  assert.ok('items' in listed && listed.items.length === 1 && !('body' in listed.items[0]))
  assert.deepEqual(saved(run({ action: 'save', title, body, ref })), draft)
  w.close()
  assert.throws(() => run({ action: 'save', title, body: word(), ref }))
  const again = new Workspace(root, profile, undefined, true)
  t.after(() => again.close())
  assert.deepEqual(saved(localDraft(again, { action: 'open', root: again.root, ref })), draft)
  const other = new Workspace(project(t).root, profile, undefined, true)
  t.after(() => other.close())
  assert.deepEqual(localDraft(other, { action: 'list', root: other.root }), { items: [], skipped: 0 })
  assert.throws(() => localDraft(other, { action: 'open', root: again.root, ref }), /WORKSPACE/)
})

test('reject stale edits, archive conflicts and future fields without losing either copy', (t) => {
  const { w, run } = workspace(t)
  const title = word(),
    body = word()
  const first = saved(run({ action: 'save', title, body }))
  const ref = refOf(first)
  const next = saved(run({ action: 'save', ref, title, body: word() }))
  assert.throws(() => run({ action: 'save', ref, title, body }), /STALE/)
  assert.throws(() => run({ action: 'archive', ref, archived: true }), /STALE/)
  const copy = saved(run({ action: 'save', title, body }))
  assert.notEqual(copy.id, next.id)
  const archived = saved(run({ action: 'archive', ref: refOf(next), archived: true }))
  assert.throws(() => run({ action: 'save', ref: refOf(archived), title, body }), /STALE/)
  const restored = saved(run({ action: 'archive', ref: refOf(archived), archived: false }))
  assert.equal(restored.body, next.body)
  const file = w.store.data('local-drafts/' + restored.id + '.json')
  const unknown = JSON.stringify({ ...JSON.parse(read(file)), extra: word() })
  fs.writeFileSync(file, unknown)
  assert.throws(
    () => run({ action: 'save', ref: { id: restored.id, version: hash(unknown) }, title, body }),
    /INVALID/,
  )
  assert.equal(read(file), unknown)
  const listed = run({ action: 'list' })
  assert.ok('items' in listed && listed.items.length === 1 && listed.skipped === 1)
})

test('copy only ordinary saved Markdown by version, export once to a fresh non-published slug', (t) => {
  const { w, run, put } = workspace(t)
  const title = word(),
    body = word() + '\r\n' + word(),
    tags = [word()],
    slug = word()
  const source = w.create({ kind: 'draft', slug, fields: { title, tags }, body })
  const request = { action: 'import', copy: true, path: source.path, version: source.version }
  assert.throws(() => run({ ...request, copy: false }))
  const draft = saved(run(request))
  assert.equal(draft.body, body)
  assert.equal(draft.title, title)
  assert.equal(w.open(source.path).raw, source.raw)
  const ref = refOf(draft)
  const target = word(),
    category = word()
  const out = { action: 'export', copy: true, slug: target, ref, category }
  assert.throws(() => run({ ...out, copy: undefined }))
  assert.throws(() => run({ ...out, slug: '../' + word() }))
  assert.throws(() => run({ ...out, slug }))
  const file = 'source/_drafts/' + target + '.md'
  assert.deepEqual(run(out), { exported: file })
  assert.equal(w.require(file).kind, 'draft')
  const text = w.open(file).raw
  assert.equal(split(text).body, body)
  assert.deepEqual(validate(file, 'draft', text), { title, categories: [category] })
  assert.throws(() => run(out))
  assert.equal(w.open(file).raw, text)
  assert.deepEqual(saved(run({ action: 'open', ref })), draft)
  put(source.path, makeMarkdown({ title }, word()))
  assert.throws(() => run(request), /STALE/)
  const stale = saved(run({ action: 'save', ref, title, body: word() }))
  assert.throws(() => run({ ...out, slug: word() }), /STALE/)
  assert.notEqual(stale.version, ref.version)
})

test('reject protected sources, malformed drafts and hard links without disclosing text', (t) => {
  const { w, run, put } = workspace(t)
  const body = word(),
    secret = word()
  const raw = makeMarkdown({ title: word(), password: secret }, body)
  for (const folder of ['_drafts', '_protected/_drafts', '_posts']) {
    const file = 'source/' + folder + '/' + word() + '.md'
    put(file, raw)
    w.scan()
    assert.throws(
      () => run({ action: 'import', copy: true, path: file, version: hash(raw) }),
      (e) => String(e).includes('SOURCE') && !String(e).includes(body) && !String(e).includes(secret),
    )
  }
  const draft = saved(run({ action: 'save', title: word(), body }))
  const file = w.store.data('local-drafts/' + draft.id + '.json')
  fs.linkSync(file, w.store.data(word()))
  assert.throws(() => run({ action: 'open', ref: refOf(draft) }), /INVALID/)
})

test('require trusted, settled writer and profile outside any worktree', (t) => {
  const { root, profile } = project(t)
  const request = { action: 'save', root, title: word(), body: word() } as const
  const readonly = new Workspace(root, profile)
  t.after(() => readonly.close())
  assert.throws(() => localDraft(readonly, request))
  readonly.close()
  const nested = new Workspace(root, path.join(root, word()), undefined, true)
  t.after(() => nested.close())
  assert.throws(() => localDraft(nested, request), /LOCATION/)
  assert.equal(fs.existsSync(nested.store.data('local-drafts')), false)
  nested.close()
  const w = new Workspace(root, profile, undefined, true)
  t.after(() => w.close())
  const git = path.join(profile, '.git')
  fs.writeFileSync(git, word())
  assert.throws(() => localDraft(w, request), /LOCATION/)
  fs.unlinkSync(git)
  fs.writeFileSync(w.store.data('pending.json'), word())
  assert.throws(() => localDraft(w, request))
  assert.equal(fs.existsSync(w.store.data('local-drafts')), false)
})

test('reject linked storage and stop after a lost workspace lock', (t) => {
  const { w, run, root } = workspace(t)
  const request = { action: 'save', title: word(), body: word() }
  const link = w.store.data('local-drafts')
  const before = fs.readdirSync(root)
  fs.symlinkSync(root, link, process.platform === 'win32' ? 'junction' : 'dir')
  try {
    assert.throws(() => run(request))
    assert.deepEqual(fs.readdirSync(root), before)
  } finally {
    fs.unlinkSync(link)
  }
  const draft = saved(run(request))
  const file = w.store.data('local-drafts/' + draft.id + '.json')
  const lock = w.store.folder + '.lock'
  fs.utimesSync(lock, 1, 1)
  assert.throws(() => run({ ...request, body: word(), ref: refOf(draft) }), /工作區鎖/)
  assert.equal(hash(read(file)), draft.version)
})
