import type { Input, Results } from '../shared/api'
import { isEnglish } from './i18n'

type Status = NonNullable<Results['linuxKeyring']>
const t = (zh: string, en: string) => (isEnglish() ? en : zh)
function backendLabel(name: Status['backend'] | Status['next']) {
  switch (name) {
    case 'auto':
      return t('自動偵測', 'Automatic')
    case 'kwallet6':
      return 'KWallet 6'
    case 'kwallet5':
      return 'KWallet 5'
    case 'kwallet':
      return 'KWallet'
    case 'gnome_libsecret':
    case 'gnome-libsecret':
      return 'GNOME Keyring (libsecret)'
    case 'basic_text':
      return t('basic_text（已停用）', 'basic_text (blocked)')
    case 'unknown':
      return t('未知（已停用）', 'Unknown (blocked)')
  }
}
export function LinuxKeyring({
  status,
  update,
  disabled,
  failed,
}: {
  status: Status
  update: (arg: Input['linuxKeyring']) => Promise<void>
  disabled: boolean
  failed: boolean
}) {
  const { backend, available, next, startup, override, matches } = status
  const pending = next !== startup
  const state =
    available === false
      ? 'unavailable'
      : matches === false
        ? 'mismatch'
        : available
          ? 'ready'
          : 'unchecked'
  const result = {
    unavailable: t(
      '金鑰庫不可用，登入僅保留於本次工作階段。',
      'Keyring unavailable. Sign-in is limited to this session.',
    ),
    mismatch: t(
      '未使用指定的金鑰庫，請確認桌面設定。',
      'The requested keyring was not selected. Check your desktop settings.',
    ),
    ready: t('金鑰庫可用。', 'The keyring is available.'),
    unchecked: t('尚未確認是否能記住登入。', 'Sign-in storage has not been checked.'),
  }[state]
  return (
    <details
      data-linux-keyring
      data-keyring-state={state}
      open={available === false || matches === false || undefined}
    >
      <summary>
        {t('Linux 金鑰庫', 'Linux keyring')} · {backendLabel(backend)} · {result}
      </summary>
      <p data-keyring-current={backend}>
        {t('目前使用', 'Current')} · {backendLabel(backend)}
      </p>
      {override && (
        <p data-keyring-override>
          {t(
            '啟動參數 --password-store 優先。若要套用下方選項，下次啟動請移除此參數。',
            'The --password-store launch option takes priority. Remove it on the next launch to use the preference below.',
          )}
        </p>
      )}
      <strong>{t('Hyprland 與 KWallet 6', 'Hyprland with KWallet 6')}</strong>
      <ol data-keyring-hyprland>
        <li>
          {t(
            '已安裝 KWallet 6，但沒有 Secret Service？請選「下次啟動使用 KWallet 6」，儲存工作並完全退出 Studio。',
            'Have KWallet 6 but no Secret Service? Choose “Use KWallet 6 next launch”, save your work and quit Studio completely.',
          )}
        </li>
        <li>
          {t(
            '如果 D-Bus 顯示 kwalletd6 可啟動，服務可能正等待應用程式呼叫。在同一個 Hyprland 工作階段開啟 KWalletManager，建立或解鎖預設錢包，再開啟 Studio。',
            'If D-Bus lists kwalletd6 as activatable, it may be waiting for an app to call it. Open KWalletManager in the same Hyprland session, create or unlock the default wallet, then open Studio.',
          )}
        </li>
        <li>
          {t(
            '回到這裡確認目前使用 KWallet 6，再按「重新檢查金鑰庫」。只在系統對話框輸入錢包密碼並允許 Studio 存取。檢查成功後勾選記住登入，重新授權 GitHub App。',
            'Return here, confirm KWallet 6 is selected and click “Check keyring again”. Enter the wallet password only in the system dialog and grant Studio access. Once available, select Remember and reauthorize GitHub App.',
          )}
        </li>
      </ol>
      <p>
        {t(
          '使用 KDE Plasma 6 時，可在「系統設定」搜尋 KWallet 並啟用 KDE 錢包。',
          'On KDE Plasma 6, search System Settings for KWallet to enable the KDE wallet.',
        )}
      </p>
      <p>
        {t(
          '在 GNOME，請先解鎖「密碼與金鑰」的登入金鑰圈。重新檢查時系統可能要求解鎖。',
          'On GNOME, unlock the Login keyring in Passwords and Keys. Checking availability may show a system unlock prompt.',
        )}
      </p>
      <button
        data-keyring-check
        type="button"
        disabled={disabled}
        onClick={() => void update({ action: 'check' })}
      >
        {t('重新檢查金鑰庫', 'Check keyring again')}
      </button>
      <p data-keyring-next={next}>
        {t('下次啟動', 'Next launch')} · {backendLabel(next)}
      </p>
      <div
        className="row wrap"
        role="group"
        aria-label={t('下次啟動使用的金鑰庫', 'Keyring for the next launch')}
      >
        {(['kwallet6', 'gnome-libsecret', 'auto'] as const).map((provider) => (
          <button
            type="button"
            key={provider}
            data-keyring-choice={provider}
            disabled={disabled || next === provider}
            aria-pressed={next === provider}
            className={next === provider ? 'active' : ''}
            onClick={() => void update({ action: 'choose', provider })}
          >
            {provider === 'kwallet6'
              ? t('下次啟動使用 KWallet 6', 'Use KWallet 6 next launch')
              : provider === 'auto'
                ? t('恢復自動偵測', 'Restore automatic detection')
                : t('使用 libsecret', 'Use libsecret')}
          </button>
        ))}
      </div>
      {failed && (
        <p role="alert">
          {t('無法更新金鑰庫設定，請稍後重試。', 'Could not update keyring settings. Try again.')}
        </p>
      )}
      {pending && (
        <p role="status" data-keyring-pending>
          {t(
            '已儲存選擇。請先儲存文章，完全退出 Studio 後再開啟。重開後再檢查金鑰庫。',
            'Preference saved. Save your work, quit Studio completely, then reopen it and check the keyring.',
          )}
        </p>
      )}
      <small>
        {t(
          '只變更這台裝置上的 Studio 設定。切換金鑰庫不會搬移原有登入資料，可能需要重新授權 GitHub App。',
          'This affects only Studio on this device. Changing keyrings does not move saved sign-ins. You may need to reauthorize GitHub App.',
        )}
      </small>
    </details>
  )
}
