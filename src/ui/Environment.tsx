import { InstallSite } from './InstallSite'
import { useEffect, useState } from 'react'
import { RefreshCw, FolderOpen, CheckCircle2, CircleAlert, WifiOff } from 'lucide-react'
import { api, useStudio } from './studio'
import { GitHubAccount } from './GitHubAccount'
import { ConnectOrigin } from './AppRepository'
import { isEnglish, schemaLabel, tr } from './i18n'
import { openRepair, previewRepair } from './RepairLink'
import type { Results } from '../shared/api'
type Report = Results['environment']
const gitStatus: Record<string, string> = {
  ready: '工作樹根目錄已確認',
  invalid: '無法驗證工作樹，請檢查 .git 及目錄權限',
  missing: '未找到 Git，可離線編輯',
  readonly: '唯讀模式未執行 Git 檢查',
  linked: '.git 指向連結，已停用 Git 操作',
  absent: '目前只有本機檔案，可編輯及預覽',
  parent: 'Git 根目錄在上層，已停用 Git 操作以免提交其他專案',
}
function useOnline() {
  const [online, set] = useState(navigator.onLine)
  useEffect(() => {
    const handler = () => set(navigator.onLine)
    window.addEventListener('offline', handler)
    window.addEventListener('online', handler)
    return () => {
      window.removeEventListener('offline', handler)
      window.removeEventListener('online', handler)
    }
  }, [])
  return online
}
function limitation(p: Report) {
  if (!p.compatible) return '內容定義不符合 Asterquire Theme 1 · 請核對 src/content.config.ts'
  if (p.denied.length)
    return (
      (isEnglish() ? 'Cannot write to ' : '沒有寫入權限 · ') + p.denied.join(isEnglish() ? ', ' : '、')
    )
  return ''
}
export function ProjectHint() {
  const s = useStudio()
  const p = s.project!
  const online = useOnline()
  const reason = limitation(p)
  const hint = !s.editable
    ? reason || '尚未信任此工作區'
    : !online
      ? '目前離線，仍可在本機寫作'
      : s.githubPending
        ? isEnglish()
          ? 'GitHub unavailable. Keep writing locally while we retry.'
          : 'GitHub 連線待驗，可繼續本機寫作，稍後自動重試。'
        : !p.installed || p.mismatch.length
          ? '可繼續寫作，預覽前請先備妥相依套件'
          : !p.nodeMatches
            ? '請核對 Node 版本再預覽'
            : p.gitState !== 'ready'
              ? gitStatus[p.gitState]
              : ''
  if (!hint) return null
  return (
    <button
      className="setupHint"
      onClick={() => {
        const to = !s.editable
          ? 'workspace'
          : !online
            ? 'environment'
            : s.githubPending && !window.studio.practice
              ? 'account'
              : (previewRepair() ?? 'environment')
        void openRepair(to).catch(s.notice)
      }}
    >
      {online ? <CircleAlert /> : <WifiOff />}
      <span className="grow">
        {!s.editable ? '唯讀 · ' : ''}
        {tr(hint)}
      </span>
      本機環境 →
    </button>
  )
}
function RebuildIndex() {
  const s = useStudio()
  const [report, set] = useState<Results['rebuild']>()
  const [busy, wait] = useState(false)
  const [message, say] = useState('')
  async function run(confirm?: string) {
    const project = s.project
    wait(true)
    say('')
    try {
      const result = await api('rebuild', { confirm })
      if (project !== s.project) return
      if (!confirm) {
        set(result)
        return
      }
      set(undefined)
      await s.refresh()
      say('索引已重建，共 ' + result.total + ' 份文件')
    } catch (e) {
      set(undefined)
      s.notice(e)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="box">
      <div className="row wrap">
        <strong className="grow">文件索引</strong>
        {!report && (
          <button disabled={busy || !s.editable} onClick={() => run()}>
            預覽重建索引
          </button>
        )}
      </div>
      <small>重新讀取 Blog 資料夾，保留釘選、計畫與未存稿。只更新本機索引。</small>
      {report && (
        <>
          <p>
            共 {report.total} 份文件 · 延用 {report.retained} 份 · 新增 {report.added} 份 · 移出索引{' '}
            {report.removed} 份
          </p>
          {report.errors.length > 0 && (
            <details>
              <summary>{report.errors.length} 份文件格式需檢查</summary>
              {report.errors.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </details>
          )}
          <div className="row">
            <button disabled={busy} onClick={() => set(undefined)}>
              取消
            </button>
            <button disabled={busy} onClick={() => run(report.token)}>
              確認重建索引
            </button>
          </div>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  )
}
async function inspectEnvironment(s: ReturnType<typeof useStudio>) {
  const current = s.project
  if (!current) return
  const report = await api('environment', null)
  if (s.project !== current) return
  // Rechecking an open folder must not grant editing rights or trust.
  Object.assign(current, report, { writable: current.writable })
  if (!report.git) s.git = undefined
  s.update()
  return report
}

export function GitSetup() {
  const s = useStudio()
  const p = s.project!
  const en = isEnglish()
  const [busy, wait] = useState(false)
  const [message, say] = useState('')
  const readOnly = !s.editable || p.gitState === 'readonly'
  async function recheck() {
    wait(true)
    say('')
    try {
      const result = await inspectEnvironment(s)
      // The Git panel reads status as soon as this workspace becomes connected.
      if (result && !result.git)
        say(
          en
            ? 'Git is still unavailable. Check the folder and try again.'
            : '仍無法使用 Git。請核對目錄後再試。',
        )
    } catch (e) {
      if (s.project === p) s.notice(e)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="gitBar box" aria-busy={busy}>
      <h3 className="row">
        <FolderOpen />
        {readOnly
          ? en
            ? 'Read-only. Reconnect and verify the site before editing.'
            : '唯讀 · 請重新連接並確認專案可信任後再編輯'
          : p.gitState === 'absent'
            ? en
              ? 'This site has no Git repository yet'
              : '這個網站尚未建立 Git 版本庫'
            : tr(gitStatus[p.gitState])}
      </h3>
      <code className="gitIssue" dir="auto">
        {p.root}
      </code>
      {!readOnly && p.gitState === 'absent' && !window.studio.practice && (
        <>
          <p>
            {en
              ? 'You can keep writing without Git or start tracking this site here.'
              : '不用 Git 也能繼續寫作。若想開始追蹤版本，可在這裡初始化。'}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              wait(true)
              try {
                if ((await api('initGit', p.root)) && s.project === p) await recheck()
              } catch (e) {
                s.notice(e)
              } finally {
                wait(false)
              }
            }}
          >
            {en ? 'Initialize local Git repository' : '建立本機 Git 版本庫'}
          </button>
          {p.appMode && <ConnectOrigin />}
          <small>
            {en
              ? 'Already have a repository? Open its working tree instead. Recheck after setup. Your first commit stays local until you add a remote and push.'
              : '已有版本庫時請開啟原工作樹。設定後按「重新檢查環境」。第一次提交會留在本機，設定遠端並推送後才會上傳。'}
          </small>
        </>
      )}
      <div className="row wrap">
        {!readOnly && (
          <button type="button" className="active" disabled={busy} onClick={recheck}>
            <RefreshCw />
            {busy ? '檢查中…' : '重新檢查環境'}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => s.show('connect')}>
          <FolderOpen />
          重新連接
        </button>
      </div>
      {message && <small role="status">{message}</small>}
    </section>
  )
}

export function Environment() {
  const s = useStudio()
  const en = isEnglish()
  const current = s.project!
  const [p, show] = useState<Report>(current)
  const online = useOnline()
  const [busy, wait] = useState(false)
  const [authorizing, authorize] = useState(false)
  async function reauthorized() {
    if (s.project !== current) return
    const setup = await api('startup', null)
    if (s.project !== current) return
    s.githubPending = setup.offline
    await refresh()
    if (s.project === current && s.project.git) await s.checkAccess()
  }
  async function refresh() {
    wait(true)
    try {
      const report = await inspectEnvironment(s)
      if (!report) return
      show(report)
      if (s.editable && report.git) void s.gitAction('status').catch(s.notice)
    } catch (e) {
      s.notice(e)
    } finally {
      wait(false)
    }
  }
  const reason = limitation(p)
  const row = (label: string, detail: string, ok = true, target?: string) => (
    <div className="envLine" data-repair={target} tabIndex={target ? -1 : undefined}>
      {ok ? <CheckCircle2 /> : <CircleAlert className="attention" />}
      <b>{tr(label)}</b>
      <span>{detail}</span>
    </div>
  )
  return (
    <>
      <div className="row">
        <h3 className="grow">本機環境</h3>
        <button data-repair="environment" disabled={busy || authorizing} onClick={refresh}>
          <RefreshCw />
          {busy ? '檢查中…' : '重新檢查環境'}
        </button>
      </div>
      <div className="box environment">
        <div className="row">
          <strong className="grow">
            {p.name} {p.version && ' · ' + p.version}
          </strong>
          <button data-repair="workspace" disabled={authorizing} onClick={() => s.show('connect')}>
            <FolderOpen />
            重新連接
          </button>
        </div>
        <small>{p.root}</small>
        {row('內容定義', schemaLabel(p.schema) || tr('無法辨識 Blog 版本'), p.compatible)}
        {row(
          '原稿',
          tr(reason) ||
            tr(!s.editable ? '唯讀 · 重新連接並確認信任後才能編輯' : '可編輯 · 儲存前會再檢查版本'),
          s.editable && !reason,
        )}
        {row(
          'Node.js',
          tr(p.node) +
            (en ? ' · Required ' : '　·　專案指定 ') +
            p.required +
            (p.nodeMatches
              ? ''
              : en
                ? '. Select a compatible Node.js version and restart Studio.'
                : '，請使用符合專案的 Node.js 後重啟 Studio。'),
          p.nodeMatches,
          'runtime',
        )}
        {row(
          'npm',
          tr(p.npm) +
            (p.npm === '未找到'
              ? en
                ? ' · Required for installation and builds'
                : ' · 缺少套件管理與正式建置工具'
              : ''),
          p.npm !== '未找到',
          'npm',
        )}
        {row(
          'Astro',
          (p.astroVersion || tr('未安裝')) + (en ? ' · Required ' : '　·　專案指定 ') + p.astro,
          p.installed && !p.mismatch.length,
        )}
        {row(
          '相依套件',
          p.linked
            ? tr('node_modules 是連結，請在工作區內安裝')
            : !p.installed || p.mismatch.length
              ? [
                  p.missing.length
                    ? (en ? 'Missing packages · ' : '缺少 ') + p.missing.join(en ? ', ' : '、')
                    : '',
                  p.mismatch.length
                    ? (en ? 'Version mismatch · ' : '版本不符 ') + p.mismatch.join(en ? ', ' : '、')
                    : '',
                  (en ? 'Run in the site folder · ' : '請在網站根目錄執行 ') +
                    (navigator.platform.startsWith('Win') ? 'npm.cmd' : 'npm') +
                    (p.hasLock ? ' ci' : ' install') +
                    ' --include=optional',
                ]
                  .filter(Boolean)
                  .join(en ? '. ' : '。')
              : tr('已核對直接依賴及 Astro 執行檔'),
          p.installed && !p.mismatch.length,
          'dependencies',
        )}
        {s.editable && (
          <InstallSite
            key={p.root}
            report={p}
            disabled={busy || authorizing}
            onBusy={wait}
            onResult={refresh}
          />
        )}
        {row('Git', tr(gitStatus[p.gitState]) + (p.git ? ' · ' + p.gitVersion : ''), p.git)}
        {!p.appMode &&
          row(
            'GitHub CLI',
            p.gh === '未找到' ? tr('未安裝 · 私人庫驗證與 GitHub 狀態暫不可用') : p.gh,
            p.gh !== '未找到',
          )}
        {row(
          '上鎖原稿',
          (en
            ? 'Edit Markdown directly. Passwords apply to the site and reader preview.'
            : '直接編輯 Markdown · 閱讀密碼僅用於網站與讀者測試') +
            (current.unavailableBackups.length
              ? ' · ' +
                current.unavailableBackups.length +
                (en ? ' earlier backups require the original device.' : ' 份舊備份需回原裝置查看')
              : ''),
          !current.unavailableBackups.length,
        )}
        {row(
          '網路',
          tr(online ? '系統回報已連線 · 未測試遠端' : '離線 · 可編輯本機檔案，連線後再同步'),
          online,
        )}
      </div>
      {!window.studio.practice && (
        <GitHubAccount
          key={current.root}
          screen="workspace"
          disabled={busy}
          onPending={authorize}
          onChange={reauthorized}
        />
      )}
      {!window.studio.practice &&
        current.appMode &&
        s.editable &&
        !authorizing &&
        (current.gitState === 'absent' ||
          (current.gitState === 'ready' && !!s.git && !s.git.remote)) && <ConnectOrigin />}
      <RebuildIndex key={current.root} />
    </>
  )
}
