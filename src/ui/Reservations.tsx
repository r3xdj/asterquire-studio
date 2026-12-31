import { useEffect, useRef, useState } from 'react'
import { X, Plus, Bookmark } from 'lucide-react'
import { api, useStudio } from './studio'
import { nextNumber, type Plan, type Slot } from '../shared/reservations'
import type { Entry } from '../shared/model'
import type { Results } from '../shared/api'

export function PlanEditor({
  name,
  shelf,
  members,
  close,
}: {
  name: string
  shelf: Results['shelf']
  members: Entry[]
  close: () => void
}) {
  const s = useStudio()
  const [initial] = useState(shelf)
  const ref = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(name)
  const [install, setInstall] = useState(false)
  const existing = initial.plans.find((p) => p.name === name)
  const [rows, change] = useState<Slot[]>(
    () => existing?.slots ?? [{ order: nextNumber(members, []), title: '' }],
  )
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [preview, review] = useState<Results['reserve']>()
  const stale = initial.fingerprint !== shelf.fingerprint
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  function update(i: number, next: Partial<Slot>) {
    change(rows.map((r, n) => (n === i ? { ...r, ...next } : r)))
    warn('')
  }
  const active = initial.state === 'active'
  const visible = active || install
  const invalid =
    rows.some(
      (r) => !Number.isInteger(r.order) || r.order < 0 || r.order > 1000000 || !r.title.trim(),
    ) ||
    !title.trim() ||
    (!existing && !rows.length)
  async function save() {
    if (invalid || busy || stale || s.pending.length) return
    wait(true)
    warn('')
    try {
      const plan: Plan = { name: title.trim(), slots: rows }
      if (
        !name &&
        (initial.plans.some((p) => p.name === plan.name) ||
          s.articles.some((m) => m.series === plan.name))
      )
        throw Error('已有同名系列，請從原系列的「管理預訂」編輯')
      if (new Set(rows.map((r) => r.order)).size !== rows.length)
        throw Error('同一系列不能預訂兩次相同篇序')
      const result = await api('reserve', {
        plan,
        install,
        fingerprint: initial.fingerprint,
        confirm: preview?.token,
      })
      if (!preview) {
        if (!result.files.length) throw Error('沒有要更新的預訂')
        review(result)
        return
      }
      await s.refresh()
      close()
      s.notice('已儲存系列預訂 · 未建立新文章，尚未提交 Git')
    } catch (e) {
      review(undefined)
      warn((e as Error).message.split('Error: ').at(-1)!)
    } finally {
      wait(false)
    }
  }
  return (
    <dialog
      ref={ref}
      className="reservationDialog"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <section>
        <div className="row">
          <h2 className="grow">{name ? '管理預訂' : '預訂新系列'}</h2>
          <button aria-label="關閉系列預訂" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        <p className="mut">先排篇序與暫定標題。預訂不會產生文章、網址或訂閱項目。</p>
        <fieldset disabled={busy || !!preview || stale}>
          <label>
            系列名稱
            <input
              aria-label="預訂系列名稱"
              value={title}
              readOnly={!!name}
              placeholder="例如 我的開發筆記"
              maxLength={300}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          {members.length > 0 && (
            <small>已使用的篇序　{members.map((m) => m.order ?? '未編號').join('、')}</small>
          )}
          {rows.map((slot, i) => {
            const assigned = members.find((m) => m.order === slot.order)
            const claimed = assigned && existing?.slots.some((item) => item.order === slot.order)
            return (
              <div className="reservedFields" key={i}>
                <label>
                  篇序
                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    aria-label={'預訂篇序 ' + (i + 1)}
                    readOnly={!!claimed}
                    value={slot.order < 0 ? '' : slot.order}
                    onChange={(e) =>
                      update(i, { order: e.target.value === '' ? -1 : Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  暫定標題
                  <input
                    aria-label={'暫定標題 ' + (i + 1)}
                    value={slot.title}
                    maxLength={300}
                    placeholder="這一篇想寫什麼？"
                    onChange={(e) => update(i, { title: e.target.value })}
                  />
                </label>
                <button
                  title="移除預訂"
                  onClick={() => {
                    change(rows.filter((_, n) => n !== i))
                    warn('')
                  }}
                >
                  <X />
                </button>
                {assigned && (
                  <small>
                    {claimed ? '已有原稿，移除預訂不會刪除文章' : '篇序已使用'} · {assigned.title}
                  </small>
                )}
              </div>
            )
          })}
          <button
            type="button"
            onClick={() => change([...rows, { order: nextNumber(members, rows), title: '' }])}
          >
            <Plus /> 新增預訂篇次
          </button>
          {initial.state === 'available' && (
            <label className="row">
              <input type="checkbox" checked={install} onChange={(e) => setInstall(e.target.checked)} />
              在 Blog 系列目錄顯示預訂篇次
            </label>
          )}
        </fieldset>
        <p className="mut">
          {visible
            ? '所有系列的暫定標題都可能公開，請勿填入私人內容。預訂會顯示在文章目錄，標示「撰寫中」。同篇序正式文章會取代預訂。'
            : '只儲存到 Blog 專案內的系列清單，網站沿用原本目錄。'}
          {install ? '首次啟用會一併修改 Astro 文章版面。' : ''}
          {initial.state === 'unsupported' ? '此專案未找到相容文章版面，已停用網站整合。' : ''}
        </p>
        {preview && (
          <>
            <h3>即將寫入本機</h3>
            {preview.files.map((f) => (
              <p key={f}>{f}</p>
            ))}
            <details>
              <summary>檢視設定內容與版面變更</summary>
              <pre>{preview.json}</pre>
              {preview.diff && (
                <>
                  <strong>移除舊目錄</strong>
                  <pre>{preview.removed}</pre>
                  <strong>加入預訂目錄</strong>
                  <pre>{preview.diff}</pre>
                </>
              )}
            </details>
            <small>請將這些檔案一起提交。可從版本紀錄還原。</small>
          </>
        )}
        {!!s.pending.length && <p role="alert">請先儲存未存稿再管理預訂。</p>}
        {stale && <p role="alert">來源已變動，請關閉後重新開啟。</p>}
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <div className="grow" />
          {preview && (
            <button disabled={busy} onClick={() => review(undefined)}>
              返回修改
            </button>
          )}
          <button
            className="primary"
            disabled={invalid || busy || stale || !!s.pending.length}
            onClick={save}
          >
            {preview ? '確認儲存預訂' : '預覽變更'}
          </button>
        </div>
      </section>
    </dialog>
  )
}

export function Future({ slot, name, legacy }: { slot: Slot; name: string; legacy: boolean }) {
  const s = useStudio()
  return (
    <div className="chapterLine reservedChapter row">
      <span className="chapterIndex">{slot.order}</span>
      <div className="grow chapterName">
        {slot.title}
        <small>
          <Bookmark size={13} /> 預訂{legacy ? ' · 來自舊目錄' : ''}
        </small>
      </div>
      {s.editable && <button onClick={() => s.newDoc('', name, undefined, slot)}>從預訂建稿</button>}
    </div>
  )
}
