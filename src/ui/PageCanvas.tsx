import { itemCommands } from './design-actions'
import { useState } from 'react'
import { GripVertical, Image, Copy, ArrowUpRight } from 'lucide-react'
import type { Page } from '../shared/composer'
import './page-canvas.css'
export function PageCanvas({ page, onChange }: { page: Page; onChange: (p: Page) => void }) {
  const [mobile, phone] = useState(false)
  const [hover, over] = useState<number>()
  function move(i: number, to: number) {
    const blocks = page.blocks.slice()
    blocks.splice(to, 0, ...blocks.splice(i, 1))
    onChange({ ...page, blocks })
    requestAnimationFrame(() => document.querySelectorAll<HTMLElement>('.pcBlock')[to]?.focus())
  }
  function focus(i: number) {
    const row = document.querySelectorAll<HTMLElement>('.pageForm .arrange')[i]
    row?.scrollIntoView({ block: 'center' })
    ;(
      row?.querySelector<HTMLElement>('textarea,input') || row?.querySelector<HTMLElement>('select')
    )?.focus({ preventScroll: true })
  }
  return (
    <div role="region" aria-label="獨立頁試排" className="pageCanvas">
      <div className="row">
        <b className="grow">獨立頁試排</b>
        <button aria-pressed={!mobile} onClick={() => phone(false)}>
          桌機
        </button>
        <button aria-pressed={mobile} onClick={() => phone(true)}>
          手機
        </button>
      </div>
      <small>點選段落跳至欄位，拖曳交換順序。圖片以替代文字示意。</small>
      <div className="pcWindow" data-mobile={mobile}>
        <div className="pcInner" style={{ width: mobile || page.wide ? '96%' : '74%' }}>
          <h3>{page.title || '未命名'}</h3>
          {page.blocks.map(({ type, text, url }, i) => (
            <div
              key={i}
              className="pcRow"
              {...itemCommands({
                renameTitle: '編輯區塊',
                rename: () => focus(i),
                remove: () => onChange({ ...page, blocks: page.blocks.filter((_, k) => k !== i) }),
                duplicate:
                  page.blocks.length < 300
                    ? () =>
                        onChange({
                          ...page,
                          blocks: [
                            ...page.blocks.slice(0, i + 1),
                            { ...page.blocks[i] },
                            ...page.blocks.slice(i + 1),
                          ],
                        })
                    : undefined,
                up: i ? () => move(i, i - 1) : undefined,
                down: i + 1 < page.blocks.length ? () => move(i, i + 1) : undefined,
              })}
              data-target={hover === i}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('application/x-asterquire-block')) {
                  e.preventDefault()
                  over(i)
                }
              }}
              onDrop={(e) => {
                e.preventDefault()
                over(undefined)
                const key = e.dataTransfer.getData('application/x-asterquire-block'),
                  start = Number(key)
                if (!key || !Number.isInteger(start) || !page.blocks[start] || start === i) return
                const blocks = page.blocks.slice()
                blocks.splice(i, 0, ...blocks.splice(start, 1))
                onChange({ ...page, blocks })
              }}
            >
              <button
                draggable
                onDragEnd={() => over(undefined)}
                onDragStart={(e) => e.dataTransfer.setData('application/x-asterquire-block', String(i))}
                className="pcBlock"
                data-kind={type}
                onClick={() => focus(i)}
                aria-label={'前往第 ' + (i + 1) + ' 個區塊'}
              >
                <GripVertical size={14} />
                <span>
                  {type === 'rule' ? (
                    <hr />
                  ) : type === 'image' ? (
                    <>
                      <Image size={16} />　{text || url || '圖片'}
                    </>
                  ) : type === 'link' ? (
                    <>
                      {text || url || '連結'} <ArrowUpRight size={13} />
                    </>
                  ) : (
                    text || '尚未輸入內容'
                  )}
                </span>
              </button>
              <button
                disabled={page.blocks.length >= 300}
                title={'複製第 ' + (i + 1) + ' 個區塊'}
                onClick={() => {
                  const blocks = page.blocks.slice()
                  blocks.splice(i + 1, 0, { ...blocks[i] })
                  onChange({ ...page, blocks })
                  requestAnimationFrame(() => focus(i + 1))
                }}
              >
                <Copy size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
