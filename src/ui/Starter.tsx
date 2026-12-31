import { useState } from 'react'
import { FolderOpen, ArrowUpRight, Plus, Undo2 } from 'lucide-react'
import { api } from './studio'
import { isEnglish, tr } from './i18n'
import type { Input, Results } from '../shared/api'
import './starter.css'

type Props = {
  site: string
  busy: boolean
  ready: boolean
  onBusy: (busy: boolean) => void
  onReady: (path: string) => void
}
export function Starter({ site, busy, ready, onBusy, onReady }: Props) {
  const [mode, setMode] = useState<'example' | 'blank' | 'upgrade'>('example')
  const [source, setSource] = useState('')
  const [target, setTarget] = useState('')
  const [name, setName] = useState('my-site')
  const [error, setError] = useState('')
  const [result, show] = useState<Results['starter']>()
  const plan = result?.root === site ? result?.plan : undefined
  const en = isEnglish()
  const upgrade = mode === 'upgrade'
  const destination = target
    ? target.replace(/[\\/]$/, '') + (target.includes('\\') ? '\\' : '/') + name
    : ''
  const clear = () => {
    show(undefined)
    setError('')
  }
  async function task(work: () => Promise<void>) {
    if (busy) return
    onBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      show(undefined)
      setError(String(e).split('Error: ').pop() || String(e))
    } finally {
      onBusy(false)
    }
  }
  function run(action: Input['starter']['action']) {
    return task(async () => {
      const next = await api('starter', {
        action,
        root: upgrade ? site : destination,
        source,
        token: result?.token,
      })
      show(next)
      if (!next.plan) onReady(next.root)
    })
  }
  function folder(label: string, value: string, update: (next: string) => void) {
    return (
      <label>
        {label}
        <span className="row">
          <input
            type="text"
            value={value}
            disabled={busy}
            onChange={(e) => {
              update(e.target.value)
              clear()
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              task(async () => {
                const path = await api('choose', null)
                if (path) {
                  update(path)
                  clear()
                }
              })
            }
          >
            <FolderOpen />
            {en ? 'Browse' : '瀏覽'}
          </button>
        </span>
      </label>
    )
  }
  return (
    <details className="siteStarter">
      <summary>{en ? 'Create a site or update a theme' : '建立新站或更新主題'}</summary>
      <div className="row wrap">
        {(['example', 'blank', 'upgrade'] as const).map((value, i) => (
          <button
            type="button"
            key={value}
            aria-pressed={mode === value}
            className={mode === value ? 'active' : ''}
            disabled={busy}
            onClick={() => {
              setMode(value)
              clear()
            }}
          >
            {
              (en
                ? ['Example site', 'Blank site', 'Update or restore']
                : ['示例站', '空白站', '升級與回退'])[i]
            }
          </button>
        ))}
      </div>
      <p>
        {en
          ? 'Use a trusted copy of Asterquire Theme pinned to a specific release or commit.'
          : '請選擇已核對版本或提交的 Asterquire Theme 本機副本。'}
      </p>
      <button
        type="button"
        onClick={() =>
          void api('browse', 'https://github.com/r3xdj/astro-theme-asterquire').catch(() =>
            setError('https://github.com/r3xdj/astro-theme-asterquire'),
          )
        }
      >
        Asterquire Theme · GitHub <ArrowUpRight />
      </button>
      {folder(en ? 'Theme folder' : '主題資料夾', source, setSource)}
      {upgrade ? (
        <>
          <p>
            {en
              ? 'Check the existing site below before updating. Quit other editors first.'
              : '請先在下方檢查既有專案，並關閉其他編輯器。'}
          </p>
          <output>{site}</output>
          <div className="row wrap">
            <button type="button" disabled={busy || !source || !ready} onClick={() => run('plan')}>
              {en ? 'Review changes' : '預覽差異'}
            </button>
            <button type="button" disabled={busy || !ready} onClick={() => run('rollback')}>
              <Undo2 />
              {en ? 'Restore last backup' : '回退至上次備份'}
            </button>
          </div>
          {plan && (
            <>
              <b>
                {plan.from} → {plan.to}
              </b>
              <code>{plan.commit || (en ? 'Unverified local revision' : '尚未核定的本機版本')}</code>
              {(['conflicts', 'settings', 'changed', 'added', 'removed'] as const).map((key, i) => (
                <details key={key} open={key === 'conflicts' && !!plan.conflicts.length}>
                  <summary>
                    {
                      (en
                        ? ['Conflicts', 'Settings', 'Changed', 'Added', 'Removed']
                        : ['衝突', '設定', '修改', '新增', '移除'])[i]
                    }{' '}
                    · {plan[key].length}
                  </summary>
                  {plan[key].map((file, j) => (
                    <code key={j}>{file}</code>
                  ))}
                </details>
              ))}
              <button
                type="button"
                disabled={busy || !ready || !!plan.conflicts.length}
                onClick={() => run('apply')}
              >
                <ArrowUpRight />
                {en ? 'Back up and apply locally' : '建立備份並在本機套用'}
              </button>
            </>
          )}
        </>
      ) : (
        <>
          {folder(en ? 'Parent folder' : '新站存放位置', target, setTarget)}
          <label>
            {en ? 'New folder name' : '新資料夾名稱'}
            <input
              disabled={busy}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                clear()
              }}
            />
          </label>
          <output>{destination}</output>
          <button
            type="button"
            disabled={busy || !source || !target || !name.trim() || /[/\\]|^\.+$/.test(name)}
            onClick={() => run(mode)}
          >
            <Plus />
            {en ? 'Create in a new folder' : '建立至新資料夾'}
          </button>
        </>
      )}
      {busy && <p role="status">{en ? 'Please wait…' : '處理中…'}</p>}
      {result && !result.plan && (
        <p role="status">
          Theme {result.version} · {result.root}
          <br />
          {en
            ? 'You can start writing now. For preview, run this in the site folder.'
            : '現在可直接寫作。如需預覽，請在網站目錄執行下列指令。'}
          <code>npm ci --include=optional</code>
        </p>
      )}
      {error && <p role="alert">{tr(error)}</p>}
    </details>
  )
}
