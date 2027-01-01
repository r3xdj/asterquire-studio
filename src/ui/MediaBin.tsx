import { isEnglish, tr } from './i18n'
import { clipType } from './drop-marker'
import { askStudio } from './Confirm'
import { hasComposition, imeKey } from './composition'
import { FolderBar, folderOf, inFolder, uploadDir } from './AssetFolders'
import { WebImage } from './WebImage'
import { useEffect, useRef, useState, useMemo, type KeyboardEvent, type MouseEvent } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  Images,
  Grid2X2,
  GalleryHorizontal,
  Import,
  Check,
  X,
  SlidersHorizontal,
  ImagePlus,
  Star,
  Maximize2,
  ArrowDownToLine,
  RefreshCw,
  FolderOpen,
  List,
} from 'lucide-react'
import { parser } from '@lezer/markdown'
import { api, useStudio } from './studio'
import { locked, pageURL, type Entry, type Asset } from '../shared/model'
import { menuAt, useMemory } from './Desk'
import { Review } from './Pictures'
import { transferredFiles } from './image-input'
import { dragSource, importWebDrop } from './image-drop'
import { insertImages } from './TextEditor'
import './media-bin.css'

// Count source references, not text in fenced code or filenames in ordinary prose.
function references(body: string, doc: Entry, site: string) {
  const counts = new Map<string, number>()
  const prefix = pageURL(doc)
  const add = (raw: string) => {
    try {
      const url = new URL(raw.replace(/^<|>$/g, ''), site + prefix)
      if (url.origin !== site) return
      const name = decodeURIComponent(
        url.pathname.startsWith('/img/')
          ? url.pathname
          : url.pathname.startsWith(prefix)
            ? url.pathname.slice(prefix.length)
            : '',
      )
      if (name) counts.set(name, (counts.get(name) || 0) + 1)
    } catch {}
  }
  parser.parse(body).iterate({
    enter(n) {
      if (n.name === 'Image') {
        const url = n.node.getChild('URL')
        if (url) add(body.slice(url.from, url.to))
      }
      if (n.name === 'HTMLBlock' || n.name === 'HTMLTag') {
        for (const match of body
          .slice(n.from, n.to)
          .matchAll(/<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1/gi))
          add(match[2])
      }
    },
  })
  return counts
}
const sizeText = (bytes: number) =>
  bytes < 1024
    ? bytes + ' B'
    : bytes < 1048576
      ? Math.ceil(bytes / 1024) + ' KB'
      : (bytes / 1048576).toFixed(1) + ' MB'
function PreviewImage({ asset, path, zoom = false }: { asset: Asset; path: string; zoom?: boolean }) {
  const spot = useRef<HTMLSpanElement>(null)
  const [src, show] = useState('')
  const [px, measure] = useState('')
  useEffect(() => {
    const el = spot.current!
    let token = 0
    const observer = new IntersectionObserver(
      ([entry]) => {
        const request = ++token
        if (!entry.isIntersecting) {
          show('')
          return
        }
        void api('image', { path, name: asset.name, global: asset.global, thumbnail: !zoom })
          .then((url) => {
            if (token === request) show(url)
          })
          .catch(() => {
            if (token === request) show('error')
          })
      },
      { rootMargin: '60px' },
    )
    observer.observe(el)
    return () => {
      token++
      observer.disconnect()
    }
  }, [path, asset.name, asset.global, zoom])
  return (
    <span className="clipArt" ref={spot}>
      {src && src !== 'error' ? (
        <img
          alt=""
          draggable={false}
          src={src}
          onError={() => show('error')}
          onLoad={(e) => {
            if (zoom) measure(e.currentTarget.naturalWidth + ' × ' + e.currentTarget.naturalHeight)
          }}
        />
      ) : src ? (
        <span>無法預覽</span>
      ) : (
        <ImagePlus />
      )}
      {zoom && (
        <small>
          {px}　{sizeText(asset.size)}
        </small>
      )}
    </span>
  )
}
export function ClipStrip({ doc, body }: { doc: Entry; body: string }) {
  const s = useStudio(),
    path = doc.path
  // Preserve both choices during a zoom or a move between displays. With the
  // preview beside the writer a short viewport may otherwise show just one line.
  const normalBin = useMemory('clips-open', true)
  const shortBin = useMemory('clips-open-short', false)
  const shortScreen = useMemo(() => matchMedia('(max-height: 560px)'), [])
  const [short, setShort] = useState(shortScreen.matches)
  useEffect(() => {
    const update = () => setShort(shortScreen.matches)
    shortScreen.addEventListener('change', update)
    update()
    return () => shortScreen.removeEventListener('change', update)
  }, [shortScreen])
  const [open, toggle] = short ? shortBin : normalBin
  const [mode, layout] = useMemory('clip-layout', 'strip')
  const [scale, resize] = useMemory('clip-size', 93)
  const [height, stretch] = useMemory('clip-height', 218)
  const [scope, where] = useMemory('scope:' + doc.id, 'local')
  const global = scope === 'site' && !locked(doc.kind)
  const [localDir, enterLocal] = useMemory('clip-dir:' + doc.id, '')
  const [globalDir, enterGlobal] = useMemory('clip-dir:global', '')
  const sub = global ? globalDir : localDir
  const destination =
    tr(global ? '全站公開 /img/' : '本篇 /') + (uploadDir(sub) ? uploadDir(sub) + '/' : '')
  const enter = global ? enterGlobal : enterLocal
  const [items, list] = useState<Asset[]>([])
  const [loading, load] = useState(true)
  const [busy, setBusy] = useState(false)
  const [rev, bump] = useState(0)
  const [query, search] = useMemory('clips-q:' + doc.id, '')
  const [filter, limit] = useMemory('clips-filter:' + doc.id, 'all')
  const [sort, order] = useMemory('clip-sort', 'name')
  const [stars, star] = useMemory<string[]>('clip-stars', [])
  const [selected, pick] = useState<string[]>([])
  const [editing, edit] = useState('')
  const [inUse, reviewUsage] = useState<{ path: string; name: string; global: boolean }>()
  const [options, adjust] = useState(false)
  const [zoom, look] = useState('')
  const [focusDrop, light] = useState(false)
  const [refs, count] = useState(new Map<string, number>())
  const area = useRef<HTMLDivElement>(null),
    upload = useRef<HTMLInputElement>(null),
    stage = useRef<HTMLDialogElement>(null),
    dialog = useRef<HTMLDialogElement>(null)
  const last = useRef(''),
    finder = useRef<HTMLInputElement>(null)
  const src = (name: string) => (global ? '/img/' + name : name)
  const key = (name: string) => (global ? 'global' : path) + '/' + name
  const refresh = () => bump((x) => x + 1)
  const cover = String(s.fields.cover || '').replace(/^\.\//, '')
  const hits = (name: string) => (refs.get(src(name)) || 0) + Number(src(name) === cover)
  useEffect(() => {
    const timer = setTimeout(() => count(references(body, doc, s.project!.siteOrigin)), 190)
    return () => clearTimeout(timer)
  }, [body, path])
  useEffect(() => {
    if (!open) return
    let alive = true
    load(true)
    void api('assets', { path, global })
      .then((files) => {
        if (alive) list(files)
      })
      .catch((e) => {
        if (alive) s.notice(e)
      })
      .finally(() => {
        if (alive) load(false)
      })
    window.addEventListener('studio-assets', refresh)
    return () => {
      alive = false
      window.removeEventListener('studio-assets', refresh)
    }
  }, [path, global, rev, open])
  const results = useMemo(() => {
    const terms = query.toLowerCase().trim().split(/\s+/)
    return items
      .filter(
        ({ name }) =>
          inFolder(name, sub) &&
          terms.every((word) => name.toLowerCase().includes(word)) &&
          (filter === 'all' ||
            (filter === 'used'
              ? hits(name) > 0
              : filter === 'free'
                ? hits(name) === 0
                : filter === 'star'
                  ? stars.includes(key(name))
                  : filter === 'jpg'
                    ? /\.jpe?g$/i.test(name)
                    : name.toLowerCase().endsWith('.' + filter))),
      )
      .sort((a, b) =>
        sort === 'size'
          ? b.size - a.size
          : sort === 'recent'
            ? (b.modified || 0) - (a.modified || 0)
            : a.name.localeCompare(b.name, 'zh-TW', { numeric: true }),
      )
  }, [items, query, filter, sort, stars, refs, cover, global, sub])
  const names = results.map((a) => a.name)
  const chosen = selected.filter((n) => names.includes(n))
  const single = results.find((a) => a.name === chosen.at(-1))
  const viewed = results.find((a) => a.name === zoom)
  const reset = () => {
    search('')
    limit('all')
    pick([])
    last.current = ''
  }
  const scrollKey = 'clip-offset:' + key('')
  useEffect(() => {
    const el = area.current
    if (!el || loading) return
    const pos = Number(s.pageState.get(scrollKey + mode) || 0)
    if (mode === 'strip') el.scrollLeft = pos
    else el.scrollTop = pos
    function wheel(e: WheelEvent) {
      if (
        !el ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        mode !== 'strip' ||
        !e.deltaY ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ||
        el.scrollWidth <= el.clientWidth
      )
        return
      e.preventDefault()
      el.scrollLeft += e.deltaY * (e.deltaMode ? 15 : 1)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [loading, mode, open, scrollKey])
  useEffect(() => {
    if (!editing) return
    dialog.current?.showModal()
    const input = dialog.current?.querySelector('input')
    input?.focus()
    input?.setSelectionRange(0, Math.max(0, editing.split('/').at(-1)!.lastIndexOf('.')))
  }, [editing])
  useEffect(() => {
    if (viewed && !stage.current?.open) stage.current?.showModal()
  }, [viewed])
  function choose(n: string, e: MouseEvent | KeyboardEvent) {
    if (e.shiftKey && names.includes(last.current)) {
      const i = names.indexOf(last.current),
        j = names.indexOf(n)
      pick(names.slice(Math.min(i, j), Math.max(i, j) + 1))
    } else {
      last.current = n
      pick(
        e.ctrlKey || e.metaKey
          ? chosen.includes(n)
            ? chosen.filter((x) => x !== n)
            : [...chosen, n]
          : [n],
      )
    }
  }
  function fav(name: string) {
    const id = key(name)
    star(stars.includes(id) ? stars.filter((k) => k !== id) : [...stars, id])
  }
  function insert(files: string[]) {
    if (s.current?.path === path && s.editable && files.length) insertImages(files.map(src))
  }
  async function remove(name: string) {
    reviewUsage(undefined)
    if (!s.editable || s.pending.length) return s.notice('請先儲存全部文件後再回收素材')
    const args = { name, path, global, trash: true },
      preview = await api('media', args)
    if (preview.refs.length || preview.unknown) {
      if (s.current?.path === path) reviewUsage({ path, name, global })
      return
    }
    if (
      s.current?.path !== path ||
      s.pending.length ||
      !(await askStudio('將 ' + (global ? '全站素材 ' : '') + name + ' 移至本機回收桶？', 'trash'))
    )
      return
    await api('media', { ...args, confirm: preview.token })
    refresh()
    pick([])
    s.schedule()
  }
  async function add(files: File[], source = '') {
    if ((!files.length && !source) || !s.editable || busy) return
    const project = s.project
    const active = () =>
      s.view === 'edit' &&
      s.project === project &&
      s.current === doc &&
      doc.path === path &&
      !!upload.current?.isConnected &&
      s.editable
    setBusy(true)
    try {
      if (source) {
        const file = await importWebDrop(source, destination, active, false, '在正文游標處插入圖片連結')
        if (!file) return
        if ('url' in file) return insertImages([file.url], file.alt || '圖片')
        files = [file]
      } else if (
        global &&
        !(await askStudio('將這 ' + files.length + ' 張圖片匯入' + destination + '？', 'media'))
      )
        return
      const added = await s.images(files, global, false, active, uploadDir(sub))
      if (!active()) return
      toggle(true)
      reset()
      order('recent')
      const newNames = added.map((n) => n.replace(/^\/img\//, ''))
      pick(newNames)
      last.current = newNames[0]
      area.current?.scrollTo(0, 0)
      s.notice('已匯入 ' + added.length + ' 張圖片，可拖到正文或按插入')
    } catch (e) {
      s.notice(e)
    } finally {
      setBusy(false)
    }
  }
  function move(n: string, step: number, preview = false, extend = false) {
    const i = Math.min(names.length - 1, Math.max(0, names.indexOf(n) + step))
    if (preview) {
      look(names[i])
      return
    }
    const a = names.indexOf(last.current)
    if (extend && a !== -1) pick(names.slice(Math.min(i, a), Math.max(i, a) + 1))
    else {
      last.current = names[i]
      pick([names[i]])
    }
    const b = area.current?.querySelectorAll<HTMLButtonElement>('.clip')[i]
    b?.focus({ preventScroll: true })
    b?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  const locate = (name: string) => s.showAsset(path, src(name))
  const keypress = (e: KeyboardEvent<HTMLButtonElement>, name: string) => {
    if (imeKey(e.nativeEvent)) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      pick(names)
      return
    }
    if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      const columns =
        mode === 'grid' ? Math.max(1, Math.floor((area.current!.clientWidth - 12) / (scale + 6))) : 1
      move(
        name,
        (
          { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -columns, ArrowDown: columns } as Record<
            string,
            number
          >
        )[e.key],
        false,
        e.shiftKey,
      )
      return
    }
    if (e.repeat || !['Enter', ' ', 'F2', 'Delete', 'Escape'].includes(e.key)) return
    e.preventDefault()
    if (e.key === 'Escape') {
      pick([])
      e.currentTarget.blur()
      return
    }
    if (e.key === ' ') {
      look(name)
      return
    }
    if (e.key === 'Enter') return insert(chosen.includes(name) ? chosen : [name])
    if (!s.editable) return
    if (chosen.includes(name) && chosen.length > 1)
      return s.notice('重新命名與刪除請一次選一張，方便核對引用')
    pick([name])
    if (e.key === 'F2') edit(name)
    if (e.key === 'Delete') void remove(name).catch(s.notice)
  }
  const startResize = (el: HTMLElement, y: number) => {
    const initial = area.current?.clientHeight || height
    const move = (e: PointerEvent) => stretch(Math.max(110, Math.min(460, initial + e.clientY - y)))
    const stop = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('lostpointercapture', stop)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('lostpointercapture', stop)
  }
  return (
    <section
      className={'clipStrip' + (focusDrop ? ' dropping' : '')}
      aria-label="文章素材面板"
      onKeyDown={(e) => {
        if (
          e.key === 'Escape' &&
          !imeKey(e.nativeEvent) &&
          !e.defaultPrevented &&
          !e.currentTarget.querySelector('dialog[open]')
        ) {
          if (options) adjust(false)
          else if (query) search('')
          else pick([])
        }
      }}
      onDragOver={(e) => {
        if (
          !e.dataTransfer.types.includes(clipType) &&
          e.dataTransfer.types.some((t) =>
            ['Files', 'text/html', 'text/uri-list', 'text/x-moz-url', 'text/plain'].includes(t),
          )
        ) {
          e.preventDefault()
          light(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) light(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        light(false)
        if (e.dataTransfer.types.includes(clipType)) return
        const files = transferredFiles(e.dataTransfer)
        void add(files, dragSource(e.dataTransfer, files, true))
      }}
    >
      <div className="binTools">
        <button
          className="binTitle"
          title="展開或收合單篇素材"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          {open ? <ChevronDown /> : <ChevronRight />}
          <Images />
          <b>素材</b>
          {open && <small>{results.length}</small>}
        </button>
        {open && (
          <>
            <div className="binSegment">
              <button
                aria-pressed={!global}
                disabled={busy}
                onClick={() => {
                  if (global) {
                    where('local')
                    reset()
                    list([])
                  }
                }}
              >
                本篇
              </button>
              {!locked(doc.kind) && (
                <button
                  aria-pressed={global}
                  disabled={busy}
                  title="全站公開素材"
                  onClick={() => {
                    if (!global) {
                      where('site')
                      reset()
                      list([])
                    }
                  }}
                >
                  全站
                </button>
              )}
            </div>
            <FolderBar
              key={path + global}
              compact
              path={path}
              global={global}
              value={sub}
              disabled={busy}
              onChange={(v) => {
                enter(v)
                reset()
                area.current?.scrollTo(0, 0)
              }}
            />
            <label className="binQuery">
              <Search />
              <input
                ref={finder}
                type="search"
                aria-label="搜尋素材"
                placeholder="搜尋素材…"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  pick([])
                }}
                onKeyDown={(e) => {
                  if (
                    (e.key === 'Enter' || e.key === 'ArrowDown') &&
                    names.length &&
                    !imeKey(e.nativeEvent)
                  ) {
                    e.preventDefault()
                    move(names[0], 0)
                  }
                }}
              />
            </label>
            <button
              title="篩選與排序"
              aria-expanded={options}
              aria-pressed={options || filter !== 'all'}
              onClick={() => adjust(!options)}
            >
              <SlidersHorizontal />
            </button>
            <button
              title={
                mode === 'strip' ? '展開素材網格' : mode === 'grid' ? '切換素材清單' : '切換素材膠卷'
              }
              onClick={() => layout(mode === 'strip' ? 'grid' : mode === 'grid' ? 'list' : 'strip')}
            >
              {mode === 'strip' ? <Grid2X2 /> : mode === 'grid' ? <List /> : <GalleryHorizontal />}
            </button>
          </>
        )}
        {!open && (
          <span className="binMeta" title={destination}>
            {destination}
          </span>
        )}
        <WebImage
          directory={uploadDir(sub)}
          compact
          disabled={!s.editable || busy}
          global={global}
          path={path}
          owner={doc.id}
          restricted={locked(doc.kind)}
          onUse={(url, alt) => {
            if (s.current?.path === path) insertImages([url], alt)
          }}
          onSaved={(value) => {
            if (s.current?.path !== path) return
            toggle(true)
            reset()
            order('recent')
            const name = value.replace(/^\/img\//, '')
            pick([name])
            last.current = name
            area.current?.scrollTo(0, 0)
            s.notice('已加入素材，可拖到正文或按插入')
          }}
        />
        <button
          className="binImport"
          disabled={!s.editable || busy}
          title={'匯入至 ' + destination}
          onClick={() => upload.current?.click()}
        >
          <Import />
          {busy ? '匯入中' : '匯入'}
        </button>
        <input
          ref={upload}
          type="file"
          hidden
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            void add(Array.from(e.target.files || []))
            e.target.value = ''
          }}
        />
      </div>
      {open && (
        <>
          {inUse?.path === path && inUse.global === global && (
            <div className="row wrap" role="status">
              <span className="grow">
                {isEnglish()
                  ? 'References need review. Nothing was deleted.'
                  : '仍有引用或無法完整核對，未回收素材。'}
              </span>
              <button type="button" onClick={() => locate(inUse.name)}>
                {isEnglish() ? 'Review references' : '核對素材引用'} · {inUse.name}
              </button>
              <button type="button" onClick={() => reviewUsage(undefined)}>
                {isEnglish() ? 'Dismiss' : '關閉'}
              </button>
            </div>
          )}
          {options && (
            <div className="binOptions">
              <select
                aria-label="篩選素材"
                value={filter}
                onChange={(e) => {
                  limit(e.target.value)
                  pick([])
                }}
              >
                {Object.entries({
                  all: '全部素材',
                  star: '已加星號',
                  used: '本篇已用',
                  free: '本篇未用',
                  jpg: 'JPG',
                  png: 'PNG',
                  gif: 'GIF',
                  webp: 'WebP',
                }).map(([k, v]) => (
                  <option key={k} value={k}>
                    {tr(v)}
                  </option>
                ))}
              </select>
              <select aria-label="素材排序" value={sort} onChange={(e) => order(e.target.value)}>
                <option value="name">檔名</option>
                <option value="recent">最新修改</option>
                <option value="size">檔案大小</option>
              </select>
              <input
                type="range"
                aria-label="縮圖大小"
                min={70}
                max={154}
                value={scale}
                onChange={(e) => resize(+e.target.value)}
              />
              <button title="重新整理素材" onClick={refresh}>
                <RefreshCw />
              </button>
              <button title="清除篩選" onClick={reset}>
                重設
              </button>
            </div>
          )}
          <div
            ref={area}
            className={'binItems ' + mode + (!results.length ? ' empty' : '')}
            style={
              { '--clip-size': scale + 'px', '--clip-height': height + 'px' } as React.CSSProperties
            }
            onScroll={(e) =>
              s.pageState.set(
                scrollKey + mode,
                mode === 'strip' ? e.currentTarget.scrollLeft : e.currentTarget.scrollTop,
              )
            }
          >
            {!results.length && (
              <div className="binEmpty">
                <ImagePlus />
                {loading ? (
                  '讀取中…'
                ) : query || filter !== 'all' ? (
                  <>
                    沒有符合的素材 <button onClick={reset}>清除篩選</button>
                  </>
                ) : (
                  <>拖入圖片存到{destination}，網路圖片也可直接引用</>
                )}
                {!loading && sub && items.length > 0 && (
                  <button
                    onClick={() => {
                      enter('')
                      pick([])
                      last.current = ''
                    }}
                  >
                    {query || filter !== 'all' ? '搜尋全部資料夾' : '顯示全部資料夾'}
                  </button>
                )}
              </div>
            )}
            {results.map(({ name, ...rest }) => {
              const active = chosen.includes(name),
                flag = stars.includes(key(name)),
                used = hits(name)
              const files = active ? chosen : [name]
              return (
                <button
                  type="button"
                  draggable
                  key={key(name) + rev}
                  title={name}
                  aria-pressed={active}
                  className={'clip ' + (active ? 'active' : '')}
                  onClick={(e) => choose(name, e)}
                  onDoubleClick={() => insert([name])}
                  onDragStart={(e) => {
                    if (!active) pick([name])
                    e.dataTransfer.effectAllowed = 'copy'
                    e.dataTransfer.setData(clipType, JSON.stringify({ path, names: files.map(src) }))
                  }}
                  onKeyDown={(e) => keypress(e, name)}
                  onContextMenu={(e) => {
                    if (!active) pick([name])
                    menuAt(e, [
                      ['放大預覽', () => look(name), 'Space'],
                      s.editable && ['插入 ' + files.length + ' 張', () => insert(files), 'Enter'],
                      [flag ? '移除星號' : '加上星號', () => fav(name)],
                      s.editable &&
                        doc.kind !== 'work' && ['設為封面', () => s.attrs({ cover: src(name) })],
                      ['素材庫與引用', () => locate(name)],
                      ['複製圖片路徑', () => navigator.clipboard.writeText(src(name))],
                      s.editable && files.length === 1 && ['重新命名', () => edit(name), 'F2'],
                      s.editable && files.length === 1 && ['移至回收桶', () => remove(name), 'Del'],
                    ])
                  }}
                >
                  <PreviewImage asset={{ name, ...rest }} path={path} />
                  <span className="clipName">{name}</span>
                  {mode === 'list' && <small>{sizeText(rest.size)}</small>}
                  {!!used && (
                    <span className="binUsed" title={'本篇使用 ' + used + ' 次'}>
                      <Check />
                      {used}
                    </span>
                  )}
                  {flag && <Star className="binStar" fill="currentColor" />}
                </button>
              )
            })}
          </div>
          {results.length > 0 && (
            <div className="binFoot">
              {single ? (
                <>
                  {chosen.length === 1 && (
                    <button
                      title={stars.includes(key(single.name)) ? '移除星號' : '加上星號'}
                      onClick={() => fav(single.name)}
                    >
                      <Star fill={stars.includes(key(single.name)) ? 'currentColor' : 'none'} />
                    </button>
                  )}
                  <span className="binMeta">
                    {chosen.length > 1
                      ? '已選 ' + chosen.length + ' 張'
                      : single.name + ' · ' + sizeText(single.size)}
                  </span>
                  {chosen.length === 1 && (
                    <>
                      <button title="放大預覽" onClick={() => look(single.name)}>
                        <Maximize2 />
                      </button>
                      <button title="素材庫與引用" onClick={() => locate(single.name)}>
                        <FolderOpen />
                      </button>
                    </>
                  )}
                  <button className="binImport" disabled={!s.editable} onClick={() => insert(chosen)}>
                    <ArrowDownToLine />
                    插入 {chosen.length} 張
                  </button>
                  <button title="取消選取素材" onClick={() => pick([])}>
                    <X />
                  </button>
                </>
              ) : (
                <span className="binMeta">
                  {global ? '全站公開' : '本篇素材'}　·　雙擊或拖曳插入　空白鍵預覽　Ctrl / Shift 多選
                </span>
              )}
            </div>
          )}
          {mode !== 'strip' && results.length > 0 && (
            <div
              role="separator"
              className="binGrip"
              tabIndex={0}
              title="調整素材區高度"
              aria-orientation="horizontal"
              aria-label="調整素材區高度"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                startResize(e.currentTarget, e.clientY)
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault()
                  stretch(Math.max(110, Math.min(460, height + (e.key === 'ArrowUp' ? -18 : 18))))
                }
              }}
            />
          )}
        </>
      )}
      {editing && (
        <dialog
          className="clipRename"
          ref={dialog}
          onCancel={(e) => {
            if (hasComposition()) e.preventDefault()
          }}
          onClose={() => edit('')}
        >
          <div className="row">
            <strong className="grow">重新命名素材</strong>
            <button type="button" onClick={() => dialog.current?.close()}>
              取消
            </button>
          </div>
          <Review
            path={path}
            global={global}
            name={editing}
            done={(name) => {
              if (!inFolder(name, sub)) enter(folderOf(name) || '.')
              reset()
              refresh()
              pick([name])
              dialog.current?.close()
            }}
          />
        </dialog>
      )}
      {viewed && (
        <dialog
          className="clipViewer"
          ref={stage}
          onClose={() => look('')}
          onCancel={() => look('')}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              move(zoom, e.key === 'ArrowRight' ? 1 : -1, true)
            }
            if (e.key === ' ' || e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              stage.current?.close()
              look('')
            }
          }}
        >
          <div className="binTools">
            <button title="上一張" disabled={names[0] === zoom} onClick={() => move(zoom, -1, true)}>
              <ChevronLeft />
            </button>
            <span className="binMeta">
              {names.indexOf(zoom) + 1} / {names.length}　{zoom}
            </span>
            <button title="下一張" disabled={names.at(-1) === zoom} onClick={() => move(zoom, 1, true)}>
              <ChevronRight />
            </button>
            <button
              disabled={!s.editable}
              onClick={() => {
                stage.current?.close()
                insert([zoom])
              }}
            >
              插入圖片
            </button>
            <button title="關閉預覽" onClick={() => stage.current?.close()}>
              <X />
            </button>
          </div>
          <PreviewImage key={zoom} asset={viewed} path={path} zoom />
        </dialog>
      )}
    </section>
  )
}
