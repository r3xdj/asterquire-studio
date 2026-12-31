import { flushSync } from 'react-dom'
import { useEffect, useState, useRef } from 'react'
import { api } from './studio'
import { categoryFile, categoryNames, parseSettings } from '../shared/category-management'
import { categoryParts, categoryRoute, validateBranch } from '../shared/categories'
import { CategoryFilter } from './CategoryFilter'
import { isEnglish } from './i18n'
import type { Entry } from '../shared/model'
import './category-field.css'

export function CategoryField({
  value,
  entries,
  onChange,
  plan = false,
  required = false,
}: {
  value: string
  entries: Entry[]
  onChange: (v: string) => void
  plan?: boolean
  required?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const parts = categoryParts(value)
  const levels = parts.at(-1) === '' ? parts.slice(0, -1) : parts
  const [config, set] = useState<ReturnType<typeof parseSettings>>({})
  useEffect(() => {
    let live = true
    api('read', categoryFile)
      .then((d) => {
        if (live) set(parseSettings(d.raw))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  const all = [...entries, ...Object.keys(config).map((k) => ({ categories: k.split('/') }))]
  const options = categoryNames(entries, config).map((path) => path.split('/').join(' / '))
  const selected = levels.join(' / ')
  const fieldId = plan ? 'plan-category' : 'category'
  let error = ''
  try {
    validateBranch(levels, all)
  } catch (e) {
    error = (e as Error).message
  }
  const edit = (parent: string[]) => {
    flushSync(() => onChange(parent.length ? parent.join(' / ') + ' / ' : ''))
    const el = input.current
    el?.focus()
    if (el) el.setSelectionRange(el.value.length, el.value.length)
  }
  return (
    <div className="categoryField">
      <label htmlFor={fieldId}>{plan ? '計畫分類' : '分類路徑'}</label>
      <div className="categoryInput">
        <input
          id={fieldId}
          required={required}
          aria-describedby={required && !value.trim() ? 'category-required' : undefined}
          name={plan ? 'category' : undefined}
          ref={input}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={plan ? '可留空，或輸入新的分類' : '選擇或新建分類，以 / 分層'}
        />
        <CategoryFilter
          label={plan ? '選擇計畫分類' : '選擇文章分類'}
          placeholder="選擇分類"
          triggerText="選擇分類"
          value={options.includes(selected) ? selected : ''}
          options={options}
          matches={entries}
          choose={onChange}
        />
      </div>
      {required && !value.trim() && (
        <small id="category-required">
          {isEnglish()
            ? 'Required. Type a name such as Notes to create your first category.'
            : '必填。直接輸入名稱就能建立分類，例如「筆記」。'}
        </small>
      )}
      {!plan && (
        <div className="row wrap branchTrail" aria-label="分類階層">
          <button type="button" onClick={() => edit([])}>
            ＋ 新建分類
          </button>
          {levels.length > 0 && (
            <button type="button" onClick={() => edit(levels)} disabled={!!error}>
              ＋ 新建子分類
            </button>
          )}
          {levels.length > 1 && (
            <button type="button" onClick={() => edit(levels.slice(0, -1))}>
              ＋ 新建同層分類
            </button>
          )}
        </div>
      )}
      {!plan &&
        (error ? (
          <small role="status">{error}</small>
        ) : parts.at(-1) === '' ? (
          <small>輸入下層名稱或選擇既有分類</small>
        ) : levels.length > 0 ? (
          <small>
            {decodeURI(
              categoryRoute(levels.map((n, i) => config[levels.slice(0, i + 1).join('/')]?.slug || n)),
            )}{' '}
            · {options.includes(selected) ? '既有分類' : '新分類'}
          </small>
        ) : null)}
    </div>
  )
}
