import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { merge } from '../src/shared/state'
import { temporary } from './temporary'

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
    assert.ok(!fs.readdirSync(dir).some((name) => name.startsWith('state-')))
  } finally {
    process.env = previous
  }
})
