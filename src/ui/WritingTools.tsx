import { tr } from './i18n'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { Check, CheckCheck, ArrowUpRight, Trash2, BookOpen, Plus } from 'lucide-react'
import { parser, GFM } from '@lezer/markdown'
import { article, split, words, type Opened } from '../shared/model'
import { FontPicker } from './FontPicker'
import { itemCommands, usePanelHistory } from './design-actions'
import { useRef } from 'react'
import { ColorTweaks } from './ColorTweaks'
import { styles, standard, type Layout } from '../shared/writing-layout'
import { goToLine, jump, watchCaret, readCaret } from './TextEditor'
import { useStudio } from './studio'
import { askStudio } from './Confirm'
import './paper.css'

const tones = { violet: '霧紫', lagoon: '湖水', amber: '暖沙', rose: '暮櫻', sky: '晴空' }
const faces = { default: '原始字型', sans: '無襯線', serif: '明體', mono: '等寬', ink: '手寫' }
const switches = {
  numbers: '行號',
  activeLine: '標示目前行',
  folding: '摺疊段落',
  wrap: '自動折行',
  trailing: '標示行尾空白',
  matches: '標示相同選字',
  media: '文章素材欄',
  hints: '編輯提示',
}
export function LayoutPanel() {
  const s = useStudio()
  const { layout: p, layouts } = s.prefs
  const [initial] = useState(p)
  const [name, rename] = useState('')
  const [message, note] = useState('')
  const past = useRef<{ layout: Layout; layouts: typeof layouts }[]>([]),
    future = useRef<typeof past.current>([])
  function record() {
    past.current.push({ layout: p, layouts })
    if (past.current.length > 60) past.current.shift()
    future.current = []
  }
  function rewind(back: boolean) {
    const step = (back ? past : future).current.pop()
    if (!step) return
    ;(back ? future : past).current.push({ layout: p, layouts })
    Object.assign(s.prefs, step)
    rename('')
    retitle('')
    s.persist()
  }
  usePanelHistory('.paperConfig', rewind)
  const [renaming, retitle] = useState('')
  async function discard(x: (typeof layouts)[number]) {
    if (!(await askStudio('移除本機版面「' + x.name + '」？原稿不會變更。', 'discard'))) return
    record()
    s.prefs.layouts = layouts.filter((y) => y !== x)
    s.persist()
    if (name === x.name) rename('')
    retitle('')
    note('已移除「' + x.name + '」')
  }
  function set(patch: Partial<Layout>) {
    record()
    s.prefs.layout = { ...p, ...patch }
    if (!s.prefs.layout.colors) delete s.prefs.layout.colors
    s.persist()
    note('')
  }
  const same = (layout: Layout) =>
    Object.keys(standard).every((k) => p[k as keyof Layout] === layout[k as keyof Layout]) &&
    p.family === layout.family &&
    JSON.stringify(p.colors) === JSON.stringify(layout.colors)
  const selected = layouts.find((x) => x.name === name.trim())
  const save = async () => {
    const key = name.trim()
    if (!key) return
    if (Object.hasOwn(styles, key)) return note('請取一個和內建版面不同的名字。')
    if (renaming) {
      if (selected) return note('請使用不同的名稱。')
      record()
      s.prefs.layouts = layouts.map((x) => (x.name === renaming ? { ...x, name: key } : x))
      s.persist()
      retitle('')
      rename('')
      return
    }
    if (selected && !(await askStudio('更新本機版面「' + key + '」？', 'replace'))) return
    if (!selected && layouts.length >= 12) return note('已存滿 12 組。可以更新同名版面。')
    record()
    s.prefs.layouts = [...layouts.filter((x) => x.name !== key), { name: key, layout: { ...p } }]
    s.persist()
    rename('')
    note('已儲存「' + key + '」')
  }
  return (
    <div className="paperConfig">
      <div className="paperChips">
        {Object.entries(styles).map(([label, value]) => (
          <button
            key={label}
            aria-pressed={same(value)}
            onClick={() => set({ family: undefined, colors: undefined, ...value })}
          >
            {tr(label)}
          </button>
        ))}
      </div>
      <div className="paperSample">
        <small>ASTERQUIRE　 /　 {tr(tones[p.accent])}</small>
        <div>
          標題與內文的距離
          <br />
          行與行之間，留一點空白。
          <br />
          Aa Bb Cc　0123
        </div>
        <small>Markdown　 ·　 KaTeX　 ·　 01 / 05</small>
      </div>
      <div className="paperChips">
        {(Object.keys(tones) as (keyof typeof tones)[]).map((t) => (
          <button key={t} aria-pressed={p.accent === t} onClick={() => set({ accent: t })}>
            <i data-swatch={t} />
            {tr(tones[t])}
          </button>
        ))}
      </div>
      <ColorTweaks layout={p} light={s.prefs.light} change={(colors) => set({ colors })} />
      <div className="row">
        <b className="grow">指定本機字型</b>
        <button title="復原版面 · Ctrl+Z" disabled={!past.current.length} onClick={() => rewind(true)}>
          復原
        </button>
        <button
          title="重做版面 · Ctrl+Y"
          disabled={!future.current.length}
          onClick={() => rewind(false)}
        >
          重做
        </button>
      </div>
      <FontPicker value={p.family} change={(family) => set({ family })} editor label="指定本機字型" />
      <div className="paperGrid">
        <label>
          編輯字型
          <select value={p.face} onChange={(e) => set({ face: e.target.value as Layout['face'] })}>
            {Object.entries(faces).map(([v, label]) => (
              <option key={v} value={v}>
                {tr(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tab 縮排
          <select value={p.tab} onChange={(e) => set({ tab: Number(e.target.value) as Layout['tab'] })}>
            {[2, 4, 8].map((n) => (
              <option key={n} value={n}>
                {n} 格
              </option>
            ))}
          </select>
        </label>
        <label>
          正文寬度
          <select value={p.measure} onChange={(e) => set({ measure: Number(e.target.value) })}>
            {[0, 28, 36, 42, 48, 60, 80].map((n) => (
              <option key={n} value={n}>
                {n ? '約 ' + n + ' 字' : '跟隨視窗'}
              </option>
            ))}
          </select>
        </label>
        <div>
          <div className="row">
            <label htmlFor="trackingRange" className="grow">
              字距　{p.tracking}%
            </label>
            <button
              className="resetPref"
              type="button"
              disabled={p.tracking === standard.tracking}
              onClick={() => set({ tracking: standard.tracking })}
              aria-label="還原字距"
              title="還原字距"
            >
              ↺
            </button>
          </div>
          <input
            type="range"
            id="trackingRange"
            min="0"
            max="15"
            value={p.tracking}
            onChange={(e) => set({ tracking: +e.target.value })}
          />
        </div>
      </div>
      <div className="paperGrid toggles">
        {(Object.keys(switches) as (keyof typeof switches)[]).map((k) => (
          <label key={k}>
            <input type="checkbox" checked={p[k]} onChange={(e) => set({ [k]: e.target.checked })} />
            {tr(switches[k])}
          </label>
        ))}
      </div>
      <div>
        <div className="row">
          <label className="grow" htmlFor="speedRange">
            估計閱讀速度　{p.readingSpeed} 字／分鐘
          </label>
          <button
            className="resetPref"
            type="button"
            disabled={p.readingSpeed === standard.readingSpeed}
            onClick={() => set({ readingSpeed: standard.readingSpeed })}
            aria-label="還原閱讀速度"
            title="還原閱讀速度"
          >
            ↺
          </button>
        </div>
        <input
          id="speedRange"
          type="range"
          min="100"
          max="1000"
          step="25"
          value={p.readingSpeed}
          onChange={(e) => set({ readingSpeed: +e.target.value })}
        />
      </div>
      <b>我的版面</b>
      {layouts.length > 0 && (
        <div className="paperChips">
          {layouts.map((x) => (
            <div
              key={x.name}
              className="paperPair"
              {...itemCommands({
                rename: () => {
                  retitle(x.name)
                  rename(x.name)
                  requestAnimationFrame(() =>
                    document.querySelector<HTMLInputElement>('[data-layout-name]')?.select(),
                  )
                },
                remove: () => discard(x),
              })}
            >
              <button
                aria-pressed={same(x.layout)}
                onClick={() => {
                  set({ family: undefined, colors: undefined, ...x.layout })
                  retitle('')
                  rename(x.name)
                }}
              >
                {x.name}
              </button>
              <button aria-label={'刪除版面 ' + x.name} onClick={() => discard(x)}>
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <input
          value={name}
          onChange={(e) => rename(e.target.value)}
          maxLength={24}
          placeholder="輸入名稱，保留這組設定"
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && e.key === 'Escape' && renaming) {
              e.stopPropagation()
              e.preventDefault()
              retitle('')
              rename('')
            }
          }}
          data-layout-name aria-label="版面名稱"
        />
        <button disabled={!name.trim()}>
          <Plus />
          {renaming ? '儲存版面名稱' : selected ? '更新版面' : '另存版面'}
        </button>
      </form>
      {message && <small role="status">{message}</small>}
      <small>
        不影響 Blog。字級和行距沿用全域偏好。手寫體缺字會改用系統字型。
        {s.stateLink.config?.paper ? '目前版面已勾選同步。' : '目前版面只留本機。'}
        {s.stateLink.config?.presets ? '我的版面已勾選同步。' : '我的版面只留本機。'}
      </small>
      <div className="row">
        <button
          onClick={() => set({ family: undefined, colors: undefined, ...initial })}
          disabled={same(initial)}
        >
          還原開啟時的版面
        </button>
        <div className="grow" />
        <button className="primary" onClick={() => s.show('')}>
          <Check />
          完成
        </button>
      </div>
    </div>
  )
}

const markdown = parser.configure(GFM)
function manuscript(doc: Opened) {
  try {
    return split(doc.raw).body.replace(/\r\n/g, '\n')
  } catch {
    return ''
  }
}
function tasks(text: string) {
  const rows: { line: number; label: string; done: boolean }[] = []
  const starts = [0]
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1)
  let line = 0
  markdown.parse(text).iterate({
    enter(node) {
      if (node.name !== 'TaskMarker') return
      while (starts[line + 1] <= node.from) line++
      rows.push({
        line: line + 1,
        done: text[node.from + 1] !== ' ',
        label: text.slice(node.to, starts[line + 1] ?? text.length).trim(),
      })
    },
  })
  return rows
}
export function WritingStatus({ doc }: { doc: Opened }) {
  const s = useStudio()
  const pos = useSyncExternalStore(watchCaret, readCaret)
  const count = useMemo(() => words(manuscript(doc)), [doc.raw])
  const target = s.prefs.cards.find((c) => c.articleId === doc.id)?.target
  return (
    <span className="writingStatus">
      <button onClick={goToLine} title="跳至行號 Ctrl+Alt+G" aria-label="跳至行號">
        {pos.line} 行 {pos.column} 欄
      </button>
      <button onClick={() => s.show('statistics')} aria-label="寫作進度" title="字數、閱讀時間與待辦">
        {pos.selected
          ? '選取 ' + pos.selected.toLocaleString() + ' 字元'
          : count.toLocaleString() + (target ? ' / ' + target.toLocaleString() : '') + ' 字'}
      </button>
    </span>
  )
}
export function Statistics({ doc }: { doc: Opened }) {
  const s = useStudio()
  const body = useMemo(() => manuscript(doc), [doc.raw])
  const list = useMemo(() => tasks(body), [body])
  const [all, show] = useState(false)
  const count = words(body),
    speed = s.prefs.layout.readingSpeed
  const card = s.prefs.cards.find((c) => c.articleId === doc.id)
  const [goal, change] = useState(String(card?.target || ''))
  const [saved, mark] = useState(false)
  const done = list.filter((t) => t.done).length
  const update = () => {
    const target = Number(goal)
    if (!Number.isInteger(target) || target < 0 || target > 100000000 || (!card && !target)) return
    const id = card?.id || crypto.randomUUID()
    s.planHistory.change(s.prefs, id, () => {
      if (card) {
        card.target = target
        if (card.auto && !card.shared) {
          card.auto = false
          card.localOnly = true
        }
      } else
        s.prefs.cards.push({
          id,
          title: doc.title,
          articleId: doc.id,
          localOnly: true,
          stage: 1,
          target,
          date: '',
          notes: '',
        })
    })
    s.persist()
    mark(true)
  }
  return (
    <div className="paperConfig statsView">
      <div className="paperSample">
        <small>{doc.title}</small>
        <strong>{count.toLocaleString()} 字</strong>
        <span>
          <BookOpen /> 約 {Math.ceil(count / speed)} 分鐘　·　{body ? body.split('\n').length : 0} 行
        </span>
      </div>
      <small>
        同寫作計畫，依正文中的漢字和英數詞組估算，包含程式碼，不計 YAML。閱讀速度為每分鐘 {speed} 字。
      </small>
      {article(doc.kind) && s.editable && (
        <>
          <b>寫作計畫</b>
          {!!card?.target && (
            <>
              <progress value={Math.min(count, card.target)} max={card.target} />
              <span>
                {count >= card.target
                  ? '已達標'
                  : '尚差 ' + (card.target - count).toLocaleString() + ' 字'}
                　·　目標 {card.target.toLocaleString()} 字
              </span>
            </>
          )}
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              update()
            }}
          >
            <input
              type="number"
              aria-label="字數目標"
              placeholder="字數目標"
              min={card ? 0 : 1}
              max={100000000}
              step="1"
              required
              value={goal}
              onChange={(e) => {
                change(e.target.value)
                mark(false)
              }}
            />
            <button disabled={!goal || Number(goal) === card?.target}>
              {card ? '更新目標' : '建立計畫'}
            </button>
          </form>
          <small role="status">
            {saved ? '已更新。' : ''}
            {card
              ? (card.shared || (s.stateLink.config?.board && !card.localOnly && !card.auto)
                  ? '這張卡片會依 Asterquire Cloud 設定同步。'
                  : '已連結本機計畫。') + ' 設為 0 可取消目標，保留卡片。'
              : '建立後會在寫作計畫加入本機卡片。'}
          </small>
        </>
      )}
      <div className="row">
        <b className="grow">
          勾選清單　{done} / {list.length}
        </b>
        {done > 0 && (
          <button aria-pressed={all} onClick={() => show(!all)}>
            {all ? '只看待辦' : '顯示已完成'}
          </button>
        )}
      </div>
      {done === list.length && !all && (
        <small>{done ? '這篇的待辦都完成了。' : '用 - [ ] 寫下待辦，之後可從這裡跳回原文。'}</small>
      )}
      <div className="taskLinks">
        {list
          .filter((t) => all || !t.done)
          .map((t) => (
            <button
              key={t.line}
              onClick={() => {
                if (doc !== s.current) return
                const offset = s.raw
                  ? doc.raw.replace(/\r\n/g, '\n').split('\n').length - body.split('\n').length
                  : 0
                flushSync(() => s.show(''))
                jump(offset + t.line)
              }}
            >
              {t.done ? <CheckCheck /> : <ArrowUpRight />}
              <span>{t.label || '空白待辦'}</span>
              <small>第 {t.line} 行</small>
            </button>
          ))}
      </div>
      <button onClick={() => s.show('layout')}>調整寫作版面與閱讀速度</button>
    </div>
  )
}
