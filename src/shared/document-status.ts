import type { Results } from './api'

export type DocumentGit =
  | 'busy'
  | 'unknown'
  | 'conflict'
  | 'ignored'
  | 'new'
  | 'modified'
  | 'operation'
  | 'branch'
  | 'noRemote'
  | 'committed'
  | 'behind'
  | 'diverged'
  | 'remoteChanged'
  | 'unpushed'
  | 'synced'
  | 'sameAhead'

export const remoteFreshness = 120_000

// Only a recent successful origin/main probe counts. A tracking ref or a
// cached ahead/behind count alone cannot confirm what the remote contains.
export function checkedSource(
  access: Results['gitAccess'] | undefined,
  checkedAt: number,
  online: boolean,
  now: number,
) {
  if (
    !online ||
    !access ||
    !access.remote ||
    !access.same ||
    access.mismatch ||
    access.read !== 'ok' ||
    access.gh === 'unavailable' ||
    access.gh === 'signedOut' ||
    checkedAt <= 0 ||
    now < checkedAt ||
    now - checkedAt >= remoteFreshness ||
    (!access.tip && access.relation !== 'unborn')
  )
    return
  return { remote: access.remote, tip: access.tip }
}

export function documentState(
  doc: { dirty: boolean; conflict: boolean; git: boolean; offline: boolean },
  local: DocumentGit | undefined,
) {
  if (doc.dirty) return 'unsaved'
  if (doc.conflict) return 'conflict'
  if (!doc.git) return 'local'
  if (local === undefined || local === 'busy') return 'checking'
  if (
    doc.offline &&
    ['committed', 'behind', 'diverged', 'remoteChanged', 'unpushed', 'synced', 'sameAhead'].includes(
      local,
    )
  )
    return 'offline'
  return local
}
