import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { parse, stringify } from 'yaml'
import { mergeStickies } from '../src/shared/sticky-merge'
import { stickies } from '../src/shared/schema'

type Note = ReturnType<typeof stickies.parse>['notes'][number]
const word = () => randomUUID().replaceAll('-', '')
function note(patch: Partial<Note> = {}): Note {
  return {
    id: word(),
    date: new Date().toISOString().slice(0, 10),
    state: 'draft',
    text: word(),
    ...patch,
  }
}
const raw = (notes: Note[], intro = '') => stringify({ intro, notes })
const ok = (...args: Parameters<typeof mergeStickies>) => {
  const result = mergeStickies(...args)
  assert.deepEqual(result.conflicts, [])
  return stickies.parse(parse(result.raw))
}

test('sticky identity is independent of date, title and position; unchanged YAML stays exact', () => {
  const a = note({ title: word() }),
    b = note({ title: a.title })
  const base = raw([a, b])
  const local = ('# ' + word() + '\n' + raw([b, { ...a, title: '' }])).replaceAll('\n', '\r\n')
  assert.equal(mergeStickies(base, local, base).raw, local)
  assert.equal(mergeStickies(base, base, local).raw, local)
  const updated = { ...b, pinned: false, color: 'rose' as const }
  const intro = word()
  const remote = raw([a, updated], intro)
  const { raw: result } = mergeStickies(base, local, remote)
  assert.deepEqual(ok(base, local, remote), { intro, notes: [updated, { ...a, title: '' }] })
  assert(result.startsWith(local.split('\r\n')[0] + '\r\n'))
})

test('disjoint fields preserve missing optional values, empty strings and false', () => {
  const a = note({ title: word(), label: word(), color: 'violet', pinned: true })
  const { color, ...rest } = a
  const l = { ...rest, title: '', text: word() }
  const r = { ...a, pinned: false, label: word() }
  const expected = { ...l, pinned: false, label: r.label }
  for (const [left, right] of [
    [l, r],
    [r, l],
  ]) {
    assert.deepEqual(ok(raw([a]), raw([left]), raw([right])).notes, [expected])
  }
  assert.deepEqual(ok(raw([a]), raw([l]), raw([l])).notes, [l])
})

test('unresolved intro and field conflicts cannot produce a partially applicable board', () => {
  const a = note({ title: word() })
  const base = raw([a])
  const localNote = { ...a, text: word(), title: word(), label: word() }
  const remoteNote = { ...a, text: word(), title: word(), pinned: true }
  const intro = word()
  const local = raw([localNote], intro)
  const remote = raw([remoteNote], word())
  const text = a.id + ':text',
    title = a.id + ':title'
  const conflict = mergeStickies(base, local, remote)
  assert.equal(conflict.raw, local)
  assert.deepEqual(
    conflict.conflicts.map((c) => c.key),
    ['intro', text, title],
  )
  assert(!JSON.stringify(conflict.conflicts).includes(remoteNote.text))
  const pending = mergeStickies(base, local, remote, {
    intro: 'both',
    [text]: 'remote',
    [title]: 'local',
  })
  assert.equal(pending.raw, local)
  assert.deepEqual(pending.conflicts, [{ id: '', key: 'intro', field: 'intro', both: false }])
  assert.deepEqual(ok(base, local, remote, { intro: 'local', [text]: 'remote', [title]: 'local' }), {
    intro,
    notes: [{ ...localNote, text: remoteNote.text, pinned: true }],
  })
  const [original, copy] = ok(base, local, remote, { intro: 'local', [title]: 'both' }).notes
  assert.deepEqual(original, remoteNote)
  assert.deepEqual(copy, { ...localNote, id: copy.id, state: 'draft' })
})

test('delete versus edit needs a decision in either direction; unchanged deletes are safe', () => {
  const a = note(),
    b = note()
  const base = raw([a, b]),
    removed = raw([b]),
    edited = raw([{ ...a, text: word() }, b])
  assert.deepEqual(ok(base, removed, base).notes, [b])
  assert.deepEqual(ok(base, removed, removed).notes, [b])
  for (const [local, remote] of [
    [removed, edited],
    [edited, removed],
  ]) {
    const key = a.id + ':deleted'
    assert.deepEqual(mergeStickies(base, local, remote).conflicts, [
      { id: a.id, key, field: 'deleted', both: false },
    ])
    assert.deepEqual(ok(base, local, remote, { [key]: 'local' }), parse(local))
    assert.deepEqual(ok(base, local, remote, { [key]: 'remote' }), parse(remote))
  }
})

test('independent additions merge; ID collision retains the remote and makes one legal draft', () => {
  const id = word() + word()
  const taken = note({ id: id.slice(0, 59) + '-copy' })
  const a = note({ id, state: 'public', pinned: false, label: word() }),
    b = note({ id, state: 'archived' })
  const l = note(),
    r = note()
  const base = raw([taken]),
    local = raw([a, taken, l]),
    remote = raw([b, taken, r])
  const key = id + ':added'
  assert.deepEqual(mergeStickies(base, local, remote).conflicts, [
    { id, key, field: 'added', both: true },
  ])
  const { notes } = ok(base, local, remote, { [key]: 'both' })
  assert.equal(notes.length, 5)
  const [original, copy] = notes
  assert.deepEqual(original, b)
  assert.deepEqual(copy, { ...a, id: copy.id, state: 'draft' })
  assert.deepEqual(new Set(notes.slice(2).map((n) => n.id)), new Set([taken.id, l.id, r.id]))
  assert.deepEqual(ok(base, local, remote, { [key]: 'both' }).notes, notes)
})

test('publication cannot silently include new material from a draft or archived note', () => {
  for (const state of ['draft', 'archived'] as const) {
    const a = note({ state })
    const edited = { ...a, title: word(), text: word() },
      published: Note = { ...a, state: 'public' }
    const base = raw([a])
    for (const [l, r] of [
      [edited, published],
      [published, edited],
    ]) {
      const key = a.id + ':publication'
      const local = raw([l]),
        remote = raw([r])
      assert.deepEqual(mergeStickies(base, local, remote).conflicts, [
        { id: a.id, key, field: 'publication', both: true },
      ])
      assert.deepEqual(ok(base, local, remote, { [key]: 'local' }).notes, [l])
      assert.deepEqual(ok(base, local, remote, { [key]: 'remote' }).notes, [r])
      const { notes } = ok(base, local, remote, { [key]: 'both' })
      assert.deepEqual(notes[0], r)
      assert.deepEqual(notes[1], { ...l, state: 'draft', id: notes[1].id })
    }
    assert.deepEqual(ok(base, base, raw([published])).notes, [published])
    const changed = word()
    assert.deepEqual(ok(raw([published]), base, raw([{ ...published, text: changed }])).notes, [
      { ...a, text: changed },
    ])
  }
})

test('order changes, insertions, conflicting reorders and contradictory anchors', () => {
  const a = note(),
    b = note(),
    c = note(),
    x = note(),
    y = note()
  const base = raw([a, b, c])
  const ordered = raw([b, a, c])
  assert.deepEqual(ok(base, ordered, ordered).notes, [b, a, c])
  assert.deepEqual(ok(base, raw([b, a, x, c]), raw([a, b, c, y])).notes, [b, a, x, c, y])
  const other = raw([a, c, b])
  const expected = [{ key: 'order', id: '', field: 'order', both: false }]
  assert.deepEqual(mergeStickies(base, ordered, other).conflicts, expected)
  assert.deepEqual(ok(base, ordered, other, { order: 'local' }).notes, [b, a, c])
  assert.deepEqual(ok(base, ordered, other, { order: 'remote' }).notes, [a, c, b])
  const inserted = raw([a, x, b, c])
  assert.deepEqual(mergeStickies(base, ordered, inserted).conflicts, expected)
  assert.deepEqual(ok(base, ordered, inserted, { order: 'remote' }).notes, [a, x, b, c])
})

test('all three inputs are validated without leaking notes or unexpected YAML', () => {
  const a = note()
  const base = raw([a])
  const malformed = [
    raw([a, a]),
    raw([{ ...a, date: word() }]),
    raw([{ ...a, id: word().toUpperCase() + '!' }]),
    stringify({ intro: '', notes: [{ ...a, [word()]: word() }] }),
    stringify({ intro: '', notes: [a], [word()]: word() }),
    'intro: [\n' + a.text,
    base + '\nintro: ' + a.text + '\n',
    '',
    base + '---\n' + base,
  ]
  for (const bad of malformed) {
    for (const triple of [
      [bad, base, base],
      [base, bad, base],
      [base, base, bad],
    ]) {
      assert.throws(
        () => mergeStickies(triple[0], triple[1], triple[2]),
        (e: unknown) =>
          e instanceof Error && e.message === '便利貼格式無效或含不支援的欄位，已停止合併。',
      )
    }
  }
})
