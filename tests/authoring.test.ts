import assert from 'node:assert/strict'
import { test } from 'node:test'
import { project as cloudSnapshot } from '../src/main/sync'
import { Workspace } from '../src/main/workspace'
import { localDay, reviewAfter, reviewQueue, updateReview } from '../src/shared/article-reviews'
import { makeMarkdown } from '../src/shared/model'
import { frameSize, validWidth } from '../src/shared/preview-width'
import { captureBody, templateChanged, templateSelection } from '../src/shared/template-preview'
import { project, word } from './temporary'

test('reviews use device-local dates, clamp month ends and advance from actual review day', () => {
  assert.equal(localDay(new Date(2028, 1, 29, 23, 59)), '2028-02-29')
  assert.equal(reviewAfter('2028-02-29', 12), '2029-02-28')
  assert.equal(reviewAfter('2027-08-31', 6), '2028-02-29')
  assert.equal(reviewAfter('2028-08-31', 6), '2029-02-28')
  assert.throws(() => reviewAfter('2027-02-29', 6))
  const id = word()
  const original = updateReview(undefined, id, { action: 'schedule', months: 6, next: '2028-02-29' })
  const updated = updateReview(original, id, { action: 'complete' }, '2028-03-15')
  assert.deepEqual(updated[id], { last: '2028-03-15', next: '2028-09-15', months: 6 })
  assert.equal(original[id].next, '2028-02-29')
  const once = updateReview(updated, id, { action: 'schedule', next: '2029-03-01' })
  assert.deepEqual(updateReview(once, id, { action: 'complete' }, '2029-03-03')[id], {
    next: '',
    last: '2029-03-03',
  })
  assert.deepEqual(updateReview(updated, id, { action: 'remove' }), {})
})

test('review queue follows article identity and stays out of content and Cloud', (t) => {
  const { root, profile } = project(t)
  const w = new Workspace(root, profile, undefined, true)
  t.after(() => w.close())
  const create = () =>
    w.create({ kind: 'draft', fields: { title: word() }, body: word(), slug: word() })
  const [a, b] = [create(), create()]
  const next = '2032-01-26'
  const dates = updateReview(updateReview(undefined, a.id, { action: 'schedule', next }), b.id, {
    action: 'schedule',
    next: '2031-06-11',
  })
  w.store.save('prefs.json', { articleReviews: dates })
  assert.equal(w.open(a.path).raw, a.raw)
  assert.deepEqual(
    reviewQueue(w.list(), dates, '2031-06-11').map(({ entry, due }) => [entry.id, due]),
    [
      [b.id, true],
      [a.id, false],
    ],
  )
  const moved = w.move(a, 'post', word(), localDay())
  const reopened = w.store.load('prefs.json', {})
  const local = { cards: [], pins: [], light: false, font: 16, spacing: 1.95 }
  const config = {
    repo: word(),
    plans: true,
    pins: true,
    settings: true,
    auto: true,
    board: true,
    templates: true,
    layout: true,
    paper: true,
  }
  const localReviews = { ...local, ...reopened }
  assert.deepEqual(cloudSnapshot(w, localReviews, config, {}), cloudSnapshot(w, local, config, {}))
  w.close()
  const fresh = new Workspace(root, profile, undefined, true)
  t.after(() => fresh.close())
  const prefs = fresh.store.load<{ articleReviews: unknown }>('prefs.json', { articleReviews: null })
  const active = reviewQueue(fresh.list(), prefs.articleReviews, next)
  assert.equal(active[1].entry.path, moved.path)
  assert.equal(active[1].due, true)
  assert.equal(reviewQueue(fresh.list(), { [a.id]: { next, extra: word() } }).length, 0)
  assert.throws(() => updateReview({ [a.id]: { next: 'invalid' } }, a.id, { action: 'remove' }))
})

test('capturing templates strips metadata and blocks protected or private body material', () => {
  const title = word(),
    body = word()
  const source = {
    kind: 'draft' as const,
    path: 'source/_drafts/' + word() + '.md',
    raw: makeMarkdown({ title, tags: [word()] }, body),
  }
  assert.deepEqual(captureBody(source), { ok: true, body })
  for (const kind of ['locked', 'locked-draft', 'private-page', 'code', 'data'] as const)
    assert.deepEqual(captureBody({ ...source, kind }), { ok: false, reason: 'protected' })
  for (const unsafe of ['password: ' + word(), '/home/' + word(), word().repeat(6000), '  ']) {
    const rejected = captureBody({ ...source, raw: makeMarkdown({ title }, unsafe) })
    assert.ok(!rejected.ok && !('body' in rejected))
  }
})

test('new article preview detects a replaced template or changed layout before applying', () => {
  const item = { name: word(), body: word(), preset: { mode: '' as const, category: word() } }
  const selection = templateSelection([item], item.name)
  assert.equal(templateChanged(selection, [structuredClone(item)]), false)
  assert.equal(templateChanged(selection, []), true)
  assert.equal(templateChanged(selection, [{ ...item, body: word() }]), true)
  item.preset.category = word()
  assert.equal(templateChanged(selection, [item]), true)
  assert.equal(templateChanged(templateSelection([], ''), [item]), false)
})

test('frame presets change the actual viewport and fit without widening a small display', () => {
  const bounds = { w: 600, h: 400 }
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((i) => frameSize(i, 880, bounds).viewport),
    [1440, 768, 390, 600, 880],
  )
  assert.deepEqual(frameSize(2, 880, bounds), { viewport: 390, factor: 1, height: 400, left: 105 })
  const large = frameSize(4, 1200, bounds)
  assert.equal(large.height, 800)
  assert.equal(large.factor, 0.5)
  for (const n of [NaN, Infinity, -1, 239, 3841, 512.5]) assert.equal(validWidth(n), false)
  for (const px of [240, 3840]) assert.equal(validWidth(px), true)
  assert.equal(frameSize(4, 0, bounds).viewport, 600)
  assert.equal(frameSize(1, 880, { w: 0, h: 0 }).height, 0)
})
