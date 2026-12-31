import { tr } from './i18n'
import { useState } from 'react'
const presets = [
  ['zh-TW', '繁體中文（台灣）'],
  ['zh-HK', '繁體中文（香港）'],
  ['zh-Hant', '繁體中文'],
  ['zh-CN', '簡體中文（中國）'],
  ['zh-Hans', '簡體中文'],
  ['en', 'English'],
  ['en-US', 'English (US)'],
  ['en-GB', 'English (UK)'],
  ['ja', '日本語'],
  ['ko', '한국어'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
  ['es', 'Español'],
  ['it', 'Italiano'],
  ['pt-BR', 'Português (Brasil)'],
  ['vi', 'Tiếng Việt'],
  ['id', 'Bahasa Indonesia'],
  ['th', 'ไทย'],
  ['ru', 'Русский'],
  ['ar', 'العربية'],
]
export function FeedLanguage({
  value,
  initial,
  inherit = false,
  change,
}: {
  value: string
  initial: string
  inherit?: boolean
  change: (value: string) => void
}) {
  const custom = (code: string) => !(inherit && !code) && !presets.some(([k]) => k === code)
  const [manual, set] = useState(custom(value))
  return (
    <div className={'feedLanguage' + (value !== initial ? ' touched' : '')}>
      <label>
        {tr(inherit ? '訂閱語言' : '語言')}
        <select
          aria-label={tr(inherit ? '訂閱語言' : '語言')}
          value={manual ? 'other' : value}
          onChange={(e) => {
            const code = e.currentTarget.value
            set(code === 'other')
            if (code !== 'other') change(code)
          }}
        >
          {inherit && <option value="">{tr('跟隨網站語言')}</option>}
          {presets.map(([k, name]) => (
            <option value={k} key={k}>
              {name} · {k}
            </option>
          ))}
          <option value="other">自訂語言代碼…</option>
        </select>
      </label>
      <button
        type="button"
        title="還原開啟時的語言"
        disabled={value === initial && manual === custom(initial)}
        onClick={() => {
          set(custom(initial))
          change(initial)
        }}
      >
        還原語言
      </button>
      {manual && (
        <label>
          自訂語言代碼
          <input
            autoFocus
            aria-label="自訂語言代碼"
            spellCheck={false}
            value={value}
            placeholder="例如 zh-Hant-TW"
            onChange={(e) => change(e.currentTarget.value)}
          />
        </label>
      )}
      <small>
        {inherit
          ? 'RSS 和 Atom 共用訂閱語言，文章保留原文。'
          : '標示這份訂閱的主要語言。RSS 和 Atom 可分別設定，不會翻譯文章。'}
      </small>
    </div>
  )
}
