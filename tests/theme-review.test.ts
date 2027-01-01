import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test, type TestContext } from 'node:test'
import { pageIds } from '../src/shared/appearance-schema'
import { makeMarkdown } from '../src/shared/model'
import { starter } from '../src/main/starter'
import { project, word } from './temporary'

function setup(t: TestContext, modern = true) {
  const site = project(t)
  const candidate = project(t)
  const key = word()
  const to = modern ? '0.2.0-beta' : '0.1.0-beta'
  const name = 'src/lib/site.json'
  const plan = {
    from: '0.1.0-beta',
    to,
    commit: null,
    added: [],
    changed: ['package.json', 'src/components/HomePage.astro'],
    removed: [],
    conflicts: [],
    settings: [name],
  }
  site.put('theme.lock.json', { version: plan.from })
  candidate.put('package.json', {
    ...candidate.manifest,
    asterquire: { ...candidate.manifest.asterquire, version: to },
  })
  for (const p of [site, candidate]) {
    p.put('src/lib/navigation.json', [])
    p.put('src/lib/appearance.json', {
      version: 1,
      fonts: {},
      overrides: [],
      blocks: {},
      syntax: {},
      features: {},
      pages: pageIds.map((id) => ({ id, enabled: true, nav: true })),
      images: { enabled: true, quality: 80, maxWidth: 1440 },
      shelf: { mode: 'auto', limit: 5, label: '', cards: [] },
    })
    p.put('src/lib/page-intros.json', {})
    p.put('src/lib/presentation.json', {})
    p.put('src/lib/category-settings.mjs', '')
    p.put('assets/custom.css', '')
  }
  const args = modern ? [candidate.root, '--site', site.root] : [candidate.root]
  const expected = modern ? candidate : site
  expected.put(
    'scripts/theme.mjs',
    [
      "import assert from 'node:assert/strict'",
      'assert.deepEqual(process.argv.slice(3),' + JSON.stringify(args) + ')',
      'console.log(' + JSON.stringify(JSON.stringify(plan)) + ')',
    ].join('\n'),
  )
  if (modern) {
    site.put('scripts/theme.mjs', 'process.exit(1)')
    candidate.put('src/content.config.ts', fs.readFileSync('contracts/blog-fiction.txt', 'utf8'))
  }
  site.put(name, { subtitle: key, custom: key, tags: '1' })
  candidate.put(name, { subtitle: '', tags: true, language: 'en' })
  site.put('source/_posts/' + word() + '.md', makeMarkdown({ title: key }, key))
  site.put('source/_protected/.post-passwords.json', key)
  const run = (action: 'plan' | 'apply', token?: string) =>
    starter(
      {
        action,
        root: site.root,
        source: candidate.root,
        token,
      },
      async (detail) => detail.includes(expected.root),
    )
  return { site, candidate, name, key, run }
}
test('review runs trusted candidate with --site, redacts setting values and binds approval to the reviewed site', async (t) => {
  const { site, name, key, run } = setup(t)
  const result = await run('plan')
  const report = result.compatibility!
  assert.equal(report.blocked, false)
  assert.equal(report.count.posts, 1)
  assert.ok(report.gained.includes('timelineGroups'))
  assert.ok(report.affected.includes('home'))
  assert.equal(report.dependencies, true)
  const row = report.settingsDiff.find((r) => r.file === name)!
  assert.deepEqual(row.changed, ['subtitle'])
  assert.deepEqual(row.missing, ['language'])
  assert.deepEqual(row.types, ['tags'])
  assert.equal(row.extra, 1)
  assert.ok(row.newDefault)
  assert.ok(!JSON.stringify(result).includes(key))
  site.put(name, { subtitle: word(), custom: key, tags: '1' })
  await assert.rejects(run('apply', result.token))
  const review = await run('plan')
  await run('apply', review.token)
  site.put('source/_posts/' + word() + '.md', makeMarkdown({ title: key }, key))
  await assert.rejects(run('apply', review.token))
})
test('a legacy candidate keeps the installed CLI, rejects unsupported data and blocks unsafe private drafts', async (t) => {
  const { site, run, key } = setup(t, false)
  const initial = await run('plan')
  assert.equal(initial.compatibility?.blocked, false)
  await run('apply', initial.token)
  site.put('source/about/timeline.yml', 'groups: []\n')
  site.put('source/_protected/_posts/' + word() + '.md', makeMarkdown({ title: key, draft: true }, key))
  const result = await run('plan')
  assert.equal(result.compatibility?.blocked, true)
  assert.ok(result.compatibility?.warnings.includes('timeline'))
  assert.ok(result.compatibility?.warnings.includes('locked'))
  assert.ok(!JSON.stringify(result).includes(key))
  await assert.rejects(run('apply', result.token))
})
