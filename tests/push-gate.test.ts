import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Results } from '../src/shared/api'
import { PushGate } from '../src/main/push-gate'
import type { PushIssue } from '../src/main/push-review'

test('only the reviewed commit, remote fingerprint and workspace can spend an approval, once', async () => {
  const site = { root: 'site' }
  const access = {
    same: true,
    read: 'ok',
    tip: 'base',
    head: 'head',
    fingerprint: 'observed',
  } as Results['gitAccess']
  const request = { head: access.head, expectedAccess: access.fingerprint }
  const issue = { blocking: true, existing: false } as PushIssue
  const gate = new PushGate(async (root, head, base) => {
    assert.equal(root, site.root)
    assert.equal(base, access.tip)
    return { articles: 1, head, base: base!, issues: [issue] }
  })
  const run = () => gate.review(site, request, () => true)
  await assert.rejects(run)
  gate.observe(site, access)
  assert.equal((await run()).approval, undefined)
  assert.throws(() => gate.consume(site, 'head', 'observed'))
  issue.existing = true
  const token = (await run()).approval
  assert.ok(token)
  assert.throws(() => gate.consume({ ...site }, 'head', 'observed', token))
  gate.consume(site, 'head', 'observed', token)
  assert.throws(() => gate.consume(site, 'head', 'observed', token))
  const moved = (await run()).approval
  assert.throws(() => gate.consume(site, 'other', 'observed', moved))
  const stale = (await run()).approval
  gate.observe(site, { ...access, fingerprint: 'new' })
  assert.throws(() => gate.consume(site, 'head', 'observed', stale))
  await assert.rejects(run)
})
