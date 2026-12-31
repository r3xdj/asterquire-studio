import { askStudio } from './Confirm'
import { imeKey } from './composition'
import { useState, useEffect } from 'react'
import { GripVertical, Trash2, Plus } from 'lucide-react'
import { isSeq } from 'yaml'
import { counts, monthOf, reorder, parseChoices } from '../shared/site-data'
import type { Fields, SiteDoc } from '../shared/model'
import { api } from './studio'
import { tr } from './i18n'
const keyMap = new WeakMap<object, number>()
let serial = 0
export function itemKey(node: object) {
  if (!keyMap.has(node)) keyMap.set(node, ++serial)
  return keyMap.get(node)!
}
export function sortProps(key: string, index: number, move: (a: number, b: number) => void) {
  const mime = 'application/x-asterquire-list'
  return {
    draggable: true,
    title: '拖曳或用 Alt + ↑ ↓ 排序',
    onKeyDown: (e: React.KeyboardEvent) => {
      if (imeKey(e.nativeEvent) || !e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      move(index, index + (e.key === 'ArrowDown' ? 1 : -1))
    },
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation()
      e.dataTransfer.setData(mime, JSON.stringify({ key, index }))
      e.dataTransfer.effectAllowed = 'move'
    },
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes(mime)) {
        e.preventDefault()
        e.currentTarget.classList.add('dropRow')
      }
    },
    onDragLeave: (e: React.DragEvent) => e.currentTarget.classList.remove('dropRow'),
    onDrop: (e: React.DragEvent) => {
      e.currentTarget.classList.remove('dropRow')
      e.preventDefault()
      e.stopPropagation()
      const value = e.dataTransfer.getData(mime)
      if (!value) return
      try {
        const from = JSON.parse(value)
        if (from.key === key && Number.isInteger(from.index)) move(from.index, index)
      } catch {}
    },
  }
}
export function Choices({
  options,
  values,
  set,
  title,
}: {
  options: string[]
  values: string[]
  set: (v: string[]) => void
  title: string
}) {
  const [text, write] = useState('')
  const [error, report] = useState('')
  function add() {
    if (!text.trim()) return
    try {
      const list = parseChoices(text, options)
      set([...new Set([...values, ...list])])
      write('')
      report('')
    } catch (e) {
      report((e as Error).message)
    }
  }
  return (
    <div className="choiceTools">
      <div className="row">
        <button
          type="button"
          onClick={() => set([...values, ...options.filter((o) => !values.includes(o))])}
        >
          選取全部
        </button>
        <button type="button" disabled={!values.length} onClick={() => set([])}>
          清空
        </button>
        <input
          aria-label={'批次加入' + title}
          value={text}
          onChange={(e) => {
            write(e.target.value)
            report('')
          }}
          placeholder={'用逗號分隔，如 ' + options.slice(-2).join('、')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !imeKey(e.nativeEvent)) {
              e.preventDefault()
              add()
            }
          }}
        />
        <button
          type="button"
          disabled={!text.trim()}
          onClick={() => {
            add()
          }}
        >
          批次加入
        </button>
      </div>
      {error && <small role="alert">{error}</small>}
    </div>
  )
}
export function Face({ row }: { row: Fields }) {
  const src = String(row.avatar || ''),
    name = String(row.name || '')
  const [asset, show] = useState(''),
    [bad, fail] = useState(false)
  useEffect(() => {
    let live = true
    show('')
    fail(false)
    if (src.startsWith('/img/'))
      void api('image', { path: '', name: src.slice(5), global: true })
        .then((img) => {
          if (live) show(img)
        })
        .catch(() => {
          if (live) fail(true)
        })
    return () => {
      live = false
    }
  }, [src])
  const url = src.startsWith('data:image/') ? src : asset
  return (
    <div className="row friendCard">
      <div className="avatarSample">
        {url && !bad ? <img src={url} alt="" onError={() => fail(true)} /> : Array.from(name)[0]}
      </div>
      <div>
        <strong>{name}</strong>
        <div className="mut">
          {!src
            ? '無頭像，顯示首字'
            : bad
              ? '圖片讀取失敗，顯示首字'
              : url
                ? '頭像預覽'
                : '外部或相對路徑圖片請在網站預覽確認'}
        </div>
      </div>
    </div>
  )
}

import { timeline } from '../shared/blog-v1'
export const tagOptions = ['Cyber', 'OI', 'Dev', 'Math', 'Physics']
const types = {
  certificate: { label: '證書', options: [] as string[] },
  competition: { label: '競賽', options: timeline.shape.competition.element.shape.category.options },
  activity: { label: '活動', options: timeline.shape.activity.element.shape.category.options },
}
type Part = keyof typeof types
const parts = Object.keys(types) as Part[]
export function Timeline({
  doc,
  refresh,
  draw,
}: {
  doc: SiteDoc
  refresh: () => void
  draw: (row: Fields, path: (string | number)[]) => React.ReactNode
}) {
  const [part, switchTo] = useState<Part>('competition')
  const [month, filter] = useState(''),
    [category, choose] = useState(''),
    [query, search] = useState('')
  const [active, edit] = useState(0)
  const { label, options } = types[part]
  const seq = doc.get(part, true)
  if (!isSeq(seq)) return <p>請先在原始碼修正清單</p>
  const all = doc.toJS({ maxAliasCount: 24 }) as Record<Part, Fields[]>
  const calendar = counts(parts.flatMap((k) => all[k]))
  const years = [...new Set([...calendar.keys()].filter(Boolean).map((k) => k.slice(0, 4)))]
    .sort()
    .reverse()
  const rows = all[part].map((row, index) => ({ row, index, key: itemKey(seq.items[index] as object) }))
  const hits = (row: Fields) => !month || monthOf(row.date) === month
  const visible = rows.filter(
    ({ row }) =>
      hits(row) &&
      (!category || row.category === category) &&
      [row.date, row.title, row.category, ...((row.tags as string[]) || [])]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const editing = rows.find(({ key }) => key === active)
  function reset() {
    edit(0)
  }
  function changeTab(k: Part) {
    reset()
    switchTo(k)
    choose('')
    search('')
  }
  function move(from: number, to: number) {
    if (!isSeq(seq) || !visible[to]) return
    reorder(
      seq.items,
      visible.map((v) => seq.items[v.index]),
      from,
      to,
    )
    refresh()
  }
  return (
    <div className="events">
      <div className="months">
        <div className="row">
          <strong className="grow">每月足跡</strong>
          <small>跨月依起始月統計 · 全部類別</small>
          <button
            type="button"
            disabled={!month}
            onClick={() => {
              filter('')
              reset()
            }}
          >
            所有月份
          </button>
        </div>
        <div className="monthLine">
          <span />
          {Array.from({ length: 12 }, (_, i) => (
            <small key={i}>{i + 1} 月</small>
          ))}
        </div>
        {years.map((year) => (
          <div className="monthLine" key={year}>
            <strong>{year}</strong>
            {Array.from({ length: 12 }, (_, i) => {
              const m = year + '-' + String(i + 1).padStart(2, '0'),
                n = calendar.get(m) || 0
              return (
                <button
                  key={m}
                  type="button"
                  aria-label={m + ' · ' + n + ' 筆'}
                  data-level={Math.min(4, n)}
                  disabled={!n}
                  aria-pressed={m === month}
                  onClick={() => {
                    reset()
                    filter(m === month ? '' : m)
                    search('')
                    choose('')
                    if (m !== month && !all[part].some((row) => monthOf(row.date) === m))
                      switchTo(parts.find((k) => all[k].some((row) => monthOf(row.date) === m))!)
                  }}
                >
                  {n || ''}
                </button>
              )
            })}
          </div>
        ))}
      </div>
      <div className="row eventTools">
        {parts.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === part}
            className={k === part ? 'active' : ''}
            onClick={() => changeTab(k)}
          >
            {tr(types[k].label)} · {all[k].filter(hits).length}
          </button>
        ))}
        {options.length > 0 && (
          <select
            aria-label="篩選類別"
            value={category}
            onChange={(e) => {
              reset()
              choose(e.target.value)
            }}
          >
            <option value="">所有類別</option>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        )}
        <input
          type="search"
          aria-label="搜尋經歷"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !imeKey(e.nativeEvent)) e.preventDefault()
          }}
          placeholder="搜尋經歷、日期、標籤"
          value={query}
          onChange={(e) => {
            reset()
            search(e.target.value)
          }}
        />
        <button
          type="button"
          onClick={() => {
            reset()
            choose('')
            search('')
            const date = month
              ? month.replace('-', '/')
              : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' })
                  .format(new Date())
                  .slice(0, 7)
                  .replace('-', '/')
            const node = doc.createNode({
              date,
              title: '新經歷',
              ...(options.length ? { category: category || options[0] } : {}),
            })
            seq.items.unshift(node)
            document.querySelector('.eventsScroll')?.scrollTo(0, 0)
            edit(itemKey(node))
            refresh()
          }}
        >
          <Plus />
          新增{tr(label)}
        </button>
      </div>
      <div className={'eventsList' + (editing ? ' withEditor' : '')}>
        <div className="eventsScroll">
          {visible.map(({ key, row }, i) => (
            <div className={'eventRow' + (key === active ? ' current' : '')} key={key}>
              <button
                type="button"
                {...sortProps(part, i, move)}
                onClick={() => edit(active === key ? 0 : key)}
              >
                <GripVertical />
                <span>
                  <small>
                    {String(row.date)}　{String(row.category || '')}
                  </small>
                  <br />
                  {String(row.title)}
                </span>
                <span className="tags">
                  {((row.tags || []) as string[]).map((t) => (
                    <small data-tag={t} key={t}>
                      {t}
                    </small>
                  ))}
                </span>
              </button>
            </div>
          ))}
          {!visible.length && <p className="mut">沒有符合條件的經歷</p>}
        </div>
        {editing && (
          <div key={editing.key} className="eventEditor">
            <div className="row">
              <strong className="grow">{tr(label)}</strong>
              <button type="button" onClick={() => edit(0)}>
                收合
              </button>
            </div>
            {draw(editing.row, [part, editing.index])}
            {options.length > 0 && (
              <label>
                類別
                <select
                  aria-label="單筆類別"
                  value={String(editing.row.category)}
                  onChange={(e) => {
                    doc.setIn([part, editing.index, 'category'], e.target.value)
                    refresh()
                  }}
                >
                  {options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              onClick={async () => {
                if (await askStudio('確定移除此經歷？', 'remove')) {
                  doc.deleteIn([part, editing.index])
                  reset()
                  refresh()
                }
              }}
            >
              <Trash2 />
              移除
            </button>
          </div>
        )}
      </div>
      <small className="mut">拖曳經歷或用 Alt + ↑ ↓ 調整順序。篩選外的項目保留原位。</small>
    </div>
  )
}
