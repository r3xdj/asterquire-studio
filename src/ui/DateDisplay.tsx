import { useState, useEffect } from 'react'
import { dateEdits, dateFiles } from '../shared/site-dates'
import { api, useStudio } from './studio'
import { Comparison } from './Sheets'
export function DateDisplay() {
  const s = useStudio()
  const [list, set] = useState<ReturnType<typeof dateEdits>>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [review, show] = useState(false)
  useEffect(() => {
    let live = true
    const current = dateFiles.filter((f) => s.entries.some((e) => e.path === f))
    void Promise.all(current.map((path) => api('read', path)))
      .then((files) => {
        if (live) {
          set(dateEdits(files))
          warn('')
          show(false)
        }
      })
      .catch((e) => {
        if (live) {
          set(undefined)
          warn(e.message)
          show(false)
        }
      })
    return () => {
      live = false
    }
  }, [s.entries])
  async function apply() {
    if (!list?.length || s.pending.length || busy || !s.editable) return
    wait(true)
    try {
      await api(
        'save',
        list.map(({ path, version, raw }) => ({ path, version, raw })),
      )
      show(false)
      await s.refresh()
      s.notice('已套用更新日期顯示。請一起提交相關檔案。')
    } catch (e) {
      s.notice(e)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <h3>文章更新日期</h3>
      <div className="box">
        <strong>自動記錄在 Markdown · 台北時間</strong>
        <p>儲存文章修改時更新 updated。發布日和創作日各自保留，建置不會刷新時間。</p>
        {error && <small>{error}</small>}
        {list &&
          (list.length === 0 ? (
            <small>網站已啟用更新日期顯示</small>
          ) : (
            <>
              <p>
                可在文章頁顯示「更新於」，並讓 Atom
                沿用每篇的更新時間。上鎖文章的更新日也會公開。這個設定會修改網站程式，不會補寫舊文章。
              </p>
              {s.pending.length > 0 && <small>請先儲存未存稿。</small>}
              {review &&
                list.map((f) => (
                  <details key={f.path}>
                    <summary>{f.path}</summary>
                    <Comparison before={f.before} after={f.raw} />
                  </details>
                ))}
              <div className="row wrap">
                {review && <button onClick={() => show(false)}>取消</button>}
                <button
                  className="active"
                  disabled={busy || !s.editable || !!s.pending.length}
                  onClick={() => (review ? apply() : show(true))}
                >
                  {review ? '確認套用更新日期顯示' : '預覽網站變更'}
                </button>
                {review && <small>{list.length} 份檔案 · 可從版本紀錄整批還原</small>}
              </div>
            </>
          ))}
      </div>
    </>
  )
}
