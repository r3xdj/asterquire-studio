import { isEnglish, tr } from './i18n'
import manualEn from './i18n/handbook.en.json'
import { imeKey } from './composition'
import { api } from './studio'
import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { openTour } from './Tour'
import './manual.css'
type Chapter = { title: string; id: string; level: string; html: string; search: string }
declare const __STUDIO_MANUAL__: Chapter[]
const sections = __STUDIO_MANUAL__.map((c) => {
  const translated = manualEn[c.title as keyof typeof manualEn]
  const figures: string[] = []
  const details = c.html.replace(/<button class="guideFigure"[^>]*>[\s\S]*?<\/button>/g, (figure) => {
    figures.push(figure.replace('點圖放大　⤢', 'Enlarge image　⤢'))
    return ''
  })
  const enHtml =
    figures.join('') +
    '<details><summary>Full instructions in Traditional Chinese</summary><div lang="zh-TW">' +
    details +
    '</div></details>'
  return {
    ...c,
    enHtml,
    enTitle: translated?.[0] || c.title,
    summary: translated?.[1] || '',
    search: [c.search, ...(translated || [])].join(' ').toLowerCase(),
  }
})
const chapterTitle = (c: (typeof sections)[number]) => (isEnglish() ? c.enTitle : c.title)
export function openGuide() {
  window.dispatchEvent(new Event('studio-help'))
}
export function Manual() {
  const box = useRef<HTMLDialogElement>(null),
    body = useRef<HTMLElement>(null),
    input = useRef<HTMLInputElement>(null)
  const viewer = useRef<HTMLDialogElement>(null)
  const [picture, selectPicture] = useState<{ src: string; alt: string }>()
  const [zoom, enlarge] = useState(false)
  useEffect(() => {
    if (picture) viewer.current?.showModal()
  }, [picture])
  const [active, set] = useState(0)
  const [q, search] = useState('')
  const [previous, steps] = useState<number[]>([])
  const [visible, toggle] = useState(false)
  const chapter = sections[active]
  const query = q.trim().toLowerCase()
  const matches = sections
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !query || c.title.toLowerCase().includes(query) || c.search.includes(query))
  if (query)
    matches.sort(
      (a, b) =>
        Number(chapterTitle(b.c).toLowerCase().includes(query)) -
        Number(chapterTitle(a.c).toLowerCase().includes(query)),
    )
  const position = matches.findIndex((m) => m.i === active)
  const turn = useRef<(step: number) => void>(() => {})
  turn.current = (step) => {
    const next = matches[position + step]
    if (next) visit(next.i)
  }
  useEffect(() => {
    if (visible)
      box.current?.querySelector('.guideList [aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [active, visible, query])
  function visit(i: number, back = false) {
    if (i < 0 || !sections[i]) return
    if (i !== active) steps(back ? previous.slice(0, -1) : [...previous.slice(-30), active])
    set(i)
    body.current?.scrollTo(0, 0)
  }
  useEffect(() => {
    // Native modal stacking keeps the underlying form inert and restores its focus.
    const show = (e?: Event) => {
      if (e instanceof CustomEvent && typeof e.detail === 'string') {
        const i = sections.findIndex((s) => s.title === e.detail)
        search(i < 0 ? e.detail : '')
        set(i < 0 ? 0 : i)
        steps([])
        body.current?.scrollTo(0, 0)
      }
      toggle(true)
    }
    const onKey = (e: KeyboardEvent) => {
      if (imeKey(e)) return
      if (viewer.current?.open) {
        if (e.key === 'Escape' || e.key === 'F1') {
          e.preventDefault()
          if (!e.repeat) viewer.current.close()
        }
        e.stopImmediatePropagation()
        return
      }
      if (e.key === 'F1' && !e.repeat) {
        e.preventDefault()
        if (box.current?.open) box.current.close()
        else show()
      }
      if (!box.current?.open) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        input.current?.select()
      }
      if (e.key === 'Escape' && input.current?.value) {
        e.preventDefault()
        search('')
      }
      if (
        e.target !== input.current &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        ['ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault()
        turn.current(e.key === 'ArrowRight' ? 1 : -1)
      }
      if (e.key === 'Enter' && e.target === input.current) return
      e.stopImmediatePropagation()
    }
    window.addEventListener('studio-help', show)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('studio-help', show)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
  useEffect(() => {
    if (visible) {
      box.current?.showModal()
      input.current?.focus()
    }
  }, [visible])
  if (!visible) return null
  return (
    <dialog
      className="guideBox"
      aria-label="Asterquire 使用手冊"
      ref={box}
      onClose={(event) => {
        if (event.target !== event.currentTarget) return
        toggle(false)
        search('')
      }}
    >
      <div className="guideHead">
        <BookOpen />
        <strong>使用手冊</strong>
        <span className="mut">離線版 · F1</span>
        <button
          type="button"
          onClick={() => {
            box.current?.close()
            openTour()
          }}
        >
          啟動引導模式
        </button>
        <div className="grow" />
        <div className="guidePager">
          <button
            aria-label="上一頁"
            title="上一頁 ←"
            disabled={position <= 0}
            onClick={() => turn.current(-1)}
          >
            <ChevronLeft />
          </button>
          <span role="status">
            {position < 0 ? '—' : position + 1} / {matches.length}
            {query ? ' 筆' : ' 頁'}
          </span>
          <button
            aria-label="下一頁"
            title="下一頁 →"
            disabled={position + 1 >= matches.length}
            onClick={() => turn.current(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <button
          title="返回上次閱讀的主題"
          disabled={!previous.length}
          onClick={() => visit(previous.at(-1) ?? 0, true)}
        >
          <ChevronLeft />
          上一節
        </button>
        <button
          onClick={() => {
            search('')
            visit(0)
          }}
        >
          目錄
        </button>
        <button title="關閉手冊" onClick={() => box.current?.close()}>
          <X />
        </button>
      </div>
      <div className="guideMain">
        <div className="guideNav">
          <input
            type="search"
            ref={input}
            aria-label="搜尋手冊"
            placeholder="試試「配對」或「封面」"
            value={q}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !imeKey(e.nativeEvent) && matches.length) visit(matches[0].i)
            }}
          />
          <div className="guideList">
            {matches.map(({ c, i }) => (
              <button
                key={i}
                onClick={() => visit(i)}
                className={c.level}
                aria-current={active === i ? 'page' : undefined}
              >
                {chapterTitle(c)}
              </button>
            ))}
            {!matches.length && <p>沒有找到。可以試試更短的關鍵字。</p>}
          </div>
        </div>
        <article ref={body} className="guideText">
          <h2>{chapterTitle(chapter)}</h2>
          {isEnglish() && chapter.summary && <p>{chapter.summary}</p>}
          <div
            onClick={(e) => {
              const target = e.target as HTMLElement
              const img = target.closest('.guideFigure')?.querySelector('img')
              if (img) {
                selectPicture({ src: img.src, alt: img.alt })
                return
              }
              const a = target.closest('a')
              if (!a) return
              e.preventDefault()
              const href = a.getAttribute('href') || ''
              if (href.startsWith('#')) {
                search('')
                const id = decodeURIComponent(href.slice(1))
                visit(sections.findIndex((c) => c.id === id))
              } else if (/^https:\/\//i.test(href))
                void api('browse', href).catch(() => {
                  a.title = tr('無法開啟網址')
                })
            }}
            dangerouslySetInnerHTML={{
              __html: isEnglish() && chapter.summary ? chapter.enHtml : chapter.html,
            }}
          />
          {position + 1 < matches.length && (
            <button className="guideNext" onClick={() => turn.current(1)}>
              下一節　{chapterTitle(matches[position + 1].c)} →
            </button>
          )}
        </article>
      </div>
      <dialog
        className="guideViewer"
        ref={viewer}
        aria-label="手冊大圖"
        onClose={(event) => {
          event.stopPropagation()
          selectPicture(undefined)
          enlarge(false)
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) viewer.current?.close()
        }}
      >
        {picture && (
          <>
            <div className="guideHead">
              <span className="grow">{picture.alt}</span>
              <button onClick={() => enlarge(!zoom)}>{zoom ? '符合視窗' : '原始尺寸'}</button>
              <button onClick={() => viewer.current?.close()}>關閉大圖</button>
            </div>
            <div className={zoom ? 'guideCanvas original' : 'guideCanvas'}>
              <img src={picture.src} alt={picture.alt} onClick={() => enlarge(!zoom)} />
            </div>
          </>
        )}
      </dialog>
    </dialog>
  )
}
