import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Folder,
  FolderOpen,
  Layers,
  Search,
  X,
} from 'lucide-react'
import { isEnglish } from './i18n'
import { imeKey } from './composition'
import { foldText } from '../shared/library'
import type { Entry } from '../shared/model'
import { tone } from './category-tone'
import './category-filter.css'

const sep = ' / '
const parent = (key: string) => key.slice(0, Math.max(0, key.lastIndexOf(sep)))
function ancestors(key: string) {
  const paths = []
  while ((key = parent(key))) paths.push(key)
  return paths
}

type Props = {
  value: string
  options: string[]
  matches: Entry[]
  pending?: boolean
  label?: string
  placeholder?: string
  clearable?: boolean
  triggerText?: string
  inline?: boolean
  badges?: Record<string, string>
  choose: (value: string) => void
}

export function CategoryFilter(props: Props) {
  const { value, choose, label = '文章分類', placeholder = '所有分類', triggerText, clearable } = props
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, show] = useState(false)
  const [expanded, expand] = useState(() => new Set(ancestors(value)))
  const id = useId()
  function toggle() {
    if (!open && value) expand((prev) => new Set([...prev, ...ancestors(value)]))
    show(!open)
  }
  function close() {
    show(false)
    trigger.current?.focus({ preventScroll: true })
  }
  if (props.inline)
    return (
      <CategoryPicker
        {...props}
        id={id}
        expanded={expanded}
        expand={expand}
        close={() => {}}
        dismiss={() => {}}
      />
    )
  return (
    <div className="catFilter" data-chosen={!!value && clearable}>
      <button
        type="button"
        ref={trigger}
        aria-label={label}
        title={value || placeholder}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => {
          if (!open && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault()
            toggle()
          }
        }}
      >
        <Layers />
        {!triggerText && parent(value) ? (
          <span className="catSelection">
            <small>{parent(value)}</small>
            <span>{value.split(sep).at(-1)}</span>
          </span>
        ) : (
          <span>{triggerText || value || placeholder}</span>
        )}
        <ChevronDown />
      </button>
      {clearable && value && (
        <button
          type="button"
          title="清除分類"
          aria-label="清除分類"
          onClick={() => {
            choose('')
            close()
          }}
        >
          <X />
        </button>
      )}
      {open &&
        createPortal(
          <CategoryPicker
            {...props}
            id={id}
            anchor={trigger.current!}
            expanded={expanded}
            expand={expand}
            close={close}
            dismiss={() => show(false)}
          />,
          trigger.current?.closest('dialog[open]') || document.body,
        )}
    </div>
  )
}

function CategoryPicker({
  value,
  options,
  matches,
  pending,
  clearable,
  inline,
  badges,
  label,
  placeholder,
  choose,
  id,
  anchor,
  expanded,
  expand,
  close,
  dismiss,
}: Props & {
  id: string
  anchor?: HTMLButtonElement
  expanded: Set<string>
  expand: (paths: Set<string>) => void
  close: () => void
  dismiss: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, search] = useState('')
  const [active, focus] = useState(value)
  const [keyboard, fromKeyboard] = useState(false)
  const terms = foldText(query)
    .split(/[\s/]+/)
    .filter(Boolean)
  const filtering = terms.length > 0
  const children = new Map<string, string[]>()
  for (const path of options) {
    const key = parent(path)
    if (!children.has(key)) children.set(key, [])
    children.get(key)!.push(path)
  }
  const counts = new Map([['', matches.length]])
  for (const { categories } of matches) {
    for (let i = 1; i <= categories.length; i++) {
      const key = categories.slice(0, i).join(sep)
      counts.set(key, (counts.get(key) || 0) + 1)
    }
  }
  const paths: string[] = []
  function visit(root: string) {
    for (const key of children.get(root) || []) {
      paths.push(key)
      if (expanded.has(key)) visit(key)
    }
  }
  if (filtering) {
    // Search the full path across collapsed branches. Keep the parent as context.
    for (const key of options) if (terms.every((term) => foldText(key).includes(term))) paths.push(key)
  } else {
    if (clearable) paths.push('')
    visit('')
  }
  const current = paths.includes(active) ? active : paths[0]
  const index = paths.indexOf(current)
  const branches = [...children.keys()].filter(Boolean)
  const allOpen = branches.every((key) => expanded.has(key))
  const treeId = id + '-tree'
  useLayoutEffect(() => {
    const el = panel.current!
    if (!anchor) return
    const button = anchor
    el.showPopover()
    function place() {
      const box = button.getBoundingClientRect()
      if (box.bottom < 0 || box.top > innerHeight) return dismiss()
      const below = innerHeight - box.bottom - 16
      const above = box.top - 16
      const up = below < 320 && above > below
      el.style.maxHeight = Math.min(460, up ? above : below) + 'px'
      el.style.left = Math.max(10, Math.min(box.left, innerWidth - el.offsetWidth - 10)) + 'px'
      el.style.top = up ? 'auto' : box.bottom + 6 + 'px'
      el.style.bottom = up ? innerHeight - box.top + 6 + 'px' : 'auto'
    }
    const outside = (event: Event) => {
      const target = event.target as Node
      if (!el.contains(target) && !anchor.parentElement?.contains(target)) dismiss()
    }
    place()
    input.current?.focus({ preventScroll: true })
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    return () => {
      if (el.matches(':popover-open')) el.hidePopover()
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
    }
  }, [anchor])
  useLayoutEffect(() => {
    const selected = document.getElementById(treeId + index)
    if (!selected) return
    const list = selected.parentElement!
    const box = selected.getBoundingClientRect(),
      bounds = list.getBoundingClientRect()
    if (box.top < bounds.top) list.scrollTop += box.top - bounds.top
    else if (box.bottom > bounds.bottom) list.scrollTop += box.bottom - bounds.bottom
  }, [index, treeId, current, query])
  function toggleBranch(key: string) {
    const next = new Set(expanded)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    expand(next)
    focus(key)
  }
  function select(key: string) {
    choose(key)
    if (inline) {
      search('')
      focus(key)
      expand(new Set([...expanded, ...ancestors(key)]))
    } else close()
  }
  function keyDown(e: KeyboardEvent) {
    if (imeKey(e.nativeEvent) || e.altKey || e.ctrlKey || e.metaKey || (e.shiftKey && e.key !== 'Tab'))
      return
    if (e.key === 'Tab') {
      if (!inline) close()
      return
    }
    if (e.key === 'Escape') {
      if (inline) {
        if (query) {
          search('')
          focus(value)
        } else input.current?.blur()
      } else close()
    } else if (e.target !== input.current) return
    else if (!paths.length) {
      if (e.key === 'Enter') e.preventDefault()
      return
    } else if (e.key === 'Enter') select(current)
    else if (e.key === 'ArrowDown') focus(paths[(index + 1) % paths.length])
    else if (e.key === 'ArrowUp') focus(paths[(index + paths.length - 1) % paths.length])
    else if (query) return
    else if (e.key === 'Home') focus(paths[0])
    else if (e.key === 'End') focus(paths[paths.length - 1])
    else if (e.key === 'ArrowRight' && current && children.has(current)) {
      if (expanded.has(current)) focus(children.get(current)![0])
      else toggleBranch(current)
    } else if (e.key === 'ArrowLeft' && current) {
      if (expanded.has(current)) toggleBranch(current)
      else focus(parent(current))
    } else return
    fromKeyboard(true)
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <div
      className={inline ? 'catInline' : 'catPopover'}
      popover={inline ? undefined : 'manual'}
      id={id}
      ref={panel}
      role={inline ? 'group' : 'dialog'}
      aria-label={label ? (isEnglish() ? label : label + '清單') : '篩選文章分類'}
      onKeyDown={keyDown}
    >
      <div className="catSearch">
        <Search />
        <input
          ref={input}
          role="combobox"
          autoComplete="off"
          aria-expanded="true"
          aria-haspopup="tree"
          aria-label="搜尋分類"
          placeholder={inline ? '搜尋分類' : '搜尋分類或子分類'}
          value={query}
          aria-controls={treeId}
          aria-activedescendant={index >= 0 ? treeId + index : undefined}
          onChange={(e) => {
            fromKeyboard(true)
            search(e.target.value)
            focus(e.target.value ? '' : value)
          }}
        />
        {query ? (
          <button
            type="button"
            title="清除搜尋"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              search('')
              focus(value)
            }}
          >
            <X />
          </button>
        ) : (
          branches.length > 0 && (
            <button
              type="button"
              title={allOpen ? '全部收合' : '全部展開'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                expand(new Set(allOpen ? [] : branches))
                if (allOpen) focus(current.split(sep)[0])
              }}
            >
              {allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
            </button>
          )
        )}
      </div>
      <div
        className="catOptions"
        role="tree"
        aria-label="分類清單"
        id={treeId}
        data-keyboard={keyboard}
        onPointerMove={() => keyboard && fromKeyboard(false)}
      >
        {paths.map((key, i) => {
          const parts = key.split(sep)
          const level = filtering ? 1 : parts.length
          const branch = !!key && !filtering && children.has(key)
          const selected = value === key
          const open = expanded.has(key)
          const count = counts.get(key) || 0
          return (
            <div
              key={key}
              id={treeId + i}
              role="treeitem"
              data-tone={key ? tone(key) : undefined}
              aria-label={key || '所有分類'}
              aria-level={level}
              aria-description={pending ? '計算中' : count + ' 篇'}
              aria-selected={selected}
              aria-expanded={branch ? open : undefined}
              data-current={i === index}
              data-empty={!pending && !count}
              title={key || '所有分類'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(key)}
              className="catOption"
              style={{
                paddingLeft:
                  Math.min(inline ? 3 : 6, level - 1) * (inline ? 12 : 18) + (inline ? 1 : 6),
              }}
            >
              {branch ? (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={(open ? '收合 ' : '展開 ') + key}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleBranch(key)
                  }}
                >
                  <ChevronRight />
                </button>
              ) : level > 1 ? (
                <span className="catTwig" />
              ) : (
                <span className="catInset" />
              )}
              {!key ? <Layers /> : branch && open ? <FolderOpen /> : <Folder />}
              <span className="catName">
                {parts.at(-1) || '所有分類'}
                {filtering && parent(key) && <small>{parent(key)}</small>}
              </span>
              {badges?.[key] && (
                <span className="catBadge" title={badges[key]} aria-label={badges[key]} />
              )}
              {selected && !inline && <Check className="catCheck" />}
              <span className="catCount">{pending ? '…' : count}</span>
            </div>
          )
        })}
      </div>
      {!paths.length && (
        <p role="status">{filtering ? '找不到這個分類，請換個關鍵字。' : '尚無分類'}</p>
      )}
    </div>
  )
}
