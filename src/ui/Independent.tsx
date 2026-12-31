import { navigationFile } from '../shared/composer'
import { askStudio } from './Confirm'
import { useEffect, useState } from 'react'
import { Camera, Play, Square, Gamepad2, FileCode, FolderSync } from 'lucide-react'
import { api, useStudio } from './studio'
import type { Entry } from '../shared/model'
import type { Results } from '../shared/api'
export function gameRoute(path: string) {
  return /^source\/public\/(.+)\/index\.html$/.exec(path)?.[1]
}
export function Independent({ games }: { games: Entry[] }) {
  const s = useStudio(),
    [status, report] = useState<Results['playback']>(null),
    [waiting, busy] = useState(false)

  useEffect(() => {
    let valid = true,
      timer: number
    async function check() {
      const current = await api('playback', 'status')
      if (!valid) return
      report(current)
      if (current?.running) timer = window.setTimeout(check, 800)
    }
    if (!waiting) void check()
    return () => {
      valid = false
      clearTimeout(timer)
    }
  }, [waiting])
  async function run(route: string, camera: boolean) {
    if (
      camera &&
      !(await askStudio(
        '允許本次 /' +
          route +
          '/ 互動測試使用攝影機？只開啟信任的網站包。關閉視窗即可停止，麥克風保持關閉。',
        'camera',
      ))
    )
      return
    busy(true)
    try {
      report(await api('playGame', { route, camera }))
    } finally {
      busy(false)
    }
  }
  const [nav, menu] = useState(false),
    [wide, full] = useState(false),
    [noindex, hide] = useState(false)
  const layoutFile = navigationFile(s.entries)
  const hasMenu = s.entries.some((x) => x.path === layoutFile)
  const [route, set] = useState('games/'),
    [title, name] = useState(''),
    [plan, review] = useState<Results['plan']>(null)
  const pick = async (type: 'folder' | 'zip') => {
    review(null)
    review(await api('plan', { route, type }))
  }
  return (
    <>
      {(games.length > 0 || status) && (
        <section className="box gameList">
          <h3>
            <Gamepad2 />
            互動網站包
          </h3>
          <p className="mut">
            使用已儲存的檔案，在獨立視窗執行。預設關閉攝影機，封鎖外部連線。僅開啟信任的內容。
          </p>
          {games.map((e) => {
            const key = gameRoute(e.path)!
            return (
              <div key={key} className="row wrap gameRow">
                <div className="grow">
                  <b>/{key}/</b>
                  <small>index.html</small>
                </div>
                <button onClick={() => s.open(e.path)}>
                  <FileCode />
                  入口原始碼
                </button>
                <button
                  disabled={!s.editable}
                  onClick={() => {
                    review(null)
                    set(key)
                    document.getElementById('gameRoute')?.focus()
                  }}
                >
                  <FolderSync />
                  更新網站包
                </button>
                <button
                  disabled={!s.editable || waiting}
                  onClick={() => run(key, false)}
                  className="primary"
                >
                  <Play />
                  互動測試
                </button>
                <button disabled={!s.editable || waiting} onClick={() => run(key, true)}>
                  <Camera />
                  含攝影機測試
                </button>
              </div>
            )
          })}
          {status && (
            <div className="gameResult">
              <div className="row wrap">
                <strong role="status">
                  {status.failed ? '載入失敗' : status.running ? '測試中' : '已停止'} · /{status.route}/
                </strong>
                <span className="grow">
                  {status.running && (status.camera ? '允許攝影機' : '攝影機關閉')} · 已載入{' '}
                  {status.loaded} 次 · 缺檔 {status.missing.length}
                </span>
                {status.running && (
                  <button onClick={async () => report(await api('playback', 'stop'))}>
                    <Square />
                    停止測試
                  </button>
                )}
              </div>
              {status.missing.map((n) => (
                <p key={n} className="warn">
                  載入失敗 · {n}
                </p>
              ))}
              {status.blocked.length > 0 && (
                <details>
                  <summary>封鎖的外部來源 · {status.blocked.length}</summary>
                  <pre>{status.blocked.join('\n')}</pre>
                </details>
              )}
            </div>
          )}
        </section>
      )}
      <div className="box gameImport">
        <div className="row wrap">
          <h3 className="grow">建立獨立頁面</h3>
          {hasMenu && <button onClick={() => s.open(layoutFile, 'compose')}>只加導覽連結 ↗</button>}
        </div>
        <p className="mut">
          可以直接連到已有頁面、文章或外站。需要新網址時才建立頁面。匯入網站包和建立 Astro
          頁請使用不同路徑。
        </p>
        <label htmlFor="gameRoute">網址路徑</label>
        <input
          id="gameRoute"
          value={route}
          onChange={(e) => {
            review(null)
            set(e.target.value)
          }}
          placeholder="games/my-project"
        />
        <div className="row wrap">
          <button disabled={!s.editable} onClick={() => pick('folder')}>
            匯入 HTML 資料夾
          </button>
          <button disabled={!s.editable} onClick={() => pick('zip')}>
            選擇 ZIP
          </button>
        </div>
        {plan && (
          <section>
            <p>
              入口 /{plan.route}/index.html · {plan.count} 檔案 · {(plan.bytes / 1048576).toFixed(2)} MB
            </p>
            {(
              [
                ['新增', plan.added],
                ['覆蓋', plan.updated],
                ['保留舊檔', plan.retained],
                ['已解析相依檔', plan.linked],
                ['待確認相依檔', plan.missing],
                ['外部與跨目錄來源', plan.external],
                ['解析提醒', plan.issues],
              ] as const
            ).map(([key, files]) => (
              <details key={key}>
                <summary>
                  {key} · {files.length}
                </summary>
                <pre>{files.join('\n')}</pre>
              </details>
            ))}
            <p>檔案會公開。請確認來源可信，避免加入私密資料。匯入不會自動執行遊戲。</p>
            <button
              className="primary"
              disabled={!s.editable || (!plan.added.length && !plan.updated.length)}
              onClick={async () => {
                if (
                  !(await askStudio(
                    '寫入 source/public/' + plan.route + ' 並取代列出的同名檔案？',
                    'site',
                  ))
                )
                  return
                await s.stop()
                s.entries = await api('apply', plan.id)
                review(null)
                s.notice('已匯入網站包')
              }}
            >
              {plan.added.length || plan.updated.length ? '確認匯入' : '內容相同'}
            </button>
          </section>
        )}
        <h4>自訂 Astro 頁</h4>
        <div className="row wrap">
          <label>
            <input
              type="checkbox"
              checked={nav}
              disabled={!hasMenu}
              onChange={(e) => menu(e.target.checked)}
            />
            同時加入導覽
          </label>
          <label>
            <input type="checkbox" checked={wide} onChange={(e) => full(e.target.checked)} />
            寬版
          </label>
          <label>
            <input type="checkbox" checked={noindex} onChange={(e) => hide(e.target.checked)} />
            不讓搜尋引擎索引
          </label>
        </div>
        <small>
          {nav ? '會同時更新導覽與頁面。' : '以網址開啟，不會自動出現在導覽列。'}未列出及 noindex
          的內容仍會公開。
        </small>
        <div className="row">
          <input value={title} onChange={(e) => name(e.target.value)} placeholder="自訂 Astro 頁標題" />
          <button
            disabled={!s.editable || !title.trim()}
            onClick={async () => {
              if (nav && s.tabs.some((t) => t.path === layoutFile))
                return s.notice('請先儲存並關閉開啟中的導覽檔案，再建立含導覽的頁面。')
              try {
                const navVersion = nav ? (await api('read', layoutFile)).version : undefined
                const d = await api('newPage', { route, title, navVersion, wide, noindex })
                await s.refresh()
                await s.open(d.path)
              } catch (error) {
                s.notice(error instanceof Error ? error.message : '建立頁面失敗')
              }
            }}
          >
            建立 Astro 頁
          </button>
        </div>
      </div>
    </>
  )
}
