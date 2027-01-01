import { isEnglish, tr } from './i18n'
import {
  boxSchema,
  designPages,
  surfaceNames,
  defaultSections,
  protectedSection,
  type DesignPage,
} from '../shared/appearance-schema'
import { useArrange, type Action, type Surface } from './arrange'
import { CardOptions, ThemeOptions, ThemeLibrary } from './DesignerTools'
import './designer-tools.css'
import { askStudio } from './Confirm'
import { MultiInspector } from './MultiInspector'
import {
  applySelection,
  chosenBlocks,
  moveTogether,
  duplicateSelection,
  groupMembers,
  cleanGroups,
} from '../shared/multi-ops'
import { BoxInspector } from './BoxInspector'
import { commitPhone, deviceView, withBox, arrangeRow, rowOf } from '../shared/frame-ops'
import { boxFor, type Box } from '../shared/box-layout'
import { useEffect, useState, useRef, useLayoutEffect } from 'react'
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  Minus,
  Copy,
  Trash2,
  Monitor,
  Smartphone,
  Sun,
  Moon,
  PanelLeft,
  PanelRight,
  PanelBottom,
  PanelTop,
  SwatchBook,
  Layers,
  BookOpen,
  RotateCcw,
  SquareArrowOutUpRight,
  SquarePen,
  Image,
  StickyNote,
  UserRound,
  Library,
  Text,
} from 'lucide-react'
import type { Appearance, Designer, ArticleLayout, DesignBlock } from '../shared/appearance-schema'
import type { Opened } from '../shared/model'
import { pageURL } from '../shared/model'
import { siteConfig, presentation, homepage, readSiteFields } from '../shared/site-settings'
import {
  labels,
  initialDesign,
  locate,
  moveBlock,
  insertBlock,
  isFree,
  variants,
  zones,
  resolveLayout,
  inherited,
  type Zone,
} from '../shared/designer'
import { api, useStudio } from './studio'
import { DesignCanvas } from './DesignCanvas'
import './visual-designer.css'
import { CategoryFilter } from './CategoryFilter'
import { categoryOptions } from '../shared/library'
type Props = {
  doc: Opened
  data: Appearance
  change: (a: Partial<Appearance>) => void
  out: string
  blocked: boolean
  back: () => void
  repair: (target: 'stickies' | 'profile' | 'cards') => void
  canOpenCards: boolean
}
const icon = {
  section: Layers,
  hero: Image,
  feed: Library,
  profile: UserRound,
  shelf: BookOpen,
  board: StickyNote,
  text: Text,
  divider: Minus,
}
const modes = [
  ['home', '首頁', Layers],
  ['article', '文章版型', BookOpen],
  ['tokens', '全站樣式', SwatchBook],
] as const
type Mode = (typeof modes)[number][0]
type Paper = {
  brand?: string
  sidebar?: string
  articleWidth?: number
  lineHeight?: number
  shelf?: boolean
  board?: boolean
}
function LiveFrame({
  url,
  mobile,
  state,
  act,
}: {
  url: string
  mobile: boolean
  state: Surface
  act: (event: Action) => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const origin = new URL(url).origin
  const [ready, ack] = useState('')
  const send = () =>
    frame.current?.contentWindow?.postMessage({ channel: 'studio:canvas', state }, origin)
  useLayoutEffect(() => {
    function receive(e: MessageEvent) {
      const live = frame.current
      if (
        !live ||
        e.source !== live.contentWindow ||
        e.origin !== origin ||
        e.data?.channel !== 'studio:surface'
      )
        return
      const event = e.data as Action
      if (event.action === 'ready') {
        ack(url)
        send()
        return
      }
      if (
        typeof event.id !== 'string' ||
        ![...state.blocks.main, ...state.blocks.sidebar].some((b) => b.id === event.id)
      )
        return
      const rect = live.getBoundingClientRect()
      act({
        ...event,
        x: rect.left + (Number(event.x) || 0) * rect.width,
        y: rect.top + (Number(event.y) || 0) * rect.height,
      })
    }
    window.addEventListener('message', receive)
    send()
    return () => window.removeEventListener('message', receive)
  })
  useEffect(() => {
    if (state.edit)
      frame.current?.contentWindow?.postMessage(
        { channel: 'studio:canvas', reveal: state.selected },
        origin,
      )
  }, [state.selected, origin])
  const ref = useRef<HTMLDivElement>(null)
  const [bounds, set] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([e]) => set(e.contentRect))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const width = mobile ? 390 : 1160
  const scale = Math.min(1, bounds.width / width)
  return (
    <div className="vdLive" ref={ref}>
      {scale > 0 && (
        <iframe
          ref={frame}
          key={url}
          data-connected={ready === url}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin"
          title="設計器 Astro 實景"
          src={url}
          style={{
            width,
            height: Math.floor(bounds.height / scale),
            transform: 'scale(' + scale + ')',
            left: Math.max(0, (bounds.width - width * scale) / 2),
          }}
        />
      )}
    </div>
  )
}
export function VisualDesigner(props: Props) {
  const s = useStudio()
  const [source, set] = useState<{ ui: Paper; hero: { title?: string; subtitle?: string } }>()
  useEffect(() => {
    let stopped = false
    async function read(path: string) {
      const live = s.tabs.find((t) => t.path === path)
      if (live) return live.raw
      if (s.entries.some((e) => e.path === path)) return (await api('read', path)).raw
      return ''
    }
    const homeSource = s.entries.some((e) => e.path === siteConfig) ? siteConfig : homepage
    void Promise.allSettled([read(presentation), read(homeSource)]).then(([p, h]) => {
      if (stopped) return
      let ui: Paper = {},
        hero = {}
      try {
        if (p.status === 'fulfilled' && p.value) ui = JSON.parse(p.value) ?? {}
      } catch {}
      try {
        if (h.status === 'fulfilled' && h.value) {
          const r = readSiteFields(homeSource, h.value)
          hero = {
            title: r.find((i) => i.key === 'hero')?.value || ui.brand,
            subtitle: r.find((i) => i.key === 'subtitle')?.value,
          }
        }
      } catch {}
      set({ ui, hero })
    })
    return () => {
      stopped = true
    }
  }, [s])
  if (!source) return <div className="visualDesigner">正在讀取網站外觀…</div>
  return <Workspace {...props} {...source} />
}
function Workspace({
  doc,
  data,
  change,
  out,
  blocked,
  back,
  repair,
  canOpenCards,
  ui,
  hero,
}: Props & { ui: Paper; hero: { title?: string; subtitle?: string } }) {
  const s = useStudio()
  const base = data.designer ?? initialDesign(ui, data.art?.radius)
  const [page, changePage] = useState<'home' | DesignPage>('home')
  const area =
    page === 'home'
      ? undefined
      : (base.pages?.[page] ?? { main: defaultSections(page), sidebar: [], side: 'right' as const })
  const desktop: Designer = area
    ? { ...base, ...area, phoneSide: 'phoneSide' in area ? area.phoneSide : undefined }
    : base
  const [mode, setMode] = useState<Mode>('home')
  const [picked, pick] = useState(desktop.main[0].id)
  const [dark, night] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const [mobile, phone] = useState(false)
  const d = deviceView(desktop, mobile)
  const [article, showArticle] = useState(false)
  const [message, note] = useState('')
  const [loading, wait] = useState(false)
  const [real, display] = useState<{ url: string; raw: string }>()
  const requested = useRef(false)
  useEffect(
    () => () => {
      if (requested.current) void api('designStop', null).catch(() => {})
    },
    [],
  )
  const entries = s.entries.filter(
    (e) =>
      ['post', 'draft', 'locked', 'locked-draft'].includes(e.kind) &&
      e.slug &&
      !e.fragment &&
      !['Fiction', 'Fragments'].includes(e.categories[0]),
  )
  const posts = entries
    .filter((e) => e.kind === 'post' && !e.unpublished)
    .sort((a, b) => b.date.localeCompare(a.date))
  const paths = categoryOptions([
    ...entries,
    ...Object.keys(d.categories).map((key) => ({ categories: key.split('/') })),
  ])
  const [scope, choose] = useState<'all' | 'category' | 'post'>('all')
  const [slug, target] = useState(posts[0]?.slug || entries[0]?.slug || '')
  const [category, group] = useState(paths[0]?.replaceAll(' / ', '/') || '')
  const [query, filter] = useState('')
  const selectedEntry = entries.find((e) => e.slug === slug)
  const sample =
    scope === 'post'
      ? selectedEntry
      : scope === 'category'
        ? posts.find(
            (e) =>
              ('/' + e.categories.join('/') + '/').startsWith('/' + category + '/') &&
              !Object.hasOwn(d.overrides, e.slug) &&
              inherited(d, e.categories.join('/')) === inherited(d, category),
          )
        : posts.find((e) => resolveLayout(d, e.slug, e.categories.join('/')) === d.article)
  const current =
    scope === 'post' ? d.overrides[slug] : scope === 'category' ? d.categories[category] : d.article
  const layout =
    scope === 'post'
      ? resolveLayout(d, slug, selectedEntry?.categories.join('/') || '')
      : scope === 'category'
        ? inherited(d, category)
        : d.article
  const selected = [...d.main, ...d.sidebar].find((b) => b.id === picked) ?? d.main[0]
  const zone = locate(d, selected.id)!
  const list = d[zone],
    index = list.indexOf(selected)
  const [others, setOthers] = useState<string[]>([])
  const anchor = useRef('')
  const members = list.filter((b) => b === selected || others.includes(b.id))
  const multi = members.length > 1
  const selectedIds = members.map((b) => b.id)
  const [additive, setAdditive] = useState(false)
  function mark(ids: string[], primary?: string) {
    const first = primary && ids.includes(primary) ? primary : ids[0]
    if (!first) return
    pick(first)
    setOthers(ids.filter((id) => id !== first))
    showMenu(undefined)
    setMode('home')
    showArticle(false)
    note('')
  }
  function hitBlock(
    id: string,
    keys: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean } = {},
  ) {
    const z = locate(d, id)
    if (!z) return
    const item = d[z].find((b) => b.id === id)!
    const toggle = !!(keys.ctrlKey || keys.metaKey || additive)
    const next = chosenBlocks(
      d[z],
      z === zone ? members : [],
      item,
      mobile,
      anchor.current || selected.id,
      { range: keys.shiftKey, additive: toggle, inside: keys.altKey },
    )
    if (!keys.shiftKey) anchor.current = id
    mark(
      next.map((b) => b.id),
      id,
    )
    if (z !== zone && (toggle || keys.shiftKey)) note('主區與側欄各自編排，已切換選取區域。')
  }
  // Give keyboard shortcuts a target as soon as the selected layers commit.
  // A deferred focus could miss Ctrl+G or steal focus back from the inspector.
  const focusSelection = useRef(false)
  useLayoutEffect(() => {
    if (!focusSelection.current) return
    focusSelection.current = false
    if (!document.activeElement?.matches('iframe'))
      container.current
        ?.querySelector<HTMLButtonElement>('.vdLayer button[aria-pressed=true]')
        ?.focus({ preventScroll: true })
  }, [others])
  function marquee(ids: string[], extend: boolean) {
    const z = locate(d, ids[0])
    if (!z) {
      if (!extend) select(selected.id)
      return
    }
    const set = new Set((extend || additive) && z === zone ? selectedIds : [])
    for (const b of d[z])
      if (ids.includes(b.id)) for (const item of groupMembers(d[z], b, mobile)) set.add(item.id)
    focusSelection.current = true
    mark([...set])
    anchor.current = ids[0]
  }
  async function removeMany() {
    if (members.some((b) => b.kind === 'feed' || protectedSection(b.id)))
      return note('選取包含必要區塊，請先取消選取這些項目。')
    const discard = (b: DesignBlock) => !mobile && isFree(b)
    const next = list
      .filter((b) => !members.includes(b) || !discard(b))
      .map((b) => (members.includes(b) ? { ...b, hidden: true } : b))
    if (zone === 'main' && !next.some((b) => !b.hidden)) return note('請保留至少一個可見的主區塊。')
    const count = members.filter(discard).length
    if (
      !(await askStudio(
        mobile
          ? '只在手機隱藏選取項目，保留桌機內容。'
          : '從桌機與手機移除 ' +
              count +
              ' 個自訂區塊，隱藏 ' +
              (members.length - count) +
              ' 個內建區塊。可用 Ctrl+Z 復原。',
        mobile ? 'batch' : 'remove',
        members.map(label).join('、'),
      ))
    )
      return
    edit({ [zone]: next })
    select(next.find((b) => !b.hidden)?.id || d.main[0].id)
  }
  function bulk(op: string, value?: number | string) {
    if (op === 'all') {
      mark(list.filter((b) => !b.hidden).map((b) => b.id))
      return
    }
    if (op === 'single' || op === 'clear' || op === 'member') {
      setAdditive(false)
      select(op === 'member' ? String(value) : selected.id)
      return
    }
    if (!multi) return
    if (op === 'duplicate') {
      const copy = duplicateSelection(d, list, members, mobile)
      if (!copy) {
        note('只能整批複製文字卡與分隔線，每區最多 32 個區塊。')
        return
      }
      edit({ [zone]: copy.list })
      mark(copy.ids)
      return
    }
    const next = applySelection(list, members, mobile, op, value)
    if (next !== list) {
      edit({ [zone]: next })
      note('')
    }
  }
  function switchDevice(value: boolean) {
    if (value !== mobile) {
      setOthers([])
      anchor.current = ''
      setAdditive(false)
      showMenu(undefined)
      phone(value)
      note('')
    }
  }

  const free = isFree(selected)
  const realAllowed = !article || (!!sample && sample.kind === 'post' && !sample.unpublished)
  function exitReal() {
    display(undefined)
    note('')
  }
  function edit(p: Partial<Designer>) {
    const view = { ...d, ...p }
    const next = mobile ? commitPhone(desktop, d, view) : view
    saveLayout(next)
  }
  function saveLayout(input: Designer) {
    const next = { ...input, main: cleanGroups(input.main), sidebar: cleanGroups(input.sidebar) }
    if (page === 'home') change({ designer: next })
    else {
      const { main, sidebar, side, phoneSide, ...rest } = next
      change({
        designer: {
          ...base,
          ...rest,
          pages: { ...base.pages, [page]: { main, sidebar, side, phoneSide } },
        },
      })
    }
  }
  function update(b: DesignBlock, p: Partial<DesignBlock>) {
    const z = locate(d, b.id)!
    edit({ [z]: d[z].map((x) => (x.id === b.id ? { ...x, ...p } : x)) })
  }
  function resize(id: string, box: Box) {
    const z = locate(d, id)
    const parsed = boxSchema.safeParse(box)
    if (!z || !parsed.success) return
    const b = d[z].find((b) => b.id === id)!
    if (multi && selectedIds.includes(id) && parsed.data.span === boxFor(b, mobile).span) {
      const prev = boxFor(b, mobile),
        next = parsed.data
      const fit = (v: number, hi: number) => Math.min(hi, Math.max(0, v))
      const blocks = list.map((item) => {
        if (!members.includes(item)) return item
        const a = boxFor(item, mobile),
          patch = { ...a }
        if (next.width !== prev.width) patch.width = next.width
        if (next.x !== prev.x || next.width !== prev.width)
          patch.x = fit((a.x ?? 0) + (next.x ?? 0) - (prev.x ?? 0), 100 - (patch.width ?? 100))
        if (next.height !== prev.height) patch.height = next.height
        if (next.padding !== prev.padding) patch.padding = next.padding
        if (next.gap !== prev.gap)
          patch.gap = fit((a.gap ?? 0) + (next.gap ?? 0) - (prev.gap ?? 0), 320)
        return withBox(item, mobile, patch)
      })
      edit({ [zone]: blocks })
      return
    }
    const span = parsed.data.span
    const pair = rowOf(d[z], b, mobile)
    if (
      span &&
      span !== boxFor(b, mobile).span &&
      pair.length === 2 &&
      pair[0] === b &&
      span >= 2 &&
      span <= 10
    ) {
      edit({ [z]: arrangeRow(d[z], pair, mobile, [span, 12 - span]) })
      return
    }
    const { width, x, gap, height, padding } = parsed.data
    update(b, withBox(b, mobile, { ...boxFor(b, mobile), width, x, gap, height, padding }))
    select(id)
  }
  function resetPhone() {
    const reset = (blocks: DesignBlock[]) =>
      blocks.map((b) => ({
        ...b,
        phone: b.hidden && b.phone?.hidden === false ? { hidden: false } : undefined,
      }))
    saveLayout({
      ...desktop,
      phoneSide: undefined,
      main: reset(desktop.main),
      sidebar: reset(desktop.sidebar),
    })
    select(selected.id)
    note('已重設此頁手機排版，僅手機顯示的內容已保留。')
  }
  function select(id: string) {
    setOthers([])
    anchor.current = id
    pick(id)
    showMenu(undefined)
    setMode('home')
    showArticle(false)
    note('')
  }
  function move(id: string, before: string, to?: Zone) {
    const origin = locate(d, id)
    if (!origin) return
    const batch = selectedIds.includes(id)
      ? members
      : groupMembers(
          d[origin],
          d[origin].find((b) => b.id === id)!,
          mobile,
        )
    if (batch.length > 1) {
      const dest = before ? locate(d, before) : to || origin
      if (dest !== origin) {
        note('一次移動多個區塊時，請在同一區內排序。')
        return
      }
      const next = moveTogether(d[origin], batch, before)
      if (next !== d[origin]) {
        edit({ [origin]: next })
        mark(
          batch.map((b) => b.id),
          id,
        )
      }
      return
    }
    if (mobile && (before ? locate(d, before) : to) !== locate(d, id)) {
      note('手機可在同區內重排。跨區請切回桌機，或將側欄置頂。')
      return
    }
    const next = moveBlock(d, id, before, to)

    if (next === d) {
      if (to && to !== locate(d, id)) note('封面和文章清單需在主區，請至少保留一個可見主區塊。')
      return
    }
    select(id)
    if (locate(next, id) !== origin) {
      const dest = locate(next, id)!
      next[dest] = next[dest].map((t) => {
        if (t.id !== id) return t
        let detached = t
        for (const phone of [false, true]) {
          const box = boxFor(t, phone)
          detached = withBox(detached, phone, {
            ...box,
            group: undefined,
            groupName: undefined,
            row: undefined,
            span: undefined,
            order: undefined,
          })
        }
        return detached
      })
    }
    edit(next)
  }
  function add(z: Zone, kind: 'text' | 'divider', from?: DesignBlock) {
    const next = insertBlock(d, z, kind, from)
    if (!next) {
      note('這個區域最多可放 32 個區塊。')
      return
    }
    edit(next.data)
    select(next.id)
  }
  function setLayout(value?: ArticleLayout) {
    if (scope === 'all') {
      if (value) edit({ article: value })
      return
    }
    const key = scope === 'category' ? category : slug,
      field = scope === 'category' ? 'categories' : 'overrides'
    if (!key) return
    const copy = { ...d[field] }
    if (value) copy[key] = value
    else delete copy[key]
    edit({ [field]: copy })
  }
  function token(patch: Partial<Designer['tokens']>) {
    edit({ tokens: { ...d.tokens, ...patch } })
  }
  async function preview() {
    if (loading || blocked || !realAllowed) return
    wait(true)
    note('')
    requested.current = true
    try {
      const patches = s.pending
        .filter((t) => t.path !== doc.path)
        .map(({ path, version, raw }) => ({ path, version, raw }))
      const url = await api('designPreview', {
        patches: [...patches, { path: doc.path, version: doc.version, raw: out }],
      })
      display({ url, raw: out })
    } catch (e) {
      note(e instanceof Error ? e.message : '無法開啟 Astro 預覽')
    } finally {
      wait(false)
    }
  }
  const container = useRef<HTMLDivElement>(null)
  const [menu, showMenu] = useState<{ id: string; x: number; y: number }>()
  const [browse, interact] = useState(false)
  const areas = page === 'home' ? null : (designPages[page] as Record<string, string>)
  function name(z: Zone) {
    return z === 'main' ? (page === 'home' ? '首頁主區' : '頁面主區') : '側欄'
  }
  function label(b: DesignBlock) {
    return b.title || tr(areas?.[b.id] || labels[b.kind])
  }
  function remove(b: DesignBlock) {
    const lane = locate(d, b.id)!
    if (!mobile && isFree(b)) {
      const next = d[lane].filter((i) => i.id !== b.id)
      if (lane === 'main' && !next.some((t) => !t.hidden)) {
        note('請先保留可見的主區塊')
        return
      }
      edit({ [lane]: next })
      select(next[Math.max(0, d[lane].indexOf(b) - 1)]?.id || d.main[0].id)
    } else if (b.kind !== 'feed' && !protectedSection(b.id)) {
      if (!b.hidden && lane === 'main' && !d.main.some((t) => !t.hidden && t !== b)) {
        note('請保留可見的主區塊')
        return
      }
      update(b, { hidden: !b.hidden })
    } else note('此區塊保留主要功能，可以移動位置。')
  }
  function arrange(e: Action) {
    const id = e.id || selected.id
    const z = locate(d, id)
    if (!z || article) return
    const block = d[z].find((b) => b.id === id)!
    if (e.action === 'key' && (e.key === 'undo' || e.key === 'redo')) {
      container.current
        ?.closest('.designRoom')
        ?.querySelector<HTMLButtonElement>(
          e.key === 'undo' ? '[aria-label="復原表單調整"]' : '[aria-label="重做表單調整"]',
        )
        ?.click()
      return
    }
    if (e.action === 'select') {
      if (Array.isArray(e.ids) && !e.range) marquee(e.ids.slice(0, 64), !!e.additive)
      else hitBlock(id, { ctrlKey: e.additive, shiftKey: e.range, altKey: e.inside })
      return
    }
    if (e.action === 'key' && ['all', 'group', 'ungroup', 'clear'].includes(e.key || '')) {
      bulk(e.key!)
      return
    }
    if (multi && selectedIds.includes(id) && e.action === 'key') {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') bulk(e.key === 'ArrowUp' ? 'up' : 'down')
      else if (e.key?.toLowerCase() === 'd') bulk('duplicate')
      else if (e.key === 'F2')
        container.current?.querySelector<HTMLInputElement>('[data-group-name]')?.select()
      else if (e.key === 'Delete') void removeMany()
      return
    }
    if (e.action === 'box' && e.box) {
      resize(id, e.box)
      return
    }
    if (e.action === 'move') {
      const dest = e.target ? locate(d, e.target) : e.zone
      if (!dest || !zones.includes(dest)) return
      const index = d[dest].findIndex((b) => b.id === e.target)
      const before = e.after && index >= 0 ? d[dest][index + 1]?.id || '' : e.target || ''
      move(id, before, dest)
      return
    }
    if (e.action === 'menu') {
      if (!selectedIds.includes(id)) hitBlock(id)
      const bounds = container.current!.closest('dialog')!.getBoundingClientRect()
      showMenu({
        id,
        x: Math.min(Math.max(bounds.left + 6, e.x!), bounds.right - 186),
        y: Math.min(Math.max(bounds.top + 6, e.y!), bounds.bottom - 352),
      })
    } else if (e.action === 'key') {
      select(id)
      if (e.key === 'Delete') remove(block)
      if (e.key === 'F2')
        requestAnimationFrame(() =>
          container.current
            ?.querySelector<HTMLInputElement>('.vdInspector input[maxlength="100"]')
            ?.select(),
        )
      if (e.key?.toLowerCase() === 'd' && isFree(block))
        add(z, block.kind === 'text' ? 'text' : 'divider', block)
      const i = d[z].indexOf(block)
      if (e.key === 'ArrowUp' && i > 0) move(id, d[z][i - 1].id, z)
      if (e.key === 'ArrowDown') move(id, d[z][i + 2]?.id || '', z)
    }
  }
  useArrange(container, arrange, mode === 'home' && (multi || additive))
  useLayoutEffect(() => {
    if (!menu) return
    const choices = Array.from(
      container.current!.querySelectorAll<HTMLButtonElement>('.vdMenu button:not(:disabled)'),
    )
    choices[0]?.focus({ preventScroll: true })
    const hide = (e: Event) => {
      if (!(e.target as Element)?.closest?.('.vdMenu')) showMenu(undefined)
    }
    const cancel = (e: KeyboardEvent) => {
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        const now = choices.indexOf(document.activeElement as HTMLButtonElement)
        choices[(now + (e.key === 'ArrowUp' ? -1 : 1) + choices.length) % choices.length]?.focus()
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        showMenu(undefined)
        container.current?.querySelector<HTMLElement>('.vdLayer button[aria-pressed=true]')?.focus()
      }
    }
    document.addEventListener('pointerdown', hide, true)
    window.addEventListener('keydown', cancel, true)
    return () => {
      document.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('keydown', cancel, true)
    }
  }, [menu])
  function showPage(p: DesignPage | 'home' | 'post') {
    if (p === 'post') {
      showArticle(true)
      return
    }
    setOthers([])
    setAdditive(false)
    anchor.current = ''
    changePage(p)
    showArticle(false)
    pick(p === 'home' ? base.main[0].id : (base.pages?.[p]?.main[0].id ?? defaultSections(p)[0].id))
    note('')
    interact(false)
  }
  const route =
    article && sample
      ? pageURL(sample)
      : page === 'home'
        ? '/'
        : page === 'missing'
          ? '/404/'
          : '/' + page + '/'
  const chooser = (
    <select
      className="vdPage"
      aria-label="試排頁面"
      value={article ? 'post' : page}
      onChange={(e) => showPage(e.target.value as DesignPage | 'home' | 'post')}
    >
      <option value="home">首頁</option>
      {mode === 'tokens' && <option value="post">文章版型</option>}
      {(Object.keys(designPages) as DesignPage[]).map((k) => (
        <option key={k} value={k}>
          {k === 'map' ? '文章星圖' : tr(surfaceNames[k])}
        </option>
      ))}
    </select>
  )
  const actual = real && realAllowed ? real : undefined
  const boardDisabled =
    selected.kind === 'board' && data.pages.some((p) => p.id === 'stickies' && !p.enabled)
  const lockedReason =
    selected.kind === 'board' && (ui.board === false || boardDisabled)
      ? '便利貼入口或頁面已停用'
      : selected.kind === 'shelf' && ui.shelf === false
        ? '首頁輪播已停用'
        : selected.kind === 'profile' && data.features.profile === false
          ? '首頁自介已停用'
          : ''
  function reorder(offset: number) {
    move(selected.id, list[index + (offset < 0 ? -1 : 2)]?.id ?? '', zone)
  }
  const controls = (
    <div className="vdHeader">
      <button title="其他主題設定" onClick={back}>
        <ArrowLeft />
        主題設定
      </button>
      <nav>
        {modes.map(([id, label, Icon]) => (
          <button
            key={id}
            data-tour={id === 'article' ? 'article-layout' : id}
            aria-pressed={mode === id}
            onClick={() => {
              setMode(id)
              if (id === 'home' && mode === 'article') showPage('home')
              if (id !== 'tokens') showArticle(id === 'article')
            }}
          >
            <Icon />
            {id === 'home' && page !== 'home' ? '頁面編排' : tr(label)}
          </button>
        ))}
      </nav>
      {mode !== 'article' && chooser}
      <button
        className="soft"
        data-tour="astro-preview"
        disabled={loading || (!actual && (blocked || !realAllowed))}
        onClick={() => (actual ? exitReal() : void preview())}
        title={
          !realAllowed
            ? '此範圍沒有適合公開試讀的文章'
            : blocked
              ? '請先完成表單或處理指令變更'
              : '在隔離副本試讀目前表單，不寫入原稿'
        }
      >
        {actual ? <SquarePen /> : <SquareArrowOutUpRight />}
        {loading ? '建置中…' : actual ? '返回設計' : 'Astro 實景'}
      </button>
    </div>
  )
  const layers = (
    <>
      <section className="msHeader">
        <button
          aria-pressed={additive}
          onClick={() => setAdditive(!additive)}
          title="連續點選來增減項目"
        >
          <Layers />
          多選
        </button>
        <button onClick={() => bulk('all')}>全選此區</button>
        <small>Ctrl 加選 · Shift 連選或框選</small>
      </section>
      {mobile && (
        <section className="bxNotice">
          手機獨立編排 · 文字共用
          <br />
          新卡只在手機顯示。<button onClick={resetPhone}>重設此頁手機排版</button>
        </section>
      )}
      {zones.map((z) => (
        <div key={z}>
          <div className="vdCaption">
            {name(z)}{' '}
            <small>
              {d[z].filter((b) => !b.hidden).length} / {d[z].length}
            </small>
          </div>
          {d[z].map((b, i) => {
            const Icon = icon[b.kind]
            return (
              <div
                key={b.id}
                data-layer={b.id}
                className={'vdLayer ' + (b.hidden ? ' muted' : '')}
                onKeyDown={(e) => {
                  if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
                    e.preventDefault()
                    move(
                      b.id,
                      d[z][i + (e.key === 'ArrowUp' ? -1 : 2)]?.id ??
                        (i === 0 && e.key === 'ArrowUp' ? b.id : ''),
                      z,
                    )
                  }
                }}
              >
                <button
                  onClick={(e) => hitBlock(b.id, e)}
                  aria-pressed={selectedIds.includes(b.id)}
                  title={tr(labels[b.kind]) + ' · Alt + ↑ ↓'}
                >
                  <GripVertical />
                  <Icon />
                  <span>
                    {label(b)}
                    {boxFor(b, mobile).group && (
                      <small className="msBadge" title="按 Alt 點選單一成員">
                        {boxFor(b, mobile).groupName || '群組'}
                      </small>
                    )}
                  </span>
                  {boxFor(b, mobile).row && <small className="bxDot">分欄</small>}
                </button>
                {b.kind !== 'feed' && !protectedSection(b.id) && (
                  <button
                    aria-label={(b.hidden ? '顯示' : '隱藏') + label(b)}
                    onClick={() => remove(b)}
                  >
                    {b.hidden ? <EyeOff /> : <Eye />}
                  </button>
                )}
              </div>
            )
          })}
          <div className="vdAdd" data-end-zone={z}>
            <button
              data-tour={z === 'main' ? 'add-text' : undefined}
              aria-label={name(z) + '新增文字卡'}
              onClick={() => add(z, 'text')}
            >
              <Plus />
              文字卡
            </button>
            <button aria-label={name(z) + '新增分隔線'} onClick={() => add(z, 'divider')}>
              <Minus />
              分隔線
            </button>
          </div>
        </div>
      ))}
      <div className="vdCaption">側欄位置</div>
      <div className="vdGroup">
        {(
          [
            ['left', '左側', PanelLeft],
            ['right', '右側', PanelRight],
            ['top', '上方', PanelTop],
            ['bottom', '下方', PanelBottom],
          ] as const
        ).map(([v, l, I]) =>
          mobile && (v === 'left' || v === 'right') ? null : (
            <button key={v} title={tr(l)} onClick={() => edit({ side: v })} aria-pressed={d.side === v}>
              <I />
              {tr(l)}
            </button>
          ),
        )}
      </div>
      <p>拖曳中可滾動。右鍵管理區塊，Alt + ↑ ↓ 排序。</p>
    </>
  )
  const inspector = (
    <>
      <div className="vdCaption">
        {tr(areas?.[selected.id] || labels[selected.kind])}
        <small>
          {index + 1} / {list.length}
        </small>
      </div>
      <div className="vdTools">
        <button title="向上移動" disabled={!index} onClick={() => reorder(-1)}>
          <ArrowUp />
        </button>
        <button title="向下移動" disabled={index === list.length - 1} onClick={() => reorder(1)}>
          <ArrowDown />
        </button>
        {selected.kind !== 'hero' && selected.kind !== 'feed' && (
          <>
            {!mobile && (
              <button
                title="移到另一區"
                onClick={() => move(selected.id, '', zone === 'main' ? 'sidebar' : 'main')}
              >
                <ArrowRightLeft />
              </button>
            )}
            {free && (
              <>
                <button
                  title="複製區塊"
                  onClick={() => add(zone, selected.kind === 'divider' ? 'divider' : 'text', selected)}
                >
                  <Copy />
                </button>
                <button title={mobile ? '切換手機顯示' : '刪除區塊'} onClick={() => remove(selected)}>
                  <Trash2 />
                </button>
              </>
            )}
          </>
        )}
      </div>
      <BoxInspector
        key={String(mobile)}
        data={d}
        zone={zone}
        block={selected}
        mobile={mobile}
        apply={(items) => edit({ [zone]: items })}
      />
      {lockedReason ? (
        <p>
          {tr(lockedReason)}{' '}
          {boardDisabled ? (
            <button type="button" onClick={() => repair('stickies')}>
              {isEnglish() ? 'Review sticky notes page' : '查看便利貼頁面開關'}
            </button>
          ) : selected.kind === 'profile' ? (
            <button type="button" onClick={() => repair('profile')}>
              {isEnglish() ? 'Review profile visibility' : '查看首頁自介開關'}
            </button>
          ) : canOpenCards ? (
            <button type="button" onClick={() => repair('cards')}>
              {isEnglish() ? 'Go to home cards' : '前往首頁資訊卡'}
            </button>
          ) : (
            <small>
              {isEnglish()
                ? 'Finish the current form before opening Home cards in Brand, home and reading layout.'
                : '請先完成目前表單，再到「品牌、首頁與閱讀版面」檢查首頁資訊卡。'}
            </small>
          )}
        </p>
      ) : (
        selected.hidden && <button onClick={() => update(selected, { hidden: false })}>恢復顯示</button>
      )}
      <label>
        {selected.kind === 'section' ? '區塊小標（選填）' : '顯示標題'}
        <input
          maxLength={100}
          placeholder={selected.kind === 'hero' ? hero.title : '沿用原設定'}
          value={selected.title || ''}
          onChange={(e) => update(selected, { title: e.target.value || undefined })}
        />
      </label>
      {['hero', 'profile', 'board', 'text'].includes(selected.kind) && (
        <label>
          {selected.kind === 'hero' ? '封面副標題' : '顯示文字'}
          <textarea
            maxLength={selected.kind === 'text' ? 12000 : 1600}
            rows={selected.kind === 'text' ? 5 : 3}
            placeholder={selected.kind === 'hero' ? hero.subtitle : '選填'}
            value={selected.text || ''}
            onChange={(e) => update(selected, { text: e.target.value || undefined })}
          />
        </label>
      )}
      {selected.kind === 'text' && (
        <>
          <label>
            按鈕連結
            <input
              placeholder="/about/ 或 https://…"
              value={selected.href || ''}
              maxLength={512}
              onChange={(e) => update(selected, { href: e.target.value || undefined })}
            />
          </label>
          <label>
            按鈕文字
            <input
              maxLength={48}
              value={selected.link || ''}
              onChange={(e) => update(selected, { link: e.target.value || undefined })}
            />
          </label>
          <CardOptions
            enabled={data.googleFonts !== false}
            files={data.webFonts}
            block={selected}
            change={(p) => update(selected, p)}
          />
          <div className="vdCaption">背景</div>
          <div className="vdGroup">
            {(
              [
                ['plain', '留白'],
                ['panel', '卡片'],
                ['accent', '強調'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                aria-pressed={(selected.tone || 'panel') === v}
                onClick={() => update(selected, { tone: v })}
              >
                {tr(l)}
              </button>
            ))}
          </div>
        </>
      )}
      {(free || selected.kind === 'hero') && (
        <>
          <div className="vdCaption">對齊</div>
          <div className="vdGroup">
            {(
              [
                ['left', '靠左'],
                ['center', '置中'],
                ['right', '靠右'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                aria-pressed={
                  (selected.align || (selected.kind === 'divider' ? 'center' : 'left')) === v
                }
                onClick={() => update(selected, { align: v })}
              >
                {tr(l)}
              </button>
            ))}
          </div>
        </>
      )}
      {!free && <p>文字留空沿用原站設定，其他頁面的作者資料與訂閱標題會保留。</p>}
    </>
  )
  const rows = Array.from(
    new Map([
      ...entries.map((e) => [e.slug, e.title] as const),
      ...Object.keys(d.overrides)
        .filter((k) => !entries.some((e) => e.slug === k))
        .map((k) => [k, '找不到原文 · ' + k] as const),
    ]),
  )
  const matches = rows.filter(([id, title]) =>
    (title + ' ' + id).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const articleList = (
    <>
      <div className="vdCaption">套用範圍</div>
      <div className="vdGroup">
        {(
          [
            ['all', '全站'],
            ['category', '分類'],
            ['post', '單篇'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            aria-pressed={scope === k}
            onClick={() => {
              choose(k)
              filter('')
            }}
          >
            {tr(l)}
          </button>
        ))}
      </div>
      {scope === 'category' && (
        <CategoryFilter
          inline
          label="分類版型"
          value={category.replaceAll('/', ' / ')}
          options={paths}
          matches={entries}
          badges={Object.fromEntries(
            Object.keys(d.categories).map((k) => [k.replaceAll('/', ' / '), '自訂版型']),
          )}
          choose={(key) => group(key.replaceAll(' / ', '/'))}
        />
      )}
      {scope === 'post' && (
        <>
          <input
            type="search"
            placeholder="搜尋標題或路徑"
            aria-label="搜尋套用範圍"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          {!matches.length && <p>沒有相符項目</p>}
          {matches.map(([k, l]) => (
            <button
              key={k}
              title={k}
              className="vdItem"
              aria-pressed={slug === k}
              onClick={() => target(k)}
            >
              {l}
              <small>{d.overrides[k] ? '自訂' : ''}</small>
            </button>
          ))}
        </>
      )}
      {scope === 'all' && (
        <>
          <p>單篇設定優先，其次是最接近的子分類、父分類，最後才使用全站版型。</p>
          <div className="vdCaption">已有例外</div>
          {!Object.keys(d.categories).length && !Object.keys(d.overrides).length && (
            <p>目前全部沿用全站版型。選擇「分類」或「單篇」建立例外。</p>
          )}
          {Object.entries(d.categories).map(([k, v]) => (
            <button
              key={k}
              className="vdItem"
              onClick={() => {
                choose('category')
                group(k)
              }}
            >
              {k}
              <small>{tr(variants[v][0])}</small>
            </button>
          ))}
          {Object.entries(d.overrides).map(([k, v]) => (
            <button
              key={k}
              className="vdItem"
              onClick={() => {
                choose('post')
                target(k)
              }}
            >
              {entries.find((e) => e.slug === k)?.title || k}
              <small>{tr(variants[v][0])}</small>
            </button>
          ))}
        </>
      )}
    </>
  )
  const layouts = (
    <>
      <div className="vdCaption">
        {scope === 'all' ? '全站預設' : scope === 'category' ? '分類版型' : '單篇版型'}
      </div>
      <b>
        {scope === 'all'
          ? '一般文章'
          : scope === 'category'
            ? category || '尚無分類'
            : selectedEntry?.title || slug || '尚無文章'}
      </b>
      <p>
        {current ? '目前指定' : '繼承上層'} · {tr(variants[layout][0])}
      </p>
      {(Object.keys(variants) as ArticleLayout[]).map((v) => (
        <button
          key={v}
          className="vdVariant"
          aria-pressed={current === v}
          disabled={scope === 'category' ? !category : scope === 'post' ? !slug : false}
          onClick={() => setLayout(v)}
        >
          <span className={'vdSketch vd-' + v}>
            <i />
            <i />
            <i />
            <i />
          </span>
          <span>
            {tr(variants[v][0])}
            <small>{tr(variants[v][1])}</small>
          </span>
        </button>
      ))}
      {scope !== 'all' && (
        <button disabled={!current} onClick={() => setLayout()}>
          <RotateCcw />
          恢復繼承
        </button>
      )}
      <p>小說和碎片保留專用版面。單篇規則依網址套用，改網址後請重新核對。</p>
      {!realAllowed && <p>此範圍沒有可公開試讀的文章，先用畫布試排。</p>}
    </>
  )
  const themes = (
    <>
      <p>用上方頁面選單切換試排內容。實景可直接試讀各頁。</p>
      <ThemeLibrary data={d} edit={edit} />
      <div className="vdCaption">配色與間距預設</div>
      {(
        [
          ['月台', '#565095', '#cbbfff', 18, 26],
          ['松林', '#22665a', '#89d4b6', 10, 32],
          ['暮光', '#934559', '#ffb9a9', 24, 20],
        ] as const
      ).map(([l, light, dark, radius, gap]) => (
        <button className="vdItem" key={l} onClick={() => token({ light, dark, radius, gap })}>
          <i style={{ background: 'linear-gradient(90deg,' + light + ' 50%,' + dark + ' 50%)' }} />
          {l}
        </button>
      ))}
      <p>
        這裡控制強調色和版面間距。字型可在「主題設定 →
        字型」設定或匯入。語法、區塊配色和套組也在主題設定中。
      </p>
      <button
        disabled={!data.designer}
        onClick={() => {
          exitReal()
          change({ designer: undefined })
        }}
      >
        <RotateCcw />
        停用所有設計器規則
      </button>
      <p>將移除首頁與文章例外，回到原站設定。套用前可以復原。</p>
    </>
  )
  const tokens = (
    <>
      <ThemeOptions data={d} token={token} dark={dark} night={night} />
      {(
        [
          ['gap', '區塊間距', 8, 56, 1],
          ['radius', '圓角', 0, 40, 1],
          ['width', '文章寬度', 620, 1320, 10],
          ['leading', '文章行高', 1.4, 2.6, 0.05],
        ] as const
      ).map(([k, l, min, max, step]) => (
        <label key={k}>
          <div className="vdCaption">
            {l}
            <small>
              {d.tokens[k]}
              {k !== 'leading' && ' px'}
            </small>
          </div>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            aria-label={l}
            value={d.tokens[k]}
            onChange={(e) => {
              token({ [k]: +e.target.value })
            }}
          />
        </label>
      ))}
      <p>沉浸、寬幅與筆記版型會依各自的閱讀寬度限制調整。</p>
      <button onClick={() => edit({ tokens: initialDesign(ui, data.art?.radius).tokens })}>
        還原這組
      </button>
    </>
  )
  return (
    <div className="visualDesigner" ref={container}>
      {controls}
      {menu && (
        <div
          className="vdMenu"
          role="menu"
          style={{ left: menu.x, top: menu.y }}
          onClick={() => showMenu(undefined)}
        >
          {multi ? (
            <>
              <button onClick={() => bulk('group')}>
                建立群組 <kbd>Ctrl G</kbd>
              </button>
              <button onClick={() => bulk('ungroup')}>
                解除群組 <kbd>Ctrl ⇧ G</kbd>
              </button>
              <button onClick={() => bulk('up')}>整組上移</button>
              <button onClick={() => bulk('down')}>整組下移</button>
              <button disabled={!members.every(isFree)} onClick={() => bulk('duplicate')}>
                複製選取區塊
              </button>
              <button onClick={() => bulk('member', menu.id)}>單獨編輯這個區塊</button>
              <button
                onClick={() => arrange({ action: 'key', id: menu.id, key: 'F2' })}
                disabled={!boxFor(selected, mobile).group}
              >
                群組名稱 <kbd>F2</kbd>
              </button>
              <button onClick={() => void removeMany()}>
                {mobile ? '手機隱藏' : '移除或隱藏'} <kbd>Del</kbd>
              </button>
            </>
          ) : (
            <>
              <button onClick={() => arrange({ action: 'key', key: 'F2', id: menu.id })}>
                編輯標題 <kbd>F2</kbd>
              </button>
              <button disabled={!index} onClick={() => reorder(-1)}>
                向上移動 <kbd>Alt ↑</kbd>
              </button>
              <button disabled={index === list.length - 1} onClick={() => reorder(1)}>
                向下移動 <kbd>Alt ↓</kbd>
              </button>
              {selected.kind !== 'hero' && selected.kind !== 'feed' && (
                <button
                  disabled={mobile}
                  onClick={() => move(selected.id, '', zone === 'main' ? 'sidebar' : 'main')}
                >
                  移至{zone === 'main' ? '側欄' : '主區'}
                </button>
              )}
              {free && (
                <button onClick={() => arrange({ action: 'key', id: menu.id, key: 'd' })}>
                  複製 <kbd>Ctrl D</kbd>
                </button>
              )}
              <button
                onClick={() => remove(selected)}
                disabled={selected.kind === 'feed' || protectedSection(selected.id)}
              >
                {free && !mobile ? '刪除' : selected.hidden ? '顯示' : '隱藏'} <kbd>Del</kbd>
              </button>
            </>
          )}
        </div>
      )}
      <div className="vdWork">
        <div role="region" aria-label="圖層與範圍" className="vdLayers" key={mode}>
          {mode === 'home' ? layers : mode === 'article' ? articleList : themes}
        </div>
        <div className="vdCenter">
          <div className="vdDevices">
            <strong>{actual ? '本機試讀' : '即時試排'}</strong>
            <button aria-label="桌機試排" aria-pressed={!mobile} onClick={() => switchDevice(false)}>
              <Monitor />
            </button>
            <button aria-label="手機試排" aria-pressed={mobile} onClick={() => switchDevice(true)}>
              <Smartphone />
            </button>
            {actual && !article && (
              <button aria-pressed={browse} onClick={() => interact(!browse)}>
                {browse ? '繼續編排' : '操作網頁'}
              </button>
            )}
            {
              <>
                <button aria-label="淺色試排" aria-pressed={!dark} onClick={() => night(false)}>
                  <Sun />
                </button>
                <button aria-label="深色試排" aria-pressed={dark} onClick={() => night(true)}>
                  <Moon />
                </button>
              </>
            }
          </div>
          <div className="vdStage">
            {actual ? (
              <LiveFrame
                url={actual.url + route}
                mobile={mobile}
                act={arrange}
                state={{
                  blocks: {
                    main: desktop.main,
                    sidebar: desktop.sidebar,
                    side: desktop.side,
                    phoneSide: desktop.phoneSide,
                    tokens: desktop.tokens,
                  },
                  mobile,
                  layout,
                  selected: selected.id,
                  selection: selectedIds,
                  dark,
                  edit: mode === 'home' && !article && !browse,
                }}
              />
            ) : (
              <DesignCanvas
                data={d}
                selected={selected.id}
                selection={selectedIds}
                onMarquee={marquee}
                onSelect={hitBlock}
                onMove={move}
                onResize={resize}
                dark={dark}
                mobile={mobile}
                layout={article ? layout : undefined}
                title="文章標題"
                sectionLabels={areas || undefined}
                page={page}
                posts={posts
                  .slice(0, 8)
                  .map((e) => ({ title: e.title, category: e.categories[0] || '' }))}
                appearance={data}
                presentation={ui}
                hero={hero}
              />
            )}
          </div>
          <small className="vdStatus" role="status">
            {message ||
              (actual
                ? '本機 Astro 實景 · 點選或拖曳區塊 · 操作網頁可試用互動元件'
                : loading
                  ? '正在建立隔離預覽…'
                  : article
                    ? '示意內文 · 以 Astro 實景核對正式排版'
                    : '拖曳區塊排序 · 把手調整位置與尺寸 · Alt 暫停吸附')}
          </small>
        </div>
        <div role="region" aria-label="設計屬性" className="vdInspector" key={mode + selected.id}>
          {mode === 'home' ? (
            multi ? (
              <MultiInspector
                key={mobile + ':' + selectedIds.join()}
                members={members}
                mobile={mobile}
                action={bulk}
                label={label}
              />
            ) : (
              inspector
            )
          ) : mode === 'article' ? (
            layouts
          ) : (
            tokens
          )}
        </div>
      </div>
    </div>
  )
}
