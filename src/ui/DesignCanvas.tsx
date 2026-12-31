import { tr } from './i18n'
import { sampleFace } from './FontPicker'
import { cardFamily } from '../shared/font-catalog'
import { resolveAuthor } from '../shared/author'
import { useStudio } from './studio'
import { ProjectAvatar } from './ProjectAvatar'
import { attachMarquee } from '../shared/marquee'
import { attachHandles } from '../shared/box-handles'
import { layoutCSS, boxFor, type Box } from '../shared/box-layout'
import { renderCard, cardStyle } from '../shared/rich-card'
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUpRight,
  ArrowDown,
  Search,
  Rss,
  Moon,
  Sun,
  GripVertical,
  ListTree,
  Pin,
} from 'lucide-react'
import {
  featureDefault,
  pageNames,
  type Appearance,
  type Designer,
  type DesignBlock,
  type ArticleLayout,
} from '../shared/appearance-schema'
import './design-canvas.css'

type Lane = 'main' | 'sidebar'
type Props = {
  page: string
  sectionLabels?: Record<string, string>
  data: Designer
  selected: string
  selection: string[]
  onMarquee: (ids: string[], additive: boolean) => void
  onSelect: (
    id: string,
    e?: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean },
  ) => void
  onResize: (id: string, box: Box) => void
  onMove: (id: string, before: string, zone?: Lane) => void
  dark: boolean
  mobile: boolean
  layout?: ArticleLayout
  title?: string
  posts: { title: string; category: string }[]
  presentation?: {
    statistics?: boolean
    shelf?: boolean
    board?: boolean
    brand?: string
    articleLink?: string
    mapLink?: string
    libraryLink?: string
    fragmentsLink?: string
    desktopSize?: number
    mobileSize?: number
    contentsWidth?: number
    footer?: string
  }
  appearance?: Appearance
  hero?: { title?: string; subtitle?: string }
}
const names = {
  section: '頁面區塊',
  hero: '首頁封面',
  feed: '文章列表',
  profile: '個人介紹',
  shelf: '碎片',
  board: '便利貼',
  text: '自訂文字',
  divider: '分隔線',
}
type Point = { lane: Lane; before: string }
type Vars = CSSProperties & Record<`--${string}`, string>
const wide = (n: number) => n + 'px'

// A live, inert sample. The open shadow root keeps Studio controls and blog
// styles separate, including inside dialogs. No iframe permissions, network
// requests, untrusted HTML or workspace scripts are needed for this canvas.

export function DesignCanvas({
  data,
  selected,
  page,
  sectionLabels,
  selection,
  onMarquee,
  onSelect,
  onResize,
  onMove,
  dark,
  mobile,
  layout,
  title,
  posts,
  presentation: ui = {},
  appearance,
  hero,
}: Props) {
  const s = useStudio()
  const writer = resolveAuthor(appearance?.identity, s.profile)
  const categories = Array.from(new Set(posts.map((p) => p.category).filter(Boolean)))
  const host = useRef<HTMLDivElement>(null)
  const [root, mount] = useState<ShadowRoot>()
  const [width, measure] = useState(1)
  const [status, announce] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = host.current!
    mount(el.shadowRoot ?? el.attachShadow({ mode: 'open' }))
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width))
    measure(el.clientWidth)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (layout || !root || !selected) return
    const el = Array.from(root.querySelectorAll<HTMLElement>('[data-design-id]')).find(
      (e) => e.dataset.designId === selected,
    )
    if (!el || !scroll.current) return
    const box = scroll.current.getBoundingClientRect(),
      pos = el.getBoundingClientRect()
    if (
      pos.top < box.top - 1 ||
      pos.top >= box.bottom ||
      (pos.bottom > box.bottom && pos.height <= box.height)
    ) {
      scroll.current.scrollTop += pos.top - box.top - 12
    }
  }, [root, selected, layout])
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0
  }, [layout !== undefined])
  const visible = (b: DesignBlock) =>
    !b.hidden &&
    !(
      (b.kind === 'profile' && appearance?.features.profile === false) ||
      (b.kind === 'shelf' && ui.shelf === false) ||
      (b.kind === 'board' &&
        (ui.board === false || appearance?.pages.some((p) => p.id === 'stickies' && !p.enabled)))
    )
  const list = (lane: Lane) => data[lane].filter(visible)
  const sidebar = list('sidebar')
  const feature = (k: keyof Appearance['features']) => appearance?.features[k] ?? featureDefault(k)
  const tokens = data.tokens
  const viewport = mobile ? 390 : layout ? 1480 : 1160
  const scale = Math.max(0.05, Math.min(1, (width - 12) / viewport))
  const marquee = useRef(onMarquee)
  marquee.current = onMarquee
  useLayoutEffect(() => {
    if (!root || layout) return
    return attachMarquee(root, (ids, add) => marquee.current(ids, add))
  }, [root, layout, page, mobile])
  const focus = [...data.main, ...data.sidebar].find((b) => b.id === selected)
  const handles = useRef(onResize)
  handles.current = onResize
  const geometry = layoutCSS(data, mobile, page === 'home', true)
  useLayoutEffect(() => {
    if (!root || layout || !focus || !visible(focus)) return
    return attachHandles(root, {
      kind: focus.kind,
      id: selected,
      box: boxFor(focus, mobile),
      scale,
      change: (box) => handles.current(selected, box),
    })
  }, [root, layout, selected, scale, mobile, geometry, focus?.hidden, page])
  const vars: Vars = {
    ...Object.fromEntries(
      Object.entries(dark ? (tokens.night ?? {}) : (tokens.daylight ?? {})).map(([k, v]) => [
        '--' + k,
        v,
      ]),
    ),
    zoom: scale,
    width: viewport,
    minHeight: '100%',
    '--accent': dark ? tokens.dark : tokens.light,
    '--round': wide(tokens.radius),
    '--gap': wide(tokens.gap),
    '--leading': String(tokens.leading),
    '--body-size': wide(mobile ? (ui.mobileSize ?? 18) : (ui.desktopSize ?? 19)),
    '--aside': wide(ui.contentsWidth ?? 245),
    '--pixel': wide(1 / scale),
  }
  const pageEnabled = (id: string) => !appearance?.pages.some((p) => p.id === id && !p.enabled)
  const pages =
    appearance?.pages.filter((p) => p.enabled && p.nav).map((p) => p.label || tr(pageNames[p.id])) ??
    ['文章', '星圖', '文庫', '專案', '目標', '資源', '關於', '友鏈'].map(tr)
  function move(b: DesignBlock, point: Point) {
    if (point.before === b.id) return
    onMove(b.id, point.before, point.lane)
    announce(
      (b.title?.trim() || tr(names[b.kind])) + ' 已移至' + (point.lane === 'main' ? '主區' : '側欄'),
    )
  }
  function item(b: DesignBlock, lane: Lane, children: ReactNode) {
    const items = list(lane),
      i = items.indexOf(b)
    const name = b.title?.trim() || tr(sectionLabels?.[b.id] || names[b.kind])
    return (
      <div
        key={b.id}
        data-design-id={b.id}
        data-kind={b.kind}
        role="button"
        aria-label={name}
        aria-pressed={selection.includes(b.id)}
        title={name + ' · 拖曳排序，或按 Alt + ↑ / ↓'}
        tabIndex={0}
        className="piece"
        onClick={(e) => onSelect(b.id, e)}
        onKeyDown={(e) => {
          if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault()
            e.stopPropagation()
            const up = e.key === 'ArrowUp'
            if (up ? i > 0 : i < items.length - 1)
              move(b, { before: items[up ? i - 1 : i + 2]?.id ?? '', lane })
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            onSelect(b.id, e)
          }
        }}
      >
        {children}
        <span aria-hidden="true" className="grab">
          <GripVertical size={17} />
        </span>
      </div>
    )
  }
  function custom(b: DesignBlock) {
    const align = b.align ?? (b.kind === 'divider' ? 'center' : 'left')
    if (b.kind === 'divider')
      return (
        <div className="divider" data-align={align}>
          {b.title && <span>{b.title}</span>}
        </div>
      )
    return (
      <div
        className="custom"
        data-tone={b.tone || 'plain'}
        style={{
          textAlign: align,
          width: b.width && boxFor(b, mobile).width == null ? b.width + '%' : undefined,
          ...Object.fromEntries(
            Object.entries(cardStyle(b.css).style).map(([k, v]) => [
              k.replace(/-([a-z])/g, (_, l) => l.toUpperCase()),
              k === 'font-family' && appearance?.webFonts?.some((f) => f.family === cardFamily(b.css))
                ? JSON.stringify(sampleFace(cardFamily(b.css), appearance.webFonts)) + ', ' + v
                : v,
            ]),
          ),
        }}
      >
        {b.title && <h2>{b.title}</h2>}
        {b.text &&
          (b.format && b.format !== 'plain' ? (
            <div
              className="rich"
              onClick={(e) => e.preventDefault()}
              dangerouslySetInnerHTML={{ __html: renderCard(b) }}
            />
          ) : (
            <p>{b.text}</p>
          ))}
        {b.href && (
          <strong>
            {b.link || b.href} <ArrowUpRight size={16} />
          </strong>
        )}
      </div>
    )
  }
  function section(b: DesignBlock) {
    switch (b.kind) {
      case 'section':
        return (
          <div className={'panel sample ' + (page === 'map' && b.id === 'content' ? 'sampleMap' : '')}>
            {b.title && <strong>{b.title}</strong>}
            <h2>{tr(sectionLabels?.[b.id] || '')}</h2>
            {page === 'map' && b.id === 'content' ? (
              <div className="stars">
                ✧　 ·　　　　 ✴　 ·　　 ☆<br />
                　　 · 　 ✧　　 　 · 　　 ✴<br />
                ✶　　　 ·　　 ◆　　 ✧　· <br />　 ·　　 ✴ 　　 　　 ·　　✧
              </div>
            ) : (
              b.id !== 'heading' && (
                <div className="sampleRows">
                  <i />
                  <i />
                  <i />
                </div>
              )
            )}
          </div>
        )
      case 'hero':
        return (
          <div className="hero" data-align={b.align} style={{ textAlign: b.align }}>
            <h1>{b.title?.trim() || hero?.title || ui.brand || '我的網站'}</h1>
            <p>{b.text?.trim() || hero?.subtitle || '網站副標題'}</p>
            <div className="shortcuts">
              {[
                ui.articleLink ?? '閱讀文章',
                pageEnabled('map') && (ui.mapLink ?? '探索文章地圖'),
                pageEnabled('categories') && (ui.fragmentsLink ?? '讀碎片'),
                pageEnabled('library') && (ui.libraryLink ?? '逛文庫'),
                pageEnabled('stickies') && appearance?.home?.boardLink !== false && '便利貼',
                ...(appearance?.home?.links ?? []).map((l) => l.label),
              ].map(
                (label, i) =>
                  label && (
                    <span key={i}>
                      {label}
                      {i ? <ArrowUpRight size={15} /> : <ArrowDown size={15} />}
                    </span>
                  ),
              )}
            </div>
          </div>
        )
      case 'profile':
        return (
          <div className="panel profile">
            <ProjectAvatar className="avatar" />
            <h2>{b.title?.trim() || writer.name}</h2>
            {writer.headline && <p>{writer.headline}</p>}
            <p>{b.text?.trim() || writer.summary || '在 About 編輯室填寫自我介紹。'}</p>
            {ui.statistics !== false && posts.length > 0 && (
              <div className="stats">
                文章　<b>{posts.length}</b> 篇
              </div>
            )}
          </div>
        )
      case 'shelf':
        if (appearance?.home?.fragments === 'link')
          return (
            <div className="panel">
              <b>{b.title?.trim() || appearance.shelf.label || '碎片'}</b>
            </div>
          )
        return (
          <div className="panel shelf">
            <small>{b.title?.trim() || appearance?.shelf.label || '碎片'} ↗</small>
            <p>
              碎片摘錄第一行
              <br />
              第二行文字
              <br />
              最後一行
            </p>
            <div>{writer.penName}</div>
          </div>
        )
      case 'board':
        return (
          <div className="panel board">
            <b>{b.title?.trim() || '便利貼'} ↗</b>
            <small>{b.text?.trim() || '隨手記'}</small>
            {appearance?.home?.board !== 'link' && (
              <small style={{ flexBasis: '100%' }}>公開便利貼摘要</small>
            )}
          </div>
        )
      case 'feed':
        return (
          <div className="library">
            <div className="head">
              <h2>{b.title?.trim() || '文章'}</h2>
              <small>
                <Search size={17} /> 搜尋文章、分類或內文
              </small>
            </div>
            <div className="tabs">
              {[tr('全部'), ...categories.filter((c) => c !== '全部').slice(0, 6)].map((n) => (
                <span key={n}>{n}</span>
              ))}
            </div>
            {(posts.length
              ? posts.slice(0, 5)
              : ['文章標題一', '文章標題二', '文章標題三'].map(tr).map((title) => ({
                  title,
                  category: tr('文章分類'),
                }))
            ).map(({ title: label, category }, i) => (
              <div className="post" key={i}>
                <div>
                  <small>
                    ✦　{!i && <Pin size={13} />}　{category || '未分類'}
                  </small>
                  <h3>{label}</h3>
                </div>
                {i < 2 && <div className="cover" />}
              </div>
            ))}
          </div>
        )
      default:
        return custom(b)
    }
  }
  function home() {
    const showRail = sidebar.length > 0
    if (sectionLabels)
      return (
        <main>
          <div className="columns" data-side={data.side} data-empty={!showRail}>
            <div className="lane">{list('main').map((b) => item(b, 'main', section(b)))}</div>
            {showRail && <aside>{sidebar.map((b) => item(b, 'sidebar', section(b)))}</aside>}
          </div>
        </main>
      )
    return (
      <main>
        {list('main').map((b) =>
          b.kind === 'feed' ? (
            <div
              data-design-block={b.id}
              className="columns"
              key={b.id}
              data-side={data.side}
              data-empty={!showRail}
            >
              {item(b, 'main', section(b))}
              {showRail && <aside>{sidebar.map((s) => item(s, 'sidebar', section(s)))}</aside>}
            </div>
          ) : (
            item(b, 'main', section(b))
          ),
        )}
      </main>
    )
  }
  function article() {
    const column =
      layout === 'reading'
        ? Math.min(tokens.width, 760)
        : layout === 'notebook'
          ? Math.min(tokens.width, 880)
          : layout === 'wide'
            ? Math.max(tokens.width, 1180)
            : tokens.width
    return (
      <div className="reading" data-layout={layout} style={{ '--measure': wide(column) } as Vars}>
        <article>
          <header>
            {feature('articleTrail') && <small>文章　／　筆記</small>}
            <h1>{title || '文章標題'}</h1>
            <div className="byline">
              {feature('articleAuthor') && (
                <>
                  <ProjectAvatar className="avatar" />
                  <strong>{writer.author}</strong>
                </>
              )}
              {feature('articleDate') && <time>2026.02.22</time>}
              {feature('minutes') && <span>約 3 分鐘</span>}
              {feature('articleWords') && <span>約 786 字</span>}
              {feature('locate') && <b>✦ 在星圖定位</b>}
            </div>
          </header>
          <div className="prose">
            <h2>段落標題一</h2>
            <p>
              這是文章內文範例。調整閱讀寬度和行高時，可以觀察段落換行的位置，並檢查長句與標點之間的留白。
            </p>
            <blockquote>這是引用文字範例，用來比較引言與正文的層次。</blockquote>
            <h2>段落標題二</h2>
            <p>這是第二段示例文字，可切換版型，檢查目錄與段落之間的距離。</p>
            <p>在手機試排中，請留意標題折行與段落左右兩側的空間。</p>
          </div>
        </article>
        {feature('toc') && !mobile && (
          <div className="contents">
            <b>
              <ListTree size={18} /> 文章目錄
            </b>
            <p>{feature('tocNumbers') ? '1. ' : ''}段落標題一</p>
            <p>{feature('tocNumbers') ? '2. ' : ''}段落標題二</p>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="designCanvas" ref={host}>
      {root &&
        createPortal(
          <>
            <style>{css}</style>
            <style>{layout ? '' : geometry}</style>
            <style>
              {Object.entries({
                body: '.site',
                heading: '.site :is(h1,h2,h3)',
                article: '.site .prose',
                code: '.site :is(pre,code)',
                card: '.site .shelf p',
              })
                .map(([k, selector]) => {
                  const rule = appearance?.fonts[k as keyof Appearance['fonts']]
                  if (!rule) return ''
                  const family = sampleFace(rule.family, appearance?.webFonts)
                  const size = (mobile ? rule.mobile : undefined) ?? rule.size
                  return (
                    selector +
                    '{' +
                    (family && /^[\p{L}\p{M}\p{N} ._-]+$/u.test(family)
                      ? 'font-family:' +
                        (/^(serif|sans-serif|system-ui|monospace)$/.test(family)
                          ? family
                          : JSON.stringify(family)) +
                        ';'
                      : '') +
                    (size && Number.isFinite(size) ? 'font-size:' + size + 'px;' : '') +
                    '}'
                  )
                })
                .join('')}
            </style>
            <div
              ref={scroll}
              className="viewport"
              aria-label={layout ? '文章版型試排' : '首頁版面試排'}
              role="region"
            >
              <div
                className="site"
                style={vars}
                data-mode={dark ? 'dark' : 'light'}
                data-mobile={mobile}
              >
                <nav>
                  <span className="brand">
                    <ProjectAvatar className="avatar" source={appearance?.art?.logo} />
                    {ui.brand || '我的網站'}
                  </span>
                  <div>
                    {pages.map((p, i) => (
                      <span key={i}>{p}</span>
                    ))}
                  </div>
                  <span className="tools">
                    {feature('search') && <Search />}
                    {feature('rss') && <Rss />}
                    {feature('theme') && (dark ? <Moon /> : <Sun />)}
                  </span>
                </nav>
                {layout ? article() : home()}
                <footer>{ui.footer ?? '© ' + writer.author}</footer>
              </div>
              <span aria-live="polite" className="sr">
                {status}
              </span>
            </div>
          </>,
          root,
        )}
    </div>
  )
}
const css = String.raw`
* { box-sizing:border-box; min-width:0 }
.viewport {
  width:100%; height:100%; overflow:auto; overscroll-behavior:contain;
  scrollbar-width:thin;scrollbar-gutter:stable;scrollbar-color:#87839a80 transparent;
}
.site {
  --ink:#272641;--muted:#65617e;--paper:#f8f7fc;--body:#3e3b54;--surface:#fffefe;--line:#dfdcec;
  --sky:var(--dawn);--nav:#e5ebff;--focus:#5c43c0;--veil:#e5eaff80;
  color:var(--ink);margin-inline:auto;overflow-wrap:anywhere;
  background:radial-gradient(ellipse at 80% 38%,color-mix(in srgb,var(--accent) 7%,transparent),transparent 53%),var(--paper);
  font:400 17px/1.65 -apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans TC','Microsoft JhengHei',sans-serif;
  letter-spacing:.015em;user-select:none;isolation:isolate;overflow:clip;
}
.site[data-mode=dark] {
  --ink:#eeedfc;--muted:#afaecb;--paper:#121427;--body:#d5d4ea;--surface:#1a1d34;--line:#353856;
  --sky:var(--twilight);--nav:#121732;--focus:#d4c6ff;--veil:#14182f7a;
  background:radial-gradient(circle at 19% 28%,#fff9 .7px,transparent 1.35px) 0 0/317px 97px,
  radial-gradient(circle at 55% 68%,#b5befba3 .7px,transparent 1.3px) 0 0/211px 153px,
  radial-gradient(ellipse at 80% 34%,color-mix(in srgb,var(--accent) 10%,transparent),transparent 55%),var(--paper);
}
h1,h2,h3,p {margin:0;line-height:1.45}
h2 {font-size:24px}
small,time {font-size:15px; color:var(--muted)}
svg {vertical-align:middle}
.avatar {width:34px;aspect-ratio:1;border-radius:50%;object-fit:cover; flex:none;outline:1px solid var(--line);outline-offset:2px}
nav,.brand,nav div,.tools,.head,.head small,.byline,.board {display:flex;align-items:center;gap:14px}
nav {justify-content:space-between;padding:12px 4%;background:var(--nav);font-weight:500}
nav div {flex-wrap:wrap;justify-content:center;gap:4px 23px}
nav div span:first-child {font-weight:700;color:var(--accent)}
.brand {font-size:22px;font-weight:700;gap:12px}
.tools svg {width:20px;height:20px}
main, aside {display:grid;gap:var(--gap);align-items:start}
main {padding:var(--gap) 30px 40px}
.columns {display:grid;grid-template-columns:minmax(0,1fr) 240px;gap:var(--gap);align-items:start}
.columns[data-side=left] {grid-template-columns:240px minmax(0,1fr)}
.columns[data-side=left] aside {grid-column:1;grid-row:1}
.columns[data-side=bottom],.columns[data-empty=true] {grid-template-columns:1fr}
.columns[data-side=bottom] aside {grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.piece {position:relative;cursor:grab;border-radius:var(--round);outline:0}
.piece:active {cursor:grabbing}
.piece::after {
  content:'';pointer-events:none;position:absolute;inset:0;z-index:1;border-radius:inherit;
  border:calc(1.5 * var(--pixel)) solid transparent;
}
.piece:hover::after {border-color:color-mix(in srgb,var(--focus) 66%,transparent)}
.piece:focus-visible::after,.piece[aria-pressed=true]::after {
  border-color:var(--focus);
  box-shadow:0 0 0 calc(3 * var(--pixel)) color-mix(in srgb,var(--focus) 12%,transparent);
}
.grab {
  position:absolute;z-index:2;top:0;right:calc(11 * var(--pixel));transform:translateY(-40%);pointer-events:none;
  background:var(--focus);color:var(--paper);width:calc(19 * var(--pixel));height:calc(19 * var(--pixel));
  align-items:center;justify-content:center;border-radius:calc(6 * var(--pixel));display:none;
}
.grab svg{width:calc(14 * var(--pixel));height:calc(14 * var(--pixel))}
.piece:hover .grab,.piece:focus-visible .grab,.piece[aria-pressed=true] .grab {display:flex}
.piece[data-floating] {opacity:.45}
.piece[data-marker]::before {
  content:'';position:absolute;left:0;right:0;height:calc(3 * var(--pixel));border-radius:20px;
  background:var(--focus);box-shadow:0 0 0 var(--pixel) var(--paper);z-index:3;pointer-events:none;
}
.piece[data-marker=before]::before {top:max(-9px,calc(0px - var(--gap)/2))}
.piece[data-marker=after]::before {bottom:max(-9px,calc(0px - var(--gap)/2))}
.empty {border:2px dashed var(--focus);border-radius:var(--round);padding:16px;text-align:center;font-weight:600;color:var(--focus)}
.piece[data-kind=hero] {margin-inline:-30px;border-radius:0}
.piece[data-kind=hero]:first-child {margin-top:calc(-1 * var(--gap))}
.piece[data-kind=hero] .grab {transform:translateY(25%)}
.hero {
  min-height:390px;display:flex;flex-direction:column;justify-content:center;padding:38px 6.5% 95px;
  background:linear-gradient(90deg,var(--veil),transparent 72%),var(--sky) 75% center / max(100%,1485px) 100% no-repeat;
  mask-image:linear-gradient(black 66%,#000c 79%,transparent);
}
[data-mode=dark] .hero {color:white;text-shadow:0 2px 12px #14182f99}
.hero h1 {font-size:70px;letter-spacing:.025em;line-height:1.12}
.hero p {font-size:22px;margin:16px 0 22px;font-weight:500;white-space:pre-line}
.shortcuts {font-size:16px;font-weight:550}
.shortcuts span {display:inline-block;margin:0 22px 8px 0;border-bottom:1px solid currentColor}
.shortcuts svg {margin-left:4px}
.head {justify-content:space-between;flex-wrap:wrap}
.head h2 {font-size:33px}
.head small {font-size:15px;border-bottom:1px solid var(--line);padding-bottom:7px}
.tabs {display:flex;gap:10px 21px;flex-wrap:wrap;margin:14px 0 24px;border-bottom:1px solid var(--line);color:var(--muted)}
.tabs span {padding:3px 0 9px}
.tabs span:first-child {color:var(--accent);border-bottom:2px solid currentColor;font-weight:700}
.library {padding:8px 14px}
.post>div:first-child {flex:1}
.post {display:flex;align-items:center;gap:25px;min-height:137px;padding:21px 0;border-bottom:1px solid var(--line)}
.post h3 {margin-top:12px;font-size:25px}
.post small {color:var(--accent)}
.cover {background:var(--sky) 92% center/cover;min-height:148px;flex:0 0 36%;border-radius:var(--round)}
.post:nth-child(even) .cover {order:-1}
.panel,.custom:not([data-tone=plain]) {background:color-mix(in srgb,var(--surface) 83%,transparent);border:1px solid var(--line);border-radius:var(--round);padding:19px}
.profile .avatar {width:66px}
.profile h2 {font-size:22px;margin:13px 0 0}
.profile p {font-size:16px;line-height:1.65;margin-top:8px;color:var(--muted);white-space:pre-line}
.stats {margin-top:16px;padding-top:14px;border-top:1px solid var(--line);font-size:15px}
.shelf {background:linear-gradient(130deg,var(--surface),color-mix(in srgb,var(--accent) 9%,var(--surface)))}
.shelf p {font:17px/1.95 KaiTi,'DFKai-SB',serif;color:var(--body);margin:20px 0;letter-spacing:.04em}
.shelf div {text-align:right;color:var(--muted)}
.board {justify-content:space-between;border-style:dashed;flex-wrap:wrap}
.custom {min-height:20px}
main>.piece>.custom:not([data-tone=plain]) {padding:35px}
.custom p {white-space:pre-line;line-height:var(--leading);color:var(--body)}
.custom h2:not(:last-child){margin-bottom:10px}
.custom strong {display:inline-block;margin-top:10px;color:var(--accent)}
.custom[data-tone=accent] {border-left:3px solid var(--accent);background:color-mix(in srgb,var(--accent) 9%,transparent)}
.divider {display:flex;gap:14px;align-items:center;color:var(--muted);font-size:16px;min-height:32px}
.divider::before,.divider::after {content:'';height:1px;flex:1;background:var(--line)}
.divider[data-align=left]::before,.divider[data-align=right]::after {display:none}
.reading {display:flex;align-items:flex-start;justify-content:center;padding:42px 28px 58px;gap:var(--gap)}
article {max-width:var(--measure);flex:1}
header h1 {font-size:43px;line-height:1.28;margin:14px 0 20px}
.byline {color:var(--muted);font-size:16px;flex-wrap:wrap;gap:7px 15px}
.byline b {color:var(--accent)}
.byline .avatar {width:28px}
.contents {flex:0 0 var(--aside);border-left:1px solid var(--line);padding-left:22px;color:var(--muted)}
.contents p {margin-top:15px}
.contents b,.contents p:first-of-type {color:var(--accent)}
.prose {margin-top:32px;font-size:var(--body-size);padding:25px 29px;background:var(--surface);border-radius:var(--round);color:var(--body);letter-spacing:.045em}
.prose p,.prose blockquote {line-height:var(--leading);margin:1.16em 0}
.prose blockquote {padding:.5em 1em;border-left:3px solid var(--accent);color:var(--ink);background:color-mix(in srgb,var(--accent) 7%,transparent)}
.prose h2 {font-size:1.42em;color:var(--ink)}
[data-layout=reading] header {text-align:center}
[data-layout=reading] .byline {justify-content:center}
[data-layout=reading] h1 {font-family:Georgia,'PMingLiU',serif}
[data-layout=notebook] .prose {border-left:3px solid var(--accent);background:repeating-linear-gradient(transparent 0 calc(1em * var(--leading) - 1px),color-mix(in srgb,var(--accent) 10%,transparent) calc(1em * var(--leading))) var(--surface)}
footer {color:var(--muted);font-size:15px;text-align:center;padding:28px 0 60px}
[data-mobile=true] nav {padding:8px 16px;flex-wrap:wrap;gap:5px}
[data-mobile=true] nav div {width:100%;order:3;font-size:13px;gap:4px 11px}
[data-mobile=true] .brand {font-size:18px}
[data-mobile=true] main {padding-inline:18px}
[data-mobile=true] .piece[data-kind=hero] {margin-inline:-18px}
[data-mobile=true] .hero {min-height:290px;padding:25px 24px 56px;background-size:100% 100%,1403px 100%;justify-content:flex-start}
[data-mobile=true] .hero h1 {font-size:40px}
[data-mobile=true] .hero p {font-size:18px;margin:9px 0 13px}
[data-mobile=true] .shortcuts span {display:table;font-size:14px}
[data-mobile=true] .columns {grid-template-columns:1fr}
[data-mobile=true] .columns:not([data-side=bottom]) aside {grid-column:1;grid-row:1}
[data-mobile=true] .profile .avatar {float:left;margin:0 18px 6px 0}
[data-mobile=true] .head h2 {font-size:26px}
[data-mobile=true] .head small {font-size:13px;gap:8px}
[data-mobile=true] .post {flex-direction:column;align-items:stretch;gap:14px}
[data-mobile=true] .cover {flex:auto;order:-1}
[data-mobile=true] .tabs {font-size:15px;gap:5px 14px}
[data-mobile=true] .reading {padding:30px 15px}
[data-mobile=true] header h1 {font-size:34px}
[data-mobile=true] .prose {padding:18px}
[data-mobile=true] main>.piece>.custom:not([data-tone=plain]) {padding:18px}
.hero[data-align=center] {background-image:linear-gradient(90deg,transparent,var(--veil) 35% 65%,transparent),var(--sky)}
.hero[data-align=right] {background-image:linear-gradient(90deg,transparent 22%,var(--veil) 74%),var(--sky)}
.hero[data-align=right] .shortcuts span {margin-inline:22px 0}
.hero[data-align=center] .shortcuts span {margin-inline:11px}
[data-mobile=true] .hero[data-align=center] .shortcuts span {margin-inline:auto}
[data-mobile=true] .hero[data-align=right] .shortcuts span {margin-inline:auto 0}
.sr {position:absolute;inset:auto 0 0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}

.lane{display:grid;gap:var(--gap)}
.piece[data-picking]{opacity:.45}
.columns[data-side=top]{grid-template-columns:minmax(0,1fr)}
.columns[data-side=top] aside{grid-row:1;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr))}
.columns[data-side=top]>:first-child{grid-row:2}
.sample{padding:24px;border-radius:var(--round);background:var(--surface)}
.sampleRows i{display:block;width:90%;background:var(--line);margin:14px 0;height:10px;border-radius:5px}
.sampleRows i:last-child{width:65%}
.sampleMap{text-align:center;min-height:540px;background:var(--sky) center/cover;color:var(--ink)}
.stars{font-size:32px;line-height:2.6;color:var(--accent)}
.rich {white-space:normal}
.rich a{color:var(--accent)}
.custom[data-tone] {max-width:100%}
.piece:has(>.custom){display:grid}
.piece .custom{min-width:0;width:100%;overflow-wrap:anywhere}
.piece:has(>.custom) .custom{align-self:stretch}
[data-mobile=true] .columns[data-side=bottom] aside{grid-template-columns:1fr}
.piece .grab{display:none!important}
`
