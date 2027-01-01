import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { BellRing, ExternalLink, X } from 'lucide-react'
import type { Results, Input } from '../shared/api'
import { api } from './studio'
import { isEnglish } from './i18n'
import { renderReleaseNotes } from './release-markdown'
import './release-notes.css'
const t = (zh: string, en: string) => (isEnglish() ? en : zh)
let snapshot: Results['updates'] | undefined
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}
function useUpdates() {
  return useSyncExternalStore(subscribe, () => snapshot)
}
let pending = false
// Manual checks always show the result in the panel. Only the launch check
// may raise a reminder, even if an ignored version is restored manually.
let reminderVersion = ''
async function run(action: Input['updates']) {
  if (pending) return
  pending = true
  if (snapshot) {
    snapshot = { ...snapshot, busy: true }
    listeners.forEach((f) => f())
  }
  try {
    snapshot = await api('updates', action)
    if (action === 'start' && snapshot.notify) reminderVersion = snapshot.available?.version || ''
    if (!snapshot.notify) reminderVersion = ''
  } catch {
    if (snapshot) snapshot = { ...snapshot, busy: false, state: 'error' }
  } finally {
    pending = false
    listeners.forEach((f) => f())
  }
}
function watchLanguage(update: () => void) {
  const observer = new MutationObserver(update)
  observer.observe(document.documentElement, { attributeFilter: ['lang'] })
  return () => observer.disconnect()
}
function ReleaseNotes({ text }: { text: string }) {
  const html = useMemo(() => renderReleaseNotes(text), [text])
  const [failed, setFailed] = useState(false)
  return (
    <>
      <div
        className="releaseNotes"
        role="region"
        aria-label={t('更新內容', 'Release notes')}
        tabIndex={0}
        onClick={(event) => {
          const link = (event.target as Element).closest('a[href]')
          if (!link) return
          event.preventDefault()
          setFailed(false)
          void api('browse', link.getAttribute('href')!).catch(() => setFailed(true))
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {failed && <p role="alert">{t('無法開啟瀏覽器', 'Could not open your browser.')}</p>}
    </>
  )
}

export function UpdateReminder() {
  const state = useUpdates()
  const [hidden, hide] = useState(false)
  useSyncExternalStore(watchLanguage, isEnglish)
  useEffect(() => {
    void run('start')
  }, [])
  if (hidden || !state?.notify || !state.available || reminderVersion !== state.available.version)
    return null
  const title = t('有新版 Asterquire Studio', 'Asterquire Studio update available')
  const close = t('本次不再提醒', 'Dismiss for this session')
  return (
    <section
      className="updateReminder"
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          hide(true)
        }
      }}
      style={{
        position: 'fixed',
        left: 18,
        bottom: 45,
        zIndex: 45,
        width: 'min(410px, calc(100vw - 36px))',
        maxHeight: 'calc(100vh - 64px)',
        overflow: 'auto',
        padding: '12px 16px 16px',
        borderRadius: 12,
        background: 'var(--side)',
        color: 'var(--text)',
        border: '1px solid var(--accent)',
        boxShadow: '0 8px 32px #0005',
      }}
    >
      <div className="row">
        <BellRing aria-hidden="true" className="accent" />
        <strong className="grow" role="status">
          {title} · v{state.available.version}
        </strong>
        <button type="button" title={close} aria-label={close} onClick={() => hide(true)}>
          <X />
        </button>
      </div>
      <p style={{ margin: '6px 0 12px', fontSize: 13 }}>
        {t('目前版本', 'Current version')} · v{state.current}
        {' · '}
        {state.downloaded
          ? t('已下載並核對 SHA-256', 'Download verified with SHA-256')
          : state.state === 'waiting'
            ? t('安裝檔尚未上架', 'Installer pending')
            : t('不會自動安裝', 'Manual installation only')}
      </p>
      {state.cached && (
        <p>{t('暫時無法連線，顯示上次查到的版本。', 'Offline. Showing the last known update.')}</p>
      )}
      {state.available.notes.trim() && (
        <details className="releaseDetails">
          <summary>{t('更新內容', 'Release notes')}</summary>
          <ReleaseNotes text={state.available.notes} />
        </details>
      )}
      {state.readOnly && (
        <p>
          {t(
            '更新偏好無法讀取，僅可關閉本次提醒。',
            'Preferences unavailable. You can still dismiss this reminder for this session.',
          )}
        </p>
      )}
      {state.state === 'error' && (
        <p role="alert">
          {t(
            '操作未完成，請重試或關閉本次提醒。',
            'Action failed. Retry or dismiss this reminder for this session.',
          )}
        </p>
      )}
      <div className="row wrap">
        <button type="button" className="active" disabled={state.busy} onClick={() => void run('open')}>
          <ExternalLink />
          {t('查看更新', 'View release')}
        </button>
        {!state.readOnly && (
          <>
            <button type="button" disabled={state.busy} onClick={() => hide(true)}>
              {t('下次啟動提醒', 'Remind on next launch')}
            </button>
            <button type="button" disabled={state.busy} onClick={() => void run('skip')}>
              {t('忽略此版本', 'Ignore this version')}
            </button>
          </>
        )}
      </div>
    </section>
  )
}
export function UpdatePanel() {
  const state = useUpdates()
  useEffect(() => {
    if (!snapshot) void run('status')
  }, [])
  const messages: Record<string, string> = {
    unchecked: t('尚未檢查', 'Not checked'),
    current: t('目前沒有更新', 'Up to date'),
    available: t('有新版本', 'Update available'),
    waiting: t('此平台的安裝檔尚未上架', 'Waiting for this platform’s installer'),
    offline: t('暫時無法連線，稍後可重試', 'Unavailable. Try again later.'),
    empty: t('尚未取得公開發行資訊', 'No public release information yet.'),
    rate: t('GitHub 限流，請稍後再試', 'GitHub rate limit reached. Try later.'),
    failed: t(
      '下載中斷或校驗失敗，已移除暫存檔',
      'Interrupted or invalid download. Temporary file discarded.',
    ),
    saved: t('已下載並核對 SHA-256', 'Downloaded and verified SHA-256'),
    error: t('操作失敗，請檢查權限', 'Check permissions and retry.'),
  }
  const available = state?.available
  const manual = state && ['pacman', 'deb', 'rpm'].includes(state.install)
  const cache = state && ['windows', 'appimage'].includes(state.install)

  return (
    <fieldset
      disabled={!state || state.busy}
      style={{ minWidth: 0, border: '1px solid var(--line)', borderRadius: 10, textAlign: 'left' }}
    >
      <legend>
        {t('版本更新', 'Software updates')} · {state?.install} {state?.arch}
      </legend>
      <p role="status">{!state || state.busy ? t('處理中…', 'Working…') : messages[state.state]}</p>
      <div className="row wrap">
        <button type="button" onClick={() => void run('check')}>
          {t('立即檢查更新', 'Check for updates')}
        </button>
        <button type="button" onClick={() => void run('open')}>
          GitHub Releases ↗
        </button>
      </div>
      {state?.readOnly && (
        <p>
          {t('無法讀取更新偏好，保留原檔。', 'Update preferences unreadable. Original file retained.')}
        </p>
      )}
      {available && (
        <>
          <h4>v{available.version}</h4>
          {available.notes.trim() && <ReleaseNotes text={available.notes} />}
          {state?.cached && <p>{t('上次查到的版本', 'Last known update')}</p>}
          {state && !state.readOnly && available.version !== state.ignored && (
            <button type="button" onClick={() => void run('skip')}>
              {t('忽略此版本', 'Ignore this version')}
            </button>
          )}
        </>
      )}
      {state?.ignored && !state.readOnly && (
        <div className="row wrap">
          <span>
            {t('已忽略', 'Ignored')} · v{state.ignored}
          </span>
          <button type="button" onClick={() => void run('unskip')}>
            {t('取消忽略', 'Undo ignore')}
          </button>
        </div>
      )}
      {state?.install === 'dmg' && (
        <p>
          {t(
            '請從 GitHub Releases 下載 Apple Silicon DMG，核對 SHA-256 後儲存並退出 Studio，再替換「應用程式」中的舊版。此版本未經 Apple 公證。',
            'Download the Apple Silicon DMG from GitHub Releases and verify its SHA-256. Save your work and quit Studio before replacing it in Applications. This build is not notarized by Apple.',
          )}
        </p>
      )}
      {manual && (
        <p>
          {t(
            '請核對下載與來源，使用系統套件管理器更新。',
            'Verify the download and use the system package manager.',
          )}
        </p>
      )}
      {cache && (
        <>
          <label className="row">
            <input
              type="checkbox"
              checked={state.automatic}
              disabled={state.readOnly}
              onChange={() => void run('toggle')}
            />
            {t('自動下載有 SHA-256 的安裝檔', 'Auto-download installers with SHA-256')}
          </label>
          <p>
            {t(
              '校驗碼無法證明發行者身分。請確認來源、存稿並退出後手動安裝。',
              'Checksums cannot identify the publisher. Verify the source, save, quit and install manually.',
            )}
          </p>
          {state.downloaded ? (
            <button type="button" onClick={() => void run('show')}>
              {t('顯示下載檔案', 'Show downloaded file')}
            </button>
          ) : (
            available?.file?.digest?.startsWith('sha256:') && (
              <button type="button" onClick={() => void run('download')}>
                {t('下載並核對', 'Download and verify')}
              </button>
            )
          )}
        </>
      )}
    </fieldset>
  )
}
