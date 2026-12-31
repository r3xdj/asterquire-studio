import { tr } from './i18n'
import { useState } from 'react'
import {
  codeBlock,
  containerBlock,
  diagramBlock,
  iframeBlock,
  frameSelection,
  prismLanguages,
  type Block,
  type LabelMode,
} from '../shared/blocks'
import { blockSelection } from './TextEditor'
import { useStudio } from './studio'
import { formatModuleTitle } from '../shared/module-rules'

export function BlockBuilder({ initial, close }: { initial: Block; close: () => void }) {
  const [target] = useState(() => blockSelection())
  const [mode, pick] = useState<Block>(initial)
  const [lang, language] = useState('python'),
    [file, caption] = useState('')
  const { modules } = useStudio()
  const initialModule = modules.find((m) => m.id === 'thm') ?? modules[0]
  const [id, choose] = useState(initialModule?.id)
  const module = modules.find((m) => m.id === id)
  const [requested, setLabel] = useState<LabelMode>(
    initialModule?.numbering === 'plus' ? 'auto' : 'title',
  )
  const label = requested === 'auto' && module?.numbering !== 'plus' ? 'title' : requested
  const number = module?.numbering === 'always' || (module?.numbering === 'plus' && label === 'auto')
  const [title, name] = useState(''),
    [source, edit] = useState(target?.text || '')
  const [tex, setTex] = useState(target?.text || '')
  const [frame] = useState(() => frameSelection(target?.text || ''))
  const [light, setLight] = useState(frame.light)
  const [dark, setDark] = useState(frame.dark)
  const [frameTitle, setFrameTitle] = useState(frame.title)
  const [ratio, keep] = useState(frame.ratio)
  const [width, w] = useState(frame.width),
    [height, h] = useState(frame.height)
  const [failure, fail] = useState('')
  let result = '',
    issue = ''
  try {
    if (mode === 'code') result = codeBlock(source, lang, file)
    else if (mode === 'diagram') result = diagramBlock(tex)
    else if (mode === 'iframe') result = iframeBlock(light, dark, frameTitle, width, height, ratio)
    else if (module) result = containerBlock(source, module, label, title)
    else
      issue = modules.length
        ? '原模組已移除，請重新選擇'
        : '目前沒有區塊，請在「主題設計與功能」新增模組'
  } catch (e) {
    issue = (e as Error).message
  }
  return (
    <form
      className="blockMaker"
      onSubmit={(e) => {
        e.preventDefault()
        if (!target || issue || !target.replace(result)) return fail('原稿已變更，請重新選取插入位置')
        close()
      }}
    >
      <div className="row wrap" role="group" aria-label="插入模式">
        {(
          [
            ['code', '程式區塊'],
            ['container', '定理與提示'],
            ['diagram', '交換圖'],
            ['iframe', '嵌入 iframe'],
          ] as const
        ).map(([k, v]) => (
          <button
            type="button"
            key={k}
            aria-pressed={mode === k}
            className={mode === k ? 'active' : ''}
            onClick={() => pick(k)}
          >
            {tr(v)}
          </button>
        ))}
      </div>
      <div className="blockColumns">
        <div className="blockFields">
          {mode === 'code' && (
            <>
              <div className="row">
                <label>
                  語言
                  <select value={lang} onChange={(e) => language(e.target.value)}>
                    {prismLanguages.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="grow">
                  檔名或標題
                  <input
                    placeholder="選填，例如 main.py"
                    value={file}
                    onChange={(e) => caption(e.target.value)}
                  />
                </label>
              </div>
              <small>網站會用 Prism 上色，讀者可收合或放大程式碼。</small>
            </>
          )}
          {mode === 'container' && (
            <>
              <div className="row">
                <label style={{ minWidth: 0, flex: '1 1 54%' }}>
                  區塊類型
                  <select
                    style={{ width: '100%' }}
                    disabled={!modules.length}
                    value={module?.id ?? ''}
                    onChange={(e) => {
                      choose(e.target.value)
                      const next = modules.find((m) => m.id === e.target.value)
                      if (label !== 'bare') setLabel(next?.numbering === 'plus' ? 'auto' : 'title')
                    }}
                  >
                    {!module && (
                      <option value="" disabled>
                        請選取模組
                      </option>
                    )}
                    {modules.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.command}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grow">
                  標題模式
                  <select
                    disabled={!module}
                    value={label}
                    onChange={(e) => setLabel(e.target.value as LabelMode)}
                  >
                    {module?.numbering === 'plus' && <option value="auto">自動編號 ＋</option>}
                    <option value="title">
                      {module?.numbering === 'always' ? '依模組自動編號' : '預設或自訂'}
                    </option>
                    <option value="bare">隱藏標題 －</option>
                  </select>
                </label>
              </div>
              {label !== 'bare' && (
                <label>
                  區塊標題
                  <input
                    value={title}
                    onChange={(e) => name(e.target.value)}
                    placeholder={module ? '留空使用「' + module.label + '」 · 可含行內公式' : '選填'}
                  />
                </label>
              )}
              <small>選取已有的定理或證明時，外層冒號會自動加長。</small>
            </>
          )}
          {mode === 'diagram' ? (
            <>
              <label>
                TikZ-cd 原始碼
                <textarea
                  value={tex}
                  spellCheck={false}
                  onChange={(e) => setTex(e.target.value)}
                  rows={7}
                  placeholder={'\\begin{tikzcd}\nA \\arrow[r,"f"] & B\n\\end{tikzcd}'}
                />
              </label>
              <small>Astro 在本機繪製交換圖，不需要外部服務。</small>
            </>
          ) : mode === 'iframe' ? (
            <>
              <label>
                嵌入標題
                <input
                  maxLength={160}
                  value={frameTitle}
                  onChange={(e) => setFrameTitle(e.target.value)}
                  placeholder="供讀者和螢幕閱讀器識別"
                />
              </label>
              <label>
                淺色來源
                <input
                  value={light}
                  onChange={(e) => setLight(e.target.value)}
                  placeholder="貼上 https://… 或 iframe 嵌入碼"
                />
              </label>
              <label>
                深色來源
                <input
                  value={dark}
                  onChange={(e) => setDark(e.target.value)}
                  placeholder="留空沿用淺色"
                />
              </label>
              <div className="row">
                <label>
                  寬度
                  <input
                    type="number"
                    min={1}
                    max={4096}
                    value={width || ''}
                    onChange={(e) => w(+e.target.value)}
                  />
                </label>
                <label>
                  高度
                  <input
                    type="number"
                    min={1}
                    max={4096}
                    value={height || ''}
                    onChange={(e) => h(+e.target.value)}
                  />
                </label>
              </div>
              <label className="row">
                <input type="checkbox" checked={ratio} onChange={(e) => keep(e.target.checked)} />
                窄螢幕等比例縮放
              </label>
              <small>
                只讀取網址，支援站內 / 路徑。使用網站提供的嵌入網址，對方限制嵌入時可能無法顯示。
              </small>
            </>
          ) : (
            <label>
              區塊內容
              <textarea
                value={source}
                onChange={(e) => edit(e.target.value)}
                rows={5}
                placeholder="可先在原稿選取要包裝的文字"
              />
            </label>
          )}
        </div>
        <div className="blockSource">
          {mode === 'container' && module && !issue && label !== 'bare' && (
            <>
              <small>
                {number ? '編號示例 · 實際順序依文章內的「' + module.group + '」群組' : '標題示例'}
              </small>
              <b style={{ overflowWrap: 'anywhere' }}>
                {number
                  ? formatModuleTitle(module, module.start, title.trim())
                  : title.trim() || module.label}
              </b>
            </>
          )}
          <small>Markdown 原始碼</small>
          {result && <pre>{result.trimEnd().slice(1)}</pre>}
          {(failure || issue) && <div role="status">{failure || issue}</div>}
        </div>
      </div>
      <div className="row">
        <div className="grow" />
        <button type="button" onClick={close}>
          取消
        </button>
        <button className="primary" disabled={!!issue || !target}>
          插入原稿
        </button>
      </div>
    </form>
  )
}
