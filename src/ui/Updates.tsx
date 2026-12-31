import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Results, Input } from '../shared/api'
import { api, app } from './studio'
import { isEnglish } from './i18n'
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
async function run(action: Input['updates']) {
  if (pending) return
  pending = true
  if (snapshot) {
    snapshot = { ...snapshot, busy: true }
    listeners.forEach((f) => f())
  }
  try {
    snapshot = await api('updates', action)
  } catch {
    if (snapshot) snapshot = { ...snapshot, busy: false, state: 'error' }
  } finally {
    pending = false
    listeners.forEach((f) => f())
  }
}
export function UpdateReminder() {
  const state = useUpdates()
  useEffect(() => {
    void run('start')
  }, [])
  if (!state?.notify || !state.available || state.busy || state.readOnly) return null
  return (
    <aside
      className="row wrap"
      style={{
        position: 'fixed',
        right: 18,
        bottom: 45,
        zIndex: 45,
        padding: 12,
        borderRadius: 12,
        background: 'var(--side)',
        border: '1px solid var(--line)',
        boxShadow: '0 8px 32px #0003',
      }}
      aria-live="polite"
    >
      <button
        type="button"
        onClick={() => {
          app.show('credits')
          void run('later')
        }}
      >
        {t('新版', 'New version')} · v{state.available.version}
      </button>
      <button type="button" onClick={() => void run('later')}>
        {t('明天提醒', 'Tomorrow')}
      </button>
      <button type="button" onClick={() => void run('skip')}>
        {t('略過此版', 'Skip version')}
      </button>
    </aside>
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
          <div
            style={{
              whiteSpace: 'pre-wrap',
              maxHeight: 145,
              overflow: 'auto',
              overflowWrap: 'anywhere',
            }}
          >
            {available.notes}
          </div>
          {state?.notify && !state.readOnly && (
            <button type="button" onClick={() => void run('skip')}>
              {t('略過此版', 'Skip version')}
            </button>
          )}
        </>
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
