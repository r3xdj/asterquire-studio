import { useEffect, useState } from 'react'
import { api, useStudio } from './studio'
import type { GitInfo, Results } from '../shared/api'
import { PublicationPlan } from './PublicationPlan'
import { privateDiff } from '../shared/model'
import { isEnglish } from './i18n'
export function activeChanges(git: GitInfo | undefined, history: Results['groups']) {
  const changed = new Set(git?.changes.map((c) => c.path))
  return history
    .map((g) => ({ ...g, paths: g.paths.filter((p) => changed.has(p)) }))
    .filter((g) => g.paths.length > 1)
}
export function ReleaseTarget() {
  const s = useStudio()
  const [report, set] = useState<{ git: GitInfo; history: Results['groups'] }>()
  const [error, fail] = useState(false)
  const connected = s.editable && s.project?.git && !s.project.gitLinked
  useEffect(() => {
    set(undefined)
    fail(false)
    if (!connected) return
    let active = true
    const project = s.project
    Promise.all([api('git', { operation: 'status' }), api('groups', null)])
      .then(([git, history]) => {
        if (!active || project !== s.project) return
        s.git = git
        set({ git, history })
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [connected, s.project])
  if (!connected)
    return (
      <div className="box releaseTarget">
        <p className="mut">本機檢查 · {s.project?.name}　未連接可操作的 Git 工作樹</p>
        {s.editable && <PublicationPlan />}
      </div>
    )
  if (error) return <p role="alert">尚未取得 Git 狀態，請重新檢查。</p>
  if (!report) return <p role="status">正在核對工作樹…</p>
  const { git, history } = report
  const visible = git.changes.filter(
    ({ path }) =>
      !privateDiff(path) &&
      !/(?:^|\/)(?:_works|_collections|_posts|\.|[^/]*(?:secret|password|credential))/i.test(path),
  )
  const groups = activeChanges({ ...git, changes: visible }, history).filter(
    (g) => history.find((h) => h.id === g.id)?.paths.length === g.paths.length,
  )
  const grouped = new Set(groups.flatMap((g) => g.paths))
  const other = visible.filter((c) => !grouped.has(c.path))
  return (
    <div className="box releaseTarget" aria-label="發布目標">
      <div className="row wrap">
        <strong>
          {s.project?.name}　{git.branch || '未在分支上'}
        </strong>
        <span className="grow">{git.remote || '未連接遠端'}</span>
        <button onClick={() => s.go('git')}>前往 Git 選取檔案</button>
      </div>
      {git.rebasing || git.inProgress || git.branch !== 'main' ? (
        <p role="alert">請先確認 rebase 狀態及 main 分支。</p>
      ) : null}
      {!git.inProgress && !git.rebasing && <PublicationPlan />}
      <p className="mut">
        {window.studio.practice
          ? '本機演練只檢查副本，不會推送或部署。'
          : '本機建置檢查整份工作樹。Cloudflare Pages 預期從 main 建置，輸出至 dist。檢查不會提交或推送。'}
      </p>
      <details>
        <summary>
          工作樹變更 · {git.changes.length} 個檔案，{groups.length} 組相關操作
        </summary>
        <div className="releaseChanges" tabIndex={0} role="region" aria-label="工作樹檔案">
          {visible.length < git.changes.length && (
            <p>
              {isEnglish()
                ? 'Article and sensitive paths are hidden here. Review the full list in Git.'
                : '文章與敏感路徑在此隱藏，請到 Git 核對完整清單。'}{' '}
              · {git.changes.length - visible.length}
            </p>
          )}
          {groups.map((g) => (
            <div key={g.id}>
              <strong>{g.label}</strong>
              {g.paths.map((p) => (
                <div key={p}>
                  <code>{p}</code>
                </div>
              ))}
            </div>
          ))}
          {other.length > 0 && (
            <>
              <h4>其他變更</h4>
              {other.map((c) => (
                <div key={c.path}>
                  <code>
                    {c.status}　{c.path}
                  </code>
                </div>
              ))}
            </>
          )}
        </div>
        <p className="mut">
          依最近的操作紀錄分組，同一檔案可能出現在多組。請一併核對圖片、改名後的新舊路徑與密碼表。
        </p>
      </details>
    </div>
  )
}
