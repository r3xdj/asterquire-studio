import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import { ArrowUp, ArrowDown, GripVertical, Plus, Link2, Trash2, RotateCcw } from 'lucide-react'
import { api, useStudio } from './studio'
import { tr } from './i18n'
import { menuAt } from './Desk'
import { imeKey } from './composition'
import { pageURL } from '../shared/model'
import { pageNames, type Appearance } from '../shared/appearance-schema'
import { custom } from '../shared/site-settings'
import { navKey, validNavigationUrl } from '../shared/composer'
import './site-tools.css'

type Props = {
  items: string[][]
  initial: string[][]
  extra: boolean
  change: (next: string[][]) => void
}
const builtins = Object.keys(pageNames).map((k) => '/' + k + '/')
function labelFor(path: string) {
  const parts = path.replace(/\/$/, '').split('/')
  const last = parts.at(-1) || ''
  try {
    return decodeURIComponent(last).replace(/[-_]/g, ' ')
  } catch {
    return last
  }
}
export function NavigationEditor({ items, initial, extra, change }: Props) {
  const studio = useStudio()
  const [pages, setPages] = useState<Appearance['pages']>([])
  const [query, search] = useState('')
  const [selected, select] = useState(0)
  const [drag, setDrag] = useState(-1)
  const [hover, setHover] = useState(-1)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    if (extra && studio.entries.some((e) => e.path === custom)) {
      const tab = studio.tabs.find((t) => t.path === custom)
      void (tab ? Promise.resolve(tab) : api('read', custom))
        .then((doc) => {
          const loaded = JSON.parse(doc.raw)
          if (live && Array.isArray(loaded.pages))
            setPages(
              loaded.pages.filter(
                (p: Appearance['pages'][number]) =>
                  p && Object.hasOwn(pageNames, p.id) && typeof (p.label ?? '') === 'string',
              ),
            )
        })
        .catch(() => {})
    }
    return () => {
      live = false
    }
  }, [studio, extra])
  const enabled = pages
    .filter((p) => p.enabled && p.nav)
    .map((p) => [
      p.id === 'articles' ? '/#articles' : '/' + p.id + '/',
      p.label?.trim() || pageNames[p.id],
    ])
  const used = new Set([...enabled, ...items].map(([url]) => navKey(url)))
  const options = studio.entries
    .flatMap((e) => {
      if (e.kind === 'post' && !e.error && !e.unpublished)
        return [{ type: '文章', url: pageURL(e), label: e.title }]
      if (e.kind !== 'code') return []
      if (/^src\/pages\/(?!404\.astro|500\.astro)[^\[\]]+\.astro$/.test(e.path)) {
        const url = pageURL(e)
        if (url === '/' || builtins.includes(url)) return []
        return [{ type: '獨立頁', url, label: labelFor(url) }]
      }
      if (/^source\/public\/.+\/index\.html$/.test(e.path)) {
        const url = pageURL(e)
        return [{ type: '網站包', url, label: labelFor(url) }]
      }
      return []
    })
    .sort((a, b) => (a.type === '文章' ? 1 : 0) - (b.type === '文章' ? 1 : 0))
  const choices = [...new Map(options.map((item) => [item.url, item])).values()].filter((o) =>
    [o.type, o.url, o.label].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const waiting = useRef(-1)
  const focus = (i: number, key = 'button') => {
    select(i)
    const el = panel.current
      ?.querySelectorAll<HTMLElement>('.navRow')
      [i]?.querySelector<HTMLElement>(key)
    el?.focus()
    if (el instanceof HTMLInputElement) el.select()
  }
  useLayoutEffect(() => {
    if (waiting.current < 0) return
    focus(waiting.current, 'input')
    waiting.current = -1
  }, [items])
  const add = (url = '', text = '') => {
    change([...items, [url, text]])
    waiting.current = items.length
  }
  function move(i: number, to: number) {
    if (i === to || to < 0 || i < 0 || i >= items.length || to >= items.length) return
    const next = items.slice()
    next.splice(to, 0, ...next.splice(i, 1))
    change(next)
    focus(to)
  }
  function remove(i: number) {
    change(items.filter((_, j) => j !== i))
    focus(Math.max(0, Math.min(i, items.length - 2)))
  }
  const clear = () => {
    setDrag(-1)
    setHover(-1)
  }
  const [all, expand] = useState(false)
  return (
    <div className="siteNavEditor" ref={panel}>
      <div className="row wrap">
        <h3 className="grow">{tr(extra ? '額外導覽連結' : '主要導覽與順序')}</h3>
        <button
          type="button"
          disabled={JSON.stringify(items) === JSON.stringify(initial)}
          onClick={() => {
            change(initial)
            select(0)
          }}
        >
          <RotateCcw />
          重設表單
        </button>
      </div>
      <p>
        {extra
          ? '新連結會接在內建頁之後。前段的名稱與順序可在「主題設計與功能 → 頁面」調整。'
          : '拖曳排序，或選取握把按 Alt + ↑ ↓。頁尾連結另外維護。'}
      </p>
      <div className="navMock" aria-label="導覽預覽">
        {enabled.map(([path, label]) => (
          <span key={path} title={path}>
            {label}
          </span>
        ))}
        {items.map(([url, text], i) => (
          <button
            key={i}
            type="button"
            title={url}
            aria-pressed={i === selected}
            onClick={() => focus(i, 'input')}
          >
            {text.trim() || '未命名'}
          </button>
        ))}
        <button type="button" title="加入自訂連結" onClick={() => add()}>
          <Plus />
        </button>
      </div>
      <div className="row wrap navTools">
        <input
          type="search"
          aria-label="搜尋可加入的頁面"
          placeholder="搜尋獨立頁、網站包或已發布文章…"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            expand(false)
          }}
        />
        <button type="button" className="outline" onClick={() => add()}>
          <Link2 />
          自訂連結
        </button>
      </div>
      <div className="navChoices">
        {(all ? choices : choices.slice(0, 6)).map(({ type, url, label }) => {
          const added = used.has(navKey(url))
          return (
            <button
              key={url}
              type="button"
              title={url}
              disabled={added}
              onClick={() => add(url, label)}
            >
              <small>{added ? '已加入' : type}</small>
              <span>{label}</span>
              {!added && <Plus />}
            </button>
          )
        })}
        {!choices.length && <small>沒有符合的項目。也能按「自訂連結」直接輸入網址。</small>}
      </div>
      {choices.length > 6 && (
        <button type="button" className="navMore" onClick={() => expand(!all)}>
          {all ? '收起' : '查看全部 ' + choices.length + ' 個來源'}
        </button>
      )}
      <p className="mut">共 {items.length} 個連結 · 拖曳握把排序，也能按右鍵、F2 或 Delete。</p>
      {items.map(([url, name], i) => {
        const update = (value: string[]) => change(items.map((item, j) => (i === j ? value : item)))
        const duplicate = items.some(([link], j) => i !== j && navKey(link) === navKey(url))
        const builtin = enabled.find(([path]) => navKey(path) === navKey(url))
        const issue = !url
          ? '請填寫站內路徑或網址。'
          : !validNavigationUrl(url)
            ? '請用 / 開頭的站內路徑、# 錨點或完整 HTTP(S) 網址。'
            : duplicate
              ? '已加入相同網址。'
              : !name.trim()
                ? '請輸入顯示名稱。'
                : builtin
                  ? '與內建「' + builtin[1] + '」指向同一頁，請確認是否保留。'
                  : ''
        return (
          <div
            key={i}
            className="navRow"
            data-select={i === selected}
            data-drop={
              hover === i && drag >= 0 && drag !== i ? (drag < i ? 'after' : 'before') : undefined
            }
            onFocus={() => select(i)}
            onDragOver={(e) => {
              if (drag !== -1) {
                e.preventDefault()
                setHover(i)
                e.dataTransfer.dropEffect = 'move'
              }
            }}
            onDrop={(e) => {
              if (drag !== -1) {
                e.preventDefault()
                move(drag, i)
                clear()
              }
            }}
            onContextMenu={(e) => {
              if (e.target instanceof HTMLInputElement) return
              select(i)
              menuAt(e, [
                ['重新命名', () => focus(i, 'input'), 'F2'],
                ['修改網址', () => focus(i, '[data-url]')],
                i > 0 && ['上移', () => move(i, i - 1), 'Alt+↑'],
                i + 1 < items.length && ['下移', () => move(i, i + 1), 'Alt+↓'],
                ['移除連結', () => remove(i), 'Del'],
              ])
            }}
            onKeyDown={(e) => {
              if (imeKey(e.nativeEvent) || e.target instanceof HTMLInputElement) return
              if (e.key === 'F2') focus(i, 'input')
              else if (e.key === 'Delete' && !e.repeat) remove(i)
              else if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key))
                move(i, i + (e.key === 'ArrowUp' ? -1 : 1))
              else return
              e.preventDefault()
              e.stopPropagation()
            }}
          >
            <button
              className="navGrip"
              draggable
              type="button"
              aria-label={'移動第' + (i + 1) + '個連結'}
              title="拖曳排序 · Alt + ↑ ↓"
              onDragStart={(e) => {
                setDrag(i)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('application/x-asterquire-nav', String(i))
              }}
              onDragEnd={clear}
            >
              <GripVertical />
            </button>
            <label>
              導覽名稱
              <input
                value={name}
                placeholder="顯示名稱"
                onChange={(e) => update([url, e.target.value])}
              />
            </label>
            <label>
              導覽網址
              <input
                data-url=""
                spellCheck="false"
                value={url}
                placeholder="/notes/ 或 https://…"
                onChange={(e) => update([e.target.value, name])}
              />
            </label>
            <div>
              <button type="button" disabled={!i} title="上移" onClick={() => move(i, i - 1)}>
                <ArrowUp />
              </button>
              <button
                type="button"
                disabled={i === items.length - 1}
                title="下移"
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown />
              </button>
              <button type="button" title="移除" onClick={() => remove(i)}>
                <Trash2 />
              </button>
            </div>
            {issue && <small>{issue}</small>}
          </div>
        )
      })}
    </div>
  )
}
