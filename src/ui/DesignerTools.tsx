import { tr } from './i18n'
import { useState, useEffect } from 'react'
import { cardFamily } from '../shared/font-catalog'
import { FontPicker } from './FontPicker'
import { itemCommands } from './design-actions'
import type { Appearance } from '../shared/appearance-schema'
import { RotateCcw, Trash2, Save } from 'lucide-react'
import { cardStyle } from '../shared/rich-card'
import { paletteKeys, type Designer, type DesignBlock } from '../shared/appearance-schema'
type Tokens = Designer['tokens']
export function CardOptions({
  block,
  files,
  enabled,
  change,
}: {
  enabled: boolean
  files: Appearance['webFonts']
  block: DesignBlock
  change: (patch: Partial<DesignBlock>) => void
}) {
  const invalid = cardStyle(block.css).rejected
  return (
    <>
      <div className="vdCaption">文字格式</div>
      <div className="vdGroup">
        {(
          [
            ['plain', '純文字'],
            ['markdown', 'Markdown'],
            ['html', 'HTML'],
          ] as const
        ).map(([key, title]) => (
          <button
            key={key}
            aria-pressed={(block.format || 'plain') === key}
            onClick={() => change({ format: key })}
          >
            {title}
          </button>
        ))}
      </div>
      {block.format === 'html' && (
        <p>支援段落、連結、表格、清單與摺疊。腳本、外部嵌入與事件屬性會被移除。</p>
      )}
      <div className="vdCaption">文字卡字型</div>
      <FontPicker
        compact
        files={files}
        label="文字卡字型"
        value={cardFamily(block.css)}
        enabled={enabled}
        google={!!block.googleFont && block.googleFont === cardFamily(block.css)}
        change={(v, google) => {
          const rest = (block.css || '')
            .split(';')
            .filter((s) => !/^\s*font-family\s*:/i.test(s) && s.trim())
          if (v)
            rest.push(
              'font-family: ' +
                (['system-ui', 'serif', 'sans-serif', 'monospace'].includes(v) ? v : JSON.stringify(v)),
            )
          change({
            css: rest.length ? rest.join(';') + ';' : undefined,
            googleFont: google ? v : undefined,
          })
        }}
      />
      <details className="vdCss">
        <summary>進階 CSS</summary>
        <textarea
          rows={5}
          maxLength={3200}
          aria-label="文字卡 CSS"
          spellCheck={false}
          value={block.css || ''}
          onChange={(e) =>
            change({
              css: e.target.value || undefined,
              googleFont:
                cardFamily(e.target.value) === block.googleFont ? block.googleFont : undefined,
            })
          }
          placeholder="padding: 16px; background: #1b2344; color: #f8fafc;"
        />
        <p>只填這張卡片的樣式宣告，分號隔開。支援字體、背景色、邊框、間距及陰影。</p>
        {invalid.length > 0 && <p role="alert">未套用　{invalid.join('、')}</p>}
      </details>
    </>
  )
}
type ThemeProps = { data: Designer; edit: (patch: Partial<Designer>) => void }
export function ThemeLibrary({ data, edit }: ThemeProps) {
  const [name, rename] = useState('')
  const [renaming, retitle] = useState('')
  const themes = data.themes || []
  const current = themes.find((t) => t.name === name.trim())
  const save = () => {
    if (renaming) {
      edit({ themes: themes.map((t) => (t.name === renaming ? { ...t, name: name.trim() } : t)) })
      retitle('')
      rename('')
      return
    }
    const { light, dark, daylight, night } = data.tokens
    const theme = { name: name.trim(), light, dark, daylight, night }
    edit({ themes: current ? themes.map((t) => (t === current ? theme : t)) : [...themes, theme] })
    rename('')
  }
  return (
    <>
      <div className="vdCaption">我的主題</div>
      {themes.map((t) => (
        <div
          key={t.name}
          className="vdTheme"
          {...itemCommands({
            rename: () => {
              retitle(t.name)
              rename(t.name)
              requestAnimationFrame(() =>
                document.querySelector<HTMLInputElement>('[aria-label="自訂主題名稱"]')?.select(),
              )
            },
            remove: () => {
              edit({ themes: themes.filter((x) => x !== t) })
              retitle('')
              rename('')
            },
          })}
        >
          <button
            className="vdItem"
            onClick={() => {
              const { name, ...patch } = t
              edit({ tokens: { ...data.tokens, daylight: undefined, night: undefined, ...patch } })
              retitle('')
              rename(name)
            }}
          >
            <i
              style={{ background: 'linear-gradient(110deg,' + t.light + ' 50%,' + t.dark + ' 50%)' }}
            />
            {t.name}
          </button>
          <button
            title={'刪除主題 ' + t.name}
            onClick={() => {
              edit({ themes: themes.filter((v) => v !== t) })
              retitle('')
              rename('')
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      <input
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || !renaming) return
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            retitle('')
            rename('')
          } else if (e.key === 'Enter' && name.trim() && !current) save()
        }}
        aria-label="自訂主題名稱"
        placeholder="命名這組深淺色"
        value={name}
        maxLength={36}
        onChange={(e) => rename(e.target.value)}
      />
      <button
        className="soft"
        disabled={!name.trim() || (renaming ? !!current : !current && themes.length >= 24)}
        onClick={save}
      >
        <Save />
        {renaming ? '儲存主題名稱' : current ? '更新同名主題' : '儲存配色'}
      </button>
      <p>儲存在本網站的外觀設定，隨表單一起套用。</p>
    </>
  )
}
const defaults = {
  daylight: {
    paper: '#f8f7fc',
    surface: '#fffefe',
    ink: '#272641',
    body: '#3e3b54',
    muted: '#65617e',
    line: '#dfdcec',
    star: '#ac7390',
    sunset: '#f4d5d8',
  },
  night: {
    paper: '#121427',
    surface: '#1a1d34',
    ink: '#eeedfc',
    body: '#d5d4ea',
    muted: '#afaecb',
    line: '#353856',
    star: '#e7afc5',
    sunset: '#462f4b',
  },
}
function Swatch({
  value,
  name,
  apply,
  reset,
}: {
  value: string
  name: string
  apply: (hex: string) => void
  reset: () => void
}) {
  const [hex, set] = useState(value)
  useEffect(() => set(value), [value])
  return (
    <div className="vdSwatch">
      <input type="color" value={value} aria-label={name} onChange={(e) => apply(e.target.value)} />
      <span>{name}</span>
      <input
        aria-label={name + '色碼'}
        maxLength={7}
        spellCheck={false}
        value={hex}
        onBlur={() => set(value)}
        onChange={(e) => {
          const v = e.target.value
          set(v)
          if (/^#?[a-f0-9]{6}$/i.test(v)) apply('#' + v.replace('#', ''))
        }}
      />
      <button title={'還原' + name} onClick={reset}>
        <RotateCcw />
      </button>
    </div>
  )
}
export function ThemeOptions({
  data,
  token,
  dark,
  night,
}: {
  data: Designer
  token: (patch: Partial<Tokens>) => void
  dark: boolean
  night: (v: boolean) => void
}) {
  const mode = dark ? 'night' : 'daylight'
  const t = data.tokens
  return (
    <>
      <div className="vdCaption">主題強調色</div>
      {(['light', 'dark'] as const).map((k) => (
        <Swatch
          key={k}
          value={t[k]}
          name={k === 'dark' ? '深色強調色' : '淺色強調色'}
          apply={(hex) => {
            night(k === 'dark')
            token({ [k]: hex })
          }}
          reset={() => token({ [k]: k === 'dark' ? '#c5b3ff' : '#5b548c' })}
        />
      ))}
      <div className="vdCaption">{dark ? '深色' : '淺色'}頁面</div>
      {(Object.keys(paletteKeys) as (keyof typeof paletteKeys)[]).map((k) => (
        <Swatch
          key={mode + k}
          value={t[mode]?.[k] || defaults[mode][k]}
          name={tr(paletteKeys[k])}
          apply={(hex) => token({ [mode]: { ...t[mode], [k]: hex } })}
          reset={() => {
            const next = { ...t[mode] }
            delete next[k]
            token({ [mode]: next })
          }}
        />
      ))}
    </>
  )
}
