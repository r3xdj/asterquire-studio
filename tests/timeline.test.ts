import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { stringify } from 'yaml'
import { project, word } from './temporary'
import { Workspace } from '../src/main/workspace'
import { inspectTheme } from '../src/main/contract'
import { parseYAML, siteText, validate } from '../src/shared/model'
import { timelineLists, addTimelineGroup, moveTimelineEntry, editTags } from '../src/shared/topics'
import { configPath, dateTemplate } from '../src/shared/site-dates'

const file = 'source/about/timeline.yml'
const schema = (custom: boolean) =>
  fs.readFileSync(custom ? 'contracts/blog-fiction.txt' : 'contracts/blog-modular.txt', 'utf8')
const event = () => ({
  date: new Date().toISOString().slice(0, 7).replace('-', '/'),
  title: word(),
  tags: [word()],
})
const legacy = () => ({
  certificate: [event()],
  competition: [],
  activity: [{ ...event(), category: 'other' }],
})

test('both timeline contracts are recognized with and without update dates', (t) => {
  const { root, put } = project(t)
  for (const custom of [true, false]) {
    for (const dates of [true, false]) {
      const source = schema(custom)
      put(configPath, dates ? dateTemplate(configPath, source) : source)
      assert.equal(inspectTheme(root).timelineGroups, custom)
    }
  }
  put(configPath, schema(true).replace('category: z.string()', 'category: z.number()'))
  assert.throws(() => inspectTheme(root))
})

test('save from legacy site keeps fixed categories and rejects custom lists or categories atomically', (t) => {
  const { root, profile, put } = project(t)
  const entries = legacy()
  put(file, stringify(entries))
  const w = new Workspace(root, profile, undefined, true)
  try {
    const tag = word()
    entries.activity[0].tags.push(tag)
    w.save([{ ...w.open(file), raw: stringify(entries) }])
    const before = w.open(file)
    assert.ok(before.raw.includes(tag))
    assert.ok(!before.raw.includes('groups:'))
    for (const changes of [{ groups: [] }, { activity: [{ ...event(), category: word() }] }]) {
      assert.throws(() => w.save([{ ...before, raw: stringify({ ...entries, ...changes }) }]))
      assert.equal(w.open(file).raw, before.raw)
    }
  } finally {
    w.close()
  }
})

test('moving a legacy entry to a named group preserves author fields, comments and links to other lists', (t) => {
  const { root, profile, put } = project(t)
  put(configPath, schema(true))
  const id = word(),
    title = word(),
    category = word(),
    notes = word(),
    tag = word()
  const entries = { ...legacy(), [id]: notes }
  const raw = stringify(entries).replace('other', 'other # ' + notes)
  put(file, raw)
  const w = new Workspace(root, profile, undefined, true)
  try {
    const { doc } = parseYAML(raw)
    const source = timelineLists(doc, true)!.find((x) => x.source === 'activity')!
    const target = addTimelineGroup(doc, title)
    moveTimelineEntry(source.seq, 0, target)
    const base = ['groups', 0, 'items', 0]
    doc.setIn([...base, 'category'], category)
    doc.setIn([...base, id], notes)
    editTags(doc, base, [tag])
    const saved = siteText(raw, doc)
    w.save([{ ...w.open(file), raw: saved }])
    const result = w.open(file)
    assert.ok(result.raw.includes('# ' + notes))
    assert.deepEqual(parseYAML(result.raw).fields, {
      ...entries,
      activity: [],
      groups: [{ title, items: [{ ...entries.activity[0], category, tags: [tag], [id]: notes }] }],
    })
    assert.ok(result.topicTags?.includes(tag))
    assert.deepEqual(
      timelineLists(parseYAML(saved).doc, true)?.map((x) => x.source),
      [0, 'certificate'],
    )
    assert.equal(timelineLists(parseYAML(saved).doc, false), null)
    put(configPath, schema(false))
    assert.throws(() => w.save([{ ...result, raw: result.raw.replace(tag, word()) }]))
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), saved)
  } finally {
    w.close()
  }
})

test('blank timeline accepts custom text and optional categories and rejects incomplete edits', () => {
  const { doc } = parseYAML(stringify({ groups: [] }))
  assert.deepEqual(timelineLists(doc, true), [])
  const first = addTimelineGroup(doc, word())
  first.add(doc.createNode(event()))
  validate(file, 'data', doc.toString())
  for (const broken of [
    { date: '' },
    { title: ' ' },
    { category: ' ' },
    { category: word().repeat(5) },
    { tags: [''] },
  ]) {
    const raw = stringify({ groups: [{ title: word(), items: [{ ...event(), ...broken }] }] })
    assert.throws(() => validate(file, 'data', raw))
  }
})
