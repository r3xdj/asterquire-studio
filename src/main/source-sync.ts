import { z } from 'zod'
import type { ReviewReason } from '../shared/api'
import type { Access } from './git-access'
import type { Store } from './store'
import { hash, inside, version } from './store'
import { inventory } from './sensitive-files'

export type Scope = { drafts: boolean; locked: boolean; receive: boolean }
type Sensitive = { drafts: boolean; locked: boolean; stickyDrafts: boolean }
type Storage = Pick<Store, 'save' | 'load' | 'assertSettled'>
const key = 'source-sync.json'
const settings = z.strictObject({
  schemaVersion: z.literal(1),
  binding: z.string(),
  drafts: z.boolean(),
  locked: z.boolean(),
  receive: z.boolean(),
})
type Preferences = z.infer<typeof settings>
export const unverified = '無法核實私人遠端。請檢查來源庫可見性、GitHub 帳號與寫入權限。'
export const scopeChanged = '來源庫、帳號、版本或檔案已改變。請重新檢查同步範圍。'

export function sourceIdentity(access: Access) {
  const { visibility, repositoryId, same, remote, gh, account, read, mismatch, write } = access
  const verified = !!(
    repositoryId &&
    same &&
    read === 'ok' &&
    gh === 'verified' &&
    account &&
    !mismatch &&
    visibility !== 'unknown'
  )
  const eligible = verified && visibility === 'private' && write === 'allowed'
  return {
    verified,
    eligible,
    binding: verified
      ? hash(JSON.stringify([repositoryId, remote, account.toLowerCase(), visibility]))
      : '',
  }
}

// Only a fingerprint and device choices are persisted, never a file list, article or credential.
export function deviceScope(access: Access, store?: Storage) {
  const identity = sourceIdentity(access)
  const stored = store?.load<unknown>(key, null)
  const saved = stored === null || stored === undefined ? undefined : settings.safeParse(stored).data
  const matched = !!saved && !!identity.binding && saved.binding === identity.binding
  const changed = stored != null && !matched
  const selected: Scope = {
    drafts: identity.eligible && (matched ? saved!.drafts : !changed),
    locked: identity.eligible && matched && saved!.locked,
    receive: identity.verified && matched && saved!.receive,
  }
  return { ...identity, changed, selected }
}
export function requireScope(access: Access, flags: Sensitive, store?: Storage) {
  if (!flags.drafts && !flags.locked && !flags.stickyDrafts) return
  const { eligible, selected } = deviceScope(access, store)
  if (!eligible) throw Error(unverified)
  if ((flags.drafts || flags.stickyDrafts) && !selected.drafts)
    throw Error('這台裝置未開啟草稿同步。整筆提交會包含草稿或便利貼草稿。')
  if (flags.locked && !selected.locked)
    throw Error('請先在這台裝置同意同步上鎖原稿、素材與完整密碼表。')
}
// Git can interpret a drive letter as an SSH host on Unix. Exclude UNC paths,
// file:// URLs and scp syntax from the disconnected-workflow exception.
export function localOrigin(remote: string) {
  return process.platform === 'win32'
    ? /^(?:[a-z]:[\\/]|\/(?![\\/])|\.\.?[\\/])/i.test(remote)
    : /^(?:\/(?!\/)|\.\.?\/)/.test(remote)
}
export function downloadProblem(access: Access, store?: Storage): ReviewReason | undefined {
  if (!access.remote || !access.same) return 'remote'
  if (access.read === 'offline' || access.gh === 'unavailable') return 'offline'
  if (access.mismatch || access.gh === 'signedOut') return 'account'
  if (access.gh === 'unused') {
    if (!localOrigin(access.remote)) return 'remote'
    return access.read === 'ok' ? undefined : 'access'
  }
  if (!access.account) return 'account'
  if (!access.appMode && access.readFailure === 'https') return 'https'
  const scope = deviceScope(access, store)
  if (!scope.verified) return 'access'
  if (!scope.selected.receive) return 'history'
}
export function requireDownload(access: Access, store?: Storage) {
  const problem = downloadProblem(access, store)
  if (problem === 'history') throw Error('請先在 Git 同步中心確認此裝置可下載完整 Git 歷史。')
  if (problem) throw Error(scopeChanged)
}

export async function scopeReport(root: string, access: Access, store: Storage) {
  const { selected, eligible, verified, changed } = deviceScope(access, store)
  const found = await inventory(root)
  const fingerprint = hash(JSON.stringify([access.fingerprint, selected, changed, found]))
  return {
    accessFingerprint: access.fingerprint,
    ...found,
    selected,
    eligible,
    verified,
    changed,
    fingerprint,
    visibility: access.visibility,
    remote: access.remote,
    account: access.account,
    head: access.head,
    tip: access.tip,
    checkedAt: Date.now(),
  }
}
export type ScopeReport = Awaited<ReturnType<typeof scopeReport>>
export function saveScope(
  store: Storage,
  access: Access,
  report: ScopeReport,
  expected: string,
  scope: Scope,
) {
  const identity = sourceIdentity(access)
  if (
    report.accessFingerprint !== access.fingerprint ||
    report.fingerprint !== expected ||
    !identity.verified ||
    (!identity.eligible && (scope.drafts || scope.locked))
  )
    throw Error(scopeChanged)
  store.assertSettled()
  store.save(key, { schemaVersion: 1, binding: identity.binding, ...scope } satisfies Preferences)
}

export function selectionStamp(root: string, files: string[], report: ScopeReport) {
  if (!files.length || new Set(files).size !== files.length) throw Error(scopeChanged)
  return hash(JSON.stringify([report.fingerprint, files.map((f) => [f, version(inside(root, f))])]))
}
