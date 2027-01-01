import { useState } from 'react'
import type { Results } from '../shared/api'
import { isEnglish } from './i18n'
import { api, useStudio } from './studio'

type Plan = Results['publicationPlan']
const t = (zh: string, en: string) => (isEnglish() ? en : zh)
function Changes({ rows, initial }: { rows: Plan['saved']; initial: boolean }) {
  const labels = {
    post: t('文章', 'Post'),
    page: t('頁面', 'Page'),
    book: t('作品集', 'Book'),
    note: t('便利貼', 'Sticky'),
    data: t('頁面資料', 'Page data'),
  }
  const actions = {
    added: initial ? t('可能公開', 'Candidates') : t('新增', 'Added'),
    changed: t('修改', 'Updated'),
    removed: t('移除', 'Removed'),
  }
  if (!rows.length)
    return <p>{t('範圍內沒有公開內容變更。', 'No public changes in the reviewed content.')}</p>
  return (
    <div
      className="releaseChanges"
      tabIndex={0}
      role="region"
      aria-label={t('公開內容差異', 'Public content changes')}
    >
      {(['added', 'changed', 'removed'] as const).map((action) => {
        const group = rows.filter((r) => r.action === action)
        if (!group.length) return null
        return (
          <details key={action} open={group.length <= 10 || action === 'removed'}>
            <summary>
              <strong>
                {actions[action]} · {group.length}
              </strong>
            </summary>
            {group.map((row) => (
              <div key={row.kind + row.target}>
                {labels[row.kind]} <code>{row.target}</code>{' '}
                {action === 'changed' && (
                  <small className="mut">
                    {[
                      row.metadata && t('欄位', 'Metadata'),
                      row.body &&
                        (row.kind === 'book'
                          ? t('篇目或內文', 'Contents or order')
                          : t('內文', 'Content')),
                      row.body &&
                        row.kind !== 'book' &&
                        row.from !== row.to &&
                        row.from + ' → ' + row.to + t(' 行', ' lines'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                )}
              </div>
            ))}
          </details>
        )
      })}
    </div>
  )
}
export function PublicationPlan() {
  const s = useStudio()
  const [plan, set] = useState<Plan>()
  const [busy, working] = useState(false)
  const [error, fail] = useState(false)
  const [mode, select] = useState<'saved' | 'pushed'>('saved')
  async function run() {
    const current = s.project
    working(true)
    fail(false)
    set(undefined)
    try {
      const result = await api('publicationPlan', null)
      if (current === s.project) {
        set(result)
        select(result.pushed?.length ? 'pushed' : 'saved')
      }
    } catch {
      fail(true)
    } finally {
      working(false)
    }
  }
  const source = {
    offline: t(
      '沒有可比較的 Git 工作樹。只列本機索引中可能公開的內容，無法判斷線上增刪。',
      'No Git working tree. Only local candidates from the Studio index are shown. Live changes are unknown.',
    ),
    cached: t(
      '比較本機記錄的 origin/main，遠端可能已有新提交。',
      'Compared with cached origin/main. Newer remote commits may exist.',
    ),
    branch: t(
      '目前不在 main。只比較本機 HEAD，無法預測推送。',
      'Not on main. Only local changes since HEAD can be shown.',
    ),
    initial: t(
      '沒有本機提交。下列是可能公開的內容，無法判斷線上增刪。',
      'No local commit yet. These are candidates, not changes to the live site.',
    ),
    local: t(
      '沒有可比較的遠端記錄。只比較本機 HEAD，先前提交可能尚未推送。',
      'No cached remote baseline. Only changes since local HEAD are shown. Earlier commits may still be unpushed.',
    ),
    diverged: t(
      '遠端記錄有其他提交。只比較本機 HEAD，請先整合再預演。',
      'Cached main has additional commits. Comparing local HEAD only. Integrate and review again.',
    ),
  }
  return (
    <section>
      <div className="row wrap">
        <h3 className="grow">{t('發布預演', 'Publication preview')}</h3>
        <button type="button" disabled={busy} onClick={run}>
          {busy
            ? t('比較中…', 'Comparing…')
            : plan
              ? t('重新預演', 'Refresh preview')
              : t('查看公開內容差異', 'Compare public content')}
        </button>
      </div>
      <p className="mut">
        {t(
          '唯讀預演，未查詢線上狀態。Git 推送只送出提交，網站需另經建置及部署才會更新。',
          'Read-only preview. Live status is unknown. A Git push sends commits. The website changes only after a build and deployment.',
        )}
      </p>
      {!!s.pending.length && (
        <p role="alert">
          {t(
            '未存稿不會計入，請儲存後重新預演。',
            'Unsaved changes are excluded. Save and rerun the preview.',
          )}{' '}
          · {s.pending.length}
        </p>
      )}
      {error && (
        <p role="alert">
          {t(
            '無法完整預演。請核對原稿格式、檔案大小與 Git 狀態後重試。',
            'Preview unavailable. Check file formats, sizes and Git status, then try again.',
          )}
        </p>
      )}
      {plan && (
        <>
          <p>
            {source[plan.source]} <code>{plan.base.slice(0, 10)}</code>
          </p>
          {plan.source !== 'offline' && (
            <>
              <div className="row wrap">
                {(['pushed', 'saved'] as const).map((key) => (
                  <button
                    type="button"
                    key={key}
                    disabled={plan[key] === null}
                    className={key === mode ? 'active' : ''}
                    aria-pressed={key === mode}
                    onClick={() => select(key)}
                  >
                    {key === 'pushed'
                      ? t('僅已提交', 'Committed only')
                      : t('若提交全部已存變更', 'If all saved changes are committed')}{' '}
                    · {plan[key]?.length ?? '—'}
                  </button>
                ))}
              </div>
              <p className="mut">
                {mode === 'pushed'
                  ? t(
                      '截至本機 HEAD，未含暫存區與未提交檔案。',
                      'Through local HEAD, excluding staged and uncommitted files.',
                    ) +
                    ' ' +
                    plan.head.slice(0, 10)
                  : t(
                      '以磁碟為準，含未追蹤檔案，排除 Git 忽略的未追蹤檔案。實際結果取決於提交選取。',
                      'Uses the working tree, including untracked files unless ignored by Git. Your commit selection affects the result.',
                    )}
              </p>
            </>
          )}
          <Changes
            rows={plan[mode] ?? []}
            initial={plan.source === 'initial' || plan.source === 'offline'}
          />
          <small className="mut">
            {t(
              '按公開路徑比較文章、獨立頁面、作品集與便利貼。改網址會列為移除與新增。草稿與上鎖內容不列出，上鎖頁面仍可能公開標題。預演不連線或建置，圖片、樣式、索引與其他衍生變化請另核對網站預覽。',
              'Compares public post, page, book and sticky routes. A URL change appears as a removal and an addition. Drafts and locked pages are omitted. Locked titles may still be public. No network or build is used. Check images, styles, indexes and generated output in the site preview.',
            )}
          </small>
        </>
      )}
    </section>
  )
}
