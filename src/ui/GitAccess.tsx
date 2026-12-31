import { useEffect } from 'react'
import { useStudio } from './studio'
import { isEnglish } from './i18n'
import { accessSummary } from './access-summary'

export function PrivateFiles() {
  const status = useStudio().git?.privateFiles
  if (!status || !(status.ignored || status.tracked || status.pending)) return null
  return (
    <div className="gitIssue">
      {status.ignored &&
        (isEnglish()
          ? 'Git ignores some drafts or protected files. A push or remote deployment will not include those files. '
          : 'Git 已忽略部分草稿或上鎖檔案，這些檔案不會隨推送部署。')}
      {(status.pending || status.tracked) &&
        (isEnglish()
          ? 'Some private files are tracked or available to commit. Rules in .gitignore do not protect tracked files. Push this history only to a verified private repository. '
          : '有私人檔案已追蹤或可提交，.gitignore 不會保護已追蹤檔案。含私人原稿的歷史僅能推送至已核實的私人庫。')}
      {isEnglish()
        ? 'Back up source/_drafts and source/_protected, including .post-passwords.json, to private encrypted storage.'
        : '請將 source/_drafts 和 source/_protected（含 .post-passwords.json）另存至私人加密儲存空間。'}
    </div>
  )
}

export function GitAccess({ refresh }: { refresh: number }) {
  const studio = useStudio()
  const g = studio.git
  const report = studio.access
  useEffect(() => {
    void studio.checkAccess().catch(studio.notice)
  }, [g?.remote, g?.head, studio.online, refresh])
  const summary = report && accessSummary(report)
  return (
    <details className="gitAccess">
      <summary>
        {isEnglish() ? 'Access check' : '權限檢查'} ·{' '}
        {!report
          ? isEnglish()
            ? 'Checking…'
            : '檢查中…'
          : report.remote !== g?.remote
            ? isEnglish()
              ? 'Remote changed. Refresh before continuing.'
              : '遠端有變更，請重新整理。'
            : summary?.warning ||
              (isEnglish()
                ? 'Read only. No push attempted by this check.'
                : '僅讀取遠端，本次檢查未推送。')}
      </summary>
      <dl>
        {summary?.rows.map(([title, value]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <small>
        {isEnglish()
          ? 'To retry, refresh Git changes. Only a confirmed push can verify a write.'
          : '重新整理 Git 變更可重試。只有實際推送後才能確認寫入結果。'}
      </small>
    </details>
  )
}
