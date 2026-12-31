import { itemCommands, usePanelHistory } from './design-actions'
import { useState, useRef, type ReactNode } from 'react'
import {
  parseNavigation,
  changeNavigation,
  changePageSize,
  layoutFile,
  menuFile,
  navigationFile,
  paginationFile,
  decodePage,
  renderPage,
  type Page,
  type Block,
} from '../shared/composer'
import type { Opened } from '../shared/model'
import { useStudio } from './studio'
import { Comparison } from './Sheets'
import { ArrowUp, ArrowDown, GripVertical, Trash2 } from 'lucide-react'
import { custom, titles, siteConfig, homepage, rss, atom } from '../shared/site-settings'
import { tr } from './i18n'
import { SiteSettings } from './SiteSettings'
import { NavigationEditor } from './NavigationEditor'
import { SiteImageField } from './SiteImageField'
import { PageCanvas } from './PageCanvas'
const forms = [
  [layoutFile, '主要導覽與順序'],
  [menuFile, '額外導覽連結'],
  [paginationFile, '首頁與封存分頁'],
  ...Object.entries(titles),
]
const targets = [
  ['astro.config.mjs', 'Astro、轉址與 Sitemap'],
  ['src/lib/content-paths.mjs', '正式網址與來源目錄'],
  ['src/pages/robots.txt.ts', '搜尋引擎 robots.txt'],
  ['src/pages/sitemap.xml.ts', '網站地圖'],
  ['src/pages/map.astro', '文章星圖'],
  ['src/pages/links.astro', '友情連結'],
  ['assets/site.css', '基礎字體與版面'],
  ['assets/design.css', '元件與排版'],
  ['assets/atmosphere.css', '星空與過場'],
  ['assets/interaction.css', '互動效果'],
  ['assets/hexo-reading.css', '閱讀與程式碼'],
  ['src/content.config.ts', '內容欄位'],
  ['package.json', '指令與依賴'],
]
export function SiteFiles() {
  const s = useStudio()
  const available = (list: string[][]) =>
    list.filter(([path]) => s.entries.some((e) => e.path === path))
  async function open(path: string, form: boolean) {
    if (form) return s.open(path, 'compose')
    await s.open(path)
    if (s.current?.path !== path) return
    s.preview.mode = '全文'
    s.update()
  }
  return (
    <div className="siteShortcuts">
      <p className="mut">
        {tr('這裡的變更會儲存在目前的 Blog。要調整編輯器與裝置偏好，請使用左下角的齒輪。')}
      </p>
      <div className="box">
        {s.entries.some((e) => e.path === 'src/lib/designer.mjs') &&
          !['src/lib/studio-surface.ts', 'src/lib/box-layout.ts', 'src/lib/marquee.ts'].every((path) =>
            s.entries.some((e) => e.path === path),
          ) && (
            <p>
              此網站仍使用舊版設計器。請先更新 Blog
              程式與相依套件。演練副本請用新名稱建立，原練習會保留。
            </p>
          )}
        {s.entries.some((e) => e.path === 'src/lib/marquee.ts') &&
          s.entries.some((e) => e.path === 'src/lib/box-layout.ts') &&
          s.entries.some((e) => e.path === 'src/lib/studio-surface.ts') &&
          s.entries.some((e) => e.path === 'src/lib/designer.mjs') &&
          s.entries.some((e) => e.path === custom) && (
            <button
              className="primary"
              data-tour="designer"
              onClick={async () => {
                s.designStart = true
                try {
                  await open(custom, true)
                } finally {
                  if (s.sheet !== 'compose') s.designStart = false
                }
              }}
            >
              <GripVertical />
              {tr('視覺化網站設計器')}
            </button>
          )}
        <b style={{ marginInlineStart: 10 }}>{tr('可調整欄位')}</b>
        <p>
          直接讀取目前檔案。先預覽差異，再套用到未存稿。Ctrl+Z 可復原。
          {' '}{s.prefs.autosave.enabled && s.prefs.autosave.scope === 'all'
            ? '已啟用程式碼自動儲存。'
            : '按 Ctrl+S 寫入 Blog。'}
        </p>
        <div className="grid">
          {available(forms)
            .filter(
              ([p]) =>
                (p !== layoutFile || navigationFile(s.entries) === layoutFile) &&
                (!s.entries.some((e) => e.path === siteConfig) ||
                  ![homepage, rss, atom, paginationFile].includes(p)),
            )
            .map(([path, label]) => (
              <button key={path} title={path} className="outline" onClick={() => open(path, true)}>
                {path === layoutFile && s.entries.some((e) => e.path === custom)
                  ? tr('額外導覽連結')
                  : tr(label)}
                <small>{path.split('/').at(-1)}</small>
              </button>
            ))}
        </div>
        <details>
          <summary>{tr('進階原始碼')}</summary>
          <p>全站索引規則與頁尾連結在 BaseLayout.astro。正式網址也可能由部署環境的 SITE_URL 覆寫。</p>
          <div className="grid">
            {available([
              [layoutFile, '網站骨架與 SEO'],
              [homepage, '首頁元件'],
              [rss, 'RSS'],
              [atom, 'Atom'],
              [siteConfig, '網站主設定'],
              ...targets,
            ]).map(([path, label]) => (
              <button key={path} title={path} className="outline" onClick={() => open(path, false)}>
                {tr(label)}
                <small>{path.split('/').at(-1)}</small>
              </button>
            ))}
          </div>
        </details>
      </div>
    </div>
  )
}
export function canCompose(d: Opened) {
  return (
    Object.hasOwn(titles, d.path) ||
    d.path === menuFile ||
    (d.path === layoutFile && d.raw.includes('const menu = ')) ||
    (d.path === paginationFile && d.raw.includes('homePageSize = ')) ||
    (d.path.startsWith('src/pages/') &&
      d.path.endsWith('.astro') &&
      d.raw.includes('const studioPage = '))
  )
}
function Arrange<T>({
  items,
  change,
  render,
}: {
  items: T[]
  change: (v: T[]) => void
  render: (v: T, update: (t: T) => void) => ReactNode
}) {
  function move(i: number, to: number) {
    if (i < 0 || i >= items.length || to < 0 || to >= items.length || i === to) return
    const next = items.slice()
    next.splice(to, 0, ...next.splice(i, 1))
    change(next)
  }
  return (
    <>
      {items.map((x, i) => (
        <div
          key={i}
          className="box arrange"
          tabIndex={0}
          {...itemCommands({
            rename: () => {
              const row = document.querySelectorAll<HTMLElement>('.pageForm .arrange')[i]
              ;(
                row?.querySelector<HTMLElement>('textarea,input') || row?.querySelector('select')
              )?.focus()
            },
            renameTitle: '編輯區塊',
            duplicate:
              items.length < 300
                ? () => change([...items.slice(0, i + 1), x, ...items.slice(i + 1)])
                : undefined,
            remove: () => change(items.filter((_, j) => j !== i)),
            up: i ? () => move(i, i - 1) : undefined,
            down: i + 1 < items.length ? () => move(i, i + 1) : undefined,
          })}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const index = e.dataTransfer.getData('application/x-asterquire-block')
            if (/^\d+$/.test(index)) move(Number(index), i)
          }}
        >
          <div className="row">
            <span
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/x-asterquire-block', String(i))}
            >
              <GripVertical />
            </span>
            <small className="grow">第 {i + 1} 項</small>
            <button type="button" title="上移" onClick={() => move(i, i - 1)} disabled={!i}>
              <ArrowUp />
            </button>
            <button
              type="button"
              title="下移"
              onClick={() => move(i, i + 1)}
              disabled={i + 1 === items.length}
            >
              <ArrowDown />
            </button>
            <button type="button" title="移除" onClick={() => change(items.filter((_, j) => j !== i))}>
              <Trash2 />
            </button>
          </div>
          {render(x, (v) => change(items.map((old, k) => (i === k ? v : old))))}
        </div>
      ))}
    </>
  )
}
const names = {
  paragraph: '段落',
  heading: '小標題',
  image: '圖片',
  link: '連結',
  quote: '引言',
  rule: '分隔線',
}
export function Composer({ doc }: { doc: Opened }) {
  return Object.hasOwn(titles, doc.path) ? <SiteSettings doc={doc} /> : <LayoutComposer doc={doc} />
}
function LayoutComposer({ doc }: { doc: Opened }) {
  const s = useStudio(),
    route = doc.path.slice(10, -6)
  const [src] = useState(doc.raw)
  const [initial] = useState<string[][]>(() => {
    try {
      return parseNavigation(src)
    } catch {
      return []
    }
  })
  const [nav, setNav] = useState(initial)
  const [home, h] = useState(Number(src.match(/homePageSize = (\d+)/)?.[1] || 0))
  const [archive, a] = useState(Number(src.match(/archivePageSize = (\d+)/)?.[1] || 0))
  const [data, setPage] = useState<Page | undefined>(() => {
    try {
      return decodePage(route, src)
    } catch {
      return undefined
    }
  })
  const [review, show] = useState(false)
  const current = { nav, data, home, archive }
  const undo = useRef<(typeof current)[]>([]),
    redo = useRef<(typeof current)[]>([])
  const last = useRef<{ at: number; node: Element | null } | undefined>(undefined)
  function record() {
    const node = document.activeElement,
      at = Date.now()
    if (
      !node?.matches('textarea,input:not([type=checkbox])') ||
      last.current?.node !== node ||
      at - last.current.at > 1000
    ) {
      undo.current.push(current)
      if (undo.current.length > 60) undo.current.shift()
    }
    last.current = { node, at }
    redo.current = []
    show(false)
  }
  function rewind(back: boolean) {
    const step = (back ? undo : redo).current.pop()
    if (!step) return
    ;(back ? redo : undo).current.push(current)
    setNav(step.nav)
    setPage(step.data)
    a(step.archive)
    h(step.home)
    show(false)
    last.current = undefined
  }
  usePanelHistory('.layoutComposer', rewind)
  function menu(v: string[][]) {
    record()
    setNav(v)
  }
  function update(v: Page) {
    record()
    setPage(v)
  }
  let output = '',
    error = ''
  try {
    output = [layoutFile, menuFile].includes(doc.path)
      ? changeNavigation(src, nav)
      : doc.path === paginationFile
        ? changePageSize(src, home, archive)
        : data
          ? renderPage(route, data).replace(/\n/g, src.includes('\r\n') ? '\r\n' : '\n')
          : ''
  } catch (e) {
    error = (e as Error).message
  }
  return (
    <div className="layoutComposer" onInput={() => show(false)}>
      <div className="row">
        <button disabled={!undo.current.length} title="Ctrl+Z" onClick={() => rewind(true)}>
          復原編排
        </button>
        <button disabled={!redo.current.length} title="Ctrl+Y" onClick={() => rewind(false)}>
          重做編排
        </button>
        <small>區塊可按右鍵、F2、Del 或 Ctrl+D</small>
      </div>
      {[layoutFile, menuFile].includes(doc.path) ? (
        <NavigationEditor
          items={nav}
          initial={initial}
          extra={doc.path === menuFile || src.includes('const visibleMenu = [...navigation,')}
          change={(items) => {
            show(false)
            menu(items)
          }}
        />
      ) : doc.path === paginationFile ? (
        <>
          <label>
            首頁每頁篇數
            <input
              type="number"
              min={1}
              value={home}
              onChange={(e) => {
                record()
                h(+e.target.value)
              }}
            />
          </label>
          <label>
            封存每頁篇數
            <input
              type="number"
              min={1}
              value={archive}
              onChange={(e) => {
                record()
                a(+e.target.value)
              }}
            />
          </label>
        </>
      ) : data ? (
        <div className="pageGrid">
          <div className="pageForm">
            <label>
              {tr('頁面標題')}
              <input value={data.title} onChange={(e) => update({ ...data, title: e.target.value })} />
            </label>
            <label>
              搜尋摘要
              <input
                value={data.description}
                onChange={(e) => update({ ...data, description: e.target.value })}
              />
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={data.noindex}
                onChange={(e) => update({ ...data, noindex: e.target.checked })}
              />
              不索引此頁
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={data.wide}
                onChange={(e) => update({ ...data, wide: e.target.checked })}
              />
              寬版
            </label>
            <div className="row">
              <span>附加範本</span>
              {Object.entries({
                自我介紹: ['關於我', '最近在做什麼', '聯絡方式'],
                作品展示: ['作品理念', '製作紀錄', '成品連結'],
                資源清單: ['工具', '推薦閱讀', '延伸練習'],
              }).map(([name, headings]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    show(false)
                    update({
                      ...data,
                      blocks: [
                        ...data.blocks,
                        ...headings.flatMap((text): Block[] => [
                          { type: 'heading', text, url: '' },
                          { type: 'paragraph', text: '', url: '' },
                        ]),
                      ],
                    })
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <Arrange
              items={data.blocks}
              change={(blocks) => {
                show(false)
                update({ ...data, blocks })
              }}
              render={(b, set) => (
                <>
                  <select
                    aria-label="區塊種類"
                    value={b.type}
                    onChange={(e) => set({ ...b, type: e.target.value as Block['type'] })}
                  >
                    {Object.entries(names).map(([id, t]) => (
                      <option key={id} value={id}>
                        {t}
                      </option>
                    ))}
                  </select>
                  {b.type !== 'rule' && (
                    <textarea
                      aria-label="區塊內容"
                      placeholder={b.type === 'image' ? '圖片替代文字' : '區塊內容'}
                      value={b.text}
                      onChange={(e) => set({ ...b, text: e.target.value })}
                    />
                  )}
                  {b.type === 'image' && (
                    <SiteImageField
                      label="圖片網址"
                      value={b.url}
                      change={(url) => set({ ...b, url })}
                    />
                  )}
                  {b.type === 'link' && (
                    <input
                      placeholder="站內路徑或 https 網址"
                      value={b.url}
                      onChange={(e) => set({ ...b, url: e.target.value })}
                    />
                  )}
                </>
              )}
            />
            <button
              onClick={() => {
                show(false)
                update({ ...data, blocks: [...data.blocks, { type: 'paragraph', url: '', text: '' }] })
              }}
            >
              ＋ 新增區塊
            </button>
          </div>
          <PageCanvas
            page={data}
            onChange={(next) => {
              show(false)
              update(next)
            }}
          />
        </div>
      ) : (
        <p>偵測到自訂原始碼。為保留修改，請在原始碼編輯器調整。</p>
      )}
      {doc.raw !== src && <p role="alert">原始碼已變動，請重新開啟編排版面。</p>}
      {error && <p role="alert">{error}</p>}
      {review && output && <Comparison before={src} after={output} />}
      <button
        className="primary"
        disabled={!s.editable || !output || doc.raw !== src || output === src || s.conflict.has(doc.id)}
        onClick={() => {
          if (!review) return show(true)
          s.formEdit(output)
          s.show('')
        }}
      >
        {review ? '套用到未存稿' : '預覽差異'}
      </button>
    </div>
  )
}
