import { askStudio } from './Confirm'
import { imeKey } from './composition'
import { FolderBar, folderOf, inFolder, uploadDir } from './AssetFolders'
import { imageMarkdown } from '../shared/image-reference'
import { WebImage } from './WebImage'
import { menuAt, TreePicker, useMemory } from './Desk'
import { validateBatch, transferredFiles } from './image-input'
import { dragSource, importWebDrop } from './image-drop'
import { useState, useRef, useEffect } from 'react'
import { Upload, ImagePlus, Search, ChevronLeft, ChevronRight } from 'lucide-react'
import { api, useStudio, labels } from './studio'
import { jump, insertImage } from './TextEditor'
import { article, assetDir, locked, pageURL, type Entry, type Asset } from '../shared/model'
import type { Results } from '../shared/api'

type Picker = {
  site?: boolean
  cover?: boolean
  fresh?: boolean
  manage?: boolean
  pick?: (url: string, alt: string) => void
}
function message(error: unknown) {
  return String((error as Error).message || error)
    .split('Error: ')
    .at(-1)!
}
const initial = (d?: Entry) => (d && article(d.kind) ? d.path : '')
const perPage = 16

function Thumb({ path, global, name }: { path: string; global: boolean; name: string }) {
  const [src, show] = useState('')
  useEffect(() => {
    let live = true
    void api('image', { path, global, name })
      .then((u) => {
        if (live) show(u)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [name, path, global])
  return src ? <img src={src} loading="lazy" alt="" /> : <ImagePlus aria-hidden="true" />
}
export function Review({
  name,
  path,
  global,
  done,
}: {
  name: string
  path: string
  global: boolean
  done: (name: string) => void
}) {
  const s = useStudio()
  const old = name.split('/').at(-1)!
  const [rename, change] = useState(old),
    [keep, retain] = useState(global)
  const [result, set] = useState<Results['media']>(),
    [error, fail] = useState(''),
    [working, busy] = useState(false)
  const [counter, refresh] = useState(0)
  const [directory, setDir] = useState(folderOf(name))
  const input = {
    name,
    path,
    global,
    rename,
    keep,
    directory: directory === folderOf(name) ? undefined : directory,
  }
  useEffect(() => {
    let live = true
    set(undefined)
    fail('')
    const timer = setTimeout(() => {
      void api('media', input)
        .then((v) => {
          if (live) set(v)
        })
        .catch((e) => {
          if (live) fail(message(e))
        })
    }, 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [name, path, global, rename, keep, directory, counter])
  async function apply() {
    if (!result || working || !s.editable || s.pending.length) return
    if (
      !(await askStudio(
        (result.copy ? '將保留原圖，另存新圖。' : '將同時移動原圖。') +
          '更新 ' +
          result.changed +
          ' 份文件，寫入後可從版本紀錄還原。確定？',
        'media',
      ))
    )
      return
    busy(true)
    fail('')
    try {
      await s.flush()
      if (s.pending.length) throw Error('請先儲存編輯中的文件')
      await api('media', { ...input, confirm: result.token })
      await s.refresh()
      s.schedule()
      s.notice('已更新素材與 ' + result.changed + ' 份文件 · 可從版本紀錄復原')
      window.dispatchEvent(new Event('studio-assets'))
      done((directory ? directory + '/' : '') + rename.trim())
    } catch (e) {
      fail(message(e))
      set(undefined)
    } finally {
      busy(false)
    }
  }
  return (
    <div className="assetReview">
      <div className="row wrap">
        <strong className="grow">引用與改名</strong>
        <button type="button" onClick={() => refresh(counter + 1)} disabled={working}>
          重新掃描
        </button>
      </div>
      <label>
        圖片檔名
        <input
          value={rename}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !imeKey(e.nativeEvent)) {
              e.preventDefault()
              e.stopPropagation()
              change(old)
              setDir(folderOf(name))
              set(undefined)
              e.currentTarget.blur()
              if (e.currentTarget.closest('dialog.clipRename'))
                e.currentTarget.closest('dialog')?.close()
              else document.querySelector<HTMLElement>('.thumbs button.active')?.focus()
            }
          }}
          disabled={!s.editable || working}
          onChange={(e) => {
            set(undefined)
            change(e.target.value)
          }}
        />
      </label>
      <label className="row">
        <input
          type="checkbox"
          disabled={working || !s.editable || !!result?.unknown}
          checked={keep || !!result?.unknown}
          onChange={(e) => {
            set(undefined)
            retain(e.target.checked)
          }}
        />
        保留原圖，新增副本
      </label>
      <small>移至資料夾</small>
      <FolderBar
        move
        value={directory}
        path={path}
        global={global}
        disabled={!s.editable || working}
        onChange={(v) => {
          set(undefined)
          setDir(v)
        }}
      />
      {error ? (
        <p role="alert">{error}</p>
      ) : !result ? (
        <p aria-live="polite">正在比對已儲存的內容…</p>
      ) : (
        <>
          <p className="mut">
            {result.refs.length - result.unknown} 處可更新 · {result.unknown} 處待確認
          </p>
          <div className="assetRefs">
            {result.refs.map((ref, i) => (
              <button
                type="button"
                key={i}
                onClick={async () => {
                  await s.open(ref.path)
                  s.raw = true
                  s.update()
                  requestAnimationFrame(() => jump(ref.line))
                }}
              >
                <span>
                  {ref.manual ? '待確認 · ' : ''}
                  {ref.type} · 第 {ref.line} 行 ↗
                </span>
                <small>{ref.path}</small>
              </button>
            ))}
          </div>
          <p className="mut">
            {result.unknown
              ? '有無法安全改寫的文字，會保留原圖。'
              : '動態路徑可能無法辨認，請核對元件和外部連結。'}
          </p>
          {result.dest !== result.file && (
            <>
              <p className="assetPaths">
                {result.file}
                <br />→ {result.dest}
              </p>
              {s.pending.length > 0 && <p role="alert">按 Ctrl+Shift+S 儲存全部，再重新掃描。</p>}
              <button
                type="button"
                className="primary"
                onClick={apply}
                disabled={!!s.pending.length || working || !s.editable}
              >
                套用並更新 {result.changed} 份文件
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}
export function Pictures({ cover = false, fresh = false, manage = false, site = false, pick }: Picker) {
  const s = useStudio()
  const d = s.current
  const [target] = useState(manage ? s.assetTarget : '')
  const memory =
    manage && !target
      ? (s.pageState.get('assetView') as
          { folder: string; selected: string; page: number; query: string; sub?: string } | undefined)
      : undefined
  const [folder, scope] = useState(
    memory && (!memory.folder || s.articles.some((e) => e.path === memory.folder))
      ? memory.folder
      : fresh || target.startsWith('/img/')
        ? ''
        : initial(d),
  )
  const [sub, enter] = useState(memory?.sub || '')
  const directory = uploadDir(sub)
  const global = !folder
  const canImport = !cover || (site && global)
  const owner = s.articles.find((e) => e.path === folder)
  const path = folder || (fresh || manage ? '' : d?.path || '')
  const [pics, list] = useState<Asset[]>([]),
    [query, search] = useState(memory?.query ?? target.replace(/^\/img\//, '')),
    [page, turn] = useState(memory?.page ?? 0)
  const [alt, describe] = useState(''),
    [selected, select] = useState(memory?.selected ?? target.replace(/^\/img\//, '')),
    [error, fail] = useState('')
  useEffect(() => {
    if (manage) s.pageState.set('assetView', { folder, page, selected, query, sub })
  }, [folder, page, selected, query, manage, s, sub])
  const [revision, reload] = useState(0),
    [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const details = useRef<HTMLDivElement>(null)
  const [removing, setRemoving] = useState(false)
  async function trash(name: string) {
    if (!s.editable || running.current || removing || batch.length) return
    if (s.pending.length) return fail('請先儲存全部文件再回收素材')
    select(name)
    setRemoving(true)
    fail('')
    const args = { name, path, global, trash: true }
    try {
      const preview = await api('media', args)
      if (!mounted.current || identity.current.folder !== folder) return
      if (preview.refs.length)
        return fail('還有 ' + preview.refs.length + ' 處引用或疑似引用，請先在右側核對並解除。')
      if (
        !(await askStudio(
          '將 ' +
            preview.file +
            ' 移至本機回收桶？未發現靜態引用，請另外確認動態網址。可從版本紀錄復原。',
          'trash',
        ))
      )
        return
      if (s.pending.length) throw Error('尚有未儲存的文件')
      await api('media', { ...args, confirm: preview.token })
      after('')
      s.schedule()
      s.notice('已回收素材，可從版本紀錄復原')
    } catch (e) {
      fail(message(e))
    } finally {
      setRemoving(false)
    }
  }
  function renameAsset(name: string) {
    select(name)
    requestAnimationFrame(() => {
      const input = details.current?.querySelector<HTMLInputElement>(
        '.assetReview input:not([type=checkbox])',
      )
      if (input) {
        input.focus()
        input.setSelectionRange(0, Math.max(0, input.value.lastIndexOf('.')))
      }
    })
  }
  const [batch, stage] = useState<File[]>([])
  const [imported, filterBatch] = useState<string[]>([])
  const running = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const identity = useRef({ folder, project: s.project })
  identity.current = { folder, project: s.project }
  const keywords = query
    .trim()
    .toLowerCase()
    .split(/[\s/]+/)
  function browse(page: number) {
    turn(page)
    select('')
    if (manage) describe('')
  }
  const shown = pics.filter(
    (p) =>
      inFolder(p.name, sub) &&
      (!imported.length || imported.includes(p.name)) &&
      keywords.every((word) => p.name.toLowerCase().includes(word)),
  )
  const pages = Math.max(1, Math.ceil(shown.length / perPage))
  const offset = Math.min(page, pages - 1) * perPage
  const url = (name: string) =>
    site
      ? (global || !owner ? '/img/' : pageURL(owner)) +
        name
          .split('/')
          .map(encodeURIComponent)
          .join('/')
          .replace(/[()']/g, (c) => '%' + c.charCodeAt(0).toString(16))
      : (global ? '/img/' : '') + name
  useEffect(() => {
    let live = true
    fail('')
    list([])
    void api('assets', { path, global })
      .then((items) => {
        if (live) {
          list(items)
          if (target && selected === target)
            requestAnimationFrame(() =>
              document.querySelector<HTMLButtonElement>('.thumbs button.active')?.focus(),
            )
          if (!items.some((a) => a.name === selected)) {
            if (selected) fail('在目前素材資料夾找不到 ' + selected)
            select('')
          }
        }
      })
      .catch((e) => {
        if (live) fail(message(e))
      })
    return () => {
      live = false
    }
  }, [path, global, revision])
  function change(folder: string) {
    filterBatch([])
    enter('')
    if (identity.current.folder === folder) reload((v) => v + 1)
    scope(folder)
    browse(0)
    search('')
    list([])
  }
  function after(name: string, names: string[] = []) {
    if (name && !inFolder(name, sub)) enter(folderOf(name) || '.')
    filterBatch(names)
    select(name)
    search(names.length ? '' : name)
    turn(0)
    reload((v) => v + 1)
  }
  function offer(files: File[], source = '') {
    if ((!files.length && !source) || !canImport || !s.editable) return
    if (running.current || batch.length) {
      fail('請先完成或取消目前的匯入')
      return
    }
    fail('')
    if (source || files.length === 1) return void add(files, source)
    if (!manage) return fail('此處只能選一張。多張圖片請拖入正文或素材庫。')
    try {
      validateBatch(files)
      stage(files)
    } catch (e) {
      fail(message(e))
    }
  }
  async function add(files: File[], source = '') {
    if (running.current || !s.editable) return
    running.current = true
    setBusy(true)
    fail('')
    const project = s.project
    const active = () =>
      mounted.current &&
      identity.current.folder === folder &&
      s.project === project &&
      (manage || (site && global) || (s.current === d && s.sheet === 'photo'))
    try {
      if (source) {
        const destination =
          (global ? '全站公開 /img/' : '單篇素材 /') + (directory ? directory + '/' : '')
        const file = await importWebDrop(
          source,
          destination,
          active,
          false,
          manage ? '複製 Markdown 到剪貼簿' : '在這裡使用原圖網址',
        )
        if (!file) return
        if ('url' in file) {
          if (manage) {
            await navigator.clipboard.writeText(imageMarkdown(file.url, file.alt || alt || '圖片'))
            s.notice('已複製 Markdown 圖片連結，貼到正文即可使用')
          } else pick?.(file.url, file.alt || alt)
          return
        }
        files = [file]
      }
      const bytes = await s.decodeImages(files, active)
      if (!active()) throw Error('文件已切換，取消匯入')
      const urls = await api('upload', {
        path,
        files: bytes,
        directory,
        global,
        cover: false,
        owner: owner?.id || (path ? d?.id : undefined),
      })
      if (!active()) return
      window.dispatchEvent(new Event('studio-assets'))
      s.schedule()
      if (manage) {
        const names = urls.map((value) => value.replace(/^\/img\//, ''))
        stage([])
        after(names[0], files === batch ? names : [])
      } else pick?.(urls[0], alt)
    } catch (e) {
      fail(message(e))
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    if (cover) return
    function paste(e: ClipboardEvent) {
      if (e.defaultPrevented || (manage && s.sheet)) return
      const files = transferredFiles(e.clipboardData)
      if (files.length) {
        e.preventDefault()
        offer(files)
      }
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  })
  const destination = owner || (global && d && !locked(d.kind) && article(d.kind) ? d : undefined)
  async function useImage(asCover: boolean) {
    if (!destination || !selected || !s.editable) return
    const value = url(selected)
    await s.open(destination.path)
    requestAnimationFrame(() => {
      if (s.current?.path !== destination.path || s.view !== 'edit' || s.raw) return
      if (asCover) s.attrs({ cover: value })
      else insertImage(value, alt)
    })
  }
  return (
    <div
      className="box library"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (!canImport) {
          if (site) {
            e.preventDefault()
            fail('網站圖片請先切換到「全站素材」再拖入')
          }
          return
        }
        e.preventDefault()
        e.stopPropagation()
        const files = transferredFiles(e.dataTransfer)
        offer(files, dragSource(e.dataTransfer, files, true))
      }}
    >
      <div className="assetLeft">
        <div className="row wrap">
          {manage || site ? (
            <>
              <button
                type="button"
                disabled={busy || !!batch.length}
                className={global ? 'active' : ''}
                onClick={() => change('')}
              >
                全站素材
              </button>
              {!busy && !batch.length && (
                <TreePicker
                  entries={
                    site
                      ? s.articles.filter((e) => e.kind === 'post' && !e.unpublished && !e.error)
                      : s.articles
                  }
                  id={site ? 'site-assets' : 'assets'}
                  label={owner?.title || (site ? '公開文章素材' : '依分類選擇文章')}
                  choose={(e) => change(e.path)}
                />
              )}
            </>
          ) : (
            <>
              {!fresh && d && article(d.kind) && (
                <button type="button" className={global ? '' : 'active'} onClick={() => change(d.path)}>
                  單篇素材
                </button>
              )}
              {(fresh || !d || !locked(d.kind)) && (
                <button type="button" className={global ? 'active' : ''} onClick={() => change('')}>
                  全站素材
                </button>
              )}
            </>
          )}
          {(!site || global) && (
            <WebImage
              directory={directory}
              disabled={busy || !!batch.length || !s.editable}
              global={global}
              path={path}
              owner={owner?.id || (path ? d?.id : undefined)}
              restricted={
                (!!owner && locked(owner.kind)) || !!(!manage && !fresh && d && locked(d.kind))
              }
              onUse={
                !manage
                  ? pick
                  : destination
                    ? (url, alt) => {
                        void s
                          .open(destination.path)
                          .then(() =>
                            requestAnimationFrame(() => {
                              if (s.current?.path === destination.path && s.view === 'edit' && !s.raw)
                                insertImage(url, alt)
                            }),
                          )
                          .catch(s.notice)
                      }
                    : undefined
              }
              onSaved={(value, alt) =>
                manage ? after(value.replace(/^\/img\//, '')) : pick?.(value, alt)
              }
            />
          )}
          {canImport && (
            <button
              type="button"
              disabled={busy || !!batch.length || !s.editable}
              onClick={() => input.current?.click()}
            >
              <Upload />
              {busy ? '匯入中…' : '匯入圖片'}
            </button>
          )}
          <input
            hidden
            type="file"
            ref={input}
            multiple={manage}
            accept="image/png,image/gif,image/jpeg,image/webp"
            onChange={(e) => {
              offer(Array.from(e.target.files || []))
              e.target.value = ''
            }}
          />
        </div>
        <FolderBar
          key={path + global}
          path={path}
          global={global}
          value={sub}
          disabled={busy || !!batch.length}
          onChange={(value) => {
            enter(value)
            select('')
            filterBatch([])
            search('')
            turn(0)
          }}
        />
        <p className="mut assetPaths">
          {(global ? 'source/img/' : assetDir(folder) + '/') +
            (directory ? directory + '/' : '') +
            (global ? ' · 全站素材會公開' : ' · 僅供此篇使用')}
          {canImport &&
            (site
              ? ' · 可拖入本機或網頁圖片'
              : manage
                ? ' · 可貼上、拖入多張圖片或網頁圖片'
                : ' · 可貼上或拖入圖片')}
        </p>
        {!!batch.length && (
          <section className="assetBatch" aria-label="待匯入圖片">
            <strong>
              {global ? '全站公開' : owner && locked(owner.kind) ? '上鎖文章' : '單篇素材'} ·{' '}
              {batch.length} 張
            </strong>
            <p className="assetPaths">
              {(global ? 'source/img/' : assetDir(folder) + '/') + (directory ? directory + '/' : '')} ·{' '}
              {Math.ceil(batch.reduce((n, f) => n + f.size, 0) / 1024).toLocaleString()} KB
            </p>
            <ol>
              {batch.map((file, i) => (
                <li key={i}>
                  <div className="row">
                    <span className="grow">{file.name}</span>
                    <button
                      type="button"
                      aria-label={'移除第 ' + (i + 1) + ' 張'}
                      disabled={busy}
                      onClick={() => {
                        fail('')
                        stage(batch.filter((_, k) => k !== i))
                      }}
                    >
                      移除
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <div className="row wrap">
              <button
                type="button"
                className="primary"
                disabled={busy || !s.editable}
                onClick={() => void add(batch)}
              >
                {busy ? '匯入中…' : '確認匯入'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  stage([])
                  fail('')
                }}
              >
                取消
              </button>
            </div>
          </section>
        )}
        {!!imported.length && (
          <div className="row wrap">
            <span role="status">本次匯入 {imported.length} 張</span>
            <button
              type="button"
              onClick={() => {
                filterBatch([])
                browse(0)
                search('')
              }}
            >
              顯示全部圖片
            </button>
          </div>
        )}
        <div className="row wrap">
          <Search />
          <input
            className="grow"
            type="search"
            aria-label="搜尋圖片"
            placeholder="搜尋檔名或資料夾"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              browse(0)
            }}
          />
          <small>{shown.length} 張</small>
          {pages > 1 && (
            <>
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => browse(offset / perPage - 1)}
                aria-label="上一頁圖片"
              >
                <ChevronLeft />
              </button>
              {Math.min(page + 1, pages)} / {pages}
              <button
                type="button"
                disabled={page >= pages - 1}
                onClick={() => browse(page + 1)}
                aria-label="下一頁圖片"
              >
                <ChevronRight />
              </button>
            </>
          )}
        </div>
        {!cover && (!manage || (destination && s.editable)) && (
          <label className="assetAlt">
            替代文字
            <input
              value={alt}
              placeholder="描述圖片內容，裝飾圖片可留空"
              onChange={(e) => describe(e.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}

        <div className="thumbs">
          {shown.slice(offset, offset + perPage).map((a) => (
            <button
              key={a.name}
              onContextMenu={(ev) => {
                if (manage) select(a.name)
                menuAt(ev, [
                  !manage && ['插入圖片', () => pick?.(url(a.name), alt)],
                  ['複製路徑', () => navigator.clipboard.writeText(url(a.name))],
                  manage && s.editable && ['重新命名', () => renameAsset(a.name), 'F2'],
                  manage && s.editable && ['移至回收桶', () => trash(a.name), 'Del'],
                ])
              }}
              title={a.name}
              type="button"
              className={a.name === selected ? 'active' : ''}
              onKeyDown={(ev) => {
                if (imeKey(ev.nativeEvent)) return
                if (ev.key === 'Escape') {
                  select('')
                  ev.currentTarget.blur()
                  return
                }
                if (!manage || !s.editable || ev.repeat || !['F2', 'Delete'].includes(ev.key)) return
                ev.preventDefault()
                if (ev.key === 'F2') renameAsset(a.name)
                else void trash(a.name)
              }}
              onClick={() => (manage ? select(a.name) : pick?.(url(a.name), alt))}
            >
              {a.size <= 5e6 ? (
                <Thumb key={path + global + a.name} path={path} name={a.name} global={global} />
              ) : (
                <ImagePlus />
              )}
              <span>{a.name}</span>
              <small>{Math.ceil(a.size / 1024).toLocaleString()} KB</small>
            </button>
          ))}
          {!shown.length && <p className="mut">沒有符合的圖片</p>}
        </div>
      </div>
      <div className={manage ? 'assetPane' : 'assetPicker'}>
        {manage && (
          <div ref={details} className="assetDetails" inert={!!batch.length || busy || removing}>
            {selected ? (
              <>
                <Thumb
                  key={'thumbnail:' + folder + ':' + selected}
                  path={path}
                  name={selected}
                  global={global}
                />
                <p className="assetPaths">{url(selected)}</p>
                <div className="row wrap assetActions">
                  {s.editable && (
                    <>
                      <button type="button" onClick={() => renameAsset(selected)}>
                        改名 <kbd>F2</kbd>
                      </button>
                      <button type="button" onClick={() => trash(selected)}>
                        回收 <kbd>Del</kbd>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(url(selected))
                        .then(() => s.notice('已複製素材路徑'))
                        .catch(() => fail('無法複製，請選取上方路徑'))
                    }
                  >
                    複製路徑
                  </button>
                  {destination && s.editable && (
                    <>
                      <button type="button" title={destination.title} onClick={() => useImage(false)}>
                        插入正文
                      </button>
                      {!locked(destination.kind) && destination.kind !== 'work' && (
                        <button type="button" title={destination.title} onClick={() => useImage(true)}>
                          設為封面
                        </button>
                      )}
                    </>
                  )}
                </div>
                {destination && <p className="mut">編輯對象 · {destination.title}</p>}
                <Review
                  key={'review:' + path + ':' + selected}
                  path={path}
                  global={global}
                  name={selected}
                  done={after}
                />
              </>
            ) : (
              <p className="mut">
                選取圖片查看引用{s.editable ? '、重新命名' : ''}
                {destination && s.editable ? '，或插入《' + destination.title + '》' : ''}。
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
