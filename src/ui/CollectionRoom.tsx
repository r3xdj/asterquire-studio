import { tr } from './i18n'
import { imeKey } from './composition'
import { askStudio } from './Confirm'
import { useEffect, useState, type DragEvent } from 'react'
import { librarySchema, kinds, type Catalogue, type Collection } from '../shared/collections'
import type { Results } from '../shared/api'
import { menuAt, useMemory } from './Desk'
import { intros } from '../shared/site-settings'
import { noteSlug, type Entry } from '../shared/model'
import { api, useStudio } from './studio'
import './collections.css'
type Shelf = Results['catalogue']
type Part = Collection['sections'][number]
const visibility = { draft: '書籍靈感', public: '公開' }
const fresh = (author: string): Collection => ({
  id: 'book-' + Date.now().toString(36),
  title: '未命名文集',
  author,
  subtitle: '',
  visibility: 'draft',
  status: 'ongoing',
  type: 'poetry',
  color: '#42435f',
  season: 'auto',
  atmosphere: 'auto',
  font: 'pen',
  cover: '',
  back: '',
  dedication: '',
  preface: '',
  afterword: '',
  sections: [{ title: '第一輯', works: [] }],
})
function genre(e: Entry) {
  return e.categories[0] === 'Fiction' ||
    (e.kind === 'work' && e.path.startsWith('source/_works/fiction/'))
    ? '小說'
    : e.fragment === 'poem'
      ? '詩'
      : e.fragment === 'essay'
        ? '散文'
        : e.fragment === 'photo'
          ? '攝影'
          : '其他'
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export function CollectionRoom() {
  const s = useStudio()
  const root = s.project?.root
  const cache = 'collection-draft:' + root
  const [source, load] = useState<Shelf>()
  const [data, set] = useState<Catalogue>()
  const [idx, select] = useMemory('book-index', 0)
  const [tab, go] = useMemory('book-tab', '編排')
  const [target, point] = useMemory('book-section', 0)
  const [order, sortBy] = useState<{ id: string; dir: number; before: string[][] }>({
    id: '',
    dir: 0,
    before: [],
  })
  const [renaming, rename] = useState<number>()
  const [nextName, titleBook] = useState('')
  const [busy, working] = useState(false)
  const [info, say] = useState('')
  const [search, filter] = useMemory('book-search', '')
  const [scope, type] = useMemory('book-scope', '文學')
  const [title, setTitle] = useState('')
  const [form, setForm] = useState('poem')
  const [attach, include] = useState(true)
  async function createWork() {
    if (!title.trim() || !source || busy) return
    const result = dirty ? await save() : source
    if (!result) return
    const id = title
      .trim()
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}\p{M}_-]+/gu, '-')
      .replace(/^[-_]+|[-_]+$/g, '')
      .slice(0, 64)
    const slug = 'work-' + (id ? id + '-' : '') + crypto.randomUUID().slice(0, 8)
    working(true)
    try {
      const fields = form === 'fiction' ? { novel: { status: 'complete' } } : { fragment: form }
      const entry = await api('create', {
        kind: 'work',
        slug,
        fields: { title: title.trim(), ...fields },
        body: '',
        edition:
          attach && book?.sections[target]
            ? { id: book.id, section: target, rev: result.rev }
            : undefined,
      })
      await s.refresh()
      await s.open(entry.path)
      s.notice(
        attach && book?.sections[target] && book.visibility !== 'draft'
          ? '限定作品已加入本書，完成後請在編排按「顯示」'
          : '已建立作品集限定原稿',
      )
    } catch (err) {
      s.notice(err)
    } finally {
      working(false)
    }
  }
  async function switchWork(e: Entry) {
    if (dirty && !(await save())) return
    await s.open(e.path)
    if (s.current?.id === e.id) {
      s.returnOnCancel = true
      s.show('move', e.kind === 'work' ? 'post' : 'work')
    }
  }
  const [incoming] = useState(s.collectionFocus)
  const [focus, choose] = useState(incoming?.slug ?? String(s.pageState.get('book-work') || ''))
  const [pick, quote] = useState(incoming?.quote ?? String(s.pageState.get('book-quote') || ''))
  useEffect(() => {
    s.pageState.set('book-work', focus)
    s.pageState.set('book-quote', pick)
  }, [s, focus, pick])
  const [undo, history] = useState<Catalogue[]>([])
  const [redo, future] = useState<Catalogue[]>([])
  const [assets, images] = useState<string[]>([])
  const [conflict, stale] = useState(false)
  const book = data?.books[idx]
  const dirty = !!data && !same(data, source?.data)
  useEffect(() => {
    let active = true
    s.collectionFocus = undefined
    api('catalogue', null)
      .then((cur) => {
        if (!active) return
        load(cur)
        const cached = localStorage.getItem(cache)
        let restored = cur.data
        if (cached) {
          const draft = JSON.parse(cached)
          restored = draft.data
          if (draft.rev !== cur.rev) {
            stale(true)
            say('磁碟版本已變更。已保留暫存稿，可複製內容後重新載入。')
          } else say('已復原上次未儲存的文庫')
          set(draft.data)
        } else set(cur.data)

        if (idx >= restored.books.length) {
          select(0)
          point(0)
        } else if (target >= restored.books[idx].sections.length) point(0)
        if (incoming) go('手記')
        else if (tab === '新增限定') go('編排')
      })
      .catch((err) => {
        say(String(err))
        s.notice(err)
      })
    api('assets', { path: '', global: true })
      .then((list) => images(list.map((x) => '/img/' + x.name)))
      .catch(s.notice)
    return () => {
      active = false
    }
  }, [])
  const entries = s.articles.filter(
    (e) => ['work', 'draft', 'post'].includes(e.kind) && !e.error,
  )
  const byId = new Map(entries.map((e) => [noteSlug(e), e]))
  const [cover, showCover] = useState('')
  useEffect(() => {
    let active = true
    showCover('')
    const file = book?.cover
    if (tab !== '裝幀' || !file) return
    const global = file.startsWith('/img/')
    const owner = entries.find((e) => file.startsWith('/' + noteSlug(e) + '/'))
    if (!global && !owner) return
    const name = file.slice(global ? 5 : noteSlug(owner!).length + 2)
    const timer = setTimeout(
      () =>
        api('image', { global, path: global ? '' : owner!.path, name })
          .then((url) => {
            if (active) showCover(url)
          })
          .catch(() => {}),
      200,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [book?.cover, tab])
  const usage = (slug: string) =>
    data?.books.filter((b) => b.sections.some((p) => p.works.some((w) => w.slug === slug))) || []
  const shown = entries.filter((e) => {
    const id = noteSlug(e)
    return (
      (scope === '全部' ||
        (scope === '文學' && (e.kind === 'work' || genre(e) !== '其他')) ||
        (scope === '未收錄' && usage(id).length === 0) ||
        (scope === '作品集限定' && e.kind === 'work') ||
        scope === genre(e)) &&
      (e.title + ' ' + id).toLowerCase().includes(search.toLowerCase())
    )
  })
  const note = data?.notes.find((n) => n.slug === focus) || {
    slug: focus,
    note: '',
    quotes: [],
    date: '',
    listing: 'auto' as const,
  }
  function apply(next: Catalogue) {
    set(next)
    try {
      if (same(next, source?.data)) localStorage.removeItem(cache)
      else if (!conflict) localStorage.setItem(cache, JSON.stringify({ rev: source?.rev, data: next }))
    } catch {
      s.notice('本機暫存空間不足，請立即儲存文庫')
    }
    say('')
  }
  function update(next: Catalogue) {
    if (data) history([...undo.slice(-39), data])
    future([])
    apply(next)
  }
  function back() {
    sortBy({ id: '', dir: 0, before: [] })
    if (data && undo.length) {
      future([...redo, data])
      apply(undo[undo.length - 1])
      history(undo.slice(0, -1))
      select(Math.max(0, Math.min(idx, undo[undo.length - 1].books.length - 1)))
      point(0)
    }
  }
  function forward() {
    if (data && redo.length) {
      history([...undo, data])
      apply(redo[redo.length - 1])
      future(redo.slice(0, -1))
      select(Math.max(0, Math.min(idx, redo[redo.length - 1].books.length - 1)))
      point(0)
    }
  }
  function patch(fields: Partial<Collection>) {
    if (data)
      update({ ...data, books: data.books.map((b, i) => (i === idx ? { ...b, ...fields } : b)) })
  }
  function record(fields: Partial<Catalogue['notes'][number]>) {
    if (data && focus)
      update({
        ...data,
        notes: [...data.notes.filter((n) => n.slug !== focus), { ...note, ...fields }],
      })
  }
  function sections(fn: (parts: Part[]) => void) {
    if (!book) return
    sortBy({ id: '', dir: 0, before: [] })
    const copy = structuredClone(book.sections)
    fn(copy)
    patch({ sections: copy })
  }
  function move(slug: string, to: number, at?: number) {
    if (!book?.sections[to] || !slug) return
    sections((parts) => {
      let pos = at ?? parts[to].works.length
      let item = { slug, hidden: false }
      parts.forEach((part, i) => {
        const p = part.works.findIndex((x) => x.slug === slug)
        if (p !== -1) {
          item = part.works.splice(p, 1)[0]
          if (i === to && p < pos) pos--
        }
      })
      parts[to].works.splice(pos, 0, item)
    })
    point(to)
  }
  function drop(e: DragEvent, i: number, j?: number) {
    e.preventDefault()
    e.stopPropagation()
    const slug = e.dataTransfer.getData('application/x-asterquire-work')
    if (byId.has(slug)) move(slug, i, j)
    const id = e.dataTransfer.getData('application/x-asterquire-part')
    if (/^\d+$/.test(id) && book?.sections[Number(id)]) {
      sections((parts) => {
        parts.splice(i, 0, parts.splice(Number(id), 1)[0])
      })
      point(i)
    }
  }
  async function save() {
    if (!source || !data || conflict || !s.editable || busy) return
    const valid = librarySchema.safeParse(data)
    if (!valid.success) {
      const issue = valid.error.issues[0]
      say('請檢查 ' + issue.path.join(' / ') + ' · ' + issue.message)
      return
    }
    working(true)
    try {
      const result = await api('bindBooks', { data: valid.data, rev: source.rev })
      load(result)
      set(result.data)
      localStorage.removeItem(cache)
      say('已儲存 · 未推送')
      return result
    } catch (err) {
      s.notice(err)
      say(String(err))
    } finally {
      working(false)
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || imeKey(e) || s.sheet) return
      const name = e.key.toLowerCase()
      if (
        name !== 's' &&
        ((e.target as HTMLElement).closest('input,textarea') || !['y', 'z'].includes(name))
      )
        return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (busy) return
      if (name === 's') void save()
      else if (name === 'y' || e.shiftKey) forward()
      else back()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  async function preview(shelf = false) {
    if (s.preview.busy || s.building) return
    if (dirty && !(await save())) return
    working(true)
    try {
      s.detached = false
      s.preview.writing = true
      s.preview.draft = true
      await s.runPreview()
      if (!s.preview.url || s.preview.failed) throw Error(s.preview.status)
      if (s.view === 'collections' && s.project?.root === root)
        await api('reader', {
          action: 'open',
          url:
            s.preview.url +
            '/library/' +
            (shelf || !book ? '' : 'collections/' + book.id + '/') +
            '?studio-chapter=0',
        })
    } catch (err) {
      s.notice(err)
      say(String(err))
    } finally {
      working(false)
    }
  }
  async function download(format: 'epub' | 'pdf') {
    if (!book || !source) return
    working(true)
    try {
      const file = await api('exportBook', { id: book.id, rev: source.rev, format })
      say(file ? '已匯出 ' + file : '已取消匯出')
    } catch (err) {
      s.notice(err)
      say(String(err))
    } finally {
      working(false)
    }
  }
  async function upload(file: File, key: 'cover' | 'back') {
    working(true)
    try {
      const files = await s.decodeImages([file], () => s.project?.root === root)
      const [url] = await api('upload', { path: '', files, global: true, cover: true })
      images([url, ...assets])
      patch({ [key]: url })
    } catch (err) {
      s.notice(err)
    } finally {
      working(false)
    }
  }
  if (!data || !source) return <p>{info || '正在讀取文庫…'}</p>
  const removeBook = async (i: number) => {
    if (
      !(await askStudio(
        '從書架移除《' + data.books[i].title + '》？原稿與手記會保留，儲存前可復原。',
        'remove',
      ))
    )
      return
    update({ ...data, books: data.books.filter((_, n) => n !== i) })
    select(Math.max(0, Math.min(i, data.books.length - 2)))
    point(0)
    go('編排')
  }
  const renameBook = (i: number) => {
    rename(i)
    titleBook(data.books[i].title)
  }
  const reasons = (slug: string) => {
    const entry = byId.get(slug)
    if (!entry) return '來源失效'
    if (entry.unpublished) return '草稿 · 不發布'
    return ''
  }
  const all = book?.sections.flatMap((p) => p.works) || []
  const count = all.filter((w) => !w.hidden && !reasons(w.slug)).length
  const previewable = all.some(
    (w) => !w.hidden && byId.has(w.slug) && (!reasons(w.slug) || book?.visibility === 'draft'),
  )
  const existing = source.data.books.find((b) => b.id === book?.id)
  return (
    <div className="bindery">
      <div className="row bindActions">
        {s.entries.some((e) => e.path === intros) && (
          <button
            disabled={busy || dirty}
            title={dirty ? '請先儲存文庫' : '編輯文庫及網站各頁的說明文字'}
            onClick={async () => {
              await s.open(intros, 'compose')
            }}
          >
            頁面敘述
          </button>
        )}
        <button className="primary" disabled={!dirty || conflict || busy || !s.editable} onClick={save}>
          儲存文庫
        </button>
        <button disabled={!undo.length || busy} onClick={back}>
          復原
        </button>
        <button disabled={!redo.length || busy} onClick={forward}>
          重做
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            if (dirty && !(await askStudio('丟棄這次未儲存的編排與手記？', 'discard'))) return
            const cur = await api('catalogue', null)
            load(cur)
            set(cur.data)
            stale(false)
            history([])
            future([])
            select(0)
            point(0)
            say('已重新載入')
            localStorage.removeItem(cache)
          }}
        >
          重新載入
        </button>
        <span className="grow">
          {busy ? '處理中…' : info || (dirty ? '本機暫存 · 尚未寫入 Blog' : '與本機 Blog 一致')}
        </span>
        <button
          disabled={busy || s.preview.busy || s.building || !s.editable}
          onClick={() => preview(true)}
        >
          預覽書架
        </button>
        <button
          disabled={busy || s.preview.busy || s.building || !previewable || !s.editable}
          onClick={() => preview()}
        >
          {dirty ? '儲存並試讀' : '試讀本書'}
        </button>
      </div>
      <fieldset className="bindGrid" disabled={busy || !s.editable}>
        <div className="bookChooser bindSide">
          <div className="row">
            <b className="grow">我的書架</b>
            <button
              onClick={() => {
                update({ ...data, books: [...data.books, fresh(s.identity.penName)] })
                select(data.books.length)
                point(0)
                go('裝幀')
              }}
            >
              ＋ 新書
            </button>
          </div>
          {data.books.map((b, i) =>
            renaming === i ? (
              <input
                key={b.id}
                aria-label="重新命名書籍"
                autoFocus
                onFocus={(e) => e.target.select()}
                value={nextName}
                onChange={(e) => titleBook(e.target.value)}
                onBlur={() => rename(undefined)}
                onKeyDown={(e) => {
                  if (imeKey(e.nativeEvent)) return
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    rename(undefined)
                  }
                  if (e.key === 'Enter' && nextName.trim()) {
                    e.preventDefault()
                    update({
                      ...data,
                      books: data.books.map((item, n) =>
                        n === i ? { ...item, title: nextName.trim() } : item,
                      ),
                    })
                    rename(undefined)
                  }
                }}
              />
            ) : (
              <button
                key={i}
                draggable
                title="拖曳調整書架次序"
                onContextMenu={(ev) =>
                  menuAt(ev, [
                    [
                      '編排',
                      () => {
                        select(i)
                        point(0)
                        go('編排')
                      },
                    ],
                    [tr('重新命名'), () => renameBook(i), 'F2'],
                    [tr('移除書籍'), () => removeBook(i), 'Del'],
                  ])
                }
                onKeyDown={(e) => {
                  if (!e.repeat && ['F2', 'Delete'].includes(e.key)) {
                    e.preventDefault()
                    if (e.key === 'F2') renameBook(i)
                    else removeBook(i)
                  }
                }}
                onDragStart={(e) => e.dataTransfer.setData('application/x-asterquire-book', String(i))}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const key = e.dataTransfer.getData('application/x-asterquire-book')
                  if (!key || !data.books[Number(key)] || Number(key) === i) return
                  const books = [...data.books]
                  books.splice(i, 0, books.splice(Number(key), 1)[0])
                  update({ ...data, books })
                  select(i)
                  point(0)
                }}
                className={idx === i ? 'active' : ''}
                onClick={() => {
                  select(i)
                  point(0)
                  go('編排')
                }}
              >
                <i style={{ background: b.color }} />
                <span>
                  {b.title || '未命名'}
                  <small>
                    {tr(kinds[b.type])} · {tr(visibility[b.visibility])} ·{' '}
                    {b.sections.reduce((n, p) => n + p.works.length, 0)} 篇
                  </small>
                </span>
              </button>
            ),
          )}
        </div>
        <div className="bindingDesk">
          <div className="row bindTabs">
            {['編排', '裝幀', '序與跋', '手記', '匯出'].map((x) => (
              <button
                key={x}
                aria-pressed={tab === x}
                className={tab === x ? 'active' : ''}
                onClick={() => go(x)}
              >
                {tr(x)}
              </button>
            ))}
          </div>
          {tab === '新增限定' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void createWork()
              }}
            >
              <h2>新建作品集限定原稿</h2>
              <label>
                作品名稱
                <input
                  autoFocus
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="不需設定網址或發布時間"
                />
              </label>
              <label>
                文體
                <select value={form} onChange={(e) => setForm(e.target.value)}>
                  <option value="poem">詩</option>
                  <option value="essay">散文</option>
                  <option value="fiction">小說</option>
                </select>
              </label>
              {book?.sections[target] && (
                <label className="row">
                  <input
                    style={{ width: 'auto' }}
                    type="checkbox"
                    checked={attach}
                    onChange={(e) => include(e.target.checked)}
                  />
                  加入《{book.title}》 · {book.sections[target].title}
                </label>
              )}
              <p>
                {attach && book?.sections[target] && book.visibility !== 'draft'
                  ? '已發布的書會先隱藏新稿，寫好後再按「顯示」。'
                  : '可先單獨撰寫，之後再加入任意文集。'}
              </p>
              <button className="primary" disabled={!title.trim()}>
                {dirty ? '儲存書目並開始寫作' : '開始寫作'}
              </button>
            </form>
          ) : tab === '手記' ? (
            <>
              <h2>單篇作品 · 手記與摘句</h2>
              <p>
                手記是會公開顯示在原作下方的創作後記，摘句可讓首頁輪播原文。私人想法請用「記下靈感」。
              </p>
              {focus && (
                <button
                  onClick={() => {
                    choose('')
                    quote('')
                  }}
                >
                  取消選取
                </button>
              )}
              {!focus || !byId.has(focus) ? (
                <p>點選作品旁的「手記」，或在原稿反白後按文庫圖示。</p>
              ) : (
                <>
                  <strong>{byId.get(focus)?.title}</strong>
                  <div className="row">
                    <button onClick={() => s.open(byId.get(focus)!.path)}>回原稿</button>
                    {book && book.sections.length > 0 && !usage(focus).includes(book) && (
                      <button
                        className="active"
                        onClick={() => {
                          move(focus, target)
                          go('編排')
                        }}
                      >
                        ＋ 收進《{book.title}》
                      </button>
                    )}
                  </div>
                  <p>
                    {usage(focus)
                      .map((b) => '《' + b.title + '》')
                      .join('、') || '尚未收錄'}
                  </p>
                  {byId.get(focus)?.kind === 'work' ? (
                    <>
                      <p>作品集限定 · 不會出現在首頁、單篇、搜尋或訂閱。獨立發表後可設定手記與摘句。</p>
                      <button onClick={() => switchWork(byId.get(focus)!)}>獨立發表</button>
                    </>
                  ) : (
                    <>
                      <label>
                        文庫單篇區
                        <select
                          value={note.listing}
                          onChange={(e) => record({ listing: e.target.value as typeof note.listing })}
                        >
                          <option value="auto">自動 · 小說、詩、散文</option>
                          <option value="show">另外列入單篇</option>
                          <option value="hide">不列入單篇</option>
                        </select>
                      </label>
                      <label>
                        公開作者手記
                        <textarea
                          rows={5}
                          value={note.note}
                          onChange={(e) => record({ note: e.target.value })}
                        />
                      </label>
                      <label>
                        手記日期
                        <input
                          type="date"
                          value={note.date}
                          onChange={(e) => record({ date: e.target.value })}
                        />
                      </label>
                      <h3>首頁輪播摘句</h3>
                      {note.quotes.map((q, i) => (
                        <div className="row" key={i}>
                          <span className="grow">{q}</span>
                          <button onClick={() => quote(q)}>帶入</button>
                          <button
                            onClick={() => record({ quotes: note.quotes.filter((_, k) => i !== k) })}
                          >
                            移除
                          </button>
                        </div>
                      ))}
                      <textarea
                        rows={4}
                        placeholder="純文字，須與原文相符，最多 500 字"
                        value={pick}
                        onChange={(e) => quote(e.target.value)}
                      />
                      <button
                        disabled={
                          !pick.trim() || pick.length > 500 || note.quotes.includes(pick.trim())
                        }
                        onClick={() => {
                          record({ quotes: [...note.quotes, pick.trim()] })
                          quote('')
                        }}
                      >
                        加入摘句
                      </button>
                      <small>只有能在公開內文找到的句子才會顯示。移除 Markdown 標記後再加入。</small>
                    </>
                  )}
                </>
              )}
            </>
          ) : !book ? (
            <p>先建立一本書，再從作品庫拖曳內容。單篇作品可獨立設定手記。</p>
          ) : (
            <>
              <h2>{book.title}</h2>
              <small>
                {tr(visibility[book.visibility])}　·　{count} / {all.length} 篇可收錄　·　
                {book.status === 'complete' ? '完結' : '增補中'}
              </small>
              {book.visibility === 'draft' && (
                <p className="quiet">
                  尚未發布 · 只有工作室可試讀這本書，不影響單篇作品。準備好後可在「裝幀 →
                  發布方式」改為公開。
                </p>
              )}
              {tab === '編排' && (
                <>
                  <p>拖曳作品到輯內或指定作品上方。拖曳輯名可改變輯序。</p>
                  <div className="row">
                    <button
                      onClick={() => {
                        const current = order.id === book.id ? order.dir : 0,
                          dir = (current + 1) % 3
                        const before = current
                          ? order.before
                          : book.sections.map((p) => p.works.map((w) => w.slug))
                        sections((parts) =>
                          parts.forEach((part, i) => {
                            const rank = new Map(before[i]?.map((x, n) => [x, n]))
                            part.works.sort((a, b) => {
                              if (!dir)
                                return (rank.get(a.slug) ?? Infinity) - (rank.get(b.slug) ?? Infinity)
                              const x = byId.get(a.slug),
                                y = byId.get(b.slug)
                              const l = x?.writtenAt || x?.date,
                                r = y?.writtenAt || y?.date
                              return !l || !r
                                ? Number(!l) - Number(!r)
                                : l.localeCompare(r) * (dir === 1 ? 1 : -1)
                            })
                          }),
                        )
                        sortBy({ id: book.id, dir, before })
                      }}
                    >
                      創作日{order.id === book.id && order.dir ? (order.dir === 1 ? ' ↑' : ' ↓') : ''}
                    </button>
                    <button
                      onClick={() => {
                        sortBy({ id: '', dir: 0, before: [] })
                        sections((parts) =>
                          parts.forEach((part) =>
                            part.works.sort((a, b) =>
                              (byId.get(a.slug)?.title || '').localeCompare(
                                byId.get(b.slug)?.title || '',
                                'zh-TW',
                              ),
                            ),
                          ),
                        )
                      }}
                    >
                      篇名
                    </button>
                  </div>
                  {book.sections.map((p, i) => (
                    <section
                      className={'part ' + (target === i ? 'selected' : '')}
                      key={i}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => drop(e, i)}
                      onFocus={() => point(i)}
                      onClick={() => point(i)}
                    >
                      <div
                        className="row"
                        draggable
                        onDragStart={(e) =>
                          e.dataTransfer.setData('application/x-asterquire-part', String(i))
                        }
                      >
                        ⠿
                        <input
                          aria-label="輯名"
                          className="grow"
                          value={p.title}
                          onChange={(e) => sections((parts) => (parts[i].title = e.target.value))}
                        />
                        <button
                          title="往上移一輯"
                          disabled={!i}
                          onClick={(e) => {
                            e.stopPropagation()
                            sections((parts) => parts.splice(i - 1, 0, parts.splice(i, 1)[0]))
                            point(i - 1)
                          }}
                        >
                          ↑
                        </button>
                        <button
                          title="往下移一輯"
                          disabled={i === book.sections.length - 1}
                          onClick={(e) => {
                            e.stopPropagation()
                            sections((parts) => parts.splice(i + 1, 0, parts.splice(i, 1)[0]))
                            point(i + 1)
                          }}
                        >
                          ↓
                        </button>
                        <button
                          title="刪除這一輯，保留原稿"
                          onClick={async (e) => {
                            e.stopPropagation()
                            if (
                              !p.works.length ||
                              (await askStudio('移除整輯？不影響原稿。', 'remove'))
                            ) {
                              sections((parts) => parts.splice(i, 1))
                              point(0)
                            }
                          }}
                        >
                          ×
                        </button>
                      </div>
                      {!p.works.length && <p>拖到這裡，或按右邊作品的 ＋</p>}
                      {p.works.map(({ slug, hidden }, j) => (
                        <div
                          key={slug}
                          className="row workRow"
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation()
                            e.dataTransfer.setData('application/x-asterquire-work', slug)
                          }}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => drop(e, i, j)}
                        >
                          <span>⠿</span>
                          <button
                            className="grow workTitle"
                            title="開啟原稿"
                            disabled={!byId.has(slug)}
                            onClick={() => s.open(byId.get(slug)!.path)}
                          >
                            {byId.get(slug)?.title || slug}
                            <small>{reasons(slug) || (hidden ? '隱藏中' : slug)}</small>
                          </button>
                          <button
                            title="上一篇"
                            disabled={!j && !i}
                            onClick={(e) => {
                              e.stopPropagation()
                              move(slug, j ? i : i - 1, j ? j - 1 : undefined)
                            }}
                          >
                            ↑
                          </button>
                          <button
                            title="下一篇"
                            disabled={j === p.works.length - 1 && i === book.sections.length - 1}
                            onClick={(e) => {
                              e.stopPropagation()
                              move(
                                slug,
                                j === p.works.length - 1 ? i + 1 : i,
                                j === p.works.length - 1 ? 0 : j + 2,
                              )
                            }}
                          >
                            ↓
                          </button>
                          <button
                            aria-pressed={hidden}
                            onClick={() => sections((parts) => (parts[i].works[j].hidden = !hidden))}
                          >
                            {hidden ? '顯示' : '隱藏'}
                          </button>
                          <button
                            title="從本書移除"
                            onClick={() => sections((parts) => parts[i].works.splice(j, 1))}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </section>
                  ))}
                  <button
                    onClick={() => {
                      sections((parts) =>
                        parts.push({ title: '第 ' + (parts.length + 1) + ' 輯', works: [] }),
                      )
                      point(book.sections.length)
                    }}
                  >
                    ＋ 新增一輯
                  </button>
                </>
              )}
              {tab === '裝幀' && (
                <>
                  <div
                    className="miniBook"
                    style={{
                      backgroundColor: book.color,
                      backgroundImage: cover
                        ? 'linear-gradient(#10132644,#101326a8),url("' + cover + '")'
                        : undefined,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      fontFamily: book.font === 'pen' ? '"LXGW WenKai TC",DFKai-SB,serif' : book.font,
                    }}
                  >
                    <strong>{book.title}</strong>
                    <small>{book.author}</small>
                  </div>
                  {(['title', 'author', 'subtitle', 'id'] as const).map((key, i) => (
                    <label key={key}>
                      {tr(['書名', '作者', '副標題', '網址代號 · 英文小寫、數字、短橫線'][i])}
                      <input value={book[key]} onChange={(e) => patch({ [key]: e.target.value })} />
                    </label>
                  ))}
                  <small>/library/collections/{book.id}/　更改代號會改變舊連結與閱讀紀錄。</small>
                  {(
                    [
                      ['visibility', '發布方式', visibility],
                      ['status', '狀態', { ongoing: '增補中', complete: '完結' }],
                      ['type', '書架', kinds],
                      ['font', '字體', { pen: '手寫', serif: '襯線', sans: '無襯線' }],
                      [
                        'season',
                        '書衣季節',
                        {
                          auto: '依月份',
                          spring: '春',
                          summer: '夏',
                          autumn: '秋',
                          winter: '冬',
                          none: '原色',
                        },
                      ],
                      [
                        'atmosphere',
                        '全頁光景',
                        { auto: '自動', rain: '雨', night: '夜', dawn: '晨', dusk: '暮', none: '無' },
                      ],
                    ] as const
                  ).map(([key, label, options]) => (
                    <label key={key}>
                      {tr(label)}
                      <select value={book[key]} onChange={(e) => patch({ [key]: e.target.value })}>
                        {Object.entries(options).map(([k, name]) => (
                          <option key={k} value={k}>
                            {tr(name)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label>
                    裝幀底色
                    <input
                      type="color"
                      value={book.color}
                      onChange={(e) => patch({ color: e.target.value })}
                    />
                  </label>
                  <datalist id="book-media">
                    {assets.map((url) => (
                      <option key={url} value={url} />
                    ))}
                  </datalist>
                  {(['cover', 'back'] as const).map((key) => (
                    <label key={key}>
                      {key === 'cover' ? '封面 · 留空自動裝幀' : '封底'}
                      <input
                        list="book-media"
                        placeholder="/img/…"
                        value={book[key]}
                        onChange={(e) => patch({ [key]: e.target.value })}
                      />
                      <input
                        aria-label={key === 'cover' ? '上傳封面' : '上傳封底'}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) void upload(f, key)
                          e.target.value = ''
                        }}
                      />
                    </label>
                  ))}
                  <small>上傳會立即存入全站素材庫。</small>
                  <button
                    onClick={async () => {
                      if (await askStudio('移除這本文集？原稿與手記都會保留。', 'remove')) {
                        update({ ...data, books: data.books.filter((_, i) => idx !== i) })
                        point(0)
                        select(0)
                      }
                    }}
                  >
                    移除此書
                  </button>
                </>
              )}
              {tab === '序與跋' &&
                (['dedication', 'preface', 'afterword'] as const).map((key, i) => (
                  <label key={key}>
                    {tr(['扉頁獻詞', '序', '後記'][i])}
                    <textarea
                      rows={i ? 7 : 3}
                      value={book[key]}
                      onChange={(e) => patch({ [key]: e.target.value })}
                    />
                  </label>
                ))}
              {tab === '匯出' && (
                <>
                  <p>
                    以已儲存的 Markdown
                    原稿排印，含目錄或分頁、序跋與本機圖片。隱藏項目不輸出，不含網頁互動、遠端媒體與自訂語法效果。
                  </p>
                  {(dirty || !existing || !!s.pending.length) && <p>請先儲存原稿與書目。</p>}
                  {(['epub', 'pdf'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      disabled={dirty || !existing || !!s.pending.length || !all.length}
                      onClick={() => download(fmt)}
                    >
                      {fmt === 'pdf' ? 'A5 PDF' : 'EPUB 3'}
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
        <div className="pickWorks bindSide">
          <div className="row">
            <strong className="grow">作品庫</strong>
            <button
              className="active"
              onClick={() => {
                go('新增限定')
                include(!!book?.sections[target])
                setForm(
                  book?.type === 'novels' ? 'fiction' : book?.type === 'essays' ? 'essay' : 'poem',
                )
              }}
            >
              ＋ 限定作品
            </button>
          </div>
          <input
            aria-label="搜尋作品"
            placeholder="尋找篇名或網址"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
          <select aria-label="篩選作品" value={scope} onChange={(e) => type(e.target.value)}>
            {['文學', '作品集限定', '詩', '散文', '小說', '攝影', '全部', '未收錄'].map((k) => (
              <option key={k} value={k}>{tr(k)}</option>
            ))}
          </select>
          {shown.map((e) => {
            const slug = noteSlug(e),
              used = usage(slug)
            return (
              <div
                className="row pool"
                key={e.path}
                draggable
                onDragStart={(event) => event.dataTransfer.setData('application/x-asterquire-work', slug)}
              >
                <button className="grow" title="開啟原稿" onClick={() => s.open(e.path)}>
                  {e.title}
                  <small>
                    {tr(genre(e))}
                    {e.kind === 'work'
                      ? ' · 限定'
                      : e.unpublished
                        ? ' · 草稿'
                        : ''}
                    {used.length ? ' · 已收錄 ' + used.length : ''}
                  </small>
                </button>
                <button
                  title={e.kind === 'work' ? '收錄與發表' : '作者手記'}
                  onClick={() => {
                    choose(focus === slug && tab === '手記' ? '' : slug)
                    quote('')
                    go('手記')
                  }}
                >
                  {e.kind === 'work' ? '收錄' : '手記'}
                </button>
                {(e.kind === 'post' || e.kind === 'work') && (
                  <button
                    title={e.kind === 'work' ? '獨立發表' : '改為作品集限定'}
                    onClick={() => switchWork(e)}
                  >
                    {e.kind === 'work' ? '發表' : '轉限定'}
                  </button>
                )}
                <button
                  disabled={!book?.sections[target] || used.includes(book)}
                  title={'加入 ' + (book?.sections[target]?.title || '')}
                  onClick={() => {
                    move(slug, target)
                    go('編排')
                  }}
                >
                  {book && used.includes(book) ? '✓' : '＋'}
                </button>
              </div>
            )
          })}
          {!shown.length && <p>沒有符合的作品</p>}
        </div>
      </fieldset>
    </div>
  )
}
