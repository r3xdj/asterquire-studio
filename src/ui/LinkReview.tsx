import { tr } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { useMemory } from './Desk'
import { api, useStudio } from './studio'
import type { Results } from '../shared/api'
import './link-checks.css'

type Target = Results['linkTargets'][number]
type Status = Results['checkLink'] & { time?: string }
const labels = { ok: '有回應', broken: '疑似失效', check: '需確認', skip: '已略過', idle: '未檢查' }
export function LinkReview({ open }: { open: (path: string, line: number) => Promise<void> }) {
  const s = useStudio()
  const [targets, set] = useState<Target[]>([])
  const [confidential, reveal] = useState(false)
  const [expanded, toggle] = useMemory('review-external', false)
  const [filter, select] = useMemory('review-outcome', '')
  const [kind, show] = useMemory('review-kind', '')
  const [query, search] = useMemory('review-query', '')
  const [limit, more] = useMemory('review-limit', 25)
  const [selected, mark] = useState(new Set<string>())
  const [stats, update] = useState<Record<string, Status>>(
    () => (s.pageState.get('linkResults') as Record<string, Status>) || {},
  )
  const [progress, advance] = useState('')
  const [error, warn] = useState('')
  const running = useRef(false)
  const generation = useRef(0)
  useEffect(() => {
    let live = true
    void api('linkTargets', confidential)
      .then((rows) => {
        if (live) {
          set(rows)
          mark(new Set())
        }
      })
      .catch((e) => {
        if (live) warn(e.message)
      })
    return () => {
      live = false
      generation.current++
      if (running.current) {
        running.current = false
        void api('cancelLinks', null).catch(() => {})
      }
    }
  }, [confidential])
  const current = (target: Target): Status | undefined =>
    target.reason ? { state: 'skip', message: target.reason } : stats[target.id]
  const titles = new Map(s.entries.map((e) => [e.path, e.title]))
  const match = query.trim().toLowerCase()
  const rows = targets.filter(
    (t) =>
      (kind === '' || (kind === 'img') === t.image) &&
      (!match ||
        [t.host, ...t.uses.flatMap((r) => [r.path, titles.get(r.path) || ''])].some((txt) =>
          txt.toLowerCase().includes(match),
        )),
  )
  const state = (t: Target) => current(t)?.state || 'idle'
  const order = { broken: 0, check: 1, idle: 2, skip: 3, ok: 4 }
  const visible = rows
    .filter((t) => !filter || state(t) === filter)
    .sort((a, b) => order[state(a)] - order[state(b)] || a.host.localeCompare(b.host))
  const allowed = visible.filter((t) => !t.reason)
  const chosen = allowed.filter((t) => selected.has(t.id))
  const hosts = new Set(chosen.map((t) => t.host))
  const busy = !!progress
  const stop = async () => {
    generation.current++
    running.current = false
    try {
      await api('cancelLinks', null)
    } finally {
      advance('')
    }
  }
  async function run(list: Target[]) {
    if (!list.length || running.current) return
    const token = ++generation.current
    running.current = true
    warn('')
    let n = 0
    const worker = async () => {
      while (token === generation.current && n < list.length) {
        const t = list[n++]
        advance('檢查中 ' + n + ' / ' + list.length)
        try {
          const result = await api('checkLink', t.id)
          if (token !== generation.current) return
          const record = { ...result, time: new Date().toLocaleTimeString('zh-TW', { hour12: false }) }
          update((prev) => ({ ...prev, [t.id]: record }))
        } catch (e) {
          if (token === generation.current) {
            warn((e as Error).message)
            n = list.length
          }
        }
      }
    }
    await Promise.all([worker(), worker()])
    if (token === generation.current) {
      running.current = false
      advance('')
      mark(new Set())
    }
  }
  useEffect(() => {
    s.pageState.set('linkResults', stats)
  }, [stats])
  function reset() {
    mark(new Set())
    more(25)
  }
  return (
    <details
      className="externalQA box"
      open={expanded}
      onToggle={(e) => {
        toggle(e.currentTarget.open)
        if (!e.currentTarget.open && running.current) void stop()
      }}
    >
      <summary>
        外部圖片與網址 · {targets.length} 項　{targets.filter((t) => state(t) === 'broken').length}{' '}
        疑似失效　{targets.filter((t) => state(t) === 'check').length} 需確認
      </summary>
      <p className="mut">
        先選擇要連線的來源。只送 HTTPS
        HEAD，收到標頭就關閉，不跟隨轉址、不下載、不開啟網頁。對方仍會收到 IP
        和網址參數。回應正常不保證內容正確或安全。
      </p>
      <div className="externalInputs">
        <input
          type="search"
          aria-label="搜尋外部來源"
          placeholder="網域、文章或檔案"
          value={query}
          disabled={busy}
          onChange={(e) => {
            search(e.target.value)
            reset()
          }}
        />
        <select
          aria-label="外部來源類型"
          disabled={busy}
          value={kind}
          onChange={(e) => {
            show(e.target.value)
            reset()
          }}
        >
          <option value="">圖片和連結</option>
          <option value="img">圖片</option>
          <option value="link">連結</option>
        </select>
        <label>
          <input
            type="checkbox"
            disabled={busy}
            checked={confidential}
            onChange={(e) => {
              reveal(e.target.checked)
              reset()
            }}
          />
          包含上鎖原稿的網域
        </label>
      </div>
      <div className="row wrap reviewFilters">
        {['', ...Object.keys(labels)].map((key) => (
          <button
            key={key}
            aria-pressed={filter === key}
            disabled={busy}
            onClick={() => {
              select(key)
              reset()
            }}
          >
            {labels[key as keyof typeof labels] || '全部'} ·{' '}
            {key ? rows.filter((t) => state(t) === key).length : rows.length}
          </button>
        ))}
      </div>
      <div className="row wrap">
        <button
          disabled={busy || !allowed.length}
          onClick={() =>
            mark(new Set(chosen.length === allowed.length ? [] : allowed.map((t) => t.id)))
          }
        >
          {chosen.length && chosen.length === allowed.length ? '取消全選' : '選取篩選結果'} ·{' '}
          {allowed.length}
        </button>
        {busy ? (
          <button onClick={() => void stop()}>停止 · {progress}</button>
        ) : (
          <button
            className="primary"
            disabled={!chosen.length || !s.editable}
            onClick={() => void run(chosen)}
          >
            檢查所選 · {chosen.length}
          </button>
        )}
        {selected.size > 0 && (
          <button disabled={busy} onClick={() => mark(new Set())}>
            清除選取
          </button>
        )}
      </div>
      {!!hosts.size && (
        <p className="destinations">
          將連線至 {hosts.size} 個網域　{[...hosts].join('、')}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!visible.length && <p className="mut">目前沒有符合的外部來源。</p>}
      {visible.slice(0, limit).map((t) => (
        <div key={t.id} className="externalRow" data-state={state(t)}>
          <label>
            <input
              type="checkbox"
              aria-label={'選取 ' + t.host}
              disabled={!!t.reason || busy}
              checked={selected.has(t.id)}
              onChange={(e) => {
                const next = new Set(selected)
                if (e.target.checked) next.add(t.id)
                else next.delete(t.id)
                mark(next)
              }}
            />
            <span>
              <strong>{t.host}</strong>
              <small>
                {t.image ? '圖片' : '連結'}
                {t.private ? ' · 上鎖' : ''}
                {t.query ? ' · 含查詢參數' : ''}
              </small>
            </span>
          </label>
          <span>
            <b>{tr(labels[state(t)])}</b>
            <small>
              {current(t)?.message} {current(t)?.time}
            </small>
          </span>
          <div>
            {t.uses.map((r) => (
              <button
                disabled={busy}
                onClick={() => open(r.path, r.line)}
                title={r.path}
                key={r.path + ':' + r.line}
              >
                {titles.get(r.path) || r.path} · L{r.line} ↗
              </button>
            ))}
          </div>
        </div>
      ))}
      {visible.length > limit && (
        <button onClick={() => more(limit + 40)}>顯示更多 · 還有 {visible.length - limit} 項</button>
      )}
      <p className="mut">
        重複網址合併檢查。僅保留本次工作階段的結果，可重新勾選複查。外站回應不會阻擋建置。
      </p>
    </details>
  )
}
