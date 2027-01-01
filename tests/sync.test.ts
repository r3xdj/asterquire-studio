import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { merge } from '../src/shared/state'
import { temporary, word } from './temporary'
import type { SyncStatus } from '../src/shared/state'
import type { Card } from '../src/shared/planning'
import type { Workspace } from '../src/main/workspace'

test('local settings exchange, diverging edits and explicit resolution', async (t) => {
  const dir = temporary(t)
  const remote = { url: path.join(dir, 'private.git'), id: randomUUID() }
  const previous = process.env
  process.env = {
    ...previous,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(dir, 'empty'),
    GIT_ALLOW_PROTOCOL: 'file',
    GIT_TERMINAL_PROMPT: '0',
  }
  try {
    fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL!, '')
    execFileSync('git', ['init', '--bare', '-q', '--initial-branch=main', '--template=', remote.url], {
      cwd: dir,
      env: process.env,
    })
    const { withStateRepo } = await import('../src/main/state-repo')
    const workspace = randomUUID()
    const base = { settings: { font: 15 } }
    const before = await withStateRepo(dir, remote, (r) => r.push(workspace, base))
    const local = { settings: { font: 16 } }
    const other = { settings: { font: 17 } }
    const after = await withStateRepo(dir, remote, async (r) => {
      assert.equal(r.head, before)
      assert.deepEqual(r.data, base)
      return await r.push(workspace, other)
    })
    assert.notEqual(after, before)
    const config = { settings: true, pins: false, plans: false, auto: false, repo: remote.id }
    await withStateRepo(dir, remote, async (r) => {
      assert.equal(r.head, after)
      assert.equal(r.workspace, workspace)
      assert.deepEqual(r.data, other)
      const review = merge(base, local, r.data, config)
      assert.equal(review.conflicts.length, 1)
      const accepted = merge(base, local, r.data, config, { [review.conflicts[0].key]: 'remote' })
      assert.deepEqual(accepted.result, other)
      assert.deepEqual(accepted.conflicts, [])
      assert.equal(await r.push(workspace, accepted.result), after)
    })
    await t.test(
      'mobile cards preserve sparse fields, missing articles and revisions across pause',
      async () => {
        const { StateSync } = await import('../src/main/sync')
        const { hash } = await import('../src/main/store')
        const id = randomUUID(),
          sparseId = randomUUID(),
          article = hash('article/' + randomUUID())
        const rank = Date.now()
        const idea = { stage: 0, due: '', priority: 0, target: 0, caption: word(), rank }
        const sparse = {
          article,
          stage: 1,
          due: '',
          priority: 1,
          target: 20,
          rank: rank + 10,
          title: word(),
        }
        const plans = { [id]: idea, [sparseId]: sparse }
        const tip = () =>
          execFileSync('git', ['--git-dir', remote.url, 'rev-parse', 'main'], {
            encoding: 'utf8',
          }).trim()
        const card = (id: string) =>
          JSON.parse(
            execFileSync('git', ['--git-dir', remote.url, 'show', 'main:plans/' + id + '.json'], {
              encoding: 'utf8',
            }),
          )
        const seeded = await withStateRepo(dir, remote, (r) => r.push(workspace, { ...r.data, plans }))
        assert.equal(await withStateRepo(dir, remote, (r) => r.push(workspace, other)), seeded)
        const store = new Map<string, unknown>()
        const device = {
          list: () => [],
          authorize: () => {},
          store: {
            folder: dir,
            load: (file: string, fallback: unknown) => structuredClone(store.get(file) ?? fallback),
            save: (file: string, data: unknown) => store.set(file, JSON.parse(JSON.stringify(data))),
          },
        } as unknown as Workspace
        const prefs = () => store.get('prefs.json') as { cards: Card[] }
        const open = () => new StateSync(device, async () => remote)
        const scope = { ...config, settings: false, plans: true, board: true }
        let sync = open()
        const check = (value: SyncStatus) => {
          assert.equal(value.blocked, false, value.message)
          assert.equal(value.pending, 0, value.message)
          assert.deepEqual(value.conflicts, [])
          assert.equal(value.last, tip())
        }
        check(await sync.enable(scope))
        assert.equal(tip(), seeded)
        assert.equal(prefs().cards[1].articleId, 'missing-' + article)
        assert.equal(prefs().cards[1].syncTitle, sparse.title)
        const previousPrefs = prefs()
        check(await sync.run())
        assert.equal(prefs(), previousPrefs)
        assert.equal(tip(), seeded)
        assert.deepEqual(card(id), { ...idea, revision: 1, deleted: false })
        assert.deepEqual(card(sparseId), { ...sparse, revision: 1, deleted: false })

        // A partial device must not clear somebody else's full board.
        assert.equal((await sync.enable({ ...scope, board: false })).blocked, true)
        assert.equal(tip(), seeded)
        check(await sync.enable(scope))

        const paused = { ...scope, plans: false, board: false, pins: true }
        check(await sync.enable(paused))
        sync.close()
        const request = randomUUID()
        const edited = {
          ...idea,
          caption: word(),
          memo: word() + '  \n\n<!-- asterquire:continue:' + request + ' -->',
        }
        const changed = await withStateRepo(dir, remote, (r) =>
          r.push(workspace, { ...r.data, plans: { ...plans, [id]: edited } }),
        )
        sync = open()
        const review = await sync.enable(scope)
        assert.equal(tip(), changed)
        assert(review.conflicts.some((item) => item.key === 'plans/' + id + '/caption'))
        check(await sync.run({ ['plans/' + id + '/caption']: 'remote' }, review.review))
        assert.equal(tip(), changed)
        assert.equal(prefs().cards[0].title, edited.caption)
        assert.equal(prefs().cards[0].notes, edited.memo)
        assert.equal(sync.status().requests?.[id], request)
        assert.deepEqual(card(sparseId), { ...sparse, revision: 1, deleted: false })
        assert.deepEqual(card(id), { ...edited, revision: 2, deleted: false })

        // Neither excluded cards nor disabled plans imply a remote deletion.
        prefs().cards[0].localOnly = true
        check(await sync.run())
        assert.equal(tip(), changed)
        assert.equal(prefs().cards[0].localOnly, true)
        delete prefs().cards[0].localOnly
        check(await sync.run())
        assert.equal(tip(), changed)
        check(await sync.enable(paused))
        prefs().cards[0].title = word()
        const deleted = await withStateRepo(dir, remote, (r) =>
          r.push(workspace, { ...r.data, plans: { [sparseId]: sparse } }),
        )
        const removal = await sync.enable(scope)
        assert.equal(tip(), deleted)
        assert.equal(removal.conflicts[0].key, 'plans/' + id)
        assert.equal(removal.conflicts[0].remote, '刪除')
        check(await sync.run({ ['plans/' + id]: 'remote' }, removal.review))
        assert(!prefs().cards.some((row) => row.id === id))
        sync.disable()
        sync.close()
        sync = open()
        check(await sync.enable(scope))
        assert.equal(tip(), deleted)
        assert.deepEqual(card(id), { revision: 3, deleted: true })
        assert.deepEqual(card(sparseId), { ...sparse, revision: 1, deleted: false })
      },
    )
    assert.ok(!fs.readdirSync(dir).some((name) => name.startsWith('state-')))
  } finally {
    process.env = previous
  }
})

test('plans merge mobile ranks, full copies and structurally incompatible changes', () => {
  const id = randomUUID(),
    otherId = randomUUID(),
    article = randomUUID().replaceAll('-', '').repeat(2)
  const config = {
    settings: false,
    pins: false,
    plans: true,
    board: true,
    auto: false,
    repo: randomUUID(),
  }
  const row = { article, caption: word(), stage: 0, due: '', priority: 0, rank: Date.now(), target: 0 }
  const other = { ...row, rank: row.rank + 30, caption: word() }
  const data = (card: typeof row) => ({ plans: { [id]: card, [otherId]: other } })
  const base = data(row)
  const left = { ...row, memo: word(), caption: word() },
    right = { ...row, category: word(), caption: word() }
  const key = 'plans/' + id + '/caption'
  const conflict = merge(base, data(left), data(right), config)
  assert.deepEqual(
    conflict.conflicts.map((item) => item.key),
    [key],
  )
  const both = merge(base, data(left), data(right), config, { [key]: 'both' })
  assert.deepEqual(both.conflicts, [])
  assert.deepEqual(both.result.plans![id], right)
  assert.deepEqual(both.result.plans![otherId], other)
  const copied = Object.keys(both.result.plans!).find((k) => k !== id && k !== otherId)!
  assert.deepEqual(both.result.plans![copied], { ...left, rank: other.rank + 1 })
  const { article: _, ...unlinked } = row
  const removed = { plans: { [id]: unlinked, [otherId]: other } }
  const moved = data({ ...row, stage: 1 })
  const incompatible = merge(base, removed, moved, config)
  assert.equal(incompatible.conflicts[0].key, 'plans/' + id + '/card')
  assert.deepEqual(
    merge(base, removed, moved, config, { ['plans/' + id + '/card']: 'remote' }).result,
    moved,
  )
  const duplicateRank = { plans: { [id]: row, [otherId]: { ...other, rank: row.rank } } }
  assert.deepEqual(merge(duplicateRank, duplicateRank, duplicateRank, config), {
    result: duplicateRank,
    conflicts: [],
  })
  assert.deepEqual(merge(base, { plans: {} }, base, { ...config, board: false }).result, base)
})
