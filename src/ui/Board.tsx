import { splitRequest, updatedMemo } from '../shared/continue-writing'
import { tr } from './i18n'
import { askStudio } from './Confirm'
import { imeKey } from './composition'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Plus,
  Redo2,
  Undo2,
  Settings2,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  AlarmClock,
  GripVertical,
  FilePlus2,
  NotebookPen,
} from 'lucide-react'
import { useStudio, type Card } from './studio'
import { CategoryField } from './CategoryField'
import { syncTitle } from '../shared/state'
import { taipeiNow, split, words, locked } from '../shared/model'
import { TreePicker, useMemory } from './Desk'
import { due, editPlan, filtered, place, reconcile, stages, type Destination } from '../shared/planning'
const priorities = ['一般', '重要', '優先']
const pad = (n: number) => String(n).padStart(2, '0')
const mime = 'application/x-asterquire-plan'
const dragKey = (e: React.DragEvent) => e.dataTransfer.getData(mime)
function useToday() {
  const [today, set] = useState(() => taipeiNow().slice(0, 10))
  useEffect(() => {
    const refresh = () => set(taipeiNow().slice(0, 10))
    const id = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return today
}
export function Reminders() {
  const s = useStudio(),
    today = useToday()
  const cards = filtered(s.prefs.cards, s.articles, '', 'soon', today)
  if (!cards.length) return null
  const late = cards.filter((c) => due(c, today) === 'late').length
  return (
    <button className="dueBox row" onClick={() => s.go('board', 'soon')}>
      <AlarmClock />
      寫作提醒
      <span className="grow">
        {late > 0 ? '逾期 ' + late + ' 件　' : ''}今天到期 {cards.length - late} 件
      </span>
      查看計畫
      <ChevronRight />
    </button>
  )
}
function Calendar({
  visible,
  today,
  choose,
  assign,
  month,
  select,
}: {
  visible: Card[]
  today: string
  choose: (card: Card) => void
  assign: (id: string, date: string) => void
  month: string
  select: (m: string) => void
}) {
  const [y, m] = month.split('-').map(Number)
  const offset = new Date(y, m - 1, 1).getDay(),
    last = new Date(y, m, 0).getDate()
  const [drop, mark] = useState('')
  function turn(n: number) {
    const d = new Date(y, m - 1 + n, 1)
    select(d.getFullYear() + '-' + pad(d.getMonth() + 1))
  }
  const dropZone = (date: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(mime)) return
      e.preventDefault()
      mark(date || 'none')
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      mark('')
      assign(dragKey(e), date)
    },
  })
  const slot = (date: string) =>
    visible
      .filter((c) => c.date === date)
      .map((c) => (
        <button
          type="button"
          key={c.id}
          id={c.id}
          draggable
          onDragStart={(e) => e.dataTransfer.setData(mime, c.id)}
          onDragEnd={() => mark('')}
          onClick={() => choose(c)}
          title={'調整日期 · ' + c.title}
        >
          <small>{tr(stages[c.stage])}</small> {c.title}
        </button>
      ))
  return (
    <>
      <div className="row calNav">
        <button title="上個月" onClick={() => turn(-1)}>
          <ChevronLeft />
        </button>
        <h3>
          {new Intl.DateTimeFormat(document.documentElement.lang, {
            year: 'numeric',
            month: 'long',
          }).format(new Date(y, m - 1, 1))}
        </h3>
        <button title="下個月" onClick={() => turn(1)}>
          <ChevronRight />
        </button>
        <button onClick={() => select(today.slice(0, 7))}>本月</button>
        <input
          type="month"
          aria-label="前往月份"
          value={month}
          onChange={(e) => {
            if (/^\d{4}-\d\d$/.test(e.target.value)) select(e.target.value)
          }}
        />
        <small>拖到日期或點選卡片改期，移入未排期可清除期限。</small>
      </div>
      <div className="planCalendar">
        {Array.from({ length: 7 }, (_, index) => (
          <small key={index}>
            {new Intl.DateTimeFormat(document.documentElement.lang, {
              weekday: document.documentElement.lang === 'en' ? 'short' : 'narrow',
            }).format(new Date(2024, 8, index + 1))}
          </small>
        ))}
        {Array.from({ length: last }, (_, i) => {
          const day = month + '-' + pad(i + 1)
          return (
            <div
              key={day}
              data-date={day}
              {...dropZone(day)}
              className={'box ' + (day === today ? 'current ' : '') + (drop === day ? 'dropRow' : '')}
              style={{ gridColumnStart: i === 0 ? offset + 1 : undefined }}
            >
              <small>
                {i + 1}
                {today === day ? ' · 今天' : ''}
              </small>
              {slot(day)}
            </div>
          )
        })}
      </div>
      <div {...dropZone('')} className={'noDate ' + (drop === 'none' ? 'dropRow' : '')}>
        <h3>尚未排期</h3>
        {slot('')}
      </div>
    </>
  )
}
type Editor = { base: Card; destination?: Destination }
// Keep the next lane reachable when a zoomed desktop has less room than the board.
function useLaneScroll(calendar: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const lanes = ref.current
    if (!lanes || calendar) return
    let frame = 0,
      speed = 0,
      previous = 0
    const stop = () => {
      cancelAnimationFrame(frame)
      speed = frame = previous = 0
    }
    const tick = (now: number) => {
      frame = 0
      const before = lanes.scrollLeft
      lanes.scrollLeft += (speed * Math.min(40, previous ? now - previous : 16)) / 1000
      previous = now
      if (speed && before !== lanes.scrollLeft) frame = requestAnimationFrame(tick)
    }
    const near = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes(mime)) return stop()
      const { left, right } = lanes.getBoundingClientRect()
      const edge = 48
      speed = Math.max(0, edge - right + e.clientX) * 10 - Math.max(0, edge - e.clientX + left) * 10
      if (!speed) stop()
      else if (!frame) frame = requestAnimationFrame(tick)
    }
    const leave = (e: DragEvent) => {
      if (!(e.relatedTarget instanceof Node) || !lanes.contains(e.relatedTarget)) stop()
    }
    lanes.addEventListener('dragover', near, true)
    lanes.addEventListener('dragleave', leave, true)
    window.addEventListener('drop', stop, true)
    window.addEventListener('dragend', stop, true)
    window.addEventListener('blur', stop)
    return () => {
      stop()
      lanes.removeEventListener('dragover', near, true)
      lanes.removeEventListener('dragleave', leave, true)
      window.removeEventListener('drop', stop, true)
      window.removeEventListener('dragend', stop, true)
      window.removeEventListener('blur', stop)
    }
  }, [calendar])
  return ref
}
export function Board() {
  const s = useStudio(),
    cards = s.prefs.cards,
    today = useToday(),
    history = s.planHistory
  const [q, query] = useMemory('plan-q', ''),
    [calendar, mode] = useMemory('plan-cal', false),
    [month, select] = useMemory('plan-month', today.slice(0, 7)),
    [status, filter] = useState(s.filter === 'soon' ? 'soon' : ''),
    [above, over] = useState(''),
    [editing, edit] = useState<Editor>()
  const laneStrip = useLaneScroll(calendar)
  // Resolve focus after the lane/filter change commits. Waiting an extra
  // animation frame can steal focus back from a newer keyboard interaction.
  const [destination, focus] = useState('')
  useLayoutEffect(() => {
    if (!destination) return
    const node = document.getElementById(destination) ?? document.getElementById('planSearch')
    node?.focus({ preventScroll: true })
    node?.scrollIntoView({ block: 'nearest' })
    focus('')
  }, [destination])
  useEffect(() => {
    if (reconcile(s.prefs, s.articles, () => crypto.randomUUID())) s.persist()
    if (s.openRequestedCard) {
      const card = cards.find((c) => c.id === s.openRequestedCard)
      s.openRequestedCard = ''
      if (card) choose(card)
    }
    if (s.boardFocus) {
      const id = s.boardFocus
      s.boardFocus = ''
      filter('')
      query('')
      mode(false)
      focus(id)
    }
  })
  function choose(card: Card, destination?: Destination) {
    edit({ base: { ...card }, destination })
  }
  function reveal(id: string) {
    const card = s.prefs.cards.find((c) => c.id === id)
    if (card && !filtered([card], s.articles, q, status, today).length) {
      filter('')
      query('')
    }
    if (calendar && card?.date) select(card.date.slice(0, 7))
    focus(id)
  }
  function go(redo = false) {
    try {
      const id = history.step(s.prefs, redo)
      if (!id) return
      s.persist()
      reveal(id)
    } catch (e) {
      s.notice(e)
    }
  }
  function assign(id: string, date: string) {
    const c = cards.find((x) => x.id === id)
    if (!c || c.date === date) return
    history.change(s.prefs, id, () => {
      c.date = date
      c.auto = false
    })
    s.persist()
    reveal(id)
  }
  function move(id: string, stage: number, before?: string) {
    over('')
    const c = cards.find((x) => x.id === id)
    if (!c || !stages[stage] || before === id) return
    if (stage > 0 && (!c.articleId || !s.articles.some((e) => e.id === c.articleId))) {
      choose(c, { stage, before })
      return
    }
    history.change(s.prefs, id, () => {
      place(cards, id, { stage, before })
      c.auto = false
    })
    s.persist()
    reveal(id)
  }
  const linked = (c: Card) => s.articles.find((e) => e.id === c.articleId)
  const visible = filtered(cards, s.articles, q, status, today)
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        imeKey(e) ||
        e.altKey ||
        e.defaultPrevented ||
        s.sheet ||
        editing ||
        !(e.ctrlKey || e.metaKey) ||
        (e.target as HTMLElement).closest('input,textarea,select')
      )
        return
      const k = e.key.toLowerCase()
      if (k === 'z' || k === 'y') {
        e.preventDefault()
        go(k === 'y' || e.shiftKey)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function tile(c: Card) {
    const article = linked(c)
    const doc = s.tabs.find((d) => d.id === c.articleId)
    let count = article?.words || 0
    if (doc)
      try {
        count = words(split(doc.raw).body)
      } catch {}
    const status = due(c, today)
    const peers = visible.filter((a) => a.stage === c.stage)
    const index = peers.indexOf(c)
    const dropAfter = (e: React.DragEvent<HTMLElement>) => {
      const box = e.currentTarget.getBoundingClientRect()
      return e.clientY > box.top + box.height / 2
    }
    return (
      <article
        className={'ticket ' + (above === c.id ? 'above' : above === 'after:' + c.id ? 'below' : '')}
        key={c.id}
        tabIndex={0}
        id={c.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(mime, c.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => over('')}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(mime)) return
          e.preventDefault()
          e.stopPropagation()
          over(dropAfter(e) ? 'after:' + c.id : c.id)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          const id = dragKey(e)
          if (id === c.id) {
            over('')
            return
          }
          move(id, c.stage, dropAfter(e) ? peers[index + 1]?.id : c.id)
        }}
        onKeyDown={(e) => {
          if (!e.altKey || !e.key.startsWith('Arrow') || imeKey(e.nativeEvent)) return
          e.preventDefault()
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
            move(c.id, c.stage + (e.key === 'ArrowLeft' ? -1 : 1))
          if (e.key === 'ArrowUp' && index > 0) move(c.id, c.stage, peers[index - 1].id)
          if (e.key === 'ArrowDown' && index + 1 < peers.length)
            move(c.id, c.stage, peers[index + 2]?.id)
        }}
      >
        <div className="row">
          <GripVertical aria-hidden="true" />
          <span className="chip">{c.category || article?.categories[0] || '靈感'}</span>
          <small className="grow">{c.priority ? tr(priorities[c.priority]) : ''}</small>
          <button title="調整計畫" onClick={() => choose(c)}>
            <Settings2 />
          </button>
        </div>
        <button
          className="ticketTitle"
          onClick={() => (article ? s.open(article.path) : c.articleId ? choose(c) : move(c.id, 1))}
        >
          {c.title}
        </button>
        {c.articleId && !article && <small>原稿待拉取或重新連結</small>}
        {article &&
          (article.kind === 'post' || article.slug !== c.title || article.title !== c.title) && (
            <small className="cardSource">
              <NotebookPen />
              {article.kind === 'post' ? '修訂 · ' : ''}
              {article.title === c.title ? article.slug : article.title}
            </small>
          )}
        {s.stateLink.config?.board && !c.auto && (
          <small>{c.localOnly || (article && locked(article.kind)) ? '僅本機' : '完整看板'}</small>
        )}
        {c.notes && <p>{splitRequest(c.notes).text}</p>}
        {c.target > 0 && (
          <>
            <progress value={Math.min(count, c.target)} max={c.target} />
            <small>
              {count} / {c.target} 字
            </small>
          </>
        )}
        <div className="row ticketEnd">
          <button title="退回上一階段" disabled={c.stage === 0} onClick={() => move(c.id, c.stage - 1)}>
            ←
          </button>
          <small className={'grow ' + status}>
            {status === 'late' ? '逾期 ' : status === 'now' ? '今天 ' : ''}
            {c.date || '未排期'}
          </small>
          <button title="移往下一階段" disabled={c.stage === 3} onClick={() => move(c.id, c.stage + 1)}>
            →
          </button>
        </div>
      </article>
    )
  }
  return (
    <>
      <div className="row boardOptions">
        <input
          id="planSearch"
          type="search"
          aria-label="搜尋計畫"
          value={q}
          placeholder="搜尋題目、分類、備忘或原稿"
          onChange={(e) => query(e.target.value)}
        />
        <select value={status} aria-label="篩選計畫" onChange={(e) => filter(e.target.value)}>
          <option value="">所有計畫 · {cards.length}</option>
          <option value="soon">逾期與今天到期</option>
          <option value="late">已逾期 · {cards.filter((c) => due(c, today) === 'late').length}</option>
          <option value="now">今天到期</option>
          <option value="urgent">優先</option>
          <option value="unscheduled">未排期</option>
          <option value="missing">原稿待找回</option>
          {stages.map((name, i) => (
            <option key={name} value={i}>
              {tr(name)}
            </option>
          ))}
        </select>
        <button
          onClick={() => {
            if (!calendar && visible.length && !visible.some((c) => c.date.startsWith(month))) {
              const day = visible
                .map((c) => c.date)
                .filter(Boolean)
                .sort()[0]
              if (day) select(day.slice(0, 7))
            }
            mode(!calendar)
          }}
        >
          <CalendarDays />
          {calendar ? '看板' : '排期'}
        </button>
        <button title="復原移動" disabled={!history.canUndo} onClick={() => go()}>
          <Undo2 />
        </button>
        <button title="重做移動" disabled={!history.canRedo} onClick={() => go(true)}>
          <Redo2 />
        </button>
        <button className="primary" onClick={() => s.show('idea')}>
          <Plus />
          記下靈感
        </button>
      </div>
      {editing && (
        <PlanEditor
          key={editing.base.id}
          {...editing}
          close={() => {
            edit(undefined)
            reveal(editing.base.id)
          }}
        />
      )}
      {calendar ? (
        <Calendar {...{ visible, today, choose, assign, month, select }} />
      ) : (
        <div className="lanes" ref={laneStrip} tabIndex={0} role="region" aria-label="寫作進度看板">
          {stages.map((name, i) => (
            <section
              key={name}
              className={'lane ' + (above === name ? 'over' : '')}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(mime)) return
                e.preventDefault()
                over(name)
              }}
              onDrop={(e) => {
                e.preventDefault()
                move(dragKey(e), i)
              }}
            >
              <h3>
                {tr(name)} <small>{visible.filter((c) => c.stage === i).length}</small>
              </h3>
              {visible.filter((c) => c.stage === i).map(tile)}
            </section>
          ))}
        </div>
      )}
      <p className="mut">
        拖曳卡片或按 Alt 加方向鍵排序、移動。退回靈感會保留原稿。期限只提醒，待發布不會自動推送。
      </p>
    </>
  )
}
function PlanEditor({ base: card, destination, close }: Editor & { close: () => void }) {
  const s = useStudio()
  const ref = useRef<HTMLDialogElement>(null)
  const [stage, change] = useState(destination?.stage ?? card.stage)
  const [category, setCategory] = useState(card.category || '')
  const [id, link] = useState(card.articleId || '')
  const [sharing, share] = useState(card.shared ? card.articleId : '')
  const [error, report] = useState('')
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  const article = s.articles.find((e) => e.id === id)
  const missing = card.articleId && !s.articles.some((e) => e.id === card.articleId)
  const needsDocument = stage > 0 && !id
  const board = s.stateLink.config?.board
  const canShare = !board && !card.localOnly && !!article && !locked(article.kind)
  const [onlyLocal, setLocal] = useState(!!card.localOnly)
  function apply(edited?: Card, where?: Destination) {
    try {
      editPlan(
        s.prefs,
        s.planHistory,
        card,
        edited,
        where,
        !!(destination && !card.articleId && edited?.articleId),
      )
      s.persist()
      close()
    } catch (e) {
      report((e as Error).message)
    }
  }
  async function remove() {
    if (await askStudio('移除這張計畫卡？文章和素材都會保留。', 'remove')) apply()
  }
  return (
    <dialog ref={ref} onCancel={close} className="planEdit">
      <section>
        <h2>{destination ? '移至' + ' ' + tr(stages[stage]) : '調整計畫'}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const val = (name: string) => String(data.get(name) || '').trim()
            if (!val('title')) {
              report('請填寫題目')
              return
            }
            const alias = val('syncTitle')
            if (alias && !syncTitle.safeParse(alias).success)
              return report('請修改同步名稱，勿填入私人資料、本機路徑或密碼。')
            const pending: Card = {
              ...card,
              articleId: id || undefined,
              title: val('title'),
              date: val('date'),
              priority: +val('priority'),
              category: val('category'),
              localOnly: onlyLocal || undefined,
              notes: updatedMemo(card.notes || '', String(data.get('notes') || '')),
              auto: false,
              shareRepo:
                s.stateLink.config?.plans && canShare
                  ? data.has('shared')
                    ? s.stateLink.config.repo
                    : undefined
                  : card.articleId === id
                    ? card.shareRepo
                    : undefined,
              syncTitle:
                s.stateLink.config?.plans && canShare
                  ? (data.has('shared') && alias) || undefined
                  : card.articleId === id
                    ? card.syncTitle
                    : undefined,
              shared:
                s.stateLink.config?.plans && canShare
                  ? data.has('shared')
                  : card.articleId === id
                    ? card.shared
                    : false,
              stage,
              target: +val('target'),
            }
            const where = destination?.stage === stage ? destination : { stage }
            if (needsDocument) {
              if (!s.editable) {
                report('工作區為唯讀，請選擇現有原稿')
                return
              }
              close()
              s.newDoc('', '', { base: card, pending, destination: where })
              return
            }
            if ((destination || stage !== card.stage) && stage > 0 && !article) {
              report('請先拉取原稿，或另選文章')
              return
            }
            apply(pending, destination || card.stage !== stage ? where : undefined)
          }}
        >
          <label>
            題目
            <input required name="title" defaultValue={card.title} />
          </label>
          <TreePicker
            entries={s.articles}
            label="依分類挑選連結文章"
            id="plan-articles"
            choose={(d) => {
              link(d.id)
              report('')
            }}
          />
          <label>
            連結文章或建立修訂計畫
            <select
              name="article"
              value={id}
              onChange={(e) => {
                link(e.target.value)
                report('')
              }}
            >
              <option value="">{stage > 0 ? '＋ 建立新草稿' : '不連結'}</option>
              {missing && <option value={card.articleId}>待找回原稿</option>}
              {s.articles.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title} · {e.slug}
                  {e.kind === 'post' ? '（修訂）' : ''}
                </option>
              ))}
            </select>
          </label>
          {needsDocument && (
            <p className="planHint">
              下一步可選模板和分類。成功建立草稿後才會移動卡片。也可以選擇上方的現有文章。
            </p>
          )}
          {article && <small>{article.path}</small>}
          <div className="row">
            <label>
              階段
              <select
                name="stage"
                value={stage}
                onChange={(e) => {
                  change(+e.target.value)
                  report('')
                }}
              >
                {stages.map((n, i) => (
                  <option key={n} value={i}>
                    {tr(n)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              優先度
              <select name="priority" defaultValue={card.priority || 0}>
                {priorities.map((n, i) => (
                  <option key={n} value={i}>
                    {tr(n)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <CategoryField plan entries={s.articles} value={category} onChange={setCategory} />
          <div className="row">
            <label>
              預定日期
              <input type="date" name="date" defaultValue={card.date} />
            </label>
            <label>
              字數目標
              <input type="number" min="0" max="100000000" name="target" defaultValue={card.target} />
            </label>
          </div>
          {s.stateLink.config?.plans && canShare && (
            <>
              <label className="row">
                <input
                  type="checkbox"
                  key={id}
                  name="shared"
                  checked={id === sharing}
                  onChange={(e) => share(e.target.checked ? id : '')}
                />
                同步此卡的文章識別、階段、期限、篇序、優先度與字數目標。
              </label>
              {id === sharing && (
                <label>
                  同步名稱（選填）
                  <input
                    name="syncTitle"
                    maxLength={120}
                    defaultValue={card.articleId === id ? card.syncTitle : ''}
                    placeholder="留白只同步進度，不傳題名"
                  />
                  <small>只傳這裡另填的名稱。其他裝置仍會保留自訂的本機題目。</small>
                </label>
              )}
            </>
          )}
          <label>
            私人備忘
            <textarea
              name="notes"
              rows={3}
              defaultValue={splitRequest(card.notes || '').text}
              maxLength={50000 - splitRequest(card.notes || '').suffix.length}
            />
          </label>
          {(!s.stateLink.config || board || card.localOnly) && (
            <label className="row">
              <input
                type="checkbox"
                name="localOnly"
                checked={onlyLocal}
                onChange={(e) => setLocal(e.target.checked)}
              />
              只留本機，不加入完整看板同步
            </label>
          )}
          <small>
            {board && !onlyLocal && !(article && locked(article.kind))
              ? '標題、分類與備忘會同步到私人設定庫。'
              : '備忘只留在這台裝置。'}
            調整計畫不會發布或撤下文章。
          </small>
          {board && onlyLocal && card.shared && !card.localOnly && (
            <small className="cloudNotice">
              {tr('這台裝置會停止同步這張卡。遠端和其他裝置上的版本會保留。')}
            </small>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="row planActions">
            <button type="button" onClick={remove}>
              移除計畫
            </button>
            <span className="grow" />
            <button type="button" onClick={close}>
              取消
            </button>
            <button className="primary">
              {needsDocument ? (
                <>
                  <FilePlus2 />
                  下一步 · 建立草稿
                </>
              ) : (
                '套用計畫'
              )}
            </button>
          </div>
        </form>
      </section>
    </dialog>
  )
}
