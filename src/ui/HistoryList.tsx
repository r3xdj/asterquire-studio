import { tr } from './i18n'
import { askStudio } from './Confirm'
import { expiredSaves } from '../shared/retention'
import { Retention } from './Retention'
import { useEffect, useState } from 'react'
import { api, useStudio } from './studio'
import { article, locked } from '../shared/model'
import type { Results } from '../shared/api'
import { Comparison } from './Sheets'
import { useMemory } from './Desk'
type Operation = Results['history'][number]

function Preview({
  entry,
  path,
  reload,
  focused = false,
}: {
  focused?: boolean
  entry: Operation
  path: string
  reload: () => Promise<void>
}) {
  const s = useStudio()
  const [snapshot, set] = useState<{ raw: string; disk?: string; version?: string }>()
  const [slug, name] = useState('')
  const [error, fail] = useState('')
  const [plan, review] = useState<Results['draftCopy']>()
  const [open, expand] = useState(focused)
  const [compare, compareTo] = useState(focused)
  const liveDoc = s.tabs.find((t) => t.path === path)
  const [busy, wait] = useState(false)
  const current = s.entries.find((e) => e.path === path)
  const version = current?.version
  const id = entry.id
  useEffect(() => {
    if (!open) return
    let valid = true
    set(undefined)
    review(undefined)
    fail('')
    void Promise.all([api('previous', { id, path }), version ? api('read', path) : undefined])
      .then(([raw, disk]) => {
        if (valid) set({ raw, disk: disk?.raw, version: disk?.version })
      })
      .catch((e) => {
        if (valid) fail(e.message)
      })
    return () => {
      valid = false
    }
  }, [id, path, open, version])
  async function run(action: () => Promise<void>) {
    wait(true)
    fail('')
    try {
      await action()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function load() {
    if (!snapshot || !current) return
    if (!(await askStudio('將此版本載入編輯器，確認後再手動儲存。繼續？', 'restore'))) return
    const disk = await api('read', path)
    if (disk.version !== snapshot.version || disk.id !== current.id)
      throw Error('磁碟已改變，請重新展開預覽')
    await s.open(path)
    const doc = s.current
    if (
      !doc ||
      doc.path !== path ||
      doc.version !== disk.version ||
      s.pending.includes(doc) ||
      s.conflict.has(doc.id)
    )
      throw Error('請先處理這個分頁的變更')
    s.raw = true
    s.change(snapshot.raw)
    s.holdAutowrite(doc.id)
    await s.flush()
    s.notice('已載入副本，尚未寫入磁碟')
  }
  async function draft(confirm?: string) {
    const result = await api('draftCopy', { id, path, slug, confirm })
    if (!confirm) {
      review(result)
      return
    }
    await s.refresh()
    await s.open(result.name)
    s.notice('已建立獨立草稿副本')
  }
  return (
    <details open={open} onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        {entry.copy ? '查看副本' : '預覽變更前版本'} · {path}
      </summary>
      {open && (
        <div className="snapshotView">
          {error && <p role="alert">{error}</p>}
          {snapshot ? (
            <>
              {snapshot.disk !== undefined && (
                <div className="row wrap versionRail">
                  <button aria-pressed={!compare} onClick={() => compareTo(false)}>
                    當時原文
                  </button>
                  <button aria-pressed={compare} onClick={() => compareTo(true)}>
                    與目前版本比較
                  </button>
                  {compare && (
                    <small>
                      選取的版本 →{' '}
                      {liveDoc && s.pending.includes(liveDoc) ? '未儲存的編輯版' : '磁碟版'}
                    </small>
                  )}
                </div>
              )}
              {compare && snapshot.disk !== undefined ? (
                <Comparison
                  before={snapshot.raw}
                  after={liveDoc && s.pending.includes(liveDoc) ? liveDoc.raw : snapshot.disk}
                />
              ) : (
                <pre>{snapshot.raw}</pre>
              )}
              <div className="row wrap">
                {!entry.copy && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await api('keepCopy', { path, raw: snapshot.raw })
                        await reload()
                        s.notice('已存到版本紀錄的「本機副本」')
                      })
                    }
                  >
                    保留為本機副本
                  </button>
                )}
                {current && (
                  <button
                    disabled={
                      busy || s.pending.some((e) => e.path === path) || snapshot.disk === snapshot.raw
                    }
                    onClick={() => run(load)}
                  >
                    載入為未存稿
                  </button>
                )}
              </div>
              {current && article(current.kind) && !locked(current.kind) && (
                <>
                  <p>另存新草稿會沿用目前單篇素材，移除日期與系列篇序，保留正文與創作日。</p>
                  <div className="row wrap">
                    <input
                      aria-label="副本網址代稱"
                      placeholder={current.slug + '-copy'}
                      value={slug}
                      onChange={(e) => {
                        name(e.target.value)
                        review(undefined)
                      }}
                      disabled={busy}
                    />
                    <button disabled={busy || !slug} onClick={() => run(() => draft())}>
                      預覽草稿副本
                    </button>
                  </div>
                  {plan && (
                    <>
                      <p>
                        {plan.name} · {plan.assets.length} 個素材
                      </p>
                      <small>{plan.assets.join('、')}</small>
                      <Comparison before={snapshot.raw} after={plan.raw} />
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => run(() => draft(plan.token))}
                      >
                        確認建立草稿副本
                      </button>
                    </>
                  )}
                </>
              )}
            </>
          ) : (
            !error && <small>正在讀取…</small>
          )}
        </div>
      )}
    </details>
  )
}

export function HistoryList() {
  const s = useStudio()
  const [items, set] = useState<Operation[]>([])
  const [mode, filter] = useMemory(
    'history-' + s.filter,
    s.filter === 'current' && s.current ? '本篇歷程' : '全部操作',
  )
  const [types, setTypes] = useMemory<string[]>('history-types:' + s.filter, [])
  const [selected, select] = useMemory('history-selection', '')
  const tones: Record<string, string> = {
    自動儲存: '#7c99ea',
    本機副本: '#bb91e8',
    回收桶: '#ec738a',
    移動與改名: '#df9a50',
    圖片與素材: '#43b6aa',
    設定與資料: '#ad93fb',
    儲存與編輯: '#53b37e',
  }
  const kind = (t: Operation) =>
    t.copy
      ? '本機副本'
      : /^自動儲存/.test(t.label)
        ? '自動儲存'
        : /回收|刪除/.test(t.label)
          ? '回收桶'
          : /移動|改名|發表|發布|移轉/.test(t.label)
            ? '移動與改名'
            : /素材|圖片|圖檔/.test(t.label)
              ? '圖片與素材'
              : /設定|資料|書目|文庫/.test(t.label)
                ? '設定與資料'
                : '儲存與編輯'
  const path = s.current?.path
  const [query, search] = useMemory('history-query:' + s.filter, '')
  const [limit, more] = useState(40)
  const refresh = async () => set(await api('history', null))
  useEffect(() => {
    if (s.editable) void refresh().catch(s.notice)
  }, [s.project, s.autoResult.time])
  const days = s.prefs.retention
  const expired = expiredSaves(items, days)
  useEffect(() => {
    if (!days && mode === '已到期') filter('全部操作')
  }, [days, mode])
  const list = items.filter((t) => {
    if (mode === '已到期' && !expired.has(t.id)) return false
    if (mode === '本篇歷程' && (!path || !t.previews.includes(path))) return false
    if (types.length && !types.includes(kind(t))) return false
    const q = query.trim().toLowerCase()
    return [t.label, ...t.paths].some((v) => v.toLowerCase().includes(q))
  })
  const active = list.find((t) => t.id === selected) || list[0]
  const timeline = mode === '本篇歷程' && s.current
  return (
    <div className="versionCards">
      {!timeline && s.editable && <Retention items={items} reload={refresh} count={expired.size} />}
      <div className="row wrap">
        {[...(s.current ? ['本篇歷程'] : []), '全部操作', ...(days ? ['已到期'] : [])].map((label) => (
          <button
            key={label}
            className={mode === label && !(label === '全部操作' && types.length) ? 'active' : ''}
            onClick={() => {
              filter(label)
              if (label === '全部操作') setTypes([])
              more(40)
            }}
          >
            {tr(label)}
          </button>
        ))}
        <button
          type="button"
          className="clearHistoryTypes"
          disabled={!types.length}
          onClick={() => setTypes([])}
        >
          清除類型 ({types.length})
        </button>
        {Object.entries(tones).map(([name, color]) => (
          <button
            type="button"
            key={name}
            style={{ borderLeft: '3px solid ' + color }}
            aria-pressed={types.includes(name)}
            className={types.includes(name) ? 'active' : ''}
            onClick={() => {
              if (mode === '已到期' && name !== '自動儲存') filter('全部操作')
              setTypes(types.includes(name) ? types.filter((x) => x !== name) : [...types, name])
              more(40)
            }}
          >
            {tr(name)}
          </button>
        ))}
        <input
          type="search"
          placeholder="搜尋操作或路徑"
          aria-label="搜尋版本紀錄"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            more(40)
          }}
        />
      </div>
      {timeline ? (
        <section className="versionTimeline">
          <div className="row wrap">
            <h3 className="grow">{timeline.title}</h3>
            <button onClick={() => s.go('edit')}>回編輯器</button>
          </div>
          <div className="timelineGrid">
            <div className="versionRail" aria-label="依時間選取版本">
              {list.slice(0, limit).map((t) => (
                <button key={t.id} aria-pressed={active?.id === t.id} onClick={() => select(t.id)}>
                  <time>{new Date(t.time).toLocaleString('zh-TW', { hour12: false })}</time>
                  <small style={{ borderLeft: '3px solid ' + tones[kind(t)], paddingLeft: 6 }}>
                    {t.copy ? t.label : t.label + ' 前'}
                  </small>
                </button>
              ))}
              {list.length > limit && <button onClick={() => more(limit + 40)}>更早的版本</button>}
              {!active && <p className="mut">尚無可比較的舊版本。儲存修改後會在此保留變更前的原稿。</p>}
            </div>
            <div>
              {active && (
                <Preview focused key={active.id} entry={active} path={timeline.path} reload={refresh} />
              )}
            </div>
          </div>
        </section>
      ) : (
        <>
          <p className="mut">
            {list.length} 筆 · 回復會還原整筆交易。只想找回一份文件時，可展開預覽並保留本機副本。
          </p>
          {s.project?.buffers
            .filter((p) => !s.entries.some((e) => e.path === p.path))
            .map((p) => (
              <section key={p.path} className="box">
                <h3>找回未儲存原稿 · {p.path}</h3>
                <details>
                  <summary>查看本機未存內容</summary>
                  <pre>{p.raw}</pre>
                </details>
                <button
                  disabled={!!s.pending.length}
                  onClick={async () => {
                    if (!(await askStudio('將在原位置重新建立原稿，確認？', 'restore'))) return
                    const result = await api('recoverBuffer', p.path)
                    await s.refresh()
                    await s.open(result.path)
                  }}
                >
                  復原檔案
                </button>
              </section>
            ))}

          {list.slice(0, limit).map((t) => (
            <div key={t.id} className="box">
              <div className="row wrap">
                <div className="grow">
                  <strong style={{ borderLeft: '4px solid ' + tones[kind(t)], paddingLeft: 10 }}>
                    {t.label}
                  </strong>
                  {expired.has(t.id) && <span className="expiredTag">已到期</span>}
                  <small>
                    {new Date(t.time).toLocaleString('zh-TW', { hour12: false })} · {t.paths.join('、')}
                  </small>
                </div>
                {!t.copy && (
                  <button
                    disabled={!!s.pending.length}
                    onClick={async () => {
                      if (
                        !(await askStudio(
                          '將整筆操作回復到變更前，包含同筆修改的素材與資料。確定？',
                          'restore',
                        ))
                      )
                        return
                      await api('restore', t.id)
                      await s.refresh()
                      await refresh()
                    }}
                  >
                    回復這次操作
                  </button>
                )}
              </div>
              {t.previews.map((path) => (
                <Preview entry={t} key={path} path={path} reload={refresh} />
              ))}
            </div>
          ))}
          {list.length > limit && <button onClick={() => more(limit + 40)}>顯示更多紀錄</button>}
          {!list.length && <p className="mut">這裡尚無符合的紀錄。</p>}
        </>
      )}
    </div>
  )
}
