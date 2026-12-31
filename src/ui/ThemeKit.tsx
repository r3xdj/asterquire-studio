import { tr } from './i18n'
import { useRef, useState } from 'react'
import { Copy, RotateCcw } from 'lucide-react'
import type { Appearance } from '../shared/appearance-schema'
import {
  exportKit,
  planKit,
  presets,
  readKit,
  scope,
  sections,
  type Scope,
  type ThemeKitData,
} from '../shared/theme-kit'
import './ThemeKit.css'

export function ThemeKit({
  data,
  change,
}: {
  data: Appearance
  change: (patch: Partial<Appearance>) => void
}) {
  const [choice, choose] = useState(0)
  const [picked, pick] = useState<Scope[]>(sections)
  const [text, setText] = useState('')
  const [custom, load] = useState<ThemeKitData>()
  const [notice, say] = useState('')
  const [error, warn] = useState('')
  const [undo, remember] = useState<Partial<Appearance>>()
  const box = useRef<HTMLTextAreaElement>(null)
  const kit = choice < 0 ? custom : presets[choice]?.kit
  const plan = kit && planKit(data, kit, picked)
  const name = choice < 0 ? '匯入套組' : presets[choice].name
  const total = plan ? Object.values(plan.counts).reduce((a, b) => a + b, 0) : 0
  function select(n: number) {
    choose(n)
    say('')
    warn('')
  }
  async function copy() {
    warn('')
    say('')
    let output: string
    try {
      output = exportKit(data)
    } catch {
      warn('外觀欄位尚未填妥，請核對後再複製。')
      return
    }
    try {
      await navigator.clipboard.writeText(output)
      say('已複製目前表單中的外觀。可貼到文字檔保存。')
    } catch {
      const el = box.current
      if (!el) return
      const fallback = el.parentElement?.querySelector<HTMLTextAreaElement>('[readonly]')
      if (!fallback) return
      fallback.value = output
      fallback.hidden = false
      fallback.focus()
      fallback.select()
      say('請手動複製已選取的套組。')
    }
  }
  function apply() {
    if (!plan || !total) return
    remember(Object.fromEntries(Object.keys(plan.patch).map((key) => [key, data[key as Scope]])))
    change(plan.patch)
    say('已將「' + name + '」填入表單。可切換其他頁籤微調，再預覽差異。')
  }
  return (
    <div className="themeKit">
      <div className="row">
        <strong className="grow">文章外觀套組</strong>
        <button onClick={copy}>
          <Copy />
          複製外觀 JSON
        </button>
      </div>
      <div className="kitCards">
        {presets.map(({ name, hint, kit }, i) => (
          <button key={name} aria-pressed={choice === i} onClick={() => select(i)}>
            <strong>{tr(name)}</strong>
            <small>{tr(hint)}</small>
            <span className="kitSamples" aria-hidden="true">
              {(['light', 'dark'] as const).map((mode) => (
                <span key={mode} style={{ backgroundColor: mode === 'light' ? '#f7f7fc' : '#131423' }}>
                  {(['h2', 'h3', 'quote'] as const).map((key) => (
                    <i key={key} style={{ backgroundColor: kit.syntax[key]?.[mode] }} />
                  ))}
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className="kitImport">
        <textarea
          tabIndex={0}
          hidden
          readOnly
          aria-label="手動複製外觀 JSON"
          onBlur={(e) => (e.currentTarget.hidden = true)}
        />
        <textarea
          ref={box}
          spellCheck={false}
          aria-label="套組 JSON"
          placeholder="貼上另一份工作室外觀 JSON…"
          rows={2}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            load(undefined)
            select(-1)
          }}
        />
        <button
          disabled={!text.trim()}
          aria-pressed={choice === -1 && !!custom}
          onClick={() => {
            select(-1)
            try {
              load(readKit(text))
            } catch (e) {
              load(undefined)
              warn((e as Error).message)
            }
          }}
        >
          檢查匯入
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {plan && (
        <section className="designPane">
          <div className="row">
            <strong className="grow">{tr(name)}</strong>
            <small>將調整 {total} 項</small>
          </div>
          <div className="kitScope">
            {sections.map((key) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={picked.includes(key)}
                  onChange={(e) =>
                    pick(e.target.checked ? [...picked, key] : picked.filter((k) => k !== key))
                  }
                />
                {tr(scope[key])} <small>{plan.counts[key]}</small>
              </label>
            ))}
          </div>
          <small>
            只合併套組內指定的樣式。複製會包含四類外觀，排除圖片、網址、頁面與分類例外和指令設定。
          </small>
          {picked.includes('blocks') && plan.skipped.length > 0 && (
            <p>略過這裡沒有的模組　{plan.skipped.join('、')}</p>
          )}
          <div className="row kitActions">
            <button className="soft" onClick={apply} disabled={!total}>
              填入所選樣式
            </button>
            <button
              disabled={!undo}
              onClick={() => {
                if (undo) {
                  change(undo)
                  remember(undefined)
                  say('已復原上一次套組調整。')
                }
              }}
            >
              <RotateCcw />
              復原上次套用
            </button>
          </div>
        </section>
      )}
      <small role="status">{notice}</small>
    </div>
  )
}
