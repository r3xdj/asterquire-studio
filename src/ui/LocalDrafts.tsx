import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { NotebookPen } from 'lucide-react'
import type { Input } from '../shared/api'
import type { LocalDraft, LocalSummary } from '../shared/local-drafts'
import { checkSlug } from '../shared/model'
import { categoryParts, validateBranch } from '../shared/categories'
import { askStudio } from './Confirm'
import { isEnglish } from './i18n'
import { api, useStudio } from './studio'
import './local-drafts.css'

const t = (zh: string, en: string) => (isEnglish() ? en : zh)
const refOf = ({ id, version }: LocalSummary) => ({ id, version })
const locationWarning = () =>
  t(
    '本機草稿以明文存在此網站專用的工作室資料夾，位於工作樹外。Git 和 Asterquire Cloud 都不會同步。請另外備份。',
    'Stored as plain text in this site’s Studio folder outside the working tree. Git and Asterquire Cloud do not sync these drafts. Keep a separate backup.',
  )
function problem(e: unknown) {
  const message = String(e)
  if (message.includes('LOCAL_DRAFT_STALE'))
    return t(
      '檔案已變動。請另存副本或重新開啟核對。',
      'The file changed. Save a copy or reopen it to review.',
    )
  if (message.includes('LOCAL_DRAFT_LOCATION'))
    return t(
      '工作室資料夾必須位於網站和 Git 工作樹外。',
      'The Studio profile must be outside the site and all Git worktrees.',
    )
  if (message.includes('LOCAL_DRAFT_SOURCE'))
    return t('只可複製格式正確的普通草稿。', 'Only valid, unprotected site drafts can be copied.')
  if (message.includes('LOCAL_DRAFT_INVALID'))
    return t(
      '草稿無法讀取或超過長度限制。未覆寫檔案。',
      'Unreadable or oversized draft. No file was overwritten.',
    )
  if (/網址已被使用|同名素材/.test(message))
    return t(
      '網址或素材資料夾已被使用，請更換網址。',
      'That slug or media folder is in use. Choose another slug.',
    )
  return t(
    '無法完成操作。請保留編輯內容，檢查工作區鎖、權限與磁碟空間。',
    'Could not finish. Keep your edits and check the workspace lock, permissions and disk space.',
  )
}

export function LocalDrafts() {
  const s = useStudio()
  const [show, setShow] = useState(false)
  if (!s.editable || !s.project) return null
  return (
    <>
      <button onClick={() => setShow(true)}>
        <NotebookPen />
        {t('本機草稿', 'Local drafts')}
      </button>
      {show &&
        createPortal(
          <Editor key={s.project.root} root={s.project.root} close={() => setShow(false)} />,
          document.body,
        )}
    </>
  )
}

function Editor({ root, close }: { root: string; close: () => void }) {
  const s = useStudio()
  const dialog = useRef<HTMLDialogElement>(null)
  const [items, setItems] = useState<LocalSummary[]>([])
  const [skipped, setSkipped] = useState(0)
  const [draft, setDraft] = useState<LocalDraft>()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [source, setSource] = useState('')
  const [slug, setSlug] = useState('')
  const [category, setCategory] = useState('')
  const [exporting, setExporting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const resume = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!busy && resume.current) {
      resume.current.focus({ preventScroll: true })
      resume.current = null
    }
  }, [busy])
  const dirty = title !== (draft?.title ?? '') || body !== (draft?.body ?? '')
  const sources = s.entries.filter(
    (e) => e.kind === 'draft' && !e.error && !s.pending.some((tab) => tab.path === e.path),
  )
  const selected = sources.find((e) => source === e.version + '@' + e.path)
  const canSave = !!title.trim() && !draft?.archived && body.length <= 1_000_000
  function display(value?: LocalDraft) {
    setDraft(value)
    setTitle(value?.title ?? '')
    setBody(value?.body ?? '')
    setExporting(false)
    setSlug('')
    setCategory('')
    setSource('')
  }
  async function run(request: Input['localDraft']) {
    if (busy) return
    if (request.action === 'save' && document.activeElement?.matches('#local-title,#local-body'))
      resume.current = document.activeElement as HTMLElement
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const result = await api('localDraft', request)
      if ('items' in result) {
        setItems(result.items)
        setSkipped(result.skipped)
      } else if ('draft' in result) {
        const { body: _, ...item } = result.draft
        setItems((list) => [item, ...list.filter((v) => v.id !== item.id)])
        display(result.draft)
        setStatus(request.action === 'open' ? '' : t('已儲存於本機', 'Saved on this device'))
      } else {
        setExporting(false)
        setStatus(
          t('已建立普通草稿，請檢查圖片與連結。', 'Created a site draft. Check images and links.') +
            ' ' +
            result.exported,
        )
        void s.refresh().catch(s.notice)
      }
    } catch (e) {
      setError(problem(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    void run({ root, action: 'list' })
    const warn = () =>
      setError(
        t(
          '請先儲存或捨棄修改並關閉本機草稿，再結束工作室。',
          'Save or discard changes and close Local drafts before quitting Studio.',
        ),
      )
    window.addEventListener('asterquire:close-local-drafts', warn)
    return () => {
      window.removeEventListener('asterquire:close-local-drafts', warn)
      el.close()
    }
  }, [])
  async function leave() {
    if (
      !busy &&
      (!dirty ||
        (await askStudio(
          t('將捨棄本次未儲存的修改。', 'Your unsaved changes will be discarded.'),
          'discard',
        )))
    )
      close()
  }
  function save(copy = false) {
    if (canSave && dirty)
      void run({ root, action: 'save', title, body, ref: !copy && draft ? refOf(draft) : undefined })
  }
  function exportDraft() {
    if (!draft || dirty || draft.archived || !slug.trim() || !category.trim()) return
    try {
      checkSlug(slug.trim())
      validateBranch(categoryParts(category), s.entries)
    } catch {
      setError(t('請檢查網址名稱與分類路徑。', 'Check the slug and category path.'))
      return
    }
    void run({ root, action: 'export', ref: refOf(draft), slug, category, copy: true })
  }
  return (
    <dialog
      ref={dialog}
      className="localDrafts"
      aria-labelledby="localDraftTitle"
      onCancel={(e) => {
        e.preventDefault()
        void leave()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
          e.preventDefault()
          if (!e.nativeEvent.isComposing && !busy) save()
        }
      }}
    >
      <div className="row">
        <h3 className="grow" id="localDraftTitle">
          {t('本機草稿', 'Local drafts')}
        </h3>
        <button disabled={busy} onClick={leave}>
          {t('關閉', 'Close')}
        </button>
      </div>
      <p>{locationWarning()}</p>
      <fieldset disabled={busy}>
        <div className="row">
          <select
            aria-label={t('開啟本機草稿', 'Open local draft')}
            value={draft?.id ?? ''}
            disabled={dirty}
            onChange={(e) => {
              const item = items.find((i) => i.id === e.target.value)
              if (item) void run({ root, action: 'open', ref: refOf(item) })
            }}
          >
            <option value="" disabled>
              {t('開啟本機草稿', 'Open local draft')} ({items.length})
            </option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.archived ? t('已封存 · ', 'Archived · ') : ''}
                {item.title} · {new Date(item.updated).toLocaleString()} · {item.id.slice(0, 8)}
              </option>
            ))}
          </select>
          <button
            disabled={dirty}
            onClick={() => {
              display()
              setStatus('')
              setError('')
            }}
          >
            {t('新增本機草稿', 'New local draft')}
          </button>
          {draft && (
            <button
              disabled={dirty}
              onClick={() =>
                void run({ root, action: 'archive', ref: refOf(draft), archived: !draft.archived })
              }
            >
              {draft.archived ? t('取消封存', 'Unarchive') : t('封存', 'Archive')}
            </button>
          )}
        </div>
        {!!skipped && (
          <p role="alert">
            {t('有無法讀取的草稿，已原樣保留。', 'Unreadable drafts preserved on disk.') +
              ' ' +
              skipped}
          </p>
        )}
        <label htmlFor="local-title">{t('標題', 'Title')}</label>
        <input
          id="local-title"
          autoFocus
          maxLength={240}
          value={title}
          readOnly={draft?.archived}
          onChange={(e) => {
            setTitle(e.target.value)
            setStatus('')
            setExporting(false)
          }}
        />
        <label htmlFor="local-body">{t('正文 · Markdown', 'Body · Markdown')}</label>
        <textarea
          id="local-body"
          value={body}
          readOnly={draft?.archived}
          onChange={(e) => {
            setBody(e.target.value)
            setStatus('')
            setExporting(false)
          }}
        />
        <div className="row">
          <button className="primary" disabled={!dirty || !canSave} onClick={() => save()}>
            {t('儲存於本機', 'Save locally')}
          </button>
          {dirty && draft && (
            <button disabled={!canSave} onClick={() => save(true)}>
              {t('另存本機副本', 'Save a local copy')}
            </button>
          )}
          <small className="grow">
            {dirty && t('尚未儲存 · ', 'Unsaved · ')}
            {body.length.toLocaleString()} / 1,000,000
          </small>
          {draft && !draft.archived && (
            <button disabled={dirty} aria-expanded={exporting} onClick={() => setExporting(!exporting)}>
              {t('匯出為普通草稿…', 'Export as site draft…')}
            </button>
          )}
        </div>
        {exporting && (
          <section className="box">
            <p>
              {t(
                '標題和正文將以明文複製到網站。普通草稿可能進入 Git 和共享歷史。請勿匯出敏感內容。保留本機原稿，不會發布或推送。',
                'The title and body will be copied to the site as plain text and could enter shared Git history. Keep sensitive content local. The original stays here. No publishing or pushing.',
              )}
            </p>
            <label htmlFor="local-slug">{t('新網址名稱', 'New slug')}</label>
            <input
              id="local-slug"
              value={slug}
              maxLength={120}
              onChange={(e) => setSlug(e.target.value)}
            />
            <label htmlFor="local-cat">
              {t('分類路徑（用 / 分層）', 'Category path (use / between levels)')}
            </label>
            <input
              id="local-cat"
              value={category}
              maxLength={500}
              onChange={(e) => setCategory(e.target.value)}
            />
            <div className="row">
              <code className="grow">source/_drafts/{slug.trim() || '…'}.md</code>
              <button disabled={!slug.trim() || !category.trim() || dirty} onClick={exportDraft}>
                {t('確認複製到網站', 'Confirm copy to site')}
              </button>
            </div>
          </section>
        )}
        {!exporting && (
          <section className="box">
            <p>
              {t(
                '從已儲存的普通草稿複製標題和正文。保留原檔，不複製其他欄位和附件。',
                'Copy the title and body from a saved site draft. The source stays intact. Other fields and attachments are omitted.',
              )}
            </p>
            <div className="row">
              <select
                aria-label={t('普通草稿', 'Site draft')}
                disabled={dirty}
                value={selected ? source : ''}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="">
                  {t('選擇普通草稿', 'Select site draft')} ({sources.length})
                </option>
                {sources.map((e) => (
                  <option key={e.path} value={e.version + '@' + e.path}>
                    {e.path}
                  </option>
                ))}
              </select>
              <button
                disabled={dirty || !selected}
                onClick={() =>
                  selected &&
                  void run({
                    root,
                    action: 'import',
                    copy: true,
                    path: selected.path,
                    version: selected.version,
                  })
                }
              >
                {t('複製到本機', 'Copy to device')}
              </button>
            </div>
          </section>
        )}
      </fieldset>
      <div role="status">{busy ? t('處理中…', 'Working…') : status}</div>
      {error && (
        <div className="gitIssue" role="alert">
          {error}
        </div>
      )}
    </dialog>
  )
}
