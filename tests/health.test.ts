import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { PublicationReview } from '../src/main/publication-review'
import { pageLinks } from '../src/main/page-links'
import { md } from '../src/main/outline'
import { publicationFlags, type Entry } from '../src/shared/model'
import { respectsLockedDrafts } from '../src/main/contract'

test('CI pins the paired theme to a full commit', () => {
  const workflow = fs.readFileSync('.github/workflows/check.yml', 'utf8')
  assert.match(workflow, /repository: r3xdj\/astro-theme-asterquire\s+ref: [0-9a-f]{40}\s/)
})

test('review only authored HTML, retaining line numbers without quoting content', () => {
  const lines: number[] = []
  const review = new PublicationReview((_, line, message, blocking, category) => {
    if (category !== 'html') return
    assert.equal(blocking, false)
    assert.ok(!message.includes('sample'))
    lines.push(line)
  })
  const e = { kind: 'locked', path: 'example.md' } as Entry
  const source = [
    '<details open><summary>sample</summary></details>',
    '',
    'Text <kbd>K</kbd>',
    'then <img src="/img/sample.png" alt="ok" onerror="sample">',
    '',
    '~~~html',
    '<script>sample</script>',
    '~~~',
    '',
    '<script>sample</script>',
    '',
    '<iframe src="https://example.org"></iframe>',
    '',
    '`<style>`',
  ].join('\n')
  Array.from(review.markdown(e, md.parse(source, {}), source, 1))
  assert.deepEqual(lines, [4, 10])
  pageLinks(
    undefined,
    { ...e, kind: 'data', path: 'source/projects/projects.yml' },
    'projects:\n  - description: |\n      <iframe src="https://example.org"></iframe>\n',
    md,
    review,
  )
  assert.deepEqual(lines, [4, 10, 3])
})

test('unknown sealers trigger a warning, known Asterquire scripts exclude hidden locked pages', () => {
  for (const kind of ['locked', 'private-page'] as const) {
    assert.deepEqual(publicationFlags(kind, { draft: true }), {
      unpublished: false,
      ignoredDraft: true,
    })
    assert.deepEqual(publicationFlags(kind, { published: false }, true), {
      unpublished: true,
      ignoredDraft: false,
    })
  }
  const root = process.env.ASTERQUIRE_THEME
  if (root && fs.existsSync(path.join(root, 'src/lib/content-html.mjs'))) {
    assert.ok(respectsLockedDrafts(root))
    const code = (file: string) => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
    assert.equal(code('src/main/content-html.mjs'), code(path.join(root, 'src/lib/content-html.mjs')))
  }
})
