import { tr } from './i18n'
import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { Layout } from '../shared/writing-layout'
import { imeKey } from './composition'
import { studioColors, defaultStudioColors, contrast } from './studio-colors'

type Mode = 'light' | 'dark'
type Paint = NonNullable<Layout['colors']>

function HexInput({
  name,
  value,
  apply,
}: {
  name: string
  value: string
  apply: (color: string) => void
}) {
  const [draft, edit] = useState<string>()
  const hex = draft ?? value
  const valid = /^#?[a-f\d]{6}$/i.test(hex)
  const submit = () => {
    if (draft !== undefined && valid)
      apply(hex.startsWith('#') ? hex.toLowerCase() : '#' + hex.toLowerCase())
    edit(undefined)
  }
  return (
    <input
      type="text"
      value={hex}
      aria-label={'工作室' + name + '色碼'}
      spellCheck={false}
      aria-invalid={!valid}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => edit(e.target.value.trim())}
      maxLength={7}
      onKeyDown={(e) => {
        if (imeKey(e.nativeEvent) || !['Escape', 'Enter'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape') edit(undefined)
        else if (valid) submit()
      }}
      onBlur={submit}
    />
  )
}
export function ColorTweaks({
  layout,
  light,
  change,
}: {
  layout: Layout
  light: boolean
  change: (next: Layout['colors']) => void
}) {
  const [mode, setMode] = useState<Mode>(light ? 'light' : 'dark')
  const overrides = layout.colors?.[mode] ?? {}
  const defaults = defaultStudioColors(mode, layout.accent)
  const current = { ...defaults, ...overrides }
  const warnings = (['text', 'accent', 'mut', 'green'] as const).filter((k) =>
    [current.bg, current.side].some((c) => contrast(current[k], c) < 4.5),
  )
  const update = (key: keyof typeof studioColors, value?: string) => {
    const tones = { ...overrides }
    if (!value || value === defaults[key]) delete tones[key]
    else tones[key] = value
    const next: Paint = { ...layout.colors }
    if (!Object.keys(tones).length) delete next[mode]
    else next[mode] = tones
    change(Object.keys(next).length ? next : undefined)
  }
  return (
    <details className="studioTones">
      <summary>自訂工作室色彩</summary>
      <div className="row">
        {(['light', 'dark'] as const).map((k) => (
          <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
            {k === 'light' ? '淺色' : '深色'}
          </button>
        ))}
        <span className="grow" />
        <button disabled={!layout.colors} onClick={() => change(undefined)}>
          全部還原
        </button>
      </div>
      <div
        className="studioTonePreview"
        style={{ background: current.bg, color: current.text, borderColor: current.line }}
      >
        <b style={{ color: current.accent }}>工作室</b>　日光下的片刻　
        <span style={{ background: current.sel }}>選取</span>
        <small style={{ color: current.mut }}>
          預覽　·　<span style={{ color: current.green }}>已儲存</span>
        </small>
      </div>
      {warnings.length > 0 && (
        <small role="status">
          對比較低，建議調整{warnings.map((k) => tr(studioColors[k])).join('、')}或背景。
        </small>
      )}
      <div className="studioToneList">
        {(Object.keys(studioColors) as (keyof typeof studioColors)[]).map((k) => {
          const title = tr(studioColors[k])
          return (
            <div key={k} className="studioTone">
              <input
                type="color"
                value={current[k]}
                aria-label={'工作室' + title}
                onChange={(e) => update(k, e.target.value)}
              />
              <div>
                <span>{title}</span>
                <HexInput key={mode} name={title} value={current[k]} apply={(v) => update(k, v)} />
              </div>
              <button
                type="button"
                title={'還原工作室' + title}
                aria-label={'還原工作室' + title}
                onClick={() => update(k)}
                disabled={!overrides[k]}
              >
                <RotateCcw />
              </button>
            </div>
          )
        })}
      </div>
      <small>選色後立即生效，僅套用於對應的深淺模式。色彩會隨寫作版面保存。</small>
    </details>
  )
}
