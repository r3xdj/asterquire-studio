import { tr } from './i18n'
import { useState } from 'react'
import { findFont, stockGoogle } from '../shared/font-catalog'
import { type Appearance, fontNames } from '../shared/appearance-schema'
type Fonts = Appearance['fonts']
type Role = keyof Fonts

// Each recipe changes only named roles. Keep user sizing and exceptions.
const recipes: { label: string; roles: Partial<Record<Role, string>> }[] = [
  { label: '技術筆記', roles: { heading: 'Inter', article: 'Noto Sans TC', code: 'Fira Code' } },
  {
    label: '長篇閱讀',
    roles: { heading: 'Noto Serif TC', article: 'Chiron Sung HK', literary: 'Noto Serif TC' },
  },
  { label: '手寫札記', roles: { heading: 'Huninn', literary: 'Iansui', card: 'LXGW WenKai TC' } },
  {
    label: '英文專欄',
    roles: { heading: 'Playfair Display', article: 'Source Serif 4', code: 'IBM Plex Mono' },
  },
  {
    label: '系統字型',
    roles: {
      body: 'system-ui',
      heading: 'serif',
      article: 'system-ui',
      code: 'monospace',
      literary: 'serif',
      card: 'serif',
    },
  },
]
export function TypeRecipes({
  data,
  change,
}: {
  data: Appearance
  change: (patch: Partial<Appearance>) => void
}) {
  const [index, set] = useState(0)
  const recipe = recipes[index]
  const next = { ...data.fonts }
  const changes = (Object.entries(recipe.roles) as [Role, string][]).map(([key, family]) => {
    const before = next[key]
    const own = data.webFonts?.some((f) => f.family.toLowerCase() === family.toLowerCase())
    const google = (!!findFont(family) && !stockGoogle.includes(family) && !own) || undefined
    next[key] = { ...before, family, google }
    return {
      key,
      family,
      own,
      before: before?.family,
      changed: before?.family !== family || !!before?.google !== !!google,
    }
  })
  const count = changes.filter((c) => c.changed).length
  return (
    <details
      className="designPane typeRecipes"
      onToggle={(e) => {
        const el = e.currentTarget
        if (el.open)
          requestAnimationFrame(() => {
            if (el.open && el.isConnected) el.scrollIntoView({ block: 'nearest' })
          })
      }}
    >
      <summary>字型搭配 · 技術筆記、長篇閱讀、手寫札記</summary>
      <div className="paperChips">
        {recipes.map((r, n) => (
          <button key={tr(r.label)} type="button" aria-pressed={n === index} onClick={() => set(n)}>
            {tr(r.label)}
          </button>
        ))}
      </div>
      <div className="typeCompare">
        {changes.map(({ key, family, before, changed, own }) => (
          <div key={key} data-change={changed}>
            <span>{tr(fontNames[key])}</span>
            <small>{changed ? before || '繼承' : '沿用'}</small>
            <span aria-hidden>{changed ? '→' : '✓'}</span>
            <b>
              {family}
              {own ? ' · 自訂' : ''}
            </b>
          </div>
        ))}
      </div>
      <p>
        只替換表列字型，保留字級與分類、頁面例外。可用 Ctrl+Z 復原。
        {data.googleFonts === false ? 'Google Fonts 已關閉，線上字型只在有安裝的裝置生效。' : ''}
      </p>
      <button
        type="button"
        className="active"
        disabled={!count}
        onClick={() => change({ fonts: next })}
      >
        {count ? '套用 ' + count + ' 處字型' : '已套用這組字型'}
      </button>
    </details>
  )
}
