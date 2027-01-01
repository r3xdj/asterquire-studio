import { tr } from './i18n'
import { useEffect, useState } from 'react'
import { ExternalLink, CheckCircle2, CircleAlert, Clock3 } from 'lucide-react'
import { api, useStudio } from './studio'
import type { Results } from '../shared/api'
const states: Record<string, string> = {
  success: '成功',
  failure: '失敗',
  cancelled: '已取消',
  timed_out: '逾時',
  skipped: '已略過',
  action_required: '需要處理',
  queued: '排隊中',
  in_progress: '執行中',
  pending: '等待中',
  waiting: '等待中',
  requested: '已送出',
  neutral: '無結論',
  stale: '已過期',
}
export function Deployment() {
  const s = useStudio()
  const [report, set] = useState<Results['monitor']>()
  const [busy, wait] = useState(false)
  const [error, say] = useState('')
  const current = s.git
  useEffect(() => {
    set(undefined)
    say('')
    wait(false)
  }, [current, s.project])
  async function refresh() {
    if (busy) return
    set(undefined)
    wait(true)
    say('')
    try {
      const result = await api('monitor', null)
      if (s.git === current) set(result)
    } catch (e) {
      if (s.git === current)
        say(
          '未知 · ' +
            String((e as Error).message)
              .split('Error: ')
              .at(-1)!
              .replace(/^未知，/, ''),
        )
    } finally {
      if (s.git === current) wait(false)
    }
  }
  return (
    <>
      <div className="row wrap">
        <button
          className="outline"
          disabled={!s.editable || !current?.remote || busy}
          onClick={refresh}
        >
          {s.project?.appMode ? tr('查詢 GitHub main') : tr('查詢 Actions 與 Pages')}
        </button>
        <small role="status">{busy ? '正在核對遠端 main…' : error}</small>
      </div>
      {report && (
        <section className="box deployReport" aria-label="遠端建置與部署">
          <div className="row wrap">
            <strong className="grow">
              {report.repo}　main · {report.sha.slice(0, 10)}
            </strong>
            <small>查詢於 {new Date(report.time).toLocaleString('zh-TW', { hour12: false })}</small>
          </div>
          {report.appMode ? (
            <p>{tr('GitHub App 僅核對 main 提交，沒有讀取 Actions 或部署狀態的權限。')}</p>
          ) : (
            (['actions', 'pages'] as const).map((source) => {
              const rows = report[source]
              const provider = source === 'actions' ? 'GitHub Actions' : 'Cloudflare Pages'
              return (
                <div className="deployService" key={source}>
                  <strong>{provider}</strong>
                  <div>
                    {!rows ? (
                      <span>未知 · 請確認網路、gh 登入和讀取權限</span>
                    ) : rows.length === 0 ? (
                      <span>這次提交尚未收到回報</span>
                    ) : (
                      rows.map((row) => {
                        const Icon =
                          row.status === 'success'
                            ? CheckCircle2
                            : ['queued', 'in_progress', 'pending', 'waiting', 'requested'].includes(
                                  row.status,
                                )
                              ? Clock3
                              : CircleAlert
                        const tone =
                          Icon === CheckCircle2
                            ? 'ok'
                            : Icon === Clock3
                              ? 'waiting'
                              : ['failure', 'timed_out', 'action_required'].includes(row.status)
                                ? 'error'
                                : 'other'
                        return (
                          <div className="row wrap" key={row.id}>
                            <strong className="deployOutcome" data-tone={tone}>
                              <Icon size={15} aria-hidden />
                              {states[row.status] ?? '未知'}
                            </strong>
                            <span className="grow">{row.name !== provider && row.name}</span>
                            {row.details && (
                              <button
                                title="用系統瀏覽器開啟檢查結果"
                                onClick={() =>
                                  void api('openReport', { sha: report.sha, source, id: row.id }).catch(
                                    s.notice,
                                  )
                                }
                              >
                                查看結果 <ExternalLink size={14} />
                              </button>
                            )}
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )
            })
          )}
          <small>依 GitHub 回報顯示。再次查詢可更新狀態。</small>
        </section>
      )}
    </>
  )
}
