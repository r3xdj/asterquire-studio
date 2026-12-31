import { tr } from './i18n'
import { imeKey } from './composition'
import { StickyBoard } from './StickyBoard'
import { blockSelection as pickedText } from './TextEditor'
import { noteSlug } from '../shared/model'
import { ClipStrip } from './MediaBin'
import { imageMarkdown } from '../shared/image-reference'
import { useToolOrder } from './tool-order'
import { menuAt } from './Desk'
import { BookMarked, ListChecks, SquareSigma, Code } from 'lucide-react'
import { useBookParts } from './NovelSettings'
import { cyclePane } from './keyboard'
import { useState, useMemo, useRef, useLayoutEffect } from 'react'
import {
  Undo2,
  Redo2,
  Heading,
  Boxes,
  Bold,
  Italic,
  Strikethrough,
  Link,
  Image,
  CodeXml,
  PanelsTopLeft,
  Sigma,
  Quote,
  Table,
  List,
  AtSign,
  ListTree,
  SlidersHorizontal,
  Palette,
  Eye,
  AppWindow,
  SunMoon,
  Maximize2,
  Minimize2,
  Monitor,
  Tablet,
  Smartphone,
  Globe,
  RefreshCw,
  Play,
  Square,
  LockKeyhole,
  X,
  Plus,
  History,
  PanelRight,
  FileCode,
  NotebookPen,
  BookCopy,
  CopyPlus,
  Check,
  type LucideIcon,
} from 'lucide-react'
import { api, app, useStudio, labels, modes, previewRoutes } from './studio'
import { TextEditor, jump, insert, format, editAction, focusEditor } from './TextEditor'
import { titles } from '../shared/site-settings'
import { canCompose } from './Composer'
import {
  article,
  publicationFlags,
  ignoredDraftWarning,
  locked,
  pageURL,
  split,
  validate,
  type Opened,
} from '../shared/model'

function togglePreview() {
  if (app.writingFocus) {
    app.writingFocus = false
    app.showPreview = true
  } else app.showPreview = !app.showPreview
  app.update()
}
function toggleFocus() {
  app.toggleWritingFocus()
  focusEditor()
}
export function keyboard(e: KeyboardEvent) {
  if (
    !app.project ||
    e.altKey ||
    e.defaultPrevented ||
    app.sheet ||
    document.querySelector('dialog[open]') ||
    !(e.ctrlKey || e.metaKey)
  )
    return
  if (
    app.view === 'edit' &&
    !e.shiftKey &&
    ['f', 'h'].includes(e.key.toLowerCase()) &&
    (e.target as HTMLElement).closest('.cm-search')
  ) {
    e.preventDefault()
    editAction(e.key.toLowerCase() === 'f' ? 'find' : 'replace')
    return
  }
  if (e.shiftKey && e.key.toLowerCase() === 'j') {
    e.preventDefault()
    if (!e.repeat) void app.stickies()
    return
  }
  if (e.shiftKey && e.key.toLowerCase() === 'l') {
    e.preventDefault()
    app.show('idea')
    return
  }
  if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]:not(.cm-content)'))
    return
  const key = (e.shiftKey ? 'shift+' : '') + e.key.toLowerCase()
  const d = app.current
  const commands: Record<string, () => void> = {
    ',': () => app.show('layout'),
    'shift+t': () => {
      if (!e.repeat) void app.reopen()
    },
    k: () => app.show('palette'),
    p: () => app.show('palette'),
    n: () => {
      if (app.editable) app.newDoc()
    },
    'shift+f': () => app.go('search'),
    'shift+p': () => app.show('palette'),

    'shift+b': () => {
      app.side = !app.side
      app.update()
    },
    s: () => app.write(app.view !== 'edit'),
    'shift+s': () => app.write(true),
  }
  if (app.view === 'edit' && d) {
    const other = (off: number) =>
      app.open(app.tabs[(app.tabs.indexOf(d) + app.tabs.length + off) % app.tabs.length].path)
    Object.assign(commands, {
      w: () => app.close(d.id),
      'shift+e': togglePreview,
      'shift+enter': () => {
        if (!e.repeat) toggleFocus()
      },
      tab: () => other(1),
      'shift+tab': () => other(-1),
    })
    Object.assign(commands, {
      f: () => editAction('find'),
      h: () => editAction('replace'),
      'shift+h': () => app.go('history', 'current'),
    })
    if (app.editable) {
      Object.assign(commands, {
        z: () => editAction('undo'),
        y: () => editAction('redo'),
        'shift+z': () => editAction('redo'),
      })
      if (!app.raw)
        Object.assign(commands, {
          '/': () => app.show('tools'),
          b: () => format('粗體'),
          i: () => format('斜體'),
        })
    }
  }
  const action = commands[key]
  if (action) {
    e.preventDefault()
    e.stopPropagation()
    action()
  }
}
function SiteFrame({ link, width, revision }: { link: string; width: number; revision: string }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [bounds, measure] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = wrap.current!
    // Preserve the mounted Astro frame and scroll while focus mode hides the pane.
    const update = () => {
      if (el.clientWidth && el.clientHeight) measure({ w: el.clientWidth, h: el.clientHeight })
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    update()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const origin = new URL(link).origin
    function handoff(event: MessageEvent) {
      const frame = wrap.current?.querySelector('iframe')
      if (
        !frame ||
        frame !== document.activeElement ||
        event.source !== frame.contentWindow ||
        event.origin !== origin
      )
        return
      if (event.data === 'studio:previous-pane' || event.data === 'studio:next-pane')
        cyclePane(event.data === 'studio:previous-pane')
    }
    window.addEventListener('message', handoff)
    return () => window.removeEventListener('message', handoff)
  }, [link])
  const viewport = [1440, 768, 390, bounds.w][width]
  const factor = Math.min(1, bounds.w / Math.max(1, viewport))
  return (
    <div ref={wrap} className="siteViewport">
      {factor > 0 && (
        <iframe
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerPolicy="no-referrer"
          key={revision}
          className="site"
          title="本機 Astro 網站"
          src={link}
          onLoad={() => void api('siteAction', 'setup').catch(() => {})}
          style={{
            width: viewport,
            height: Math.ceil(bounds.h / factor),
            transform: 'scale(' + factor + ')',
            left: Math.max(0, (bounds.w - viewport * factor) / 2),
          }}
        />
      )}
    </div>
  )
}
function PagePreview({ doc, fiction }: { doc: Opened; fiction: boolean }) {
  const s = useStudio(),
    p = s.preview
  const width = p.width
  const target = p.failed ? s.locate(p.status) : undefined
  const routes = previewRoutes(doc)
  const { parts } = useBookParts(fiction ? doc.raw : undefined, 350)
  useLayoutEffect(() => {
    if (parts.length && p.chapter > parts.length) {
      p.chapter = 0
      s.update()
    }
  }, [parts, p])
  const omitted = s.excludedFromPreview(doc)
  const link = s.previewURL(doc, fiction)
  const pagePicker = useRef<HTMLSelectElement>(null)
  // Replace a disappearing keyboard target before the preview changes state.
  const retry = (e: React.MouseEvent) => {
    if (!e.detail) pagePicker.current?.focus()
    void s.runPreview()
  }
  const includeDraft = (e: React.MouseEvent) => {
    p.draft = true
    p.url = ''
    p.success = ''
    if (!e.detail) pagePicker.current?.focus()
    if (!p.auto) void s.runPreview()
    else {
      s.schedule()
      s.update()
    }
  }
  const toggleDraft = () => {
    p.draft = !p.draft
    p.success = ''
    p.url = ''
    s.schedule()
    s.update()
  }
  const choose = (mode: string) => {
    p.mode = mode
    s.update()
  }
  return (
    <div className="pane" id="preview">
      <div className="bar row wrap">
        <Eye />
        <select
          ref={pagePicker}
          aria-label="預覽頁面"
          className="plain"
          value={p.mode}
          onChange={(e) => choose(e.target.value)}
        >
          {Object.keys(routes).map((name) => (
            <option key={name} value={name}>{tr(name)}</option>
          ))}
        </select>
        <div className="grow" />
        {([Monitor, Tablet, Smartphone, Maximize2] as LucideIcon[]).map((Icon, i) => (
          <button
            key={i}
            className={width === i ? 'active' : ''}
            title={tr(['桌面', '平板', '手機', '符合欄寬'][i])}
            aria-pressed={width === i}
            onClick={() => {
              p.width = i
              s.update()
            }}
          >
            <Icon />
          </button>
        ))}
        {(s.detached || (p.url && !omitted)) && (
          <>
            {' '}
            <button
              title={s.detached ? '關閉獨立預覽' : '在獨立視窗預覽'}
              aria-pressed={s.detached}
              className={s.detached ? 'active' : ''}
              disabled={!s.detached && (!p.url || omitted || p.busy)}
              onClick={() => s.toggleReader()}
            >
              <AppWindow />
            </button>
          </>
        )}
        {p.auto && (
          <>
            {' '}
            <button
              title="停止預覽"
              disabled={!p.auto}
              onClick={(e) => {
                if (!e.detail) pagePicker.current?.focus()
                void s.stop()
              }}
            >
              <Square />
            </button>
          </>
        )}
      </div>
      {p.url && !omitted && (
        <>
          {' '}
          <div className="address row">
            <Globe />
            <span className="grow" title={link}>
              {link.replace(p.author, '')}
            </span>
            <small>{['1440 px', '768 px', '390 px', tr('自適應')][width]}</small>
            <button title="重新建置" disabled={!s.editable || p.busy || s.building} onClick={retry}>
              <RefreshCw />
            </button>
          </div>
        </>
      )}
      <div className="row wrap previewState">
        <select
          className="plain previewEngine"
          aria-label="預覽模式"
          title="完整模式建立 Pagefind 索引，寫作模式直接執行 Astro 開發伺服器"
          value={p.writing ? 'writing' : 'full'}
          disabled={s.building}
          onChange={(e) => {
            p.writing = e.target.value === 'writing'
            p.url = ''
            p.success = ''
            s.schedule()
            s.update()
          }}
        >
          <option value="full">完整預覽</option>
          <option value="writing">寫作預覽</option>
        </select>
        <label className="row">
          <input type="checkbox" checked={p.draft} onChange={toggleDraft} />
          含草稿
        </label>
        {fiction && p.mode === '全文' && (
          <select
            className="plain chapterPicker"
            aria-label="試讀章節"
            value={p.chapter}
            onChange={(e) => {
              p.chapter = Number(e.target.value)
              p.reader++
              s.update()
            }}
          >
            <option value={0}>小說封面</option>
            {parts.map((part, i) => (
              <option key={i} value={i + 1}>
                {i + 1} · {part.name}
              </option>
            ))}
          </select>
        )}
        {p.url && !omitted && (
          <button title="切換網站主題" onClick={() => api('siteAction', 'theme')}>
            <SunMoon />
          </button>
        )}
        {locked(doc.kind) && !!p.url && !omitted && (
          <>
            <button
              title="在本機直接閱讀原稿"
              aria-pressed={p.mode === '全文' && p.testReader !== doc.id}
              disabled={!!p.url && !p.author}
              onClick={() => {
                p.mode = '全文'
                p.testReader = ''
                p.reader++
                s.update()
              }}
            >
              作者預覽
            </button>
            <button
              aria-pressed={p.mode === '全文' && p.testReader === doc.id}
              title="開啟新的讀者解鎖畫面"
              onClick={() => {
                p.mode = '全文'
                p.testReader = doc.id
                p.reader++
                s.update()
              }}
            >
              讀者測試
            </button>
          </>
        )}
        <small role="status" className="grow" title={p.failed ? p.status : tr(p.status)}>
          {p.failed ? '更新失敗' : tr(p.status)}
        </small>
        {p.url && p.success && <small title="上次成功建置">{p.success}</small>}
      </div>
      {p.writing && !!p.url && (
        <small className="writingHint">寫作預覽略過搜尋索引。測試全站搜尋請切回完整預覽。</small>
      )}
      {p.failed && (
        <div className="warnBox" role="alert">
          {p.status}{' '}
          {target && (
            <button
              onClick={async () => {
                await s.open(target.path)
                s.raw = true
                s.update()
                requestAnimationFrame(() => jump(target.line))
              }}
            >
              前往問題位置 ↗
            </button>
          )}
          <button onClick={retry} disabled={p.busy}>
            重試
          </button>
        </div>
      )}
      {p.failed ? null : omitted ? (
        <div className="idle">
          <div className="cover">
            <small>LOCAL　/　ASTRO</small>
            <h2>這份草稿已從預覽排除</h2>
            <p>可查看首頁或其他公開頁面，或開啟「含草稿」讀取這篇原稿。</p>
            {s.editable && (
              <button className="outline" disabled={s.building} onClick={includeDraft}>
                含草稿並預覽
              </button>
            )}
          </div>
        </div>
      ) : p.url ? (
        <SiteFrame link={link} width={width} revision={p.revision + ':' + p.reader + ':' + link} />
      ) : (
        <div className="idle">
          <div className="cover">
            <small>LOCAL　/　ASTRO</small>
            {!s.editable ? (
              <>
                <h2>預覽需要執行專案程式</h2>
                <p>確認信任這份專案後，再開啟編輯權限。</p>
                <button className="outline" onClick={() => s.show('connect')}>
                  檢查工作區
                </button>
              </>
            ) : p.busy && !p.auto ? (
              <p>正在停止預覽…</p>
            ) : p.busy || (p.auto && p.status === '等待更新…') ? (
              <>
                <h2>正在準備{p.mode === '全文' ? '文章' : tr(p.mode)}預覽</h2>
                <p>可以繼續編輯，新的修改會自動更新到預覽。</p>
              </>
            ) : s.building ? (
              <p>正式建置完成後即可預覽。</p>
            ) : (
              <>
                <h2>{p.mode === '全文' ? '預覽目前內容' : '預覽 ' + tr(p.mode)}</h2>
                <p className={p.writing ? 'writingHint' : undefined}>
                  {p.writing
                    ? '寫作預覽適合邊寫邊看，略過搜尋索引。'
                    : '完整預覽會建立全站搜尋索引。只想看排版可切到「寫作預覽」。'}
                  <br />
                  包含未儲存的修改，只在本機顯示。
                </p>
                <button className="outline" onClick={retry}>
                  <Play />
                  啟動即時預覽
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
export function OpenTabs() {
  const s = useStudio(),
    doc = s.current
  async function closeTabs(ids: string[]) {
    for (const id of ids) {
      await s.close(id)
      if (s.tabs.some((t) => t.id === id)) break
    }
  }
  const tabStrip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = tabStrip.current
    if (!el) return
    const active = el.querySelector<HTMLElement>('.tabUnit.here')

    const reveal = () => {
      if (!active) return
      const left = active.offsetLeft,
        right = left + active.offsetWidth
      if (left < el.scrollLeft) el.scrollLeft = left
      else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth
    }
    const wheel = (e: WheelEvent) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.deltaX ||
        !e.deltaY ||
        el.scrollWidth <= el.clientWidth
      )
        return
      el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1)
      e.preventDefault()
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(el)
    if (active) observer.observe(active)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      el.removeEventListener('wheel', wheel)
    }
  }, [doc?.id, s.tabs.length, s.view])

  return (
    <div id="tabStrip" ref={tabStrip}>
      {s.tabs.map((t) => (
        <div
          key={t.id}
          onContextMenu={(ev) =>
            menuAt(ev, [
              ['關閉', () => s.close(t.id), 'Ctrl W'],
              ['重新開啟關閉的分頁', () => s.reopen(), 'Ctrl Shift T'],
              ['關閉其他分頁', () => closeTabs(s.tabs.filter((d) => d !== t).map((d) => d.id))],
              ['關閉右側', () => closeTabs(s.tabs.slice(s.tabs.indexOf(t) + 1).map((d) => d.id))],
              [
                '關閉已儲存分頁',
                () => closeTabs(s.tabs.filter((d) => !s.pending.includes(d)).map((d) => d.id)),
              ],
              ['全部關閉', () => closeTabs(s.tabs.map((d) => d.id))],
              ['複製檔案路徑', () => navigator.clipboard.writeText(t.path)],
            ])
          }
          onMouseDown={(e) => {
            if (e.button === 1) e.preventDefault()
          }}
          onAuxClick={(e) => {
            if (e.button === 1) {
              e.preventDefault()
              e.stopPropagation()
              void s.close(t.id)
            }
          }}
          className={'tabUnit ' + (doc?.id === t.id && s.view === 'edit' ? 'here' : '')}
        >
          <button
            title={t.path}
            onKeyDown={(e) => {
              if (!e.repeat && !imeKey(e.nativeEvent) && ['F2', 'Delete'].includes(e.key)) {
                e.preventDefault()
                void s.articleKey(t, e.key).catch(s.notice)
              }
            }}
            onClick={() => s.open(t.path)}
          >
            {s.pending.includes(t) ? '● ' : ''}
            {t.title}
          </button>
          <button onClick={() => s.close(t.id)} title="關閉分頁">
            <X />
          </button>
        </div>
      ))}
    </div>
  )
}
export function PageBack() {
  const s = useStudio()
  return (
    <button
      className="pageBack"
      title="上一頁 Alt+←"
      aria-label="上一頁"
      disabled={!s.trail.length}
      onClick={() => s.back()}
    >
      ←
    </button>
  )
}
export function Writer({ doc }: { doc: Opened }) {
  const s = useStudio()
  const [editing, titleEdit] = useState<string | null>(null)
  const board = doc.path === 'source/stickies/stickies.yml'
  const [portion, resize] = useState(board ? 60 : 49)
  const attr = board ? {} : s.fields
  const sitePage = doc.kind === 'data' || doc.kind === 'page'
  const companion = sitePage
    ? s.entries.find(
        (e) =>
          e.path !== doc.path &&
          ['data', 'page'].includes(e.kind) &&
          e.path.split('/')[1] === doc.path.split('/')[1],
      )
    : undefined
  const issue = useMemo(() => {
    if (board || !sitePage) return ''
    try {
      validate(doc.path, doc.kind, doc.raw)
      return ''
    } catch (e) {
      return (e as Error).message
    }
  }, [doc.path, doc.kind, doc.raw, sitePage])
  const isSource = doc.kind === 'code' || doc.kind === 'data'
  const isArticle = article(doc.kind)
  const visiblePreview = s.showPreview && !s.writingFocus
  let value = doc.raw
  if (!s.raw && !isSource) {
    try {
      value = split(doc.raw).body
    } catch {
      s.raw = true
    }
  }
  const bar: [LucideIcon, string, () => void][] = [
    [Undo2, '復原', () => editAction('undo')],
    [Redo2, '重做', () => editAction('redo')],
    [Plus, '插入區塊', () => s.show('tools')],
    [Boxes, '插入自訂區塊', () => s.block('container')],
    [AtSign, '引用文章', () => s.show('link')],
    [PanelsTopLeft, '嵌入 iframe', () => s.block('iframe')],
    [Heading, '標題', () => format('標題')],
    [Bold, '粗體', () => format('粗體')],
    [Italic, '斜體', () => format('斜體')],
    [Strikethrough, '刪除線', () => format('刪除線')],
    [Link, '連結', () => format('連結')],

    [CodeXml, '程式區塊', () => s.block('code')],
    [Code, '行內程式', () => format('行內程式')],
    [Sigma, '單行數學式', () => format('數學式')],
    [SquareSigma, '多行數學式', () => format('公式區塊')],
    [ListChecks, '勾選清單', () => format('任務')],
    [Quote, '引用', () => format('引用')],
    [Table, '表格', () => s.show('table')],
    [List, '清單', () => format('清單')],
  ]
  const tools = useToolOrder('editor', ['插入圖片', ...bar.map((r) => r[1])])
  const visible = bar.slice(0, s.raw ? 2 : bar.length)
  if (isArticle) visible.unshift([Image, '插入圖片', () => s.show('photo')])
  return (
    <>
      <section
        className="pane"
        id="editor"
        style={{ flex: visiblePreview ? '0 0 ' + portion + '%' : '1' }}
      >
        <div className="tabs">
          <PageBack />
          <OpenTabs />
          <button onClick={() => s.newDoc()} title="新增文章" disabled={!s.editable}>
            <Plus />
          </button>
          <button title="寫作版面 Ctrl+," aria-label="寫作版面" onClick={() => s.show('layout')}>
            <Palette />
          </button>
          <button
            title={s.writingFocus ? '退出專注寫作' : '專注寫作'}
            aria-label="專注寫作"
            aria-keyshortcuts={window.studio.mac ? 'Meta+Shift+Enter' : 'Control+Shift+Enter'}
            aria-pressed={s.writingFocus}
            className={s.writingFocus ? 'active' : ''}
            onClick={toggleFocus}
          >
            {s.writingFocus ? <Minimize2 /> : <Maximize2 />}
          </button>
          {s.detached && !visiblePreview && (
            <button className="active" title="關閉獨立預覽" onClick={() => s.toggleReader()}>
              <AppWindow />
            </button>
          )}
          <button
            title="顯示或收起預覽"
            aria-keyshortcuts={window.studio.mac ? 'Meta+Shift+E' : 'Control+Shift+E'}
            aria-pressed={visiblePreview}
            onClick={togglePreview}
          >
            <PanelRight />
          </button>
        </div>
        {board ? (
          <StickyBoard entry={doc} />
        ) : (
          <>
            <div className="row tools" onContextMenu={tools.menu}>
              {tools
                .arrange(visible, (r) => r[1])
                .map(([Icon, label, action]) => (
                  <button
                    key={label}
                    {...tools.drag(label)}
                    className={label === '插入圖片' ? 'quickPic' : ''}
                    disabled={!s.editable}
                    title={tr(label)}
                    onClick={action}
                  >
                    <Icon />
                    {label === '插入圖片' ? '插圖' : null}
                  </button>
                ))}
              <div className="grow" />
              {!isSource && (
                <button
                  title="切換 Markdown 原稿"
                  className={s.raw ? 'active' : ''}
                  onClick={() => {
                    s.raw = !s.raw
                    s.persist()
                  }}
                >
                  <FileCode />
                </button>
              )}
              {isArticle && (
                <button
                  title={
                    s.prefs.cards.some((c) => c.articleId === doc.id)
                      ? '前往計畫卡'
                      : doc.kind === 'post'
                        ? '建立修訂計畫'
                        : '加入寫作計畫'
                  }
                  onClick={() => s.planFor(doc)}
                >
                  <NotebookPen />
                </button>
              )}
              {isArticle &&
                s.editable &&
                (locked(doc.kind) ? (
                  <button
                    title="保留本機副本"
                    onClick={async () => {
                      await api('keepCopy', { path: doc.path, raw: doc.raw })
                      s.notice('已保留文字副本，可從「版本紀錄 → 本機副本」找回。圖片仍沿用原稿。')
                    }}
                  >
                    <CopyPlus />
                  </button>
                ) : (
                  <button title="複製成草稿" onClick={() => s.show('duplicate')}>
                    <CopyPlus />
                  </button>
                ))}
              {isArticle && !locked(doc.kind) && s.editable && (
                <button title="另存文章範本" onClick={() => s.show('captureTemplate')}>
                  <BookCopy />
                </button>
              )}
              <button title="歷程" onClick={() => s.go('history', 'current')}>
                <History />
              </button>
            </div>
            {isArticle && !s.raw && !s.writingFocus && s.prefs.layout.media && (
              <ClipStrip key={doc.path} doc={doc} body={value} />
            )}
            <div className={isSource ? 'edit' : 'edit proseDraft'}>
              {s.conflict.has(doc.id) && (
                <button className="warnBox" onClick={() => s.show('conflict')}>
                  檔案已變動，點此比較
                </button>
              )}
              {publicationFlags(doc.kind, attr).ignoredDraft && (
                <p className="warnBox" role="alert">
                  {ignoredDraftWarning} 請核對原稿中的 draft、published 欄位。
                </p>
              )}
              {editing !== null ? (
                <input
                  className="titleEdit"
                  aria-label="文章標題"
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  value={editing}
                  onChange={(e) => titleEdit(e.target.value)}
                  onBlur={() => {
                    if (editing.trim() && editing.trim() !== attr.title)
                      try {
                        s.attrs({ title: editing.trim() })
                      } catch (e) {
                        s.notice(e)
                      }
                    titleEdit(null)
                  }}
                  onKeyDown={(e) => {
                    if (imeKey(e.nativeEvent)) return
                    if (e.key === 'Enter') e.currentTarget.blur()
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      titleEdit(null)
                    }
                  }}
                />
              ) : (
                <h1
                  title={
                    String(attr.title || doc.title) + (isArticle && s.editable ? ' · 雙擊修改標題' : '')
                  }
                  onDoubleClick={() => {
                    if (isArticle && s.editable) titleEdit(String(attr.title || doc.title))
                  }}
                >
                  {String(attr.title || doc.title)}
                </h1>
              )}
              {issue && (
                <button
                  className="warnBox siteError"
                  type="button"
                  onClick={() => {
                    s.raw = true
                    s.update()
                    requestAnimationFrame(() => jump(Number(/^第 (\d+) 行/.exec(issue)?.[1] || 1)))
                  }}
                >
                  {issue} · 前往原稿修正
                </button>
              )}
              <div className="meta row">
                {isArticle && (
                  <button className="chip" title="修改本文分類" onClick={() => s.show('attributes')}>
                    {doc.kind === 'work' ? '作品設定' : doc.categories.join(' / ') || '選擇分類'}
                  </button>
                )}
                {doc.fragment && <span className="chip">{tr(modes[doc.fragment])}</span>}
                <span>{tr(labels[doc.kind])}</span>
                <div className="grow" />
                {isArticle && !locked(doc.kind) && !doc.error && (
                  <button title="作品配圖" aria-label="作品配圖" onClick={() => s.show('artwork')}>
                    <Image />
                  </button>
                )}
                {companion && (
                  <button
                    className="chip"
                    title={companion.path}
                    onClick={() => s.open(companion.path)}
                  >
                    {companion.kind === 'page' ? '頁首與內文' : companion.title}
                  </button>
                )}
                {doc.kind === 'code' && (
                  <button className="chip" onClick={() => s.go('files')}>
                    原始碼工作區
                  </button>
                )}
                {doc.kind !== 'data' && doc.kind !== 'code' && (
                  <>
                    <button className="chip" title="匯出 PDF" onClick={() => s.show('pdf')}>
                      PDF
                    </button>
                    <button title="大綱" onClick={() => s.show('outline')}>
                      <ListTree />
                    </button>
                  </>
                )}
                {canCompose(doc) && (
                  <button
                    title={Object.hasOwn(titles, doc.path) ? '調整網站設定' : '編排版面'}
                    className="active"
                    onClick={() => s.show('compose')}
                  >
                    {Object.hasOwn(titles, doc.path) ? '調整網站設定' : '編排版面'}
                  </button>
                )}
                {sitePage && !issue && (
                  <button title="編輯欄位" className="active" onClick={() => s.show('fields')}>
                    <SlidersHorizontal />
                    編輯欄位
                  </button>
                )}
                {isArticle && !locked(doc.kind) && (
                  <button
                    title={doc.kind === 'work' ? '文庫收錄與發表' : '收錄至文庫 · 選取文字可設為摘句'}
                    onClick={() => {
                      s.collectionFocus = {
                        slug: noteSlug(doc),
                        quote: pickedText()?.text.trim() || '',
                      }
                      s.go('collections')
                    }}
                  >
                    <BookMarked />
                  </button>
                )}
                {isArticle && (
                  <>
                    <button title="分類顯示與網址" onClick={() => s.go('categories')}>
                      分類管理
                    </button>
                    <button title="文章設定" onClick={() => s.show('attributes')}>
                      <SlidersHorizontal />
                    </button>
                  </>
                )}
              </div>
              <div className="rule" />
              <TextEditor
                site={s.project!.siteOrigin}
                doc={doc}
                value={value}
                change={(v, h) => s.type(v, h)}
                light={s.prefs.light}
                layout={s.prefs.layout}
                editable={s.editable}
                raw={s.raw}
                templates={s.templates}
                modules={s.modules}
                entries={s.entries}
                locatePicture={(name) => s.showAsset(doc.path, name)}
                openImages={() => s.show('photo')}
                openBlock={(which) => s.block(which)}
                images={async (files, active) =>
                  (
                    await s.images(
                      files,
                      doc.kind === 'page',
                      false,
                      () => s.current === doc && active(),
                    )
                  )
                    .map((n) => imageMarkdown(n, '圖片'))
                    .join('\n\n')
                }
              />
            </div>
            {!s.raw && s.prefs.layout.hints && (
              <small className="typingHint">
                / 插入工具　 @ 引用文章　 Ctrl+V 貼圖　 Ctrl+點擊開啟連結或定位圖片
              </small>
            )}
            <div className="row lower">
              <button onClick={() => s.show('compare')}>
                <NotebookPen />
                對照原稿
              </button>
              {doc.kind === 'private-page' && doc.slug.startsWith('stickies/') && (
                <>
                  <button onClick={() => s.stickies()}>返回便利貼</button>
                  <button disabled={!s.editable} onClick={() => void s.unlockSticky().catch(s.notice)}>
                    解除上鎖
                  </button>
                </>
              )}
              {['post', 'draft'].includes(doc.kind) && (
                <button
                  disabled={!s.editable}
                  title="設定這篇的閱讀密碼"
                  onClick={() => s.show('move', doc.kind === 'draft' ? 'locked-draft' : 'locked')}
                >
                  <LockKeyhole />
                  設定上鎖
                </button>
              )}
              {locked(doc.kind) && (
                <button onClick={() => s.show('password')}>
                  <LockKeyhole />
                  閱讀密碼
                </button>
              )}
              <div className="grow" />
              {isArticle && doc.kind !== 'private-page' && (
                <button
                  onClick={() => s.show('move', doc.kind === 'work' ? 'post' : undefined)}
                  disabled={!s.editable}
                >
                  <Check />
                  {doc.kind === 'draft' || doc.kind === 'locked-draft'
                    ? '發布草稿'
                    : doc.kind === 'work'
                      ? '獨立發表'
                      : '移動或改名'}
                </button>
              )}
              {isArticle && (
                <button onClick={() => s.show('attributes')}>
                  <SlidersHorizontal />
                  文章設定
                </button>
              )}
            </div>
          </>
        )}
      </section>
      {s.showPreview && (
        <>
          <div
            role="separator"
            className="resize"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="調整編輯區寬度"
            aria-valuemin={33}
            aria-valuemax={67}
            aria-valuenow={Math.round(portion)}
            onDoubleClick={() => resize(49)}
            onKeyDown={(e) => {
              const result: Record<string, number> = {
                Home: 33,
                End: 67,
                ArrowLeft: Math.max(33, portion - 2),
                ArrowRight: Math.min(67, portion + 2),
                Enter: 49,
              }
              if (Object.hasOwn(result, e.key)) {
                e.preventDefault()
                resize(result[e.key])
              }
            }}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
              const box = e.currentTarget.parentElement!.getBoundingClientRect()
              resize(Math.min(67, Math.max(33, ((e.clientX - box.left) * 100) / box.width)))
            }}
          />
          <PagePreview
            key={doc.id}
            doc={doc}
            fiction={Boolean(!locked(doc.kind) && s.project?.schema.includes('小說') && attr.novel)}
          />
        </>
      )}
    </>
  )
}
