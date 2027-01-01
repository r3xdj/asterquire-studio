import { askStudio } from './Confirm'
import { RepairLink, revealControl } from './RepairLink'
import { useEffect, useRef, useState } from 'react'
import { useStudio } from './studio'
import { isEnglish, tr } from './i18n'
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
  const details = useRef<HTMLDetailsElement>(null)
  const guide = studio.gitGuide
  useEffect(() => {
    if (guide?.target !== 'access' || !g || guide.remote !== g.remote || studio.gitGuide !== guide)
      return
    studio.gitGuide = undefined
    revealControl(details.current?.querySelector('summary') ?? null)
  }, [guide, g?.remote])
  const [outcome, setOutcome] = useState<{ remote: string; ok: boolean }>()
  const [problem, setProblem] = useState('')
  async function connectCli() {
    const project = studio.project
    if (!project || !report) return
    const confirmed = await askStudio(
      isEnglish()
        ? 'Allow GitHub CLI for this site until it closes? Studio checks the account and URL and supplies the helper per Git command for HTTPS reads and pushes. No Git settings will change. This check does not download history.'
        : '本次開啟網站期間允許使用 GitHub CLI？Studio 會核對帳號和網址，僅在各次 HTTPS 讀取及推送指令使用憑證助手。關閉或切換網站即失效，不寫入 Git 設定。本次檢查不會下載歷史。',
      'git',
      '@' + report.account + ' · ' + report.remote,
    )
    if (!confirmed || studio.project !== project || studio.access !== report) return
    setProblem('')
    setOutcome(undefined)
    try {
      const result = await studio.checkAccess(report.fingerprint)
      if (result && studio.project === project)
        setOutcome({ remote: result.remote, ok: !!result.sessionHelper && result.read === 'ok' })
    } catch (error) {
      if (studio.project !== project) return
      setProblem(
        tr(
          String(error instanceof Error ? error.message : error).replace(
            /^Error invoking remote method .*?Error: /,
            '',
          ),
        ),
      )
      await studio.checkAccess().catch(studio.notice)
    }
  }
  const summary = report && accessSummary(report)
  return (
    <details className="gitAccess" ref={details}>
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
      {report?.readFailure === 'https' && !report.appMode && (
        <p>
          {isEnglish()
            ? 'We recommend GitHub App. Save your work and restart Studio to choose it before opening the site. To stay in Git + gh mode, you can temporarily use the verified CLI account below.'
            : '建議使用 GitHub App。先存稿並重開 Studio，在連接網站前選擇登入方式。若要沿用 Git + gh，可暫時使用下方已核實的 CLI 帳號。'}
        </p>
      )}
      {problem && report?.read !== 'ok' && <p role="alert">{problem}</p>}
      {outcome && report && outcome.remote === report.remote && (
        <p role="status">
          {outcome.ok && report.read === 'ok' && report.sessionHelper
            ? isEnglish()
              ? 'Remote read succeeded with GitHub CLI for this session.'
              : '本次已透過 GitHub CLI 成功讀取遠端。'
            : isEnglish()
              ? 'Access is still unverified. Check your account and repository permissions.'
              : '尚未核實遠端讀取，請確認帳號及儲存庫權限。'}
        </p>
      )}
      <div className="row wrap">
        {report &&
          report.gh !== 'unused' &&
          (report.read !== 'ok' || report.mismatch || report.gh !== 'verified') && (
            <RepairLink to="account" />
          )}
        {report?.readFailure === 'https' &&
          report.same &&
          report.kind === 'https' &&
          !report.mismatch &&
          !report.appMode &&
          !report.sessionHelper &&
          report.gh === 'verified' &&
          !!report.account &&
          report.remote === g?.remote && (
            <button className="primary" onClick={connectCli}>
              {isEnglish() ? 'Use GitHub CLI this session' : '本次使用 GitHub CLI'}
            </button>
          )}
        {outcome?.ok &&
          report?.sessionHelper &&
          outcome.remote === report.remote &&
          report.read === 'ok' && (
            <button
              onClick={() =>
                void studio.gitAction('pull', undefined, undefined, 'review').catch(studio.notice)
              }
            >
              {isEnglish() ? 'Review changes again' : '重新比對'}
            </button>
          )}
        <button onClick={() => void studio.checkAccess().catch(studio.notice)}>
          {isEnglish() ? 'Recheck access' : '重新檢查權限'}
        </button>

        {report?.appMode && (report.read !== 'ok' || report.write === 'denied') && (
          <RepairLink to="grant" />
        )}
      </div>
      <small>
        {isEnglish()
          ? 'To retry, refresh Git changes. Only a confirmed push can verify a write.'
          : '重新整理 Git 變更可重試。只有實際推送後才能確認寫入結果。'}
      </small>
    </details>
  )
}
