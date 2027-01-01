import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { batch } from '../src/main/batch'
import { Workspace } from '../src/main/workspace'
import { inspectTheme } from '../src/main/contract'
import { initialDesign, insertBlock, moveBlock, resolveLayout } from '../src/shared/designer'
import { readSiteFields, changeSiteFields, services, siteConfig } from '../src/shared/site-settings'
import { threeWay } from '../src/shared/merge'
import { project, word } from './temporary'

test('format 1 accepts the supported Theme releases and stops at the next minor', (t) => {
  const { root, put, manifest } = project(t)
  for (const version of ['0.1.0-beta', '0.2.0-beta', '0.2.1-beta', '0.2.1']) {
    manifest.asterquire.version = version
    put('package.json', manifest)
    assert.equal(inspectTheme(root).themeVersion, version)
  }
  for (const version of ['0.3.0-alpha', '0.3.0-beta', '0.3.0', '1.0.0']) {
    manifest.asterquire.version = version
    put('package.json', manifest)
    assert.throws(() => inspectTheme(root))
  }
})

test('unknown or changed capabilities prevent writing', (t) => {
  const { root, profile, put, manifest } = project(t)
  assert.equal(inspectTheme(root).themeVersion, manifest.asterquire.version)
  const w = new Workspace(root, profile, undefined, true)
  try {
    manifest.asterquire.format++
    put('package.json', manifest)
    assert.throws(() =>
      w.create({ kind: 'draft', slug: word(), fields: { title: word() }, body: word() }),
    )
    assert.throws(() => inspectTheme(root))
    manifest.asterquire.format--
    manifest.asterquire.capabilities = []
    put('package.json', manifest)
    assert.throws(() => inspectTheme(root))
  } finally {
    w.close()
  }
})
test('draft, long form, monthly publication, image moves and password disclosure gate', (t) => {
  const { root, profile } = project(t)
  const w = new Workspace(root, profile, undefined, true)
  try {
    const slug = word()
    const draft = w.create({
      kind: 'draft',
      slug,
      fields: { title: word() },
      body: Array.from({ length: 2048 }, word).join('\n'),
    })
    const bytes = fs.readFileSync('dist/asterquire.png')
    w.importImage(draft.path, bytes)
    const date = new Date().toISOString().slice(0, 10)
    const published = w.move(draft, 'post', slug, date)
    assert.ok(published.path.includes(date.slice(0, 7)))
    const secret = randomUUID()
    const locked = w.move(published, 'locked', slug, date, secret)
    assert.ok(!locked.raw.includes(secret))
    assert.equal(w.assets(locked.path).length, 1)
    assert.throws(() => w.move(locked, 'post', slug))
    assert.throws(() => w.importImage(locked.path, bytes, true))
    assert.ok(!fs.existsSync(path.join(root, published.path)))
    const visible = w.move(locked, 'post', slug, date, undefined, true)
    assert.ok(visible.raw.includes(draft.raw.split('\n').at(-2)!))
    assert.equal(w.assets(visible.path).length, 1)
  } finally {
    w.close()
  }
})
test('locked index articles never share the attachment root of sibling articles', (t) => {
  const { root, profile, put } = project(t)
  const cases = [
    ['_drafts', 'locked-draft', '_drafts/index'],
    ['_posts/2026-12', 'locked', '_posts/2026-12/index'],
    ['stickies/note', 'private-page', 'stickies/note'],
  ]
  const base = 'source/_protected/'
  for (const [folder, , assets] of cases) {
    put(base + folder + '/index.md', '---\ntitle: ' + word() + '\n---\n')
    put(base + assets + '/own.png')
    if (assets !== folder) put(base + folder + '/sibling/other.png')
  }
  const w = new Workspace(root, profile, undefined, true)
  try {
    for (const [folder, kind, assets] of cases) {
      const file = base + folder + '/index.md'
      assert.equal(w.require(file).kind, kind)
      assert.deepEqual(w.assets(file).map((a) => a.name), ['own.png'])
      const name = w.importImage(file, fs.readFileSync('dist/asterquire.png'))
      assert.ok(fs.existsSync(path.join(root, base, assets, name)))
    }
  } finally {
    w.close()
  }
})
test('manual edits, stale writes, backup recovery and history', (t) => {
  const { root, profile, put } = project(t)
  let w = new Workspace(root, profile, undefined, true)
  try {
    const draft = w.create({ kind: 'draft', slug: word(), fields: { title: word() }, body: word() })
    const changed = { ...draft, raw: draft.raw + word() }
    w.backup([changed])
    w.close()
    w = new Workspace(root, profile, undefined, true)
    assert.equal(w.buffers()[0].raw, changed.raw)
    w.save([changed])
    const save = w.history().find((h) => h.previews.includes(draft.path))!
    assert.ok(save)
    w.restore(save.id)
    assert.equal(w.open(draft.path).raw, draft.raw)
    const external = draft.raw + word()
    put(draft.path, external)
    assert.throws(() => w.save([changed]))
    assert.equal(fs.readFileSync(path.join(root, draft.path), 'utf8'), external)
    const diff = threeWay(draft.raw, changed.raw, external)!
    assert.equal(diff.conflicts.length, 1)
    assert.equal(diff.compose({ 0: 'disk' }), external)
  } finally {
    w.close()
  }
})
test('services validate before saving and preserve unknown fields', (t) => {
  const { root } = project(t)
  const data = JSON.parse(fs.readFileSync(path.join(root, services), 'utf8'))
  data.unknown = { name: word() }
  data.giscus.extra = word()
  const raw = JSON.stringify(data)
  assert.ok(readSiteFields(services, raw).length > 4)
  assert.throws(() => changeSiteFields(services, raw, { base: '..' }))
  assert.throws(() => changeSiteFields(services, raw, { 'giscus.repo': 'owner/site' }))
  const updated = JSON.parse(changeSiteFields(services, raw, { base: '/notes/' }))
  assert.deepEqual(updated, { ...data, base: '/notes/' })
  const config = JSON.stringify({ titles: { future: word() }, unknown: word() })
  assert.deepEqual(JSON.parse(changeSiteFields(siteConfig, config, { language: 'en' })), {
    ...JSON.parse(config),
    language: 'en',
  })
})
test('designer obeys required slots and article overrides without changing undo state', () => {
  const initial = initialDesign({})
  const added = insertBlock(initial, 'main', 'text')!
  const moved = moveBlock(added.data, added.id, 'profile')
  assert.equal(moved.sidebar[0].id, added.id)
  assert.equal(initial.main.length, 2)
  assert.equal(added.data.main.length, 3)
  assert.equal(moveBlock(initial, 'hero', 'profile'), initial)
  const category = word(),
    slug = word()
  moved.categories[category] = 'wide'
  assert.equal(resolveLayout(moved, slug, category + '/' + word()), 'wide')
  moved.overrides[slug] = 'reading'
  assert.equal(resolveLayout(moved, slug, category), 'reading')
})

test('batch operations revalidate a plan before any write and preserve the full revision', (t) => {
  const { root, profile, put } = project(t)
  const w = new Workspace(root, profile, undefined, true)
  try {
    const docs = Array.from({ length: 4 }, () =>
      w.create({ kind: 'draft', slug: word(), fields: { title: word() }, body: word() }),
    )
    const paths = docs.map((doc) => doc.path)
    const input = { paths, operation: 'series' as const, values: word(), start: 1 }
    const initial = batch(w, input)
    const edited = docs[2].raw + word()
    put(paths[2], edited)
    assert.throws(() => batch(w, { ...input, confirm: initial.fingerprint }))
    assert.equal(w.open(paths[0]).raw, docs[0].raw)
    assert.equal(w.open(paths[2]).raw, edited)
    const plan = batch(w, input)
    assert.equal(plan.summary.length, docs.length)
    batch(w, { ...input, confirm: plan.fingerprint })
    for (const [i, p] of paths.entries()) {
      const doc = w.open(p)
      assert.equal(doc.order, i + 1)
      assert.equal(doc.series, input.values)
    }
    const revision = w.history().find((h) => paths.every((p) => h.previews.includes(p)))!
    assert.ok(revision)
    w.restore(revision.id)
    for (const [i, p] of paths.entries()) assert.equal(w.open(p).raw, i === 2 ? edited : docs[i].raw)
  } finally {
    w.close()
  }
})
