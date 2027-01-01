import { useState, useEffect } from 'react'
import { ArrowLeft, ArrowRight, X, Plus, Pencil, GripVertical } from 'lucide-react'
import {
  presets,
  describeBadge,
  editableBadge,
  domains,
  tools,
  type Badge,
} from '../shared/profile-icons'
import { SiteImageField } from './SiteImageField'
import { api } from './studio'
import { isEnglish } from './i18n'
import './profile-badges.css'
const t = (zh: string, en: string) => (isEnglish() ? en : zh)
const translations: Record<string, string> = {
  Mathematics: '數學',
  Physics: '物理',
  Chemistry: '化學',
  Biology: '生物',
  Astronomy: '天文',
  Ecology: '生態',
  Statistics: '統計',
  Geometry: '幾何',
  Economics: '經濟',
  Linguistics: '語言學',
  History: '歷史',
  Music: '音樂',
  Literature: '文學',
  Photography: '攝影',
  Illustration: '插畫',
  Design: '設計',
  Architecture: '建築',
  Education: '教育',
  Translation: '翻譯',
  Writing: '寫作',
  Robotics: '機器人',
  'Machine Learning': '機器學習',
  'Data Science': '資料科學',
  'Software Engineering': '軟體工程',
  'Web Development': '網頁開發',
  'Game Development': '遊戲開發',
  Electronics: '電子',
  Accessibility: '無障礙',
  'Open Source': '開放原始碼',
  Geography: '地理',
  Philosophy: '哲學',
}
export const displayName = (name: string) =>
  !isEnglish() && Object.hasOwn(translations, name) ? translations[name] + ' · ' + name : name
export function Icon({ value, missing }: { value: Badge; missing?: string }) {
  const { color, image, path, symbol, outline } = describeBadge(value)
  const [src, set] = useState('')
  useEffect(() => {
    let live = true
    set('')
    if (image?.startsWith('/img/'))
      void api('image', { path: '', name: image.slice(5), global: true })
        .then((img) => {
          if (live) set(img)
        })
        .catch(() => {
          if (live) set('missing')
        })
    return () => {
      live = false
    }
  }, [image])
  return src === 'missing' && image && missing ? (
    <small role="status">{missing}</small>
  ) : (
    <span
      className="badgeIcon"
      style={{ color: 'color-mix(in srgb,' + color + ' 56%,var(--text))' }}
      aria-hidden="true"
    >
      {image ? (
        src && src !== 'missing' ? (
          <img src={src} alt="" />
        ) : (
          '◇'
        )
      ) : path ? (
        <svg viewBox="0 0 24 24">
          <path
            fill={outline ? 'none' : 'currentColor'}
            stroke={outline ? 'currentColor' : 'none'}
            strokeWidth="1.65"
            strokeLinejoin="round"
            strokeLinecap="round"
            d={path}
          />
        </svg>
      ) : (
        symbol
      )}
    </span>
  )
}
export function ProfileBadges({
  kind,
  values,
  set,
}: {
  kind: 'skills' | 'fields'
  values: Badge[]
  set: (list: Badge[]) => void
}) {
  const title = kind === 'skills' ? t('技能與工具', 'Skills and tools') : t('領域', 'Fields')
  const [query, search] = useState('')
  const [index, edit] = useState(-1)
  const options = kind === 'skills' ? tools : domains
  const filtered = options.filter((k) =>
    displayName(k).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const names = values.map((v) => editableBadge(v).name.trim().toLowerCase())
  const item = values[index] !== undefined ? editableBadge(values[index]) : null
  const existingIcon = item?.icon && !presets.has(item.icon)
  const update = (patch: Partial<Exclude<Badge, string>>) => {
    if (item) set(values.map((v, i) => (i === index ? { ...item, ...patch } : v)))
  }
  function move(i: number, j: number) {
    if (!Number.isInteger(i) || i === j || i < 0 || j < 0 || i >= values.length || j >= values.length)
      return
    const next = values.slice()
    next.splice(j, 0, ...next.splice(i, 1))
    if (item) edit(next.indexOf(values[index]))
    set(next)
  }
  function add(name: string) {
    if (names.includes(name.toLowerCase())) return edit(names.indexOf(name.toLowerCase()))
    set([...values, options.includes(name) ? name : { name }])
    search('')
    edit(values.length)
  }
  return (
    <section
      className="profileBadges"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape' && item && !e.defaultPrevented) {
          e.preventDefault()
          e.stopPropagation()
          edit(-1)
        }
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault()
          if (e.target.type === 'search' && query.trim())
            add(filtered.length === 1 ? filtered[0] : query.trim())
        }
      }}
    >
      <h3>
        {title} · {values.length}
      </h3>
      <p className="mut">
        {t(
          '拖曳或用箭頭排序。點選項目可改名稱、顏色與圖示。',
          'Drag or use arrows to reorder. Select an entry to edit its name, color and icon.',
        )}
      </p>
      <div className="row wrap">
        {values.map((v, i) => {
          const name = editableBadge(v).name
          return (
            <div
              className="badgeItem"
              key={i}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/x-' + kind, String(i))}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                move(parseInt(e.dataTransfer.getData('application/x-' + kind), 10), i)
              }}
            >
              <button
                type="button"
                aria-expanded={index === i}
                className={index === i ? 'active' : ''}
                onClick={() => edit(index === i ? -1 : i)}
                onKeyDown={(e) => {
                  if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                    e.preventDefault()
                    move(i, i + (e.key === 'ArrowLeft' ? -1 : 1))
                  }
                }}
              >
                <GripVertical />
                <Icon value={v} />
                {name}
                <Pencil />
              </button>
              <button
                type="button"
                title={t('前移', 'Move earlier') + ' ' + name}
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowLeft />
              </button>
              <button
                type="button"
                title={t('後移', 'Move later') + ' ' + name}
                disabled={i === values.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowRight />
              </button>
              <button
                type="button"
                title={t('移除', 'Remove') + ' ' + name}
                onClick={() => {
                  set(values.filter((_, j) => j !== i))
                  edit(-1)
                }}
              >
                <X />
              </button>
            </div>
          )
        })}
      </div>
      <div className="row wrap">
        <input
          type="search"
          className="grow"
          aria-label={title + t('搜尋', ' search')}
          placeholder={
            t('搜尋內建項目或輸入新名稱', 'Search presets or enter a name') + ' · ' + options.length
          }
          value={query}
          maxLength={80}
          onChange={(e) => search(e.target.value)}
        />
        <button type="button" onClick={() => add(query.trim() || t('新項目', 'New item'))}>
          <Plus />
          {t('自訂', 'Custom ')}
          {title}
        </button>
      </div>

      {item && (
        <div className="badgeEditor">
          <div className="row wrap">
            <Icon value={item} />
            <label className="grow">
              {t('顯示名稱', 'Display name')}
              <input
                required
                maxLength={80}
                value={item.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
            <label>
              {t('色彩', 'Color')}
              <input
                type="color"
                value={describeBadge(item).color}
                onChange={(e) => update({ color: e.target.value })}
              />
            </label>
            <button type="button" onClick={() => update({ color: undefined })}>
              {t('預設色', 'Reset color')}
            </button>
          </div>
          <label>
            {t('圖示來源', 'Icon source')}
            <select
              value={item.image !== undefined ? 'image' : item.symbol !== undefined ? 'symbol' : 'icon'}
              onChange={(e) =>
                update({
                  image: e.target.value === 'image' ? '' : undefined,
                  symbol: e.target.value === 'symbol' ? '✦' : undefined,
                })
              }
            >
              <option value="icon">{t('內建圖示', 'Built-in icon')}</option>
              <option value="symbol">{t('符號或表情', 'Symbol or emoji')}</option>
              <option value="image">{t('站內圖片', 'Site image')}</option>
            </select>
          </label>
          {item.image !== undefined ? (
            <>
              <SiteImageField
                localIcon
                label={t('圖示路徑，限 /img/', 'Icon path under /img/')}
                value={item.image}
                change={(image) => update({ image })}
              />
              <small>PNG · JPG · GIF · WebP · SVG · AVIF</small>
            </>
          ) : item.symbol !== undefined ? (
            <input
              required
              aria-label={t('符號', 'Symbol')}
              value={item.symbol}
              maxLength={16}
              onChange={(e) => update({ symbol: e.target.value })}
            />
          ) : (
            <select
              aria-label={t('圖示', 'Icon')}
              value={existingIcon ? 'existing' : item.icon || ''}
              onChange={(e) => update({ icon: e.target.value || undefined })}
            >
              <option value="">
                {t('依名稱選擇，找不到時顯示首字', 'Match by name or use first letter')}
              </option>
              {existingIcon && (
                <option hidden disabled value="existing">
                  {t('原有圖示', 'Existing icon')}
                </option>
              )}
              {[...presets.keys()].map((k) => (
                <option key={k} value={k}>
                  {displayName(k)}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={() => edit(-1)}>
            {t('收起', 'Collapse')}
          </button>
        </div>
      )}
      <div className="row wrap badgeOptions">
        {filtered.map((o) => (
          <button
            type="button"
            key={o}
            data-tag={o}
            disabled={names.includes(o.toLowerCase())}
            onClick={() => add(o)}
          >
            <Icon value={o} />
            {displayName(o)}
          </button>
        ))}
        {!filtered.length && (
          <small>
            {t('沒有符合項目，按「自訂」使用這個名稱。', 'No match. Choose Custom to use this name.')}
          </small>
        )}
      </div>
    </section>
  )
}
