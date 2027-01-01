import { useEffect, useRef, useState } from 'react'
import { Copy, ExternalLink, UserRound } from 'lucide-react'
import { api } from './studio'
import { isEnglish } from './i18n'
import type { Input, Results } from '../shared/api'
import { LinuxKeyring } from './LinuxKeyring'

type Account = Results['githubApp']
type Props = {
  screen: 'setup' | 'connect' | 'workspace'
  disabled?: boolean
  onPending?: (active: boolean) => void
  onSelect?: (appMode: boolean) => void
  onChange: () => void | Promise<void>
}
type Problem = 'status' | 'start' | 'expired' | 'denied' | 'browser' | 'change' | 'refresh' | 'retrying'
const t = (zh: string, en: string) => (isEnglish() ? en : zh)
const problem = (issue: Problem) =>
  ({
    status: t('無法讀取登入狀態，請重試。', 'Could not read the sign-in status. Try again.'),
    start: t(
      '無法取得登入碼，請檢查網路後再試。',
      'Could not get a sign-in code. Check your connection and try again.',
    ),
    expired: t(
      '登入碼已過期。請重新取得登入碼。',
      'This code expired. Request another code to sign in.',
    ),
    denied: t(
      '登入未完成。請檢查連線、帳號和授權，再重新登入。',
      'Sign-in did not finish. Check your connection, account and approval, then try again.',
    ),
    browser: t(
      '無法開啟瀏覽器，請檢查系統的預設瀏覽器。',
      'Could not open GitHub. Check your default browser.',
    ),
    change: t('無法變更登入狀態，請重新檢查。', 'Could not change the sign-in state. Check again.'),
    refresh: t('已變更登入狀態。請重新檢查環境。', 'Sign-in state changed. Recheck the environment.'),
    retrying: t(
      '暫時無法確認授權。工作室會依 GitHub 指定的間隔重試。',
      'Waiting for GitHub. Studio will retry at the requested interval.',
    ),
  })[issue]

function DeviceCode({
  account,
  open,
  cancel,
  disabled,
}: {
  account: Account
  open: () => void
  cancel: () => void
  disabled: boolean
}) {
  const [now, tick] = useState(Date.now)
  const [copied, setCopied] = useState<boolean>()
  useEffect(() => {
    const timer = window.setInterval(() => tick(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const remaining = Math.max(0, Math.ceil((account.expiresAt - now) / 1000))
  const time = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0')
  async function copy() {
    try {
      const active = await api('githubApp', { action: 'copy' })
      setCopied(active.code === account.code)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="githubDevice">
      <p>
        {t(
          '僅在 github.com/login/device 輸入下方登入碼，確認 GitHub 帳號和 Asterquire Studio 授權。請勿分享登入碼。',
          'Enter this code only at github.com/login/device. Check the account and approve Asterquire Studio. Keep the code private.',
        )}
      </p>
      <div className="row wrap">
        <code dir="ltr">{account.code}</code>
        <button type="button" disabled={disabled || !remaining} onClick={copy}>
          <Copy />
          {copied === true
            ? t('已複製', 'Copied')
            : copied === false
              ? t('重試複製', 'Retry copy')
              : t('複製登入碼', 'Copy code')}
        </button>
        {copied === false && (
          <small role="alert">
            {t(
              '剪貼簿暫時無法寫入，請重試或選取登入碼複製。',
              'Clipboard unavailable. Retry or select and copy the code.',
            )}
          </small>
        )}
      </div>
      <div className="row wrap">
        <button className="active" type="button" disabled={disabled || !remaining} onClick={open}>
          <ExternalLink />
          {t('開啟 GitHub', 'Open GitHub')}
        </button>
        <button type="button" disabled={disabled} onClick={cancel}>
          {t('取消登入', 'Cancel sign-in')}
        </button>
        <small>
          {t('等待授權 · ', 'Waiting for approval · ')}
          <time>{time}</time>
        </small>
      </div>
    </div>
  )
}

export function GitHubAccount({ screen, disabled, onPending, onSelect, onChange }: Props) {
  const workspace = screen === 'workspace'
  const [account, setAccount] = useState<Account>()
  const [expanded, expand] = useState(screen !== 'connect')
  const [appMode, preferApp] = useState(false)
  const [remember, keep] = useState(false)
  const [keyring, setKeyring] = useState<Results['linuxKeyring']>(null)
  const [keyringBusy, setKeyringBusy] = useState(false)
  const [keyringFailed, setKeyringFailed] = useState(false)
  const keyringRequest = useRef(0)
  const canRemember = keyring?.available ?? !!account?.canRemember
  async function updateKeyring(arg: Input['linuxKeyring']) {
    const id = ++keyringRequest.current
    setKeyringBusy(true)
    setKeyringFailed(false)
    try {
      const next = await api('linuxKeyring', arg)
      if (keyringRequest.current !== id) return
      setKeyring(next)
      if (next?.available === false) keep(false)
    } catch {
      if (keyringRequest.current === id) setKeyringFailed(true)
    } finally {
      if (keyringRequest.current === id) setKeyringBusy(false)
    }
  }
  useEffect(() => {
    if (account && expanded && appMode && !account.code) void updateKeyring({ action: 'status' })
  }, [account, expanded, appMode])
  const [working, wait] = useState(false)
  const [issue, report] = useState<Problem>()
  // A cancellation or navigation invalidates an in-flight poll, including a
  // late approval of an earlier device code. Only the main process holds tokens.
  const generation = useRef(0)
  const pending = useRef(false)
  // Changing the login invalidates the startup check, even on cancellation.
  // Keep site actions locked until a fresh check has run.
  const needsCheck = useRef(false)
  const callbacks = useRef({ onPending, onSelect, onChange })
  callbacks.current = { onPending, onSelect, onChange }
  function block(value: boolean) {
    pending.current = value
    callbacks.current.onPending?.(value || needsCheck.current)
  }
  function select(value: boolean) {
    preferApp(value)
    callbacks.current.onSelect?.(value)
  }
  async function status(after?: Problem) {
    const id = ++generation.current
    try {
      const next = await api('githubApp', { action: 'status' })
      if (id !== generation.current) return
      setAccount(next)
      const signing = !!next.code
      if (signing && screen === 'connect') needsCheck.current = true
      select(next.enabled || signing || screen === 'setup' || (!workspace && !!after))
      block(signing)
      if (signing) expand(true)
      report(signing && after === 'denied' ? 'retrying' : after)
    } catch {
      if (id !== generation.current) return
      setAccount(undefined)
      block(false)
      report('status')
    }
  }
  useEffect(() => {
    void status()
    return () => {
      generation.current++
      if (pending.current) void api('githubApp', { action: 'cancel' }).catch(() => {})
    }
  }, [])
  async function finish(next: Account) {
    generation.current++
    report(undefined)
    setAccount(next)
    keep(false)
    select(next.enabled)
    block(false)
    try {
      await callbacks.current.onChange()
    } catch {
      report('refresh')
    }
  }
  async function change(action: 'start' | 'cancel' | 'logout' | 'cli', expired = false) {
    if (workspace && (action === 'logout' || action === 'cli')) return
    const id = ++generation.current
    wait(true)
    report(undefined)
    if (screen === 'connect') needsCheck.current = true
    block(true)
    try {
      const next = await api(
        'githubApp',
        action === 'start' ? { action, remember: canRemember && remember } : { action },
      )
      if (id !== generation.current) return
      if (action === 'cancel') {
        setAccount(next)
        block(false)
        if (expired) report('expired')
      } else if (action === 'start' && next.code) {
        setAccount(next)
      } else if (action === 'start' && !next.login) {
        await status('start')
      } else await finish(next)
    } catch {
      if (id === generation.current) await status(action === 'start' ? 'start' : 'change')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (!account?.code) return
    const id = generation.current
    const remaining = Math.max(0, account.expiresAt - Date.now())
    // Schedule only one request, then use the interval returned by GitHub.
    // Expiry remains independent of a slow network response.
    const expires = window.setTimeout(() => {
      if (id === generation.current) void change('cancel', true)
    }, remaining)
    const poll = window.setTimeout(
      async () => {
        if (id !== generation.current || Date.now() >= account.expiresAt) return
        try {
          const next = await api('githubApp', { action: 'poll' })
          if (id !== generation.current) return
          if (next.code) {
            report((previous) => (previous === 'retrying' ? undefined : previous))
            setAccount({ ...next })
          } else if (next.enabled && next.login) await finish(next)
          else await status('denied')
        } catch {
          if (id === generation.current)
            await status(Date.now() >= account.expiresAt ? 'expired' : 'denied')
        }
      },
      Math.max(1, account.interval),
    )
    return () => {
      window.clearTimeout(expires)
      window.clearTimeout(poll)
    }
  }, [account])
  async function browser(action: 'install' | 'open') {
    const id = generation.current
    report(undefined)
    try {
      await api('githubApp', { action })
    } catch {
      if (id === generation.current) report('browser')
    }
  }

  if (!account && !issue) return null
  const signing = !!account?.code
  const busy = !!disabled || working || keyringBusy
  const signedIn = !!(account?.enabled && account.login)
  const help = t(
    '要更換帳號、切換模式或登出，請先儲存並關閉工作室，重新開啟後在連接網站前操作。',
    'To change accounts, switch modes or sign out, save and quit Studio. Reopen it and manage sign-in before opening a site.',
  )
  return (
    <section
      className="githubAccount"
      tabIndex={-1}
      aria-label={t('GitHub 登入方式', 'GitHub sign-in method')}
    >
      <div className="row wrap">
        <UserRound />
        <strong className="grow">
          {screen === 'setup' && !account?.enabled
            ? t('建議使用 GitHub App', 'GitHub App recommended')
            : t('目前 · ', 'Current · ') + (account?.enabled ? 'GitHub App' : 'Git + gh')}
          {signedIn ? ' · @' + account.login : ''}
          {signedIn &&
            !expanded &&
            !account.remembered &&
            (canRemember
              ? t(' · 僅本次登入', ' · Session only')
              : t(' · 系統安全儲存不可用，僅本次登入', ' · Secure storage unavailable, session only'))}
        </strong>
        {screen === 'connect' && account && !account.enabled && !expanded && (
          <button
            type="button"
            disabled={busy || signing || needsCheck.current}
            onClick={() => {
              expand(true)
              select(true)
            }}
          >
            {t('設定 GitHub App（推薦）', 'Set up GitHub App (recommended)')}
          </button>
        )}
        {screen === 'connect' && (
          <button
            type="button"
            aria-expanded={expanded}
            disabled={busy || signing || needsCheck.current}
            onClick={() => expand(!expanded)}
          >
            {expanded ? t('收合', 'Close') : t('管理登入', 'Manage sign-in')}
          </button>
        )}
      </div>
      {issue && <p role="alert">{problem(issue)}</p>}
      {issue === 'status' && (
        <button type="button" disabled={busy} onClick={() => void status()}>
          {t('重試', 'Retry')}
        </button>
      )}
      {account && expanded && (
        <>
          {!workspace && !signing && (
            <div
              role="group"
              className="row wrap githubModes"
              aria-label={t('選擇登入方式', 'Choose sign-in method')}
            >
              <button type="button" disabled={busy} aria-pressed={appMode} onClick={() => select(true)}>
                GitHub App
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={!appMode}
                onClick={() => select(false)}
              >
                Git + gh
              </button>
            </div>
          )}
          {!appMode ? (
            <p>
              {t(
                '建議使用 GitHub App，免設定提交身分與 HTTPS 登入。若要切換，請在開啟網站前選擇 GitHub App。Git + gh 沿用現有設定。',
                'We recommend GitHub App for automatic commit identity and HTTPS sign-in. Choose it before opening a site. Git + gh keeps your existing setup.',
              )}
            </p>
          ) : (
            <>
              <p>
                {t(
                  '仍需安裝 Git。工作室透過 HTTPS 連線，使用 GitHub 登入名稱和 ID+登入名稱@users.noreply.github.com 提交，不必設定 gh、SSH 或 Git 身分。',
                  'Git is still required. Studio uses HTTPS, your GitHub login and ID+login@users.noreply.github.com for commits. No gh, SSH or manual Git identity setup is needed.',
                )}
              </p>
              <p>
                {t(
                  '在 GitHub 安裝 Asterquire Studio，只選需要的網站來源庫。使用 Asterquire Cloud 時，也要選取獨立的私人設定庫。',
                  'Install Asterquire Studio on GitHub and select your site repositories. For Asterquire Cloud, also select the separate private settings repository.',
                )}
              </p>
              <button
                data-repair="grant"
                type="button"
                disabled={busy}
                onClick={() => void browser('install')}
              >
                <ExternalLink />
                {t('安裝或選擇儲存庫', 'Install or choose repositories')}
              </button>
              {!canRemember && (
                <small role="status">
                  {t(
                    '系統安全儲存不可用，登入只會保留在記憶體。',
                    'Secure storage unavailable. Sign-in will be kept in memory only.',
                  )}
                </small>
              )}
              {!signing && keyring && (
                <LinuxKeyring
                  status={keyring}
                  update={updateKeyring}
                  disabled={busy}
                  failed={keyringFailed}
                />
              )}
              {signing ? (
                <DeviceCode
                  key={account.code}
                  account={account}
                  disabled={busy}
                  open={() => void browser('open')}
                  cancel={() => void change('cancel')}
                />
              ) : (
                <>
                  {signedIn && (
                    <p role="status">
                      {account.remembered
                        ? t('已在這台裝置記住登入。', 'Sign-in saved on this device.')
                        : t(
                            '僅本次工作階段有效，退出後需重新登入。',
                            'Signed in for this session only. Sign in again after quitting.',
                          )}
                    </p>
                  )}
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={remember && canRemember}
                      disabled={!canRemember || busy}
                      onChange={(e) => keep(e.target.checked)}
                    />
                    {signedIn
                      ? t('重新授權後記住登入', 'Remember after reauthorizing')
                      : t('在這台裝置記住登入', 'Remember my sign-in on this device')}
                  </label>
                  {workspace && (
                    <p>
                      {t(
                        '請以同一個 GitHub 帳號重新授權。',
                        'Reauthorize with the same GitHub account.',
                      )}
                    </p>
                  )}
                  <div className="row wrap">
                    <button
                      className="active"
                      type="button"
                      disabled={busy}
                      data-repair="account"
                      onClick={() => void change('start')}
                    >
                      {working
                        ? t('處理中…', 'Working…')
                        : signedIn || workspace
                          ? t('重新授權', 'Reauthorize')
                          : t('使用 GitHub App 登入', 'Sign in with GitHub App')}
                    </button>
                    {signedIn && !workspace && (
                      <button type="button" disabled={busy} onClick={() => void change('logout')}>
                        {t('登出工作室', 'Sign out of Studio')}
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          )}
          {!appMode && account.enabled && !workspace && (
            <button type="button" disabled={busy} onClick={() => void change('cli')}>
              {t('切回 Git + gh', 'Switch to Git + gh')}
            </button>
          )}
          {workspace && <small>{help}</small>}
        </>
      )}
      {needsCheck.current && !signing && !working && (
        <>
          <p>
            {t(
              '連接網站前，請完成登入、切回 Git + gh 或重新檢查目前的登入。',
              'Before opening a site, sign in, switch to Git + gh or recheck the current sign-in.',
            )}
          </p>
          <button type="button" disabled={busy} onClick={() => void callbacks.current.onChange()}>
            {t('重新檢查登入', 'Recheck sign-in')}
          </button>
        </>
      )}
    </section>
  )
}
