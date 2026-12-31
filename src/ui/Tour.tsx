import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  Compass,
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  BookOpen,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  X,
  LocateFixed,
  Check,
  RotateCcw,
  Grid2X2,
} from 'lucide-react'
import { paths, type Lesson } from './TourPaths'
import { useStudio, app } from './studio'
import { imeKey } from './composition'
import './Tour.css'

export function openTour() {
  window.dispatchEvent(new Event('asterquire-tour'))
}
function chapter(title: string) {
  window.dispatchEvent(new CustomEvent('studio-help', { detail: title }))
}
const key = 'asterquire.learn.v1'
const lessons = paths.flatMap((p) => p.lessons)
type Progress = { last: string; read: string[] }
function initial(): Progress {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '{}')
    if (Array.isArray(v?.read))
      return {
        last: lessons.find((l) => l.id === v.last)?.id || '',
        read: lessons.filter((l) => v.read.includes(l.id)).map((l) => l.id),
      }
  } catch {}
  return { last: '', read: [] }
}
function visit(l: Lesson) {
  if (app.sheet || document.querySelector('dialog[open]') || !app.project) return
  if (l.view === 'edit') {
    const d = app.current
    if (d && ['draft', 'post', 'work', 'locked', 'locked-draft'].includes(d.kind)) {
      if (app.view !== 'edit') app.go('edit')
    } else if (app.view !== 'list') app.go('list')
  } else {
    const batch = l.filter === 'batch',
      filter = batch ? 'all' : l.filter || 'all'
    if (app.view !== l.view || app.filter !== filter || batch !== app.batchMode)
      app.go(l.view, filter, batch)
  }
}
import { tr } from './i18n'
function findTarget(step: Lesson, host: Element) {
  const pick = (selector: string) =>
    [...host.querySelectorAll<HTMLElement>(selector)].find(
      (e) => e.getClientRects().length && !e.closest('[inert]'),
    )
  const target =
    pick(step.selector) ??
    pick(
      step.selector.replace(
        /\[(title|aria-label)="([^"]+)"\]/g,
        (_, attr, name) => '[' + attr + '="' + CSS.escape(tr(name)) + '"]',
      ),
    )
  if (target) return target
  if (step.topic === '視覺化網站設計器')
    return (
      pick('[data-tour=designer]') || pick('.siteShortcuts button[title="src/lib/appearance.json"]')
    )
  return
}
export function Tour() {
  const s = useStudio()
  const [on, toggle] = useState(
    () => new URLSearchParams(location.search).get('tour') === '1' || location.hash === '#tour',
  )
  const [query, search] = useState('')
  const term = query.trim().toLowerCase()
  const matches = term
    ? lessons.filter((l) =>
        [l.name, l.body, l.topic, tr(l.name), tr(l.body), tr(l.topic)]
          .join(' ')
          .toLowerCase()
          .includes(term),
      )
    : []
  const [progress, setProgress] = useState(initial)
  const [active, setActive] = useState('')
  const [small, fold] = useState(false)
  const [left, flip] = useState(false)
  const [ask, confirm] = useState(false)
  const [host, setHost] = useState<HTMLElement>(document.body)
  const [anchor, attach] = useState<HTMLElement | null>(null)
  const [pinned, mark] = useState(false)
  const [spot, locate] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const connected = !!s.project
  const route = paths.find((p) => p.lessons.some((l) => l.id === active))
  const lesson = lessons.find((l) => l.id === active)
  const index = route?.lessons.findIndex((l) => l.id === active) ?? -1
  const last = lessons.find((l) => l.id === progress.last)
  const running = connected && on
  const reset = () => {
    setProgress({ last: '', read: [] })
    setActive('')
    search('')
    fold(false)
    confirm(false)
  }
  useEffect(() => {
    try {
      if (progress.read.length || progress.last) localStorage.setItem(key, JSON.stringify(progress))
      else localStorage.removeItem(key)
    } catch {}
  }, [progress])
  function stop() {
    search('')
    toggle(false)
    fold(false)
    confirm(false)
    setActive('')
    document.querySelector<HTMLElement>('[data-tour-launch]')?.focus({ preventScroll: true })
  }
  function routes() {
    search('')
    setActive('')
    confirm(false)
    fold(false)
  }
  function begin(l: Lesson, compact = false) {
    search('')
    setActive(l.id)
    setProgress((v) => ({ ...v, last: l.id }))
    visit(l)
    confirm(false)
    fold(compact)
    locate((n) => n + 1)
  }
  function next() {
    if (!lesson || !route) return
    const pending = route.lessons[index + 1]
    setProgress((v) => ({
      last: pending?.id || '',
      read: v.read.includes(lesson.id) ? v.read : [...v.read, lesson.id],
    }))
    if (pending) begin(pending, small)
    else routes()
  }
  function back() {
    if (route && index > 0) begin(route.lessons[index - 1], small)
    else routes()
  }
  useEffect(() => {
    function start() {
      toggle(true)
      fold(false)
      confirm(false)
      setActive('')
    }
    window.addEventListener('asterquire-tour', start)
    return () => window.removeEventListener('asterquire-tour', start)
  }, [])
  // A manual popover in the current sheet remains interactive without closing
  // forms or stealing trust, commit, save or publishing decisions.
  useLayoutEffect(() => {
    if (!on) return
    function detect() {
      // Follow Studio sheets even when a dialog opens after its first mount.
      // Leave blocking confirmations and the illustrated manual in front.
      const modal = document.querySelector<HTMLElement>(
        'dialog[aria-labelledby="studio-dialog-title"][open]',
      )
      setHost(modal ?? document.body)
      attach(document.getElementById('tourStart'))
    }
    detect()
    const observer = new MutationObserver(detect)
    const root = document.getElementById('root')!
    observer.observe(root, { childList: true })
    const dialogs = new MutationObserver(detect)
    dialogs.observe(root, { attributes: true, attributeFilter: ['open'], subtree: true })
    return () => {
      observer.disconnect()
      dialogs.disconnect()
    }
  }, [on, connected])
  useLayoutEffect(() => {
    const el = ref.current
    if (!running || !el) return
    if (host !== document.body && el.isConnected && !el.matches(':popover-open')) el.showPopover()
  }, [host, running])
  useLayoutEffect(() => {
    if (running) ref.current?.focus({ preventScroll: true })
  }, [running, active, small, spot])
  useEffect(() => {
    if (!running || !lesson || ask) {
      mark(false)
      return
    }
    let current: HTMLElement | undefined
    let frame = 0
    function update() {
      const el = findTarget(lesson!, host)
      if (el === current) return
      current?.removeAttribute('data-tour-active')
      current = el
      if (current) {
        current.setAttribute('data-tour-active', '')
        current.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
      mark(!!el)
    }
    update()
    mark(!!current)
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    })
    observer.observe(host, { subtree: true, childList: true })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      current?.removeAttribute('data-tour-active')
    }
  }, [running, lesson, spot, host, ask])
  useEffect(() => {
    if (!on) return
    function handle(e: KeyboardEvent) {
      if (
        imeKey(e) ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog.guideBox[open],.actionMenu')
      )
        return
      const inside = ref.current?.contains(e.target as Node)
      if (
        e.key === 'Escape' &&
        (inside ||
          !document.querySelector(
            'dialog[open],.cm-tooltip,input:focus,textarea:focus,[contenteditable]:focus',
          ))
      ) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (ask) confirm(false)
        else if (query) search('')
        else if (lesson && !small) fold(true)
        else stop()
      }
      if (inside && lesson && route && !ask && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (e.repeat) return
        if (e.key === 'ArrowLeft') back()
        if (e.key === 'ArrowRight') next()
      }
    }
    window.addEventListener('keydown', handle, true)
    return () => window.removeEventListener('keydown', handle, true)
  })
  if (!on) return null
  if (!connected)
    return anchor
      ? createPortal(
          <div className="tourStartCard">
            <div className="tourTop">
              <Compass />
              <b>引導模式 · 第一步</b>
              <button aria-label="關閉引導" onClick={stop}>
                <X />
              </button>
            </div>
            <p>
              {window.studio.practice
                ? '這裡是本機演練副本。自動檢查完成後，按「進入演練並試寫」開始。'
                : '選擇 Blog 專案資料夾，先按「檢查」。確認是你信任的專案後才勾選編輯權限，也可以先唯讀參觀。'}
              進入後有 {paths.length} 組互動教學。
            </p>
            <button onClick={() => chapter('開啟你的第一個工作區')}>
              <BookOpen />
              查看連接圖解
            </button>
          </div>,
          anchor,
        )
      : null

  return createPortal(
    <div
      ref={ref}
      role="region"
      aria-label="互動引導"
      tabIndex={-1}
      popover={host === document.body ? undefined : 'manual'}
      className={
        'tourPanel' + (left ? ' port' : '') + (small ? ' folded' : '') + (!lesson ? ' tourIndex' : '')
      }
    >
      <div className="tourSlide" inert={small} aria-hidden={small}>
        <div className="tourInner">
          <div className="tourTop">
            <Compass />
            <strong>{tr(route?.name || '引導模式')}</strong>
            {route && (
              <button onClick={routes} title="全部路線">
                <Grid2X2 />
              </button>
            )}
            <button
              title="重設引導進度"
              aria-label="重設引導進度"
              disabled={!progress.last && !progress.read.length}
              onClick={() => confirm(!ask)}
            >
              <RotateCcw />
            </button>
            <button onClick={() => flip((v) => !v)} title="切換引導位置">
              <ArrowLeftRight />
            </button>
            <button
              title="收起引導"
              onClick={() => {
                confirm(false)
                fold(true)
              }}
            >
              <ChevronsDown />
            </button>
            <button onClick={stop} title="結束引導" aria-label="結束引導">
              <X />
            </button>
          </div>
          {lesson && route ? (
            <>
              <div className="tourTrack">
                {route.lessons.map((l, i) => (
                  <button
                    key={l.id}
                    aria-current={l === lesson ? 'step' : undefined}
                    className={progress.read.includes(l.id) ? 'read' : ''}
                    title={'跳到第 ' + (i + 1) + ' 步 · ' + tr(l.name)}
                    onClick={() => begin(l)}
                  />
                ))}
              </div>
              <div aria-live="polite">
                <small>
                  {index + 1} / {route.lessons.length}　·　
                  {pinned
                    ? '已標出位置'
                    : host !== document.body && !host.querySelector('.designRoom')
                      ? '請完成或取消目前表單再定位'
                      : lesson.view === 'edit'
                        ? '請先開啟文章或草稿'
                        : lesson.topic === '視覺化網站設計器'
                          ? '請先在網站設定開啟設計器'
                          : '前往對應頁面或查看圖解'}
                </small>
                <h3>{tr(lesson.name)}</h3>
                <p>{tr(lesson.body)}</p>
              </div>
              <div className="tourActions">
                <button onClick={() => begin(lesson)}>
                  <LocateFixed />
                  帶我定位
                </button>
                <button onClick={() => chapter(lesson.topic)}>
                  <BookOpen />
                  查看圖解
                </button>
              </div>
            </>
          ) : (
            <>
              <h3>{progress.read.length === lessons.length ? '走完了所有路線' : '從哪裡開始？'}</h3>
              <p>
                {s.editable
                  ? window.studio.practice
                    ? '目前在練習副本，可以放心試寫。'
                    : '引導會切換工作頁，不會代你修改內容。'
                  : '目前為唯讀，可按頂部「開啟編輯」重新連接。'}
                按「下一步」記錄進度，操作時可以收起面板。
              </p>
              <input
                className="tourFind"
                type="search"
                aria-label="搜尋引導步驟"
                placeholder="想學什麼？試試「版型」或「系列」"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (!imeKey(e.nativeEvent) && e.key === 'Enter' && matches.length) {
                    e.preventDefault()
                    begin(matches[0])
                  }
                }}
              />
              {term ? (
                <div className="tourHits">
                  {matches.length ? (
                    matches.map((l) => (
                      <button key={l.id} onClick={() => begin(l)}>
                        <span>{tr(l.name)}</span>
                        <small>{tr(paths.find((p) => p.lessons.includes(l))?.name || '')}</small>
                      </button>
                    ))
                  ) : (
                    <button onClick={() => chapter(query)}>在完整手冊搜尋「{query}」</button>
                  )}
                </div>
              ) : (
                <>
                  {last && (
                    <button className="tourContinue" onClick={() => begin(last)}>
                      繼續 · {tr(last.name)}
                      <ChevronRight />
                    </button>
                  )}
                  <div className="tourPaths">
                    {paths.map((path) => {
                      const n = path.lessons.filter((l) => progress.read.includes(l.id)).length
                      const step =
                        path.lessons.find((l) => !progress.read.includes(l.id)) || path.lessons[0]
                      return (
                        <button key={path.name} onClick={() => begin(step)}>
                          <path.icon />
                          <strong>{tr(path.name)}</strong>
                          <small>
                            {n === path.lessons.length ? <Check /> : n + '/' + path.lessons.length}
                          </small>
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className="tourBottom">
        {ask ? (
          <>
            <button onClick={() => confirm(false)}>取消</button>
            <button onClick={reset}>
              <RotateCcw />
              確定清除引導進度
            </button>
          </>
        ) : lesson && route ? (
          <>
            <button onClick={back}>
              <ArrowLeft />
              {index ? '上一步' : '路線'}
            </button>
            {small && (
              <button
                title={'展開引導 · ' + tr(lesson.name)}
                aria-label="繼續引導"
                className="tourOpen"
                onClick={() => fold(false)}
              >
                <ChevronsUp />
                <span aria-live="polite">
                  {index + 1}/{route.lessons.length} · 展開
                </span>
              </button>
            )}
            <button className="primary" onClick={next}>
              {index === route.lessons.length - 1 ? '完成路線' : '下一步'}
              <ArrowRight />
            </button>
          </>
        ) : small ? (
          <>
            <button className="tourOpen" onClick={() => fold(false)}>
              <ChevronsUp />
              繼續引導 · 全部路線
            </button>
            <small>
              {progress.read.length} / {lessons.length} 步
            </small>
          </>
        ) : (
          <>
            <button disabled={!progress.last && !progress.read.length} onClick={() => confirm(true)}>
              重設進度 · {progress.read.length} / {lessons.length} 步
            </button>
            <button onClick={() => chapter('引導模式')}>
              <BookOpen />
              完整手冊
            </button>
          </>
        )}
      </div>
    </div>,
    host,
  )
}
