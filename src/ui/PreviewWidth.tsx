import { useState } from 'react'
import { Monitor, Tablet, Smartphone, Maximize2, Ruler } from 'lucide-react'
import { maxWidth, minWidth, validWidth, widths } from '../shared/preview-width'
import { useStudio } from './studio'
import { isEnglish, tr } from './i18n'
import './preview-width.css'

const customLabel = () => (isEnglish() ? 'Custom preview width' : '自訂預覽寬度')
export function PreviewWidths() {
  const s = useStudio()
  const p = s.preview
  const labels = [...['桌面', '平板', '手機', '符合欄寬'].map((name) => tr(name)), customLabel()]
  return (
    <div className="deviceWidths" role="group" aria-label={isEnglish() ? 'Preview width' : '預覽寬度'}>
      {[Monitor, Tablet, Smartphone, Maximize2, Ruler].map((Icon, i) => (
        <button
          key={i}
          type="button"
          className={p.width === i ? 'active' : ''}
          title={labels[i]}
          aria-label={labels[i]}
          aria-pressed={p.width === i}
          onClick={() => {
            p.width = i
            s.update()
          }}
        >
          <Icon />
        </button>
      ))}
    </div>
  )
}

export function WidthInput() {
  const s = useStudio()
  const [value, set] = useState(String(s.preview.customWidth))
  const valid = validWidth(Number(value))
  const reset = () => set(String(s.preview.customWidth))
  return (
    <div className="widthInput">
      <label htmlFor="viewportPixels">{customLabel()}</label>
      <input
        id="viewportPixels"
        type="number"
        inputMode="numeric"
        min={minWidth}
        max={maxWidth}
        aria-invalid={!valid}
        aria-describedby="viewportRange"
        value={value}
        onChange={(e) => {
          set(e.target.value)
          const px = e.target.valueAsNumber
          if (validWidth(px)) {
            s.preview.customWidth = px
            s.update()
          }
        }}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault()
            reset()
          }
        }}
        onBlur={reset}
      />
      <small id="viewportRange">
        {minWidth}–{maxWidth} px
      </small>
    </div>
  )
}
export function WidthLabel() {
  const { width, customWidth } = useStudio().preview
  return (
    <small role="status">{width === 3 ? tr('自適應') : (widths[width] ?? customWidth) + ' px'}</small>
  )
}
