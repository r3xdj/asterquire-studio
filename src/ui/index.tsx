import { InstallSite } from './InstallSite'
import { DownloadSite } from './AppRepository'
import { Starter, folderPath } from './Starter'
import { QuickDrafts } from './QuickDrafts'
import { RecheckSignIn, Startup } from './Startup'
import { GitHubAccount } from './GitHubAccount'
import { zoomKey } from '../shared/platform'
import { WritingStatus } from './WritingTools'
import { Manual, openGuide } from './Manual'
import { Tour, openTour } from './Tour'
import { cyclePane } from './keyboard'
import { imeKey, trackComposition } from './composition'
import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { UpdateReminder } from './Updates'
import {
  StickyNote,
  ArrowDownToLine,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Contact,
  Feather,
  Files,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  HeartPulse,
  History,
  House,
  Images,
  Keyboard,
  LayoutDashboard,
  Library,
  BookOpenText,
  ListChecks,
  LockKeyhole,
  Moon,
  NotebookPen,
  Orbit,
  Globe2,
  PanelsTopLeft,
  PanelLeft,
  Plus,
  Search,
  Settings,
  SquarePen,
  SlidersHorizontal,
  Pencil,
  Trash2,
  Star,
  Sun,
  X,
  Gamepad2,
  FileText,
  Save,
  type LucideIcon,
} from 'lucide-react'
import { ProjectAvatar } from './ProjectAvatar'
import { api, app, useStudio, describe, labels, type View } from './studio'
import { article, locked, type Entry } from '../shared/model'
import { ContinueWriting } from './ContinueWriting'
import { Reminders } from './Board'
import { Writer, keyboard, OpenTabs, PageBack } from './Writer'
import { Sheets } from './Sheets'
import { locate, type RowDetails } from './Library'
import { SaveIndicator } from './Autosave'
import { DocumentStatus } from './DocumentStatus'
import { ProjectHint } from './Environment'
import { WorkArea } from './WorkArea'
import './asterquire.css'
import './desktop.css'
import './compact.css'
import './workflow.css'
import './experience.css'
import './polish.css'
import { ArticleTree, ResizeSide, docMenu, useMemory } from './Desk'

function Brand() {
  return (
    <button
      type="button"
      className="brand"
      title="關於 Asterquire Studio"
      onClick={() => app.show('credits')}
    >
      <img className="appMark" src="./asterquire.png" width="34" height="34" alt="" />
      Asterquire
    </button>
  )
}
export function Connect() {
  const [result, checked] = useState<import('../shared/api').Results['inspect']>()
  const [dir, set] = useState(''),
    [trust, allow] = useState(false),
    [operation, start] = useState<'starter' | 'choose' | 'inspect' | 'open' | null>(null),
    [err, error] = useState('')
  const [authorizing, setAuthorizing] = useState(false)
  const recheckSignIn = React.useContext(RecheckSignIn)
  const busy = operation !== null || authorizing
  const selectedPath = folderPath(dir)
  const en = isEnglish()
  const edited = useRef(false)
  const browse = useRef<HTMLButtonElement>(null)
  const restoreBrowseFocus = useRef(false)
  useEffect(() => {
    if (!busy && restoreBrowseFocus.current) {
      restoreBrowseFocus.current = false
      browse.current?.focus()
    }
  }, [busy])
  useEffect(() => {
    // Only the rehearsal launcher can lock the picker to an isolated Blog.
    // Explicitly inspect that same path before offering editable practice.
    let active = true
    const practice = window.studio.practice
    if (practice) start('inspect')
    void api('recent', null)
      .then(async (last) => {
        if (!active || edited.current) return
        if (practice) {
          const info = await api('inspect', last)
          if (!active || edited.current) return
          checked(info)
          allow(info.writable && info.root === last)
        }
        set(last)
      })
      .catch((e) => {
        if (active && !edited.current)
          error(practice ? '檢查演練副本失敗 · ' + e.message : '無法載入最近的專案，請重新選擇')
      })
      .finally(() => {
        if (active && practice) start(null)
      })
    return () => {
      active = false
    }
  }, [])
  return (
    <div className="connect">
      <div className="welcome">
        <div className="row">
          <Brand />
          <button
            className="outline"
            type="button"
            lang={en ? 'zh-TW' : 'en'}
            disabled={busy}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => {
              setLanguage(en ? 'zh-TW' : 'en')
              app.update()
            }}
          >
            {en ? '繁體中文' : 'English'}
          </button>
        </div>
        <h2>個人寫作工作室</h2>
      </div>
      <div id="tourStart" />
      {!window.studio.practice && !app.project && (
        <GitHubAccount
          screen="connect"
          disabled={operation !== null}
          onPending={setAuthorizing}
          onChange={recheckSignIn}
        />
      )}
      {!window.studio.practice && !app.project && <Starter site={dir} ready={!!result?.writable && result.root===dir} busy={busy} onBusy={v=>start(v?"starter":null)} onReady={path=>{edited.current=true;set(path);allow(false);checked(undefined);error("")}}/>}
      {!window.studio.practice && !app.project && <DownloadSite busy={busy} onBusy={v=>start(v?'starter':null)} onReady={path=>{edited.current=true;set(path);allow(false);checked(undefined);error("")}}/>}
      <h2>連接 Blog 專案</h2>
      <p className="mut">
        {window.studio.practice
          ? '本機演練 · 使用獨立副本與設定，僅能在本機提交。'
          : '選取採用 Asterquire 主題的 Astro 專案根目錄，內含 package.json 和 source。'}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || !selectedPath) return
          start('open')
          error('')
          try {
            await app.connect(selectedPath, trust)
          } catch (e) {
            error(String(e).split('Error: ').pop() || '載入失敗')
          } finally {
            start(null)
          }
        }}
      >
        <div className="row">
          <input
            id="workspace"
            readOnly={window.studio.practice}
            disabled={busy}
            aria-label="Blog 資料夾"
            value={dir}
            onChange={(e) => {
              edited.current = true
              set(e.target.value)
              checked(undefined)
              error('')
              allow(false)
            }}
            placeholder="Blog 專案資料夾"
          />
          <button
            type="button"
            ref={browse}
            disabled={busy || window.studio.practice}
            className="active"
            onClick={async () => {
              start('choose')
              try {
                const v = await api('choose', null)
                if (v) {
                  edited.current = true
                  set(v)
                  checked(undefined)
                  error('')
                  allow(false)
                }
              } catch {
                error('無法開啟資料夾選擇視窗。請重試，或在「Blog 資料夾」直接貼上專案路徑。')
              } finally {
                restoreBrowseFocus.current = true
                start(null)
              }
            }}
          >
            <FolderOpen />
            {operation === 'choose' ? '選擇中…' : '瀏覽'}
          </button>
          <button
            type="button"
            disabled={busy || !selectedPath}
            onClick={async () => {
              start('inspect')
              error('')
              try {
                const info = await api('inspect', selectedPath)
                checked(info)
                if (!info.writable || info.root !== selectedPath) allow(false)
                set(info.root)
              } catch (e) {
                checked(undefined)
                allow(false)
                error(String(e).split('Error: ').pop() || '讀取失敗')
              } finally {
                start(null)
              }
            }}
          >
            檢查
          </button>
        </div>
        {result && (
          <div className="folderReport">
            <b>
              {result.name}　{schemaLabel(result.schema) || '不相容 · 僅能唯讀'}
            </b>
            {result.starterCheckout && (
              <small role="status">
                {en
                  ? 'This looks like the Theme starter. Editing here would change its examples. To start your own site, use “Create a site or update a theme” above and open the new folder instead.'
                  : '這看起來是主題範本。直接編輯會改到範例。要寫自己的網站，請先用上方「建立新站或更新主題」另建網站，再開啟新資料夾。'}
              </small>
            )}
            <small>
              Theme {result.themeVersion} · Node {result.required} · Astro {result.astro} ·{' '}
              {result.installed && !result.mismatch.length
                ? tr('直接依賴齊全')
                : en ? 'Preview needs dependencies' : '預覽所需套件尚未就緒'}
            </small>
            {result.compatible && (!result.installed || !!result.mismatch.length) && (
              <small>
                {en
                  ? 'You can write now. Studio can install and recheck the preview dependencies for you.'
                  : '可以先寫作。需要預覽時，可由 Studio 安裝套件並重新檢查。'}
                <br />
                <code>{navigator.platform.startsWith('Win') ? 'npm.cmd' : 'npm'} {result.hasLock ? 'ci' : 'install'} --include=optional</code>
              </small>
            )}
            {!app.project && <InstallSite key={result.root} report={result} disabled={busy}
              onBusy={v=>start(v?'starter':null)} onResult={checked}/>}
            {!result.writable && (
              <small>
                {result.denied.length
                  ? '缺少寫入權限 · ' + result.denied.join('、')
                  : '請核對 src/content.config.ts'}
              </small>
            )}
          </div>
        )}
        <label className="row">
          <input
            type="checkbox"
            id="trust"
            disabled={busy || !selectedPath || result?.writable === false}
            checked={trust}
            onChange={(e) => allow(e.target.checked)}
          />
          {window.studio.practice
            ? '允許在此演練副本編輯與執行專案指令'
            : '我信任這份專案，允許編輯檔案與執行專案指令'}
        </label>
        <p className="mut">
          {window.studio.practice
            ? '試寫會保留在演練資料夾。推送與雲端同步已停用。想唯讀參觀可取消勾選。'
            : '完整預覽在本機副本執行 node scripts/dev.mjs。寫作預覽執行 node scripts/prepare.mjs 和 astro dev。檢查使用 npm run build。開啟後會比對一次遠端 main，經你確認才拉取。未勾選時只讀取檔案。'}
        </p>
        {err && <p role="alert">{en && err.startsWith('請選擇 Blog 專案根目錄，缺少 ')
          ? 'Choose the site root, not a subfolder. Missing files or folders: ' +
            err.slice('請選擇 Blog 專案根目錄，缺少 '.length).replaceAll('、', ', ')
          : tr(err)}</p>}
        <button className="primary" disabled={!selectedPath || busy}>
          {operation === 'open'
            ? '讀取中…'
            : operation === 'inspect'
              ? '檢查中…'
              : trust
                ? window.studio.practice
                  ? '進入演練並試寫'
                  : '進入工作室'
                : '唯讀開啟'}
          <ArrowRight />
        </button>
      </form>
      <button type="button" data-tour-launch onClick={openTour}>
        引導模式
      </button>
      <button type="button" onClick={openGuide}>
        安裝與使用手冊 · F1
      </button>
    </div>
  )
}
import { publicSourceWarning } from './SourceSync'
import { isEnglish, schemaLabel, setLanguage, tr } from './i18n'
const rail: [View, string, LucideIcon][] = [
  ['home', '寫作台', LayoutDashboard],
  ['list', '文章庫', Files],
  ['search', '全文搜尋', Search],
  ['assets', '素材庫', Images],
  ['collections', '文庫編輯室', BookOpenText],
  ['series', '星圖與系列', Orbit],
  ['pages', '網站資料', PanelsTopLeft],
  ['website', '網站設定', Globe2],
  ['git', 'Git 同步中心', GitCommitHorizontal],
  ['check', '發布前檢查', HeartPulse],
  ['history', '版本紀錄', History],
]
const menu: [View, string, LucideIcon, string?][] = [
  ['board', '寫作計畫', CalendarDays],
  ['list', '所有文章', Library],
  ['list', '草稿', NotebookPen, 'draft'],
]
const byIds = (ids: string[]) =>
  ids.map((id) => app.entries.find((t) => t.id === id)).filter((e): e is Entry => !!e)
function sideLink(v: View, title: string, I: LucideIcon, filter = 'all') {
  if (app.prefs.hiddenNav?.includes(title)) return null
  const active =
    !app.batchMode &&
    ((app.view === v && (app.filter === filter || v === 'history')) ||
      (app.view === 'edit' &&
        v === 'pages' &&
        (filter === 'independent'
          ? app.current?.kind === 'private-page'
          : !!app.current && ['data', 'page'].includes(app.current.kind) && !aboutDoc(app.current))))
  return (
    <button
      key={title}
      className={'item ' + (active ? 'active' : '')}
      onClick={() => app.go(v, filter)}
    >
      <I />
      <span>{tr(title)}</span>
      {v === 'list' && (
        <small>
          {
            app.articles.filter(
              (e) =>
                (filter === 'all' && e.kind !== 'private-page') ||
                (filter === 'draft' && e.kind === 'locked-draft') ||
                filter === e.kind ||
                (filter === 'locked' && locked(e.kind)),
            ).length
          }
        </small>
      )}
    </button>
  )
}
const aboutDoc = (d?: Entry) => d?.path.startsWith('source/about/')
function docKeys(ev: React.KeyboardEvent, doc: Entry) {
  if (
    ev.repeat ||
    imeKey(ev.nativeEvent) ||
    ev.ctrlKey ||
    ev.metaKey ||
    ev.altKey ||
    !['Delete', 'F2'].includes(ev.key)
  )
    return
  ev.preventDefault()
  void app.articleKey(doc, ev.key).catch(app.notice)
}
import { useToolOrder } from './tool-order'
function Nav() {
  const s = useStudio()
  const [customize, toggle] = useState(false)
  const hidden = s.prefs.hiddenNav || []
  const tools = useToolOrder(
    'nav',
    rail.map((r) => r[1]),
    {
      hidden,
      set: (next) => {
        s.prefs.hiddenNav = next
        s.persist()
      },
    },
  )
  const [find, setFind] = useMemory('sideFind', ''),
    [group, setGroup] = useMemory('sideGrouping', '分類')
  const [trees, setTrees] = useMemory<string[]>('navTrees', [])
  const groups: [string, string[]][] = [
    ['工作空間 · 文章', ['寫作計畫', '批次整理', '所有文章', '草稿']],
    ['工作空間 · 清單', ['釘選', '最近開啟']],
    ['工作空間 · 網站', ['便利貼', 'About 編輯室', '獨立頁面與遊戲', '分類管理']],
    ['左側圖示列', rail.map((r) => r[1])],
  ]
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggle(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
  return (
    <>
      <nav className="rail" onContextMenu={tools.menu}>
        {tools
          .arrange(rail, (r) => r[1])
          .map(([v, title, I]) => (
            <button
              title={tr(title)}
              {...tools.drag(title)}
              key={v}
              onClick={() => s.go(v)}
              className={
                s.view === v ||
                (v === 'list' &&
                  s.view === 'edit' &&
                  !!s.current &&
                  article(s.current.kind) &&
                  s.current.kind !== 'private-page')
                  ? 'active'
                  : ''
              }
            >
              <I />
            </button>
          ))}
        <div className="grow" />
        <button title={tr('快捷鍵')} onClick={() => s.show('keys')}>
          <Keyboard />
        </button>
        <button
          title="Asterquire Cloud"
          onClick={() => {
            s.go('settings', 'cloud')
            requestAnimationFrame(() =>
              document.getElementById('asterquire-cloud')?.scrollIntoView({ block: 'start' }),
            )
          }}
        >
          ☁
        </button>
        <button title={tr('設定')} onClick={() => s.go('settings')}>
          <Settings />
        </button>
        <button title={tr('關於我')} onClick={() => s.open('source/about/index.md')}>
          <ProjectAvatar alt={s.identity.name} />
        </button>
      </nav>
      {s.drawer && (
        <div
          className="navCurtain"
          aria-hidden="true"
          onClick={() => {
            s.side = false
            s.update()
          }}
        />
      )}
      {s.side && (
        <aside
          aria-label="工作空間"
          onContextMenu={(e) => {
            if (!e.defaultPrevented && e.target === e.currentTarget) {
              e.preventDefault()
              toggle(true)
            }
          }}
          style={{ width: !s.compact ? s.prefs.sideWidth : undefined }}
        >
          <div className="row">
            <h3 className="grow">{tr('工作空間')}</h3>
            <button title="自訂側邊欄" aria-expanded={customize} onClick={() => toggle(!customize)}>
              <SlidersHorizontal />
            </button>
            <button title="寫作台" onClick={() => s.go('home')}>
              <House />
            </button>
            <button
              className="active"
              title={tr('新增文章')}
              disabled={!s.editable}
              onClick={() => s.newDoc()}
            >
              <SquarePen />
            </button>
          </div>
          {customize && (
            <div className="navPrefs">
              <strong>{tr('自訂側邊欄')}</strong>
              <small>{tr('勾選即顯示，取消勾選只會隱藏，不會刪除內容。')}</small>
              {groups.map(([title, labels]) => (
                <fieldset key={title}>
                  <legend>{tr(title)}</legend>
                  {labels.map((label) => (
                    <label key={label}>
                      <input
                        type="checkbox"
                        checked={!hidden.includes(label)}
                        onChange={(e) => {
                          s.prefs.hiddenNav = e.target.checked
                            ? hidden.filter((x) => x !== label)
                            : [...hidden, label]
                          s.persist()
                        }}
                      />
                      {tr(label === '釘選' ? '側欄釘選' : label)}
                    </label>
                  ))}
                  {labels.includes('釘選') && (
                    <small>
                      {tr('清單有內容時才會顯示。在文章庫點 ☆ 加入側欄釘選，不影響網站首頁。')}
                    </small>
                  )}
                </fieldset>
              ))}
              <div className="navPrefsActions">
                <button
                  onClick={() => {
                    s.prefs.hiddenNav = []
                    s.persist()
                  }}
                >
                  {tr('全部顯示')}
                </button>
                <button className="active" onClick={() => toggle(false)}>
                  {tr('完成')}
                </button>
              </div>
            </div>
          )}
          <div className="sideSearch">
            <input
              type="search"
              aria-label="找文章或分類"
              placeholder="找文章或分類"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && find && !imeKey(e.nativeEvent)) {
                  e.stopPropagation()
                  setFind('')
                }
              }}
            />
            <select aria-label="文章分組" value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="分類">{tr('分類')}</option>
              <option value="日期">日期</option>
            </select>
          </div>
          {menu.map((row) => (
            <React.Fragment key={row[1]}>
              {row[0] === 'list' && !row[3] && s.editable && !hidden.includes('批次整理') && (
                <button
                  className={'item ' + (s.batchMode ? 'active' : '')}
                  onClick={() => s.go('list', 'all', true)}
                >
                  <ListChecks />
                  {tr('批次整理')}
                </button>
              )}
              {row[0] === 'list' && !hidden.includes(row[1]) ? (
                <>
                  <div className="treeLine">
                    <button
                      title={'展開' + row[1]}
                      aria-expanded={trees.includes(row[1]) || (!!find.trim() && !row[3])}
                      onClick={() =>
                        setTrees(
                          trees.includes(row[1])
                            ? trees.filter((x) => x !== row[1])
                            : [...trees, row[1]],
                        )
                      }
                    >
                      {trees.includes(row[1]) || (!!find.trim() && !row[3]) ? '▾' : '▸'}
                    </button>
                    {sideLink(...row)}
                    <button
                      className="treeAdd"
                      title={'新增到' + row[1]}
                      disabled={!s.editable}
                      onClick={() => s.newDoc(row[3] || 'post')}
                    >
                      ＋
                    </button>
                  </div>
                  {(trees.includes(row[1]) || (!!find.trim() && !row[3])) && (
                    <ArticleTree
                      side
                      shared={{ q: find, by: group }}
                      id={'nav' + row[1]}
                      entries={s.articles.filter((d) =>
                        row[3]
                          ? d.kind === row[3] || (row[3] === 'draft' && d.kind === 'locked-draft')
                          : d.kind !== 'private-page',
                      )}
                      choose={(d) => s.open(d.path)}
                    />
                  )}
                </>
              ) : (
                sideLink(...row)
              )}
            </React.Fragment>
          ))}
          {(
            [
              ['釘選', byIds(s.prefs.pins)],
              ['最近開啟', byIds(s.prefs.recent).slice(0, 4)],
            ] as const
          ).map(
            ([t, entries]) =>
              !hidden.includes(t) &&
              entries.length > 0 && (
                <React.Fragment key={t}>
                  <h4 className="row">
                    <span className="grow">{tr(t === '釘選' ? '側欄釘選' : t)}</span>
                    {t === '最近開啟' && (
                      <button title={tr('清空最近開啟')} onClick={() => s.forgetRecent()}>
                        清空
                      </button>
                    )}
                  </h4>
                  {entries.map((d) => (
                    <button
                      key={d.id}
                      title={d.path}
                      onContextMenu={(e) => docMenu(e, d, t === '最近開啟')}
                      data-recent={t === '最近開啟' ? d.id : undefined}
                      onKeyDown={(ev) => docKeys(ev, d)}
                      className={
                        'item ' +
                        (!aboutDoc(d) && d.id === s.focus && s.view === 'edit' ? 'active' : '')
                      }
                      onClick={() => s.open(d.path)}
                    >
                      <FileText />
                      <span>{d.title}</span>
                    </button>
                  ))}
                </React.Fragment>
              ),
          )}
          <h4>網站</h4>
          {!hidden.includes('便利貼') && (
            <button
              className={
                'item ' +
                (s.view === 'edit' && s.current?.path === 'source/stickies/stickies.yml'
                  ? 'active'
                  : '')
              }
              onClick={() => s.stickies()}
            >
              <StickyNote />
              {tr('便利貼')}
            </button>
          )}
          {!hidden.includes('About 編輯室') && (
            <button
              className={'item ' + (s.view === 'edit' && aboutDoc(s.current) ? 'active' : '')}
              onClick={() => s.open('source/about/index.md')}
            >
              <Contact />
              {tr('About 編輯室')}
            </button>
          )}
          {sideLink('pages', '獨立頁面與遊戲', Gamepad2, 'independent')}
          {!hidden.includes('分類管理') && (
            <button
              className={'item ' + (s.view === 'categories' ? 'active' : '')}
              onClick={() => s.go('categories')}
            >
              <ListChecks />
              {tr('分類管理')}
            </button>
          )}
        </aside>
      )}
      {s.side && !s.compact && <ResizeSide />}
    </>
  )
}
function Snippet({ text, query }: { text: string; query: string }) {
  const key = query.trim(),
    pos = text.toLowerCase().indexOf(key.toLowerCase())
  if (pos < 0) return <span>{text}</span>
  return (
    <span>
      {text.slice(0, pos)}
      <mark>{text.slice(pos, pos + key.length)}</mark>
      {text.slice(pos + key.length)}
    </span>
  )
}
export function Rows({
  entries,
  details,
  recent,
}: {
  entries: Entry[]
  details?: RowDetails
  recent?: boolean
}) {
  const s = useStudio()
  const counts = new Map<string, number>()
  for (const e of s.entries) counts.set(e.title, (counts.get(e.title) || 0) + 1)
  return (
    <>
      {entries.map((d) => {
        const hit = details?.hits.get(d.path),
          issue = details?.issues.get(d.path)
        return (
          <div
            key={d.id}
            className={'entry ' + (s.selected === d.id ? 'selected' : '')}
            onContextMenu={(e) => docMenu(e, d, !!recent)}
            data-recent={recent || (details && s.library.group === 'recent') ? d.id : undefined}
            onKeyDown={(ev) => docKeys(ev, d)}
          >
            <button
              className="grow"
              title={d.path}
              aria-pressed={s.selected === d.id}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  s.open(d.path)
                }
                if (e.key === 'Escape') {
                  s.selected = ''
                  s.update()
                }
              }}
              onClick={(ev) => {
                s.selected = d.id
                s.update()
                if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey) void s.open(d.path)
              }}
            >
              {locked(d.kind) ? <LockKeyhole /> : d.fragment ? <Feather /> : <FileText />}
              <span>
                {d.pinned && <span className="chip">{tr('釘選')}</span>}
                {d.title}
                <small>
                  {d.kind === 'private-page'
                    ? '/' + d.slug + '/'
                    : article(d.kind)
                      ? [
                          d.categories.join(' / '),
                          d.series,
                          d.unpublished && d.kind !== 'draft' && d.kind !== 'locked-draft'
                            ? tr('隱藏')
                            : tr(labels[d.kind]),
                          d.ignoredDraft ? tr('草稿標記無效') : '',
                          d.date.slice(0, 10),
                          s.pending.some((t) => t.id === d.id) ? tr('未儲存') : '',
                          d.error,
                        ]
                          .filter(Boolean)
                          .join('　·　')
                      : d.path}
                </small>
                {article(d.kind) && (counts.get(d.title)! > 1 || (details && s.library.path)) && (
                  <small>{d.path}</small>
                )}
              </span>
            </button>
            {details && s.editable && article(d.kind) && d.kind !== 'private-page' && (
              <div className="docActions">
                <button title="改檔名與網址 F2" onClick={() => s.articleKey(d, 'F2')}>
                  <Pencil size={15} />
                </button>
                <button title="移至回收桶 Del" onClick={() => s.articleKey(d, 'Delete')}>
                  <Trash2 size={15} />
                </button>
              </div>
            )}
            <button
              aria-pressed={s.prefs.pins.includes(d.id)}
              title={tr(s.prefs.pins.includes(d.id) ? '取消側欄釘選' : '釘選在工作室側欄')}
              className={s.prefs.pins.includes(d.id) ? 'gold' : ''}
              onClick={() => {
                const pinned = s.prefs.pins.includes(d.id)
                s.prefs.pins = pinned
                  ? s.prefs.pins.filter((id) => id !== d.id)
                  : [d.id, ...s.prefs.pins]
                s.persist()
                if (!pinned && s.prefs.hiddenNav?.includes('釘選'))
                  s.notice(tr('已釘選。請在「自訂側邊欄」勾選「側欄釘選」以顯示清單。'))
              }}
            >
              <Star />
            </button>
            {hit && (
              <button
                className="libHit"
                onClick={() => locate(hit.path, hit.line, hit.column, details!.query)}
              >
                <b>第 {hit.line} 行</b>
                <Snippet query={details!.query} text={hit.excerpt} />
              </button>
            )}
            {issue && (
              <button className="libHit libProblem" onClick={() => locate(issue.path, issue.line)}>
                <b>第 {issue.line} 行</b>
                <span>{tr(issue.message)}</span>
              </button>
            )}
          </div>
        )
      })}
      {!entries.length && <p className="mut">目前沒有符合的項目。</p>}
    </>
  )
}
function Home() {
  const s = useStudio()
  const recent = byIds(s.prefs.recent)
  const pending = s.pending
  const current = pending[0] ?? recent.find((d) => article(d.kind))
  const latest = recent.length
    ? recent
    : s.articles
        .filter((d) => (d.kind === 'post' || d.kind === 'locked') && !d.unpublished)
        .sort((a, b) => b.date.localeCompare(a.date))
  const drafts = s.articles.filter((d) => d.kind === 'draft' || d.kind === 'locked-draft')
  return (
    <section className="page studio">
      {s.access?.visibility==='public'&&<div className="gitIssue" role="alert">{publicSourceWarning()} <button onClick={()=>s.go('git')}>{isEnglish()?'Review source':'核對來源'}</button></div>}
      <div className="row wrap">
        {s.trail.length > 0 && <PageBack />}
        <h1 className="grow">{tr('寫作台')}</h1>
        <button
          onClick={async () => {
            await s.open('source/about/index.md', 'fields')
            requestAnimationFrame(() =>
              document.getElementById('skills-start')?.scrollIntoView({ block: 'start' }),
            )
          }}
        >
          <Contact />
          技能與領域
        </button>
        {s.entries.some((e) => e.path === 'source/stickies/stickies.yml') && (
          <button title="便利貼 · Ctrl+Shift+J" onClick={() => s.stickies()}>
            <StickyNote />
            {tr('便利貼')}
          </button>
        )}
        <button onClick={() => s.show('idea')}>
          <NotebookPen />
          {tr('記下靈感')}
        </button>
        <button className="primary" disabled={!s.editable} onClick={() => s.newDoc()}>
          <Plus />
          {tr('新增文章')}
        </button>
      </div>
      <ProjectHint />
      <ContinueWriting />
      <Reminders />
      <div className="welcome">
        <small>
          ASTERQUIRE　 /　
          {s.identity.author === '作者'
            ? '個人工作室'
            : s.identity.author + (isEnglish() ? '’s studio' : ' 的工作室')}
        </small>
        <h2>{pending.length ? '回到未完成的原稿' : current ? '接著寫' : '想留下什麼？'}</h2>
        <div className="row wrap">
          {current ? (
            <button className="outline" title={current.path} onClick={() => s.open(current.path)}>
              <ArrowRight />{' '}
              <span>
                {isEnglish()
                  ? (pending.length ? pending.length + ' unsaved · ' : '') +
                    'Continue “' +
                    current.title +
                    '”'
                  : (pending.length ? '有 ' + pending.length + ' 篇未儲存，' : '') +
                    '繼續編輯《' +
                    current.title +
                    '》'}
              </span>
            </button>
          ) : drafts.length ? (
            <button className="outline" onClick={() => s.go('list', 'draft')}>
              <NotebookPen />
              {tr('查看草稿')} · {drafts.length}
            </button>
          ) : s.articles.length ? (
            <button className="outline" onClick={() => s.go('list', 'all')}>
              <ArrowRight />
              開啟文章庫
            </button>
          ) : null}
          {s.editable && <QuickDrafts />}
        </div>
      </div>
      {pending.length > 1 && (
        <>
          <h3>其他未儲存的文件</h3>
          <Rows entries={pending.slice(1)} />
        </>
      )}
      <div className="row">
        <h3 className="grow">
          {tr(recent.length ? '最近開啟' : latest.length ? '最新文章' : '尚無已發布的文章')}
        </h3>
        {!!recent.length && <button onClick={() => s.forgetRecent()}>{tr('清空最近開啟')}</button>}
      </div>
      <Rows recent={!!recent.length} entries={latest.slice(0, 8)} />
    </section>
  )
}
function App() {
  const s = useStudio()
  useEffect(trackComposition, [])
  useEffect(() => {
    let right = 0,
      block = 0
    function press(e: MouseEvent) {
      if (e.button === 2) {
        right = performance.now()
        return
      }
      const started = right
      right = 0
      if (
        e.button !== 0 ||
        !started ||
        performance.now() - started > 450 ||
        (!(e.buttons & 2) &&
          (e.target as Element)?.closest(
            'button,input,select,textarea,a,.actionMenu,[contenteditable]',
          )) ||
        app.sheet ||
        document.querySelector('dialog[open]') ||
        !app.trail.length
      )
        return
      block = performance.now() + 650
      e.preventDefault()
      e.stopImmediatePropagation()
      document.querySelector('.actionMenu')?.dispatchEvent(new Event('dismiss'))
      app.back()
    }
    function suppress(e: MouseEvent) {
      if (performance.now() < block) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (e.type === 'contextmenu' || (e.type === 'click' && !(e.buttons & 2))) block = 0
      }
    }
    window.addEventListener('mousedown', press, true)
    window.addEventListener('contextmenu', suppress, true)
    window.addEventListener('click', suppress, true)
    return () => {
      window.removeEventListener('mousedown', press, true)
      window.removeEventListener('contextmenu', suppress, true)
      window.removeEventListener('click', suppress, true)
    }
  }, [])
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (imeKey(e)) return

      if (e.key === 'Escape' && !app.sheet && !document.querySelector('.actionMenu')) {
        const open = document.querySelectorAll<HTMLDetailsElement>('details[open]:focus-within')
        if (open.length) {
          open[open.length - 1].open = false
          e.preventDefault()
          return
        }
      }
      if (e.key === 'F6' && !e.altKey && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        if (!e.repeat) cyclePane(e.shiftKey)
        return
      }
      // A few Linux keyboard layouts and automation providers deliver only DOM key events.
      const zoom = zoomKey(e.key, e.ctrlKey, e.metaKey, window.studio.mac)
      if (!e.altKey && zoom) {
        e.preventDefault()
        if (!e.repeat) void api('display', zoom)
        return
      }
      keyboard(e)
    }
    // Cards, reordered categories and separators get first use of Alt+Left.
    const back = (e: KeyboardEvent) => {
      if (
        !e.defaultPrevented &&
        !imeKey(e) &&
        e.altKey &&
        !e.shiftKey &&
        !e.ctrlKey &&
        e.key === 'ArrowLeft' &&
        !(
          e.target instanceof Element && e.target.closest('.ticket,.categoryTargets,[role="separator"]')
        ) &&
        !app.sheet &&
        !document.querySelector('dialog[open],.actionMenu')
      ) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat && app.trail.length) app.back()
      }
    }
    document.addEventListener('keydown', handleKey, true)
    document.addEventListener('keydown', back, true)
    return () => {
      document.removeEventListener('keydown', handleKey, true)
      document.removeEventListener('keydown', back, true)
    }
  }, [])
  useEffect(() => {
    const query = matchMedia('(max-width:1000px)')
    const change = () => {
      app.compact = query.matches
      app.drawer = false
      app.update()
    }
    change()
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  useEffect(() => {
    if (!s.drawer) return
    const first = document.querySelector<HTMLButtonElement>('aside button')
    first?.focus()
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !imeKey(e) && !document.querySelector('dialog[open]')) {
        app.side = false
        app.update()
        document.querySelector<HTMLButtonElement>('header [data-toggle-sidebar]')?.focus()
      }
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [s.drawer])
  if (!s.project)
    return (
      <main className="intro">
        <Connect />
        {s.sheet === 'credits' && <Sheets key="credits" />}
      </main>
    )
  const d = s.current
  return (
    <>
      <header>
        <Brand />
        <div className="divider" />
        <button
          title={window.studio.practice ? '本機演練 · 獨立副本' : '選擇工作區'}
          onClick={() => s.show('connect')}
        >
          <FolderOpen />
          <span>{window.studio.practice ? '本機演練' : s.project.name}</span>
          <ChevronDown />
        </button>
        {s.git?.remote && !window.studio.practice && (
          <span className="mut compact row" title={s.git.remote + ' · 最近一次 Git 比對'}>
            <GitBranch /> {s.git.branch}
            {s.git.tracked && ' ↓' + s.git.behind + ' ↑' + s.git.ahead}
          </span>
        )}
        {s.editable &&
          s.git?.remote &&
          !window.studio.practice &&
          s.git.branch === 'main' &&
          !s.git.rebasing &&
          !s.git.inProgress &&
          !s.git.changes.length &&
          !s.pending.length &&
          s.view !== 'git' && (
            <button className="active compact" onClick={() => s.gitAction('pull')}>
              <ArrowDownToLine />
              {isEnglish()?'Review and pull':'檢視並拉取'}
            </button>
          )}
        <div className="grow" />
        <button
          title="搜尋與指令 Ctrl+K"
          aria-label="搜尋與指令"
          className="commandCenter"
          onClick={() => s.show('palette')}
        >
          <Search /> {tr('搜尋與指令')} <kbd className="key">Ctrl K</kbd>
        </button>
        <div className="grow" />
        {s.editable ? (
          s.pending.length ? (
            <button
              title={'回到未儲存的文件 · ' + s.pending[0].title}
              onClick={() => s.open(s.pending[0].path)}
            >
              {s.pending.length} 份未儲存
            </button>
          ) : s.tabs.length ? (
            <small>{tr('已儲存至本機')}</small>
          ) : null
        ) : (
          <button title="重新檢查工作區與編輯權限" onClick={() => s.show('connect')}>
            唯讀 · 開啟編輯
          </button>
        )}
        <button
          title="切換主題"
          onClick={() => {
            s.prefs.light = !s.prefs.light
            document.body.classList.toggle('light', s.prefs.light)
            s.persist()
          }}
        >
          {s.prefs.light ? <Moon /> : <Sun />}
        </button>
        <button
          data-toggle-sidebar
          title="側邊欄"
          aria-expanded={s.side}
          onClick={() => {
            s.side = !s.side
            s.update()
          }}
        >
          <PanelLeft />
        </button>
        {s.view === 'edit' && (
          <button title="儲存 Ctrl+S" disabled={!s.editable} onClick={() => s.write()}>
            <Save />
            {tr('儲存')}
          </button>
        )}
        {s.project.git && (
          <button
            className={s.view === 'git' ? 'active' : ''}
            title="檢視 Git 變更與提交"
            onClick={() => s.go('git')}
          >
            <GitCommitHorizontal /> Git 變更
          </button>
        )}
      </header>
      <main>
        <Nav />
        <div className="stageStack">
          {s.view !== 'edit' && !!s.tabs.length && (
            <div className="tabs parkedTabs" inert={s.drawer}>
              <small>已開啟 · {s.tabs.length}</small>
              <OpenTabs />
            </div>
          )}
          <div id="stage" className={s.writingFocus ? 'writingFocus' : undefined} inert={s.drawer}>
            {s.view === 'home' ? (
              <Home />
            ) : s.view === 'edit' && d ? (
              <Writer key={d.id} doc={d} />
            ) : (
              <WorkArea key={s.view + s.filter} />
            )}
          </div>
        </div>
      </main>
      <footer>
        {s.view === 'edit' && d ? (
          <DocumentStatus doc={d} />
        ) : (
          <span className="row">
            <GitBranch />
            {s.git?.branch || '本機'}
          </span>
        )}
        <span>UTF-8</span>
        <button type="button" data-tour-launch title="開啟引導模式" onClick={openTour}>
          <Orbit />
          引導模式
        </button>
        <SaveIndicator />
        {s.stateLink.config && (
          <button
            className="cloudLink"
            title={'Asterquire Cloud · ' + tr(s.stateLink.message)}
            onClick={() => {
              s.go('settings')
              requestAnimationFrame(() =>
                document.getElementById('asterquire-cloud')?.scrollIntoView({ block: 'start' }),
              )
            }}
          >
            ☁{' '}
            {!s.online
              ? tr('離線')
              : s.syncing
                ? tr('同步中')
                : s.stateLink.conflicts.length
                  ? tr('處理衝突')
                  : s.stateLink.blocked
                    ? tr('暫停')
                    : s.stateLink.retry
                      ? tr('待重試')
                      : s.stateLink.pending
                        ? tr('待送') + ' ' + s.stateLink.pending
                        : tr('設定庫')}
          </button>
        )}
        <span className="docLocation" title={s.view === 'edit' && d ? d.path : s.project.root}>
          {s.view === 'edit' && d ? d.path : s.project.name}
        </span>
        <div className="grow" />
        {s.view === 'edit' &&
          d &&
          (d.path.endsWith('.md') ? (
            <WritingStatus doc={d} />
          ) : (
            <span>{d.raw.length.toLocaleString()} 字元</span>
          ))}
        <span className="row">
          <b className="dot" />
          {s.preview.failed ? s.preview.status : tr(s.preview.status)}
        </span>
      </footer>
      {s.sheet && <Sheets key={s.sheet} />}
      {(s.exitPending || s.note) && (
        <div role="status" className="notice" data-exit-pending={s.exitPending || undefined}>
          {s.exitPending ? '正在關閉工作室 · 按 Esc 或繼續編輯即可取消' : tr(s.note)}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <>
    <UpdateReminder />
    <Startup>
      <App />
      <Manual />
      <Tour />
    </Startup>
  </>,
)
