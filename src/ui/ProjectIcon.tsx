import { useState } from 'react'
import { catalog, presets, tools, domains } from '../shared/profile-icons'
import { projectIconKind } from '../shared/project-icon'
import { displayName, Icon } from './ProfileBadges'
import { SiteImageField } from './SiteImageField'
import { isEnglish } from './i18n'
import './project-icon.css'

const t = (zh: string, en: string) => (isEnglish() ? en : zh)
export function ProjectIcon({ value, update }: { value: string; update: (icon?: string) => void }) {
  const type = projectIconKind(value, catalog)
  const [mode, setMode] = useState(type || (value ? 'image' : 'none'))
  const existingIcon = mode === 'catalog' && !presets.has(value)
  const label = t('專案圖示（選填）', 'Project icon (optional)')
  const options = (names: string[]) =>
    names.map((name) => (
      <option key={name} value={'preset:' + name}>
        {displayName(name)}
      </option>
    ))
  return (
    <div className="projectIconPicker">
      <div className="row wrap">
        <label className="grow">
          {label}
          <select
            aria-label={label}
            value={existingIcon ? 'existing' : mode === 'catalog' ? 'preset:' + value : mode}
            onChange={(e) => {
              const next = e.target.value
              if (next === 'symbol' || next === 'image' || next === 'none') {
                setMode(next)
                update(next === 'none' ? undefined : '')
              } else {
                setMode('catalog')
                update(next.slice(7))
              }
            }}
          >
            {existingIcon && (
              <option hidden disabled value="existing">
                {t('原有圖示', 'Existing icon')}
              </option>
            )}
            <option value="none">{t('無圖示', 'No icon')}</option>
            <option value="image">{t('站內圖片', 'Site image')}</option>
            <option value="symbol">{t('符號或表情', 'Symbol or emoji')}</option>
            <optgroup label={t('技能與工具', 'Skills and tools')}>{options(tools)}</optgroup>
            <optgroup label={t('領域', 'Fields')}>{options(domains)}</optgroup>
          </select>
        </label>
        {type && (
          <Icon
            value={
              type === 'image'
                ? { name: value, image: value }
                : type === 'symbol'
                  ? { name: value, symbol: value }
                  : value
            }
            missing={
              /\.(svg|avif)$/i.test(value)
                ? t('請在網站預覽中確認此格式。', 'Check this format in the site preview.')
                : t('無法預覽，請核對素材路徑', 'Preview unavailable. Check the image path.')
            }
          />
        )}
      </div>
      {mode === 'image' && (
        <SiteImageField
          localIcon
          label={t('圖示路徑，限 /img/', 'Icon path under /img/')}
          value={value}
          change={(v) => update(v)}
        />
      )}
      {mode === 'symbol' && (
        <label>
          {t('單一符號或表情', 'One symbol or emoji')}
          <input
            maxLength={32}
            placeholder="🧭"
            value={value}
            onChange={(e) => update(e.target.value)}
          />
        </label>
      )}
      {!value && mode !== 'none' && (
        <small>
          {t('請填入圖示，或選「無圖示」移除設定。', 'Choose an icon or select No icon to remove it.')}
        </small>
      )}
      {!!value && !type && (
        <small role="alert">
          {t(
            '請選用內建圖示、單一符號或 /img/ 下的圖片。',
            'Choose a built-in icon, one symbol or a local image under /img/.',
          )}
        </small>
      )}
    </div>
  )
}
