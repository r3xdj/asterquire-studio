import { reviewQueue } from '../shared/article-reviews'
import { tr, isEnglish } from './i18n'
import { TreePicker, useMemory } from './Desk'
import { useState, useEffect } from 'react'
import type { Results } from '../shared/api'
import { useStudio, api } from './studio'
import { jump } from './TextEditor'
import { LinkReview } from './LinkReview'
import { ReleaseTarget } from './ReleaseTarget'
import { PendingLink, PreviewRepair, RepairLink } from './RepairLink'
import { services } from '../shared/site-settings'
import { localOrigin } from '../shared/site-origin'
import { locked } from '../shared/model'
type Report = Results['audit']
const groups = {
  all: '全部',
  blocking: '需要修正',
  html: 'HTML 相容性',
  syntax: '語法與公式',
  image: '圖片與配圖',
  highlight: '語法高亮',
  links: '站內連結',
  external: '外部網域',
  other: '其他提醒',
}
type Group = keyof typeof groups
function groupFor(issue: Report['issues'][number]): Group {
  if (issue.blocking) return 'blocking'
  if (issue.category === 'missing-image') return 'image'
  if (issue.category === 'broken-link') return 'links'
  return issue.category || 'other'
}
const t = (zh: string, en: string) => (isEnglish() ? en : zh)
function Health({
  report,
  open,
}: {
  report: Report
  open: (path: string, line: number) => Promise<void>
}) {
  const s = useStudio()
  const posts = s.entries.filter((e) => e.kind === 'post' && !e.unpublished && !e.error)
  const published = new Set(posts.map((e) => e.path))
  const incoming = new Set(
    report.edges.filter((e) => !e.invalid && e.from !== e.to && published.has(e.from)).map((e) => e.to),
  )
  const isolated = posts.filter((e) => !incoming.has(e.path))
  const due = reviewQueue(s.entries, s.prefs.articleReviews).filter((item) => item.due)
  const counts = [
    ['broken-link', t('失效站內連結', 'Broken internal links')],
    ['missing-image', t('缺少圖片', 'Missing images')],
    ['html', t('HTML 相容性', 'HTML compatibility')],
  ] as const
  return (
    <section className="box siteHealth">
      <h3>{t('網站健康中心', 'Site health')}</h3>
      <div className="row wrap">
        {counts.map(([category, label]) => {
          const items = report.issues.filter((i) => i.category === category)
          return (
            <button
              key={category}
              disabled={!items.length}
              onClick={() => open(items[0].path, items[0].line)}
            >
              {label} · {items.length}
              {items.length ? ' ↗' : ''}
            </button>
          )
        })}
      </div>
      <p className="mut">
        {t(
          '點選數字前往第一處。下方可依類型逐項檢查。HTML 依主題 0.2 規則比對，舊版或自訂主題請另看預覽。',
          'Open the first match above or filter all findings below. HTML checks use the 0.2 policy. Preview older or customized themes separately.',
        )}
      </p>
      <details className="reviewExtra">
        <summary>
          {t('已到複查日', 'Due for review')} · {due.length}
        </summary>
        <div className="row wrap">
          {due.map(({ entry, next }) => (
            <button key={entry.path} onClick={() => s.open(entry.path)}>
              {next} · {entry.title}
            </button>
          ))}
        </div>
      </details>
      <details className="reviewExtra">
        <summary>
          {t('沒有其他公開文章引用', 'No links from other published posts')} · {isolated.length}
        </summary>
        <p className="mut">
          {t(
            '僅計文章之間的直接引用，未計入專案、目錄與導覽。可依需要補上延伸閱讀。',
            'Only direct post links count here. Projects, indexes and navigation are excluded. Consider adding further reading where useful.',
          )}
        </p>
        <div className="row wrap">
          {isolated.map((e) => (
            <button key={e.path} onClick={() => s.open(e.path)}>
              {e.title}
            </button>
          ))}
        </div>
      </details>
    </section>
  )
}
function Findings({
  report,
  open,
}: {
  report: Report
  open: (path: string, line: number) => Promise<void>
}) {
  const s = useStudio()
  const [filter, select] = useState<Group>('all')
  const [query, search] = useState('')
  const [limit, show] = useState(40)
  const titles = new Map(s.articles.map((e) => [e.path, e.title]))
  const groupsList = Object.keys(groups) as Group[]
  const term = query.trim().toLowerCase()
  const results = report.issues.filter(
    (i) =>
      !term ||
      [i.path, titles.get(i.path), i.message, i.category === 'html' ? tr(i.message) : ''].some((t) =>
        t?.toLowerCase().includes(term),
      ),
  )
  const counts = Object.fromEntries(
    groupsList.map((k) => [
      k,
      k === 'all' ? results.length : results.filter((i) => groupFor(i) === k).length,
    ]),
  )
  const rows = results.filter((i) => filter === 'all' || groupFor(i) === filter)
  rows.sort(
    (a, b) =>
      Number(b.blocking) - Number(a.blocking) ||
      Number(a.category === 'external') - Number(b.category === 'external') ||
      a.path.localeCompare(b.path) ||
      a.line - b.line,
  )
  const optional = (i: (typeof rows)[number]) =>
    !i.blocking && ['image', 'highlight', 'external'].includes(i.category || '')
  const collapse = filter === 'all' && !term
  const main = collapse ? rows.filter((i) => !optional(i)) : rows
  const list = (items: typeof rows) => (
    <>
      {items.slice(0, limit).map((issue, k) => (
        <button
          key={issue.path + '-' + issue.line + '-' + k}
          className="reviewIssue"
          onClick={() => open(issue.path, issue.line)}
        >
          <span className={issue.blocking ? 'stopReview' : ''}>{tr(groups[groupFor(issue)])}</span>
          <span>
            <strong>{issue.category === 'html' ? tr(issue.message) : issue.message}</strong>
            <small>
              {titles.get(issue.path)} · {issue.path}
            </small>
          </span>
          <small>第 {issue.line} 行 ↗</small>
        </button>
      ))}
      {items.length > limit && (
        <button onClick={() => show(limit + 40)}>再顯示 {Math.min(items.length - limit, 40)} 項</button>
      )}
    </>
  )
  return (
    <section className="publicationReview" aria-label="原稿檢查結果">
      <div className="row wrap">
        <h3 className="grow">
          需要修正 · {report.issues.filter((i) => i.blocking).length}　提醒 ·{' '}
          {report.issues.filter((i) => !i.blocking).length}
        </h3>
        <input
          type="search"
          aria-label="篩選檢查結果"
          placeholder="搜尋文章、路徑或提醒"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            show(40)
          }}
        />
        {s.current && titles.has(s.current.path) && (
          <button
            onClick={() => {
              search(s.current!.path)
              select('all')
              show(40)
            }}
          >
            只看目前文章
          </button>
        )}
      </div>
      <div className="row wrap reviewFilters" role="group" aria-label="檢查類型">
        {groupsList.map(
          (k) =>
            (counts[k] > 0 || filter === k || k === 'all' || k === 'blocking') && (
              <button
                key={k}
                aria-pressed={filter === k}
                onClick={() => {
                  select(k)
                  show(40)
                }}
              >
                {tr(groups[k])} <b>{counts[k]}</b>
              </button>
            ),
        )}
      </div>
      <p className="mut" role="status">
        符合 {rows.length} 項　只有「需要修正」會阻擋建置。公開原稿的外部網域列出 HTTP
        或只在一篇出現的來源。要連線核對，請展開「外部圖片與網址」。
      </p>
      {!rows.length && (
        <div className="box">
          {report.issues.length ? '這個範圍沒有符合的項目。' : '本次沒有發現需要核對的項目。'}
          {(query || filter !== 'all') && (
            <button
              onClick={() => {
                search('')
                select('all')
                show(40)
              }}
            >
              清除篩選
            </button>
          )}
        </div>
      )}
      {list(main)}
      {collapse && rows.length > 0 && !main.length && (
        <p>沒有缺圖、站內連結或語法問題。其他建議可在下方查看。</p>
      )}
      {collapse &&
        (['image', 'highlight', 'external'] as const).map((group) => {
          const items = rows.filter((i) => !i.blocking && i.category === group)
          return items.length ? (
            <details className="reviewExtra" key={group}>
              <summary>
                {tr(groups[group])} · {items.length} 處可核對
              </summary>
              {list(items)}
            </details>
          ) : null
        })}
    </section>
  )
}
export function Inspector({ relations = false }: { relations?: boolean }) {
  const s = useStudio()
  const [report, set] = useState<Report>()
  const [target, pick] = useMemory('graph-target', s.current?.path || '')
  const [serial, refresh] = useState(0)
  const [error, fail] = useState('')
  // A saved document and its watcher notification may deliver the same index twice.
  const revision = s.entries.map((e) => e.path + '@' + e.version).join('\n')
  useEffect(() => {
    let ok = true
    set(undefined)
    fail('')
    void api('audit', relations ? null : 'publication')
      .then((data) => {
        if (ok) set(data)
      })
      .catch((e) => {
        if (ok) fail(e.message)
      })
    return () => {
      ok = false
    }
  }, [serial, revision, relations])
  async function open(path: string, line: number) {
    const current = s.project
    await s.open(path)
    if (current !== s.project || s.current?.path !== path || s.view !== 'edit') return
    s.raw = true
    s.update()
    requestAnimationFrame(() => {
      if (current === s.project && s.current?.path === path && s.view === 'edit') jump(line)
    })
  }
  if (error)
    return (
      <p role="alert">
        {error} <button onClick={() => refresh((x) => x + 1)}>重試</button>
      </p>
    )
  if (!report) return <p role="status">正在核對磁碟版本…</p>
  if (relations) {
    const pool = s.articles.filter((e) => e.kind !== 'work' && !locked(e.kind))
    const selected = pool.find((e) => e.path === target) || pool[0]
    if (!selected) return null
    const links = report.edges.filter((e) => !e.invalid)
    const outgoing = links.filter((e) => e.from === selected.path)
    const incoming = links.filter((e) => e.to === selected.path)
    const related = new Set([...incoming.map((e) => e.from), ...outgoing.map((e) => e.to)])
    const category = selected.categories.at(-1)
    const peers = category
      ? pool.filter(
          (e) =>
            e.id !== selected.id &&
            e.categories.at(-1) === category &&
            !related.has(e.path) &&
            (!e.series || e.series !== selected.series) &&
            !e.unpublished,
        )
      : []
    const invalid = report.issues.filter(
      (i) => i.path === selected.path && /章節|嵌入|引用|同名文章/.test(i.message),
    )
    return (
      <section className="box noteGraph">
        <div className="row wrap">
          <div className="grow">
            <TreePicker
              id="relations"
              label={'文章關聯 · ' + selected.title}
              entries={pool}
              choose={(d) => pick(d.path)}
            />
          </div>
          <button
            disabled={!s.editable || s.building}
            className="primary"
            onClick={() => s.locateOnMap(selected)}
          >
            在星圖定位
          </button>
        </div>
        <div className="noteSides">
          {[outgoing, incoming].map((list, i) => {
            const grouped = new Map<string, typeof list>()
            for (const ref of list) {
              const path = i ? ref.from : ref.to
              if (!grouped.has(path)) grouped.set(path, [])
              grouped.get(path)!.push(ref)
            }
            return (
              <section key={i}>
                <h4>
                  {i ? '引用這篇的文章' : '這篇引用的文章'} · {grouped.size}
                </h4>
                {!grouped.size && <small>尚無直接引用</small>}
                {[...grouped].map(([file, refs]) => {
                  const item = s.entries.find((e) => e.path === file)
                  return (
                    <div key={file} className="noteEdge">
                      <button onClick={() => s.open(file)} title={file}>
                        {item?.title || file}
                      </button>
                      {item?.unpublished && <small>草稿</small>}
                      {refs.map((edge, k) => (
                        <div className="row wrap" key={k}>
                          <small>{edge.embed ? '嵌入' : '連結'}</small>
                          {edge.targetLine && (
                            <button onClick={() => open(edge.to, edge.targetLine!)}>
                              § {edge.section}
                            </button>
                          )}
                          <button onClick={() => open(edge.from, edge.line)}>
                            第 {edge.line} 行 ↗
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>
        {invalid.map((x, i) => (
          <button key={i} className="noteIssue" onClick={() => open(x.path, x.line)}>
            第 {x.line} 行 · {x.message}
          </button>
        ))}
        {!!peers.length && (
          <details>
            <summary>
              同分類 · {category}（{peers.length} 篇，沒有直接引用）
            </summary>
            {peers.map((p) => (
              <button key={p.id} onClick={() => s.open(p.path)}>
                {p.title}
              </button>
            ))}
          </details>
        )}
        <small>依磁碟版本整理，包含草稿的引用。正式文章頁不會列出這些來源。</small>
      </section>
    )
  }
  const targetIssue = s.locate(s.log)
  const errors = report.issues.filter((i) => i.blocking)
  const posts = s.articles.filter((e) => e.kind !== 'work' && e.kind !== 'private-page')
  const hidden = posts.filter((e) => e.unpublished).length
  return (
    <>
      <Health report={report} open={open} />
      <ReleaseTarget />
      {s.entries.some((e) => e.path === services) && (
        <div className="box row wrap">
          <span className="grow">
            {s.project?.siteOrigin === localOrigin || s.project?.siteOrigin === 'https://example.org'
              ? t(
                  '正式網址尚未設定或仍為範例，發布前請核對。',
                  'Set the public URL before publishing. The current URL is missing or still a placeholder.',
                )
              : t('正式網址', 'Public URL') + ' · ' + s.project?.siteOrigin}
          </span>
          <RepairLink to="site-url" />
        </div>
      )}
      <div className="box">
        <h3>
          正式文章 · {posts.length - hidden} 篇　排除草稿 · {hidden} 篇
        </h3>
        <p>
          已掃描 {report.count} 份原稿、{report.edges.filter((e) => !e.invalid).length} 處文章關聯、
          {report.media.length} 處本機圖片引用。
        </p>
        <p className="mut">依磁碟版本檢查。建置會停止預覽，只在隔離副本執行。</p>
        <div className="row wrap">
          <PreviewRepair />
          <PendingLink />
          {errors.length > 0 && (
            <button
              type="button"
              onClick={() => void open(errors[0].path, errors[0].line).catch(s.notice)}
            >
              {t('前往第一個阻擋發布的問題', 'Go to first blocking issue')} · {errors.length}
            </button>
          )}
        </div>
        {s.pending.length > 0 && (
          <button onClick={() => s.write(true)}>儲存全部未存稿 · {s.pending.length}</button>
        )}
        <div className="row wrap">
          <button
            className="primary"
            disabled={!s.editable || s.building || !!errors.length || !!s.pending.length}
            onClick={() => s.check()}
          >
            執行 npm run build
          </button>
          <button
            disabled={s.building}
            onClick={async () => {
              await s.refresh()
              refresh((v) => v + 1)
            }}
          >
            重新檢查
          </button>
        </div>
        <p role="status">{s.log}</p>
        {targetIssue && (
          <button onClick={() => open(targetIssue.path, targetIssue.line)}>前往問題位置 ↗</button>
        )}
      </div>
      {s.editable && <LinkReview open={open} />}
      <Findings report={report} open={open} />
      {report.repaired.length > 0 && (
        <details className="reviewExtra">
          <summary>網站會自動修復的舊錨點 · {report.repaired.length} 處</summary>
          {report.repaired.map((item, key) => (
            <button className="box row result" key={key} onClick={() => open(item.path, item.line)}>
              {item.path} · 第 {item.line} 行 ↗
            </button>
          ))}
        </details>
      )}
      <details>
        <summary>圖片使用位置 · {report.media.length}</summary>
        {report.media.map((m, i) => (
          <button key={i} className="box row result" onClick={() => open(m.path, m.line)}>
            <span>{m.file}</span>
            <small>
              {m.path} · {m.line}
            </small>
          </button>
        ))}
      </details>
    </>
  )
}
