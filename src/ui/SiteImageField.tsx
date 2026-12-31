import { useState, useRef } from 'react'
import { Images, RotateCcw } from 'lucide-react'
import { Pictures } from './Pictures'
import './site-tools.css'

export function SiteImageField({
  label,
  value,
  change,
}: {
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
            placeholder="/img/… 或 https://…"
            onChange={(e) => change(e.currentTarget.value)}
          />
        </label>
        <button
          type="button"
          ref={button}
          aria-label={label + '素材庫'}
          aria-expanded={opened}
          className={opened ? 'active' : 'outline'}
          onClick={() => (opened ? close() : display(true))}
        >
          <Images />
          {opened ? '收起素材庫' : '從素材庫選'}
        </button>
        <button
          type="button"
          aria-label={label + '還原預設'}
          title="清空並使用預設"
          disabled={!value}
          onClick={() => change('')}
        >
          <RotateCcw />
        </button>
      </div>
      {opened && (
        <div className="siteImageLibrary">
          <small>點選圖片即帶入路徑。長期使用的封面建議存於全站素材，避免文章下架後圖片消失。</small>
          {error && <p role="alert">{error}</p>}
          <Pictures
            fresh
            cover
            site
            pick={(url) => {
              if (!/^\/(?!\/)|^https:\/\//i.test(url))
                return report('請選站內圖片，或先把遠端圖片存到全站素材。')
              change(url)
              close()
            }}
          />
        </div>
      )}
    </div>
  )
}
