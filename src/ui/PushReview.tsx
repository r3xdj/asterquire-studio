import { useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Results } from '../shared/api'
import type { PushIssue } from '../main/push-review'
import { api, type Studio } from './studio'
import { jump } from './TextEditor'
import { isEnglish } from './i18n'
import './push-review.css'

const t = (zh: string, en: string) => (isEnglish() ? en : zh)
const labels = {
  link: ['站內連結', 'Internal link'],
  anchor: ['章節', 'Section'],
  image: ['圖片', 'Image'],
  cover: ['封面', 'Cover'],
  wikilink: ['雙向連結', 'Wiki link'],
  embed: ['嵌入', 'Embed'],
  project: ['專案相關文章', 'Related article'],
  metadata: ['文件屬性', 'Metadata'],
  duplicate: ['重複識別碼', 'Duplicate identifier'],
}
type Report = Results['pushReview']
type Choice = { issue: PushIssue; replacement?: string } | 'continue' | 'cancel'
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

async function locate(s: Studio, { issue, replacement }: Exclude<Choice, string>) {
  const project = s.project
  const ready = () => project === s.project && !s.changingWorkspace && s.editable
  if (!ready()) return
  await s.open(issue.path, undefined, ready)
  const doc = s.current
  if (!doc || doc.path !== issue.path || !ready()) return
  const original = doc.raw
  const raw = original.replace(/\r\n/g, '\n')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  const stale = () => !ready() || s.current !== doc || doc.raw !== original || s.view !== 'edit'
  if (stale()) return
  const disk = await api('read', issue.path)
  if (stale()) return
  const { from, to, target } = issue
  if (
    hash !== issue.hash ||
    disk.raw !== original ||
    s.pending.includes(doc) ||
    s.conflict.has(doc.id) ||
    (from >= 0 && raw.slice(from, to) !== target)
  ) {
    s.notice(
      t(
        '目前檔案與待推送版本不同。請核對內容、儲存並提交後再檢查。',
        'The file differs from the commit. Review, save and commit your changes before checking again.',
      ),
    )
    return
  }
  s.raw = true
  s.update()
  await frame()
  if (stale() || !s.raw) return
  if (from < 0) {
    jump(issue.line)
    return
  }
  const point = (at: number) => {
    const prefix = raw.slice(0, at)
    return [prefix.split('\n').length, at - prefix.lastIndexOf('\n')] as const
  }
  const [line, col] = point(from)
  if (replacement !== undefined && issue.suggestions.includes(replacement)) {
    // Keep the original line endings outside the edit, including mixed-EOL files.
    const offset = (pos: number) => {
      let i = 0
      for (let n = 0; n < pos; n++) i += original.startsWith('\r\n', i) ? 2 : 1
      return i
    }
    s.formEdit(original.slice(0, offset(from)) + replacement + original.slice(offset(to)))
    s.notice(
      t(
        '已套用到編輯器。請確認後儲存並提交，再推送。',
        'Applied to the editor. Review, save and commit before pushing.',
      ),
    )
    jump(line, col, line, col + replacement.length)
  } else jump(line, col, ...point(to))
}

function Problem({ issue, done }: { issue: PushIssue; done: (value: Choice) => void }) {
  const [replacement, select] = useState('')
  return (
    <li>
      <button className="reviewJump" onClick={() => done({ issue })}>
        <strong>
          {issue.title || issue.path} · {t('第 ' + issue.line + ' 行', 'Line ' + issue.line)}
        </strong>
        <small>{issue.path}</small>
      </button>
      <div>
        {issue.existing
          ? t('既有', 'Existing')
          : issue.blocking
            ? t('需修正', 'Fix required')
            : t('提醒', 'Warning')}{' '}
        · {labels[issue.kind][isEnglish() ? 1 : 0]} <code>{issue.target}</code>
      </div>
      {issue.from >= 0 && issue.suggestions.length > 0 && (
        <>
          <select
            aria-label={t('選擇修正建議', 'Choose a replacement')}
            value={replacement}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">{t('預覽修正建議…', 'Preview a replacement…')}</option>
            {issue.suggestions.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          {replacement && (
            <div className="reviewPatch">
              <del>{issue.target}</del> → <ins>{replacement}</ins>
              <button onClick={() => done({ issue, replacement })}>
                {t('套用到編輯器', 'Apply to editor')}
              </button>
            </div>
          )}
        </>
      )}
    </li>
  )
}

function Review({ report, done }: { report: Report; done: (value: Choice) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const count = report.issues.filter((i) => !i.existing).length
  const [group, choose] = useState(count ? 'new' : 'old')
  const [limit, more] = useState(50)
  const visible = report.issues.filter((i) => i.existing === (group === 'old'))
  useLayoutEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      className="pushReview"
      ref={dialog}
      aria-labelledby="reviewTitle"
      onCancel={() => done('cancel')}
    >
      <section>
        <h2 id="reviewTitle">{t('推送前檢查引用', 'Check references before pushing')}</h2>
        <small>
          main · {report.head.slice(0, 10)} · {report.articles} {t('篇文章', 'articles')}
        </small>
        <p>
          {report.approval
            ? t('這些提醒不會阻擋推送。', 'These warnings do not block the push.')
            : t(
                '請先修正新錯誤，儲存並提交後再推送。',
                'Fix the new errors, save and commit before pushing again.',
              )}{' '}
          {t('點選標題可前往原始碼。', 'Select a title to open its source.')}
        </p>
        <div className="reviewTabs">
          {['new', 'old'].map((v, i) => (
            <button
              key={v}
              aria-pressed={group === v}
              onClick={() => {
                choose(v)
                more(50)
              }}
            >
              {i ? t('既有', 'Existing') : t('新增', 'New')} ·{' '}
              {i ? report.issues.length - count : count}
            </button>
          ))}
        </div>
        <ul key={group}>
          {!visible.length && <li>{t('沒有這類問題。', 'No issues in this group.')}</li>}
          {visible.slice(0, limit).map((issue, i) => (
            <Problem key={i} issue={issue} done={done} />
          ))}
          {visible.length > limit && (
            <li>
              <button onClick={() => more(limit + 50)}>{t('顯示更多', 'Show more')}</button>
            </li>
          )}
        </ul>
        <div className="reviewActions">
          <button onClick={() => done('cancel')}>{t('取消推送', 'Cancel push')}</button>
          {report.approval && (
            <button className="primary" onClick={() => done('continue')}>
              {t('繼續核對推送', 'Continue to confirmation')}
            </button>
          )}
        </div>
      </section>
    </dialog>
  )
}

let reviewing = false
export async function reviewPush(s: Studio, access: Results['gitAccess']) {
  if (reviewing) return
  reviewing = true
  const project = s.project
  try {
    const report = await api('pushReview', { head: access.head, expectedAccess: access.fingerprint })
    if (project !== s.project || s.changingWorkspace) return
    if (!report.issues.length) return report
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const choice = await new Promise<Choice>((done) =>
      root.render(<Review report={report} done={done} />),
    )
    root.unmount()
    host.remove()
    if (project !== s.project || s.changingWorkspace || choice === 'cancel') return
    if (choice === 'continue') return report
    await locate(s, choice)
  } finally {
    reviewing = false
  }
}
