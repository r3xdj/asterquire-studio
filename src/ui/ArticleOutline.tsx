import { isEnglish, tr } from './i18n'
import { imeKey } from './composition'
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { locked, split, categories, type Opened } from '../shared/model'
import { templateList, templateProblem } from '../shared/templates'
import { captureBody } from '../shared/template-preview'
import type { Results } from '../shared/api'
import { api, modes, useStudio } from './studio'
import { jump } from './TextEditor'

type Headings = Results['headings']
const outlineText = (rows: Headings) =>
  rows.map((row) => '#'.repeat(row.level) + ' ' + row.text.replace(/[\r\n]+/g, ' ')).join('\n\n')

export function ArticleOutline({ doc, capture = false }: { doc: Opened; capture?: boolean }) {
  const s = useStudio()
  const [source] = useState(doc.raw)
  const [headings, setHeadings] = useState<Headings>()
  const [query, filter] = useState('')
  const [depth, limit] = useState(6)
  const [name, setName] = useState('')
  const [body, setBody] = useState('')
  const [usingBody, setUsingBody] = useState(false)
  const [edited, markEdited] = useState(false)
  const [include, setInclude] = useState(true)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const fields = s.fields
  const category = categories(fields.categories).join(' / ')
  const mode = String(fields.fragment || '')
  const validMode = !mode || Object.hasOwn(modes, mode)
  const canPreset = category && validMode && (!mode || category.split(' / ')[0] === 'Fragments')
  useEffect(() => {
    let active = true
    void api('headings', source)
      .then((rows) => {
        if (!active) return
        setHeadings(rows)
        setBody(outlineText(rows))
      })
      .catch(() => {
        if (active) fail(tr('無法解析大綱，請檢查 Markdown 原稿與 YAML 標頭。'))
      })
    return () => {
      active = false
    }
  }, [source])
  if (s.current !== doc || doc.raw !== source) return <p role="alert">文章已變更，請重新開啟。</p>
  if (!headings) return error ? <p role="alert">{error}</p> : <p>正在讀取標題…</p>
  if (!capture) {
    const matches = headings.filter(
      (h) => h.level <= depth && h.text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    )
    const offset = s.raw ? 0 : split(source).header.split('\n').length - 1
    return (
      <>
        <div className="outlineSearch">
          <input
            id="title"
            placeholder="搜尋章節 · Enter 前往第一筆"
            aria-label="搜尋章節"
            value={query}
            onChange={(e) => filter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !imeKey(e.nativeEvent) && matches.length) {
                e.preventDefault()
                flushSync(() => s.show(''))
                jump(matches[0].line - offset)
              }
            }}
          />
          <select value={depth} aria-label="標題深度" onChange={(e) => limit(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n === 6 ? '全部層級' : '至 H' + n}
              </option>
            ))}
          </select>
        </div>
        <small>
          {matches.length} / {headings.length} 個標題
        </small>
        {!matches.length && (
          <p className="mut">{headings.length ? '找不到相符的章節。' : '目前沒有章節標題。'}</p>
        )}
        {matches.map((row) => (
          <p key={row.line} style={{ marginInlineStart: (row.level - 1) * 12 }}>
            <button
              onClick={() => {
                flushSync(() => s.show(''))
                jump(row.line - offset)
              }}
            >
              {'#'.repeat(row.level)} {row.text}
            </button>
          </p>
        ))}
      </>
    )
  }
  if (locked(doc.kind) || !s.editable) return <p>這份文件無法另存文章範本。</p>
  const toggleSource = () => {
    if (edited || busy) return
    fail('')
    if (usingBody) {
      setBody(outlineText(headings))
      setUsingBody(false)
      return
    }
    const result = captureBody(doc)
    if (!result.ok)
      return fail(
        result.reason === 'oversized'
          ? isEnglish()
            ? 'The body exceeds 50,000 characters. Use the outline or a shorter excerpt.'
            : '正文超過 50,000 字元，請使用標題骨架或自行摘錄。'
          : result.reason === 'sensitive'
            ? isEnglish()
              ? 'Possible credential or local path detected. Copy a safe excerpt instead.'
              : '偵測到疑似憑證或本機路徑，請自行摘錄安全的段落。'
            : isEnglish()
              ? 'No eligible body. Check the document and its protection settings.'
              : '沒有可用的正文，請核對原稿與保護設定。',
      )
    setBody(result.body)
    setUsingBody(true)
  }
  const save = async () => {
    if (usingBody && templateProblem({ name, body }))
      return fail(
        isEnglish()
          ? 'Remove sensitive settings and local paths before saving.'
          : '請移除敏感設定與本機路徑後再儲存。',
      )
    if (s.templates.some((t) => t.name === name.trim())) return fail('已有同名範本，請使用其他名稱。')
    const all = s.prefs.templates
    const next = templateList.safeParse([
      ...all,
      { name, body, ...(include && canPreset ? { preset: { category, mode } } : {}) },
    ])
    if (!next.success) return fail('請核對名稱、分類與正文長度。最多可存 100 份本機範本。')
    s.prefs.previousTemplates = all
    s.prefs.templates = next.data
    s.persist()
    wait(true)
    try {
      await s.finishPreferences()
      if (s.sheet === 'captureTemplate' && s.current === doc) s.show('')
      s.notice('已儲存本機範本，可在新增文章或正文 / 選單中選用。')
    } catch {
      fail('範本暫留在工作室，尚未寫入磁碟。請先確認儲存空間。')
    } finally {
      wait(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy && name.trim() && body.trim()) void save()
      }}
    >
      <p className="mut">
        {isEnglish()
          ? 'Start with headings or copy the current Markdown, including unsaved edits. Files and front matter stay out. Remove private details and check image links before saving locally.'
          : '預設擷取標題，也能複製目前的 Markdown 正文，含未儲存修改。附件與檔頭不會複製。存入本機前請移除私人資訊並檢查圖片連結。'}
      </p>
      <div className="row">
        <button type="button" disabled={edited || busy} onClick={toggleSource}>
          {usingBody
            ? isEnglish()
              ? 'Use headings only'
              : '只用標題骨架'
            : isEnglish()
              ? 'Copy current body'
              : '複製目前正文'}
        </button>
        {edited && (
          <small>
            {isEnglish()
              ? 'Source locked to preserve your edits.'
              : '已編輯內容，暫停切換來源以保留修改。'}
          </small>
        )}
      </div>
      <label>
        範本名稱
        <input
          id="title"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        {usingBody ? (isEnglish() ? 'Template body' : '範本正文') : tr('範本骨架')}
        <textarea
          rows={9}
          required
          maxLength={50000}
          value={body}
          onChange={(e) => {
            setBody(e.target.value)
            markEdited(true)
            fail('')
          }}
          placeholder="輸入可重用的 Markdown 或詩節格式"
        />
      </label>
      {canPreset && (
        <label className="row">
          <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} />
          沿用 {category} · {modes[mode] || '一般文章'}
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="primary submit"
        disabled={busy || !name.trim() || !body.trim() || body.length > 50000}
      >
        儲存本機範本
      </button>
    </form>
  )
}
