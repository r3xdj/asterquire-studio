import { tr } from './i18n'
import { useState, useEffect } from 'react'
import { api, useStudio } from './studio'
import type { Results, Input } from '../shared/api'
import { locked, type Opened } from '../shared/model'

export function ArticlePdf({ doc }: { doc: Opened }) {
  const s = useStudio()
  const [patch] = useState(() => ({ path: doc.path, version: doc.version, raw: doc.raw }))
  const [info, describe] = useState<Results['inspectArticle']>()
  const [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  const [paper, format] = useState<Input['exportArticle']['paper']>('A4')
  const [size, resize] = useState(11)
  const [options, set] = useState({
    math: true,
    numbers: true,
    title: true,
    footer: true,
    remote: false,
    disclose: false,
  })
  const [selected, pick] = useState<number[]>([])
  useEffect(() => {
    let live = true
    api('inspectArticle', patch)
      .then((data) => {
        if (live) {
          describe(data)
          pick(data.sections.map((row) => row.start))
        }
      })
      .catch((e) => fail(e.message))
    return () => {
      live = false
    }
  }, [patch])
  const sections = info?.sections || []
  function toggle(index: number, on: boolean) {
    const keys = [sections[index].start],
      level = sections[index].level
    if (level)
      for (let i = index + 1; i < sections.length && sections[i].level > level; i++)
        keys.push(sections[i].start)
    pick(on ? [...new Set([...selected, ...keys])] : selected.filter((x) => !keys.includes(x)))
  }
  async function submit() {
    setBusy(true)
    fail('')
    try {
      const file = await api('exportArticle', { patch, paper, size, ...options, starts: selected })
      if (file) {
        if (s.current === doc && s.sheet === 'pdf') s.show('')
        s.notice('已匯出 PDF · ' + file)
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pdfOptions">
      <h3>{info?.title}</h3>
      <p className="mut">使用開啟視窗當下的原稿，包含尚未儲存的文字。匯出不會修改文章。</p>
      <div className="row">
        <label>
          紙張
          <select value={paper} onChange={(e) => format(e.target.value as typeof paper)}>
            {['A4', 'A5', 'Letter'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          字級
          <select value={size} onChange={(e) => resize(Number(e.target.value))}>
            {[9, 10, 11, 12, 13, 14, 15, 16].map((x) => (
              <option key={x} value={x}>
                {x} pt
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row wrap">
        {(['title', 'footer', 'numbers', 'math', 'remote'] as const).map((k, i) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={options[k]}
              onChange={(e) => set({ ...options, [k]: e.target.checked })}
            />
            {tr(['文章標題', '頁碼', '程式碼行號', '排版數學式', '連線取得 HTTPS 圖片'][i])}
          </label>
        ))}
      </div>
      {options.remote && <small>最多讀取 20 張公開圖床圖片，外站可看見這次請求。</small>}
      <div className="row">
        <h3 className="grow">
          章節 · {selected.length} / {sections.length}
        </h3>
        <button onClick={() => pick(sections.map((row) => row.start))}>全選</button>
        <button onClick={() => pick([])}>清空</button>
      </div>
      <div className="pdfSections">
        {sections.map((row, i) => (
          <label key={row.start} style={{ paddingLeft: Math.max(0, row.level - 1) * 15 + 8 }}>
            <input
              type="checkbox"
              checked={selected.includes(row.start)}
              onChange={(e) => toggle(i, e.target.checked)}
            />
            {row.title}
            <small>{tr('第 % 行').replace('%', String(row.start + 1))}</small>
          </label>
        ))}
      </div>
      <p className="mut">勾選上層會連同子章節一起切換。缺圖時可先取消，回原稿修正。</p>
      {locked(doc.kind) && (
        <label>
          <input
            type="checkbox"
            checked={options.disclose}
            onChange={(e) => set({ ...options, disclose: e.target.checked })}
          />
          我確認要將上鎖內容匯出為沒有閱讀密碼的 PDF。
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="primary submit"
        disabled={busy || !selected.length || (locked(doc.kind) && !options.disclose)}
        onClick={submit}
      >
        {busy ? '正在排版…' : '另存 PDF'}
      </button>
    </div>
  )
}
