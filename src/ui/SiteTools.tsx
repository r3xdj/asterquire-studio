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

import { legacyTimeline } from '../shared/schema'
import {
  timelineLists,
  addTimelineGroup,
  moveTimelineEntry,
  filterKeys,
  timelineFilter,
  editTimelineFilter,
  editableTimelineFilters,
} from '../shared/topics'
const labels = { certificate: '證書', competition: '競賽', activity: '活動' }

function ReaderFilters({ doc, group, refresh }: { doc: SiteDoc; group?: number; refresh: () => void }) {
  if (!editableTimelineFilters(doc) || !editableTimelineFilters(doc, group))
    return <p role="alert">請先在原始碼修正篩選設定</p>
  return (
    <fieldset className="readerFilters">
      <legend>網站經歷篩選</legend>
      <div>
        <strong>預設顯示</strong>
        {filterKeys.map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              name={'timeline-default-' + key}
              checked={timelineFilter(doc, key).global}
              onChange={(e) => {
                editTimelineFilter(doc, key, e.target.checked)
                refresh()
              }}
            />
            {key === 'category' ? '分類篩選' : '標籤篩選'}
          </label>
        ))}
      </div>
      {group !== undefined && (
        <div>
          <strong>目前群組</strong>
          {filterKeys.map((key) => {
            const { global, local } = timelineFilter(doc, key, group)
            return (
              <label key={key}>
                {key === 'category' ? '分類篩選' : '標籤篩選'}
                <select
                  name={'timeline-group-' + key}
                  value={local === undefined ? 'inherit' : local ? 'show' : 'hide'}
                  onChange={(e) => {
                    const choice = e.target.value
                    editTimelineFilter(
                      doc,
                      key,
                      choice === 'inherit' ? undefined : choice === 'show',
                      group,
                    )
                    refresh()
                  }}
                >
                  <option value="inherit">{global ? '繼承（顯示）' : '繼承（隱藏）'}</option>
                  <option value="show">顯示</option>
                  <option value="hide">隱藏</option>
                </select>
              </label>
            )
          })}
        </div>
      )}
      <small className="mut">只影響 About 頁的篩選按鈕。經歷上的分類與標籤仍會顯示。</small>
    </fieldset>
  )
}
export function Timeline({
  doc,
  custom,
  filters,
  refresh,
  draw,
}: {
  doc: SiteDoc
  custom: boolean
  filters: boolean
  refresh: () => void
  draw: (row: Fields, path: (string | number)[]) => React.ReactNode
}) {
  const [selected, select] = useState(0)
  const [month, filter] = useState(''),
    [category, choose] = useState(''),
    [query, search] = useState('')
  const [active, edit] = useState(0)
  const lists = timelineLists(doc, custom)
  if (!lists) return <p role="alert">請先在原始碼修正清單</p>
  const tabs = lists.map((list) => ({
    ...list,
    key: itemKey(list.seq),
    label: typeof list.source === 'number' ? list.title || tr('未命名') : tr(labels[list.source]),
  }))
  const tab = tabs.find((t) => t.key === selected) || tabs.find((t) => t.rows.length) || tabs[0]
  const customTabs = tabs.filter((t) => typeof t.source === 'number')
  const groups = doc.get('groups', true)
  const rows = (tab?.rows || []).map((row, index) => ({
    row,
    index,
    key: itemKey(tab.seq.items[index] as object),
  }))
  const all = tabs.flatMap((t) => t.rows)
  const calendar = counts(all)
  const years = [...new Set([...calendar.keys()].filter(Boolean).map((k) => k.slice(0, 4)))]
    .sort()
    .reverse()
  const uniqueCategories = (rows: Fields[]) => [
    ...new Set(rows.map((row) => String(row.category || '').trim()).filter(Boolean)),
  ]
  const suggestions = uniqueCategories(all)
  const fixed =
    !custom && (tab?.source === 'competition' || tab?.source === 'activity')
      ? legacyTimeline.shape[tab.source].element.shape.category.options
      : []
  const options = uniqueCategories(tab?.rows || [])
  const hits = (row: Fields) => !month || monthOf(row.date) === month
  const visible = rows.filter(
    ({ row }) =>
      hits(row) &&
      (!category || String(row.category || '').trim() === category) &&
      [row.date, row.title, row.category, ...((row.tags as string[]) || [])]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const editing = rows.find(({ key }) => key === active)
  const path = editing ? [...tab.path, editing.index] : []
  function reset() {
    edit(0)
  }
  function changeTab(key: number, clearMonth = false) {
    reset()
    select(key)
    choose('')
    search('')
    if (clearMonth) filter('')
  }
  function move(from: number, to: number) {
    if (!visible[to]) return
    reorder(
      tab.seq.items,
      visible.map((v) => tab.seq.items[v.index]),
      from,
      to,
    )
    refresh()
  }
  function moveGroup(from: number, to: number) {
    if (!isSeq(groups) || !customTabs[to]) return
    reorder(groups.items, groups.items, from, to)
    refresh()
  }
  const addGroup = (
    <button
      type="button"
      onClick={() => {
        const base = tr('新群組')
        let title = base,
          i = 2
        while (tabs.some((t) => t.label === title)) title = base + ' ' + i++
        const next = addTimelineGroup(doc, title)
        changeTab(itemKey(next), true)
        refresh()
        requestAnimationFrame(() => {
          const input = document.querySelector<HTMLInputElement>('.events input[name="group-title"]')
          input?.focus()
          input?.select()
        })
      }}
    >
      <Plus />
      新增群組
    </button>
  )
  const readerFilters = filters ? (
    <ReaderFilters
      doc={doc}
      group={typeof tab?.source === 'number' ? tab.source : undefined}
      refresh={refresh}
    />
  ) : (
    <p className="mut">升級主題後可分別顯示或隱藏網站的分類與標籤篩選。</p>
  )
  if (!tab)
    return (
      <div className="events">
        <p>先建立一個群組，再加入經歷。群組、類別和標籤都可以自己命名。</p>
        {addGroup}
        {readerFilters}
      </div>
    )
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
                    if (m !== month && !tab.rows.some((row) => monthOf(row.date) === m))
                      select(
                        tabs.find((t) => t.rows.some((row) => monthOf(row.date) === m))?.key || tab.key,
                      )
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
        {tabs.map((t) => (
          <button
            type="button"
            key={t.key}
            {...(typeof t.source === 'number' ? sortProps('timeline-groups', t.source, moveGroup) : {})}
            aria-pressed={t === tab}
            className={t === tab ? 'active' : ''}
            onClick={() => changeTab(t.key)}
          >
            {typeof t.source === 'number' && <GripVertical />}
            {t.label} · {t.rows.filter(hits).length}
          </button>
        ))}
        {custom && addGroup}
      </div>
      {!custom && (
        <p className="mut">
          這個主題版本使用固定群組與類別。標籤可以自訂，升級主題後可自訂群組與類別。
        </p>
      )}
      {custom && typeof tab.source !== 'number' && (
        <p className="mut">這個群組保留原本的欄位。新增群組後，可逐筆移入新群組。</p>
      )}
      {typeof tab.source === 'number' && (
        <div className="row eventTools">
          <label className="grow">
            群組名稱
            <input
              name="group-title"
              maxLength={40}
              value={tab.title}
              onChange={(e) => {
                doc.setIn(['groups', tab.source, 'title'], e.target.value)
                refresh()
              }}
            />
          </label>
          <button
            type="button"
            disabled={tab.source === 0}
            onClick={() => moveGroup(Number(tab.source), Number(tab.source) - 1)}
          >
            上移
          </button>
          <button
            type="button"
            disabled={tab.source === customTabs.length - 1}
            onClick={() => moveGroup(Number(tab.source), Number(tab.source) + 1)}
          >
            下移
          </button>
          <button
            type="button"
            disabled={!!rows.length}
            title="只能移除空群組"
            onClick={async () => {
              if (!rows.length && (await askStudio(tr('移除空群組？'), 'remove', tab.label))) {
                doc.deleteIn(['groups', tab.source])
                changeTab(0, true)
                refresh()
              }
            }}
          >
            <Trash2 />
            移除群組
          </button>
        </div>
      )}
      {readerFilters}
      <div className="row eventTools">
        {!!options.length && (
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
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        )}
        <input
          type="search"
          aria-label="搜尋經歷"
          placeholder="搜尋經歷、日期、標籤"
          value={query}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !imeKey(e.nativeEvent)) e.preventDefault()
          }}
          onChange={(e) => {
            reset()
            search(e.target.value)
          }}
        />
        <button
          type="button"
          onClick={() => {
            const date = month
              ? month.replace('-', '/')
              : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' })
                  .format(new Date())
                  .slice(0, 7)
                  .replace('-', '/')
            const node = doc.createNode({
              date,
              title: tr('新經歷'),
              ...(category || fixed.length ? { category: category || fixed[0] } : {}),
            })
            tab.seq.items.unshift(node)
            document.querySelector('.eventsScroll')?.scrollTo(0, 0)
            changeTab(tab.key)
            edit(itemKey(node))
            refresh()
          }}
        >
          <Plus />
          新增經歷
        </button>
      </div>
      <div className={'eventsList' + (editing ? ' withEditor' : '')}>
        <div className="eventsScroll">
          {visible.map(({ key, row }, i) => (
            <div className={'eventRow' + (key === active ? ' current' : '')} key={key}>
              <button
                type="button"
                {...sortProps('timeline-' + tab.key, i, move)}
                onClick={() => {
                  select(tab.key)
                  edit(active === key ? 0 : key)
                }}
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
                  {((row.tags || []) as string[]).map((t, i) => (
                    <small data-tag={t} key={i}>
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
              <strong className="grow">{tab.label}</strong>
              <button type="button" onClick={reset}>
                收合
              </button>
            </div>
            {custom ? (
              <label>
                類別
                <input
                  list="timeline-categories"
                  maxLength={40}
                  aria-label="單筆類別"
                  placeholder="可自訂，留空則不分類"
                  value={String(editing.row.category || '')}
                  onChange={(e) => {
                    const field = [...path, 'category']
                    if (e.target.value) doc.setIn(field, e.target.value)
                    else doc.deleteIn(field)
                    choose('')
                    refresh()
                  }}
                />
                <datalist id="timeline-categories">
                  {suggestions.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>
              </label>
            ) : (
              fixed.length > 0 && (
                <label>
                  類別
                  <select
                    aria-label="單筆類別"
                    value={String(editing.row.category)}
                    onChange={(e) => {
                      doc.setIn([...path, 'category'], e.target.value)
                      choose('')
                      refresh()
                    }}
                  >
                    {fixed.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </label>
              )
            )}
            {draw(editing.row, path)}
            {customTabs.some((t) => t !== tab) && (
              <label>
                移至群組
                <select
                  value=""
                  onChange={(e) => {
                    const target = customTabs.find((t) => String(t.key) === e.target.value)
                    if (!target) return
                    moveTimelineEntry(tab.seq, editing.index, target.seq)
                    changeTab(target.key, true)
                    edit(editing.key)
                    refresh()
                  }}
                >
                  <option value="">選擇群組</option>
                  {customTabs
                    .filter((t) => t !== tab)
                    .map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <button
              type="button"
              onClick={async () => {
                if (await askStudio(tr('確定移除此經歷？'), 'remove', String(editing.row.title))) {
                  doc.deleteIn(path)
                  reset()
                  choose('')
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
