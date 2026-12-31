import { ChevronUp, ChevronDown, ChevronsUp, ChevronsDown } from 'lucide-react'
import './search-context.css'
import { askStudio } from './Confirm'
import { useEffect, useState } from 'react'
import type { Patch } from '../shared/model'
import { locked } from '../shared/model'
import { api, useStudio } from './studio'
import { locate } from './Library'
import { useMemory } from './Desk'
import type { Results } from '../shared/api'

function markMatches(line: string, needle: string, exact: boolean) {
  if (!needle) return line
  const input = exact ? line : line.toLowerCase()
  const target = exact ? needle : needle.toLowerCase()
  const content = []
  let from = 0
  for (
    let at = input.indexOf(target);
    at >= 0 && content.length < 100;
    at = input.indexOf(target, from)
  ) {
    content.push(line.slice(from, at), <mark key={at}>{line.slice(at, at + needle.length)}</mark>)
    from = at + needle.length
  }
  return (
    <>
      {content}
      {line.slice(from)}
    </>
  )
}
export function SearchResults({ query, results }: { query: string; results: Results['search'] }) {
  const s = useStudio()
  const [replace, edit] = useState(false),
    [replacement, type] = useState(''),
    [selected, pick] = useState<number[]>([])
  const [includeCode, toggle] = useState(false),
    [working, busy] = useState(false)
  // Preserve only the open positions for the most recent search, never snippets.
  const [memory, remember] = useMemory('full-search-open', { query: '', lines: [] as string[] })
  const expanded = memory.query === query ? memory.lines : []
  const expand = (lines: string[]) => remember({ query, lines })
  useEffect(() => {
    pick([])
  }, [results])
  const needle = query.trim()
  const matches = results
    .map((r, i) => ({
      ...r,
      i,
      key: r.path + '#' + r.line,
      e: s.entries.find((e) => e.path === r.path),
    }))
    .filter(
      (r) =>
        r.e &&
        (!replace || (!r.long && (includeCode || r.e.kind !== 'code') && r.excerpt.includes(needle))),
    )
  const canExpand = (r: Results['search'][number]) =>
    !!r.context?.length || (!replace && r.excerpt.length > 170)
  const expandable = matches.filter(canExpand)
  const allOpen = expandable.every((r) => expanded.includes(r.key))
  const chosen = matches.filter((r) => selected.includes(r.i))
  async function apply() {
    if (!chosen.length || !needle || s.pending.length || working || needle === replacement) return
    busy(true)
    try {
      const files: Patch[] = []
      for (const path of new Set(chosen.map((r) => r.path))) {
        const d = await api('read', path)
        if (d.version !== s.entries.find((e) => e.path === path)?.version)
          throw Error('檔案已變更，請重新搜尋')
        const lines = d.raw.split('\n')
        for (const m of chosen.filter((r) => r.path === path)) {
          const old = lines[m.line - 1]
          if (!old?.includes(needle) || old.replace(/\r$/, '') !== m.excerpt)
            throw Error('比對結果失效，請重新搜尋')
          lines[m.line - 1] = old.split(needle).join(replacement)
        }
        files.push({ path, version: d.version, raw: lines.join('\n') })
      }
      if (
        !(await askStudio(
          '將直接寫入 ' +
            files.length +
            ' 份文件中勾選的 ' +
            chosen.length +
            ' 行，可從版本紀錄整批還原。繼續？',
          'replace',
        ))
      )
        return
      await api('save', files)
      await s.refresh()
      s.notice('已完成跨檔取代 · ' + files.length + ' 份文件')
    } finally {
      busy(false)
    }
  }
  return (
    <>
      {s.editable && (
        <div className="row">
          <button
            onClick={() => {
              edit(!replace)
              pick([])
            }}
          >
            {replace ? '返回搜尋' : '跨檔取代'}
          </button>
          {replace && (
            <>
              <input
                className="grow"
                placeholder="取代為（留空刪除）"
                value={replacement}
                onChange={(e) => {
                  type(e.target.value)
                  pick([])
                }}
              />
              <label className="row">
                <input
                  type="checkbox"
                  checked={includeCode}
                  onChange={(e) => {
                    toggle(e.target.checked)
                    pick([])
                  }}
                />
                含原始碼
              </label>
              <button
                disabled={working || !!s.pending.length || !chosen.length || replacement === needle}
                className="primary"
                onClick={apply}
              >
                套用 {chosen.length} 行
              </button>
            </>
          )}
        </div>
      )}
      {replace && (
        <p>
          逐行勾選。區分大小寫，取代該行全部相同文字，含上鎖原稿，略過超過 1,000 字元的長行。
          {s.pending.length ? '請先儲存全部未存稿。' : ''}
        </p>
      )}
      {results.length >= 250 && <p>只列前 250 筆，請縮小搜尋範圍。</p>}
      {matches.length > 0 && (
        <div className="contextTools">
          <span>
            {matches.length} 筆相符 · {new Set(matches.map((r) => r.path)).size} 份文件
          </span>
          {expandable.length > 0 && (
            <button type="button" onClick={() => expand(allOpen ? [] : expandable.map((r) => r.key))}>
              {allOpen ? <ChevronsUp /> : <ChevronsDown />}
              {allOpen ? '收合所有前後文' : '展開所有前後文'}
            </button>
          )}
        </div>
      )}
      {matches.map((r) => {
        const open = expanded.includes(r.key)
        const context = r.context ?? []
        const clipped = !replace && !open && r.excerpt.length > 170
        const pos = Math.max(0, r.excerpt.toLowerCase().indexOf(needle.toLowerCase()))
        const start = clipped ? Math.max(0, pos - 56) : 0
        const end = clipped ? Math.max(start + 170, pos + needle.length + 48) : r.excerpt.length
        const line =
          (start ? '…' : '') + r.excerpt.slice(start, end) + (end < r.excerpt.length ? '…' : '')
        const rows = (side: number) =>
          open &&
          context
            .filter((v) => (v.line - r.line) * side > 0)
            .map((v) => (
              <button
                className="contextLine"
                key={v.line}
                type="button"
                title={'前往第 ' + v.line + ' 行'}
                onClick={() => locate(r.path, v.line)}
              >
                <small>{v.line}</small>
                <span>{v.text}</span>
              </button>
            ))
        return (
          <section key={r.i} className={'searchHit' + (open ? ' open' : '')}>
            <div className="contextHeading">
              {replace && (
                <input
                  type="checkbox"
                  aria-label={r.path + ' ' + r.line}
                  checked={selected.includes(r.i)}
                  onChange={(e) =>
                    pick(e.target.checked ? [...selected, r.i] : selected.filter((i) => i !== r.i))
                  }
                />
              )}
              <small title={r.path}>
                {r.e && locked(r.e.kind) ? '上鎖 · ' : ''}
                {r.path} · {r.line}
              </small>
              {canExpand(r) && (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={(open ? '收合前後文' : '展開前後文') + ' · ' + r.path + ' ' + r.line}
                  className="contextToggle"
                  onClick={() =>
                    expand(open ? expanded.filter((i) => i !== r.key) : [...expanded, r.key])
                  }
                >
                  {open ? <ChevronUp /> : <ChevronDown />}
                  {open ? '收合' : context.length || r.long ? '前後文' : '完整行'}
                </button>
              )}
            </div>
            {rows(-1)}
            <button
              className="box result grow contextLine matchLine"
              title={'前往第 ' + r.line + ' 行'}
              onClick={() => locate(r.path, r.line, r.column, needle)}
            >
              <small>{r.line}</small>
              <span>
                <span className={replace ? 'removed' : ''}>{markMatches(line, needle, replace)}</span>
                {replace && <span className="added">{r.excerpt.split(needle).join(replacement)}</span>}
              </span>
            </button>
            {rows(1)}
          </section>
        )
      })}
    </>
  )
}
