import { tr } from './i18n'
import { hasComposition, imeKey } from './composition'
import { parser, GFM } from '@lezer/markdown'
import { createPortal } from 'react-dom'
import MarkdownIt from 'markdown-it'
import { askStudio } from './Confirm'
import { useState, useMemo, useRef, useEffect } from 'react'
import { isSeq, isScalar } from 'yaml'
import { type z } from 'zod'
import { StickyNote, Plus, Trash2, LockKeyhole, Undo2, Redo2, ListFilter } from 'lucide-react'
import { stickies } from '../shared/schema'
import { type Opened, parseYAML, siteText, validate, taipeiNow } from '../shared/model'
import { app, api } from './studio'
import { transferredFiles } from './image-input'
import { importWebDrop, dragSource } from './image-drop'
import './stickies.css'
import { WebImage } from './WebImage'
import { imageMarkdown } from '../shared/image-reference'

type Note = z.infer<typeof stickies>['notes'][number]
const states = { draft: '暫存', public: '公開', archived: '封存' }
const tones = { violet: '霧紫', sky: '晴空', rose: '薔薇', mint: '薄荷', sand: '暖沙' }
const blank = (): Note => ({
  id: 'n-' + crypto.randomUUID(),
  date: taipeiNow().slice(0, 10),
  state: 'draft',
  text: '',
  color: 'violet',
})
const md = new MarkdownIt({ html: false, breaks: true })
// The live proof never loads external images or navigates Electron.
md.renderer.rules.image = (tokens, i) =>
  '<span>▧ ' + md.utils.escapeHtml(tokens[i].content || '圖片') + '</span>'
md.renderer.rules.link_open = () => '<span class="noteLink">'
md.renderer.rules.link_close = () => '</span>'
const noteParser = parser.configure(GFM)
function NoteInk({ text }: { text: string }) {
  const parts = useMemo(() => {
    const out: React.ReactNode[] = []
    let pos = 0
    noteParser.parse(text).iterate({
      enter(node) {
        if (
          !/^(?:ATXHeading\d|SetextHeading\d|InlineCode|FencedCode|StrongEmphasis|Emphasis|Strikethrough|Blockquote|Link|Image|ListMark|TaskMarker|HorizontalRule)$/.test(
            node.name,
          )
        )
          return
        out.push(
          text.slice(pos, node.from),
          <span key={node.from} className={'ink' + node.name}>
            {text.slice(node.from, node.to)}
          </span>,
        )
        pos = node.to
        return false
      },
    })
    return [...out, text.slice(pos), '\n']
  }, [text])
  return (
    <div aria-hidden className="noteInk">
      {parts}
    </div>
  )
}
function NoteProof({ text }: { text: string }) {
  const html = useMemo(() => md.render(text), [text])
  return (
    <div className="noteProof" aria-label="Markdown 預覽" dangerouslySetInnerHTML={{ __html: html }} />
  )
}
function LockNote({ entry, note }: { entry: Opened; note: Note }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [error, report] = useState(''),
    [busy, wait] = useState(false)
  return (
    <>
      <button
        type="button"
        disabled={!app.editable || !note.text.trim()}
        onClick={() => {
          report('')
          ref.current?.showModal()
        }}
      >
        <LockKeyhole />
        設定上鎖
      </button>
      {createPortal(
        <dialog
          className="lockPaper"
          ref={ref}
          onCancel={(e) => {
            if (busy) e.preventDefault()
          }}
          onClose={() => ref.current?.querySelector('form')?.reset()}
        >
          <form
            className="lockedNoteForm"
            onSubmit={async (e) => {
              e.stopPropagation()
              e.preventDefault()
              if (busy) return
              const f = new FormData(e.currentTarget)
              const password = String(f.get('password') || '')
              if (!password.trim() || password !== f.get('repeat'))
                return report('請確認兩次密碼相同且不是空白。')
              try {
                wait(true)
                await app.lockSticky(entry, note.id, password)
              } catch (e) {
                report((e as Error).message)
              } finally {
                wait(false)
              }
            }}
          >
            <h2>設定這張便利貼的閱讀密碼</h2>
            <p>
              將一併儲存看板。部署後，標題「{note.title || '私人便利貼'}
              」和日期會出現在看板，正文須解鎖。舊部署和公開圖片仍可能被讀取。
            </p>
            <label>
              閱讀密碼
              <input name="password" type="password" required autoComplete="new-password" />
            </label>
            <label>
              確認密碼
              <input name="repeat" type="password" required autoComplete="new-password" />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="row">
              <button type="button" disabled={busy} onClick={() => ref.current?.close()}>
                取消
              </button>
              <div className="grow" />
              <button disabled={busy} className="primary">
                儲存並上鎖
              </button>
            </div>
          </form>
        </dialog>,
        document.body,
      )}
    </>
  )
}

// Keep one editable scalar range while typing. Structural changes still
// use the lossless YAML editor, and saving always validates the whole file.
type Board = { notes: Note[]; intro: string }
type Inline = { raw: string; board: Board; index: number; key: string; start: number; end: number }
function inlineEdit(
  base: string,
  data: Board,
  index: number,
  next: Note,
  cache?: Inline,
): Inline | undefined {
  const old = data.notes[index]
  const fields = (Object.keys(next) as (keyof Note)[]).filter((k) => old[k] !== next[k])
  const key = fields[0]
  if (fields.length !== 1 || !['text', 'title', 'label'].includes(key) || typeof old[key] !== 'string')
    return
  let start: number, end: number
  if (cache?.raw === base && cache.index === index && cache.key === key) {
    start = cache.start
    end = cache.end
  } else {
    const { doc } = parseYAML(base)
    const node = doc.getIn(['notes', index, key], true)
    if (!isScalar(node) || !node.range || node.anchor || node.tag || node.type?.startsWith('BLOCK'))
      return
    ;[start, end] = node.range
  }
  const encoded = JSON.stringify(next[key])
  const raw = base.slice(0, start) + encoded + base.slice(end)
  const notes = data.notes.slice()
  notes[index] = next
  return { raw, board: { intro: data.intro, notes }, index, key, start, end: start + encoded.length }
}
type Snapshot = { raw: string; id: string }
type History = { undo: Snapshot[]; redo: Snapshot[]; current: string; group: string; time: number }

export function StickyBoard({ entry }: { entry: Opened }) {
  const base = entry.raw
  const inline = useRef<Inline | undefined>(undefined)
  const data = useMemo(() => {
    if (inline.current?.raw === base) return inline.current.board
    try {
      const { fields } = parseYAML(base)
      const rows = fields.notes
      if (
        typeof fields.intro !== 'string' ||
        !Array.isArray(rows) ||
        rows.some(
          (n) =>
            !n ||
            typeof n.id !== 'string' ||
            typeof n.text !== 'string' ||
            typeof n.date !== 'string' ||
            !Object.hasOwn(states, n.state) ||
            [n.label, n.title].some((s) => s != null && typeof s !== 'string'),
        )
      )
        return null
      return { intro: fields.intro, notes: rows as Note[] }
    } catch {
      return null
    }
  }, [base])
  const [preview, togglePreview] = useState(true)
  const [seed, start] = useState(blank)
  const [key, focus] = useState(() => String(app.pageState.get('stickiesId') || ''))
  const [query, search] = useState(() => String(app.pageState.get('stickySearch') || ''))
  const [mode, filter] = useState(() => String(app.pageState.get('stickyScope') || ''))
  const [browse, setBrowse] = useState(false)
  const listBox = useRef<HTMLDivElement>(null)
  const find = useRef<HTMLInputElement>(null)
  const history = useRef<History>({ undo: [], redo: [], current: base, group: '', time: 0 })
  useEffect(() => {
    app.pageState.set('stickySearch', query)
    app.pageState.set('stickyScope', mode)
  }, [query, mode])
  useEffect(() => {
    const box = listBox.current
    if (box) box.scrollTop = Number(app.pageState.get('stickyScroll') || 0)
  }, [])
  useEffect(() => {
    if (history.current.current !== base)
      history.current = { undo: [], redo: [], current: base, group: '', time: 0 }
  }, [base])
  function record(raw: string, id: string, group = '') {
    const h = history.current
    if (raw === base) return
    if (!group || group !== h.group || Date.now() - h.time > 800 || !app.pending.includes(entry)) {
      h.undo.push({ raw: base, id })
      if (h.undo.length > 60) h.undo.shift()
    }
    h.group = group
    h.time = Date.now()
    h.redo = []
    h.current = raw
    app.change(raw)
  }
  function restore(direction: 'undo' | 'redo') {
    const h = history.current
    if (h.current !== base || !app.editable || app.current !== entry) return
    const previous = h[direction].pop()
    if (!previous) return
    h[direction === 'undo' ? 'redo' : 'undo'].push({ raw: base, id: key })
    h.group = ''
    h.current = previous.raw
    app.change(previous.raw)
    focus(previous.id)
    app.pageState.set('stickiesId', previous.id)
    report('')
    start(blank())
    setBrowse(false)
  }
  function showSearch() {
    setBrowse(true)
    requestAnimationFrame(() => find.current?.select())
  }
  useEffect(() => {
    function shortcuts(e: KeyboardEvent) {
      if (e.defaultPrevented || imeKey(e) || document.querySelector('dialog[open]') || app.sheet) return
      if (e.key === 'Escape' && browse) {
        e.preventDefault()
        setBrowse(false)
        document.getElementById('stickyBody')?.focus()
        return
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'f' && !e.shiftKey) {
        e.preventDefault()
        showSearch()
      } else if (k === 's' && !e.shiftKey) {
        e.preventDefault()
        if (!e.repeat && app.editable && data) save()
      } else if (
        (k === 'z' || k === 'y') &&
        !(e.target as HTMLElement).closest('input,textarea,[contenteditable]')
      ) {
        e.preventDefault()
        restore(k === 'y' || e.shiftKey ? 'redo' : 'undo')
      }
    }
    window.addEventListener('keydown', shortcuts, true)
    return () => window.removeEventListener('keydown', shortcuts, true)
  })

  const [error, report] = useState('')
  if (!data)
    return (
      <p role="alert">
        看板格式異常。請先到版本紀錄比對或還原便利貼。{' '}
        <button type="button" onClick={() => app.go('history', 'current')}>
          版本紀錄
        </button>
      </p>
    )
  const list = data.notes,
    intro = data.intro
  const idx = list.findIndex((n) => n.id === (key || seed.id))
  const note = list[idx] || seed
  const terms = query.toLowerCase().trim().split(/\s+/)
  const results = list
    .filter(
      (n) =>
        (!mode || n.state === mode) &&
        (!query ||
          terms.every((t) => [n.title, n.date, n.text, n.label].join(' ').toLowerCase().includes(t))),
    )
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.date.localeCompare(a.date))
  const lockedNotes = app.entries.filter(
    (e) => e.kind === 'private-page' && /^stickies\/[^/]+$/.test(e.slug),
  )
  const visibleLocked = lockedNotes.filter(
    (e) =>
      (!mode || mode === 'locked') &&
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((q) => [e.title, e.date, '上鎖'].join(' ').toLowerCase().includes(q)),
  )
  const pending = app.pending.includes(entry)
  function select(n: Note) {
    setBrowse(false)
    history.current.group = ''
    focus(n.id)
    app.pageState.set('stickiesId', n.id)
    start(n)
    report('')
    if (!n.text) {
      search('')
      filter('')
    }
    requestAnimationFrame(() => document.getElementById('stickyBody')?.focus())
  }
  async function change(next: Note | null, description?: string) {
    try {
      if (app.current !== entry || entry.raw !== base || !app.editable)
        throw Error('原稿已變更或目前唯讀，請重新開啟便利貼。')
      if (next && description === undefined) {
        if (idx < 0 && !next.text && !next.title) {
          start(next)
          report('')
          return
        }
        if (idx >= 0 && data) {
          const edit = inlineEdit(base, data, idx, next, inline.current)
          if (edit) {
            inline.current = edit
            record(edit.raw, note.id, note.id + ':' + edit.key)
            report('')
            return
          }
        }
      }
      const { doc } = parseYAML(base)
      const seq = doc.get('notes')
      if (!isSeq(seq)) throw Error('便利貼清單格式錯誤')
      if (description !== undefined) doc.set('intro', description)
      else if (!next) {
        if (
          idx < 0 ||
          !(await askStudio(
            '確定要移除這張便利貼？若只是暫時收起，可以改選「封存」。',
            'remove',
            note.title || note.text.slice(0, 70),
          ))
        )
          return
        seq.delete(idx)
      } else if (idx < 0) {
        seq.flow = false
        seq.items.unshift(doc.createNode(next))
      } else {
        for (const [k, v] of Object.entries(next))
          if (v !== note[k as keyof Note]) doc.setIn(['notes', idx, k], v)
      }
      const raw = siteText(base, doc)
      record(raw, note.id, description !== undefined ? 'intro' : '')
      report('')
      if (!next) select(blank())
      else if (idx < 0 && description === undefined) {
        focus(next.id)
        app.pageState.set('stickiesId', next.id)
        start(blank())
      }
    } catch (e) {
      report((e as Error).message)
    }
  }
  const set = (n: Note) => change(n)
  async function dropImage(e: React.DragEvent<HTMLTextAreaElement>) {
    const files = transferredFiles(e.dataTransfer)
    const source = dragSource(e.dataTransfer, files)
    if (!files.length && !source) return
    e.preventDefault()
    if (hasComposition() || !app.editable) return
    if (files.length > 1) return report('便利貼一次只能拖入一張圖片')
    const input = e.currentTarget
    const at = input.selectionStart
    const project = app.project
    const active = () =>
      input.isConnected &&
      input.dataset.note === note.id &&
      app.project === project &&
      app.current === entry &&
      entry.raw === base &&
      app.editable
    try {
      const destination = '全站公開 /img/，便利貼暫存或上鎖也不會隱藏圖片'
      if (source) {
        const file = await importWebDrop(source, destination, active, true)
        if (!file) return
        if ('url' in file) return addImage(file.url, file.alt || '圖片', at)
        files.push(file)
      } else if (
        !(await askStudio(
          '便利貼圖片會存入全站公開資料夾，部署後任何人都能透過網址讀取圖片。',
          'media',
          destination,
        ))
      )
        return
      if (!active()) return
      const bytes = await app.decodeImages(files, active)
      if (!active()) return
      const [url] = await api('upload', { path: '', global: true, cover: false, files: bytes })
      window.dispatchEvent(new Event('studio-assets'))
      app.schedule()
      if (active()) addImage(url, '圖片', at)
      else app.notice('便利貼已變更，圖片已存入全站素材，未修改內文。')
    } catch (error) {
      if (active()) report((error as Error).message)
    }
  }
  function addImage(url: string, alt: string, at?: number) {
    const input = document.querySelector<HTMLTextAreaElement>('#stickyBody')
    if (!input) return
    const start = at ?? input.selectionStart,
      end = at ?? input.selectionEnd
    const syntax = imageMarkdown(url, alt)
    const text = note.text.slice(0, start) + syntax + note.text.slice(end)
    if (text.length > 5000) {
      report('插入圖片後超過 5,000 字，請先縮短這則便利貼。')
      return
    }
    set({ ...note, text })
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + syntax.length, start + syntax.length)
    })
  }
  const introOnly = idx < 0
  function save() {
    const invalid = list.find((n) => !n.text.trim() || !n.date)
    if (invalid) {
      search('')
      filter('')
      select(invalid)
      report('這張紙條還缺內容或日期。補上後就能儲存，也可以移除空白紙條。')
      return
    }
    try {
      validate(entry.path, entry.kind, base)
      report('')
      void app.write()
    } catch (e) {
      report((e as Error).message)
    }
  }
  return (
    <div className="stickySpace">
      <div className="row stickyHeader">
        <h2 className="grow">便利貼</h2>
        <small role="status">{pending ? '未儲存' : '已儲存'}</small>
        <button onClick={() => app.go('history', 'current')}>版本紀錄</button>
      </div>
      {app.conflict.has(entry.id) && (
        <button className="warnBox" onClick={() => app.show('conflict')}>
          檔案已變動，點此比較
        </button>
      )}
      <div className={'stickyStudio' + (browse ? ' browsing' : '')}>
        <div className="boardActions">
          <button
            className="toggleList"
            aria-pressed={browse}
            title="搜尋便利貼 · Ctrl+F"
            onClick={() => (browse ? setBrowse(false) : showSearch())}
          >
            <ListFilter />
            {browse ? '返回編輯' : '找紙條'}
          </button>
          <button className="active" disabled={!app.editable} onClick={() => select(blank())}>
            <Plus />
            新便利貼
          </button>

          <div className="grow" />
          <button
            title="復原看板變更"
            disabled={!app.editable || !history.current.undo.length}
            onClick={() => restore('undo')}
          >
            <Undo2 />
          </button>
          <button
            title="重做看板變更"
            disabled={!app.editable || !history.current.redo.length}
            onClick={() => restore('redo')}
          >
            <Redo2 />
          </button>
        </div>
        <aside>
          <input
            type="search"
            ref={find}
            aria-label="搜尋便利貼"
            onKeyDown={(e) => {
              if (imeKey(e.nativeEvent)) return
              if (e.key === 'Enter') {
                e.preventDefault()
                listBox.current?.querySelector('button')?.click()
              }
            }}
            placeholder="搜尋文字、標籤、日期"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select aria-label="篩選便利貼" value={mode} onChange={(e) => filter(e.target.value)}>
            <option value="">全部 · {list.length + lockedNotes.length}</option>
            <option value="locked">上鎖 · {lockedNotes.length}</option>
            {Object.entries(states).map(([k, v]) => (
              <option key={k} value={k}>
                {tr(v)} · {list.filter((n) => n.state === k).length}
              </option>
            ))}
          </select>
          {(query || mode) && (
            <button
              onClick={() => {
                search('')
                filter('')
                find.current?.focus()
              }}
            >
              清除篩選 · {results.length + visibleLocked.length} 筆
            </button>
          )}
          <div
            className="stickyList"
            ref={listBox}
            onScroll={(e) => app.pageState.set('stickyScroll', e.currentTarget.scrollTop)}
          >
            {visibleLocked.map((e) => (
              <button key={e.id} onClick={() => app.open(e.path)}>
                <span>
                  <LockKeyhole size={14} /> {e.title}
                </span>
                <small>上鎖　{e.date.slice(0, 10)}</small>
              </button>
            ))}
            {results.map((n) => (
              <button key={n.id} aria-pressed={n.id === note.id} onClick={() => select(n)}>
                <span>
                  <i className="paperMark" data-color={n.color || 'violet'} />
                  {n.pinned ? '★ ' : ''}
                  {n.title || n.text || '尚未填寫內容'}
                </span>
                <small>
                  <b data-status={n.state}>{tr(states[n.state])}</b>　{n.date}　{n.label}
                </small>
              </button>
            ))}
            {!results.length && !visibleLocked.length && (
              <p className="mut">
                {list.length + lockedNotes.length ? '沒有符合的便利貼' : '寫一句話就能存下第一張。'}
              </p>
            )}
          </div>
        </aside>
        <form
          key={note.id}
          onSubmit={(e) => {
            e.preventDefault()
            if (!hasComposition()) save()
          }}
          onKeyDown={(e) => {
            if (
              !imeKey(e.nativeEvent) &&
              (e.ctrlKey || e.metaKey) &&
              (e.key === 'Enter' || e.key.toLowerCase() === 's')
            ) {
              e.preventDefault()
              if (!e.repeat) e.currentTarget.requestSubmit()
            }
          }}
        >
          <fieldset disabled={!app.editable}>
            <div className="row">
              <StickyNote />
              <strong>{idx < 0 ? '隨手記一筆' : '編輯便利貼'}</strong>
              <div className="grow" />
              <LockNote key={note.id} note={note} entry={entry} />
              <button
                type="button"
                aria-pressed={preview}
                className={preview ? 'active' : ''}
                onClick={() => togglePreview(!preview)}
              >
                預覽
              </button>
              <WebImage compact onUse={addImage} onSaved={addImage} />
              <label className="row">
                <input
                  type="checkbox"
                  checked={!!note.pinned}
                  onChange={(e) => set({ ...note, pinned: e.target.checked })}
                />
                置頂
              </label>
            </div>
            <div className="notePaper" data-color={note.color || 'violet'}>
              <input
                aria-label="便利貼標題"
                placeholder="標題可留空"
                maxLength={100}
                value={note.title ?? ''}
                onChange={(e) => set({ ...note, title: e.target.value })}
              />
              <div className="stickyInkWrap">
                <NoteInk text={note.text} />
                <textarea
                  id="stickyBody"
                  data-note={note.id}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('Files')) e.preventDefault()
                  }}
                  onDrop={(e) => void dropImage(e)}
                  onScroll={(e) => {
                    const el = e.currentTarget
                    el.previousElementSibling!.scrollTop = el.scrollTop
                  }}
                  onCompositionStart={(e) => e.currentTarget.parentElement!.classList.add('composing')}
                  onCompositionEnd={(e) => e.currentTarget.parentElement!.classList.remove('composing')}
                  aria-label="便利貼內容"
                  required={!introOnly}
                  placeholder="寫一句話，或先放幾個待整理的連結…"
                  maxLength={5000}
                  value={note.text}
                  onChange={(e) => set({ ...note, text: e.target.value })}
                />
              </div>
              <div className="row">
                {Object.entries(tones).map(([k, v]) => (
                  <button
                    type="button"
                    key={k}
                    title={tr(v)}
                    data-color={k}
                    aria-pressed={(note.color || 'violet') === k}
                    onClick={() => set({ ...note, color: k as Note['color'] })}
                  />
                ))}
                <div className="grow" />
                <small>Markdown　{note.text.length} / 5000</small>
              </div>
            </div>
            {preview && note.text && <NoteProof text={note.text} />}
            <div className="stickyMeta">
              <label>
                標籤
                <input
                  list="stickyLabels"
                  placeholder="日常、工具…"
                  maxLength={40}
                  value={note.label ?? ''}
                  onChange={(e) => set({ ...note, label: e.target.value })}
                />
              </label>
              <datalist id="stickyLabels">
                {[
                  ...new Set([
                    ...app.entries.flatMap((e) => e.topicTags || []),
                    ...list.map((n) => n.label).filter(Boolean),
                  ]),
                ].map((v) => (
                  <option value={v} key={v} />
                ))}
              </datalist>
              <label>
                日期
                <input
                  type="date"
                  required
                  value={note.date}
                  onChange={(e) => set({ ...note, date: e.target.value })}
                />
              </label>
              <label>
                顯示方式
                <select
                  value={note.state}
                  onChange={(e) => set({ ...note, state: e.target.value as Note['state'] })}
                >
                  {Object.entries(states).map(([k, v]) => (
                    <option key={k} value={k}>
                      {tr(v)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <details>
              <summary>看板頁首說明</summary>
              <input
                aria-label="看板頁首說明"
                value={intro}
                maxLength={300}
                onChange={(e) => change(note, e.target.value)}
              />
            </details>
            <small>
              {introOnly
                ? '儲存會寫入整份看板。'
                : note.state === 'public'
                  ? '下次部署將公開顯示在 /stickies/。'
                  : '只有私人 Blog 原稿會保留。網站不會顯示。'}{' '}
              儲存不會推送。
            </small>
            {error && <p role="alert">{error}</p>}
            <div className="row">
              {idx >= 0 && (
                <button type="button" title="移除便利貼" onClick={() => change(null)}>
                  <Trash2 />
                  移除
                </button>
              )}
              <div className="grow" />
              <button type="submit" disabled={!app.editable || !pending} className="primary">
                {introOnly ? '儲存看板' : '儲存看板 · ' + states[note.state]}　Ctrl ↵
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </div>
  )
}
