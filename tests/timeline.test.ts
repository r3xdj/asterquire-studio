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
import { editTimelineFilter, timelineFilter, editableTimelineFilters } from '../src/shared/topics'
import { counts, monthOf } from '../src/shared/site-data'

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

const grouped = () => fs.readFileSync('contracts/blog-grouped.txt', 'utf8')
test('three timeline contracts are recognized with and without update dates', (t) => {
  const { root, put } = project(t)
  for (const source of [schema(false), grouped(), schema(true)]) {
    for (const dates of [true, false]) {
      put(configPath, dates ? dateTemplate(configPath, source) : source)
      const info = inspectTheme(root)
      assert.equal(info.timelineGroups, source !== schema(false))
      assert.equal(info.timelineFilters, source === schema(true))
    }
  }
  put(configPath, schema(true).replace('category: z.string()', 'category: z.number()'))
  assert.throws(() => inspectTheme(root))
})

test('dates use one calendar for slash and dash formats, including periods', () => {
  const date = new Date().toISOString().slice(0, 7)
  const rows = [date, date.replace('-', '/') + ' ~ ' + date].map((date) => ({ ...event(), date }))
  for (const row of rows) assert.equal(monthOf(row.date), date)
  assert.equal(counts(rows).get(date), 2)
  const raw = stringify({ groups: [{ title: word(), items: rows }] })
  validate(file, 'data', raw)
  for (const suffix of ['-00', '/13', '-101']) {
    const invalid = date.slice(0, 4) + suffix
    assert.equal(monthOf(invalid), '')
    assert.throws(() => validate(file, 'data', raw.replace(date, invalid)))
  }
})

test('each category and tag visibility combination survives saving and independent overrides', (t) => {
  const { root, put, profile } = project(t)
  const row = { ...event(), category: word() }
  const author = word(),
    note = word()
  const entries = { groups: [{ title: word(), items: [row] }], [author]: note, ...legacy() }
  put(configPath, schema(true))
  const raw = stringify(entries)
  put(file, raw)
  const w = new Workspace(root, profile, undefined, true)
  try {
    const initial = parseYAML(w.open(file).raw).doc
    assert.ok(timelineFilter(initial, 'category', 0).visible)
    assert.ok(timelineFilter(initial, 'tag', 0).visible)
    assert.equal(siteText(raw, initial), raw)
    for (const category of [false, true])
      for (const tag of [false, true]) {
        const before = w.open(file)
        const { doc } = parseYAML(before.raw)
        editTimelineFilter(doc, 'category', category)
        editTimelineFilter(doc, 'tag', tag)
        editTimelineFilter(doc, 'category', !category, 0)
        assert.equal(timelineFilter(doc, 'tag', 0).visible, tag)
        assert.equal(timelineFilter(doc, 'category', 0).visible, !category)
        editTimelineFilter(doc, 'tag', !tag, 0)
        editTimelineFilter(doc, 'category', undefined, 0)
        assert.equal(timelineFilter(doc, 'category', 0).visible, category)
        assert.equal(timelineFilter(doc, 'tag', 0).visible, !tag)
        w.save([{ ...before, raw: siteText(before.raw, doc) }])
        const saved = parseYAML(w.open(file).raw)
        assert.deepEqual(saved.fields, {
          ...entries,
          filters: { category, tag },
          groups: [{ ...entries.groups[0], filters: { tag: !tag } }],
        })
        editTimelineFilter(saved.doc, 'tag', undefined, 0)
        assert.deepEqual(saved.doc.toJS().groups, entries.groups)
      }
    const unknown = word()
    const { doc } = parseYAML(stringify({ ...entries, filters: { [unknown]: note } }))
    editTimelineFilter(doc, 'tag', false)
    editTimelineFilter(doc, 'tag', undefined)
    assert.deepEqual(doc.toJS().filters, { [unknown]: note })
    const invalid = stringify({ ...entries, filters: { category: String(false) } })
    assert.equal(editableTimelineFilters(parseYAML(invalid).doc), false)
    assert.throws(() => w.save([{ ...w.open(file), raw: invalid }]))
  } finally {
    w.close()
  }
})

test('earlier themes reject unsupported filter writes and keep existing bytes', (t) => {
  const { root, put, profile } = project(t)
  const original = legacy()
  for (const source of [schema(false), grouped()]) {
    const entries =
      source === grouped() ? { ...original, groups: [{ title: word(), items: [event()] }] } : original
    const raw = stringify(entries)
    put(configPath, source)
    put(file, raw)
    const w = new Workspace(root, profile, undefined, true)
    try {
      assert.equal(w.open(file).raw, raw)
      for (const group of source === grouped() ? [undefined, 0] : [undefined]) {
        const { doc } = parseYAML(raw)
        editTimelineFilter(doc, 'tag', false, group)
        assert.throws(() => w.save([{ ...w.open(file), raw: siteText(raw, doc) }]))
        assert.equal(w.open(file).raw, raw)
      }
    } finally {
      w.close()
    }
  }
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
