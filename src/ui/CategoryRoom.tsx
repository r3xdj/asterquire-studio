import { tr } from './i18n'
import { imeKey } from './composition'
import { askStudio } from './Confirm'
import { useState, useEffect, useRef } from 'react'
import { api, useStudio } from './studio'
import {
  categoryFile,
  parseSettings,
  planCategories,
  categoryNames,
  type Options,
} from '../shared/category-management'
import { updateFields, type Opened } from '../shared/model'
import { menuAt, useMemory } from './Desk'
import './category-room.css'

const empty = { label: '', tab: '', slug: '' }
export function Categories() {
  const s = useStudio()
  const [config, load] = useState<Opened>()
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [query, find] = useMemory('category-search', '')
  const [expanded, expand] = useMemory<string[]>('category-open', [])
  const [key, select] = useMemory('category-active', '')
  const [form, set] = useState({ ...empty, name: '' })
  const [parent, create] = useState<string | null>(null)
  const [data, store] = useState<Options>({})
  const files = s.articles.filter((e) => !['work', 'private-page'].includes(e.kind))
  const names = categoryNames(files, data)
  const active = parent === null ? key : ''
  const children = (path: string) => names.filter((n) => n.split('/').slice(0, -1).join('/') === path)
  const affected = (path: string) =>
    files.filter(
      (e) => e.categories.join('/') === path || e.categories.join('/').startsWith(path + '/'),
    )
  const docs = active ? affected(active) : []
  const q = query.trim().toLowerCase()
  const visible = names.filter((n) =>
    [n, ...Object.values(data[n] || {})].join(' ').toLowerCase().includes(q),
  )
  function show(path: string, settings = data) {
    select(path)
    create(null)
    fail('')
    set({ ...empty, ...settings[path], name: path.split('/').at(-1) || '' })
  }
  useEffect(() => {
    let live = true
    api('read', categoryFile)
      .then((d) => {
        if (!live) return
        const settings = parseSettings(d.raw)
        store(settings)
        load(d)
        show(categoryNames(files, settings).includes(key) ? key : '', settings)
      })
      .catch((e) => fail(e.message))
    return () => {
      live = false
    }
  }, [s.project])
  const previous = { ...empty, ...data[active], name: active.split('/').at(-1) || '' }
  const changed =
    parent !== null ||
    Object.keys(form).some((k) => form[k as keyof typeof form] !== previous[k as keyof typeof form])
  const moving = !!active && previous.name !== form.name.trim()
  const target = [
    ...(parent === null ? active.split('/').slice(0, -1) : parent ? parent.split('/') : []),
    form.name.trim(),
  ].join('/')
  async function leave() {
    return !changed || (await askStudio('放棄尚未儲存的分類設定？', 'discard'))
  }
  async function start(path: string) {
    if (!(await leave())) return
    create(path)
    fail('')
    set({ ...empty, name: '' })
    requestAnimationFrame(() => document.getElementById('branchName')?.focus())
  }
  const current = { active, target, form, docs, moving }
  const source = useRef('')
  const [hint, mark] = useState('')
  const row = (p: string) => ({
    active: p,
    target: p,
    form: { ...empty, ...data[p], name: p.split('/').at(-1)! },
    docs: affected(p),
    moving: false,
  })
  async function save(
    remove = false,
    { active, target, form, docs, moving } = current,
    order?: string[],
  ) {
    if (!config || busy || !s.editable) return
    wait(true)
    fail('')
    const project = s.project
    try {
      const plan = planCategories(config.raw, files, active, target, form, remove, order)
      if (remove && !(await askStudio('此分類沒有文章或子分類。將從寫作選單移除。', 'remove', active)))
        return
      if (
        moving &&
        !(await askStudio(
          '同步更新 ' + docs.length + ' 篇文章和下層分類。文章網址保持不變，分類網址可能變更。',
          'category',
          active +
            ' → ' +
            target +
            '\n' +
            docs
              .slice(0, 8)
              .map((e) => e.title)
              .join('\n') +
            (docs.length > 8 ? '\n…' : ''),
        ))
      )
        return
      const patches = [{ path: categoryFile, version: config.version, raw: plan.raw }]
      if (moving && !remove)
        for (const e of docs) {
          const doc = await api('read', e.path)
          if (doc.version !== e.version) throw Error('文章已變更，請重新讀取。')
          const categories = [...target.split('/'), ...e.categories.slice(active.split('/').length)]
          patches.push({ path: e.path, version: e.version, raw: updateFields(doc.raw, { categories }) })
        }
      if (s.project !== project) return
      if (s.pending.some((d) => patches.some((p) => p.path === d.path)))
        throw Error('請先儲存受影響的分頁，再套用變更。')
      await api('save', patches)
      await s.refresh()
      const next = await api('read', categoryFile)
      load(next)
      store(plan.data)
      show(remove ? '' : target, plan.data)
      if (!remove) {
        find('')
        expand([
          ...new Set([
            ...expanded,
            ...target.split('/').map((_, i) => target.split('/').slice(0, i).join('/')),
          ]),
        ])
      }
      s.notice('已儲存分類設定，更新 ' + (patches.length - 1) + ' 篇文章')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (imeKey(event) || document.querySelector('dialog[open],.actionMenu')) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        event.stopPropagation()
        if (changed && form.name.trim()) void save()
      }
    }
    window.addEventListener('keydown', keyboard, true)
    return () => window.removeEventListener('keydown', keyboard, true)
  })
  function reset() {
    source.current = ''
    mark('')
  }
  async function place(from: string, where: string, side: 'before' | 'after' | 'inside') {
    reset()
    if (!from || from === where || where.startsWith(from + '/') || busy || !(await leave())) return
    const dest = side === 'inside' ? where : where.split('/').slice(0, -1).join('/')
    const to = [dest, from.split('/').at(-1)].filter(Boolean).join('/')
    const ordered = children(dest).filter((n) => n !== from)
    ordered.splice(
      side === 'inside' ? ordered.length : ordered.indexOf(where) + Number(side === 'after'),
      0,
      to,
    )
    await save(false, { ...row(from), target: to, moving: from !== to }, ordered)
    requestAnimationFrame(() =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.branchRow .grow'))
        .find((b) => b.title === to)
        ?.focus(),
    )
  }
  function side(e: React.DragEvent) {
    const r = e.currentTarget.getBoundingClientRect(),
      y = (e.clientY - r.top) / r.height
    return y < 0.3 ? 'before' : y > 0.7 ? 'after' : 'inside'
  }
  function actions(p: string, path: string) {
    const list = children(path),
      index = list.indexOf(p)
    const rename = async () => {
      if (!busy && (await leave())) {
        show(p)
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>('#branchName:enabled,#branchLabel')?.select(),
        )
      }
    }
    const remove = async () => {
      if (await leave()) await save(true, row(p))
    }
    const up = index > 0 ? () => place(p, list[index - 1], 'before') : undefined
    const down = index + 1 < list.length ? () => place(p, list[index + 1], 'after') : undefined
    return {
      onContextMenu: (e: React.MouseEvent) => {
        if (!busy)
          menuAt(e, [
            ['重新命名', rename, 'F2'],
            ['新增子分類', () => start(p)],
            up && ['上移', up, 'Alt+↑'],
            down && ['下移', down, 'Alt+↓'],
            !!path && ['移到最上層', () => place(p, '', 'inside')],
            ['移除空分類', remove, 'Del'],
          ])
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (busy || imeKey(e.nativeEvent)) return
        const fn =
          e.key === 'F2'
            ? rename
            : e.key === 'Delete'
              ? remove
              : e.altKey && e.key === 'ArrowUp'
                ? up
                : e.altKey && e.key === 'ArrowDown'
                  ? down
                  : undefined
        if (fn) {
          e.preventDefault()
          e.stopPropagation()
          if (!e.repeat) void fn()
        }
      },
      draggable: !busy && s.editable,
      onDragStart: (e: React.DragEvent) => {
        source.current = p
        e.dataTransfer.setData('application/x-asterquire-category', p)
        e.dataTransfer.effectAllowed = 'move'
        mark('drag')
      },
      onDragEnd: reset,
      onDragOver: (e: React.DragEvent) => {
        const from = source.current
        if (!from || p === from || p.startsWith(from + '/')) {
          mark('drag')
          return
        }
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        mark(side(e) + ':' + p)
      },
      onDrop: (e: React.DragEvent) => {
        if (!source.current) return
        e.preventDefault()
        void place(source.current, p, side(e))
      },
      'data-drop': hint.endsWith(':' + p) ? hint.split(':')[0] : undefined,
    }
  }
  function tree(path = '', depth = 0): React.ReactNode {
    return children(path)
      .filter((p) => !q || visible.some((v) => v === p || v.startsWith(p + '/')))
      .map((p) => {
        const inner = children(p).length > 0,
          open = !!q || expanded.includes(p)
        return (
          <div key={p}>
            <div
              {...actions(p, path)}
              className={'row branchRow ' + (active === p ? 'picked' : '')}
              style={{ paddingLeft: depth * 14 }}
            >
              {inner ? (
                <button
                  title={(open ? '收合' : '展開') + p}
                  aria-expanded={open}
                  disabled={!!q}
                  onClick={() => expand(open ? expanded.filter((x) => x !== p) : [...expanded, p])}
                >
                  {open ? '▾' : '▸'}
                </button>
              ) : (
                <span style={{ width: 26 }} />
              )}
              <button
                className="grow"
                title={p}
                onClick={async () => {
                  if (await leave()) show(p)
                }}
              >
                {p.split('/').at(-1)} <small>{data[p]?.label || data[p]?.tab}</small>
              </button>
              <small>{affected(p).length}</small>
            </div>
            {inner && open && tree(p, depth + 1)}
          </div>
        )
      })
  }
  return (
    <div>
      <div className="row wrap">
        <input
          type="search"
          className="grow"
          placeholder="搜尋原名、顯示名稱、Tab 或網址"
          value={query}
          onChange={(e) => find(e.target.value)}
        />
        <button disabled={!config || busy} onClick={() => start('')}>
          ＋ 主分類
        </button>
        <button
          onClick={async () => {
            if (await leave()) s.go('list', 'all', true)
          }}
        >
          批次移動文章
        </button>
        <button
          onClick={async () => {
            if (await leave()) s.open(categoryFile)
          }}
        >
          開啟原始碼
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="categoryRoom">
        <section className="box branchTree">
          <small className="mut">拖到列邊緣排序，拖到中央移入分類。右鍵可移回最上層。</small>
          {tree()}
          {!visible.length && <p>找不到分類</p>}
        </section>
        <section className="box branchEdit">
          {active || parent !== null ? (
            <>
              <div className="row">
                <h3 className="grow">{active || '新增至 ' + (parent || '最上層')}</h3>
                {active && (
                  <button disabled={busy} onClick={() => start(active)}>
                    ＋ 子分類
                  </button>
                )}
              </div>
              {(['name', 'label', 'tab', 'slug'] as const).map((k, i) => (
                <label key={k}>
                  {tr(['原名 · 同步變更文章分類', '顯示名稱', '首頁 Tab', '網址代號'][i])}
                  <input
                    id={k === 'name' ? 'branchName' : k === 'label' ? 'branchLabel' : undefined}
                    aria-label={(active || '新分類') + ' ' + k}
                    value={form[k]}
                    disabled={busy || (k === 'name' && ['Fragments', 'Fiction'].includes(active))}
                    placeholder={tr(['必要', '預設使用原名', '預設使用顯示名稱', '預設由原名產生'][i])}
                    onChange={(e) => {
                      set({ ...form, [k]: e.target.value })
                    }}
                  />
                </label>
              ))}
              <p className="mut">
                空分類可供寫作時選用，有文章後才會顯示在網站。更改原名或網址可能影響舊分類連結。
              </p>
              <div className="row wrap">
                <button
                  className="primary"
                  disabled={busy || !s.editable || !changed || !form.name.trim()}
                  onClick={() => save()}
                >
                  儲存分類
                </button>
                <button disabled={busy} onClick={() => show(key)}>
                  取消
                </button>
                {active &&
                  !docs.length &&
                  !children(active).length &&
                  !['Fragments', 'Fiction'].includes(active) && (
                    <button disabled={busy || changed} onClick={() => save(true)}>
                      移除空分類
                    </button>
                  )}
              </div>
              {active && <h4>此分類與子分類 · {docs.length} 篇</h4>}
              {docs.map((d) => (
                <button
                  className="item"
                  key={d.id}
                  onClick={async () => {
                    if (await leave()) s.open(d.path)
                  }}
                >
                  {d.title}
                  <small>{d.categories.join(' › ')}</small>
                </button>
              ))}
            </>
          ) : (
            <p>展開左側分類，選取要編輯的項目。也可以先建立一個主分類。</p>
          )}
        </section>
      </div>
    </div>
  )
}
