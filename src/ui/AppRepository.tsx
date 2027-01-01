import { useEffect, useState } from 'react'
import { api, useStudio } from './studio'
import { isEnglish, tr } from './i18n'
import type { Results } from '../shared/api'

type Download = { busy: boolean; onBusy: (value: boolean) => void; onReady: (path: string) => void }
function RepositoryPicker({ download }: { download?: Download }) {
  const studio = useStudio()
  const project = studio.project
  const [list, show] = useState<Results['repositories']>()
  const [selected, choose] = useState('')
  const [message, note] = useState('')
  const [pending, wait] = useState(false)
  const [consent, confirm] = useState(false)
  const repo = list?.find((item) => String(item.id) === selected)
  const t = (zh: string, en: string) => (isEnglish() ? en : zh)
  const disabled = pending || download?.busy
  const load = async (apply: boolean) => {
    wait(true)
    download?.onBusy(true)
    note('')
    try {
      if (!apply) {
        choose('')
        confirm(false)
        show(await api('repositories', null))
        return
      }
      if (!repo || !consent) return
      const result = await api('appRepository', {
        action: download ? 'download' : 'link',
        name: repo.name,
        id: repo.id,
        workspace: project?.root || '',
        confirm: true,
      })
      if (!result) return
      if (download) download.onReady(result)
      else if (project && studio.project === project) {
        const report = await api('environment', null)
        if (studio.project !== project) return
        Object.assign(project, report, { writable: project.writable })
        studio.update()
        await studio.gitAction('status')
        studio.notice(
          t(
            '已連接私人倉庫。尚未提交或上傳。',
            'Private repository connected. Nothing has been committed or uploaded.',
          ),
        )
      }
      show(undefined)
      confirm(false)
    } catch (e) {
      note(
        tr(
          String((e as Error).message)
            .split('Error: ')
            .at(-1)!,
        ),
      )
    } finally {
      wait(false)
      download?.onBusy(false)
    }
  }
  return (
    <details className="box appRepo">
      <summary>
        {download
          ? t('從 GitHub 下載私人網站', 'Download a private site from GitHub')
          : t('連接空白的私人倉庫', 'Connect an empty private repository')}
      </summary>
      <p>
        {download
          ? t(
              '選擇已有 Asterquire Theme 的私人庫。只下載 main，不會執行網站程式。',
              'Choose a private Asterquire Theme repository. Studio downloads main without running site code.',
            )
          : t(
              '先在 GitHub 建立空白私人庫，略過 README、授權與 .gitignore。僅會設定本機 main 和 origin。',
              'Create an empty private repository on GitHub. Skip the README, license and .gitignore. This only sets up local main and origin.',
            )}
      </p>
      <div className="row wrap">
        <button
          type="button"
          disabled={disabled}
          onClick={() => void api('githubApp', { action: 'install' }).catch(studio.notice)}
        >
          {t('選擇授權倉庫', 'Grant repository access')}
        </button>
        <button type="button" disabled={disabled} onClick={() => void load(false)}>
          {pending
            ? t('處理中…', 'Working…')
            : t('列出可寫入的私人庫', 'List writable private repositories')}
        </button>
      </div>
      {list &&
        (list.length === 0 ? (
          <p>
            {t(
              '找不到符合的私人庫。請在 GitHub 確認已完成安裝、選取此庫及允許寫入，再更新清單。',
              'No matching private repositories. Check the installation, repository selection and write access on GitHub, then refresh the list.',
            )}
          </p>
        ) : (
          <div>
            <p>
              <select
                aria-label="GitHub repository"
                disabled={disabled}
                value={selected}
                onChange={(e) => {
                  choose(e.target.value)
                  confirm(false)
                  note('')
                }}
              >
                <option value="">{t('選擇網站來源庫', 'Choose a site repository')}</option>
                {list.map((item) => (
                  <option key={item.id} value={String(item.id)}>
                    {item.name}
                  </option>
                ))}
              </select>
            </p>
            {repo && (
              <>
                <p>
                  <label>
                    <input
                      type="checkbox"
                      checked={consent}
                      disabled={disabled}
                      onChange={(e) => confirm(e.target.checked)}
                    />
                    {download
                      ? t(
                          '我會選擇私人資料夾。新的子資料夾將包含 main 的全部歷史，可能含草稿、上鎖原稿與密碼表。',
                          'I will choose a private folder. The new subfolder will contain all main history, possibly including drafts, protected sources and password tables.',
                        )
                      : t(
                          '確認將本站連到所選庫。提交及推送時會另行確認。',
                          'Link this site to the selected repository. Commits and pushes require separate confirmation.',
                        )}
                  </label>
                </p>
                <button type="button" disabled={disabled || !consent} onClick={() => void load(true)}>
                  {download
                    ? t('選擇資料夾並下載', 'Choose folder and download')
                    : t('確認連接', 'Connect repository')}
                </button>
              </>
            )}
          </div>
        ))}
      {message && <p role="alert">{message}</p>}
    </details>
  )
}

export function DownloadSite(props: Download) {
  const [available, set] = useState(false)
  useEffect(() => {
    void api('githubApp', { action: 'status' })
      .then((s) => set(s.enabled && !!s.login))
      .catch(() => {})
  }, [])
  return available ? <RepositoryPicker download={props} /> : null
}
export function ConnectOrigin() {
  return <RepositoryPicker />
}
