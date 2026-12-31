import { useState, useEffect } from 'react'
import { Folder, FileCode, Search, ChevronRight, History, ScanLine, Square } from 'lucide-react'
import { api, app, useStudio } from './studio'
import type { Results } from '../shared/api'
import { jump } from './TextEditor'
import './sources.css'

async function goto(path: string, line = 1, column = 1, endLine = line, endCol = column) {
  const project = app.project
  await app.open(path)
  requestAnimationFrame(() => {
    if (project === app.project && app.current?.path === path && app.view === 'edit')
      jump(line, column, endLine, endCol)
  })
}
function Tree({ paths, prefix = '', filter }: { paths: string[]; prefix?: string; filter: string }) {
  const s = useStudio()
  const dirs = new Map<string, string[]>()
  const leaves: string[] = []
  for (const p of paths) {
    const dir = p.slice(prefix.length).split('/')
    if (dir.length === 1) leaves.push(p)
    else {
      if (!dirs.has(dir[0])) dirs.set(dir[0], [])
      dirs.get(dir[0])!.push(p)
    }
  }
  return (
    <div className="srcTree">
      {[...dirs].map(([name, items]) => {
        const key = prefix + name + '/'
        const expanded = !!filter || s.source.expanded.has(key)
        return (
          <div key={key}>
            <button
              aria-expanded={expanded}
              onClick={() => {
                if (expanded) s.source.expanded.delete(key)
                else s.source.expanded.add(key)
                s.update()
              }}
            >
              <ChevronRight size={13} />
              <Folder size={15} />
              {name}
              <small>{items.length}</small>
            </button>
            {expanded && <Tree paths={items} prefix={key} filter={filter} />}
          </div>
        )
      })}
      {leaves.map((p) => (
        <button
          key={p}
          title={p}
          className={s.current?.path === p ? 'active' : ''}
          onClick={() => s.open(p)}
        >
          <FileCode size={15} />
          {p.slice(prefix.length)}
          {s.pending.some((doc) => doc.path === p) && <b>●</b>}
        </button>
      ))}
    </div>
  )
}
export function SourceSpace() {
  const s = useStudio()
  const model = s.source
  const entries = s.entries.filter((e) => e.kind === 'code')
  const dirty = s.pending.filter((d) => d.kind === 'code')
  const recent = s.prefs.recent
    .map((id) => entries.find((e) => e.id === id))
    .filter((e) => e && !dirty.some((d) => d.id === e.id))
    .slice(0, 5)
  const paths = entries
    .map((e) => e.path)
    .filter((p) => p.toLowerCase().includes(model.filter.trim().toLowerCase()))
    .sort()
  const [matches, set] = useState<Results['search']>()
  const stamp =
    JSON.stringify(entries.map((e) => [e.path, e.version])) +
    JSON.stringify(dirty.map((d) => d.path)) +
    model.revision
  const q = model.query.trim()
  useEffect(() => {
    set(undefined)
    if (!q) return
    let cancelled = false
    const timer = setTimeout(() => {
      api('sourceSearch', { query: q, patches: s.sourcePatches() })
        .then((result) => {
          if (!cancelled) set(result)
        })
        .catch(s.notice)
    }, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [q, stamp])
  async function check() {
    if (model.busy) return api('cancelDiagnostics', null)
    model.busy = true
    model.report = undefined
    s.update()
    try {
      model.report = await api('diagnose', s.sourcePatches())
      model.stamp = stamp
    } finally {
      model.busy = false
      s.update()
    }
  }
  const report = model.report
  const stale = model.stamp !== stamp
  return (
    <div className="srcGrid">
      <section className="box">
        <div className="row">
          <b className="grow">專案檔案 · {entries.length}</b>
          <button
            onClick={() => {
              model.expanded.clear()
              model.filter = ''
              s.update()
            }}
          >
            收合
          </button>
        </div>
        <input
          placeholder="篩選檔名或路徑"
          value={model.filter}
          onChange={(e) => {
            model.filter = e.target.value
            s.update()
          }}
        />
        <Tree paths={paths} filter={model.filter.trim()} />
        {!paths.length && <p className="mut">沒有符合的檔案</p>}
      </section>
      <div>
        <section className="box">
          <div className="row">
            <Search size={17} />
            <b className="grow">跨檔搜尋</b>
            <small>含未儲存原始碼</small>
          </div>
          <input
            placeholder="搜尋程式碼和文字"
            value={model.query}
            onChange={(e) => {
              model.query = e.target.value
              s.update()
            }}
          />
          {q ? (
            <div className="srcResults">
              <small>
                {matches
                  ? matches.length === 250
                    ? '前 250 筆'
                    : matches.length + ' 筆結果'
                  : '搜尋中…'}
              </small>
              {matches?.map((m) => (
                <button key={m.path + m.line} onClick={() => goto(m.path, m.line)}>
                  <small>
                    {m.path} · {m.line}
                  </small>
                  <code>{m.excerpt.trim().slice(0, 180)}</code>
                </button>
              ))}
            </div>
          ) : (
            <small>Ctrl + P 快速開啟　·　Ctrl + Alt + G 跳至行列</small>
          )}
        </section>
        <section className="box">
          <div className="row">
            <ScanLine size={18} />
            <b className="grow">Astro 語意檢查</b>
            <button disabled={!s.editable} className="primary" onClick={check}>
              {model.busy ? (
                <>
                  <Square size={12} />
                  取消檢查
                </>
              ) : report ? (
                '重新檢查'
              ) : (
                '開始檢查'
              )}
            </button>
          </div>
          <p className="mut">
            {model.busy
              ? '正在檢查副本，你可以繼續編輯…'
              : !s.editable
                ? '信任專案後可使用本機檢查。'
                : '使用本機 Node 和官方 Astro 語言工具，包含未存的程式碼。略過文章及靜態網頁包。'}
          </p>
          {report && (
            <div className="srcResults">
              <small>
                已檢查 {report.checked} 份　·　{report.total} 項診斷{' '}
                {report.total > 500 ? '（前 500 項）' : ''}
                {report.generated ? '　·　暫用設定' : ''}
              </small>
              {stale && <p role="status">內容已變更，請重新檢查。</p>}
              {report.issues.map((m, i) => (
                <button
                  key={i}
                  disabled={stale}
                  onClick={() => goto(m.path, m.line, m.column, m.lastLine, m.lastColumn)}
                >
                  <small>
                    <b data-level={m.level}>
                      {['', '錯誤', '警告', '提示'][m.level]} {m.code}
                    </b>
                    　{m.path}:{m.line}:{m.column}
                  </small>
                  <span>{m.message}</span>
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="box">
          <div className="row">
            <History size={17} />
            <b>未儲存與最近開啟</b>
          </div>
          {!dirty.length && !recent.length && (
            <p className="mut">從左側開啟檔案，之後可在這裡接續編輯。</p>
          )}
          {[...dirty, ...recent].map(
            (d) =>
              d && (
                <button className="srcRecent" key={d.id} onClick={() => s.open(d.path)}>
                  {dirty.some((f) => f.id === d.id) ? '● ' : ''}
                  {d.path}
                </button>
              ),
          )}
        </section>
      </div>
    </div>
  )
}
