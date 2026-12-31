import { useState, useRef } from 'react'
import { TemplateShelf } from './TemplateShelf'
import { api, useStudio } from './studio'
import { templateList, type Template } from '../shared/templates'
import { maxProfileBytes } from '../shared/profile'
import { same } from '../shared/state'

type Change = { before: Template[]; after: Template[]; note: string }
export function Templates() {
  const s = useStudio()
  const [name, title] = useState(''),
    [body, type] = useState(''),
    [selected, edit] = useState('')
  const [change, review] = useState<Change>()
  const [message, report] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const all = s.prefs.templates
  function reset() {
    title('')
    type('')
    edit('')
    review(undefined)
    report('')
  }
  function apply(next: Template[]) {
    if (s.prefs.templates !== all || (change && !same(change.before, all)))
      return s.notice('範本已變更，請重新預覽')
    if (!same(all, next)) {
      s.prefs.previousTemplates = all
      s.prefs.templates = next
      s.persist()
    }
    reset()
    report('範本已更新')
  }
  function save() {
    if (selected && !all.some((t) => t.name === selected)) return s.notice('範本已被移除，請重新選擇')
    const list = templateList.safeParse([
      ...all.filter((x) => x.name !== selected),
      { ...all.find((t) => t.name === selected), name: name.trim(), body },
    ])
    if (!list.success) return s.notice('請確認範本沒有同名，總數最多 100 個')
    apply(list.data)
  }
  async function receive(input: File) {
    if (input.size > maxProfileBytes) return report('範本超過 24 MiB')
    try {
      const incoming = templateList.parse(JSON.parse((await input.text()).replace(/^\uFEFF/, '')))
      const names = new Set(all.map((t) => t.name))
      const additions = incoming.filter((t) => !names.has(t.name))
      if (additions.length + all.length > 100) return report('匯入後將超過 100 個範本，請先整理')
      if (!additions.length) return report('沒有新範本，已略過同名項目')
      report('')
      review({
        before: all,
        after: [...all, ...additions],
        note:
          '新增 ' +
          additions.length +
          ' 個範本，略過 ' +
          (incoming.length - additions.length) +
          ' 個同名項目。',
      })
    } catch {
      report('請使用從「正文範本與快捷片段」匯出的 JSON 檔案。')
    }
  }
  const draft = !!(name || body)
  return (
    <details className="box templateEditor">
      <summary>正文範本與快捷片段 · {all.length}</summary>
      <p>每個範本都可在建立文章時選用，或在正文輸入 / 呼叫。保存在本機，請勿填入登入資訊或閱讀密碼。</p>
      {message && <p role="status">{message}</p>}
      {change ? (
        <div className="templateChanges">
          <b>{change.note}</b>
          <ul>
            {all
              .filter((t) => !change.after.some((v) => v.name === t.name))
              .map((t) => (
                <li key={'remove' + t.name}>移除 · {t.name}</li>
              ))}
            {change.after
              .filter((t) => !all.some((v) => same(v, t)))
              .map((t) => (
                <li key={'add' + t.name}>
                  <details>
                    <summary>
                      {all.some((v) => v.name === t.name) ? '替換' : '新增'} · {t.name}
                    </summary>
                    <pre>{t.body}</pre>
                  </details>
                </li>
              ))}
          </ul>
          {!same(change.before, all) && <p role="alert">目前範本已改變，請取消並重新預覽。</p>}
          <div className="row">
            <button onClick={() => review(undefined)}>取消變更</button>
            <button
              className="active"
              disabled={!s.editable || !same(change.before, all)}
              onClick={() => apply(change.after)}
            >
              確認套用範本
            </button>
          </div>
        </div>
      ) : (
        <>
          {all.map((t) => (
            <div className="row templateLocal" key={t.name}>
              <button
                className="grow"
                onClick={() => {
                  title(t.name)
                  report('')
                  type(t.body)
                  edit(t.name)
                }}
              >
                {t.name}
              </button>
              <button
                disabled={draft || !s.editable}
                onClick={() =>
                  review({
                    before: all,
                    after: all.filter((i) => i !== t),
                    note: '將移除範本「' + t.name + '」。',
                  })
                }
              >
                移除
              </button>
            </div>
          ))}
          <label>
            範本名稱
            <input maxLength={80} value={name} onChange={(e) => title(e.target.value)} />
          </label>
          <label>
            Markdown 正文
            <textarea
              aria-label="Markdown 正文"
              value={body}
              maxLength={50000}
              rows={6}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <input
            hidden
            type="file"
            ref={file}
            accept=".json,application/json"
            aria-label="選擇範本檔案"
            onChange={(e) => {
              const input = e.target.files?.[0]
              e.target.value = ''
              if (input) void receive(input)
            }}
          />
          <div className="row wrap">
            <button
              className="primary"
              disabled={!s.editable || !name.trim() || !body.trim()}
              onClick={save}
            >
              {selected ? '套用編輯' : '新增範本'}
            </button>
            <button onClick={reset}>清空</button>
            <button
              disabled={!all.length || !s.editable}
              onClick={() => void api('exportTemplates', all).catch(s.notice)}
            >
              匯出 JSON
            </button>
            <button disabled={!s.editable || draft} onClick={() => file.current?.click()}>
              匯入 JSON
            </button>
          </div>
          {!draft && (
            <TemplateShelf
              saveLocal={(item) => {
                let name = item.name,
                  n = 1
                while (all.some((t) => t.name === name))
                  name = item.name.slice(0, 65) + ' · 副本 ' + n++
                review({
                  before: all,
                  after: [...all, { ...item, name }],
                  note: '新增本機範本「' + name + '」，不改變同步版。',
                })
              }}
            />
          )}
          {s.prefs.previousTemplates && !same(all, s.prefs.previousTemplates) && (
            <button
              disabled={draft || !s.editable}
              onClick={() => {
                review({
                  before: all,
                  after: s.prefs.previousTemplates!,
                  note: '還原至上次修改前的範本清單。',
                })
              }}
            >
              預覽上次範本變更前的版本
            </button>
          )}
        </>
      )}
    </details>
  )
}
