import { tr } from './i18n'
import { imeKey } from './composition'
import React, { useEffect, useRef, useState } from 'react'
import { app, useStudio } from './studio'
import { article, type Entry } from '../shared/model'
import { ChevronRight, FileText, FolderOpen } from 'lucide-react'

type Action = [string, () => unknown, string?]
export function menuAt(ev: React.MouseEvent, actions: (Action | false | undefined)[]) {
  ev.preventDefault()
  ev.stopPropagation()
  document.querySelector<HTMLElement>('.actionMenu')?.dispatchEvent(new Event('dismiss'))
  const host = ev.currentTarget as HTMLElement
  const anchor = host.matches('button,[tabindex]')
    ? host
    : host.querySelector<HTMLElement>('button') || host
  const el = document.createElement('div')
  el.className = 'actionMenu'
  el.setAttribute('role', 'menu')
  const close = () => {
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('keydown', key, true)
    window.removeEventListener('blur', close)
    window.removeEventListener('resize', close)
    el.remove()
  }
  const outside = (e: PointerEvent) => {
    if (!el.contains(e.target as Node)) close()
  }
  const key = (e: KeyboardEvent) => {
    if (!['Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'].includes(e.key)) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.key === 'Escape' || e.key === 'Tab') {
      close()
      anchor.focus()
      return
    }
    const buttons = [...el.querySelectorAll('button')]
    const n = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? buttons.length - 1
          : (n + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
    ]?.focus()
  }
  el.addEventListener('dismiss', close)
  for (const a of actions) {
    if (!a) continue
    const [name, run, k] = a
    const b = document.createElement('button')
    b.type = 'button'
    b.role = 'menuitem'
    b.textContent = tr(name)
    if (k) {
      const key = document.createElement('kbd')
      key.textContent = k
      b.appendChild(key)
    }
    b.onclick = () => {
      close()
      anchor.focus({ preventScroll: true })
      Promise.resolve().then(run).catch(app.notice)
    }
    el.appendChild(b)
  }
  ;(anchor.closest('dialog') || document.body).appendChild(el)
  const r = anchor.getBoundingClientRect()
  el.style.left = Math.max(4, Math.min(ev.clientX || r.left, innerWidth - el.offsetWidth - 8)) + 'px'
  el.style.top = Math.max(4, Math.min(ev.clientY || r.bottom, innerHeight - el.offsetHeight - 8)) + 'px'
  el.querySelector('button')?.focus()
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('keydown', key, true)
  window.addEventListener('blur', close)
  window.addEventListener('resize', close)
}
export function docMenu(ev: React.MouseEvent, d: Entry, recent = false) {
  app.selected = d.id
  app.update()
  const edit = app.editable && article(d.kind) && d.kind !== 'private-page'
  menuAt(ev, [
    ['開啟', () => app.open(d.path), 'Enter'],
    edit &&
      d.kind !== 'work' && [app.pinned(d) ? '取消首頁釘選' : '釘選至首頁', () => app.togglePin(d)],
    edit && ['重新命名', () => app.articleKey(d, 'F2'), 'F2'],
    edit && [
      '文章設定',
      async () => {
        await app.open(d.path, 'attributes')
      },
    ],
    [
      '版本紀錄',
      async () => {
        await app.open(d.path)
        app.go('history', 'current')
      },
    ],
    ['複製路徑', () => navigator.clipboard.writeText(d.path)],
    recent && ['從最近開啟移除', () => app.forgetRecent(d.id)],
    recent && ['清空最近開啟', () => app.forgetRecent()],
    edit && ['移至回收桶', () => app.articleKey(d, 'Delete'), 'Del'],
  ])
}
export function useMemory<T>(key: string, initial: T) {
  const s = useStudio()
  const [value, set] = useState<T>(() => (s.pageState.has(key) ? (s.pageState.get(key) as T) : initial))
  return [
    value,
    (next: React.SetStateAction<T>) => {
      const previous = s.pageState.has(key) ? (s.pageState.get(key) as T) : value
      const v = typeof next === 'function' ? (next as (t: T) => T)(previous) : next
      s.pageState.set(key, v)
      set(v)
    },
  ] as const
}
export function ArticleTree({
  entries,
  choose,
  id,
  side = false,
  shared,
  selected,
}: {
  entries: Entry[]
  choose: (d: Entry) => void
  id: string
  side?: boolean
  shared?: { q: string; by: string }
  selected?: string
}) {
  const s = useStudio()
  const [localGroup, group] = useMemory(id + 'group', '分類')
  const [localQuery, query] = useMemory(id + 'query', '')
  const q = shared?.q ?? localQuery,
    by = shared?.by ?? localGroup
  const rows = entries.filter((d) =>
    (d.title + ' ' + d.slug + ' ' + d.categories.join('/'))
      .toLowerCase()
      .includes(q.toLowerCase().trim()),
  )
  function tree(items: Entry[], prefix: string[], depth: number): React.ReactNode {
    const folders = new Map<string, Entry[]>(),
      leaves: Entry[] = []
    for (const item of items) {
      const key = (
        by === '日期'
          ? item.date
            ? item.date.slice(0, 7).split('-')
            : ['未定日期']
          : item.categories.length
            ? item.categories
            : ['未分類']
      )[depth]
      if (!key) leaves.push(item)
      else {
        if (!folders.has(key)) folders.set(key, [])
        folders.get(key)!.push(item)
      }
    }
    return (
      <>
        {[...folders]
          .sort(([a], [b]) => (by === '日期' ? b.localeCompare(a) : a.localeCompare(b, 'zh-Hant')))
          .map(([name, list]) => {
            const path = [...prefix, name],
              key = id + by + JSON.stringify(path)
            return (
              <details
                key={key}
                open={!!q || !!s.pageState.get(key)}
                onToggle={(e) => {
                  if (!q) s.pageState.set(key, e.currentTarget.open)
                }}
              >
                <summary>
                  <FolderOpen size={14} /> {name} <small>{list.length}</small>
                </summary>
                <div>{tree(list, path, depth + 1)}</div>
              </details>
            )
          })}
        {leaves.map((d) => (
          <button
            key={d.id}
            type="button"
            title={d.path}
            className={(side ? s.selected : selected) === d.id ? 'active' : ''}
            onContextMenu={side ? (e) => docMenu(e, d) : undefined}
            onClick={(ev) => {
              if (side) {
                s.selected = d.id
                s.update()
                if (ev.ctrlKey || ev.metaKey) return
              }
              choose(d)
            }}
            onKeyDown={(e) => {
              if (!side) return
              if (e.key === 'Enter') {
                e.preventDefault()
                choose(d)
              }
              if (e.key === 'Escape') {
                s.selected = ''
                s.update()
              }
              if (!e.repeat && ['F2', 'Delete'].includes(e.key)) {
                e.preventDefault()
                void s.articleKey(d, e.key).catch(s.notice)
              }
            }}
          >
            {s.pinned(d) ? <span aria-label="首頁釘選">◆</span> : <FileText size={14} />}
            <span>{d.title}</span>
          </button>
        ))}
      </>
    )
  }
  return (
    <div className="docTree">
      {!shared && (
        <div className="row">
          <input
            type="search"
            placeholder="找文章或分類"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          <select aria-label="分組方式" value={by} onChange={(e) => group(e.target.value)}>
            <option value="分類">分類</option>
            <option value="日期">日期</option>
          </select>
        </div>
      )}
      {tree(rows, [], 0)}
      {!rows.length && <small>沒有符合的文章</small>}
    </div>
  )
}
export function TreePicker({
  entries,
  choose,
  id,
  label,
}: {
  entries: Entry[]
  choose: (d: Entry) => void
  id: string
  label: string
}) {
  const [open, toggle] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) toggle(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !imeKey(e)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        toggle(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', esc, true)
    }
  }, [open])
  return (
    <div className="treePick" ref={ref}>
      <button type="button" aria-expanded={open} onClick={() => toggle(!open)}>
        <ChevronRight size={14} />
        {label}
      </button>
      {open && (
        <div className="pickPop">
          <ArticleTree
            entries={entries}
            id={id}
            choose={(d) => {
              toggle(false)
              choose(d)
            }}
          />
        </div>
      )}
    </div>
  )
}
export function ResizeSide() {
  const s = useStudio()
  const set = (width: number) => {
    s.prefs.sideWidth = Math.round(Math.min(520, Math.max(210, width)))
    s.update()
  }
  return (
    <div
      className="sideGrip"
      role="separator"
      aria-label="調整側邊欄寬度"
      tabIndex={0}
      aria-orientation="vertical"
      aria-valuemin={210}
      aria-valuemax={520}
      aria-valuenow={s.prefs.sideWidth || 270}
      onDoubleClick={() => {
        delete s.prefs.sideWidth
        s.persist()
      }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          set(e.clientX - (document.querySelector('aside')?.getBoundingClientRect().left || 0))
      }}
      onLostPointerCapture={() => s.persist()}
      onKeyDown={(e) => {
        if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
          e.preventDefault()
          set(
            (s.prefs.sideWidth ||
              document.querySelector('aside')?.getBoundingClientRect().width ||
              270) + (e.key === 'ArrowRight' ? 12 : -12),
          )
          s.persist()
        }
      }}
    />
  )
}
