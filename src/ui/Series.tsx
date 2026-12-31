import { tr } from './i18n'
import { askStudio } from './Confirm'
import { useMemory, TreePicker } from './Desk'
import { PlanEditor, Future } from './Reservations'
import { vacant, assignNumbers } from '../shared/reservations'
import { useState, useEffect } from 'react'
import { Orbit, GripVertical, ArrowUp, ArrowDown, Unlink2, Plus, ArrowUpRight } from 'lucide-react'
import { api, useStudio, labels } from './studio'
import { locked, type Entry } from '../shared/model'
import type { Results } from '../shared/api'
import { compareChapters } from '../shared/notes'

function SeriesGroup({
  name,
  members,
  shelf,
  manage,
}: {
  name: string
  members: Entry[]
  shelf?: Results['shelf']
  manage: () => void
}) {
  const s = useStudio()
  const [expanded, expand] = useMemory('series:' + name, true)
  const [start, number] = useState(1)
  const [list, change] = useState<string[]>()
  const [query, search] = useState('')
  const [drag, hold] = useState('')
  const [busy, wait] = useState(false)
  const [report, show] = useState<Results['batch']>()
  const [issue, warn] = useState('')
  const [baseline, remember] = useState('')
  const signature = JSON.stringify([shelf?.fingerprint, members.map((m) => [m.path, m.version])])
  const stale = list && signature !== baseline
  const selected = list || members.map((m) => m.path)
  const slots = shelf?.plans.find((p) => p.name === name)?.slots || []
  const future = vacant(slots, members)
  const indices = assignNumbers(
    start,
    selected.length,
    future.map((x) => x.order),
  )
  const visible = list
    ? selected
    : [...selected, ...future].sort((a, b) => {
        const index = (v: typeof a) =>
          typeof v === 'string' ? (members.find((m) => m.path === v)?.order ?? Infinity) : v.order
        return index(a) - index(b)
      })
  const eligible = s.articles.filter((a) => !a.error && !locked(a.kind) && a.kind !== 'work')
  const byPath = new Map(eligible.map((a) => [a.path, a]))
  const dropped = members.filter((e) => !selected.includes(e.path))
  const conflicts = members.filter(
    (e, i) => e.order !== undefined && i && members[i - 1].order === e.order,
  )
  function update(next?: string[]) {
    change(next)
    show(undefined)
    warn('')
  }
  function edit() {
    number(members[0]?.order ?? 1)
    remember(signature)
    update(members.map((e) => e.path))
    search('')
  }
  function move(i: number, j: number) {
    if (i === j || i < 0 || j < 0 || j >= selected.length) return
    const next = [...selected]
    next.splice(j, 0, ...next.splice(i, 1))
    update(next)
  }
  async function apply() {
    if (!list || busy || s.pending.length || stale) return
    if (
      report &&
      !(await askStudio(tr('只調整本機的系列及篇序。解除關聯會保留文章與素材。確定套用？'), 'batch'))
    )
      return
    wait(true)
    warn('')
    try {
      const detach = dropped.map((e) => e.path)
      const result = await api('batch', {
        operation: 'series',
        values: list.length ? name : '',
        start,
        paths: list.length ? list : detach,
        detach: list.length ? detach : [],
        confirm: report?.fingerprint,
      })
      if (!report) return show(result)
      update()
      await s.refresh()
      s.notice('系列已更新 · ' + result.summary.length + ' 篇，可從版本紀錄還原')
    } catch (e) {
      show(undefined)
      warn((e as Error).message.split('Error: ').at(-1)!)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="box chapterGroup">
      <div className="row wrap">
        <Orbit size={19} />
        <h3 className="grow">
          <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
            {expanded ? '▾' : '▸'} {name}
          </button>
        </h3>
        <small>
          {members.length} 篇{future.length ? ' · 預訂 ' + future.length + ' 篇' : ''}
        </small>
        {!list && s.editable && shelf && (
          <>
            <button onClick={manage}>管理預訂</button>
            {!!members.length && (
              <button
                onClick={() => {
                  expand(true)
                  edit()
                }}
              >
                調整篇序
              </button>
            )}
            <button className="primary" onClick={() => s.newDoc('', name, undefined, future[0])}>
              {future.length ? tr('續寫第 % 篇').replace('%', String(future[0].order)) : '＋ 續寫下一篇'}
            </button>
          </>
        )}
        {list && (
          <button onClick={() => update()} disabled={busy}>
            取消調整
          </button>
        )}
      </div>
      {!!conflicts.length && (
        <p role="alert">
          篇序重複 · {[...new Set(conflicts.map((x) => x.order))].join('、')}
          。網站會再按日期與網址排列。
        </p>
      )}
      {stale && <p role="alert">系列原稿已變動，請取消調整後重新開啟。</p>}
      <fieldset hidden={!expanded} disabled={busy || !!stale}>
        {list && (
          <div className="row wrap seriesInputs">
            <label>
              起始篇序
              <input
                type="number"
                min="0"
                step="1"
                value={start}
                onChange={(e) => {
                  number(Number(e.target.value))
                  update([...list])
                }}
              />
            </label>
            <small>
              拖曳或用上下鍵按鈕調整。套用後會跳過尚未建稿的預訂篇序。
              {future.length ? '保留 ' + future.map((x) => x.order).join('、') : ''}
            </small>
          </div>
        )}
        {visible.map((file, i) => {
          if (typeof file !== 'string')
            return (
              <Future
                key={'reserved:' + file.order}
                slot={file}
                name={name}
                legacy={!shelf?.explicit.includes(name)}
              />
            )
          const e = byPath.get(file)
          if (!e)
            return (
              <p role="alert" key={file}>
                原稿已移動或無法解析 · {file}
              </p>
            )
          return (
            <div
              className={'chapterLine row' + (file === drag ? ' moving' : '')}
              key={file}
              draggable={!!list}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', e.id)
                hold(file)
              }}
              onDragOver={(event) => {
                if (drag) event.preventDefault()
              }}
              onDragEnd={() => hold('')}
              onDrop={(event) => {
                if (!drag) return
                event.preventDefault()
                move(selected.indexOf(drag), i)
                hold('')
              }}
            >
              {list && <GripVertical size={16} />}
              <span className="chapterIndex">{list ? indices[i] : (e.order ?? '—')}</span>
              <button className="grow chapterName" disabled={!!list} onClick={() => s.open(file)}>
                {e.title}
                <small>
                  {labels[e.kind]}　{e.date.slice(0, 10)}　{e.slug}
                  {e.series && e.series !== name ? ' · 來自 ' + e.series : ''}
                </small>
              </button>
              {list ? (
                <>
                  <button title="上移" disabled={!i} onClick={() => move(i, i - 1)}>
                    <ArrowUp />
                  </button>
                  <button title="下移" disabled={i === list.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown />
                  </button>
                  <button title="解除系列關聯" onClick={() => update(list.filter((p) => p !== file))}>
                    <Unlink2 />
                  </button>
                </>
              ) : (
                <button title="在星圖定位" onClick={() => s.locateOnMap(e)}>
                  <ArrowUpRight />
                </button>
              )}
            </div>
          )
        })}
        {list && (
          <>
            {dropped.map((d) => (
              <div className="row" key={d.id}>
                <small className="grow">將解除 · {d.title}</small>
                <button onClick={() => update([...list, d.path])}>加回</button>
              </div>
            ))}
            <TreePicker
              entries={eligible.filter((d) => !list.includes(d.path))}
              id="series-add"
              label="依分類加入文章"
              choose={(d) => {
                update([...list, d.path])
                search('')
              }}
            />
            <input
              className="chapterSearch"
              placeholder="搜尋既有文章加入系列…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query.trim() && (
              <div className="chapterMatches">
                {eligible
                  .filter(
                    (e) =>
                      !list.includes(e.path) &&
                      [e.title, e.slug, e.series]
                        .join(' ')
                        .toLowerCase()
                        .includes(query.trim().toLowerCase()),
                  )
                  .map((e) => (
                    <button
                      key={e.id}
                      onClick={() => {
                        update([...list, e.path])
                        search('')
                      }}
                    >
                      <Plus />
                      {e.title}
                      <small>
                        {e.slug} {e.series ? ' · ' + e.series : ''}
                      </small>
                    </button>
                  ))}
              </div>
            )}
            {report && (
              <div className="changes">
                {report.summary.length ? (
                  report.summary.map((c) => (
                    <p key={c.path}>
                      {c.path}
                      <br />
                      {c.before} → {c.after}
                    </p>
                  ))
                ) : (
                  <p>沒有需要套用的變更。</p>
                )}
              </div>
            )}
            {issue && <p role="alert">{issue}</p>}
            <div className="row">
              <div className="grow" />
              {s.pending.length > 0 && <button onClick={() => s.write(true)}>先儲存全部未存稿</button>}
              <button
                className="primary"
                disabled={
                  !!s.pending.length ||
                  list.some((f) => !byPath.has(f)) ||
                  !Number.isInteger(start) ||
                  start < 0 ||
                  (!!report && !report.summary.length)
                }
                onClick={apply}
              >
                {report ? '套用到本機' : '預覽變更'}
              </button>
            </div>
          </>
        )}
      </fieldset>
    </section>
  )
}
export function Series() {
  const s = useStudio()
  const [shelf, set] = useState<Results['shelf']>()
  const [error, warn] = useState('')
  const [edit, manage] = useState<string>()
  useEffect(() => {
    let live = true
    void api('shelf', null)
      .then((v) => {
        if (live) {
          set(v)
          warn('')
        }
      })
      .catch((e) => {
        if (live) {
          warn(e.message)
          set(undefined)
        }
      })
    return () => {
      live = false
    }
  }, [s.entries])
  const groups = new Map<string, Entry[]>()
  for (const p of shelf?.plans ?? []) if (p.slots.length) groups.set(p.name, [])
  for (const e of s.articles)
    if (!locked(e.kind) && e.kind !== 'work' && e.series) {
      if (!groups.has(e.series)) groups.set(e.series, [])
      groups.get(e.series)!.push(e)
    }
  return (
    <>
      <div className="row">
        <h2 className="grow">系列</h2>
        {s.editable && shelf && <button onClick={() => manage('')}>＋ 預訂新系列</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {edit !== undefined && shelf && (
        <PlanEditor
          name={edit}
          members={groups.get(edit) || []}
          shelf={shelf}
          close={() => manage(undefined)}
        />
      )}
      <p className="mut">
        可先預訂多篇，或直接在文章設定加入系列。草稿僅在勾選「含草稿」的預覽中出現。
        {shelf?.state === 'active' ? ' 已啟用網站預訂目錄。' : ''}
      </p>
      {[...groups].map(([name, items]) => (
        <SeriesGroup
          key={name}
          name={name}
          shelf={shelf}
          manage={() => manage(name)}
          members={items.sort(compareChapters)}
        />
      ))}
    </>
  )
}
