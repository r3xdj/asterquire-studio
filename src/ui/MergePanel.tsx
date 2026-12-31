import { tr, isEnglish } from './i18n'
import { askStudio } from './Confirm'
import { useMemo, useState } from 'react'
import { threeWay, type Choice } from '../shared/merge'
import type { Opened } from '../shared/model'
import { useStudio } from './studio'

export function MergePanel({
  doc,
  disk,
  resolve,
}: {
  doc: Opened
  disk: Opened
  resolve: (text: string, both?: boolean) => Promise<void>
}) {
  const s = useStudio()
  const base = s.base.get(doc.id)
  const plan = useMemo(() => threeWay(base, doc.raw, disk.raw), [base, doc.raw, disk.raw])
  const [choices, set] = useState<Record<number, Choice>>({})
  const [index, go] = useState(0)
  const [manual, edit] = useState<string>()
  const [busy, wait] = useState(false)
  const count = plan?.conflicts.length ?? 0
  const part = plan?.conflicts[index]
  const pending = count - Object.keys(choices).length
  const candidate = manual ?? plan?.compose(choices) ?? doc.raw
  const select = async (choice: Choice) => {
    if (
      manual !== undefined &&
      !(await askStudio('重新選擇區段會取代手動修改的結果，確定？', 'replace'))
    )
      return
    edit(undefined)
    set({ ...choices, [index]: choice })
  }
  const side = (key: Exclude<Choice, 'both'>, label: string, raw?: string) => (
    <section className={part && choices[index] === key ? 'chosen' : ''}>
      <div className="row">
        <strong className="grow">{tr(label)}</strong>
        {part && (
          <button aria-pressed={choices[index] === key} onClick={() => select(key)}>
            {tr('採用')}
            {isEnglish() ? ' ' : ''}
            {tr(label)}
          </button>
        )}
      </div>
      <pre key={index}>{(part ? part[key] : raw) || '（空白）'}</pre>
    </section>
  )
  const run = async (value: string, both = false) => {
    if (busy) return
    wait(true)
    try {
      await resolve(value, both)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="mergePanel">
      <small>{doc.path}</small>
      <div className="row wrap mergeStatus">
        {part ? (
          <>
            <b>
              第 {index + 1} / {count} 處差異 · 原稿第 {part.line} 行
            </b>
            <button disabled={!index} onClick={() => go(index - 1)}>
              上一處
            </button>
            <button disabled={index + 1 >= count} onClick={() => go(index + 1)}>
              下一處
            </button>
            <button aria-pressed={choices[index] === 'both'} onClick={() => select('both')}>
              依序插入兩段
            </button>
            <small>
              {manual !== undefined
                ? '手動編輯中'
                : pending
                  ? '還有 ' + pending + ' 處待選'
                  : '已逐段選完'}
            </small>
          </>
        ) : (
          <b>
            {!plan
              ? base === undefined
                ? '舊版未存稿沒有共同原稿，請手動比對'
                : '長文或重複行過多，請手動比對'
              : '兩邊的修改可以直接合併，請核對下方結果'}
          </b>
        )}
      </div>
      <div className="mergeColumns">
        {side('local', '編輯版', doc.raw)}
        {base !== undefined && side('base', '共同原稿', base)}
        {side('disk', '磁碟版', disk.raw)}
      </div>
      <div className="row wrap">
        <label className="grow" htmlFor="mergeOutput">
          合併結果{pending && manual === undefined ? ' · 待選區段暫顯示編輯版' : ''}
        </label>
        <button
          onClick={async () => {
            if (manual === undefined || (await askStudio('重設合併結果？', 'replace'))) {
              edit(undefined)
              set({})
              go(0)
            }
          }}
        >
          重設合併結果
        </button>
      </div>
      <textarea
        id="mergeOutput"
        spellCheck={false}
        value={candidate}
        rows={7}
        onChange={(e) =>
          edit(doc.raw.includes('\r\n') ? e.target.value.replaceAll('\n', '\r\n') : e.target.value)
        }
      />
      <div className="row wrap mergeBottom">
        <button disabled={busy} onClick={() => run(disk.raw)}>
          採用磁碟版本
        </button>
        <button disabled={busy} onClick={() => run(disk.raw, true)}>
          保留兩份
        </button>
        <span className="grow" />
        <button
          className="primary"
          disabled={busy || (pending > 0 && manual === undefined)}
          onClick={() => run(candidate)}
        >
          保留合併結果
        </button>
      </div>
      <small>保留兩份會在版本紀錄存一份編輯版副本，再讀取磁碟版。合併結果會先留在編輯器。</small>
    </div>
  )
}
