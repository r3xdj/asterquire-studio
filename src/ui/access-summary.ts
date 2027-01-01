import type { Results } from '../shared/api'
import { isEnglish } from './i18n'
const t = (zh: string, en: string) => (isEnglish() ? en : zh)

export function accessSummary(info: Results['gitAccess']) {
  const appMode = info.appMode
  const signIn = t(
    '請在「本機環境」以相同帳號重新授權 GitHub App。',
    'Reauthorize GitHub App with the same account in Local environment.',
  )
  const grant = t(
    '請在 GitHub App 安裝設定中選取此儲存庫，並核對帳號權限。',
    'Select this repository in the GitHub App installation and check account permissions.',
  )
  const readIssue =
    info.readFailure === 'https'
      ? t(
          'Git 無法取得有效的 HTTPS 憑證。建議使用 GitHub App，或本次使用 GitHub CLI。',
          'Git could not authenticate over HTTPS. Use GitHub App or try GitHub CLI for this session.',
        )
      : info.readFailure === 'timeout'
        ? t(
            '遠端讀取逾時。請檢查連線並重試。',
            'Remote read timed out. Check your connection and retry.',
          )
        : info.readFailure === 'network'
          ? t('暫時無法連上遠端。', 'Cannot reach the remote.')
          : ''
  const transport = info.kind === 'https' ? 'HTTPS' : info.kind === 'ssh' ? 'SSH' : 'Git'
  const rows = [
    [
      t('提交身分', 'Commit identity'),
      appMode
        ? info.commit
          ? t('使用 GitHub 登入名稱與 noreply 信箱。', 'GitHub login and noreply email.')
          : signIn
        : info.commit
          ? t(
              '已設定，簽署與掛鉤仍待提交時確認。',
              'Configured. Signing and hooks are checked on commit.',
            )
          : t('請設定 Git user.name 與 user.email。', 'Configure Git user.name and user.email.'),
    ],
    [
      appMode ? 'GitHub App' : 'GitHub CLI',
      {
        verified: '@' + info.account,
        signedOut: appMode
          ? signIn
          : t('未登入，請執行 gh auth login。', 'Sign in with gh auth login.'),
        unavailable: t('待連線驗證。', 'Waiting for GitHub.'),
        unused: t('非 GitHub.com 遠端。', 'Not a GitHub.com remote.'),
      }[info.gh],
    ],
    [
      transport,
      info.login
        ? '@' + info.login
        : appMode
          ? signIn
          : info.sessionHelper
            ? t(
                '本次使用 GitHub CLI，不寫入 Git 設定。',
                'Using GitHub CLI for this session. Git settings are unchanged.',
              )
            : info.viaCli
              ? t(
                  '已設定 gh 助手。Git 實際帳號仍待伺服器確認。',
                  'gh helper configured. Git account remains unverified.',
                )
              : info.kind === 'https'
                ? t(
                    'Git 自行選擇憑證，無法從 gh 登入推定帳號。',
                    'Git selects credentials independently of gh.',
                  )
                : info.kind === 'ssh'
                  ? t(
                      '未能辨識帳號，請檢查 SSH 金鑰與主機設定。',
                      'Account unknown. Check your SSH key and host configuration.',
                    )
                  : t('使用遠端指定的傳輸方式。', 'Using the configured Git transport.'),
    ],
    [
      t('遠端讀取', 'Remote read'),
      readIssue ||
        {
          ok: t('成功', 'Succeeded'),
          offline: t('離線待驗', 'Offline, pending'),
          denied: appMode
            ? grant
            : t('拒絕，請檢查 URL 和 Git 登入。', 'Denied. Check URL and Git credentials.'),
          unknown: t('無法確認，請檢查 origin 與網路。', 'Unknown. Check origin and network access.'),
        }[info.read],
    ],
    [
      'Push URL',
      info.same
        ? info.remote
        : t(
            '缺少 origin、含登入資訊，或抓取與推送目標不同。',
            'Missing origin, embedded credentials, or different fetch and push URLs.',
          ),
    ],
    [
      t('倉庫寫入', 'Repository write'),
      {
        allowed: appMode
          ? t('帳號有寫入權限，Git 推送仍待驗。', 'Account has write access. Git push is unverified.')
          : t(
              'gh 帳號有寫入權限，Git 推送仍待驗。',
              'gh account has write access. Git push is unverified.',
            ),
        denied: appMode
          ? grant
          : t(
              'gh 帳號沒有寫入權限，請核對協作者設定。',
              'No write access for gh. Check collaborator permissions.',
            ),
        unknown: t(
          '無法確認。僅成功讀取不能證明可寫入。',
          'Unknown. A successful read does not prove write access.',
        ),
      }[info.write],
    ],
    [
      'main',
      {
        pr: t('需要另開分支並提交 PR。', 'Open a pull request from a separate branch.'),
        restricted: t(
          '有保護規則，請先核對必要檢查與審核。',
          'Protected. Check required reviews and status checks.',
        ),
        none: t('未發現保護規則。', 'No branch rules reported.'),
        unknown: t('規則未能確認。', 'Rules unknown.'),
      }[info.rule] +
        ' ' +
        {
          changed: t('遠端版本不同，請先檢視差異', 'Remote changed. Review differences.'),
          diverged: t('兩端已有不同提交', 'History has diverged'),
          behind: t(
            '遠端有其他提交，請先檢視差異再安全快轉。',
            'Review incoming changes before fast-forwarding.',
          ),
          equal: t('與遠端相同。', 'Up to date.'),
          ahead: t('本機有待推送提交。', 'Outgoing commits.'),
          unborn: t('遠端尚無 main。', 'No remote main yet.'),
          unknown: '',
        }[info.relation],
    ],
  ]
  const warning = !info.same
    ? rows[4][1]
    : info.gh === 'signedOut' || info.gh === 'unavailable'
      ? rows[1][1]
      : info.mismatch
        ? appMode
          ? signIn
          : t(
              'SSH 與 gh 的帳號不同。請核對金鑰或使用 gh auth switch。',
              'SSH and gh accounts differ. Check your key or use gh auth switch.',
            )
        : info.read !== 'ok'
          ? rows[3][1]
          : info.write === 'denied'
            ? rows[5][1]
            : info.rule === 'pr' || ['behind', 'changed', 'diverged'].includes(info.relation)
              ? rows[6][1]
              : ''
  return {
    warning,
    rows,
    confirmation: rows
      .slice(1)
      .map((row) => row.join(' · '))
      .join('\n'),
  }
}
