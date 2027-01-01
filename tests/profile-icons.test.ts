import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stringify, parse } from 'yaml'
import {
  describeBadge,
  editableBadge,
  presets,
  domains,
  tools,
  catalog,
} from '../src/shared/profile-icons'
import { projectIconKind } from '../src/shared/project-icon'
import { word } from './temporary'

test('presets exclude retired labels while old icons survive editing and YAML round trips', () => {
  assert.deepEqual([...presets.keys()], [...tools, ...domains])
  for (const name of ['Cryptography', 'AI Safety', 'Algebra']) {
    assert.equal(presets.has(name), false)
    assert.equal(projectIconKind(name, catalog), 'catalog')
    const previous = describeBadge(name)
    assert.ok(previous.path)
    const edited = { ...editableBadge(name), name: word(), color: '#719294' }
    const restored = describeBadge(parse(stringify(edited)))
    assert.equal(restored.path, previous.path)
    assert.equal(restored.name, edited.name)
    assert.equal(restored.color, edited.color)

    const custom = { name }
    const badge = describeBadge(parse(stringify(custom)))
    assert.equal(badge.path, undefined)
    assert.equal(badge.symbol, name[0])
    assert.equal(badge.color, describeBadge({ name: word() }).color)
    const image = '/img/' + word() + '.svg'
    const decorated = describeBadge({ ...custom, image, color: edited.color })
    assert.equal(decorated.image, image)
    assert.equal(decorated.color, edited.color)
    assert.equal(decorated.path, undefined)
    assert.equal(describeBadge({ ...custom, icon: 'Astro' }).path, presets.get('Astro')?.path)
  }
})
