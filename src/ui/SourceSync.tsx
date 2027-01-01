import { revealControl } from './RepairLink'
import { useEffect, useRef, useState } from 'react'
import { api, useStudio } from './studio'
import { askStudio } from './Confirm'
import { isEnglish } from './i18n'
import type { Input, Results } from '../shared/api'
import './source-sync.css'

const t = (zh: string, en: string) => (isEnglish() ? en : zh)
export const publicSourceWarning = () =>
  t(
    '任何能讀取倉庫的人，都能看到已提交的草稿、上鎖原稿、密碼表和舊版本。網站閱讀密碼無法保護 Git 歷史。請改用私人來源庫。',
    'Anyone with repository access can read committed drafts, protected originals, the password table and old versions. Site passwords cannot protect Git history. Use a private source repository.',
  )
type Report = Results['sourceScope']
export function SourceSync() {
  const s = useStudio()
  const g = s.git
  const access = s.access
  const [review, setReview] = useState<Report>()
  const [waiting, wait] = useState(false)
  const [selection, pick] = useState<string[]>([])
  const [scope, setScope] = useState<Report['selected']>({
    drafts: false,
    locked: false,
    receive: false,
  })
  const guide = s.gitGuide
  const [guided, guideScope] = useState(false)
  const receive = useRef<HTMLInputElement>(null)
  const reviewButton = useRef<HTMLButtonElement>(null)
  const approved = !!review?.selected.receive && !review.changed
  const visibility = access?.visibility
  const changed = !!review && !!access && review.accessFingerprint !== access.fingerprint
  const dirty = review && JSON.stringify(review.selected) !== JSON.stringify(scope)
  useEffect(() => {
    if (guide?.target !== 'scope' || !g || guide.remote !== g.remote || s.gitGuide !== guide) return
    s.gitGuide = undefined
    guideScope(true)
    if (!review || changed) {
      if (!dirty && !waiting) void run({ action: 'review' })
      else revealControl(reviewButton.current)
    } else revealControl(receive.current?.disabled ? reviewButton.current : receive.current)
  }, [guide, g?.remote])
  useEffect(() => {
    if (!guided || waiting || s.view !== 'git') return
    if (!review || changed || !review.verified) revealControl(reviewButton.current)
    else revealControl(receive.current)
  }, [guided, review, waiting, changed])
  async function run(request: Input['sourceScope']) {
    const workspace = s.project
    wait(true)
    try {
      if (request.action !== 'review') {
        const prompt =
          request.action === 'save'
            ? [
                t(
                  '只變更本機偏好，已追蹤和遠端的檔案不會移除。',
                  'Change preferences on this device. Tracked and remote files will stay in place.',
                ),
                scope.drafts &&
                  t(
                    '包含一般草稿及含草稿的整份便利貼。',
                    'Include ordinary drafts and the entire sticky board if it has drafts.',
                  ),
                scope.locked &&
                  t(
                    '我同意此裝置同步上鎖文章、上鎖草稿、素材與完整密碼表。',
                    'I agree to sync protected posts, protected drafts, assets and the entire password table.',
                  ),
                scope.receive &&
                  t(
                    '我同意下載完整歷史，可能包括上方未勾選的資料。',
                    'I agree to download full history, including data excluded above.',
                  ),
              ]
                .filter(Boolean)
                .join('\n')
            : t(
                '將下列忽略檔案標記為待加入。仍須另外選取並提交。',
                'Mark these ignored files for addition. You will still need to select and commit them.',
              ) +
              ' (' +
              selection.length +
              ')\n' +
              selection.join('\n')
        if (!(await askStudio(prompt, 'git', review?.remote ?? '')) || workspace !== s.project) return
      }
      const result = await api('sourceScope', request)
      if (workspace !== s.project) return
      setReview(result)
      setScope(result.selected)
      pick([])
      if (request.action === 'include') await s.gitAction('status')
      await s.checkAccess()
    } catch (err) {
      s.notice(err)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="sourceSync">
      <div className="row wrap">
        <strong>
          {t('來源同步', 'Source sync')} · {g?.branch || '—'}
        </strong>
        <span>
          {visibility === 'private'
            ? t('私人庫', 'Private')
            : visibility === 'public'
              ? t('公開庫', 'Public')
              : t('可見性未知', 'Unknown visibility')}
        </span>
        {access && (
          <small>
            {t('核對時間', 'Checked')} {new Date(s.accessAt).toLocaleTimeString()} ·{' '}
            {access.tip?.slice(0, 10) || '—'}
          </small>
        )}
        <button ref={reviewButton} disabled={waiting} onClick={() => run({ action: 'review' })}>
          {waiting ? t('核對中…', 'Checking…') : t('檢查範圍', 'Review scope')}
        </button>
        {review && (
          <button
            disabled={waiting}
            onClick={() => {
              setReview(undefined)
              guideScope(false)
            }}
          >
            {t('收合', 'Close')}
          </button>
        )}
      </div>
      {access && access.read !== 'ok' && access.gh !== 'unused' && (
        <div className="row wrap" role="status">
          <span>
            {access.readFailure === 'https'
              ? t('Git 的 HTTPS 認證失敗，請先檢查登入。', 'Check Git HTTPS authentication first.')
              : t(
                  '尚未核實遠端讀取，請先檢查權限。',
                  'Check read access before changing download settings.',
                )}
          </span>
          <button
            onClick={() => {
              if (g) {
                s.gitGuide = { target: 'access', remote: g.remote }
                s.update()
              }
            }}
          >
            {t('前往權限檢查', 'Review access')}
          </button>
        </div>
      )}
      {visibility === 'public' ? (
        <p className="gitIssue" role="alert">
          {publicSourceWarning()}
        </p>
      ) : visibility !== 'private' ? (
        <p>
          {t(
            '無法核實私人來源庫。暫停敏感同步，仍可在本機編輯。',
            'Private source unverified. Sensitive sync is paused. You can still edit locally.',
          )}
        </p>
      ) : access?.read !== 'ok' ? null : approved && !changed ? (
        <p>
          {t('已允許這台裝置下載完整歷史。', 'Full history downloads are approved on this device.')}
        </p>
      ) : !review ? (
        <p>
          {t(
            '檢查此裝置的同步範圍和完整下載權限。',
            'Review this device’s sync scope and download permission.',
          )}
        </p>
      ) : (
        <p>
          {t(
            '新裝置預選一般草稿。請核對範圍並另外同意完整下載。',
            'Ordinary drafts are preselected on new devices. Review your scope and approve full downloads separately.',
          )}
        </p>
      )}
      {review && (
        <fieldset disabled={waiting || changed}>
          <legend>
            {review.remote} · {review.account || '—'}
          </legend>
          {changed && (
            <p role="alert">
              {t('核對結果已過期，請重新檢查範圍。', 'Review expired. Check the scope again.')}
            </p>
          )}
          {review.changed && (
            <p>
              {t(
                '原有授權不適用此來源或帳號。',
                'The previous approval does not apply to this source or account.',
              )}
            </p>
          )}
          <p>
            {review.eligible
              ? t(
                  '來源允許一般草稿與上鎖資料。選擇這台裝置要參與的範圍。',
                  'The source allows drafts and protected files. Choose what this device can contribute.',
                )
              : t('此來源未授權敏感同步。', 'This source is not eligible for sensitive sync.')}
          </p>
          {(['drafts', 'locked', 'receive'] as const).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                ref={key === 'receive' ? receive : undefined}
                disabled={key === 'receive' ? !review.verified : !review.eligible}
                checked={scope[key]}
                onChange={(e) => setScope({ ...scope, [key]: e.target.checked })}
              />
              {key === 'drafts'
                ? t(
                    '一般草稿、同名素材及含草稿的整份便利貼',
                    'Ordinary drafts, their assets and whole sticky boards containing drafts',
                  )
                : key === 'locked'
                  ? t(
                      '上鎖原稿、草稿、素材與完整密碼表',
                      'Protected posts, drafts, assets and the entire password table',
                    )
                  : t(
                      '允許完整下載 Git 物件與歷史，包括未勾選的資料',
                      'Allow full Git downloads, including history and unchecked data',
                    )}
            </label>
          ))}
          {guided && (
            <p role="status">
              {t(
                '只在可信任的裝置允許完整下載，這會包含已提交的私人檔案。勾選後請儲存，再重新比對。',
                'Only allow full downloads on a trusted device. History includes committed private files. Save your choice, then review again.',
              )}
            </p>
          )}
          <div className="row wrap">
            <button
              disabled={!review.verified || (!dirty && !review.changed)}
              onClick={() => run({ action: 'save', expected: review.fingerprint, scope })}
            >
              {t('儲存此裝置的選擇', 'Save device preferences')}
            </button>
            {approved && !dirty && (
              <button
                onClick={() => void s.gitAction('pull', undefined, undefined, 'review').catch(s.notice)}
              >
                {t('重新檢視並拉取', 'Review and pull again')}
              </button>
            )}
          </div>
          <p>
            {t(
              '關閉不刪檔、不改索引或 .gitignore。推送不能逐檔排除已提交的紀錄。',
              'Turning options off keeps files, the index and .gitignore intact. A push cannot filter files out of existing commits.',
            )}
          </p>
          <strong>
            {t('本機歷史曾包含', 'Local history contains')} ·{' '}
            {[
              review.history.drafts && t('草稿', 'Drafts'),
              review.history.locked && t('上鎖資料', 'Protected files'),
              review.history.stickyDrafts && t('便利貼草稿', 'Sticky drafts'),
            ]
              .filter(Boolean)
              .join(' · ') || t('未發現', 'None found')}
          </strong>
          <p>
            {t('本機檔案', 'Local paths')} · {review.files.length}
          </p>
          <div className="scopePaths">
            {review.files.map((f) => {
              const can =
                f.ignored &&
                !f.tracked &&
                !f.committed &&
                (f.path.startsWith('source/_protected/')
                  ? review.selected.locked
                  : review.selected.drafts)
              const status = g?.changes.find((c) => c.path === f.path)?.status
              return (
                <label key={f.path}>
                  {can && (
                    <input
                      type="checkbox"
                      disabled={dirty}
                      checked={selection.includes(f.path)}
                      onChange={(e) =>
                        pick(
                          e.target.checked
                            ? [...selection, f.path]
                            : selection.filter((k) => k !== f.path),
                        )
                      }
                    />
                  )}
                  <code>{f.path}</code>
                  <small>
                    {[
                      f.ignored
                        ? t('已忽略', 'Ignored')
                        : f.tracked
                          ? t('已追蹤', 'Tracked')
                          : t('未追蹤', 'Untracked'),
                      f.staged && t('已暫存', 'Staged'),
                      f.committed && t('已提交', 'Committed'),
                      status && status.includes('D') ? t('已刪除', 'Deleted') : status,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </label>
              )
            })}
          </div>
          <div className="row wrap">
            <button
              disabled={!selection.length || dirty}
              onClick={() => run({ action: 'include', expected: review.fingerprint, files: selection })}
            >
              {t('納入選取項目', 'Include selected')} ({selection.length})
            </button>
          </div>
        </fieldset>
      )}
    </section>
  )
}

export function StickyResolution() {
  const s = useStudio()
  const [record, set] = useState<Results['stickyResolution']>()
  const [choices, choose] = useState<Input['stickyResolution']['choices']>({})
  const [waiting, wait] = useState(false)
  async function compare(key: string) {
    if (!record) return
    const project = s.project
    if (record.comparison?.key === key) {
      set({ ...record, comparison: undefined })
      return
    }
    wait(true)
    try {
      const result = await api('stickyResolution', {
        choices: {},
        compare: { key, token: record.token },
      })
      if (s.project === project) set(result)
    } catch (e) {
      s.notice(e)
    } finally {
      wait(false)
    }
  }
  async function run(apply = false) {
    const project = s.project
    wait(true)
    try {
      if (
        apply &&
        (!record ||
          !(await askStudio(
            t(
              '按 ID 合併並暫存整份便利貼。保留兩版時會把本機版本以新 ID 存為同檔草稿，遠端版本沿用原 ID。',
              'Merge by ID and stage the entire board. Keeping both adds a draft with a new ID in the same file and leaves the original ID with the remote version.',
            ),
            'merge',
            'stickies.yml',
          )))
      )
        return
      if (project !== s.project || s.pending.length || project?.buffers.length)
        throw Error(t('請先處理未存稿。', 'Resolve unsaved work first.'))
      const result = await api('stickyResolution', {
        choices: apply ? choices : {},
        token: apply ? record?.token : undefined,
      })
      if (s.project !== project) return
      set(apply ? undefined : result)
      choose({})
      if (apply) {
        await s.gitAction('status')
        await s.refresh()
      }
    } catch (e) {
      s.notice(e)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="sourceSync">
      <button disabled={waiting} onClick={() => run()}>
        {t('合併便利貼', 'Merge sticky notes')}
      </button>
      {record && (
        <fieldset disabled={waiting}>
          <legend>
            {t('未決欄位', 'Conflicting fields')} · {record.conflicts.length}
          </legend>
          <p>
            {t(
              '未衝突的變更會自動合併。保留兩版會在同一份檔案內以新 ID 建立草稿。',
              'Non-conflicting changes merge automatically. Keeping both adds a draft with a new ID in the same file.',
            )}
          </p>
          {record.conflicts.map((c) => (
            <div key={c.key}>
              <label>
                <code>
                  {c.id} · {c.field}
                </code>
                <select
                  value={choices[c.key] || ''}
                  onChange={(e) =>
                    choose({ ...choices, [c.key]: e.target.value as 'local' | 'remote' | 'both' })
                  }
                >
                  <option value="">{t('選擇版本', 'Choose version')}</option>
                  <option value="local">{t('本機', 'Local')}</option>
                  <option value="remote">{t('遠端', 'Remote')}</option>
                  {c.both && <option value="both">{t('保留兩版', 'Keep both')}</option>}
                </select>
              </label>
              <button aria-expanded={record.comparison?.key === c.key} onClick={() => compare(c.key)}>
                {record.comparison?.key === c.key
                  ? t('隱藏內容', 'Hide contents')
                  : t('比較三個版本', 'Compare three versions')}
              </button>
              {record.comparison?.key === c.key && (
                <div className="stickyCompare">
                  {record.comparison.versions.map((v, i) => (
                    <div key={i}>
                      <strong>
                        {[t('共同基準', 'Base'), t('本機', 'Local'), t('遠端', 'Remote')][i]}
                      </strong>
                      <pre>
                        {v === null ? t('（不存在）', '(Absent)') : v || t('（空白）', '(Empty)')}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          <button disabled={record.conflicts.some((c) => !choices[c.key])} onClick={() => run(true)}>
            {t('合併並暫存', 'Merge and stage')}
          </button>
          <button onClick={() => set(undefined)}>{t('取消', 'Cancel')}</button>
        </fieldset>
      )}
    </div>
  )
}
