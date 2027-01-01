import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarCheck, X } from 'lucide-react'
import { localDay, reviewAfter, reviewFor, reviewQueue, updateReview } from '../shared/article-reviews'
import type { Entry } from '../shared/model'
import { useStudio } from './studio'
import { isEnglish } from './i18n'
import './article-reviews.css'

const t = (zh: string, en: string) => (isEnglish() ? en : zh)
const heading = () => t('文章複查', 'Article reviews')
const dueText = () => t('已到期', 'Due')
const interval = (n: 6 | 12) => (n === 6 ? t('每半年', 'Every six months') : t('每年', 'Every year'))
function useDay() {
  const [today, set] = useState(() => localDay())
  useEffect(() => {
    const refresh = () => set(localDay())
    const clock = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(clock)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return today
}

export function ArticleReviews({ doc }: { doc?: Entry }) {
  const s = useStudio()
  const today = useDay()
  const [open, setOpen] = useState(false)
  const queue = doc ? [] : reviewQueue(s.entries, s.prefs.articleReviews, today)
  const pending = doc ? reviewFor(s.prefs.articleReviews, doc.id)?.next : ''
  const due = doc ? Number(!!pending && pending <= today) : queue.filter((i) => i.due).length
  const label = doc ? t('設定複查提醒', 'Schedule a review') : heading()
  return (
    <>
      <button
        type="button"
        className={'reviewTrigger' + (due ? ' reviewDue' : '')}
        aria-label={label}
        aria-haspopup="dialog"
        title={label + (pending ? ' · ' + pending : '')}
        onClick={() => setOpen(true)}
      >
        <CalendarCheck size={16} />
        {!doc && heading()}
        {due > 0 && (
          <span>
            {dueText()}
            {doc ? '' : ' ' + due}
          </span>
        )}
      </button>
      {open &&
        createPortal(
          <ReviewDialog doc={doc} today={today} items={queue} close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  )
}

function ReviewDialog({
  doc,
  today,
  items,
  close,
}: {
  doc?: Entry
  today: string
  items: ReturnType<typeof reviewQueue>
  close: () => void
}) {
  const s = useStudio()
  const [selected, select] = useState(doc)
  const [all, showAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, say] = useState('')
  const [error, fail] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const due = items.filter((i) => i.due)
  const shown = all ? items : due
  const back = () => (doc || !selected ? close() : select(undefined))
  async function apply(entry: Entry, change: Parameters<typeof updateReview>[2]) {
    const project = s.project
    if (!s.editable || !project || busy) return
    const before = s.prefs.articleReviews
    let next: ReturnType<typeof updateReview> | undefined
    setBusy(true)
    fail('')
    say('')
    try {
      if (!s.entries.some((v) => v.id === entry.id)) throw Error()
      next = updateReview(before, entry.id, change, localDay())
      s.prefs.articleReviews = next
      s.persist()
      await s.finishPreferences()
      if (project !== s.project) return
      const when = next[entry.id]?.next
      const saved =
        change.action === 'complete'
          ? t('已完成複查', 'Review complete')
          : change.action === 'remove'
            ? t('已移除提醒', 'Reminder removed')
            : t('已儲存提醒', 'Reminder saved')
      const note = saved + (when ? ' · ' + t('下次複查 ', 'Next review ') + when : '')
      if (doc) {
        close()
        s.notice(note)
      } else {
        select(undefined)
        say(note)
      }
    } catch {
      if (next && s.project === project && s.prefs.articleReviews === next) {
        s.prefs.articleReviews = before
        s.update()
      }
      fail(
        t(
          '無法確認已儲存。請檢查文章、日期與工作區權限。',
          'Could not confirm the save. Check the article, date and workspace permissions.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="articleReviews"
      aria-labelledby="reviewHeading"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) back()
      }}
    >
      <div className="row">
        <h3 id="reviewHeading" className="grow">
          {heading()}
        </h3>
        <button disabled={busy} aria-label={t('關閉', 'Close')} onClick={close}>
          <X />
        </button>
      </div>
      <p className="mut">
        {t(
          '提醒依本機日期計算，僅保存在此裝置的工作區。文章、Git 與 Cloud 不會收到複查日期。',
          'Dates use this device’s calendar. Reminders stay in this workspace, outside articles, Git and Cloud.',
        )}
      </p>
      {selected ? (
        <Schedule
          key={selected.id}
          doc={selected}
          today={today}
          busy={busy}
          apply={apply}
          back={back}
        />
      ) : (
        <>
          <div className="row">
            <button aria-pressed={!all} className={all ? '' : 'active'} onClick={() => showAll(false)}>
              {dueText()} · {due.length}
            </button>
            <button aria-pressed={all} className={all ? 'active' : ''} onClick={() => showAll(true)}>
              {t('全部提醒', 'All reminders')} · {items.length}
            </button>
          </div>
          {!shown.length && (
            <p>
              {items.length
                ? t('目前沒有到期的提醒。', 'No reviews are due.')
                : t(
                    '開啟文章，按編輯器上方的「設定複查提醒」選擇日期。',
                    'Open an article and choose Schedule a review in the editor toolbar.',
                  )}
            </p>
          )}
          {shown.map(({ entry, next, due, months }) => (
            <div key={entry.id} className="reviewItem">
              <button
                className="reviewLink"
                onClick={() => {
                  close()
                  void s.open(entry.path).catch(s.notice)
                }}
              >
                <strong>{entry.title}</strong>
                <small>{entry.path}</small>
              </button>
              <div>
                <time className={due ? 'reviewDue' : ''} dateTime={next}>
                  {next}
                </time>
                {months && <small>{interval(months)}</small>}
              </div>
              <button
                onClick={() => {
                  say('')
                  fail('')
                  select(entry)
                }}
              >
                {t('管理提醒', 'Manage reminder')}
              </button>
            </div>
          ))}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </dialog>
  )
}

function Schedule({
  doc,
  today,
  busy,
  apply,
  back,
}: {
  doc: Entry
  today: string
  busy: boolean
  apply: (entry: Entry, change: Parameters<typeof updateReview>[2]) => void
  back: () => void
}) {
  const s = useStudio()
  const current = reviewFor(s.prefs.articleReviews, doc.id)
  const [next, set] = useState(current?.next || '')
  const [months, repeat] = useState(current?.months)
  const changed = next !== (current?.next || '') || months !== current?.months
  return (
    <>
      <strong>{doc.title}</strong>
      <small>{doc.path}</small>
      {current?.last && (
        <p>
          {t('上次複查', 'Last reviewed')} · {current.last}
        </p>
      )}
      <fieldset disabled={busy || !s.editable}>
        <label htmlFor="reviewDate">{t('下次複查', 'Next review')}</label>
        <input
          type="date"
          min="0001-01-01"
          max="9999-12-31"
          id="reviewDate"
          value={next}
          onChange={(e) => {
            set(e.target.value)
            repeat(undefined)
          }}
        />
        <div className="row">
          {([6, 12] as const).map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={months === n}
              className={months === n ? 'active' : ''}
              onClick={() => {
                set(reviewAfter(today, n))
                repeat(n)
              }}
            >
              {n === 6 ? t('半年後', 'In six months') : t('一年後', 'In one year')}
            </button>
          ))}
          <button type="button" aria-pressed={!months} onClick={() => repeat(undefined)}>
            {t('僅一次', 'Once')}
          </button>
        </div>
        <p className="mut">
          {months
            ? interval(months) +
              t(' · 從完成複查當天起算下一次。', ' · The next reminder runs from the completion date.')
            : t('手動選擇日期只提醒一次。', 'A date entered by hand is a one-time reminder.')}
        </p>
        <div className="row">
          <button
            className="primary"
            disabled={!next || !changed}
            onClick={() => apply(doc, { action: 'schedule', next, months })}
          >
            {t('儲存提醒', 'Save reminder')}
          </button>
          {current?.next && (
            <button disabled={changed} onClick={() => apply(doc, { action: 'complete' })}>
              {t('完成複查', 'Mark reviewed')}
            </button>
          )}
          {current?.next && (
            <button disabled={changed} onClick={() => apply(doc, { action: 'remove' })}>
              {t('移除提醒', 'Remove reminder')}
            </button>
          )}
        </div>
      </fieldset>
      <button disabled={busy} onClick={back}>
        {t('取消', 'Cancel')}
      </button>
    </>
  )
}
