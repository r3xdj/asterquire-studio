import { useEffect, useState } from 'react'
import { RefreshCw, FolderOpen, CheckCircle2, CircleAlert, WifiOff } from 'lucide-react'
import { api, useStudio } from './studio'
import { isEnglish, tr } from './i18n'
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
  if (p.denied.length) return (isEnglish() ? 'Cannot write to ' : '沒有寫入權限 · ') + p.denied.join(isEnglish() ? ', ' : '、')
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
        : !p.installed
          ? '可繼續寫作，預覽前請先備妥相依套件'
          : !p.nodeMatches
            ? '請核對 Node 版本再預覽'
            : p.gitState !== 'ready'
              ? gitStatus[p.gitState]
              : ''
  if (!hint) return null
  return (
    <button className="setupHint" onClick={() => s.go('settings')}>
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
export function Environment() {
  const s = useStudio()
  const current = s.project!
  const [p, show] = useState<Report>(current)
  const online = useOnline()
  const [busy, wait] = useState(false)
  async function refresh() {
    wait(true)
    try {
      const report = await api('environment', null)
      if (s.project !== current) return
      show(report)
      Object.assign(current, report, { writable: current.writable })
      if (!report.git) s.git = undefined
      s.update()
      if (s.editable && report.git) void s.gitAction('status').catch(s.notice)
    } catch (e) {
      s.notice(e)
    } finally {
      wait(false)
    }
  }
  const reason = limitation(p)
  const row = (label: string, detail: string, ok = true) => (
    <div className="envLine">
      {ok ? <CheckCircle2 /> : <CircleAlert className="attention" />}
      <b>{label}</b>
      <span>{detail}</span>
    </div>
  )
  return (
    <>
      <div className="row">
        <h3 className="grow">本機環境</h3>
        <button disabled={busy} onClick={refresh}>
          <RefreshCw />
          {busy ? '檢查中…' : '重新檢查環境'}
        </button>
      </div>
      <div className="box environment">
        <div className="row">
          <strong className="grow">
            {p.name} {p.version && ' · ' + p.version}
          </strong>
          <button onClick={() => s.show('connect')}>
            <FolderOpen />
            重新連接
          </button>
        </div>
        <small>{p.root}</small>
        {row('內容定義', p.schema || '無法辨識 Blog 版本', p.compatible)}
        {row(
          '原稿',
          reason ||
            (!s.editable ? '唯讀 · 重新連接並確認信任後才能編輯' : '可編輯 · 儲存前會再檢查版本'),
          s.editable && !reason,
        )}
        {row(
          'Node.js',
          p.node +
            '　·　專案指定 ' +
            p.required +
            (p.nodeMatches
              ? ''
              : '，請在 Studio 專案執行 npm install 後重啟，或使用符合專案的 Node.js'),
          p.nodeMatches,
        )}
        {row(
          'npm',
          p.npm + (p.npm === '未找到' ? ' · 缺少套件管理與正式建置工具' : ''),
          p.npm !== '未找到',
        )}
        {row(
          'Astro',
          (p.astroVersion || '未安裝') + '　·　專案指定 ' + p.astro,
          p.installed && !p.mismatch.length,
        )}
        {row(
          '相依套件',
          p.linked
            ? 'node_modules 是連結，請在工作區內安裝'
            : !p.installed || p.mismatch.length
              ? [
                  p.missing.length ? '缺少 ' + p.missing.join('、') : '',
                  p.mismatch.length ? '版本不符 ' + p.mismatch.join('、') : '',
                  '請在 Blog 根目錄檢查 ' + (p.hasLock ? 'npm ci' : 'npm install'),
                ]
                  .filter(Boolean)
                  .join('。')
              : '已核對直接依賴及 Astro 執行檔',
          p.installed && !p.mismatch.length,
        )}
        {row('Git', gitStatus[p.gitState] + (p.git ? ' · ' + p.gitVersion : ''), p.git)}
        {row(
          'GitHub CLI',
          p.gh === '未找到' ? '未安裝 · 私人庫驗證與 GitHub 狀態暫不可用' : p.gh,
          p.gh !== '未找到',
        )}
        {row(
          '上鎖原稿',
          '直接編輯 Markdown · 閱讀密碼僅用於網站與讀者測試' +
            (current.unavailableBackups.length
              ? ' · ' + current.unavailableBackups.length + ' 份舊備份需回原裝置查看'
              : ''),
          !current.unavailableBackups.length,
        )}
        {row(
          '網路',
          online ? '系統回報已連線 · 未測試遠端' : '離線 · 可編輯本機檔案，連線後再同步',
          online,
        )}
      </div>
      <RebuildIndex key={current.root} />
    </>
  )
}
