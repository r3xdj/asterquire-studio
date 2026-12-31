import { useEffect, useState } from 'react'
import { siteConfig } from '../shared/site-settings'
import { useStudio, api } from './studio'
import { tr } from './i18n'
import { imeKey } from './composition'

function enabled(raw: string) {
  try {
    return JSON.parse(raw)?.tags === true
  } catch {
    return false
  }
}
export function usePostTags(initial: unknown) {
  const s = useStudio()
  const src = s.entries.find((e) => e.path === siteConfig)
  const buffer = s.tabs.find((d) => d.path === siteConfig)
  const [on, setOn] = useState(false)
  useEffect(() => {
    let live = true
    setOn(false)
    if (src && !buffer)
      void api('read', siteConfig)
        .then((d) => {
          if (live) setOn(enabled(d.raw))
        })
        .catch(() => {})
    return () => {
      live = false
    }
  }, [src?.version, !!buffer, s.project])
  const [tags, change] = useState<string[]>(() =>
    Array.isArray(initial) ? initial.map(String) : typeof initial === 'string' ? [initial] : [],
  )
  const [pending, edit] = useState('')
  const [dirty, touch] = useState(false)
  const merge = (values: string[], next: string) =>
    Array.from(
      new Set([
        ...values,
        ...next
          .split(/[,，]/)
          .map((x) => x.trim().normalize('NFC'))
          .filter(Boolean),
      ]),
    )
  const update = (values: string[]) => {
    touch(true)
    change(values)
  }
  const add = (next: string) => {
    update(merge(merge(tags, pending), next))
    edit('')
  }
  const visible = buffer ? enabled(buffer.raw) : on
  return {
    visible,
    dirty: dirty || !!pending.trim(),
    values: merge(tags, pending),
    tags,
    pending,
    edit,
    add,
    remove: (tag: string) => update(tags.filter((t) => t !== tag)),
  }
}

export function PostTags({ state }: { state: ReturnType<typeof usePostTags> }) {
  const s = useStudio()
  const matches = [...new Set(s.articles.flatMap((e) => e.postTags ?? []))]
    .filter(
      (t) => !state.tags.includes(t) && t.toLowerCase().includes(state.pending.trim().toLowerCase()),
    )
    .sort()
    .slice(0, 8)
  return (
    <div className="box">
      <label>
        {tr('文章標籤')}
        <input
          value={state.pending}
          placeholder={tr('用逗號分隔')}
          onChange={(e) => state.edit(e.target.value)}
          onKeyDown={(e) => {
            if (imeKey(e.nativeEvent)) return
            if (['Enter', ',', '，'].includes(e.key)) {
              e.preventDefault()
              state.add(state.pending)
            }
            if (e.key === 'Backspace' && !state.pending && state.tags.length)
              state.remove(state.tags.at(-1)!)
          }}
        />
      </label>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {state.tags.map((tag) => (
          <button key={tag} type="button" className="primary" onClick={() => state.remove(tag)}>
            #{tag} ×
          </button>
        ))}
        {matches.map((tag) => (
          <button key={tag} type="button" className="outline" onClick={() => state.add(tag)}>
            + {tag}
          </button>
        ))}
      </div>
    </div>
  )
}
