import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { stringify } from 'yaml'
import { project, word } from './temporary'
import { Workspace } from '../src/main/workspace'
import { inspectTheme } from '../src/main/contract'
import { configPath, dateTemplate } from '../src/shared/site-dates'
import { parseYAML, siteText, validate } from '../src/shared/model'
import { catalog } from '../src/shared/profile-icons'

const file = 'source/projects/projects.yml'
const schema = (name: string) => fs.readFileSync('contracts/blog-' + name + '.txt', 'utf8')
const group = () => ({
  id: word(),
  title: word(),
  items: [{ title: word(), kind: word(), description: word(), note: word() }],
})
test('project icon choices are optional and checked in the raw editor', () => {
  const data = group()
  const check = (icon?: string) =>
    validate(file, 'data', stringify({ groups: [{ ...data, items: [{ ...data.items[0], icon }] }] }))
  check()
  for (const icon of [...catalog.keys(), '🌙', '星', '👩‍🚀', '/img/筆記 2/logo.svg']) check(icon)
  for (const icon of [
    '',
    'https://example.org/p.png',
    '/img/../a.svg',
    '/img/.hidden/img.jpg',
    '/img//x.svg',
    '/img/dir/x.js',
    '🧭🧭',
  ])
    assert.throws(() => check(icon))
})
test('save and remove one icon without editing siblings, links or unknown fields', (t) => {
  const { root, profile, put } = project(t)
  const first = group(),
    second = group()
  const metadata = word()
  const initial = {
    groups: [
      {
        ...first,
        items: [
          { ...first.items[0], links: [{ label: word(), url: '/about/' }], [metadata]: word() },
          ...second.items,
        ],
      },
    ],
  }
  put(configPath, schema('fiction'))
  put(file, '# ' + metadata + '\n' + stringify(initial))
  const w = new Workspace(root, profile, undefined, true)
  try {
    const path = ['groups', 0, 'items', 0, 'icon']
    for (const icon of ['Astro', '🧑‍💻', '/img/icon.webp', undefined]) {
      const before = w.open(file)
      const { doc } = parseYAML(before.raw)
      if (icon) doc.setIn(path, icon)
      else doc.deleteIn(path)
      w.save([{ ...before, raw: siteText(before.raw, doc) }])
      const result = w.open(file)
      assert.ok(result.raw.includes('# ' + metadata))
      const actual = parseYAML(result.raw).fields
      const expected = structuredClone(initial)
      if (icon) Object.assign(expected.groups[0].items[0], { icon })
      assert.deepEqual(actual, expected)
    }
  } finally {
    w.close()
  }
})
test('all earlier contracts preserve ordinary projects and reject unsupported icon writes', (t) => {
  const { root, profile, put } = project(t)
  const group1 = group()
  const raw = stringify({ groups: [group1] })
  put(file, raw)
  for (const name of ['modular', 'grouped', 'filtered', 'fiction']) {
    for (const dates of [false, true]) {
      put(configPath, dates ? dateTemplate(configPath, schema(name)) : schema(name))
      const info = inspectTheme(root)
      assert.equal(info.projectIcons, name === 'fiction')
      assert.equal(info.timelineFilters, ['filtered', 'fiction'].includes(name))
      if (info.projectIcons) continue
      const w = new Workspace(root, profile, undefined, true)
      try {
        const next = stringify({
          groups: [{ ...group1, items: [{ ...group1.items[0], icon: 'Astro' }] }],
        })
        assert.throws(() => w.save([{ ...w.open(file), raw: next }]), /專案圖示/)
        assert.equal(w.open(file).raw, raw)
      } finally {
        w.close()
      }
    }
  }
})
