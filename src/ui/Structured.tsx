import { imeKey } from './composition'
import { askStudio } from './Confirm'
import { FriendUpload } from './AssetFolders'
import { WebImage } from './WebImage'
import { imageReference } from '../shared/image-reference'
import { useState, useMemo } from 'react'
import { ChevronDown, ChevronUp, Plus, Trash2, GripVertical } from 'lucide-react'
import { ProjectArticles } from './ProjectArticles'
import { ProjectIcon } from './ProjectIcon'
import { ProfileBadges } from './ProfileBadges'
import type { Badge } from '../shared/profile-icons'
import { faYoutube, faGithub, faInstagram, faLinkedin } from '@fortawesome/free-brands-svg-icons'
import { Timeline, Face, itemKey, sortProps } from './SiteTools'
import { nextGroup } from '../shared/site-data'
import { editTags } from '../shared/topics'
import { isSeq } from 'yaml'
import { app } from './studio'
import {
  topics,
  split,
  validate,
  parseYAML,
  updateFields,
  siteText,
  type Fields,
  type Opened,
} from '../shared/model'
import { tr } from './i18n'
const names: Record<string, string> = {
  title: '標題',
  name: '名稱',
  handle: '帳號',
  headline: '簡介',
  avatar: '頭像路徑',
  summary: '個人摘要',
  updated: '更新時間',
  date: '日期或期間',
  kind: '類型',
  links: '相關連結',
  url: '網址',
  label: '連結名稱',
  note: '備註',
  description: '說明',
  details: '詳細內容',
  id: '群組識別',
  badge: '徽章',
  link: '友站網址',
  descr: '介紹',
  period: '期間',
  status: '狀態',
  completed: '已完成',
  total: '總數',
  category: '類別',
}
const socials = { GitHub: faGithub, YouTube: faYoutube, Instagram: faInstagram, LinkedIn: faLinkedin }
function Mark({ name }: { name: string }) {
  const social = socials[name as keyof typeof socials]
  if (social) {
    const [w, h, , , p] = social.icon
    return (
      <svg viewBox={'0 0 ' + w + ' ' + h}>
        <path fill="currentColor" d={String(p)} />
      </svg>
    )
  }
  return null
}
export function Ordered({
  title,
  options,
  values,
  set,
}: {
  title: string
  options: string[]
  values: string[]
  set: (v: string[]) => void
}) {
  const [custom, nameTag] = useState('')
  const append = () => {
    const n = custom.trim()
    if (!n) return
    if (!values.includes(n)) set([...values, n])
    nameTag('')
  }
  function move(index: number, dest: number) {
    if (index < 0 || dest < 0 || index === dest || dest >= values.length) return
    const next = [...values]
    next.splice(dest, 0, ...next.splice(index, 1))
    set(next)
  }
  return (
    <div className="ordering">
      <h3>{title}</h3>
      <div className="row tagCreate">
        <input
          className="grow"
          placeholder="新增全站標籤"
          aria-label="新增全站標籤"
          maxLength={40}
          value={custom}
          onChange={(e) => nameTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !imeKey(e.nativeEvent)) {
              e.preventDefault()
              append()
            }
          }}
        />
        <button type="button" disabled={!custom.trim()} onClick={append}>
          <Plus />
          加入
        </button>
      </div>
      <div className="row wrap">
        {values.map((name, i) => (
          <button
            key={i}
            type="button"
            data-tag={name}
            className="active"
            draggable
            title="拖曳排序，點一下移除，Alt + 左右鍵移動"
            onClick={() => set(values.filter((_, index) => index !== i))}
            onDragStart={(e) => e.dataTransfer.setData('text/plain', name)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              move(values.indexOf(e.dataTransfer.getData('text/plain')), i)
            }}
            onKeyDown={(e) => {
              if (e.altKey && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
                e.preventDefault()
                move(i, i + (e.key === 'ArrowRight' ? 1 : -1))
              }
            }}
          >
            <GripVertical />
            {name}
          </button>
        ))}
      </div>
      <div className="row wrap">
        {options
          .filter((n) => !values.includes(n))
          .map((n) => (
            <button type="button" data-tag={n} key={n} onClick={() => set([...values, n])}>
              <Plus />
              {n}
            </button>
          ))}
      </div>
    </div>
  )
}
function TextFields({
  keys,
  data,
  update,
}: {
  keys: string[]
  data: Fields
  update: (key: string, v: unknown) => void
}) {
  return (
    <>
      {keys.map((k) => {
        const value = String(data[k] ?? ''),
          numeric = k === 'total' || k === 'completed'
        return (
          <label key={k}>
            {Object.hasOwn(socials, k) && <Mark name={k} />}
            {tr(names[k] || k)}
            {['details', 'summary', 'description', 'note', 'descr'].includes(k) ? (
              <textarea rows={3} value={value} onChange={(e) => update(k, e.target.value)} />
            ) : (
              <input
                name={k}
                onPaste={
                  k === 'avatar'
                    ? (e) => {
                        const text = e.clipboardData.getData('text/plain').trim()
                        if (!/^(?:<|!\[|\[!\[)/.test(text)) return
                        try {
                          const { url } = imageReference(text)
                          e.preventDefault()
                          update(k, url)
                        } catch {
                          /* allow editing incomplete markup */
                        }
                      }
                    : undefined
                }
                type={numeric ? 'number' : 'text'}
                min={numeric ? Number(k === 'total') : undefined}
                value={value}
                onChange={(e) =>
                  update(k, numeric && e.target.value !== '' ? +e.target.value : e.target.value)
                }
              />
            )}
          </label>
        )
      })}
    </>
  )
}
export function PageForm({ entry }: { entry: Opened }) {
  const [base] = useState(entry.raw)
  const initial = useMemo(() => parseYAML(split(base).yaml).fields, [base])
  const [error, report] = useState('')
  const [data, set] = useState(initial)
  const about = entry.path === 'source/about/index.md'
  const update = (key: string, v: unknown) => set((d) => ({ ...d, [key]: v }))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        try {
          const changed = Object.fromEntries(
            Object.entries(data).filter(([k, v]) => JSON.stringify(initial[k]) !== JSON.stringify(v)),
          )
          if (app.current?.id !== entry.id || app.current.raw !== base)
            throw Error('原稿已變更，請關閉表單後重開')
          const value = updateFields(base, changed)
          validate(entry.path, entry.kind, value)
          app.formEdit(value)
          app.show('')
        } catch (err) {
          report((err as Error).message)
        }
      }}
    >
      <TextFields
        keys={about ? ['title', 'name', 'handle', 'headline', 'avatar', 'summary'] : ['title']}
        data={data}
        update={update}
      />
      <p className="mut">
        上次更新　{String(initial.updated || '尚無紀錄')}
        　·　儲存時自動寫入台北時間，還原版本時會一併還原。
      </p>
      {about && (
        <>
          <span id="skills-start" />
          {(['skills', 'fields'] as const).map((kind) => (
            <ProfileBadges
              key={kind}
              kind={kind}
              values={(data[kind] || []) as Badge[]}
              set={(v) => update(kind, JSON.parse(JSON.stringify(v)))}
            />
          ))}
          <h3>社群連結</h3>
          <TextFields
            keys={Object.keys(socials)}
            data={(data.socials as Fields) || {}}
            update={(k, v) => update('socials', { ...(data.socials as Fields), [k]: v })}
          />
        </>
      )}
      <div className="siteApply">
        {error && <div role="alert">{error}</div>}
        <button type="submit" className="primary submit" disabled={!app.editable}>
          套用至編輯器
        </button>
      </div>
    </form>
  )
}
type Route = (string | number)[]
export function DataForm({ entry }: { entry: Opened }) {
  const [base] = useState(entry.raw)
  const [error, report] = useState('')
  const yaml = useMemo(() => parseYAML(base).doc, [base])
  const [rev, redraw] = useState(0)
  const [search, filter] = useState('')
  const data = yaml.toJS({ maxAliasCount: 24 }) as Record<string, Fields[]>
  const type = entry.path.split('/').at(-1)!.split('.')[0]
  const render = () => {
    report('')
    redraw((i) => i + 1)
  }
  const change = (p: Route, v: unknown) => {
    if (search) filter('')
    yaml.setIn(p, v !== null && typeof v === 'object' ? yaml.createNode(v) : v)
    render()
  }
  const remove = (p: Route) => {
    yaml.deleteIn(p)
    render()
  }
  const update = (p: Route) => (k: string, v: unknown) => change([...p, k], v)
  function list(
    path: Route,
    label: string,
    empty: Fields,
    draw: (row: Fields, key: Route) => React.ReactNode,
  ) {
    const seq = yaml.getIn(path)
    const entries: Fields[] = isSeq(seq) ? (seq.toJSON() as Fields[]) : []
    const query = path.length > 3 ? '' : search.trim().toLowerCase()
    const parentMatch =
      path[0] === 'groups' &&
      path.length === 3 &&
      [data.groups[Number(path[1])]?.title, data.groups[Number(path[1])]?.id].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(query),
      )
    const match = (row: Fields) =>
      !query || parentMatch || JSON.stringify(row).toLowerCase().includes(query)
    const move = (i: number, to: number) => {
      if (!isSeq(seq) || to < 0 || to >= entries.length) return
      seq.items.splice(to, 0, ...seq.items.splice(i, 1))
      render()
    }
    return (
      <div className="dataGroup">
        <h3>
          {tr(label)}　{query ? entries.filter(match).length + ' / ' : ''}
          {entries.length}
        </h3>
        {entries.map((row, i) => (
          <details
            hidden={!match(row)}
            ref={(el) => {
              if (el && query && path.length === 1 && match(row)) el.open = true
            }}
            key={isSeq(seq) ? itemKey(seq.items[i] as object) : i}
            className="dataEntry"
          >
            <summary {...sortProps(JSON.stringify(path), i, move)}>
              <GripVertical />
              <span>{String(row.title || row.name || row.label || '未命名')}</span>
              <small className="mut">
                　
                {Array.isArray(row.items)
                  ? row.items.length + ' 項'
                  : [row.period, row.status, row.kind].filter(Boolean).join(' · ')}
              </small>
            </summary>
            <div className="row">
              <button type="button" disabled={i === 0} onClick={() => move(i, i - 1)}>
                <ChevronUp />
                上移
              </button>
              <button type="button" disabled={i === entries.length - 1} onClick={() => move(i, i + 1)}>
                <ChevronDown />
                下移
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (
                    await askStudio(
                      '移除此項目？套用並儲存後才會寫回磁碟。',
                      'remove',
                      String(row.title || row.name || row.label || '未命名'),
                    )
                  )
                    remove([...path, i])
                }}
              >
                <Trash2 />
                移除
              </button>
            </div>
            {draw(row, [...path, i])}
          </details>
        ))}
        <button
          type="button"
          onClick={() => {
            filter('')
            if (!isSeq(seq)) change(path, [empty])
            else {
              seq.add(yaml.createNode(empty))
              render()
            }
          }}
        >
          <Plus />
          新增{tr(label)}
        </button>
      </div>
    )
  }
  const sharedTags = [
    ...new Set([
      ...app.entries.flatMap((e) => (e.id === entry.id ? [] : e.topicTags || [])),
      ...app.tabs.flatMap((e) => {
        if (!e.topicTags || e.id === entry.id) return []
        try {
          return topics(parseYAML(e.raw).fields)
        } catch {
          return []
        }
      }),
      ...topics(data),
    ]),
  ]
  function tags(row: Fields, key: Route) {
    return (
      <Ordered
        title="標籤"
        options={sharedTags}
        values={(row.tags || []) as string[]}
        set={(v) => {
          if (search) filter('')
          editTags(yaml, key, v)
          render()
        }}
      />
    )
  }
  const text = (row: Fields, key: Route, keys: string[]) => (
    <TextFields data={row} keys={keys} update={update(key)} />
  )
  function goal(row: Fields, key: Route) {
    const tasks = (row.tasks || []) as { completed: number; total: number }[]
    const mode = tasks.length ? 'tasks' : row.progress ? 'progress' : 'none'
    const valid = (p: { completed: number; total: number }) =>
      Number.isInteger(p.completed) &&
      Number.isInteger(p.total) &&
      p.total > 0 &&
      p.completed >= 0 &&
      p.completed <= p.total
    const validCount =
      mode === 'tasks'
        ? tasks.every(valid)
        : !row.progress || valid(row.progress as { completed: number; total: number })
    const value =
      mode === 'tasks'
        ? tasks.reduce((a, t) => ({ completed: a.completed + t.completed, total: a.total + t.total }), {
            completed: 0,
            total: 0,
          })
        : (row.progress as { completed: number; total: number })
    return (
      <>
        {text(row, key, ['title', 'period', 'status'])}
        {tags(row, key)}
        <label className="row">
          <input
            type="checkbox"
            checked={!!row.achieved}
            onChange={(e) => change([...key, 'achieved'], e.target.checked)}
          />
          已達成
        </label>
        <select
          aria-label="進度顯示方式"
          value={mode}
          onChange={async (e) => {
            const v = e.target.value
            if (v !== 'none' && !validCount) {
              report('請先確認每一項的完成數與總數')
              return
            }
            if (
              mode === 'tasks' &&
              !(await askStudio('切換模式會移除目前的分項資料，確定繼續？', 'progress'))
            )
              return
            if (mode === 'progress' && v === 'none' && !(await askStudio('移除進度數字？', 'progress')))
              return
            const carry = value
              ? { completed: value.completed, total: value.total }
              : { completed: 0, total: 1 }
            if (row.progress) remove([...key, 'progress'])
            if (row.tasks) remove([...key, 'tasks'])
            if (v === 'progress') change([...key, 'progress'], carry)
            if (v === 'tasks') change([...key, 'tasks'], [{ title: '新分項', ...carry }])
          }}
        >
          <option value="none">不顯示進度</option>
          <option value="progress">單一進度</option>
          <option value="tasks">分項加總</option>
        </select>
        {mode === 'progress' &&
          text(row.progress as Fields, [...key, 'progress'], ['completed', 'total'])}
        {mode === 'tasks' &&
          list([...key, 'tasks'], '分項', { title: '新分項', completed: 0, total: 1 }, (task, p) =>
            text(task, p, ['title', 'completed', 'total']),
          )}
        {value && !validCount && (
          <p role="alert">完成數與總數需為整數，總數須大於零，完成數須介於零和總數之間。</p>
        )}
        {value && validCount && (
          <p>
            {value.completed} / {value.total} ·{' '}
            {Math.round((value.completed * 100) / (value.total || 1))}%
          </p>
        )}
      </>
    )
  }
  const grouped = () =>
    list(['groups'], '群組', { id: nextGroup(data.groups), title: '新群組', items: [] }, (group, k) => (
      <>
        {text(group, k, ['id', 'title'])}
        {type === 'goals'
          ? list([...k, 'items'], '目標', { title: '目標', period: '', status: '進行中' }, goal)
          : type === 'projects'
            ? list(
                [...k, 'items'],
                '專案',
                { title: '新專案', kind: '', description: '' },
                (row, p) => (
                  <>
                    {text(row, p, ['title', 'kind'])}
                    {app.project?.projectIcons && (
                      <ProjectIcon
                        value={String(row.icon ?? '')}
                        update={(v) =>
                          v !== undefined ? change([...p, 'icon'], v) : remove([...p, 'icon'])
                        }
                      />
                    )}
                    {text(row, p, ['description', 'details', 'note'])}
                    {app.project?.projectArticles && (
                      <ProjectArticles
                        entries={app.articles}
                        selected={
                          Array.isArray(row.relatedArticles) ? row.relatedArticles.map(String) : []
                        }
                        update={(values) =>
                          values.length
                            ? change([...p, 'relatedArticles'], values)
                            : remove([...p, 'relatedArticles'])
                        }
                      />
                    )}
                    {list([...p, 'links'], '連結', { label: '', url: '' }, (link, q) =>
                      text(link, q, ['label', 'url']),
                    )}
                  </>
                ),
              )
            : list([...k, 'items'], '資源', { title: '資源', url: '', kind: '' }, (row, p) =>
                text(row, p, ['title', 'url', 'kind', 'badge', 'description', 'note']),
              )}
      </>
    ))
  return (
    <form
      noValidate
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          if (app.current?.id !== entry.id || app.current.raw !== base)
            throw Error('原稿已變更，請關閉表單後重開')
          const next = rev ? siteText(base, yaml) : base
          validate(entry.path, entry.kind, next)
          app.formEdit(next)
          app.show('')
        } catch (err) {
          report((err as Error).message)
        }
      }}
    >
      <small className="dataPath">{entry.path}</small>
      {type !== 'timeline' && (
        <div className="row">
          <input
            className="grow"
            type="search"
            placeholder="搜尋群組、名稱、狀態或網址"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !imeKey(e.nativeEvent)) e.preventDefault()
            }}
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
          {search && (
            <button type="button" onClick={() => filter('')}>
              清除搜尋
            </button>
          )}
        </div>
      )}
      {type === 'friends' ? (
        list(['friends'], '朋友', { name: '新朋友', link: '' }, (row, k) => (
          <>
            <Face row={row} />
            <FriendUpload saved={(url) => change([...k, 'avatar'], url)} />
            <WebImage
              label="網路頭像"
              directory="friends"
              initial={String(row.avatar || '')}
              onUse={(url) => change([...k, 'avatar'], url)}
              onSaved={(url) => change([...k, 'avatar'], url)}
            />
            {text(row, k, ['name', 'link', 'avatar', 'descr'])}
          </>
        ))
      ) : type === 'timeline' ? (
        <Timeline
          doc={yaml}
          custom={!!app.project?.timelineGroups}
          filters={!!app.project?.timelineFilters}
          refresh={render}
          draw={(row, k) => (
            <>
              {text(row, k, ['date', 'title'])}
              {tags(row, k)}
            </>
          )}
        />
      ) : (
        grouped()
      )}
      <div className="siteApply">
        {error && <div role="alert">{error}</div>}
        <button type="submit" className="primary submit" disabled={!app.editable}>
          套用至編輯器
        </button>
      </div>
    </form>
  )
}
