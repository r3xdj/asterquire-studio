import { tr } from './i18n'
import { askStudio } from './Confirm'
import { useEffect, useState, useRef } from 'react'
import { api, app } from './studio'
import type { Idea } from '../shared/collections'
export function ChapterIdeas({ docId, onTease }: { docId: string; onTease: (text: string) => void }) {
  const [plans, set] = useState<Idea[]>()
  const [state, status] = useState('讀取中…')
  const seq = useRef(0)
  const [retry, reload] = useState(0)
  useEffect(() => {
    let active = true
    seq.current++
    status('讀取中…')
    set(undefined)
    api('ideas', { docId })
      .then((rows) => {
        if (active) {
          set(rows)
          status('已儲存於本機')
        }
      })
      .catch((err) => {
        if (active) {
          status('讀取失敗')
          app.notice(err)
        }
      })
    return () => {
      active = false
    }
  }, [docId, retry])
  function save(rows: Idea[]) {
    set(rows)
    status('儲存中…')
    const token = ++seq.current
    api('ideas', { docId, plans: rows })
      .then(() => {
        if (seq.current === token) status('已儲存於本機')
      })
      .catch((err) => {
        if (seq.current !== token) return
        status('未儲存')
        app.notice(err)
      })
  }
  return (
    <details className="nextPlans">
      <summary>
        後續章節靈感　{plans?.length || 0}　<small>{tr(state)}</small>
      </summary>
      <p>私人筆記只存在這部裝置。只有按下「設為下回預告」再套用文章設定，預告欄才會寫進文章。</p>
      {state === '讀取失敗' && (
        <button type="button" onClick={() => reload((n) => n + 1)}>
          重新讀取靈感
        </button>
      )}
      {plans?.map((plan, i) => {
        const update = (patch: Partial<Idea>) =>
          save(plans.map((p, j) => (j === i ? { ...p, ...patch } : p)))
        return (
          <fieldset key={i}>
            <div className="row">
              <strong>#{i + 1}</strong>
              <input
                aria-label="暫定章名"
                placeholder="暫定章名"
                value={plan.title}
                maxLength={200}
                onChange={(e) => update({ title: e.target.value })}
              />
              <select
                aria-label="寫作進度"
                value={plan.phase}
                onChange={(e) => update({ phase: e.target.value as Idea['phase'] })}
              >
                {['構想', '撰寫中', '已完成'].map((x) => (
                  <option key={x} value={x}>{tr(x)}</option>
                ))}
              </select>
            </div>
            <textarea
              aria-label="私人靈感"
              rows={4}
              placeholder="私人靈感、人物動機、伏筆…"
              value={plan.idea}
              maxLength={100000}
              onChange={(e) => update({ idea: e.target.value })}
            />
            <input
              aria-label="預告草稿"
              value={plan.teaser}
              maxLength={1000}
              placeholder="給讀者看的預告草稿（可留空）"
              onChange={(e) => update({ teaser: e.target.value })}
            />
            <div className="row">
              <button
                type="button"
                disabled={!plan.teaser.trim()}
                onClick={() => {
                  onTease(plan.teaser.trim())
                  app.notice('已帶入連載預告，請核對後套用')
                }}
              >
                設為下回預告
              </button>
              <button
                type="button"
                disabled={!i}
                onClick={() => {
                  const rows = [...plans]
                  rows.splice(i, 1)
                  rows.splice(i - 1, 0, plan)
                  save(rows)
                }}
              >
                提前
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (await askStudio('移除此章的私人靈感？', 'remove'))
                    save(plans.filter((_, j) => i !== j))
                }}
              >
                移除
              </button>
            </div>
          </fieldset>
        )
      })}
      <button
        type="button"
        disabled={!plans}
        onClick={() => plans && save([...plans, { title: '', idea: '', teaser: '', phase: '構想' }])}
      >
        ＋ 預訂下一章
      </button>
      {state === '未儲存' && plans && (
        <button type="button" onClick={() => save(plans)}>
          重試儲存
        </button>
      )}
    </details>
  )
}
