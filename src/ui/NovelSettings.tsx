import { tr } from './i18n'
import { useEffect, useState } from 'react'
import { api } from './studio'
import './story-sky.css'
import './novel-settings.css'

const lights = {
  auto: '自動判斷',
  rain: '雨幕',
  night: '夜色',
  dawn: '晨光',
  dusk: '暮色',
  none: '純文字',
}
type Light = keyof typeof lights
export type Novel = { status: 'serial' | 'complete'; next?: string; scenes?: string[] }
function guess(text: string): Light {
  return /雨|傘|潮濕/.test(text)
    ? 'rain'
    : /晨|黎明|天亮|日出/.test(text)
      ? 'dawn'
      : /夕陽|黃昏|日落|晚霞/.test(text)
        ? 'dusk'
        : 'night'
}

export function useBookParts(raw?: string, delay = 0) {
  const [parts, set] = useState<{ name: string; sample: string; auto: Light }[]>([])
  const [error, fail] = useState(false)
  useEffect(() => {
    if (!raw) {
      set([])
      return
    }
    let live = true
    const task = setTimeout(() => {
      api('headings', raw)
        .then((rows) => {
          if (!live) return
          fail(false)
          const lines = raw.split(/\r?\n/)
          const start = lines.findIndex((line, i) => i > 0 && /^---\s*$/.test(line)) + 1
          const headings = rows.filter((r) => r.level === 2)
          const groups = headings.length ? headings : [{ text: '全文', line: start }]
          set(
            groups.map((row, i) => {
              const text = lines
                .slice(row.line, groups[i + 1] ? groups[i + 1].line - 1 : undefined)
                .join('\n')
                .trim()
              return {
                name: row.text,
                sample: text.split('\n')[0].slice(0, 65),
                auto: guess(row.text + text),
              }
            }),
          )
        })
        .catch(() => {
          if (live) fail(true)
        })
    }, delay)
    return () => {
      live = false
      clearTimeout(task)
    }
  }, [raw, delay])
  return { parts, error }
}
export function NovelSettings({
  book,
  change,
  raw,
  cover,
  title,
}: {
  book: Novel
  change: (n: Novel) => void
  raw?: string
  cover: string
  title: string
}) {
  const { parts, error } = useBookParts(raw)
  const [focus, pick] = useState(0)
  const [tone, setTone] = useState('night')
  const [paused, pause] = useState(false)
  const serial = book.status === 'serial'
  const chapters = parts.length
    ? parts
    : [{ name: tr(serial ? '第一章' : '全文'), sample: '', auto: 'night' as Light }]
  const active = Math.min(focus, chapters.length - 1)
  const scene = (book.scenes?.[active] || 'auto') as Light
  const part = chapters[active]
  const isAuto = scene === 'auto'
  const light = isAuto ? part.auto : scene
  function select(i: number, value: string) {
    const scenes = [...(book.scenes || [])]
    while (scenes.length <= i) scenes.push('auto')
    scenes[i] = value
    pick(i)
    change({ ...book, scenes })
  }
  return (
    <section className="workChoices fictionPrefs">
      <div className="layoutTabs" role="group" aria-label="出版狀態">
        <button
          type="button"
          aria-pressed={!serial}
          onClick={() => change({ ...book, status: 'complete' })}
        >
          已完結
        </button>
        <button
          type="button"
          aria-pressed={serial}
          onClick={() => change({ ...book, status: 'serial' })}
        >
          連載中
        </button>
      </div>
      {serial && (
        <label>
          下回預告
          <input
            value={book.next || ''}
            placeholder="例如 第六章〈倒著走的鐘〉"
            onChange={(e) => change({ ...book, next: e.target.value })}
          />
        </label>
      )}
      <p>短篇可直接寫正文。使用 ## 章名 分章，在末尾加一章即可續載。章節順序也用於記錄書籤與光景。</p>

      <div className="lightHead">
        <strong>全頁光景</strong>
        <button
          type="button"
          aria-pressed={tone === 'night'}
          onClick={() => setTone(tone === 'night' ? 'light' : 'night')}
        >
          {tone === 'night' ? '看淺色' : '看深色'}
        </button>
        <button type="button" disabled={light === 'none'} onClick={() => pause(!paused)}>
          {paused ? '啟用動態' : '暫停動態'}
        </button>
      </div>
      <div className="skyProof" data-theme-proof={tone}>
        {light !== 'none' && (
          <div
            className="book-sky"
            data-tone={tone}
            data-sky={light}
            data-motion={paused ? 'off' : 'on'}
            aria-hidden="true"
          >
            {cover && <img className="sky-photo" alt="" src={cover} />}
            {['rain', 'night', 'dawn', 'dusk'].map((l) => (
              <div key={l} className={'weather ' + l} />
            ))}
            <div className="veil" />
            <div className="haze" />
          </div>
        )}
        <div className="skyType">
          <small>
            {String(active + 1).padStart(2, '0')}　·　{isAuto ? '自動預估 / ' : ''}
            {tr(lights[light])}
          </small>
          <strong>{part.name === '全文' ? title || '短篇小說' : part.name}</strong>
          <span>{part.sample || '在這裡，光線會隨著故事慢慢改變。'}</span>
        </div>
      </div>
      {raw && (
        <button
          className="primary proofJump"
          type="submit"
          name="tryChapter"
          disabled={!parts.length}
          value={active + 1}
        >
          套用並試讀第 {active + 1} 章 ↗
        </button>
      )}
      <p>選章名預覽光線。自動模式依章名和正文判斷，實際效果可在本機試讀。</p>
      {error ? (
        <p role="alert">無法解析章名，原設定會保留。</p>
      ) : (
        <>
          <div className="lightChapters">
            {chapters.map((chapter, i) => (
              <div className="scenePick" key={i} data-active={active === i}>
                <button type="button" aria-pressed={active === i} onClick={() => pick(i)}>
                  {String(i + 1).padStart(2, '0')}　{chapter.name}
                </button>
                <select
                  aria-label={tr('第 % 章光景').replace('%', String(i + 1))}
                  value={book.scenes?.[i] || 'auto'}
                  onFocus={() => pick(i)}
                  onChange={(e) => select(i, e.target.value)}
                >
                  {Object.entries(lights).map(([id, label]) => (
                    <option key={id} value={id}>
                      {tr(label)}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
