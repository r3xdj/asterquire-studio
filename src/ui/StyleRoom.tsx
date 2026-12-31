import { tr } from './i18n'
import { contrast } from './studio-colors'
import { useEffect, useState } from 'react'
import { api, useStudio } from './studio'
import { appearance } from '../shared/site-settings'
import { inheritedStyle, isHex, readingColors } from './reading-colors'
import { type Appearance, type BlockModule, syntaxNames, blockNames } from '../shared/appearance-schema'
type Theme = 'light' | 'dark'
const presets = {
  light: ['#593694', '#335c9a', '#006761', '#833460', '#b32d4c', '#915500', '#394063'],
  dark: ['#d6b7ff', '#92caff', '#95dfd1', '#f8b2d7', '#ff95a8', '#f4c274', '#dce2f4'],
}
function useReadingColors() {
  const studio = useStudio()
  const reading = 'assets/hexo-reading.css'
  const themeDraft = studio.tabs.find((tab) => tab.path === appearance)?.raw
  const readingDraft = studio.tabs.find((tab) => tab.path === reading)?.raw
  const [colors, set] = useState(() => readingColors())
  useEffect(() => {
    let alive = true
    async function read(path: string, draft?: string) {
      if (draft !== undefined) return draft
      if (!studio.entries.some((e) => e.path === path)) return ''
      return api('read', path).then(
        (doc) => doc.raw,
        () => '',
      )
    }
    void Promise.all([read(appearance, themeDraft), read(reading, readingDraft)]).then(([a, b]) => {
      if (alive) set(readingColors(a, b))
    })
    return () => {
      alive = false
    }
  }, [themeDraft, readingDraft, studio.project])
  return colors
}
export function Styles({
  data,
  change,
  block,
  module,
  setTitle,
}: {
  data: Appearance
  change: (p: Partial<Appearance>) => void
  block: boolean
  module?: BlockModule
  setTitle?: (title: string) => void
}) {
  const [chosen, pick] = useState(block ? 'thm' : 'h2')
  const which = module?.id || chosen
  const [mode, theme] = useState<Theme>('light')
  const [filter, find] = useState('')
  const names: Record<string, string> = block ? blockNames : syntaxNames
  const kind = block ? 'blocks' : 'syntax'
  const settings = data[kind]
  const style: NonNullable<Appearance['blocks']['thm']> & NonNullable<Appearance['syntax']['h2']> =
    (block
      ? data.blocks[which as keyof typeof blockNames]
      : data.syntax[which as keyof typeof syntaxNames]) || {}
  const apply = (patch: Partial<typeof style>) => {
    change({ [kind]: { ...settings, [which]: { ...style, ...patch } } })
  }
  const reset = () => {
    const next = { ...settings }
    delete next[which as keyof typeof next]
    change({ [kind]: next })
  }
  const value = style[mode]
  const proof = module ? module.kind === 'proof' : which === 'proof'
  const inherited = inheritedStyle(useReadingColors(), data, mode, block, which, proof)
  const { card, bg } = inherited
  const color = isHex(value) ? value : inherited.color
  const original = !style.shape || style.shape === 'original'
  const side = block && original && !proof && !card?.bar
  const bar = (!value && card?.bar) || color
  const tint = original && !value && style.fill == null && (proof ? inherited.soft : card?.tint)
  const fill =
    style.fill ??
    (original ? (which === 'remark' ? 0 : side && !value ? 7 : 9) : style.shape === 'tint' ? 9 : 0)
  const mark = !block && which === 'mark'
  const ratio = contrast(color, bg)
  // Preserve custom module names even when they match another UI label.
  const displayName = module && module.name !== names[which] ? module.name : tr(names[which])
  const label = module?.label || style.label || tr(names[which])
  return (
    <>
      {!module && (
        <div className="designKeys">
          <input
            aria-label="搜尋樣式"
            value={filter}
            placeholder={block ? '搜尋定理、proof…' : '搜尋語法或關鍵字…'}
            onChange={(e) => find(e.target.value)}
          />
          <div className="paperChips">
            {Object.entries(names)
              .filter(([k, v]) => (k + v + tr(v)).toLowerCase().includes(filter.toLowerCase()))
              .map(([key, name]) => (
                <button key={key} aria-pressed={key === which} onClick={() => pick(key)}>
                  {tr(name)}
                  {Object.hasOwn(settings, key) ? ' ·' : ''}
                </button>
              ))}
          </div>
        </div>
      )}
      <section className="designPane tintPane">
        <div className="row">
          <strong>{displayName}</strong>
          <code>
            {block ? '::: ' : ''}
            {module?.command || which}
          </code>
          <div className="grow" />
          <button onClick={reset} disabled={!Object.hasOwn(settings, which)}>
            還原此項
          </button>
        </div>
        <div className="designDemo" style={{ background: bg, color: inherited.text }}>
          <div
            style={{
              padding: 13,
              borderRadius: 7,
              background: block
                ? tint || `color-mix(in srgb, ${color} ${fill}%, transparent)`
                : undefined,
              border:
                style.shape === 'outline' || (original && proof)
                  ? '1px solid ' + (original && !value ? inherited.muted : color)
                  : undefined,
              borderLeft:
                style.shape === 'line' || side
                  ? '3px solid ' + (side && which === 'remark' && !value ? inherited.muted : color)
                  : undefined,
              borderTop: block && original && !proof && !side ? '3px solid ' + bar : undefined,
            }}
          >
            <span
              style={{
                color: mark ? '#000000' : color,
                background: mark ? color : undefined,
                fontWeight: block || style.bold ? 700 : 400,
                fontSize: (style.scale ?? 100) + '%',
                textDecoration: style.underline ? 'underline' : undefined,
              }}
            >
              {block ? label : label + '　·　每一顆星，都在路上。'}
            </span>
            {block && <div>在這裡放入你的筆記、公式或補充說明。</div>}
          </div>
        </div>
        {block && (
          <div className="lookGrid">
            <label>
              預設標題
              <input
                aria-label="預設標題"
                placeholder={displayName}
                value={setTitle ? module?.label : (style.label ?? '')}
                onChange={(e) =>
                  setTitle ? setTitle(e.target.value) : apply({ label: e.target.value || undefined })
                }
              />
            </label>
            <label>
              外框樣式
              <select
                value={style.shape || 'original'}
                onChange={(e) => apply({ shape: e.target.value as typeof style.shape })}
              >
                {Object.entries({
                  original: '沿用原站',
                  line: '側線',
                  outline: '細邊',
                  tint: '色塊',
                  plain: '純文字',
                }).map(([k, n]) => (
                  <option key={k} value={k}>
                    {tr(n)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              底色濃度（%）
              <input
                type="number"
                min={0}
                max={32}
                placeholder="沿用"
                value={style.fill ?? ''}
                onChange={(e) => apply({ fill: e.target.value ? +e.target.value : undefined })}
              />
            </label>
          </div>
        )}
        {!block && (
          <div className="lookGrid">
            <label>
              字級比例（%）
              <input
                type="number"
                min="70"
                max="220"
                placeholder="沿用"
                value={style.scale ?? ''}
                onChange={(e) => apply({ scale: e.target.value ? +e.target.value : undefined })}
              />
            </label>
            <label className="lookCheck">
              <input
                type="checkbox"
                checked={!!style.bold}
                onChange={(e) => apply({ bold: e.target.checked || undefined })}
              />
              加粗
            </label>
            <label className="lookCheck">
              <input
                type="checkbox"
                checked={!!style.underline}
                onChange={(e) => apply({ underline: e.target.checked || undefined })}
              />
              底線
            </label>
          </div>
        )}
        <div className="designColor">
          <input
            type="color"
            aria-label="挑選樣式色彩"
            value={color}
            onChange={(e) => apply({ [mode]: e.target.value })}
          />
          <div>
            <div className="paperChips">
              {(['light', 'dark'] as const).map((m) => (
                <button key={m} aria-pressed={mode === m} onClick={() => theme(m)}>
                  {m === 'light' ? '淺色' : '深色'}
                </button>
              ))}
            </div>
            <div className="row">
              <input
                aria-label="樣式色碼"
                spellCheck={false}
                placeholder={inherited.color}
                value={value ?? ''}
                onChange={(e) => apply({ [mode]: e.target.value || undefined })}
              />
              <button disabled={!value} onClick={() => apply({ [mode]: undefined })}>
                還原{mode === 'light' ? '淺色' : '深色'}
              </button>
            </div>
            <div className="studioDots">
              {presets[mode].map((c) => (
                <button
                  key={c}
                  title={c}
                  aria-label={'套用色票 ' + c}
                  aria-pressed={color.toLowerCase() === c}
                  style={{ background: c }}
                  onClick={() => apply({ [mode]: c })}
                />
              ))}
            </div>
            <small>
              {value
                ? '與樣紙對比 ' + ratio.toFixed(2) + (ratio < 4.5 ? ' · 建議加大對比' : '')
                : tr('沿用原站') + ' · ' + inherited.color}
            </small>
          </div>
        </div>
      </section>
      <small>
        {block
          ? 'Markdown 內手寫的標題及「-」優先，theorem 與 thm 共用設定。'
          : '此處只試排顏色與字級。請用真實預覽檢視巢狀語法。'}
      </small>
    </>
  )
}
