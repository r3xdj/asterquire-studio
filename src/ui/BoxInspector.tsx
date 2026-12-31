import { useState } from 'react'
import {
  Columns2,
  Columns3,
  Rows2,
  RotateCcw,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  Plus,
  Move,
} from 'lucide-react'
import type { Designer, DesignBlock } from '../shared/appearance-schema'
import { boxFor, type Box } from '../shared/box-layout'
import { mergedNotes, rowOf, arrangeRow, splitRow, withBox } from '../shared/frame-ops'
import { adjustableHeight } from '../shared/box-handles'
import './box-inspector.css'
type Props = {
  data: Designer
  zone: 'main' | 'sidebar'
  block: DesignBlock
  mobile: boolean
  apply: (items: DesignBlock[]) => void
}
function Value({
  label,
  value,
  limit,
  min = 0,
  unit = 'px',
  set,
}: {
  label: string
  value?: number
  limit: number
  min?: number
  unit?: string
  set: (n?: number) => void
}) {
  const [temp, type] = useState<string>()
  const finish = (s: string) => {
    type(undefined)
    set(!s ? undefined : Math.max(min, Math.min(limit, Math.round(Number(s)))))
  }
  return (
    <label className="bxField">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={limit}
        aria-label={label}
        placeholder="自動"
        value={temp ?? value ?? ''}
        onChange={(e) => type(e.currentTarget.value)}
        onBlur={(e) => {
          if (temp != null) finish(e.currentTarget.value)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            type(undefined)
          }
        }}
      />
      <small>{unit}</small>
    </label>
  )
}
export function BoxInspector({ data, zone, block, mobile, apply }: Props) {
  const box = boxFor(block, mobile),
    list = data[zone],
    i = list.indexOf(block),
    members = rowOf(list, block, mobile)
  const multi = members.length > 1
  const adjacent = list[i + 1]
  const edit = (patch: Box) =>
    apply(list.map((b) => (b === block ? withBox(b, mobile, { ...box, ...patch }) : b)))
  const width = box.width ?? 100 - (box.x ?? 0)
  const x = box.x ?? 0
  const atMiddle = Math.abs(2 * x + width - 100) <= 1
  const atRight = x + width === 100
  const divider = block.kind === 'divider'
  const fixed = adjustableHeight(block.kind)
  const narrow = mobile || zone === 'sidebar' || multi
  const presets: [string, number][] = divider
    ? [
        ['滿欄', 100],
        ['中線', 66],
        ['短線', 33],
      ]
    : [
        ['滿欄', 100],
        ['兩側留白', narrow ? 94 : 84],
        ['窄版', narrow ? 86 : 68],
      ]
  function resizeWidth(size?: number) {
    if (size == null) return edit({ width: undefined, x: undefined })
    const room = 100 - size
    const next = atMiddle ? Math.round(room / 2) : atRight ? room : Math.min(room, x)
    edit({ width: size, x: next })
  }
  const ratio = (spans: number[]) => apply(arrangeRow(list, members, mobile, spans))
  const left = boxFor(members[0], mobile).span ?? 6
  const allowed = (b: DesignBlock) =>
    !b.hidden && b.kind !== 'feed' && b.kind !== 'hero' && b.id !== 'content'
  const split = (n: number) => {
    const next = splitRow(data, zone, block, mobile, n)
    if (next) apply(next)
  }
  const merged =
    !mobile && members[0] === block
      ? mergedNotes(
          list,
          multi
            ? members
            : adjacent && rowOf(list, adjacent, mobile).length === 1
              ? [block, adjacent]
              : [],
        )
      : undefined
  return (
    <div className="bxPanel">
      <div className="bxRow">
        <strong>{mobile ? '手機' : '桌機'}版面</strong>
        <button
          title="重設此區塊尺寸與位置"
          onClick={() =>
            edit({
              width: undefined,
              height: undefined,
              x: undefined,
              gap: undefined,
              alignY: undefined,
              padding: undefined,
            })
          }
        >
          <RotateCcw />
        </button>
      </div>
      <div className="bxProportions" role="group" aria-label="區塊寬度預設">
        {presets.map(([caption, size]) => (
          <button
            type="button"
            key={size}
            aria-pressed={width === size && atMiddle}
            title={caption + ' · 置中佔欄寬 ' + size + '%'}
            onClick={() => edit({ width: size, x: Math.round((100 - size) / 2) })}
          >
            <i aria-hidden>
              <i style={{ width: size + '%' }} />
            </i>
            {caption}
          </button>
        ))}
      </div>
      <label className="bxWidth">
        <span>{width}%</span>
        <input
          type="range"
          aria-label="調整欄寬比例"
          min={25}
          max={100}
          value={width}
          onChange={(e) => resizeWidth(+e.target.value)}
        />
      </label>
      <div className="bxGrid">
        <Value label="寬度" value={box.width} unit="%" min={25} limit={100} set={resizeWidth} />
        {fixed && (
          <Value label="最小高" value={box.height} limit={2000} set={(height) => edit({ height })} />
        )}
        {(width < 100 || !!box.x) && (
          <Value
            label="左距"
            value={box.x}
            unit="%"
            limit={75}
            set={(x) => edit({ x, width: x == null ? box.width : Math.min(width, 100 - x) })}
          />
        )}
        <Value label="上距" value={box.gap} limit={320} set={(gap) => edit({ gap })} />
        {(!divider || box.padding != null) && (
          <Value label="內距" value={box.padding} limit={120} set={(padding) => edit({ padding })} />
        )}
        {width < 100 && (
          <div className="bxAlign">
            {[AlignStartVertical, AlignCenterVertical, AlignEndVertical].map((Icon, j) => (
              <button
                key={j}
                title={['靠左定位', '水平置中', '靠右定位'][j]}
                aria-pressed={[x === 0, atMiddle, atRight][j]}
                onClick={() => edit({ width, x: Math.round(((100 - width) * j) / 2) })}
              >
                <Icon />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="bxSizing">
        <span>{width === 100 ? '滿欄' : width + '% · 左 ' + x + '%'}</span>
        {box.height != null && (
          <button
            type="button"
            title="清除最小高度，保留位置與間距"
            onClick={() => edit({ height: undefined })}
          >
            恢復自動高度
          </button>
        )}
      </div>
      <div className="bxHint">
        <Move />
        {fixed
          ? '置中時兩側同步。Shift 單邊，雙擊滿欄。高度會配合內容。'
          : divider
            ? '調整線長或上方間距。'
            : '置中時兩側同步。Shift 單邊，雙擊滿欄。高度自動。'}
      </div>
      {multi ? (
        <>
          <div className="bxRow">
            <strong>{members.length} 欄排列</strong>
            <button onClick={() => ratio([])}>
              <Rows2 />
              合併為一欄
            </button>
          </div>
          {members.length === 2 && (
            <>
              <div
                className="bxSplit"
                style={{ gridTemplateColumns: left + 'fr ' + (12 - left) + 'fr' }}
              >
                <span>{left}</span>
                <span>{12 - left}</span>
                <input
                  aria-label="調整兩欄比例"
                  type="range"
                  min="2"
                  max="10"
                  step="1"
                  value={left}
                  onChange={(e) => {
                    const n = e.target.valueAsNumber
                    ratio([n, 12 - n])
                  }}
                />
              </div>
              <div className="bxAlign">
                {[4, 6, 8].map((n, j) => (
                  <button key={n} aria-pressed={n === left} onClick={() => ratio([n, 12 - n])}>
                    {['1 : 2', '1 : 1', '2 : 1'][j]}
                  </button>
                ))}
              </div>
            </>
          )}
          {members.length === 3 && (
            <div className="bxAlign">
              {[
                [4, 4, 4],
                [6, 3, 3],
                [3, 6, 3],
                [3, 3, 6],
              ].map((r) => (
                <button
                  key={r.join()}
                  aria-pressed={r.every((n, i) => n === boxFor(members[i], mobile).span)}
                  onClick={() => ratio(r)}
                >
                  {r.join(':')}
                </button>
              ))}
            </div>
          )}
          <small>合併為一欄會保留各區塊，依序直排。</small>
        </>
      ) : allowed(block) ? (
        <>
          <div className="bxRow">
            <strong>分欄</strong>
            <small>新增文字卡</small>
          </div>
          <div className="bxAlign">
            {[2, 3].map((n) => (
              <button key={n} disabled={list.length + n - 1 > 32} onClick={() => split(n)}>
                {n === 2 ? <Columns2 /> : <Columns3 />}切成 {n} 欄
              </button>
            ))}
          </div>
          <button
            className="bxJoin"
            disabled={!adjacent || !allowed(adjacent) || rowOf(list, adjacent, mobile).length > 1}
            onClick={() => apply(arrangeRow(list, [block, adjacent], mobile, [6, 6]))}
          >
            <Plus />
            與下一區塊併排
          </button>
        </>
      ) : (
        <small>此區保留整列，以容納主要內容。</small>
      )}
      {merged && (
        <details className="bxMerge" key={members.length + ':' + block.id}>
          <summary>{multi ? '合併這一列文字卡' : '與下一張文字卡合併'}</summary>
          <p>
            桌機與手機都會套用。保留第一張的樣式及定位，後面的標題與內文會依序加入。可用下方的復原箭頭撤回。
          </p>
          <button className="bxJoin" onClick={() => apply(merged)}>
            合成一張文字卡
          </button>
        </details>
      )}
    </div>
  )
}
