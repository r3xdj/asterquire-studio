import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { linkedSection, linkTarget, wikiAt } from '../src/shared/editor-links'
import type { Opened } from '../src/shared/model'
import { localOrigin } from '../src/shared/site-origin'
import { EditorPlaces } from '../src/ui/editor-places'
import { word } from './temporary'

function opened(): Opened {
  const slug = word()
  return {
    id: randomUUID(),
    slug,
    kind: 'post',
    raw: word(),
    title: word(),
    path: 'source/_posts/' + slug + '.md',
    categories: [],
    series: '',
    words: 1,
    date: '',
    version: randomUUID(),
  }
}
test('Only verified site links become editor routes, including anchors, base and dated paths', () => {
  const doc = opened(),
    to = opened(),
    site = 'https://example.org'
  const go = (raw: string) => linkTarget({ raw, image: false }, doc, [doc, to], site, '/notes/')
  const part = word()
  for (const prefix of ['/', '../', site + '/notes/', site + '/2024/08/01/']) {
    assert.deepEqual(go(prefix + encodeURIComponent(to.slug) + '/#' + encodeURIComponent(part)), {
      kind: 'entry',
      entry: to,
      section: part,
      wiki: false,
    })
  }
  assert.deepEqual(go('#' + part), { kind: 'entry', entry: doc, section: part, wiki: false })
  assert.equal(go('https://example.org.example.net/' + to.slug).kind, 'browser')
  for (const raw of [
    'file:///tmp',
    'javascript:alert(1)',
    'https://name@example.net',
    '//host\\file',
    localOrigin + '/',
  ])
    assert.equal(go(raw).kind, 'error')
  assert.deepEqual(go('/img/folder/test%20file.png?name=1'), {
    kind: 'image',
    name: 'folder/test file.png',
    global: true,
  })
  assert.deepEqual(go('assets/image.jpg'), { kind: 'image', name: 'assets/image.jpg', global: false })
  assert.equal(go('https://example.net/picture.png').kind, 'browser')
})
test('Wiki aliases and embedded sections respect unpublished targets and code escapes', () => {
  const doc = opened(),
    to = opened(),
    title = word(),
    body = '![[' + to.slug + '#' + title + '|' + word() + ']]'
  const link = wikiAt(body, body.length - 3)!
  assert.equal(wikiAt('\\' + body, 4), undefined)
  assert.deepEqual(linkTarget(link, doc, [to], localOrigin), {
    kind: 'entry',
    entry: to,
    section: title,
    wiki: true,
  })
  assert.equal(linkTarget(link, doc, [{ ...to, unpublished: true }], localOrigin).kind, 'error')
  const heading = {
    type: 'heading' as const,
    text: title,
    id: title + '-1',
    level: 2,
    line: 12,
    key: title + '-1',
  }
  assert.equal(linkedSection([heading], title, true), heading)
  assert.equal(linkedSection([heading], title, false), undefined)
  assert.equal(linkedSection([heading], heading.id, false), heading)
})
test('Resume only exact document versions and backup bytes, keeping private text and paths out of preferences', async () => {
  const doc = opened(),
    other = opened(),
    live = new EditorPlaces()
  const mark = {
    anchor: 2,
    head: 1,
    page: 124,
    scroll: 4,
    width: 640,
    height: 800,
    left: 0,
    raw: false,
  }
  live.set(doc, mark)
  live.set(other, { ...mark, raw: true })
  const snapshot = await live.save([doc, other], doc.id, [doc], new Set())
  const serialized = JSON.stringify(snapshot)
  for (const d of [doc, other])
    for (const value of [d.path, d.title, d.raw]) assert.ok(!serialized.includes(value))
  const restored = new EditorPlaces()
  assert.equal(await restored.load(snapshot, [doc, other], [doc], new Set()), doc)
  assert.deepEqual(restored.get(doc, false), mark)
  assert.equal(restored.get(doc, true), undefined)
  assert.deepEqual(restored.get(other, true), { ...mark, raw: true })
  for (const changed of [
    { ...doc, version: randomUUID() },
    { ...doc, raw: word() },
  ]) {
    const fallback = new EditorPlaces()
    await fallback.load(snapshot, [changed], [changed], new Set())
    assert.equal(fallback.get(changed, false), undefined)
  }
  const blocked = new EditorPlaces()
  await blocked.load(snapshot, [doc, other], [], new Set([other.id]))
  assert.equal(blocked.get(doc, false), undefined)
  assert.equal(blocked.get(other, true), undefined)
})
