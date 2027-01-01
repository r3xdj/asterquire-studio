import { tr } from './i18n'
import { useState, useEffect } from 'react'
import { Search, SlidersHorizontal, RotateCcw } from 'lucide-react'
import { api, app, useStudio } from './studio'
import { jump } from './TextEditor'
import { BatchRows } from './BatchRows'
import { ArticleReviews } from './ArticleReviews'
import type { Results } from '../shared/api'
import { article } from '../shared/model'
import {
  articleView,
  categoryOptions,
  matchingArticles,
  inCategory,
  libraryFilters,
  type Filters,
} from '../shared/library'
import { CategoryFilter } from './CategoryFilter'
import './library.css'
type Hits = Results['search']
type Issue = Results['audit']['issues'][number]
export type RowDetails = { hits: Map<string, Hits[number]>; issues: Map<string, Issue>; query: string }
export function useMatches(query: string, articles: boolean) {
  const s = useStudio()
  const [result, set] = useState<{ q: string; rows: Hits; error?: string }>()
  const q = query.trim()
  useEffect(() => {
    if (!q) return
    let active = true
    set(undefined)
    const timer = setTimeout(() => {
      const patches = s.pending
        .filter((d) => !articles || article(d.kind))
        .map(({ path, version, raw }) => ({ path, version, raw }))
      api('search', { query: q, articles, patches })
        .then((rows) => {
          if (active) set({ q, rows })
        })
        .catch(() => {
          if (active) set({ q, rows: [], error: '無法搜尋，請重新讀取檔案' })
        })
    }, 170)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [s.entries, q, articles])
  return !q ? { q, rows: [] } : result?.q === q ? result : undefined
}
export async function locate(path: string, line: number, column = 1, query = '') {
  const project = app.project
  await app.open(path)
  if (app.current?.path !== path || app.project !== project) return
  app.raw = true
  app.persist()
  requestAnimationFrame(() => {
    if (app.current?.path === path && app.project === project && app.view === 'edit')
      jump(line, column || 1, line, column ? column + query.trim().length : 1)
  })
}
export function Library() {
  const s = useStudio(),
    f = s.library
  const dirtyTabs = new Map(s.pending.map((d) => [d.id, d]))
  const articles = s.articles
    .filter(
      (e) =>
        e.kind !== 'private-page' || (s.filter === 'private-page' && !e.slug.startsWith('stickies/')),
    )
    .map((e) => articleView(e, dirtyTabs.get(e.id)))
  const series = [...new Set(articles.map((e) => e.series).filter(Boolean))].sort()
  const result = useMatches(f.query, true)
  const hits = new Map(result?.rows.map((m) => [m.path, m]))
  const [data, set] = useState<Issue[]>(),
    [failed, fail] = useState(false)
  const inspect = !!f.issue
  useEffect(() => {
    if (!inspect) return
    let active = true
    set(undefined)
    fail(false)
    api('audit', null)
      .then((r) => {
        if (active) set(r.issues)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [inspect, s.entries])
  const issues = new Map<string, Issue>()
  for (const i of data || [])
    if (f.issue && (f.issue === 'all' || i.category === f.issue) && !issues.has(i.path))
      issues.set(i.path, i)
  const matches = matchingArticles(articles, { ...f, category: '' }, s.filter, {
    hits,
    issues,
    pins: s.prefs.pins,
    recent: s.prefs.recent,
    dirty: new Set(s.pending.map((d) => d.id)),
  })
  const items = f.category ? matches.filter((e) => inCategory(e, f.category)) : matches
  const change = (v: Partial<Filters>) => {
    Object.assign(f, v)
    s.update()
  }
  const advanced = !!(f.path || f.from || f.until || f.issue || f.series || f.group || f.sort !== 'new')
  const pending = !result || (inspect && !data && !failed)
  const error =
    result?.error ||
    (inspect && failed
      ? '無法檢查引用，請重新讀取檔案'
      : f.from && f.until && f.from > f.until
        ? '開始日期晚於結束日期'
        : '')
  const options = categoryOptions(articles)
  const order = s.prefs.categoryOrder || []
  if (order.length)
    options.sort(
      (a, b) =>
        (order.indexOf(a) < 0 ? Infinity : order.indexOf(a)) -
        (order.indexOf(b) < 0 ? Infinity : order.indexOf(b)),
    )
  const filters = (
    <div className="filtersTogether">
      <div className="libTop">
        <label className="libQuery">
          <Search size={16} />
          <input
            id="search"
            type="search"
            aria-label="搜尋文章"
            placeholder="標題、內文、分類、路徑或系列"
            value={f.query}
            onChange={(e) => change({ query: e.target.value })}
          />
        </label>
        <select
          aria-label="文章狀態"
          value={s.filter}
          onChange={(e) => s.go('list', e.target.value, s.batchMode)}
        >
          <option value="all">所有狀態</option>
          <option value="post">已發布</option>
          <option value="draft">草稿</option>

          <option value="private-page">獨立上鎖頁</option>
          <option value="hidden">設定為隱藏</option>
        </select>
        <CategoryFilter
          clearable
          options={options}
          matches={matches}
          pending={pending}
          value={f.category}
          choose={(category) => change({ category })}
        />
        <button
          aria-expanded={f.more}
          className={f.more || advanced ? 'active' : ''}
          onClick={() => change({ more: !f.more })}
        >
          <SlidersHorizontal />
          篩選{advanced ? '中' : ''}
        </button>
      </div>
      {f.more && (
        <div className="box libFilters">
          <label>
            路徑
            <input
              placeholder="例如 2026-07"
              value={f.path}
              onChange={(e) => change({ path: e.target.value })}
            />
          </label>
          <label>
            系列
            <select
              aria-label="系列"
              value={f.series}
              onChange={(e) => change({ series: e.target.value })}
            >
              <option value="">所有系列</option>
              {f.series && !series.includes(f.series) && <option>{f.series}</option>}
              {series.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            文章檢查
            <select
              aria-label="文章檢查"
              value={f.issue}
              onChange={(e) => change({ issue: e.target.value })}
            >
              <option value="">不限</option>
              <option value="missing-image">缺少圖片</option>
              <option value="broken-link">站內斷鏈</option>
              <option value="all">所有問題</option>
            </select>
          </label>
          <label>
            發布日起
            <input type="date" value={f.from} onChange={(e) => change({ from: e.target.value })} />
          </label>
          <label>
            發布日止
            <input type="date" value={f.until} onChange={(e) => change({ until: e.target.value })} />
          </label>
          <label>
            排序
            <select aria-label="排序" value={f.sort} onChange={(e) => change({ sort: e.target.value })}>
              <option value="new">新到舊</option>
              <option value="old">舊到新</option>
              <option value="title">依標題</option>
              <option value="recent">最近開啟優先</option>
            </select>
          </label>
        </div>
      )}
      <div className="libGroups">
        {[
          ['', '全部'],
          ['pins', '已釘選'],
          ['recent', '最近開啟'],
          ['pending', '未儲存'],
        ].map(([id, name]) => (
          <button
            key={id}
            aria-pressed={f.group === id}
            className={f.group === id ? 'active' : ''}
            onClick={() =>
              change({
                group: id,
                sort: id === 'recent' ? 'recent' : f.sort === 'recent' ? 'new' : f.sort,
              })
            }
          >
            {tr(name)}
          </button>
        ))}
        {f.group === 'recent' && s.prefs.recent.length > 0 && (
          <button onClick={() => s.forgetRecent()}>清空最近開啟</button>
        )}
        {!s.batchMode && <ArticleReviews />}
        <div className="grow" />
        <small role="status">
          {error ? '' : pending ? '正在查找…' : items.length + ' / ' + articles.length + ' 篇'}
        </small>
        <button
          onClick={() => {
            s.library = libraryFilters()
            s.go('list', 'all', s.batchMode)
          }}
          title="清除篩選"
        >
          <RotateCcw size={15} />
          清除
        </button>
      </div>
      {f.query && (
        <p className="mut">含未存稿，每篇顯示第一處內文符合的位置。含上鎖原稿，排除密碼表。</p>
      )}
      {inspect && (
        <p className="mut">
          檢查已儲存的本機圖片及文章引用，外部來源可到「發布前檢查」手動核對。
          {s.pending.length ? '有未儲存內容，行號可能已變動。' : ''}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
  return (
    <div className="articleLibrary">
      {!s.batchMode && filters}
      <div hidden={!s.batchMode && (pending || !!error)}>
        <BatchRows
          filters={s.batchMode ? filters : undefined}
          key={JSON.stringify([s.batchMode, s.trashTarget])}
          items={items}
          details={{ hits, issues, query: f.query }}
        />
      </div>
    </div>
  )
}
