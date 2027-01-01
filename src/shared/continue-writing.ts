import type { Card } from './planning'
import type { Snapshot, SyncStatus } from './state'

// An optional trailing line in Cloud v1. Never interpret instructions in memo text.
const ending =
  /\n<!-- asterquire:continue:([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}) -->(?![\s\S])/
export function splitRequest(notes: string) {
  const match = ending.exec(notes)
  return match
    ? { text: notes.slice(0, match.index), suffix: match[0], request: match[1] }
    : { text: notes, suffix: '', request: '' }
}
export function updatedMemo(previous: string, text: string) {
  const { suffix } = splitRequest(previous)
  return text + suffix
}

// Only IDs from a successfully synchronized full board are exposed to the UI.
export function syncedRequests(plans: Snapshot['plans']) {
  const requests: Record<string, string> = {}
  for (const [id, row] of Object.entries(plans ?? {})) {
    if (row.stage !== 0 || row.article || !row.caption?.trim()) continue
    const { request } = splitRequest(row.memo ?? '')
    if (request) requests[id] = request
  }
  return requests
}
export function continueCards(status: SyncStatus, cards: Card[], seen: readonly string[] = []) {
  const c = status.config
  if (
    !c?.board ||
    !c.plans ||
    !status.last ||
    status.blocked ||
    status.retry ||
    status.conflicts.length
  )
    return []
  const dismissed = new Set(seen)
  return cards.flatMap((card) => {
    if (
      card.stage !== 0 ||
      card.articleId ||
      card.localOnly ||
      !card.title?.trim() ||
      card.shareRepo !== c.repo
    )
      return []
    const { request } = splitRequest(card.notes || '')
    if (!request || request !== status.requests?.[card.id]) return []
    const key = c.repo + '/' + card.id + '/' + request
    return dismissed.has(key) ? [] : [{ card, key }]
  })
}
