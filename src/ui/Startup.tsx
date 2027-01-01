import { SetupTools } from './SetupTools'
import { createContext, useEffect, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Copy, RefreshCw } from 'lucide-react'
import { api, app } from './studio'
import { GitHubAccount } from './GitHubAccount'
import { isEnglish, setLanguage } from './i18n'
import type { Results } from '../shared/api'
import './startup.css'

function text(zh: string, en: string) {
  return isEnglish() ? en : zh
}
function Command({ value }: { value: string }) {
  const [copied, set] = useState<boolean>()
  return (
    <div className="row setupCommand">
      <code className="grow">{value}</code>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set(true)
          } catch {
            set(false)
          }
        }}
      >
        <Copy />
        {copied === undefined
          ? text('複製', 'Copy')
          : copied
            ? text('已複製', 'Copied')
            : text('請手動複製', 'Select to copy')}
      </button>
    </div>
  )
}

function Checks({ report: p, appMode }: { report: Results['startup']; appMode: boolean }) {
  const missing = text(
    '找不到指令，請安裝並確認 PATH。',
    'Command unavailable. Install it and check PATH.',
  )
  const install = (id: string, pkg: string) =>
    p.win
      ? ['winget install --exact --id ' + id]
      : p.mac
        ? ['brew install ' + pkg.replace('github-cli', 'gh')]
        : ['sudo pacman -S --needed ' + pkg, 'sudo apt install ' + pkg.replace('github-cli', 'gh')]
  const nodeInstall = p.win
    ? ['Start-Process https://nodejs.org/en/download/archive/v24.24.0']
    : p.mac
      ? ['brew install node@24', 'export PATH="$(brew --prefix node@24)/bin:$PATH"']
      : ['sudo pacman -S --needed nodejs-lts-krypton npm', 'nvm install 24']
  const row = (title: string, ok: boolean, detail: string, commands: string[] = []) => (
    <div className="setupRow">
      {ok ? <CircleCheck className="ok" /> : <CircleAlert className="accent" />}
      <strong>{title}</strong>
      <div>
        {detail}
        {!ok && commands.map((value) => <Command key={value} value={value} />)}
      </div>
    </div>
  )
  const configured = text('已設定', 'Configured')
  const nodeSource = p.bundled ? text('內附', 'Bundled') : text('系統', 'System')
  const system = p.systemNode || text('未偵測到', 'Unavailable')
  return (
    <>
      {row(
        'Node.js',
        p.compatible,
        nodeSource +
          ' · ' +
          (p.activeNode || missing) +
          (p.bundled ? text('　系統 · ', '　System · ') + system : '') +
          (p.compatible
            ? ''
            : text(
                '　請重新安裝含 Node.js 的 Studio，或從 nodejs.org 安裝 24.x。',
                '　Reinstall Studio with its runtime, or install 24.x from nodejs.org.',
              )),
        nodeInstall,
      )}
      {row(
        'npm',
        !!p.npm,
        p.npm ||
          text(
            '請另外安裝 npm，或安裝含 npm 的 Node.js。',
            'Install npm separately or install Node.js with npm.',
          ),
        p.win || p.mac ? nodeInstall : install('', 'npm'),
      )}
      {row('Git', !!p.git, p.git || missing, install('Git.Git', 'git'))}
      {appMode
        ? row(
            'GitHub App',
            p.appMode && p.authenticated,
            !p.appMode
              ? text('請先取得登入碼並完成授權。', 'Request a sign-in code and approve Studio.')
              : p.authenticated
                ? text('已核對帳號及提交身分。', 'Account and commit identity verified.')
                : text('請確認連線並重新授權。', 'Check your connection and reauthorize.'),
          )
        : !p.appMode && (
            <>
              {row('GitHub CLI', !!p.gh, p.gh || missing, install('GitHub.cli', 'github-cli'))}
              {row(
                'user.name',
                p.identity.name,
                p.identity.name
                  ? configured
                  : text(
                      '將 NAME 換成要顯示在提交紀錄的名稱。',
                      'Replace NAME with your public commit name.',
                    ),
                ['git config --global user.name "NAME"'],
              )}
              {row(
                'user.email',
                p.identity.email,
                p.identity.email
                  ? configured
                  : text(
                      '將 EMAIL 換成 GitHub 已驗證或 noreply 信箱。',
                      'Replace EMAIL with your verified or GitHub noreply address.',
                    ),
                ['git config --global user.email "EMAIL"'],
              )}
              {row(
                text('GitHub 登入', 'GitHub login'),
                p.authenticated,
                p.offline
                  ? text('離線，使用上次認證紀錄。', 'Offline. Using the previous verification.')
                  : p.authenticated
                    ? text('已核對目前帳號。', 'Active account verified.')
                    : p.auth === 'unavailable'
                      ? text(
                          '目前無法連線驗證。這部裝置第一次使用此帳號須連線。',
                          'GitHub unavailable. This device needs a connection to verify this account once.',
                        )
                      : text(
                          '請先安裝 gh，再登入 GitHub.com 或更新已失效的登入。',
                          'Install gh, then sign in to GitHub.com or renew an expired login.',
                        ),
                ['gh auth login --hostname github.com', 'gh auth status --hostname github.com'],
              )}
            </>
          )}
      {!p.writable &&
        row(
          text('本機設定', 'Local settings'),
          false,
          text(
            '請確認 Studio 的設定資料夾可寫入且仍有空間。',
            'Check write access and disk space in the Studio settings folder.',
          ),
        )}
    </>
  )
}

export const RecheckSignIn = createContext<() => void>(() => {})
export function Startup({ children }: { children: ReactNode }) {
  const [report, show] = useState<Results['startup']>()
  const [busy, wait] = useState(true)
  const [failed, fail] = useState(false)
  const [appMode, selectApp] = useState<boolean>()
  const [authorizing, authorize] = useState(false)
  const [, refresh] = useState(0)
  async function retry() {
    wait(true)
    fail(false)
    try {
      const result = await api('startup', null)
      app.githubPending = result.offline
      show(result)
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void retry()
  }, [])
  function recheckSignIn() {
    if (app.project) return
    show(undefined)
    selectApp(undefined)
    authorize(false)
    void retry()
  }
  useEffect(() => {
    if (!report?.offline) return
    // Keep the editor mounted even if an account expires during this session.
    let running = false
    let active = true
    const check = async () => {
      if (running || !navigator.onLine || !app.githubPending) return
      running = true
      try {
        const result = await api('startup', null)
        if (active && result.ready && !result.offline) {
          app.githubPending = false
          app.connectivity(true)
          show(result)
        }
      } catch {
        /* retry when the connection returns */
      } finally {
        running = false
      }
    }
    window.addEventListener('online', check)
    const timer = window.setInterval(check, 60_000)
    return () => {
      active = false
      window.removeEventListener('online', check)
      window.clearInterval(timer)
    }
  }, [report])
  if (report?.ready)
    return <RecheckSignIn.Provider value={recheckSignIn}>{children}</RecheckSignIn.Provider>
  return (
    <main className="intro">
      <section className="setupPanel" aria-busy={busy}>
        <div className="setupBanner">
          <div className="row">
            <img width="36" height="36" alt="" src="./asterquire.png" />
            <strong className="grow">Asterquire Studio</strong>
            <button
              onClick={() => {
                setLanguage(isEnglish() ? 'zh-TW' : 'en')
                refresh((n) => n + 1)
              }}
            >
              {text('English', '繁體中文')}
            </button>
          </div>
          <h1>
            {busy
              ? text('正在檢查寫作環境…', 'Checking your writing environment…')
              : text('完成設定即可開始寫作', 'Finish setup to start writing')}
          </h1>
        </div>
        {!window.studio.practice && report && (
          <GitHubAccount
            screen="setup"
            disabled={busy}
            onPending={authorize}
            onSelect={selectApp}
            onChange={retry}
          />
        )}
        {failed && (
          <p role="alert">{text('檢查失敗，請重試。', 'Setup check failed. Please retry.')}</p>
        )}
        {report && (
          <>
            <p>
              {report.win
                ? text(
                    '可在下方安裝缺少的工具，或手動使用 PowerShell。',
                    'Install missing tools below or use PowerShell.',
                  )
                : report.mac
                  ? text(
                      'macOS 開發模式使用系統 Node.js。以下範例以 Homebrew 安裝。',
                      'Development on macOS uses system Node.js. These commands use Homebrew.',
                    )
                  : text(
                      '安裝範例請依發行版選擇 pacman 或 apt。也可用 nvm 安裝 Node.js。',
                      'Choose pacman or apt according to your distribution. You can also install Node.js with nvm.',
                    )}{' '}
              {text(
                '若剛更新 PATH，請關閉並重新啟動 Studio。',
                'After changing PATH, quit and reopen Studio.',
              )}
            </p>
            <Checks report={report} appMode={appMode ?? report.appMode} />
            <SetupTools
              report={{ ...report, appMode: appMode ?? report.appMode }}
              disabled={busy || authorizing || window.studio.practice}
              onRetry={retry}
            />
          </>
        )}
        {(!busy || report) && (
          <div className="row setupActions">
            <small className="grow">
              {text(
                '首次驗證需連線。之後可離線寫作，提交與推送由你決定。',
                'Connect once to verify. You can then write offline and choose when to commit and push.',
              )}
            </small>
            <button className="primary" disabled={busy || authorizing} onClick={retry}>
              <RefreshCw />
              {text('重新檢查', 'Check again')}
            </button>
          </div>
        )}
      </section>
    </main>
  )
}
