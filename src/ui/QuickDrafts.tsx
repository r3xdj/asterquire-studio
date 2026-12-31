import { useState } from 'react'
import { ChevronDown, Feather, ArrowUp, ArrowDown, Settings2 } from 'lucide-react'
import { tr } from './i18n'
import { menuAt } from './Desk'
import { useStudio } from './studio'
import { Templates } from './Templates'
import { itemCommands } from './design-actions'

export function QuickDrafts() {
  const s = useStudio()
  const [edit, toggle] = useState(false)
  const builtins = [
    ['post', tr('一般文章')],
    ['math', tr('數學筆記')],
    ['poem', tr('新詩')],
    ['dev', tr('技術寫作')],
  ]
  const all = new Map(builtins.map(([id, name]) => [id, name] as const))
  for (const t of s.templates) all.set('template:' + t.name, t.name + ' · ' + tr('範本'))
  const chosen = (s.prefs.quickDrafts ?? [...all.keys()].slice(1)).filter((id) => all.has(id))
  const save = (next?: string[]) => {
    s.prefs.quickDrafts = next
    s.persist()
  }
  return (
    <>
      <button
        className="outline fromTemplate"
        aria-haspopup="menu"
        onClick={(e) =>
          menuAt(e, [
            ...chosen.map((k) => [all.get(k)!, () => s.newDoc(k)] as [string, () => void]),
            [tr('自訂快速起稿'), () => toggle(true)],
          ])
        }
      >
        <Feather />
        {tr('快速起稿')}
        <ChevronDown />
      </button>
      {edit && (
        <div
          className="box quickEdit"
          onKeyDown={(e) => {
            if (
              e.key === 'Escape' &&
              !e.nativeEvent.isComposing &&
              !(e.target as HTMLElement).closest('.templateEditor')
            ) {
              e.stopPropagation()
              toggle(false)
            }
          }}
        >
          <div className="row">
            <Settings2 />
            <strong className="grow">自訂快速起稿</strong>
            <button onClick={() => save()}>還原預設</button>
            <button className="primary" onClick={() => toggle(false)}>
              完成
            </button>
          </div>
          <p>勾選常用範本，調整選單順序。下方可以新增自己的分類、版型與起始內文。</p>
          {[...chosen, ...[...all.keys()].filter((id) => !chosen.includes(id))].map((k) => {
            const i = chosen.indexOf(k),
              enabled = i !== -1
            const move = (n: number) => {
              const a = chosen.slice()
              a.splice(n, 0, ...a.splice(i, 1))
              save(a)
            }
            const up = i > 0 ? () => move(i - 1) : undefined,
              down = enabled && i < chosen.length - 1 ? () => move(i + 1) : undefined
            const flip = () => save(enabled ? chosen.filter((v) => v !== k) : [...chosen, k])
            return (
              <div
                className="row"
                key={k}
                tabIndex={0}
                {...(enabled
                  ? itemCommands({
                      up,
                      down,
                      remove: enabled ? flip : undefined,
                      removeTitle: '隱藏',
                    })
                  : {})}
              >
                <label className="grow">
                  <input type="checkbox" checked={enabled} onChange={flip} /> {all.get(k)}
                </label>
                {enabled && (
                  <>
                    <button title="上移" disabled={!up} onClick={up}>
                      <ArrowUp />
                    </button>
                    <button title="下移" disabled={!down} onClick={down}>
                      <ArrowDown />
                    </button>
                  </>
                )}
              </div>
            )
          })}
          <Templates />
        </div>
      )}
    </>
  )
}
