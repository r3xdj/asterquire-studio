import {
  custom,
  presentation,
  appearance,
  homepage,
  siteConfig,
  titles as siteFormNames,
} from '../shared/site-settings'
import { askStudio } from './Confirm'
import { assetDir } from '../shared/model'
import { PageBack } from './Writer'
import { openGuide } from './Manual'
import { CollectionRoom } from './CollectionRoom'
import { focusEditor } from './TextEditor'
import { Changes } from './Changes'
import { SourceSync, StickyResolution } from './SourceSync'
import { LocalDrafts } from './LocalDrafts'
import { GitAccess, PrivateFiles } from './GitAccess'
import { PendingLink } from './RepairLink'
import { accessSummary } from './access-summary'
import './git-panel.css'
import { Independent, gameRoute } from './Independent'
import { Display } from './Display'
import { Deployment } from './Deployment'
import { PushedDeployment } from './PushedDeployment'
import { ProfileBackup } from './ProfileBackup'
import { useMemory } from './Desk'
import { HistoryList } from './HistoryList'
import { SaveSettings } from './Autosave'
import { Environment, GitSetup } from './Environment'
import { DateDisplay } from './DateDisplay'
import { SourceSpace } from './SourceSpace'
import { Series } from './Series'
import { isEnglish, tr, languageChoice, setLanguage } from './i18n'
import { SiteFiles } from './Composer'
import { SearchResults } from './SearchResults'
import { Templates } from './Templates'
import { StatePanel } from './StatePanel'
import { Board } from './Board'
import { Library } from './Library'
import { privateDiff, ignoredDraftWarning } from '../shared/model'
import { activeChanges } from './ReleaseTarget'
import { Inspector } from './Inspector'
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { RefreshCw, GitBranch, History, FileCode, Search } from 'lucide-react'
import { app, api, useStudio, labels } from './studio'
import type { Results, Input } from '../shared/api'
import { Rows } from './index'
import { Pictures } from './Pictures'

function RewritePanel() {
  const s = useStudio()
  const [plan, set] = useState<Results['rewritePlan']>(),
    [confirm, setConfirm] = useState(''),
    [force, setForce] = useState(false),
    [message, note] = useState('')
  async function load() {
    if (s.pending.length) throw Error('請先完成本機儲存')
    set(undefined)
    setConfirm('')
    setForce(false)
    note('')
    set(await api('rewritePlan', null))
  }
  async function apply() {
    if (!plan || confirm !== 'main' || s.pending.length) return
    const requested = plan
    set(undefined)
    setConfirm('')
    const project = s.project
    const review = await (await import('./PushReview')).reviewPush(s, requested.access)
    if (!review?.approval || project !== s.project || s.pending.length) return
    const reference = await api('rewrite', {
      expectedReview: review.approval,
      old: requested.old,
      head: requested.head,
      remote: requested.remote,
      expectedAccess: requested.access.fingerprint,
      mode: force ? 'force' : 'lease',
      confirm,
    })
    note('已更新遠端。回復參照 ' + reference)
    await s.gitAction('status')
    void s.checkAccess().catch(s.notice)
  }
  return (
    <details className="box">
      <summary>Force push · 修復遠端分支</summary>
      <p>只在必須改寫遠端歷史時使用。先抓取 origin/main，比對並保存回復參照。一般更新使用上方推送。</p>
      <button disabled={!s.editable} onClick={load}>
        抓取並比較 main
      </button>
      {plan && (
        <div>
          <code>{plan.remote} · main</code>
          <pre>{accessSummary(plan.access).confirmation}</pre>
          <p>
            {plan.old.slice(0, 12)} → {plan.head.slice(0, 12)}
          </p>
          {plan.lost.trim() ? (
            <>
              <p role="alert">下列遠端提交將從 main 移除，操作可能觸發部署。</p>
              <pre>{plan.lost}</pre>
              <label className="row">
                <input
                  type="checkbox"
                  checked={force}
                  onChange={(e) => {
                    setForce(e.target.checked)
                    setConfirm('')
                  }}
                />
                無條件 --force（最後手段，可能覆蓋比對後的更新）
              </label>
              <input
                placeholder="輸入 main 確認"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
              <button disabled={confirm !== 'main'} onClick={apply}>
                {force ? '無條件強制推送' : '使用 --force-with-lease'}
              </button>
            </>
          ) : (
            <p>沒有會遺失的提交，請直接推送。</p>
          )}
        </div>
      )}
      {message && <p>{message}</p>}
    </details>
  )
}
function GitExtras({ files, pick }: { files: string[]; pick: (files: string[]) => void }) {
  const s = useStudio()
  const [groups, load] = useState<Results['groups']>([])
  useEffect(() => {
    if (!s.editable) return
    let active = true
    void api('groups', null)
      .then((data) => {
        if (active) load(data)
      })
      .catch(s.notice)
    return () => {
      active = false
    }
  }, [s.git])
  const active = activeChanges(s.git, groups)
  return (
    <>
      {!window.studio.practice && !!s.git?.remote && <Deployment />}
      {active.length > 0 && (
        <details open>
          <summary>依操作選取檔案 · {active.length} 組</summary>
          {active.map((tx) => {
            const selected = tx.paths.every((path) => files.includes(path))
            const toggle = () =>
              pick(
                selected
                  ? files.filter((p) => !tx.paths.includes(p))
                  : [...new Set([...files, ...tx.paths])],
              )
            return (
              <div
                key={tx.id}
                className={'box gitGroup ' + (selected ? 'picked' : '')}
                tabIndex={0}
                role="checkbox"
                aria-checked={selected}
                onClick={toggle}
                onKeyDown={(e) => {
                  if (['Enter', ' '].includes(e.key)) {
                    e.preventDefault()
                    toggle()
                  }
                }}
              >
                <strong>
                  {selected ? '✓ 已選取' : '選取'} {tx.paths.length} 項 · {tx.label}
                </strong>
                <small>{tx.paths.join('、')}</small>
              </div>
            )
          })}
          <p className="mut">
            每組包含該筆操作仍在 Git 清單內的路徑。先前貼上的圖片可能另列，請核對後提交。
          </p>
        </details>
      )}
    </>
  )
}
function Git() {
  const s = useStudio(),
    g = s.git
  const [fileQuery, searchFiles] = useState('')
  const [pickedOnly, limitFiles] = useState(false)
  const matches = (path: string) =>
    (!pickedOnly || !files.length || files.includes(path)) &&
    path.toLowerCase().includes(fileQuery.trim().toLowerCase())
  const [files, pick] = useMemory<string[]>('git-files', []),
    [message, type] = useMemory('git-message', ''),
    [busy, wait] = useState(false)
  const connected = s.editable && !!s.project?.git
  const [diffPath, setDiffPath] = useState('')
  const [reading, scan] = useState(connected)
  const [retry, retryScan] = useState(0)
  const [gitError, reportGit] = useState('')
  const [operationError, reportOperation] = useState('')
  // Re-read on entry and after the workspace watcher refreshes the index.
  // Git mutations already return a fresh status and must not race a background read.
  useEffect(() => {
    if (!connected || busy) return
    reportGit('')
    const project = s.project
    let live = true
    scan(true)
    void api('git', { operation: 'status' })
      .then((result) => {
        if (!live || project !== s.project) return
        s.git = result
        setDiffPath('')
        s.gitOutput = ''
        pick((old) => old.filter((f) => result.changes.some((c) => c.path === f)))
        s.update()
      })
      .catch((e) => {
        if (!live || project !== s.project) return
        s.git = undefined
        reportGit(String(e))
        pick([])
        s.notice(e)
      })
      .finally(() => {
        if (live) scan(false)
      })
    return () => {
      live = false
    }
  }, [s.project, connected, s.entries, retry])
  // The invoking button is disabled while the confirmation dialog is open.
  // Chromium cannot restore its focus until React enables the button again.
  const cancelled = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (busy || reading || !cancelled.current) return
    if (document.activeElement === document.body) cancelled.current.focus()
    cancelled.current = null
  }, [busy, reading])
  function beginAction() {
    const trigger = document.activeElement
    const entries = s.entries
    wait(true)
    return function onCancel() {
      if (trigger instanceof HTMLButtonElement) cancelled.current = trigger
      // A watcher refresh during confirmation was skipped while busy.
      // Cancellation returns no status, so catch up before restoring focus.
      if (s.entries !== entries) {
        scan(true)
        retryScan((n) => n + 1)
      }
    }
  }
  async function act(op: Input['git']['operation'] | 'review', selected?: string[]) {
    const onCancel = beginAction()
    reportOperation('')
    try {
      const completed =
        op === 'review'
          ? await s.gitAction('pull', undefined, undefined, 'review')
          : await s.gitAction(op, selected, op === 'commit' ? message : undefined)
      if (!completed) return onCancel()
      setDiffPath(op === 'diff' ? selected?.[0] || '' : '')
      if (op === 'commit') {
        pick([])
        type('')
        searchFiles('')
      } else if (op !== 'diff') {
        // A refresh or Fetch must not discard the author's in-progress selection.
        pick((old) => old.filter((f) => s.git?.changes.some((c) => c.path === f)))
      }
    } catch (error) {
      const text = (error instanceof Error ? error.message : String(error)).replace(
        /^Error invoking remote method .*?Error: /,
        '',
      )
      reportOperation(tr(text))
    } finally {
      wait(false)
    }
  }
  async function undo(path: string) {
    const onCancel = beginAction()
    const project = s.project
    try {
      const clean = () => {
        if (project !== s.project || s.pending.some((t) => t.path === path))
          throw Error('請先儲存這份原稿，再撤銷 Git 變更')
      }
      clean()
      const plan = await api('gitUndo', { path })
      if (
        !(await askStudio(
          plan.description + (privateDiff(path) ? ' 請確認保護內容與密碼表相符。' : ''),
          'gitUndo',
          path,
        ))
      )
        return onCancel()
      clean()
      await api('gitUndo', { path, token: plan.token })
      const tab = s.tabs.find((t) => t.path === path)
      if (plan.removed && tab && !s.pending.includes(tab)) await s.close(tab.id)
      await s.refresh()
      setDiffPath('')
      pick(files.filter((f) => f !== path))
      await s.gitAction('status')
      s.notice('已更新本機 Git 工作區')
    } catch (err) {
      s.notice(err)
    } finally {
      wait(false)
    }
  }
  function editor(path: string) {
    const doc = s.entries.find((t) => t.path === path)
    if (doc) return () => s.open(path)
    if (!/\.(png|jpe?g|webp|gif)$/i.test(path)) return
    if (path.startsWith('source/img/'))
      return () => {
        s.go('assets')
        s.assetTarget = path.slice(6)
        s.update()
      }
    const owner = s.articles.find((t) => path.startsWith(assetDir(t.path) + '/'))
    if (owner)
      return async () => {
        await s.open(owner.path)
        s.showAsset(owner.path, path.slice(assetDir(owner.path).length + 1))
      }
  }
  const remote = connected && !!g?.remote && !window.studio.practice
  const onMain = g?.branch === 'main' && !g.rebasing
  const disabled = busy || reading || !connected
  const unsaved = s.pending.length
  const dirty = !!g?.changes.length
  const hidden = files.filter((f) => !matches(f)).length
  const blocked = disabled || !!unsaved
  useEffect(() => {
    if (!files.length) limitFiles(false)
  }, [files.length])
  const clearFilter = () => {
    searchFiles('')
    limitFiles(false)
  }
  if (!connected)
    return (
      <>
        <GitSetup />
        <LocalDrafts />
      </>
    )
  const localText = window.studio.practice
    ? '本機演練 · 提交只保留在副本，不會推送或部署。'
    : '尚未設定 origin，提交只保留在本機。'
  return (
    <>
      <div className="gitBar box">
        <div className="row wrap">
          <GitBranch />
          <strong>{g?.rebasing ? 'Rebase 進行中' : g?.branch || (g ? '未在分支上' : 'Git')}</strong>
          <span className="grow gitTarget">
            {g ? (remote ? g.remote : tr(localText)) : reading ? '正在讀取版本庫…' : ''}
          </span>
          <button
            title="重新整理 Git 變更，保留仍存在的選取"
            disabled={disabled}
            onClick={() => {
              scan(true)
              reportOperation('')
              retryScan((n) => n + 1)
            }}
          >
            <RefreshCw />
            {tr('重新整理')}
          </button>
        </div>
        {gitError && !g && <small role="alert">{gitError}</small>}
        {remote && <GitAccess refresh={retry} />}
        {remote && <SourceSync key={g?.remote} />}
        {g?.changes.some((c) => c.path === 'source/stickies/stickies.yml' && c.status === 'UU') && (
          <StickyResolution />
        )}
        {connected && <PrivateFiles />}
        <LocalDrafts />
        {operationError && (
          <div className="gitIssue row" role="alert">
            <span className="grow">{operationError}</span>
            {remote && g && <button onClick={()=>{
              s.gitGuide={target:s.access?.read==='ok'?'scope':'access',remote:g.remote}
              s.update()
            }}>{s.access?.read==='ok'?(isEnglish()?'Review sync scope':'核對同步範圍'):(isEnglish()?'Review access':'前往權限檢查')}</button>}
            <button onClick={() => reportOperation('')}>{tr('關閉')}</button>
          </div>
        )}
        {g?.rebasing && (
          <small role="status">
            {tr('請先解決衝突，使用 git add 暫存處理好的檔案，再繼續 Rebase。也可以取消，回到拉取前。')}
          </small>
        )}
        {g && !g.rebasing && !onMain && (
          <small role="status">請先在外部 Git 工具切換至 main 再提交或同步。</small>
        )}
        {unsaved > 0 && connected && (
          <small role="status">
            有 {unsaved} 份未存原稿，請按 Ctrl+Shift+S 儲存全部，再進行 Git 操作。<PendingLink/>
          </small>
        )}
        {connected && g && (g.rebasing || onMain) && (
          <div className="row wrap gitOperations">
            {g.rebasing ? (
              <>
                <button className="active" disabled={blocked} onClick={() => act('continue')}>
                  繼續 Rebase
                </button>
                <button disabled={blocked} onClick={() => act('abort')}>
                  取消 Rebase
                </button>
              </>
            ) : (
              <>
                {remote && (
                  <>
                    <button
                      className="outline"
                      disabled={disabled || g.inProgress}
                      onClick={() => act('review')}
                    >
                      {tr('查看遠端差異')}
                    </button>
                    <button
                      className="active"
                      title="origin/main"
                      disabled={blocked || dirty || g.inProgress}
                      onClick={() => act('pull')}
                    >
                      {isEnglish() ? 'Review and pull' : '檢視並拉取'}
                    </button>
                    <button
                      className="active"
                      disabled={blocked || !g.head || g.inProgress}
                      onClick={() => act('push')}
                    >
                      推送 main
                    </button>
                    <span className="gitCounts">
                      {g.tracked ? (
                        <>
                          {tr('本機追蹤紀錄')} · {tr('落後')} {g.behind} · {tr('領先')} {g.ahead}
                        </>
                      ) : (
                        tr('尚無遠端追蹤紀錄')
                      )}
                    </span>
                  </>
                )}
                <button
                  className="outline"
                  disabled={blocked || !g.resetTarget}
                  title={
                    g.resetTarget
                      ? g.resetTarget.head.slice(0, 10) + ' · ' + g.resetTarget.subject
                      : '需要上一筆提交，請先完成進行中的 Git 操作或處理衝突'
                  }
                  onClick={() => act('resetSoft')}
                >
                  撤回上次提交 <code className="key">git reset --soft HEAD^</code>
                </button>
                <details>
                  <summary>其他 Git 操作</summary>
                  <div className="row wrap">
                    {remote && (
                      <button disabled={blocked} onClick={() => act('fetch')}>
                        Fetch
                      </button>
                    )}
                    <button disabled={blocked || !dirty} onClick={() => act('stash')}>
                      Stash
                    </button>
                    <button disabled={blocked} onClick={() => act('pop')}>
                      Stash pop
                    </button>
                  </div>
                  {remote && !dirty && !blocked && <RewritePanel />}
                </details>
              </>
            )}
          </div>
        )}
        {remote && onMain && g?.outgoing?.length ? (
          <details className="gitOutgoing">
            <summary>
              {tr('待推送提交')} · {g.ahead}
            </summary>
            {g.outgoing.map((c) => (
              <div key={c.id}>
                <code>{c.id}</code>
                <span>{c.title}</span>
              </div>
            ))}
            {g.ahead > 10 && <small>{tr('僅列出最近 10 筆提交。')}</small>}
          </details>
        ) : null}
        {remote && onMain && (
          <small>
            {dirty ? '先提交或 Stash 本機變更才能拉取。 ' : ''}推送會送出 main
            的所有未推送提交，可能觸發部署。
          </small>
        )}
      </div>
      {s.deployment && !window.studio.practice && <PushedDeployment report={s.deployment} />}
      {s.articles.some((e) => e.ignoredDraft) && (
        <div className="warnBox" role="alert">
          {ignoredDraftWarning} 本機工作樹含這類標記，請先核對待提交或推送的版本。
          <button onClick={() => s.go('check')}>前往發布前檢查</button>
        </div>
      )}
      {g && !reading && !g.rebasing && <GitExtras files={files} pick={pick} />}
      <div className="row wrap">
        <h3 className="grow">檔案變更</h3>
        {files.length > 1 && <button onClick={() => pick([])}>清空選取 · {files.length}</button>}
      </div>
      {g && (g.changes.length > 1 || fileQuery || pickedOnly) && (
        <div className="gitScope">
          <div className="row wrap">
            <input
              type="search"
              className="grow"
              placeholder="篩選變更路徑"
              aria-label="篩選變更路徑"
              value={fileQuery}
              onChange={(e) => searchFiles(e.target.value)}
            />
            <label className="row">
              <input
                type="checkbox"
                checked={pickedOnly && files.length > 0}
                disabled={!files.length}
                onChange={(e) => limitFiles(e.target.checked)}
              />
              只看已選
            </label>
            <span>
              已選 {files.length} / {g.changes.length}
            </span>
          </div>
          {!!hidden && (
            <div className="gitHidden row wrap">
              <span className="grow" role="status">
                已選的 {hidden} 個檔案被篩選隱藏，仍會一起提交。
              </span>
              <button
                onClick={() => {
                  searchFiles('')
                  limitFiles(true)
                }}
              >
                核對全部已選
              </button>
              <button onClick={() => pick(files.filter(matches))}>只保留可見選取</button>
            </div>
          )}
          {!g.changes.some((c) => matches(c.path)) && (
            <p>
              沒有符合的變更。
              <button onClick={clearFilter}>重設篩選</button>
            </p>
          )}
        </div>
      )}
      {reading ? (
        <p role="status">正在讀取 Git 變更…</p>
      ) : g && !g.changes.length ? (
        <p className="mut">目前沒有未提交的檔案。</p>
      ) : null}
      {['內容與素材', '原始碼與設定'].map((name, i) => {
        const group = g?.changes
          .filter((c) => matches(c.path))
          .filter(
            (c) =>
              Number(
                /^(?:src\/|scripts\/|astro\.config\.|(?:tsconfig|jsconfig|package(?:-lock)?)\.json$)/.test(
                  c.path,
                ),
              ) === i,
          )
        return group?.length ? (
          <section key={name}>
            <h4 className="row wrap">
              <span className="grow">
                {tr(name)} · {group.length}
              </span>
              {g && g.changes.length > 1 && group.some((c) => !privateDiff(c.path)) && (
                <button
                  disabled={busy || reading}
                  onClick={() => {
                    const paths = group.map((c) => c.path).filter((f) => !privateDiff(f))
                    pick(
                      paths.every((f) => files.includes(f))
                        ? files.filter((f) => !paths.includes(f))
                        : [...new Set([...files, ...paths])],
                    )
                  }}
                >
                  {group.filter((c) => !privateDiff(c.path)).every((c) => files.includes(c.path))
                    ? '取消選取一般檔案'
                    : '選取一般檔案'}
                </button>
              )}
            </h4>
            {group.map(({ path, status }) => (
              <div key={path} className={'gitChange ' + (files.includes(path) ? 'picked' : '')}>
                <div
                  className="row entry"
                  role="checkbox"
                  aria-checked={files.includes(path)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && ['Enter', ' '].includes(e.key)) {
                      e.preventDefault()
                      e.currentTarget.click()
                    }
                  }}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button,input') || busy || reading) return
                    pick(files.includes(path) ? files.filter((v) => v !== path) : [...files, path])
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label={'選取 ' + path}
                    disabled={busy || reading}
                    checked={files.includes(path)}
                    onChange={() =>
                      pick(files.includes(path) ? files.filter((f) => f !== path) : [...files, path])
                    }
                  />
                  <code
                    className={
                      'gitFlag ' +
                      (/[?A]/.test(status)
                        ? 'newFile'
                        : /D/.test(status)
                          ? 'deletedFile'
                          : 'editedFile')
                    }
                  >
                    {status}
                  </code>
                  {privateDiff(path) ? (
                    <span className="grow">{path} · 私密內容</span>
                  ) : (
                    <span className="grow gitPath">{path}</span>
                  )}
                  {!status.endsWith('D') && editor(path) && (
                    <button
                      aria-label={'前往修改 ' + path}
                      disabled={busy || reading}
                      onClick={editor(path)}
                    >
                      前往修改
                    </button>
                  )}
                  {!g?.rebasing && (
                    <button
                      disabled={busy || reading}
                      aria-label={'撤銷變更 ' + path}
                      onClick={() => undo(path)}
                    >
                      {status.endsWith(' ') || status === ' A' ? '取消暫存' : '撤銷變更'}
                    </button>
                  )}
                  {!privateDiff(path) && (
                    <button
                      disabled={busy || reading}
                      aria-label={'檢視差異 ' + path}
                      onClick={() => (diffPath === path ? setDiffPath('') : act('diff', [path]))}
                    >
                      {diffPath === path ? '收起差異' : '差異'}
                    </button>
                  )}
                </div>
                {diffPath === path && !privateDiff(path) && (
                  <Changes patch={s.gitOutput || '沒有文字差異'} git />
                )}
              </div>
            ))}
          </section>
        ) : null
      })}
      {s.gitOutput && !diffPath && !s.gitOutput.startsWith('diff --git ') && (
        <pre aria-label="Git 輸出" tabIndex={0}>
          {s.gitOutput}
        </pre>
      )}
      {onMain && dirty && (
        <div className="gitCommitDock">
          <div className="row gitCommit">
            <input
              aria-label="提交訊息"
              placeholder="提交訊息"
              value={message}
              onChange={(e) => type(e.target.value)}
            />
            <button
              disabled={blocked || !files.length || !message.trim()}
              className="primary"
              onClick={() => act('commit', files)}
            >
              {files.length ? '提交 ' + files.length + ' 個檔案' : '提交至本機'}
            </button>
          </div>
          <small>
            {!files.length
              ? '先點選要提交的檔案。'
              : hidden
                ? '包含 ' + hidden + ' 個目前看不到的檔案，確認前請核對清單。'
                : '只提交勾選的檔案到本機，不會推送。'}
          </small>
        </div>
      )}
    </>
  )
}
function Files() {
  const s = useStudio()
  const [local, setLocal] = useMemory('site-query:' + s.filter, '')
  const full = s.view === 'search'
  const q = full ? s.fullText : local
  const games =
    !full && s.filter === 'independent'
      ? s.entries.filter((e) => gameRoute(e.path) && e.path.toLowerCase().includes(local.toLowerCase()))
      : []
  const items = full
    ? []
    : s.entries.filter(
        (e) =>
          (e.title + ' ' + e.path).toLowerCase().includes(local.toLowerCase()) &&
          (s.filter === 'independent'
            ? e.kind === 'private-page' || /^src\/pages\/[^[]+\.astro$/.test(e.path)
            : ['page', 'data'].includes(e.kind)),
      )
  return (
    <>
      <div className="row">
        <Search />
        <input
          id="search"
          type="search"
          autoFocus={full}
          placeholder={full ? '搜尋本機檔案內文' : '標題、路徑'}
          value={q}
          onChange={(e) => {
            if (full) {
              s.fullText = e.target.value
              s.update()
            } else setLocal(e.target.value)
          }}
        />
        {!full && s.filter === 'independent' && (
          <button className="pageAdd" onClick={() => s.newDoc('private-page')}>
            新增保護頁
          </button>
        )}
      </div>

      {full ? (
        <SearchResults key={s.project?.root} query={q} />
      ) : s.filter === 'independent' ? (
        <>
          {window.studio.practice && (
            <p className="mut">
              演練副本未匯入真實上鎖頁。可在此新增測試頁，或用 npm start 開啟原工作區管理現有頁面。
            </p>
          )}
          {items.some((d) => d.kind === 'private-page') && (
            <>
              <h3>獨立上鎖頁</h3>
              <p className="mut">選取頁面即可編輯內文、圖片和讀者密碼。</p>
              <Rows entries={items.filter((d) => d.kind === 'private-page')} />
            </>
          )}
          <Independent games={games} />
          {items.some((d) => d.kind === 'code') && (
            <>
              <h3>Astro 頁面</h3>
              <Rows entries={items.filter((d) => d.kind === 'code')} />
            </>
          )}
        </>
      ) : (
        <div className="siteGroups">
          <section className="box">
            <h3>{tr('分類與頁面敘述')}</h3>
            <button onClick={() => s.go('website')}>{tr('網站設定')} →</button>
            {[
              custom,
              presentation,
              s.entries.some((e) => e.path === siteConfig) ? siteConfig : homepage,
              appearance,
            ].map((file) =>
              s.entries.some((e) => e.path === file) ? (
                <button key={file} onClick={() => s.open(file, 'compose').catch(s.notice)}>
                  {tr(siteFormNames[file])}
                </button>
              ) : null,
            )}
            {!s.entries.some((e) => e.path === presentation) && (
              <small>品牌與閱讀版面需要新版 Blog。舊演練副本可另取名稱重新建立。</small>
            )}
            <button onClick={() => s.go('categories')}>{tr('分類管理')}</button>
            <button
              onClick={async () => {
                try {
                  await s.open('src/lib/page-intros.json', 'compose')
                } catch (err) {
                  s.notice(err)
                }
              }}
            >
              {tr('編輯頁首敘述')}
            </button>
          </section>
          {[...new Set(items.map((d) => d.path.split('/')[1]))].map((group) => {
            const files = s.entries
              .filter((d) => ['page', 'data'].includes(d.kind) && d.path.split('/')[1] === group)
              .sort((a, b) => Number(a.kind === 'data') - Number(b.kind === 'data'))
            const label =
              group === 'about'
                ? 'About 編輯室'
                : files.find((d) => d.kind === 'data')?.title || files[0].title
            return (
              <section className="box" key={group}>
                <h3>{group === 'about' || files.some((d) => d.kind === 'data') ? tr(label) : label}</h3>
                {files.map((d) => (
                  <div key={d.id} className="row">
                    <button
                      className="sitePart grow"
                      onClick={async () => {
                        if (group === 'stickies') return s.stickies()
                        await s.open(d.path, 'fields')
                      }}
                    >
                      <span>
                        {d.kind === 'data'
                          ? group === 'about'
                            ? '個人經歷'
                            : group === 'projects'
                              ? '編輯專案與作品連結'
                              : group === 'goals'
                                ? '編輯目標與進度'
                                : group === 'stickies'
                                  ? '寫一句話與整理便利貼'
                                  : '編輯清單與欄位'
                          : group === 'about'
                            ? '自介、技能與領域'
                            : '頁首與介紹'}
                      </span>
                      <small>{group === 'stickies' ? '暫存、公開與封存' : d.path}</small>
                    </button>
                    {group !== 'stickies' && (
                      <button title={'原始碼 · ' + d.path} onClick={() => s.open(d.path)}>
                        {d.kind === 'data' ? 'YAML' : 'Markdown'}
                      </button>
                    )}
                  </div>
                ))}
              </section>
            )
          })}
          {!items.length && <p>查無符合的頁面</p>}
        </div>
      )}
    </>
  )
}
import { Categories } from './CategoryRoom'
export function WorkArea() {
  const s = useStudio()
  const title = {
    categories: '分類管理',
    board: '寫作計畫',
    home: '寫作台',
    list: s.batchMode ? '批次整理' : '文章庫',
    assets: '素材庫',
    edit: '編輯',
    files: '原始碼工作區',
    git: 'Git 同步中心',
    settings: '工作室設定',
    website: '網站設定',
    history: '版本紀錄',
    check: '發布前檢查',
    search: '全文搜尋',
    pages: s.filter === 'independent' ? '獨立頁面與遊戲' : '網站資料',
    collections: '文庫編輯室',
    series: '星圖與系列',
  }[s.view]

  return (
    <section className="studio page">
      <div className="row">
        <PageBack />
        <h1 className="grow">{tr(title)}</h1>
        {s.view === 'settings' && <button onClick={openGuide}>{tr('使用手冊 · F1')}</button>}
        {s.view === 'settings' && (
          <button onClick={() => s.show('credits')}>
            <img className="appMark" width="22" height="22" src="./asterquire.png" alt="" />
            {tr('關於 Asterquire Studio')}
          </button>
        )}
        {s.view === 'assets' && s.current && (
          <button
            className="backToArticle active"
            title={'回到《' + s.current.title + '》'}
            onClick={() => {
              s.go('edit')
              requestAnimationFrame(focusEditor)
            }}
          >
            ← 回到原稿
          </button>
        )}
        {s.view !== 'git' && (
          <button title="重新讀取" onClick={() => s.refresh()}>
            <RefreshCw />
          </button>
        )}
        {s.view === 'list' && <button onClick={() => s.go('categories')}>{tr('分類管理')}</button>}
        {s.view === 'list' && (
          <button className="primary" onClick={() => s.newDoc(s.filter === 'post' ? 'post' : 'draft')}>
            ＋ 新增文章
          </button>
        )}
      </div>
      {s.view === 'categories' && <Categories />}
      {s.view === 'files' && <SourceSpace />}
      {s.view === 'list' && <Library />}
      {['pages', 'search'].includes(s.view) && <Files key={s.view + '|' + s.filter} />}
      {s.view === 'git' && <Git key={s.project?.root} />}
      {s.view === 'board' && <Board />}
      {s.view === 'history' && <HistoryList key={s.filter} />}
      {s.view === 'collections' && <CollectionRoom key={s.project?.root} />}
      {s.view === 'series' && (
        <>
          <Inspector relations />
          <Series />
        </>
      )}
      {s.view === 'assets' && <Pictures manage />}
      {s.view === 'website' && <SiteFiles />}
      {s.view === 'settings' && (
        <>
          <label className="row box">
            {tr('介面語言')}
            <select
              value={languageChoice()}
              onChange={(e) => {
                setLanguage(e.target.value)
                s.update()
              }}
            >
              <option value="">{tr('遵循設定檔')}</option>
              <option value="zh-TW">繁體中文（台灣）</option>
              <option value="en">English</option>
            </select>
          </label>
          {window.studio.practice ? (
            <section className="box" id="asterquire-cloud">
              <h3>Asterquire Cloud · 練習模式</h3>
              <p>
                練習副本僅保存在這部電腦。用 npm start 開啟正式工作區，在此配對
                你自己的私人設定庫。設定庫與 Blog 分開，離線可繼續編輯。
              </p>
            </section>
          ) : (
            <StatePanel />
          )}
          <h3>{tr('編輯器偏好')}</h3>
          <button className="box layoutButton" onClick={() => s.show('layout')}>
            寫作版面與配色 <kbd className="key">Ctrl ,</kbd>
          </button>
          <Display />
          <SaveSettings />
          <div className="row">
            <label className="grow" htmlFor="authorFont">
              文字大小 {s.prefs.font}px
            </label>
            <button
              type="button"
              className="resetPref"
              disabled={s.prefs.font === 16}
              onClick={() => {
                s.prefs.font = 16
                s.persist()
              }}
              aria-label="還原文字大小"
              title="還原文字大小"
            >
              ↺
            </button>
          </div>
          <input
            id="authorFont"
            type="range"
            min="13"
            max="24"
            value={s.prefs.font}
            onChange={(e) => {
              s.prefs.font = +e.target.value
              s.persist()
            }}
          />
          <div className="row">
            <label className="grow" htmlFor="authorSpacing">
              行距 {s.prefs.spacing}
            </label>
            <button
              type="button"
              className="resetPref"
              disabled={s.prefs.spacing === 1.95}
              onClick={() => {
                s.prefs.spacing = 1.95
                s.persist()
              }}
              aria-label="還原行距"
              title="還原行距"
            >
              ↺
            </button>
          </div>
          <input
            id="authorSpacing"
            type="range"
            min="1.4"
            max="2.6"
            step=".05"
            value={s.prefs.spacing}
            onChange={(e) => {
              s.prefs.spacing = +e.target.value
              s.persist()
            }}
          />
          <DateDisplay />
          <Environment />

          <Templates />
          <ProfileBackup />

          <h3>{tr('進階工具')}</h3>
          <button className="box" onClick={() => s.go('files')}>
            <FileCode />
            {tr('原始碼工作區')}
          </button>
        </>
      )}
      {s.view === 'check' && <Inspector />}
    </section>
  )
}
