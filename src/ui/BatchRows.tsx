import { tr } from './i18n'
import { askStudio } from './Confirm'
import { useState, useRef, useEffect } from 'react'
import type { Entry } from '../shared/model'
import type { Input, Results } from '../shared/api'
import { api, useStudio, labels } from './studio'
import {
  ArrowRight,
  ChevronRight,
  FolderTree,
  BookOpen,
  Trash2,
  GripVertical,
  Check,
  Files,
  FileCheck,
  AlertTriangle,
} from 'lucide-react'
import { CategoryFilter } from './CategoryFilter'
import { categoryOptions, foldText } from '../shared/library'
import { tone } from './category-tone'
import { categoryParts } from '../shared/categories'
import './batch.css'
import { Rows } from './index'
const modes = [
  ['categories', '變更分類', FolderTree],
  ['series', '編排系列', BookOpen],
  ['trash', '移至回收桶', Trash2],
] as const
function Group({ name }: { name: string }) {
  return (
    <span className="batchChip" data-tone={tone(name)}>
      {name}
    </span>
  )
}
const groupName = (e: Entry) => e.categories.join(' / ') || '未分類'
export function BatchRows({
  items,
  details,
  filters,
}: {
  filters?: React.ReactNode
  items: Entry[]
  details: import('./Library').RowDetails
}) {
  const s = useStudio()
  const toggle = (value: boolean) => s.go('list', s.filter, value)
  const [paths, pick] = useState<string[]>(s.trashTarget ? [s.trashTarget] : [])
  const [operation, op] = useState<Input['batch']['operation']>(s.trashTarget ? 'trash' : 'categories')
  const [values, set] = useState('')
  const [start, number] = useState(1)
  const [result, show] = useState<Results['batch']>()
  const [busy, wait] = useState(false)
  const [remove, allow] = useState(false)
  const [only, narrow] = useState(false)
  const preview = useRef<HTMLElement>(null)
  const top = useRef<HTMLFieldSetElement>(null)
  const rev = useRef(0)
  useEffect(() => {
    if (result) preview.current?.scrollIntoView({ block: 'nearest' })
  }, [result])
  const reset = () => {
    rev.current++
    show(undefined)
    allow(false)
  }
  const change = (ps: string[]) => {
    if (!ps.length) narrow(false)
    pick(ps)
    reset()
  }
  const byPath = new Map(s.articles.map((e) => [e.path, e]))
  const selected = paths.map((p) => byPath.get(p)).filter((e): e is Entry => !!e)
  const visible = new Set(items.map((e) => e.path))
  const hiddenCount = paths.filter((p) => !visible.has(p)).length
  const destinations = categoryParts(values).join(' / ')
  const byCategory = new Map<string, number>()
  for (const e of selected) byCategory.set(groupName(e), (byCategory.get(groupName(e)) || 0) + 1)
  const sameGroup =
    operation === 'categories' && destinations
      ? selected.filter((e) => groupName(e) === destinations).length
      : 0
  const drag = useRef('')
  const [over, hover] = useState('')
  const categoryList = s.prefs.categoryOrder || []
  const [showTargets, setShowTargets] = useState(true)
  const [targetQuery, searchTargets] = useState('')
  const [allLevels, setAllLevels] = useState(false)
  const categories = categoryOptions(s.articles)
  const ordered = [
    ...categoryList.filter((c) => categories.includes(c)),
    ...categories.filter((c) => !categoryList.includes(c)),
  ]
  const nested = ordered.some((c) => c.includes(' / '))
  const terms = foldText(targetQuery)
    .split(/[\s/]+/)
    .filter(Boolean)
  const targets = ordered.filter((c) =>
    terms.length
      ? terms.every((q) => foldText(c).includes(q))
      : allLevels || !c.includes(' / ') || c === destinations,
  )
  function chooseCategory(value: string) {
    set(value)
    reset()
  }
  function target(value: string, source = drag.current) {
    if (!source || busy) return
    if (source.startsWith('cat:')) {
      const next = targets.slice()
      const a = next.indexOf(source.slice(4)),
        b = next.indexOf(value)
      if (a >= 0 && b >= 0) {
        next.splice(b, 0, ...next.splice(a, 1))
        // Only rearrange visible chips. Keep filtered and collapsed paths in their slots.
        const visibleTargets = new Set(targets)
        let index = 0
        s.prefs.categoryOrder = ordered.map((c) => (visibleTargets.has(c) ? next[index++] : c))
        s.persist()
      }
    } else {
      if (!paths.includes(source)) change([source])
      chooseCategory(value)
    }
    drag.current = ''
    hover('')
  }
  useEffect(() => {
    if (s.trashTarget && !s.pending.length) void apply().catch(s.notice)
  }, [])
  function move(i: number, delta: number) {
    if (i + delta < 0 || i + delta >= paths.length) return
    const next = [...paths]
    next.splice(i + delta, 0, ...next.splice(i, 1))
    change(next)
  }
  async function apply(confirm?: string) {
    if (busy) return
    if (s.pending.length) throw Error('請先儲存未存稿')
    if (confirm && !(await askStudio('只套用至本機，可在版本紀錄整筆還原。確定？', 'batch'))) return
    const request = rev.current
    wait(true)
    try {
      const report = await api('batch', { operation, values, start, paths, confirm })
      if (!confirm) {
        if (request === rev.current) show(report)
        return
      }
      if (operation === 'trash') {
        for (const t of s.tabs.filter((t) => paths.includes(t.path))) {
          if (s.pending.includes(t)) continue
          s.base.delete(t.id)
          s.conflict.delete(t.id)
          s.tabs = s.tabs.filter((d) => d.id !== t.id)
        }
        if (!s.current) s.focus = s.tabs.at(-1)?.id || ''
        s.persist()
      }
      await s.refresh()
      change([])
      toggle(false)
      s.notice('已完成 ' + report.summary.length + ' 篇 · 版本紀錄可還原')
    } finally {
      wait(false)
    }
  }
  if (!s.batchMode)
    return (
      <>
        {s.editable && items.length > 0 && (
          <div className="row wrap">
            <button
              onClick={() => {
                toggle(true)
                change([])
              }}
            >
              批次整理與回收
            </button>
            <small>單擊開啟 · Ctrl＋點擊選取 · F2 改名 · Del 預覽回收</small>
          </div>
        )}
        <Rows entries={items} details={details} />
      </>
    )
  return (
    <fieldset ref={top} disabled={busy} data-mode={operation} className="box batchEdit">
      <div className="row batchHeading">
        <strong className="grow">批次整理</strong>
        <button onClick={() => change([...new Set([...paths, ...items.map((e) => e.path)])])}>
          全選目前結果
        </button>
        <button disabled={!paths.length} onClick={() => change([])}>
          清空選取
        </button>
        <button onClick={() => toggle(false)}>返回文章清單</button>
      </div>
      <div className="batchModes" role="group" aria-label="整理方式">
        {modes.map(([id, label, Icon]) => (
          <button
            key={id}
            data-mode={id}
            aria-pressed={operation === id}
            onClick={() => {
              if (operation === id) return
              op(id)
              set('')
              reset()
            }}
          >
            <Icon size={17} />
            {tr(label)}
          </button>
        ))}
      </div>
      <div className="batchScope" aria-live="polite">
        <div>
          <small>已選</small>
          <b>
            {paths.length} <em>篇</em>
          </b>
        </div>
        <div>
          <small>來源分類 · {byCategory.size} 種</small>
          <div className="batchSources">
            {Array.from(byCategory, ([name, n]) => (
              <span key={name} className="batchChip" data-tone={tone(name)}>
                {name} <b>× {n}</b>
              </span>
            ))}
            {!paths.length && <span className="mut">從下方勾選文章</span>}
          </div>
        </div>
        <ArrowRight size={18} />
        <div>
          <small>
            {operation === 'categories' ? '移到分類' : operation === 'series' ? '目標系列' : '回收範圍'}
          </small>
          {operation === 'categories' ? (
            destinations ? (
              <Group name={destinations} />
            ) : (
              <span className="mut">選擇或輸入分類</span>
            )
          ) : (
            <b>{operation === 'trash' ? '文章與單篇素材' : values.trim() || '移除系列'}</b>
          )}
        </div>
      </div>
      {sameGroup > 0 && <small className="batchHint">{sameGroup} 篇已在此分類，預覽會略過。</small>}
      <div className="row batchInputs">
        {operation === 'categories' && (
          <CategoryFilter
            value={destinations}
            options={ordered}
            matches={s.articles}
            label="選擇目標分類"
            placeholder="選擇分類"
            triggerText="選擇分類"
            choose={chooseCategory}
          />
        )}
        {operation !== 'trash' && (
          <input
            className="grow"
            aria-label={operation === 'series' ? '目標系列' : '目標分類'}
            list={operation === 'series' ? 'batch-suggestions' : undefined}
            placeholder={operation === 'series' ? '系列名稱，留空移除系列' : '分類路徑，例如 Notes / Ideas'}
            value={values}
            onChange={(e) => {
              set(e.target.value)
              reset()
            }}
          />
        )}
        {operation === 'series' && (
          <datalist id="batch-suggestions">
            {[...new Set(s.articles.map((e) => e.series).filter(Boolean))].map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        )}

        {operation === 'series' && (
          <label>
            起始篇序
            <input
              type="number"
              min={0}
              value={start}
              onChange={(e) => {
                number(+e.target.value)
                reset()
              }}
            />
          </label>
        )}
        <button
          className="primary"
          disabled={
            !paths.length || !!s.pending.length || (operation === 'categories' && !destinations)
          }
          onClick={() => apply().catch(s.notice)}
        >
          <FileCheck size={16} />
          預覽變更
        </button>
      </div>
      {hiddenCount > 0 && (
        <div className="row wrap batchWarn">
          <AlertTriangle size={16} />
          <span role="status">已選取的文章中有 {hiddenCount} 篇不在目前結果內</span>
          <button onClick={() => change(paths.filter((p) => visible.has(p)))}>只保留可見文章</button>
        </div>
      )}
      {operation === 'categories' && (
        <>
          <div className="batchTargetTools">
            <button
              type="button"
              aria-expanded={showTargets}
              aria-controls="batch-targets"
              onClick={() => setShowTargets(!showTargets)}
            >
              <ChevronRight />
              拖放與排序
            </button>
            {showTargets && (
              <>
                {nested && (
                  <button
                    type="button"
                    aria-pressed={allLevels}
                    disabled={!!terms.length}
                    onClick={() => setAllLevels(!allLevels)}
                  >
                    {terms.length ? '搜尋所有層級' : allLevels ? '收合子分類' : '展開子分類'}
                  </button>
                )}
                {(nested || ordered.length > 6) && (
                  <input
                    type="search"
                    aria-label="搜尋拖放分類"
                    value={targetQuery}
                    onChange={(e) => searchTargets(e.target.value)}
                    placeholder="搜尋拖放分類"
                  />
                )}
              </>
            )}
          </div>
          {showTargets && (
            <small className="batchHint">
              拖入文章來指定目標。拖曳分類或按 Alt ＋ 左右鍵可調整順序。
            </small>
          )}
          <div className="categoryTargets" id="batch-targets" hidden={!showTargets}>
            {!targets.length && (
              <span className="mut">
                {terms.length ? '找不到符合的分類' : '可在上方輸入新分類路徑'}
              </span>
            )}
            {targets.map((c) => (
              <button
                key={c}
                draggable={!busy}
                title="拖曳或按 Alt 加左右方向鍵調整分類順序"
                onKeyDown={(e) => {
                  if (!e.altKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
                  e.preventDefault()
                  const neighbor = targets[targets.indexOf(c) + (e.key === 'ArrowLeft' ? -1 : 1)]
                  if (neighbor) target(neighbor, 'cat:' + c)
                }}
                data-tone={tone(c)}
                aria-pressed={destinations === c}
                className={over === c ? 'dropHere' : ''}
                onDragStart={(e) => {
                  drag.current = 'cat:' + c
                  e.dataTransfer.setData('text/plain', c)
                }}
                onDragOver={(e) => {
                  if (drag.current) {
                    e.preventDefault()
                    hover(c)
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  target(c)
                }}
                onDragEnd={() => {
                  drag.current = ''
                  hover('')
                }}
                onClick={() => chooseCategory(c)}
              >
                {destinations === c && <Check size={14} />}
                {c}
              </button>
            ))}
          </div>
        </>
      )}
      {operation === 'trash' && !!selected.length && (
        <p>將回收 {selected.map((e) => '《' + e.title + '》').join('、')}。請先核對引用與素材。</p>
      )}
      {!!s.pending.length && <button onClick={() => s.write(true)}>先儲存全部未存稿</button>}
      {result && (
        <section className="box batchReport" ref={preview}>
          <div className="row wrap">
            <strong>
              <Files size={17} /> 變更預覽
            </strong>
            <b>
              {result.summary.length} 篇 · {result.files.length} 個檔案
            </b>
            <span className="grow" />
            <small>尚未寫入</small>
          </div>
          {!result.summary.length && <p>目前選取的文章都不需要變更。</p>}
          {result.summary.length > 0 && paths.length > result.summary.length && (
            <small>已略過 {paths.length - result.summary.length} 篇未變動的文章</small>
          )}
          <div className="changeList">
            {result.summary.map((c) => (
              <div key={c.path} className="batchChange">
                <div>
                  <strong>{byPath.get(c.path)?.title || c.path}</strong>
                  <small>{c.path}</small>
                </div>
                <div className="batchDiff">
                  {operation !== 'trash' && (
                    <>
                      <span className="fromValue">
                        {operation === 'categories' ? <Group name={c.before} /> : c.before}
                      </span>
                      <ArrowRight size={16} />
                    </>
                  )}
                  {operation === 'categories' ? <Group name={c.after} /> : <strong>{c.after}</strong>}
                </div>
              </div>
            ))}
          </div>
          {!!result.refs.length && (
            <p className="batchWarn" role="alert">
              可能失效的引用 · {result.refs.join('、')}
            </p>
          )}
          <details>
            <summary>受影響的檔案及 Git 路徑</summary>
            {result.files.map((f) => (
              <p key={f}>{f}</p>
            ))}
          </details>
          {operation === 'trash' && (
            <label>
              <input type="checkbox" checked={remove} onChange={(e) => allow(e.target.checked)} />{' '}
              我已核對引用，連同單篇素材移至本機回收桶
            </label>
          )}
          <button
            className="primary"
            disabled={
              !result.summary.length || (operation === 'trash' && !remove) || !!s.pending.length
            }
            onClick={() => apply(result.fingerprint).catch(s.notice)}
          >
            套用到本機
          </button>
        </section>
      )}
      {operation === 'series' &&
        selected.map((e, i) => (
          <div
            className={'row seriesDrag ' + (over === e.path ? 'dropHere' : '')}
            key={e.id}
            draggable={!busy}
            onDragStart={(ev) => {
              drag.current = e.path
              ev.dataTransfer.setData('text/plain', e.path)
            }}
            onDragOver={(ev) => {
              if (paths.includes(drag.current)) {
                ev.preventDefault()
                hover(e.path)
              }
            }}
            onDrop={(ev) => {
              ev.preventDefault()
              const at = paths.indexOf(drag.current)
              if (at >= 0) move(at, i - at)
              drag.current = ''
              hover('')
            }}
            onDragEnd={() => {
              drag.current = ''
              hover('')
            }}
          >
            <span className="grow">
              ⠿　
              {start + i}　{e.title}
            </span>
            <button disabled={!i} onClick={() => move(i, -1)}>
              上移
            </button>
            <button disabled={i === paths.length - 1} onClick={() => move(i, 1)}>
              下移
            </button>
          </div>
        ))}
      {filters}
      <div className="row batchTools">
        <strong className="grow">
          {only ? '已選文章' : '目前結果'} · {only ? selected.length : items.length} 篇
        </strong>
        <button disabled={!paths.length} aria-pressed={only} onClick={() => narrow(!only)}>
          {only ? '顯示目前結果' : '只看已選'}
        </button>
        {!!paths.length && <button onClick={() => top.current?.scrollIntoView()}>回到整理區 ↑</button>}
      </div>
      {(only ? selected : items).map((e) => (
        <label
          key={e.id}
          className={'row entry ' + (paths.includes(e.path) ? 'selectedDoc' : '')}
          draggable={operation === 'categories' && !busy}
          onDragStart={(ev) => {
            drag.current = e.path
            ev.dataTransfer.setData('text/plain', e.path)
          }}
          onDragEnd={() => {
            drag.current = ''
            hover('')
          }}
        >
          <input
            type="checkbox"
            checked={paths.includes(e.path)}
            onChange={(ev) =>
              change(ev.target.checked ? [...paths, e.path] : paths.filter((p) => p !== e.path))
            }
          />
          {operation === 'categories' && <GripVertical className="batchGrip" size={16} />}
          <span className="batchArticle">
            <b>{e.title}</b>
            <small>
              {tr(labels[e.kind])} · {e.path}
            </small>
          </span>
          <span className="batchDiff">
            <Group name={groupName(e)} />
            {paths.includes(e.path) &&
              destinations &&
              operation === 'categories' &&
              (groupName(e) === destinations ? (
                <small>不變</small>
              ) : (
                <>
                  <ArrowRight size={15} />
                  <Group name={destinations} />
                </>
              ))}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
