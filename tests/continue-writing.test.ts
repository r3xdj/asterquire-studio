import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  continueCards,
  syncedRequests,
  updatedMemo,
  splitRequest,
} from '../src/shared/continue-writing'
import { plan, type SyncStatus } from '../src/shared/state'

test('resume only an explicit synced request for this full private board, once per device', () => {
  const id = randomUUID(),
    request = randomUUID(),
    repo = randomUUID() + '/' + randomUUID(),
    title = randomUUID()
  const suffix = '\n<!-- asterquire:continue:' + request + ' -->'
  const row = plan.parse({
    caption: title,
    stage: 0,
    due: '',
    priority: 0,
    rank: 0,
    target: 0,
    memo: suffix,
  })
  const status: SyncStatus = {
    config: { repo, plans: true, board: true, pins: false, settings: false, auto: false },
    last: randomUUID(),
    requests: syncedRequests({ [id]: row }),
    conflicts: [],
    message: '',
    pending: 0,
  }
  const card = { title, id, stage: 0, shareRepo: repo, notes: suffix, date: '', target: 0 }
  const accepted = continueCards(status, [card])
  assert.equal(accepted.length, 1)
  assert.equal(continueCards(status, [card], [accepted[0].key]).length, 0)
  assert.equal(splitRequest(suffix).text, '')
  for (const text of [suffix + '\n', suffix + ' ', suffix.trim(), suffix.toUpperCase()])
    assert.equal(splitRequest(text).request, '')
  assert.equal(updatedMemo(suffix, title), title + suffix)
  assert.equal(updatedMemo(title, title), title)
  for (const props of [
    { last: '' },
    { retry: true },
    { blocked: true },
    { requests: {} },
    { config: { ...status.config!, board: false } },
  ]) {
    assert.equal(continueCards({ ...status, ...props }, [card]).length, 0)
  }
  for (const props of [
    { shareRepo: '' },
    { articleId: randomUUID() },
    { stage: 1 },
    { localOnly: true },
    { notes: '' },
  ]) {
    assert.equal(continueCards(status, [{ ...card, ...props }]).length, 0)
  }
  const newer = updatedMemo('', suffix.replace(request, randomUUID()))
  assert.equal(
    continueCards(
      { ...status, requests: syncedRequests({ [id]: { ...row, memo: newer } }) },
      [{ ...card, notes: newer }],
      [accepted[0].key],
    ).length,
    1,
  )
})
