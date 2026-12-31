import { tr } from './i18n'
import { useState, type KeyboardEvent } from 'react'
import {
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalSpaceBetween,
  AlignVerticalSpaceBetween,
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  ChevronRight,
  Copy,
  Group,
  Layers,
  Monitor,
  Smartphone,
  Ungroup,
  X,
} from 'lucide-react'
import type { DesignBlock } from '../shared/appearance-schema'
import { boxFor } from '../shared/box-layout'
import { imeKey } from './composition'
import './multi-inspector.css'
type Props = {
  members: DesignBlock[]
  mobile: boolean
  action: (op: string, value?: number | string) => void
  label: (b: DesignBlock) => string
}
const horizontal = [
  ['left', '靠左對齊', '靠左', AlignStartVertical],
  ['center', '水平置中', '置中', AlignCenterVertical],
  ['right', '靠右對齊', '靠右', AlignEndVertical],
] as const
const vertical = [
  ['start', '頂端對齊', '靠上', AlignStartHorizontal],
  ['middle', '垂直置中', '居中', AlignCenterHorizontal],
  ['end', '底端對齊', '靠下', AlignEndHorizontal],
  ['stretch', '等高延展', '等高', ChevronsUpDown],
] as const
function key(e: KeyboardEvent<HTMLInputElement>, restore: () => void) {
  if (imeKey(e.nativeEvent)) return
  if (e.key === 'Escape') {
    e.stopPropagation()
    e.preventDefault()
    restore()
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    e.currentTarget.blur()
  }
}
function Field({
  label,
  value,
  limit,
  min = 0,
  apply,
}: {
  label: string
  value: number | undefined | 'mixed'
  limit: number
  min?: number
  apply: (n: number) => void
}) {
  const [draft, write] = useState<string>()
  return (
    <label className="miField">
      <span>{label}</span>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={limit}
        placeholder={value === 'mixed' ? '混合' : '自動'}
        value={draft ?? (value === 'mixed' ? '' : (value ?? ''))}
        onChange={(e) => write(e.currentTarget.value)}
        onKeyDown={(e) => key(e, () => write(undefined))}
        onBlur={(e) => {
          if (draft === undefined) return
          const n = e.currentTarget.valueAsNumber
          write(undefined)
          if (Number.isFinite(n)) apply(Math.min(limit, Math.max(min, Math.round(n))))
        }}
      />
      <small>{min ? '%' : 'px'}</small>
    </label>
  )
}
export function MultiInspector({ members, mobile, action, label }: Props) {
  const boxes = members.map((b) => boxFor(b, mobile))
  const group = boxes[0]?.group
  const together = !!group && boxes.every((b) => b.group === group)
  const row = boxes[0]?.row
  const inline = !!row && boxes.every((b) => b.row === row)
  const canSplit =
    members.length <= 4 &&
    members.every((b) => !b.hidden && b.kind !== 'hero' && b.kind !== 'feed' && b.id !== 'content')
  const canCopy = members.every((b) => b.kind === 'text' || b.kind === 'divider')
  const equal = (k: 'width' | 'height' | 'padding') =>
    boxes.every((b) => b[k] === boxes[0]?.[k]) ? boxes[0]?.[k] : 'mixed'
  const [gap, changeGap] = useState('0')
  const groupName = boxes[0]?.groupName ?? ''
  const Device = mobile ? Smartphone : Monitor
  const gapValue = Math.min(320, Math.max(0, Math.round(Number(gap) || 0)))
  return (
    <section className="mi" aria-label="多選屬性">
      <div className="miHeading">
        <strong>
          <Layers />
          已選 {members.length} 個
        </strong>
        <span>
          <Device />
          {mobile ? '手機' : '桌機'}
        </span>
        <button
          type="button"
          aria-label="解除多選"
          title="解除多選 · Esc"
          onClick={() => action('clear')}
        >
          <X />
        </button>
      </div>
      <div className="miLine">
        <button
          type="button"
          className="miGroup"
          aria-label={together ? '解除群組' : '建立群組'}
          title={together ? '解除群組 · Ctrl+Shift+G' : '建立群組 · Ctrl+G'}
          onClick={() => action(together ? 'ungroup' : 'group')}
        >
          {together ? <Ungroup /> : <Group />}
          {together ? '解除群組' : '建立群組'}
        </button>
        <button type="button" aria-label="整組上移" title="整組上移" onClick={() => action('up')}>
          <ArrowUp />
        </button>
        <button type="button" aria-label="整組下移" title="整組下移" onClick={() => action('down')}>
          <ArrowDown />
        </button>
        <button
          type="button"
          disabled={!canCopy}
          aria-label="複製選取區塊"
          title={canCopy ? '複製選取區塊' : '只能複製文字卡與分隔線'}
          onClick={() => action('duplicate')}
        >
          <Copy />
        </button>
      </div>
      {together ? (
        <label className="miName">
          群組名稱
          <input
            type="text"
            data-group-name="" aria-label="群組名稱"
            maxLength={48}
            key={group + ':' + groupName}
            defaultValue={groupName}
            placeholder="為群組命名"
            onKeyDown={(e) =>
              key(e, () => {
                e.currentTarget.value = groupName
              })
            }
            onBlur={(e) => {
              const value = e.currentTarget.value.trim()
              e.currentTarget.value = value || groupName
              if (value && value !== groupName) action('name', value)
            }}
          />
        </label>
      ) : (
        boxes.some((b) => !!b.group) && (
          <button type="button" onClick={() => action('ungroup')}>
            <Ungroup />
            解除群組
          </button>
        )
      )}
      <small>
        {together ? 'Ctrl+Shift+G 解除群組' : 'Ctrl+G 群組'} · 只套用到{mobile ? '手機' : '桌機'}
      </small>
      <div className="miTitle">
        對齊 <small>欄內位置</small>
      </div>
      <div className="miRail" role="group" aria-label="水平對齊">
        {horizontal.map(([op, name, t, Icon]) => (
          <button type="button" key={op} aria-label={tr(name)} title={tr(name)} onClick={() => action(op)}>
            <Icon />
            {tr(t)}
          </button>
        ))}
      </div>
      <div className="miRail" role="group" aria-label="垂直對齊">
        {vertical.map(([op, name, t, Icon]) => (
          <button
            type="button"
            key={op}
            aria-label={tr(name)}
            title={inline ? tr(name) : '請先將區塊排在同一列'}
            disabled={!inline}
            aria-pressed={
              inline && boxes.every((b) => (b.alignY ?? 'start') === (op === 'middle' ? 'center' : op))
            }
            onClick={() => action(op)}
          >
            <Icon />
            {tr(t)}
          </button>
        ))}
      </div>
      {!inline && <small>先排成同一列，再上下對齊。</small>}
      <div className="miTitle">平均分布</div>
      <div className="miChoices">
        <button
          type="button"
          aria-label="水平平均分布"
          disabled={!canSplit}
          title="將 2 至 4 個區塊排成等寬欄"
          onClick={() => action('horizontal')}
        >
          <AlignHorizontalSpaceBetween />
          水平等欄
        </button>
        <button
          type="button"
          aria-label="垂直平均分布"
          title="改為單欄直排，統一額外間距"
          onClick={() => action('vertical', gapValue)}
        >
          <AlignVerticalSpaceBetween />
          垂直等距
        </button>
      </div>
      {!canSplit && <small>水平分布限 2 至 4 個可分欄區塊。</small>}
      <label className="miField">
        <span>垂直額外間距</span>
        <input
          aria-label="垂直額外間距"
          type="number"
          min={0}
          max={320}
          value={gap}
          onChange={(e) => changeGap(e.currentTarget.value)}
          onBlur={() => changeGap(String(gapValue))}
          onKeyDown={(e) => key(e, () => changeGap('0'))}
        />
        <small>px</small>
      </label>
      <div className="miTitle">
        統一尺寸 <small>Enter 套用</small>
      </div>
      <Field
        label="寬度"
        min={25}
        limit={100}
        value={equal('width')}
        apply={(v) => action('width', v)}
      />
      <Field label="最小高度" limit={2000} value={equal('height')} apply={(v) => action('height', v)} />
      <Field label="內距" limit={120} value={equal('padding')} apply={(v) => action('padding', v)} />
      <div className="miTitle">
        編輯成員{' '}
        <button type="button" onClick={() => action('single')}>
          僅編輯主選
        </button>
      </div>
      {members.map((b) => (
        <button
          type="button"
          className="miMember"
          key={b.id}
          title={'單獨編輯 · ' + label(b)}
          onClick={() => action('member', b.id)}
        >
          <span>{label(b)}</span>
          <ChevronRight />
        </button>
      ))}
    </section>
  )
}
