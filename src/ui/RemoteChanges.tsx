import { useEffect, useRef, useState } from 'react'
import { GitCommitHorizontal, LockKeyhole, FileImage } from 'lucide-react'
import type { ReviewReason, RemoteReview, Results } from '../shared/api'
import { tr, isEnglish } from './i18n'
import { imeKey } from './composition'
import { Changes } from './Changes'

type ChangedFile = RemoteReview['files'][number]
const kind: Record<string, string> = { A: '已新增', D: '已刪除', M: '已修改', T: '類型變更' }

function RemotePatch({ file, tip }: { file: ChangedFile; tip: string }) {
  const [result, setResult] = useState<Results['remotePatch']>()
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (file.binary || file.hidden) return
    let current = true
    void window.studio.invoke('remotePatch', { tip, path: file.path }).then(
      (value) => {
        if (current) setResult(value)
      },
      () => {
        if (current) fail(true)
      },
    )
    return () => {
      current = false
    }
  }, [file, tip])
  if (file.hidden) return <p>{tr('為保護私人資料，此檔案只顯示路徑。')}</p>
  if (file.binary) return <p>{tr('二進位檔案沒有文字差異。')}</p>
  if (failed) return <p role="alert">{tr('無法讀取檔案差異。請重新比對。')}</p>
  if (!result) return <p role="status">{tr('讀取差異中…')}</p>
  if ('directory' in result) return <p>{tr('檔案與資料夾互換，請分別查看各檔案。')}</p>
  if ('large' in result) return <p>{tr('差異過大，僅列出變更行數。')}</p>
  const start = result.patch.indexOf('\n@@ ')
  return <Changes git patch={start < 0 ? result.patch : result.patch.slice(start + 1)} />
}

export type ReviewTarget = 'scope' | 'access' | 'account' | 'git'
const help: Record<ReviewReason, [string, string, ReviewTarget]> = {
  history: [
    '此裝置尚未允許下載完整 Git 歷史。核對來源後再決定是否允許，無須開啟上鎖資料同步。',
    'This device has not approved full Git history downloads. Review the source first. Protected file sync can stay off.',
    'scope',
  ],
  https: [
    'Git 未取得可用的 HTTPS 憑證。建議使用 GitHub App。想沿用 Git + gh，可在權限檢查中選擇本次使用 CLI。',
    'Git could not authenticate over HTTPS. We recommend GitHub App. In Git + gh mode, Review access offers a temporary CLI option.',
    'account',
  ],
  access: [
    '無法核實遠端讀取權限。請核對儲存庫網址、登入帳號與授權範圍。',
    'Cannot verify read access. Check the repository URL, signed-in account and repository permissions.',
    'access',
  ],
  offline: [
    '暫時無法連上遠端或 GitHub API。請檢查網路後重試。',
    'Cannot reach the remote or GitHub API. Check your connection and retry.',
    'access',
  ],
  account: [
    '請先登入 GitHub，並確認 Git 和 Studio 使用相同帳號。',
    'Sign in to GitHub and make sure Git and Studio use the same account.',
    'account',
  ],
  remote: [
    '無法確認唯一的 origin 和遠端 main。請核對讀取、推送網址和分支。',
    'Cannot verify a single origin and remote main. Check both URLs and the branch.',
    'access',
  ],
  branch: [
    '請先確認本機位於 main 分支，且已有提交。',
    'Check that the local branch is main and has a commit.',
    'git',
  ],
  operation: [
    '請先完成進行中的 Git 操作，再重新比對。',
    'Finish the current Git operation before reviewing again.',
    'git',
  ],
  changed: [
    '來源或本機狀態已改變。請重新比對。',
    'The source or local state changed. Review again.',
    'git',
  ],
  diverged: [
    '無法找到可供比對的共同版本。請先核對歷史，不會自動合併。',
    'No shared revision was found. Check both histories. Nothing will be merged automatically.',
    'git',
  ],
  failed: [
    '未能完成比對。請重試或檢查 Git 權限與連線。',
    'Review could not finish. Retry or check Git access and connectivity.',
    'access',
  ],
}
const actions: Record<ReviewTarget, [string, string]> = {
  scope: ['檢查完整下載設定', 'Review download settings'],
  account: ['檢查 GitHub 登入', 'Review GitHub sign-in'],
  access: ['前往權限檢查', 'Review access'],
  git: ['查看 Git 變更', 'View Git changes'],
}

export function RemoteChanges({
  ready,
  repair,
  blocked,
}: {
  repair: (target: ReviewTarget) => void
  ready: (review: RemoteReview) => void
  blocked: boolean
}) {
  const [query, search] = useState('')
  const [review, setReview] = useState<RemoteReview | null>()
  const [failed, fail] = useState<ReviewReason>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    void window.studio.invoke('guidedReview', null).then(
      (value) => {
        if (!current) return
        if (!value.ok) return fail(value.reason)
        setReview(value.review)
        if (value.review) ready(value.review)
      },
      () => {
        if (current) fail('failed')
      },
    )
    return () => {
      current = false
    }
  }, [ready, attempt])
  if (failed) {
    const lang = isEnglish() ? 1 : 0
    const target = help[failed][2]
    return (
      <section data-review-issue={failed}>
        <p role="alert">{help[failed][lang]}</p>
        <div className="row wrap">
          <button type="button" className="primary" onClick={() => repair(target)}>
            {actions[target][lang]}
          </button>
          {target === 'account' && (
            <button type="button" onClick={() => repair('access')}>
              {actions.access[lang]}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              fail(undefined)
              retry((n) => n + 1)
            }}
          >
            {isEnglish() ? 'Retry review' : '重新比對'}
          </button>
        </div>
      </section>
    )
  }
  if (review === undefined) return <p role="status">{tr('正在取得遠端版本並比對檔案…')}</p>
  if (!review) return <p role="status">{tr('遠端 main 沒有新的提交。')}</p>
  return (
    <section className="remoteReview">
      <div className="remoteSummary">
        <strong>
          {tr('遠端提交')} · {review.count}
        </strong>
        <span>
          {tr('變更檔案')} · {review.files.length}
        </span>
        <code>
          {review.base.slice(0, 8)} → origin/main · {review.tip.slice(0, 8)}
        </code>
      </div>
      <details className="remoteLog">
        <summary>
          {tr('提交紀錄')} · {review.commits[0]?.title}
        </summary>
        {review.commits.map((c) => (
          <div key={c.id}>
            <GitCommitHorizontal />
            <code>{c.id}</code>
            <span>{c.title}</span>
          </div>
        ))}
        {review.count > review.commits.length && <small>{tr('僅列出最近 20 筆提交。')}</small>}
      </details>
      {review.base !== review.head && <small>{tr('從共同版本比對，未包含本機獨有的提交。')}</small>}
      {review.files.length ? (
        <RemoteFiles review={review} query={query} search={search} />
      ) : (
        <p>{tr('這些提交沒有淨檔案變更。')}</p>
      )}
      <small>
        {tr(
          blocked || review.dirty
            ? '僅供檢視。請先處理未存稿和本機變更，再拉取。'
            : query.trim()
              ? '篩選只影響預覽。拉取會更新整個 main 分支。'
              : review.head === review.base
                ? '拉取後，本機會更新到上方的遠端版本。'
                : '拉取後會在此遠端版本上重放本機提交。',
        )}
      </small>
    </section>
  )
}

function RemoteFiles({
  review,
  query,
  search,
}: {
  review: RemoteReview
  query: string
  search: (value: string) => void
}) {
  const [picked, select] = useState(
    () => review.files.find((f) => !f.hidden && !f.binary) ?? review.files[0],
  )
  const list = useRef<HTMLDivElement>(null)
  const keyword = query.trim().toLowerCase()
  const visible = keyword
    ? review.files.filter((f) => f.path.toLowerCase().includes(keyword))
    : review.files
  const selected = visible.includes(picked) ? picked : visible[0]
  function focus(index: number) {
    if (!visible[index]) return
    select(visible[index])
    const row = list.current?.children[index] as HTMLButtonElement | undefined
    row?.focus()
  }
  return (
    <div
      className="remoteFiles"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && query && !imeKey(e.nativeEvent)) {
          e.preventDefault()
          e.stopPropagation()
          search('')
          e.currentTarget.querySelector('input')?.focus()
        }
      }}
    >
      <div className="remotePaths">
        {review.files.length > 1 && (
          <div className="remoteFilter">
            <input
              type="search"
              value={query}
              placeholder={tr('篩選檔名或路徑')}
              aria-label={tr('篩選變更路徑')}
              title={tr('篩選檔名或路徑') + ' · Ctrl+F'}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (imeKey(e.nativeEvent)) return
                if (e.key === 'ArrowDown' || e.key === 'Enter') {
                  e.preventDefault()
                  focus(e.key === 'ArrowDown' ? 0 : visible.indexOf(selected))
                }
              }}
            />
            <small aria-live="polite">
              {keyword ? visible.length + ' / ' + review.files.length : 'Ctrl+F'}
            </small>
          </div>
        )}
        <div className="remoteList" role="group" aria-label={tr('變更檔案')} ref={list}>
          {visible.map((f, index) => {
            const slash = f.path.lastIndexOf('/')
            return (
              <button
                key={f.path}
                type="button"
                title={f.path}
                aria-label={tr(kind[f.status] || kind.M) + ' ' + f.path}
                aria-pressed={selected === f}
                tabIndex={selected === f ? 0 : -1}
                onClick={() => select(f)}
                onKeyDown={(e) => {
                  if (imeKey(e.nativeEvent) || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return
                  const target = {
                    ArrowDown: index + 1,
                    ArrowUp: index - 1,
                    Home: 0,
                    End: visible.length - 1,
                  }[e.key]
                  if (target === undefined) return
                  e.preventDefault()
                  focus(target)
                }}
              >
                <span data-status={f.status}>{tr(kind[f.status] || kind.M)}</span>
                <span className="remoteName">
                  {f.path.slice(slash + 1)}
                  {slash >= 0 && <small>{f.path.slice(0, slash)}</small>}
                </span>
                {f.hidden ? (
                  <LockKeyhole />
                ) : f.binary ? (
                  <FileImage />
                ) : (
                  <span className="remoteStats">
                    <span>+{f.added}</span> <span>−{f.removed}</span>
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <div className="remotePreview">
        {selected ? (
          <>
            <strong>{selected.path}</strong>
            <RemotePatch key={selected.path} file={selected} tip={review.tip} />
          </>
        ) : (
          <p role="status">{tr('沒有符合的檔案')}</p>
        )}
      </div>
    </div>
  )
}
