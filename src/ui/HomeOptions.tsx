import { useEffect, useState, useLayoutEffect, useRef } from 'react'
import MarkdownIt from 'markdown-it'
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
import { split } from '../shared/model'
import { parse } from 'yaml'
import { ArrowUp, ArrowDown, Trash2, Plus } from 'lucide-react'
import { api, useStudio } from './studio'
import { itemCommands } from './design-actions'
import { homeDefaults, type Appearance } from '../shared/appearance-schema'
import { tr } from './i18n'
import { imeKey } from './composition'

type Home = NonNullable<Appearance['home']>
// Match FragmentShelf's rendered paragraph boundaries. A tight list has inline
// tokens but no <p>. Never attach the parsed HTML or its media to a document.
function excerptLines(body: string) {
  const html = new MarkdownIt({ html: true, breaks: true }).render(body)
  type Node = DefaultTreeAdapterMap['node']
  function text(node: Node): string {
    if ('value' in node) return node.value
    if ('tagName' in node && node.tagName === 'br') return '\n'
    return 'childNodes' in node ? node.childNodes.map(text).join('') : ''
  }
  const lines: string[] = []
  function visit(node: Node) {
    if ('tagName' in node && node.tagName === 'p') {
      for (const line of text(node).split('\n')) {
        if (line.trim()) lines.push(line.trimEnd())
      }
    } else if ('childNodes' in node) node.childNodes.forEach(visit)
  }
  visit(parseFragment(html))
  return lines
}

function RangePicker({
  path,
  range,
  choose,
}: {
  path: string
  range?: Home['storyRange']
  choose: (r: Home['storyRange']) => void
}) {
  const openDraft = useStudio().tabs.find((tab) => tab.path === path)?.raw
  const [lines, list] = useState<string[]>([])
  const rows = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    const read = openDraft == null ? api('read', path) : Promise.resolve({ raw: openDraft })
    void read
      .then((doc) => {
        if (!alive) return
        list(excerptLines(split(doc.raw).body))
      })
      .catch(() => {
        if (alive) list([])
      })
    return () => {
      alive = false
    }
  }, [path, openDraft])
  const first = Math.min(lines.length, Math.max(1, range?.start ?? 1))
  const [cursor, setCursor] = useState<number>()
  const current = cursor ?? first
  // Reveal the active line without scrolling the settings dialog.
  function reveal(line: number) {
    const box = rows.current
    const target = box?.children[line - 1]
    if (!box || !target) return
    const rect = target.getBoundingClientRect()
    const view = box.getBoundingClientRect()
    if (rect.top < view.top) box.scrollTop += rect.top - view.top
    else if (rect.bottom > view.bottom) box.scrollTop += rect.bottom - view.bottom
  }
  useLayoutEffect(() => reveal(current), [current, !!range])
  // Keep the original anchor on repeated Shift selections in either direction.
  const anchor = useRef<number | null>(null)
  function selectLine(line: number, extend: boolean) {
    if (!range || line < 1 || line > lines.length) return
    const origin = extend ? (anchor.current ?? first) : line
    anchor.current = origin
    const end = Math.max(origin - 23, Math.min(origin + 23, line))
    if (end === current) reveal(end)
    setCursor(end)
    const target = rows.current?.children[end - 1]
    if (target instanceof HTMLButtonElement) target.focus({ preventScroll: true })
    choose({
      start: Math.min(origin, end),
      lines: extend ? Math.abs(origin - end) + 1 : Math.min(range.lines, lines.length - line + 1),
    })
  }
  function editRange(value: Home['storyRange']) {
    anchor.current = null
    setCursor(undefined)
    choose(value)
  }
  return (
    <div className="storyPicker box">
      <label>
        <input
          type="checkbox"
          checked={!!range}
          onChange={(e) => editRange(e.target.checked ? { start: 1, lines: 5 } : undefined)}
        />
        自行選取節錄範圍
      </label>
      {!range ? (
        <small>優先使用文庫摘句，沒有摘句才取開頭。</small>
      ) : (
        <>
          <div className="lookGrid">
            <label>
              起始行
              <input
                type="number"
                min={1}
                max={100000}
                data-story-range="start"
                value={range.start}
                onChange={(e) => editRange({ ...range, start: +e.target.value })}
              />
            </label>
            <label>
              擷取行數
              <input
                type="number"
                min={1}
                max={24}
                data-story-range="lines"
                value={range.lines}
                onChange={(e) => editRange({ ...range, lines: +e.target.value })}
              />
            </label>
          </div>
          <p>點選或用 ↑ ↓ 移動起點，按住 Shift 延伸選取，最多 24 行。只計正文非空行。</p>
          <div className="storyLines" ref={rows} role="group" aria-label={tr('節錄行')}>
            {lines.map((line, i) => (
              <button
                key={i}
                type="button"
                tabIndex={i + 1 === current ? 0 : -1}
                aria-pressed={i + 1 >= range.start && i + 1 < range.start + range.lines}
                onClick={(e) => selectLine(i + 1, e.shiftKey)}
                onKeyDown={(e) => {
                  if (imeKey(e.nativeEvent) || e.ctrlKey || e.metaKey || e.altKey) return
                  const next = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: lines.length - 1 }[
                    e.key
                  ]
                  if (next === undefined) return
                  e.preventDefault()
                  selectLine(next + 1, e.shiftKey)
                }}
              >
                <small>{i + 1}</small>
                <span>{line}</span>
              </button>
            ))}
          </div>
          {range.start > lines.length && <small>超出可預覽範圍，請核對起始行。</small>}
        </>
      )}
    </div>
  )
}
export function HomeOptions({
  data,
  change,
}: {
  data: Appearance
  change: (v: Partial<Appearance>) => void
}) {
  const s = useStudio()
  const v: Home = data.home ?? { ...homeDefaults, links: [] }
  const set = (patch: Partial<Home>) => change({ home: { ...v, ...patch } })
  const [notes, list] = useState<{ id: string; title?: string; text: string; state: string }[]>([])
  const [error, fail] = useState(false)
  useEffect(() => {
    let live = true
    void api('read', 'source/stickies/stickies.yml')
      .then((file) => {
        if (live) list(parse(file.raw).notes.filter((row: { state: string }) => row.state === 'public'))
      })
      .catch(() => {
        if (live) fail(true)
      })
    return () => {
      live = false
    }
  }, [])
  const fragments = s.entries.filter(
    (e) => e.kind === 'post' && !e.error && !e.unpublished && e.categories[0] === 'Fragments',
  )
  const cards = [
    ['board', '便利貼'],
    ['fragments', '碎片'],
  ] as const
  const update = (i: number, patch: Partial<Home['links'][number]>) =>
    set({ links: v.links.map((a, k) => (i === k ? { ...a, ...patch } : a)) })
  const added = useRef(false)
  const focus = (i: number) => document.querySelector<HTMLInputElement>('#hero-item-' + i)?.select()
  useLayoutEffect(() => {
    if (added.current) {
      added.current = false
      focus(v.links.length - 1)
    }
  }, [v.links.length])
  return (
    <div className="homePrefs">
      <h3>首頁側欄</h3>
      <div className="lookGrid">
        {cards.map(([key, name]) => {
          const board = key === 'board',
            field = board ? 'note' : 'story'
          const items = board
            ? notes.map((n) => [n.id, n.title || n.text.slice(0, 46)])
            : fragments.map((e) => [e.slug, e.title])
          return (
            <div key={key}>
              <label>
                {tr(name)}
                <select
                  id={key + '-mode'}
                  value={v[key]}
                  onChange={(e) => set({ [key]: e.target.value })}
                >
                  <option value="latest">只顯示最新</option>
                  <option value="rotate">輪播</option>
                  <option value="random">隨機開始輪播</option>
                  <option value="fixed">指定內容</option>
                  <option value="link">只顯示前往連結</option>
                </select>
              </label>
              {v[key] === 'fixed' && (
                <label>
                  {board ? tr('公開便利貼') : tr('已發表的碎片')}
                  <select
                    data-home-item={field}
                    value={v[field]}
                    onChange={(e) =>
                      set(
                        board
                          ? { note: e.target.value }
                          : { story: e.target.value, storyRange: undefined },
                      )
                    }
                  >
                    <option value="">請選擇</option>
                    {v[field] && !items.some(([id]) => id === v[field]) && (
                      <option value={v[field]}>{tr('找不到指定內容，僅顯示入口')}</option>
                    )}
                    {items.map(([id, title]) => (
                      <option key={id} value={id}>
                        {title} · {id}
                      </option>
                    ))}
                  </select>
                  {board && error && <small>無法讀取便利貼</small>}
                </label>
              )}
            </div>
          )
        })}
      </div>
      {v.fragments === 'fixed' &&
        fragments
          .filter((f) => f.slug === v.story)
          .map((f) => (
            <RangePicker
              key={f.id}
              path={f.path}
              range={v.storyRange}
              choose={(storyRange) => set({ storyRange })}
            />
          ))}
      {['rotate', 'random'].some((m) => m === v.board || m === v.fragments) && (
        <small>兩張卡各自切換。自動播放和每則秒數可在「品牌、首頁與閱讀版面」調整。</small>
      )}
      <p>只擷取已公開的內容。指定項目下架後，首頁只保留入口。</p>
      <h3>封面連結</h3>
      <label>
        <input
          type="checkbox"
          checked={v.boardLink}
          onChange={(e) => set({ boardLink: e.target.checked })}
        />
        在封面顯示便利貼入口
      </label>
      <p>可加上站內路徑、頁內錨點或完整網址。用 Alt + ↑ ↓ 調整順序。</p>
      {v.links.map((item, i) => {
        const move = (j: number) => {
          const links = v.links.slice()
          links.splice(j, 0, ...links.splice(i, 1))
          set({ links })
          requestAnimationFrame(() => document.getElementById('hero-row-' + j)?.focus())
        }
        const up = i > 0 ? () => move(i - 1) : undefined,
          down = i + 1 < v.links.length ? () => move(i + 1) : undefined
        const remove = () => set({ links: v.links.filter((_, j) => i !== j) })
        return (
          <div
            key={i}
            tabIndex={0}
            id={'hero-row-' + i}
            className="box"
            {...itemCommands({ rename: () => focus(i), remove, up, down })}
          >
            <div className="lookGrid">
              <label>
                連結文字
                <input
                  id={'hero-item-' + i}
                  maxLength={36}
                  value={item.label}
                  onChange={(e) => update(i, { label: e.target.value })}
                />
              </label>
              <label>
                網址
                <input
                  id={'hero-url-' + i}
                  value={item.href}
                  placeholder="/about/ · https://…"
                  onChange={(e) => update(i, { href: e.target.value })}
                />
              </label>
            </div>
            {(!item.label.trim() || !item.href.trim()) && <small>請填寫連結文字和網址</small>}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <label style={{ marginRight: 'auto' }}>
                <input
                  type="checkbox"
                  checked={item.newTab}
                  onChange={(e) => update(i, { newTab: e.target.checked })}
                />
                另開分頁
              </label>
              <button title="上移" disabled={!up} onClick={up}>
                <ArrowUp />
              </button>
              <button title="下移" disabled={!down} onClick={down}>
                <ArrowDown />
              </button>
              <button title="移除" onClick={remove}>
                <Trash2 />
              </button>
            </div>
          </div>
        )
      })}
      <button
        className="outline"
        disabled={v.links.length >= 12}
        onClick={() => {
          added.current = true
          set({ links: [...v.links, { label: '', href: '', newTab: false }] })
        }}
      >
        <Plus />
        新增封面連結
      </button>
    </div>
  )
}
