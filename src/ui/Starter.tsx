import { InstallSite } from './InstallSite'
import { useState } from 'react'
import { FolderOpen, ArrowUpRight, Plus, Undo2 } from 'lucide-react'
import { api } from './studio'
import { isEnglish, tr } from './i18n'
import type { Input, Results } from '../shared/api'
import './starter.css'
import { ThemeReview } from './ThemeReview'

type Props = {
  site: string
  busy: boolean
  ready: boolean
  onBusy: (busy: boolean) => void
  onReady: (path: string) => void
}
export const folderPath = (value: string) => value.trim().replace(/^"(.+)"$/, '$1')
export function Starter({ site, busy, ready, onBusy, onReady }: Props) {
  const [mode, setMode] = useState<'example' | 'blank' | 'upgrade'>('example')
  const [source, setSource] = useState('')
  const [target, setTarget] = useState('')
  const [name, setName] = useState('my-site')
  const [error, setError] = useState('')
  const [dependencies, report] = useState<Results['inspect']>()
  const [result, show] = useState<Results['starter']>()
  const plan = result?.root === site ? result?.plan : undefined
  const en = isEnglish()
  const upgrade = mode === 'upgrade'
  const parent = folderPath(target)
  const destination = parent
    ? parent.replace(/[\\/]$/, '') + (parent.includes('\\') ? '\\' : '/') + name
    : ''
  const invalidName = !name.trim() || /[/\\:*?"<>|\x00-\x1f]|[. ]$|^\s/.test(name)
  const complete = !upgrade && !!result && !result.plan
  const install = (navigator.platform.startsWith('Win') ? 'npm.cmd' : 'npm') + ' ci --include=optional'
  const clear = () => {
    show(undefined)
    report(undefined)
    setError('')
  }
  async function task(work: () => Promise<void>, preserve = false) {
    if (busy) return
    onBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      if (!preserve) show(undefined)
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
        source: folderPath(source),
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
          ? 'Select a trusted Asterquire Theme checkout at a verified release or commit. Look for theme.files.json in its root.'
          : '請選擇已核對版本或提交的 Asterquire Theme 本機副本。根目錄應有 theme.files.json。'}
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
              {result?.compatibility && (
                <ThemeReview report={result.compatibility} conflict={!!plan.conflicts.length} />
              )}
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
                disabled={busy || !ready || !!plan.conflicts.length || result?.compatibility?.blocked}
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
          <small className="mut">
            {en
              ? 'Choose an existing folder outside the theme. Studio creates the folder named below inside it.'
              : '請選擇主題以外、已存在的上層資料夾。Studio 會在裡面建立下方命名的新資料夾。'}
          </small>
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
          {invalidName && (
            <p role="alert">
              {en
                ? 'Use a single folder name without special characters or surrounding spaces.'
                : '請填寫單一資料夾名稱，避開特殊符號與前後空白。'}
            </p>
          )}
          <button
            type="button"
            disabled={busy || complete || !folderPath(source) || !parent || invalidName}
            onClick={() => run(mode)}
          >
            <Plus />
            {en ? 'Create in a new folder' : '建立至新資料夾'}
          </button>
        </>
      )}
      {busy && <p role="status">{en ? 'Please wait…' : '處理中…'}</p>}
      {result && !result.plan && (
        <div className="starterNext" role="status">
          <strong>
            {upgrade ? (en ? 'Theme changed' : '主題已變更') : en ? 'Site created' : '新站已建立'} ·
            Theme {result.version}
          </strong>
          <code>{result.root}</code>
          <p>
            {en
              ? 'You can write now. Check the dependencies below to install missing packages for preview.'
              : '已可開始寫作。需要預覽時，請按下方按鈕檢查，就能安裝缺少的套件。'}
          </p>
          <code>{install}</code>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              task(async () => {
                report(undefined)
                report(await api('inspect', result.root))
              }, true)
            }
          >
            {en ? 'Check site dependencies' : '檢查網站相依套件'}
          </button>
          {dependencies && (
            <InstallSite
              key={dependencies.root}
              report={dependencies}
              disabled={busy || site !== result.root}
              onBusy={onBusy}
              onResult={report}
            />
          )}
          {dependencies && (
            <p>
              {dependencies.installed && !dependencies.mismatch.length
                ? en
                  ? 'Site dependencies are ready for preview.'
                  : '網站相依套件已就緒，可以預覽。'
                : en
                  ? 'Dependencies are missing or incompatible. Check Node 24 and your connection, then retry in this folder. You can keep your site.'
                  : '套件尚未裝齊或版本不符。請確認 Node 24 和網路連線，再於此資料夾重試，不必重建網站。'}
            </p>
          )}
          <p>
            {en
              ? 'Inspect the site below. Enable trust only after checking the path, then enter Studio.'
              : '請在下方檢查網站，核對路徑後再勾選信任並進入工作室。'}
          </p>
        </div>
      )}
      {error && <p role="alert">{tr(error)}</p>}
    </details>
  )
}
