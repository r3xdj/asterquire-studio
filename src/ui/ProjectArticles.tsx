import { useState } from 'react'
import { ChevronUp, ChevronDown, X } from 'lucide-react'
import type { Entry } from '../shared/model'
import { isEnglish } from './i18n'
import './project-articles.css'

const t = (zh: string, en: string) => (isEnglish() ? en : zh)
export function ProjectArticles({
  entries,
  selected,
  update,
}: {
  entries: Entry[]
  selected: string[]
  update: (next: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, search] = useState('')
  const eligible = entries.filter((e) => e.kind === 'post' && !e.error && !e.unpublished)
  const bySlug = new Map(eligible.map((e) => [e.slug, e]))
  const key = query.trim().toLowerCase().normalize('NFC')
  const matches = open
    ? eligible.filter((e) =>
        [e.title, e.series, e.slug, ...e.categories, ...(e.postTags || [])]
          .join(' ')
          .toLowerCase()
          .normalize('NFC')
          .includes(key),
      )
    : []
  const move = (i: number, d: number) => {
    const next = selected.slice()
    next.splice(i + d, 0, ...next.splice(i, 1))
    update(next)
  }
  const remove = (slug: string) => update(selected.filter((v) => v !== slug))
  const title = t('相關文章', 'Related articles')
  return (
    <div className="projectArticles">
      <button className="outline" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title} · {selected.length}
      </button>
      {selected.length > 0 && (
        <ol aria-label={title}>
          {selected.map((slug, i) => {
            const entry = bySlug.get(slug)
            return (
              <li key={slug}>
                <span>
                  {entry?.title ||
                    t('未公開或找不到，網站將略過', 'Unavailable or unpublished. Hidden on the site.')}
                  <small>{slug}</small>
                </span>
                <button
                  type="button"
                  disabled={!i}
                  aria-label={t('上移', 'Move up') + ' ' + slug}
                  onClick={() => move(i, -1)}
                >
                  <ChevronUp />
                </button>
                <button
                  type="button"
                  disabled={i === selected.length - 1}
                  aria-label={t('下移', 'Move down') + ' ' + slug}
                  onClick={() => move(i, 1)}
                >
                  <ChevronDown />
                </button>
                <button
                  type="button"
                  aria-label={t('解除關聯', 'Unlink') + ' ' + slug}
                  onClick={() => remove(slug)}
                >
                  <X />
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {open && (
        <>
          <small>
            {t(
              '可選多篇公開文章。文章頁會自動連回這個專案。',
              'Choose any number of public posts. Each will link back to this project.',
            )}
          </small>
          <input
            type="search"
            aria-label={title}
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder={t(
              '搜尋標題、系列、分類、標籤或網址代號',
              'Search title, series, category, tag or slug',
            )}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.preventDefault()
            }}
          />
          <div className="projectChoices">
            {matches.map((e) => (
              <label key={e.path}>
                <input
                  type="checkbox"
                  checked={selected.includes(e.slug)}
                  onChange={(event) =>
                    event.target.checked ? update([...selected, e.slug]) : remove(e.slug)
                  }
                />
                <span>
                  {e.title}
                  <small>{[e.series, e.date?.slice(0, 10), e.slug].filter(Boolean).join(' · ')}</small>
                </span>
              </label>
            ))}
            {!matches.length && (
              <small>{t('找不到符合的公開文章。', 'No matching public articles.')}</small>
            )}
          </div>
        </>
      )}
    </div>
  )
}
