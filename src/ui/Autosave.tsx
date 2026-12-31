import { RetentionSelect } from './Retention'
import { useEffect } from 'react'
import { Clock3, CircleAlert, Check, LoaderCircle } from 'lucide-react'
import { useStudio } from './studio'
import { intervals, intervalName, type Autosave, inScope } from '../shared/autosave'

export function SaveSettings() {
  const s = useStudio()
  const config = s.prefs.autosave
  const set = (change: Partial<Autosave>) => {
    s.prefs.autosave = { ...config, ...change }
    s.autoResult = { skips: [] }
    s.persist()
  }
  const pending = s.pending.filter((t) => inScope(config.scope, t.kind))
  return (
    <div className="box saveSettings" id="autosave">
      <div className="row wrap">
        <label className="row grow">
          <input
            type="checkbox"
            checked={config.enabled}
            disabled={!s.editable}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
          定時自動儲存
        </label>
        <span className="mut">僅限此裝置與工作區</span>
      </div>
      <p>將已修改的分頁寫回 Blog 資料夾，保留版本紀錄。不會提交 Git、推送或部署。</p>
      <div className="saveControls">
        <label>
          儲存間隔
          <select
            value={config.seconds}
            disabled={!s.editable}
            onChange={(e) => set({ seconds: Number(e.target.value) })}
          >
            {intervals.map((n) => (
              <option key={n} value={n}>
                每 {intervalName(n)}
              </option>
            ))}
          </select>
        </label>
        <label>
          儲存範圍
          <select
            value={config.scope}
            disabled={!s.editable}
            onChange={(e) => set({ scope: e.target.value as Autosave['scope'] })}
          >
            <option value="articles">文章、草稿與上鎖文章</option>
            <option value="content">再包含固定頁、網站資料與獨立上鎖頁</option>
            <option value="all">全部分頁，包含程式碼</option>
          </select>
        </label>
      </div>
      <div className="row wrap retentionShortcut">
        <RetentionSelect />
        <button disabled={!s.editable} onClick={() => s.go('history')}>
          管理本機版本
        </button>
      </div>
      <small>到期後仍可還原，清理前須先確認。每份文件至少保留最近一次自動儲存。</small>
      {config.scope === 'all' && (
        <small>網站內容定義檔需手動儲存。其他程式碼會直接寫入，儲存不代表建置通過。</small>
      )}
      <small>
        {config.enabled
          ? '下次檢查 ' + pending.length + ' 份有變更的分頁。遇到衝突或無法驗證的欄位會略過。'
          : '關閉後仍會保留本機復原資料，按 Ctrl+S 才會寫入原稿。'}
      </small>
      {config.enabled && s.autoResult.error && <p role="alert">{s.autoResult.error}</p>}
      {config.enabled &&
        s.autoResult.skips
          .filter((skip) => pending.some((t) => t.path === skip.path))
          .map((skip) => (
            <button key={skip.path} className="saveIssue" onClick={() => s.open(skip.path)}>
              {skip.path} · {skip.message} ↗
            </button>
          ))}
    </div>
  )
}

export function SaveIndicator() {
  const s = useStudio()
  const { enabled, seconds, scope } = s.prefs.autosave
  const on = s.editable && enabled
  useEffect(() => {
    if (!on) return
    const id = window.setInterval(() => void s.autosave(), 1000 * seconds)
    return () => window.clearInterval(id)
  }, [s.project, on, seconds, scope])
  const failed = s.manualIssues.size ? s.pending.filter((d) => s.manualIssues.has(d.id)) : []
  if (failed.length) {
    const first = failed[0]
    const message = first.path + ' · ' + s.manualIssues.get(first.id)
    return (
      <button
        className="autoLabel warn manualIssue"
        title={message}
        onClick={async () => {
          await s.open(first.path)
          s.notice(message)
        }}
      >
        <CircleAlert size={14} />
        儲存失敗 · {failed.length} 份
      </button>
    )
  }
  if (!on) return null
  const pending = s.pending.filter((t) => inScope(scope, t.kind))
  const { time, skips, error } = s.autoResult
  const held = skips.filter((x) => pending.some((t) => t.path === x.path))
  const failure = error || held[0]?.message
  const text = s.autoBusy
    ? '自動儲存中…'
    : failure
      ? error
        ? '自動儲存失敗'
        : '自動儲存略過 ' + held.length + ' 份'
      : pending.length
        ? '每 ' + intervalName(seconds) + ' 自動儲存'
        : time
          ? '已自動儲存 ' + time
          : '自動儲存已開啟'
  const Icon = s.autoBusy
    ? LoaderCircle
    : failure
      ? CircleAlert
      : pending.length || !time
        ? Clock3
        : Check
  return (
    <button
      className={'autoLabel' + (failure ? ' warn' : '')}
      title={(failure || text) + ' · 查看自動儲存設定'}
      onClick={() => {
        s.go('settings')
        requestAnimationFrame(() =>
          document.getElementById('autosave')?.scrollIntoView({ block: 'center' }),
        )
      }}
    >
      <Icon size={14} />
      {text}
    </button>
  )
}
