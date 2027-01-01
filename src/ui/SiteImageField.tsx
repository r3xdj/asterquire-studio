import { useState, useRef } from 'react'
import { Images, RotateCcw } from 'lucide-react'
import { isEnglish } from './i18n'
import { Pictures } from './Pictures'
import './site-tools.css'

export function SiteImageField({
  label,
  value,
  change,
  localIcon = false,
}: {
  localIcon?: boolean
  label: string
  value: string
  change: (url: string) => void
}) {
  const [opened, display] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const [error, report] = useState('')
  function close() {
    display(false)
    report('')
    button.current?.focus({ preventScroll: true })
  }
  return (
    <div
      className="siteImageField"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing && opened && !e.defaultPrevented) {
          e.preventDefault()
          e.stopPropagation()
          close()
        }
      }}
    >
      <div className="row wrap">
        <label className="grow">
          {label}
          <input
            aria-label={label}
            value={value}
            placeholder={localIcon ? '/img/…' : '/img/… 或 https://…'}
            onChange={(e) => change(e.currentTarget.value)}
          />
        </label>
        <button
          type="button"
          ref={button}
          aria-label={label + (isEnglish() ? ' · Media library' : '素材庫')}
          aria-expanded={opened}
          className={opened ? 'active' : 'outline'}
          onClick={() => (opened ? close() : display(true))}
        >
          <Images />
          {opened ? '收起素材庫' : '從素材庫選'}
        </button>
        <button
          type="button"
          aria-label={label + (isEnglish() ? ' · Clear' : '還原預設')}
          title="清空並使用預設"
          disabled={!value}
          onClick={() => change('')}
        >
          <RotateCcw />
        </button>
      </div>
      {opened && (
        <div className="siteImageLibrary">
          <small>
            {localIcon
              ? isEnglish()
                ? 'Choose an image from site assets or upload one here.'
                : '從全站素材選擇圖示，或在這裡上傳圖片。'
              : '點選圖片即帶入路徑。長期使用的封面建議存於全站素材，避免文章下架後圖片消失。'}
          </small>
          {error && <p role="alert">{error}</p>}
          <Pictures
            fresh
            cover
            site
            pick={(url) => {
              if (!/^\/(?!\/)|^https:\/\//i.test(url))
                return report('請選站內圖片，或先把遠端圖片存到全站素材。')
              if (localIcon) {
                if (!url.startsWith('/img/'))
                  return report(
                    isEnglish() ? 'Choose a site asset under /img/.' : '請選擇 /img/ 下的全站素材。',
                  )
                try {
                  url = decodeURIComponent(url)
                } catch {
                  return report(isEnglish() ? 'Invalid image path.' : '圖片路徑無效。')
                }
              }
              change(url)
              close()
            }}
          />
        </div>
      )}
    </div>
  )
}
