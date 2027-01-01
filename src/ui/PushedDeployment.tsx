import { ExternalLink } from 'lucide-react'
import type { PushReport } from '../main/push-monitor'
import { isEnglish } from './i18n'
import { api, useStudio } from './studio'

const messages: Record<PushReport['state'], [string, string]> = {
  waiting: ['推送完成，正在等待 Pages 部署回報。', 'Pushed. Waiting for a Pages deployment report.'],
  deployed: ['Cloudflare Pages 已回報部署成功。', 'Cloudflare Pages reported a successful deployment.'],
  failed: [
    'Pages 部署失敗或已中止，請查看提交檢查。',
    'Pages failed or stopped. Review the commit checks.',
  ],
  unavailable: [
    '無法確認部署，請到 GitHub 檢查權限及狀態。',
    'Deployment unconfirmed. Check access and status on GitHub.',
  ],
  app: [
    'GitHub App 無權讀取 Actions 和部署結果，請到 GitHub 查看。',
    'This GitHub App cannot read Actions or deployments. Check the commit on GitHub.',
  ],
  moved: [
    '遠端 main 已變更，已停止追蹤這次推送。',
    'Remote main changed. Tracking stopped for this push.',
  ],
  expired: ['自動查詢已結束，尚未確認部署。', 'Automatic checks ended without confirming deployment.'],
}
const labels: Record<string, [string, string]> = {
  success: ['成功', 'Succeeded'],
  failure: ['失敗', 'Failed'],
  cancelled: ['已取消', 'Cancelled'],
  timed_out: ['逾時', 'Timed out'],
  queued: ['排隊中', 'Queued'],
  in_progress: ['執行中', 'Running'],
  skipped: ['已略過', 'Skipped'],
  action_required: ['需要處理', 'Action required'],
  waiting: ['等待中', 'Waiting'],
  pending: ['等待中', 'Pending'],
}
export function PushedDeployment({ report }: { report: PushReport }) {
  const s = useStudio()
  const lang = isEnglish() ? 1 : 0
  const open = (source: 'commit' | 'site') =>
    void api('openReport', { source, repo: report.repo, sha: report.sha }).catch(s.notice)
  return (
    <section className="box deployReport" aria-label={lang ? 'Last push' : '上次推送'}>
      <div className="row wrap">
        <strong className="grow">
          {report.repo} · main · <code title={report.sha}>{report.sha.slice(0, 12)}</code>
        </strong>
        <button onClick={() => open('commit')}>
          {lang ? 'View commit on GitHub' : '在 GitHub 查看提交'} <ExternalLink size={14} />
        </button>
      </div>
      <p role="status">{messages[report.state][lang]}</p>
      {report.state === 'waiting' && (
        <small>
          {lang
            ? 'Checks run for up to 90 seconds. A successful build alone does not confirm deployment.'
            : '最多自動查詢 90 秒。建置通過仍需等待部署回報。'}
        </small>
      )}
      {(report.actions || report.pages) &&
        (['actions', 'pages'] as const).map((source) => {
          const rows = report[source]
          return (
            <div className="deployService" key={source}>
              <strong>{source === 'actions' ? 'GitHub Actions' : 'Cloudflare Pages'}</strong>
              <div>
                {!rows
                  ? lang
                    ? 'Unavailable'
                    : '無法查詢'
                  : !rows.length
                    ? lang
                      ? 'No report yet'
                      : '尚無回報'
                    : rows.map((row) => (
                        <div className="row wrap" key={row.id}>
                          <span className="grow">{row.name}</span>
                          <span
                            className="deployOutcome"
                            data-tone={
                              row.status === 'success'
                                ? 'ok'
                                : row.status === 'failure'
                                  ? 'error'
                                  : 'other'
                            }
                          >
                            {labels[row.status]?.[lang] ?? (lang ? 'Unconfirmed' : '未確認')}
                          </span>
                        </div>
                      ))}
              </div>
            </div>
          )
        })}
      {report.state === 'deployed' && report.site && (
        <div className="row wrap">
          <button onClick={() => open('site')}>
            {lang ? 'Open website' : '開啟網站'} <ExternalLink size={14} />
          </button>
          <small>{report.site}</small>
        </div>
      )}
    </section>
  )
}
