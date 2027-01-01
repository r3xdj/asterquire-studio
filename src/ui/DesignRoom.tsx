import { isEnglish, tr } from './i18n'
import { itemCommands, usePanelHistory } from './design-actions'
import { useFaces } from './FontPicker'
import { useState, useRef } from 'react'
import {
  ArrowUp,
  ArrowDown,
  Trash2,
  BookOpen,
  Type,
  Palette,
  Braces,
  LayoutGrid,
  SlidersHorizontal,
  Rocket,
  UserRound,
  SwatchBook,
  Undo2,
  Redo2,
  Image as Landscape,
} from 'lucide-react'
import {
  appearanceSchema,
  resolveModules,
  type Appearance,
  pageNames,
  switchNames,
  featureDefault,
  pageIds,
} from '../shared/appearance-schema'
import { type Opened, noteSlug } from '../shared/model'
import { HomeOptions } from './HomeOptions'
import { api, useStudio } from './studio'
import { ModuleRoom, vocabulary } from './ModuleRoom'
import type { Results } from '../shared/api'
import './module-room.css'
import { Comparison } from './Sheets'
import { SiteImageField } from './SiteImageField'
import { FontRoom } from './FontRoom'
import { Styles } from './StyleRoom'
import { ThemeKit } from './ThemeKit'
import { IdentityRoom } from './IdentityRoom'
import { navigationFile } from '../shared/composer'
import './design-room.css'
import { VisualDesigner } from './VisualDesigner'
import { revealControl } from './RepairLink'
import { presentation } from '../shared/site-settings'

const panels = [
  ['字型', Type],
  ['區塊', Palette],
  ['語法', Braces],
  ['頁面', LayoutGrid],
  ['功能', SlidersHorizontal],
  ['首頁與字卡', BookOpen],
  ['發布', Rocket],
  ['封面', Landscape],
  ['套組', SwatchBook],
  ['署名', UserRound],
] as const
type Change = (patch: Partial<Appearance>) => void
type Props = { data: Appearance; change: Change }
function move<T>(list: T[], i: number, j: number) {
  const copy = list.slice()
  copy.splice(j, 0, ...copy.splice(i, 1))
  return copy
}
function Pages({ data, change, dirty }: Props & { dirty: boolean }) {
  const studio = useStudio()
  const layout = navigationFile(studio.entries)
  const set = (i: number, patch: Partial<Appearance['pages'][number]>) =>
    change({ pages: data.pages.map((p, n) => (i === n ? { ...p, ...patch } : p)) })
  function usePreset(ids: string[]) {
    change({
      pages: pageIds.map((id) => ({
        ...data.pages.find((p) => p.id === id)!,
        enabled: true,
        nav: ids.includes(id),
      })),
    })
  }
  return (
    <>
      <p>
        「啟用」控制頁面是否開放，停用後舊網址導回首頁。只取消「導覽」會保留頁面與直接連結。獨立頁可在「額外導覽連結」加入。
      </p>
      {studio.entries.some((e) => e.path === layout) && (
        <div className="row wrap">
          <button
            type="button"
            className="outline"
            disabled={dirty}
            onClick={async () => {
              studio.show('')
              await studio.open(layout, 'compose')
            }}
          >
            管理額外導覽連結 ↗
          </button>
          {dirty && <small>請先套用本頁的變更，或重設表單再切換。</small>}
        </div>
      )}
      <div className="row">
        <small>導覽範本</small>
        <button onClick={() => usePreset(pageIds.slice(0, 8))}>原站</button>
        <button onClick={() => usePreset(['articles', 'map', 'projects', 'resources', 'about'])}>
          技術筆記
        </button>
        <button onClick={() => usePreset(['articles', 'library', 'stickies', 'about'])}>
          文學書房
        </button>
      </div>
      <small>套用範本會重新啟用內建頁並重排導覽，保留已填名稱。</small>
      <div className="menuSample">
        {data.pages
          .filter((p) => p.nav && p.enabled)
          .map((p) => (
            <span key={p.id}>{p.label || tr(pageNames[p.id])}</span>
          ))}
      </div>
      {data.pages.map((p, i) => {
        const name = pageNames[p.id]
        return (
          <div
            className="pageLine"
            key={p.id}
            data-off={!p.enabled}
            tabIndex={0}
            {...itemCommands({
              rename: () =>
                document
                  .querySelectorAll<HTMLInputElement>(
                    '.designRoom .pageLine input:not([type=checkbox])',
                  )
                  [i]?.select(),
              remove: p.id === 'articles' || !p.enabled ? undefined : () => set(i, { enabled: false }),
              removeTitle: '停用頁面',
              up: i ? () => change({ pages: move(data.pages, i, i - 1) }) : undefined,
              down:
                i + 1 < data.pages.length
                  ? () => change({ pages: move(data.pages, i, i + 1) })
                  : undefined,
            })}
          >
            <span>{tr(name)}</span>
            <input
              placeholder={tr(name)}
              maxLength={18}
              aria-label={tr(name) + (isEnglish() ? ' · ' : '') + tr('導覽名稱')}
              value={p.label ?? ''}
              onChange={(e) => set(i, { label: e.target.value || undefined })}
            />
            <label>
              <input
                type="checkbox"
                data-repair={p.id === 'stickies' ? 'stickies-page' : undefined}
                checked={p.enabled}
                disabled={p.id === 'articles'}
                aria-label={tr(name) + (isEnglish() ? ' · ' : '') + tr('啟用')}
                onChange={(e) => set(i, { enabled: e.target.checked })}
              />
              啟用
            </label>
            <label>
              <input
                type="checkbox"
                disabled={!p.enabled}
                checked={p.nav && p.enabled}
                aria-label={tr(name) + (isEnglish() ? ' · ' : '') + tr('導覽')}
                onChange={(e) => set(i, { nav: e.target.checked })}
              />
              導覽
            </label>
            <button
              title={tr(name) + (isEnglish() ? ' · ' : '') + tr('上移')}
              disabled={!i}
              onClick={() => change({ pages: move(data.pages, i, i - 1) })}
            >
              <ArrowUp />
            </button>
            <button
              title={tr(name) + (isEnglish() ? ' · ' : '') + tr('下移')}
              disabled={i === data.pages.length - 1}
              onClick={() => change({ pages: move(data.pages, i, i + 1) })}
            >
              <ArrowDown />
            </button>
          </div>
        )
      })}
      <p>
        停用的是頁面入口，不會移除單篇文章或原始檔。獨立頁的編排工具另提供自我介紹、作品展示與資源清單範本。
      </p>
    </>
  )
}
const featureGroups = [
  ['工具列', ['search', 'rss', 'theme']],
  ['社群與首頁', ['comments', 'contributions', 'timeline', 'profile']],
  [
    '文章資訊',
    [
      'articleTrail',
      'articleAuthor',
      'articleDate',
      'articleDeck',
      'minutes',
      'articleWords',
      'articlePermalink',
    ],
  ],
  ['閱讀', ['toc', 'tocNumbers', 'tocProgress', 'tocTop', 'proofOpen', 'locate']],
  ['系列與關聯', ['series', 'seriesOpen', 'seriesNext', 'backlinks', 'related']],
  ['程式碼', ['copy', 'zoom', 'fold']],
] as const
type Feature = keyof typeof switchNames
function Features({ data, change }: Props) {
  const [query, search] = useState('')
  const enabled = (k: Feature) => data.features[k] ?? featureDefault(k)
  const groups = featureGroups
    .map(([title, keys]) => ({
      title,
      keys: keys.filter((k) =>
        [title, tr(title), switchNames[k], tr(switchNames[k]), k]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
    }))
    .filter((g) => g.keys.length)
  function set(keys: readonly Feature[], value?: boolean) {
    const features = { ...data.features }
    for (const k of keys)
      if (value == null || value === featureDefault(k)) delete features[k]
      else features[k] = value
    change({ features })
  }
  return (
    <>
      <p>只調整這個網站。隱藏工具列入口後，RSS 和搜尋索引仍會生成。</p>
      <input
        type="search"
        aria-label="搜尋顯示選項"
        placeholder="找設定，例如目錄、字數、系列…"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {!groups.length && (
        <p>
          沒有符合的選項。<button onClick={() => search('')}>清除搜尋</button>
        </p>
      )}
      {groups.map(({ title, keys }) => (
        <section key={title} className="designPane">
          <div className="row">
            <b className="grow">{tr(title)}</b>
            <small>
              {keys.filter(enabled).length} / {keys.length} 已開啟
            </small>
            <button disabled={!keys.some((k) => data.features[k] != null)} onClick={() => set(keys)}>
              {query.trim() ? '還原搜尋結果' : '還原這組'}
            </button>
          </div>
          <div className="lookGrid">
            {keys.map((k) => (
              <label className="lookCheck" key={k}>
                <input
                  type="checkbox"
                  data-repair={k === 'profile' ? 'profile-feature' : undefined}
                  checked={enabled(k)}
                  onChange={(e) => set([k], e.target.checked)}
                />
                {tr(switchNames[k])}
              </label>
            ))}
          </div>
          {title === '閱讀' && !enabled('toc') && (
            <small>已隱藏目錄。目錄內的選項會保留，開啟目錄後生效。</small>
          )}
          {title === '系列與關聯' && !enabled('series') && (
            <small>系列導覽已隱藏，系列文章仍保有原本的編排。</small>
          )}
        </section>
      ))}
    </>
  )
}
function Artwork({ data, change }: Props) {
  const art = data.art || {}
  const update = (patch: Partial<typeof art>) => change({ art: { ...art, ...patch } })
  return (
    <>
      <section className="designPane">
        <div className="row">
          <b className="grow">首頁風景與站台圖示</b>
          <button onClick={() => change({ art: undefined })}>還原封面與尺寸</button>
        </div>
        <p>輸入站內圖片路徑或 HTTPS 圖址。留空沿用原主題，開啟網站預覽時才會載入圖片。</p>
        {(
          [
            ['light', '淺色封面'],
            ['dark', '深色封面'],
            ['logo', '導覽列圖示'],
          ] as const
        ).map(([key, name]) => (
          <SiteImageField
            key={key}
            label={tr(name)}
            value={art[key] ?? ''}
            change={(url) => update({ [key]: url || undefined })}
          />
        ))}
      </section>
      <section className="designPane lookGrid">
        <label>
          圖片填滿方式
          <select
            value={art.fit || 'default'}
            onChange={(e) => update({ fit: e.target.value as typeof art.fit })}
          >
            <option value="default">沿用原站</option>
            <option value="cover">鋪滿並裁切</option>
            <option value="contain">保留完整圖片</option>
          </select>
        </label>
        {(
          [
            ['position', '水平焦點（%）', 0, 100],
            ['veil', '淡化程度（%）', 0, 90],
            ['radius', '卡片圓角（px）', 0, 40],
            ['sidebarWidth', '桌面側欄寬度（px）', 230, 390],
          ] as const
        ).map(([key, name, min, max]) => (
          <label key={key}>
            {tr(name)}
            <input
              type="number"
              min={min}
              max={max}
              placeholder={min + ' – ' + max}
              value={art[key] ?? ''}
              onChange={(e) =>
                update({ [key]: e.target.value === '' ? undefined : e.target.valueAsNumber })
              }
            />
          </label>
        ))}
      </section>
    </>
  )
}

function Cards({ data, change }: Props) {
  const s = useStudio()
  const shelf = data.shelf
  const cards = shelf.cards
  const update = (v: Partial<typeof shelf>) => change({ shelf: { ...shelf, ...v } })
  const sourceKey = (e: (typeof s.entries)[number]) =>
    e.kind === 'work' ? 'work/' + e.slug : noteSlug(e)
  const source = s.entries.filter(
    (e) => ['post', 'work'].includes(e.kind) && !e.unpublished && !e.error,
  )
  return (
    <>
      <div className="lookGrid">
        <label>
          首頁字卡來源
          <select
            value={shelf.mode}
            onChange={(e) => update({ mode: e.target.value as typeof shelf.mode })}
          >
            <option value="auto">自動摘錄</option>
            <option value="mixed">自選在前，再接自動</option>
            <option value="manual">只顯示自選</option>
          </select>
        </label>
        <label>
          入口文字
          <input value={shelf.label} onChange={(e) => update({ label: e.target.value })} />
        </label>
        <label>
          最近碎片上限
          <input
            type="number"
            min={1}
            max={40}
            value={shelf.limit}
            onChange={(e) => update({ limit: +e.target.value })}
          />
        </label>
      </div>
      <p>
        沿用「品牌、首頁與閱讀版面」的輪播開關與秒數。選擇小說後可從內文擷取連續詩行，不另發一篇。作品集限定稿需已收錄在公開書籍，點字卡可直達該章。未公開或上鎖的來源將略過。
      </p>
      {cards.map((card, i) => {
        const edit = (v: Partial<typeof card>) =>
          update({ cards: cards.map((r, n) => (i === n ? { ...r, ...v } : r)) })
        const entry = source.find((e) => sourceKey(e) === card.source)
        return (
          <section key={i} className="designPane" data-card-index={i}>
            <div className="row">
              <b className="grow">字卡 {i + 1}</b>
              <button
                disabled={!i}
                title="字卡上移"
                onClick={() => update({ cards: move(cards, i, i - 1) })}
              >
                <ArrowUp />
              </button>
              <button
                title="字卡下移"
                disabled={i === cards.length - 1}
                onClick={() => update({ cards: move(cards, i, i + 1) })}
              >
                <ArrowDown />
              </button>
              <button
                title="移除字卡"
                onClick={() => update({ cards: cards.filter((_, n) => n !== i) })}
              >
                <Trash2 />
              </button>
            </div>
            <label>
              來源文章或小說
              <select
                aria-label="來源文章或小說"
                value={card.source}
                onChange={(e) => edit({ source: e.target.value })}
              >
                <option value="">獨立字卡</option>
                {card.source && !entry && (
                  <option value={card.source}>找不到來源 · {card.source}</option>
                )}
                {source.map((e) => (
                  <option key={e.id} value={sourceKey(e)}>
                    {e.kind === 'work' ? '作品集限定 · ' : ''}
                    {e.title}
                  </option>
                ))}
              </select>
            </label>
            <div className="lookGrid">
              <label>
                字卡標題
                <input
                  value={card.title}
                  placeholder={entry?.title || '可留空'}
                  onChange={(e) => edit({ title: e.target.value })}
                />
              </label>
              <label>
                字卡署名
                <input
                  value={card.signature}
                  placeholder="沿用來源"
                  onChange={(e) => edit({ signature: e.target.value })}
                />
              </label>
              {card.source && !card.text.trim() && (
                <>
                  <label>
                    從第幾行開始
                    <input
                      type="number"
                      min={1}
                      value={card.start}
                      onChange={(e) => edit({ start: +e.target.value })}
                    />
                  </label>
                  <label>
                    擷取行數
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={card.lines}
                      onChange={(e) => edit({ lines: +e.target.value })}
                    />
                  </label>
                </>
              )}
            </div>
            <label>
              字卡內容
              <textarea
                rows={4}
                placeholder={card.source ? '留空自動擷取正文，略過標題與空行' : '輸入短句或一首小詩'}
                value={card.text}
                onChange={(e) => edit({ text: e.target.value })}
              />
            </label>
            <small>
              {card.source && !entry
                ? '來源不存在，網站會略過這張卡。'
                : shelf.mode === 'auto'
                  ? '已暫存自選卡，目前只顯示自動。'
                  : '首頁顯示前五行，點有來源的卡片即可讀全文。'}
            </small>
          </section>
        )
      })}
      <button
        onClick={() =>
          update({
            mode: shelf.mode === 'auto' ? 'mixed' : shelf.mode,
            cards: [...cards, { source: '', title: '', signature: '', text: '', start: 1, lines: 5 }],
          })
        }
      >
        ＋ 新增字卡
      </button>
    </>
  )
}
function Release({ data, change }: Props) {
  const images = data.images
  return (
    <>
      <section className="designPane">
        <label className="lookCheck">
          <input
            type="checkbox"
            checked={images.enabled}
            onChange={(e) => change({ images: { ...images, enabled: e.target.checked } })}
          />
          發布時壓縮公開圖片
        </label>
        <p>
          保留原檔和網址，跳過動畫、網站包及加密素材。JPEG、WebP、AVIF 套用品質，PNG
          使用無損編碼。若輸出更大就沿用原圖。
        </p>
        <div className="lookGrid">
          {(['quality', 'maxWidth'] as const).map((key, i) => (
            <label key={key}>
              {i ? '最大寬度（px）' : '圖片品質'}
              <input
                type="number"
                data-image-option={key}
                disabled={!images.enabled}
                min={i ? 320 : 1}
                max={i ? 8192 : 100}
                value={images[key]}
                onChange={(e) => change({ images: { ...images, [key]: Number(e.target.value) } })}
              />
            </label>
          ))}
        </div>
        <div className="paperChips">
          {[
            ['節省流量', 74, 1600],
            ['平衡', 82, 2400],
            ['保留細節', 92, 3840],
          ].map(([label, q, w]) => (
            <button
              key={label}
              onClick={() =>
                change({ images: { enabled: true, quality: Number(q), maxWidth: Number(w) } })
              }
            >
              {tr(String(label))}
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
function parse(raw: string) {
  try {
    return appearanceSchema.parse(JSON.parse(raw))
  } catch {
    return null
  }
}
function ModuleChanges({ before, after }: { before: Appearance; after: Appearance }) {
  const prev = resolveModules(before),
    next = resolveModules(after)
  const rows = [...new Set([...prev, ...next].map((m) => m.id))].map((id) => {
    const a = prev.find((m) => m.id === id),
      b = next.find((m) => m.id === id)
    const from = a && [a.command, ...a.aliases].join(' · ')
    const to = b && [b.command, ...b.aliases].join(' · ')
    if (from === to) return null
    return (
      <li key={id}>
        <b>{b?.name || a?.name}</b>　{from ? <code>{from}</code> : '新增'} → <code>{to || '移除'}</code>
      </li>
    )
  })
  return <ul aria-label="指令與別名異動">{rows}</ul>
}
function issueLabel(path: PropertyKey[]) {
  const [section, field, index] = path
  const number = typeof index === 'number' ? ' ' + (index + 1) : ''
  if (section === 'home') return field === 'links' ? tr('封面連結') + number : tr('首頁側欄')
  if (section === 'shelf' && field === 'cards') return tr('字卡') + number
  return path.join(' · ')
}

function issueDestination(path: PropertyKey[], data: Appearance) {
  const [group, key, index, field] = path
  const pages: Record<string, number> = {
    fonts: 0,
    webFonts: 0,
    overrides: 0,
    modules: 1,
    blocks: 1,
    syntax: 2,
    pages: 3,
    features: 4,
    home: 5,
    shelf: 5,
    images: 6,
    art: 7,
    identity: 9,
  }
  const panel = pages[String(group)]
  if (typeof panel !== 'number') return
  let selector: string | undefined
  if (group === 'home') {
    if (key === 'links') {
      const links = data.home?.links ?? []
      const i =
        typeof index === 'number'
          ? index
          : links.findIndex((link, n) => links.slice(0, n).some((item) => item.href === link.href))
      if (i >= 0) selector = (field === 'label' ? '#hero-item-' : '#hero-url-') + i
    } else if (key === 'note' || key === 'story') selector = '[data-home-item="' + key + '"]'
    else if (key === 'storyRange')
      selector = '[data-story-range="' + (index === 'lines' ? 'lines' : 'start') + '"]'
  } else if (group === 'shelf' && key === 'cards' && typeof index === 'number')
    selector =
      '[data-card-index="' +
      index +
      '"] ' +
      (field === 'lines' || field === 'start' ? 'input[type="number"]:invalid' : 'textarea')
  else if (group === 'images' && (key === 'quality' || key === 'maxWidth'))
    selector = '[data-image-option="' + key + '"]:enabled'
  else if (group === 'identity' && key === 'github') selector = '[data-repair="github-name"]'
  return { panel, selector }
}
export function DesignRoom({ doc }: { doc: Opened }) {
  const studio = useStudio()
  const [src] = useState(doc.raw)
  const [initial] = useState(() => parse(src))
  const [data, edit] = useState(initial)
  const missingFonts = useFaces(data?.webFonts)
  const designerAvailable = [
    'src/lib/designer.mjs',
    'src/lib/studio-surface.ts',
    'src/lib/box-layout.ts',
    'src/lib/marquee.ts',
  ].every((path) => studio.entries.some((e) => e.path === path))
  const [section, choose] = useState(studio.designStart && designerAvailable ? 10 : 0)
  const [review, show] = useState(false)
  const [report, showReport] = useState<Results['moduleScan']>()
  const [scanError, fail] = useState('')
  const [busy, busyNow] = useState(false)
  const reportRef = useRef<HTMLElement>(null)
  const capable = studio.entries.some((e) => e.path === 'src/lib/module-defaults.mjs')
  const [generation, refresh] = useState(0)
  type Step = { data: Appearance; section: number }
  const past = useRef<Step[]>([]),
    future = useRef<Step[]>([])
  const lastInput = useRef<{ element: Element; at: number } | undefined>(undefined)
  function rewind(back: boolean) {
    const to = back ? future.current : past.current
    const step = (back ? past.current : future.current).pop()
    if (!step || !data) return
    to.push({ data, section: step.section })
    lastInput.current = undefined
    choose(step.section)
    edit(step.data)
    refresh(generation + 1)
    showReport(undefined)
    fail('')
    show(false)
  }
  usePanelHistory('.designRoom', (back) => {
    if (!busy) rewind(back)
  })
  if (!data || !initial)
    return <p role="alert">無法辨識外觀設定版本或欄位，未修改原稿。請檢查 appearance.json。</p>
  const result = appearanceSchema.safeParse(data)
  const error = result.error?.issues[0]
  const destination = error && issueDestination(error.path, data)
  const stale = doc.raw !== src || studio.conflict.has(doc.id) || studio.current !== doc
  const dirty = JSON.stringify(data) !== JSON.stringify(initial)
  function revealPanel(panel: number, selector?: string) {
    choose(panel)
    show(false)
    requestAnimationFrame(() => {
      if (studio.current !== doc) return
      const active = document.querySelector<HTMLElement>(
        '.designRoom .designTabs [aria-pressed="true"]',
      )
      const field = selector ? document.querySelector<HTMLElement>('.designRoom ' + selector) : null
      revealControl(field ?? active)
    })
  }
  function record(value: Appearance, reset = false) {
    const el = document.activeElement
    const text =
      !reset &&
      (el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLInputElement &&
          ['text', 'search', 'number', 'range', 'color'].includes(el.type)))
    const now = Date.now()
    if (!text || lastInput.current?.element !== el || now - lastInput.current.at > 1200) {
      past.current.push({ data: value, section })
      if (past.current.length > 60) past.current.shift()
    }
    lastInput.current = text ? { element: el, at: now } : undefined
    future.current = []
  }
  const change: Change = (patch) => {
    record(data)
    showReport(undefined)
    fail('')
    edit((v) => v && { ...v, ...patch })
    show(false)
  }
  const out = (JSON.stringify(data, null, 2) + '\n').replaceAll(
    '\n',
    src.includes('\r\n') ? '\r\n' : '\n',
  )
  const migration = capable && vocabulary(initial) !== vocabulary(data)
  const blocked =
    migration && (studio.pending.length > 0 || studio.conflict.size > 0 || !!studio.building)
  const disabled = !dirty || !studio.editable || stale || !!error || busy || blocked
  async function processModules() {
    if (disabled) return
    busyNow(true)
    fail('')
    try {
      await studio.waitForWrites()
      if (studio.pending.length || studio.conflict.size || doc !== studio.current || doc.raw !== src)
        throw Error('有未儲存變更，請先儲存再重新掃描。')
      const payload = { raw: out, version: doc.version }
      if (!review || !report || report.blockers.length) {
        const plan = await api('moduleScan', payload)
        showReport(plan)
        show(true)
        requestAnimationFrame(() => reportRef.current?.scrollIntoView({ block: 'center' }))
        return
      }
      const active = reportRef.current
      await api('moduleApply', { ...payload, token: report.token })
      if (active?.isConnected && studio.current === doc) studio.show('')
      await studio.refresh()
      studio.notice('模組已儲存，已更新 ' + report.changes.length + ' 份文件。可在版本紀錄核對。')
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
      show(false)
      showReport(undefined)
    } finally {
      busyNow(false)
    }
  }
  return (
    <div className="settingsDraft designRoom">
      <div className="row designTop">
        <h3 className="grow">主題設計與功能</h3>
        {designerAvailable && (
          <button
            className="soft"
            data-tour="designer"
            onClick={() => {
              choose(10)
              show(false)
            }}
            disabled={busy}
          >
            <LayoutGrid size={16} /> 視覺化網站設計器
          </button>
        )}
        <small>appearance.json</small>
      </div>
      {!!missingFonts.length && (
        <p role="alert" className="warn">
          無法試排 {missingFonts.join('、')}。請確認已開啟編輯，並核對 assets/fonts 的檔案是否完整。
        </p>
      )}
      <nav className="designTabs">
        {panels.slice(0, capable ? panels.length : 8).map(([name, Icon], i) => (
          <button
            key={name}
            disabled={busy}
            aria-pressed={i === section}
            onClick={(e) => {
              choose(i)
              show(false)
              e.currentTarget.closest('dialog')?.scrollTo(0, 0)
            }}
          >
            <Icon />
            {tr(name)}
          </button>
        ))}
      </nav>
      <fieldset
        disabled={busy}
        style={{ border: 0, minWidth: 0, padding: 0, margin: 0 }}
        key={section === 10 ? 'visual' : section === 0 ? 'fonts' : generation}
      >
        {section === 10 && (
          <VisualDesigner
            doc={doc}
            data={data}
            change={change}
            out={out}
            blocked={!!error || stale || busy || migration || !studio.editable}
            repair={(target) => {
              if (target === 'profile') return revealPanel(4, '[data-repair="profile-feature"]')
              if (target === 'stickies') return revealPanel(3, '[data-repair="stickies-page"]')
              if (dirty || stale || busy || studio.current !== doc) return
              studio.show('')
              void studio
                .open(presentation, 'compose')
                .then(() => {
                  if (studio.current?.path === presentation && studio.sheet === 'compose')
                    requestAnimationFrame(() =>
                      revealControl(document.querySelector('[data-repair="home-cards"]')),
                    )
                })
                .catch(studio.notice)
            }}
            canOpenCards={
              !dirty && !stale && !busy && studio.entries.some((e) => e.path === presentation)
            }
            back={() => {
              choose(0)
              show(false)
            }}
          />
        )}
        {section === 0 && <FontRoom data={data} change={change} />}
        {section === 1 && capable && (
          <ModuleRoom
            data={data}
            change={change}
            version={doc.version}
            disabled={!!error || stale || !studio.editable}
          />
        )}
        {((section === 1 && !capable) || section === 2) && (
          <Styles key={section} block={section === 1} data={data} change={change} />
        )}
        {section === 3 && <Pages data={data} change={change} dirty={dirty} />}
        {section === 4 && <Features data={data} change={change} />}
        {section === 5 && (
          <>
            <HomeOptions data={data} change={change} />
            {(!data.home || ['random', 'rotate'].includes(data.home.fragments)) && (
              <details className="box">
                <summary>碎片字卡來源與摘錄</summary>
                <Cards data={data} change={change} />
              </details>
            )}
          </>
        )}
        {section === 7 && <Artwork data={data} change={change} />}
        {section === 8 && <ThemeKit data={data} change={change} />}
        {section === 9 && <IdentityRoom data={data} change={change} />}
        {section === 6 && <Release data={data} change={change} />}
      </fieldset>
      {migration && review && report && (
        <section className="designPane moduleReport" ref={reportRef} aria-live="polite">
          <h3>指令變更確認</h3>
          <ModuleChanges before={initial} after={data} />
          <p>
            已掃描 {report.scanned} 份文件，將更新 {report.changes.length}{' '}
            份。此操作會同時將表單全部設定與替換結果寫入檔案，並建立本機版本紀錄。
          </p>
          {report.changes.map((file) => (
            <details key={file.path}>
              <summary>
                {file.path} · {file.lines.length} 處
              </summary>
              {file.lines.map((line, i) => (
                <div key={i}>
                  第 {line.line} 行　<del>::: {line.from}</del> → <ins>::: {line.to}</ins>
                </div>
              ))}
            </details>
          ))}
          {report.blockers.map((s, i) => (
            <p role="alert" key={i}>
              {s}
            </p>
          ))}
          <button
            onClick={() => {
              show(false)
              showReport(undefined)
            }}
          >
            返回調整
          </button>
        </section>
      )}
      {review &&
        !disabled &&
        (migration ? (
          <details>
            <summary>完整設定差異</summary>
            <Comparison before={src} after={out} />
          </details>
        ) : (
          <Comparison before={src} after={out} />
        ))}
      <div className="row siteApply">
        <button
          title="復原表單調整 · Ctrl+Z"
          aria-label="復原表單調整"
          disabled={busy || !past.current.length}
          onClick={() => rewind(true)}
        >
          <Undo2 size={16} />
        </button>
        <button
          title="重做表單調整 · Ctrl+Y"
          aria-label="重做表單調整"
          disabled={busy || !future.current.length}
          onClick={() => rewind(false)}
        >
          <Redo2 size={16} />
        </button>
        <button
          disabled={!dirty || busy}
          onClick={() => {
            showReport(undefined)
            fail('')
            record(data, true)
            edit(initial)
            refresh(generation + 1)
            show(false)
          }}
        >
          重設表單
        </button>
        <span className="grow">
          {busy ? (
            '正在核對設定與文章…'
          ) : blocked ? (
            <span role="alert">請先結束建置、儲存分頁並處理衝突。</span>
          ) : scanError ? (
            <span role="alert">{scanError}</span>
          ) : stale ? (
            <span role="alert">原稿已變動，請重新開啟。</span>
          ) : error ? (
            <span role="alert">
              {issueLabel(error.path)}
              {' · '}
              {error.code === 'custom'
                ? tr(error.message)
                : error.path[0] === 'home'
                  ? error.path[1] === 'storyRange'
                    ? tr('請核對起始行與擷取行數')
                    : tr('請填寫連結文字和網址')
                  : '請核對範圍、文字或色碼。'}
              {destination && (capable || destination.panel < 8) && (
                <button
                  type="button"
                  onClick={() => revealPanel(destination.panel, destination.selector)}
                >
                  {isEnglish() ? 'Go to ' : '前往'}
                  {tr(panels[destination.panel][0])} →
                </button>
              )}
            </span>
          ) : (
            <small>{dirty ? '待套用 · 跨頁調整將一併保留' : '調整後可先核對差異'}</small>
          )}
        </span>
        <button
          className="primary"
          disabled={disabled}
          onClick={(e) => {
            if (migration) {
              void processModules()
              return
            }
            if (!review) {
              show(true)
              requestAnimationFrame(
                () =>
                  e.target instanceof HTMLElement &&
                  e.target
                    .closest('.designRoom')
                    ?.querySelector('.diff')
                    ?.scrollIntoView({ block: 'center' }),
              )
              return
            }
            studio.formEdit(out)
            studio.show('')
          }}
        >
          {migration
            ? review && report
              ? report.blockers.length
                ? '重新掃描'
                : '確認替換並儲存'
              : '掃描變更'
            : review
              ? '套用到未存稿'
              : '預覽差異'}
        </button>
      </div>
    </div>
  )
}
