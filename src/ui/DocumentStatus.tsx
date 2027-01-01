import { useEffect, useMemo, useState } from 'react'
import { CheckCheck, Circle, GitCommitHorizontal, HardDrive } from 'lucide-react'
import {
  checkedSource,
  documentState,
  remoteFreshness,
  type DocumentGit,
} from '../shared/document-status'
import type { Opened } from '../shared/model'
import { isEnglish } from './i18n'
import { api, useStudio } from './studio'
import './document-status.css'

const copy: Record<ReturnType<typeof documentState>, [string, string, string, string]> = {
  unsaved: [
    '未儲存',
    'Unsaved',
    '目前文件的修改尚未寫入檔案。',
    'The current edits have not been saved to disk.',
  ],
  conflict: [
    '檔案衝突',
    'File conflict',
    '磁碟或 Git 有衝突，請先比對版本。',
    'Compare versions before continuing.',
  ],
  checking: ['已存本機', 'Saved locally', '正在核對本機 Git 紀錄。', 'Checking local Git history.'],
  local: [
    '已存本機 · 無 Git',
    'Saved locally · No Git',
    '此工作區尚未使用 Git。',
    'This workspace does not use Git.',
  ],
  unknown: [
    '已存本機 · 待核對',
    'Saved · Git unverified',
    '無法核實本檔的 Git 狀態。',
    'Git status could not be verified for this file.',
  ],
  ignored: [
    '已存本機 · 已忽略',
    'Saved · Ignored',
    'Git 忽略此檔案。請另外備份。',
    'Git ignores this file. Keep a separate backup.',
  ],
  new: [
    '已存本機 · 未追蹤',
    'Saved · Untracked',
    '此檔案尚未加入 Git 或提交。',
    'This file has not been added to Git or committed.',
  ],
  modified: [
    '已存本機 · 未提交',
    'Saved · Uncommitted',
    '已寫入檔案，修改尚未提交。',
    'Saved on disk. These changes are not in a commit yet.',
  ],
  operation: [
    'Git 作業中',
    'Git in progress',
    '請完成目前的 Git 作業後再核對。',
    'Finish the current Git operation before comparing.',
  ],
  branch: [
    '非 main 分支',
    'Not on main',
    '只在 main 分支核對遠端版本。',
    'Remote comparisons are available on main.',
  ],
  noRemote: [
    '已提交 · 無遠端',
    'Committed · No origin',
    '此檔案已有本機提交，尚未設定 origin。',
    'This file is committed locally. No origin is configured.',
  ],
  committed: [
    '已提交 · 遠端待核對',
    'Committed · Unverified',
    '尚無最近的遠端核對結果。請到 Git 變更重新檢查。',
    'No recent remote check. Refresh access in Git changes.',
  ],
  offline: [
    '已提交 · 離線',
    'Committed · Offline',
    '離線時無法確認遠端狀態。',
    'Remote status cannot be verified offline.',
  ],
  behind: [
    '已提交 · 本機落後',
    'Committed · Behind',
    '遠端 main 有較新的提交，請先檢視差異。',
    'Remote main is ahead. Review the incoming changes.',
  ],
  diverged: [
    '已提交 · 已分岔',
    'Committed · Diverged',
    '兩端都有提交，請先檢視差異。',
    'Both branches have commits. Review the differences.',
  ],
  remoteChanged: [
    '遠端待比對',
    'Review remote',
    '尚無可供比對的遠端版本。請到 Git 變更檢視。',
    'The remote revision is not available locally. Review Git changes.',
  ],
  unpushed: [
    '已提交 · 未推送',
    'Committed · Not pushed',
    '目前檔案的版本只在本機 main。',
    'The current file version is only on local main.',
  ],
  synced: [
    '已同步',
    'Synced',
    '本機 main 與遠端 main 相同。網站部署狀態另計。',
    'Local main matches remote main. Deployment is separate.',
  ],
  sameAhead: [
    '本檔已同步',
    'File synced',
    '本檔與遠端 main 相同，仍有其他提交未推送。',
    'This file matches remote main. Other local commits still need pushing.',
  ],
}

export function DocumentStatus({ doc }: { doc: Opened }) {
  const s = useStudio()
  const { project, git, access, accessAt, online, editable } = s
  const dirty = s.pending.includes(doc)
  const conflict = s.conflict.has(doc.id)
  const { path, version } = doc
  const offline = !online || access?.read === 'offline' || access?.gh === 'unavailable'
  const [, expire] = useState(0)
  useEffect(() => {
    const remaining = accessAt + remoteFreshness - Date.now()
    if (remaining <= 0 || !access) return
    const timer = window.setTimeout(() => expire(Date.now()), remaining + 1)
    return () => window.clearTimeout(timer)
  }, [access, accessAt])
  const source = checkedSource(access, accessAt, online, Date.now())
  // Key the response to the saved version and Git snapshot. Typing and caret
  // movements never initiate Git commands or a network probe.
  const request = useMemo(
    () =>
      project?.git && editable && !dirty && !conflict
        ? { root: project.root, path, version, source }
        : undefined,
    [
      project,
      project?.git,
      editable,
      dirty,
      conflict,
      path,
      version,
      git,
      source?.remote,
      source?.tip,
      accessAt,
    ],
  )
  const [reading, setReading] = useState<{ request: typeof request; status: DocumentGit }>()
  useEffect(() => {
    if (!request) return
    let cancelled = false,
      attempts = 0
    const run = async () => {
      const status = await api('documentGit', request).catch(() => 'unknown' as const)
      if (cancelled) return
      if (status === 'busy' && attempts++ < 2) timer = window.setTimeout(run, 1000)
      else setReading({ request, status: status === 'busy' ? 'unknown' : status })
    }
    let timer = window.setTimeout(run, 220)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [request])
  const latest = !editable ? 'unknown' : reading?.request === request ? reading?.status : undefined
  const state = documentState({ dirty, conflict, git: !!project?.git, offline }, latest)
  const lang = isEnglish() ? 1 : 0
  const label = copy[state][lang]
  const synced = state === 'synced' || state === 'sameAhead'
  const Icon = synced
    ? CheckCheck
    : state === 'unsaved'
      ? Circle
      : state === 'unpushed'
        ? GitCommitHorizontal
        : HardDrive
  const checked =
    source && ['synced', 'sameAhead', 'unpushed', 'behind', 'diverged', 'remoteChanged'].includes(state)
      ? (lang ? 'Checked at ' : '核對時間 ') + new Date(accessAt).toLocaleTimeString()
      : ''
  const title = [path, git?.branch, copy[state][2 + lang], checked].filter(Boolean).join(' · ')
  return (
    <span role="status" className="documentState" data-document-state={state} title={title}>
      <Icon aria-hidden="true" size={14} />
      <span>{label}</span>
    </span>
  )
}
