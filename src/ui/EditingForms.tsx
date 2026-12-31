import { GripVertical, Plus, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { blockSelection } from './TextEditor'
import { useStudio } from './studio'
export function TableForm() {
  const s = useStudio()
  const [selection] = useState(() => blockSelection(true))
  const src = selection?.text.trim() || ''
  const lines = src.split('\n').map((row) =>
    row
      .trim()
      .replace(/^\||(?<!\\)\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((v) => v.trim().replaceAll('\\|', '|')),
  )
  const existing =
    lines.length >= 2 &&
    lines[1].every((t) => /^:?-+:?$/.test(t)) &&
    lines[0].length === lines[1].length &&
    lines.every((row) => row.length <= lines[1].length)
  const [cells, set] = useState(() =>
    existing
      ? [lines[0], ...lines.slice(2)].map((row) => lines[1].map((_, i) => row[i] ?? ''))
      : [
          ['欄位一', '欄位二'],
          ['', ''],
          ['', ''],
        ],
  )
  const [align, format] = useState(() => (existing ? lines[1] : ['---', '---']))
  const cols = align.length
  const line = (row: string[]) => '| ' + row.map((x) => x.replaceAll('|', '\\|')).join(' | ') + ' |'
  const output = [line(cells[0]), line(align), ...cells.slice(1).map(line)].join('\n')
  const grid = useRef<HTMLDivElement>(null)
  const moving = useRef<number | null>(null)
  const [drag, mark] = useState<{ from: number; to: number } | null>(null)
  const [notice, announce] = useState('')
  // Transfer focus in the same commit. A delayed animation frame can steal
  // the next Alt+Arrow press from a different column after a fast drop.
  const nextFocus = useRef('')
  function focusAt(selector: string) {
    nextFocus.current = selector
  }
  useLayoutEffect(() => {
    if (!nextFocus.current) return
    const el = grid.current?.querySelector<HTMLElement>(nextFocus.current)
    nextFocus.current = ''
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [cells])
  function addColumn(left: boolean) {
    announce('')
    set(cells.map((row) => (left ? ['', ...row] : [...row, ''])))
    format(left ? ['---', ...align] : [...align, '---'])
    focusAt('[data-cell="0-' + (left ? 0 : cols) + '"]')
  }
  function cancelDrag() {
    moving.current = null
    mark(null)
  }
  function move(from: number, to: number) {
    cancelDrag()
    if (from === to || from < 0 || from >= cols || to < 0 || to >= cols) return
    const shift = (row: string[]) => {
      const copy = [...row]
      copy.splice(to, 0, ...copy.splice(from, 1))
      return copy
    }
    set(cells.map(shift))
    format(shift(align))
    announce('第' + (from + 1) + '欄已移至第' + (to + 1) + '欄')
    focusAt('[data-grip="' + to + '"]')
  }
  const edge = (j: number) =>
    drag?.from === j ? 'moving' : drag?.to === j ? (drag.from < j ? 'after' : 'before') : ''
  const add = (left: boolean) => (
    <button
      type="button"
      className={'tablePlus ' + (left ? 'atLeft' : 'atRight')}
      title={left ? '在最左側新增一欄' : '在最右側新增一欄'}
      aria-label={left ? '在最左側新增一欄' : '在最右側新增一欄'}
      onClick={() => addColumn(left)}
    >
      <Plus />
    </button>
  )
  return (
    <>
      <p className="mut">拖曳欄首握把調整順序，或選取握把後按 Alt + ← →。左右加欄，底部加列。</p>
      <div className="tableGrid" ref={grid}>
        <div className="tableScroll">
          <table
            onDragOver={(e) => {
              const from = moving.current
              const cell = (e.target as Element).closest<HTMLElement>('[data-col]')
              if (from === null || !cell) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              const to = Number(cell.dataset.col)
              if (drag?.to !== to) mark({ from, to })
            }}
            onDrop={(e) => {
              const from = moving.current
              const cell = (e.target as Element).closest<HTMLElement>('[data-col]')
              if (from === null) return
              e.preventDefault()
              e.stopPropagation()
              if (cell) move(from, Number(cell.dataset.col))
              else cancelDrag()
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) mark(null)
            }}
          >
            <thead>
              <tr>
                {align.map((a, j) => (
                  <th key={j} scope="col" data-col={j} className={edge(j)}>
                    <div className="tableControls">
                      <button
                        type="button"
                        className="columnGrip"
                        data-grip={j}
                        draggable={cols > 1}
                        disabled={cols < 2}
                        aria-label={'移動第' + (j + 1) + '欄'}
                        title="拖曳整欄 · Alt + ← →"
                        onKeyDown={(e) => {
                          if (
                            !e.nativeEvent.isComposing &&
                            e.altKey &&
                            (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
                          ) {
                            e.preventDefault()
                            e.stopPropagation()
                            move(j, j + (e.key === 'ArrowLeft' ? -1 : 1))
                          }
                        }}
                        onDragStart={(e) => {
                          moving.current = j
                          e.dataTransfer.setData('application/x-asterquire-table-column', String(j))
                          e.dataTransfer.effectAllowed = 'move'
                          mark({ from: j, to: j })
                        }}
                        onDragEnd={cancelDrag}
                      >
                        <GripVertical />
                      </button>
                      <select
                        aria-label={'第' + (j + 1) + '欄對齊'}
                        value={a.replace(/-+/, '---')}
                        onChange={(e) => format(align.map((v, k) => (j === k ? e.target.value : v)))}
                      >
                        <option value="---">預設</option>
                        <option value=":---">靠左</option>
                        <option value=":---:">置中</option>
                        <option value="---:">靠右</option>
                      </select>
                      <button
                        type="button"
                        className="removeCell"
                        aria-label={'刪除第' + (j + 1) + '欄'}
                        title="刪欄"
                        disabled={cols < 2}
                        onClick={() => {
                          announce('')
                          set(cells.map((row) => row.filter((_, k) => k !== j)))
                          format(align.filter((_, k) => k !== j))
                        }}
                      >
                        <X />
                      </button>
                    </div>
                  </th>
                ))}
                <th aria-label="列操作" />
              </tr>
            </thead>
            <tbody>
              {cells.map((row, i) => (
                <tr key={i}>
                  {align.map((a, j) => (
                    <td key={j} data-col={j} className={edge(j)}>
                      <input
                        data-cell={i + '-' + j}
                        aria-label={'第' + (i + 1) + '列第' + (j + 1) + '欄'}
                        placeholder={i === 0 ? '欄名' : ''}
                        style={{
                          textAlign: a.endsWith(':')
                            ? a.startsWith(':')
                              ? 'center'
                              : 'right'
                            : 'left',
                        }}
                        value={row[j] || ''}
                        onChange={(e) => {
                          const copy = [...cells]
                          copy[i] = [...row]
                          copy[i][j] = e.target.value
                          set(copy)
                        }}
                      />
                    </td>
                  ))}
                  <td>
                    {i > 0 && (
                      <button
                        type="button"
                        className="removeCell"
                        aria-label={'刪除第' + (i + 1) + '列'}
                        title="刪列"
                        onClick={() => {
                          announce('')
                          set(cells.filter((_, k) => i !== k))
                        }}
                      >
                        <X />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {add(true)}
        {add(false)}
        <button
          type="button"
          className="tablePlus atBottom"
          title="在底部新增一列"
          aria-label="在底部新增一列"
          onClick={() => {
            announce('')
            set([...cells, Array(cols).fill('')])
            focusAt('[data-cell="' + cells.length + '-0"]')
          }}
        >
          <Plus />
        </button>
      </div>
      <div className="tableCount" role="status">
        {cols} 欄 · {cells.length - 1} 列資料 {notice && '　' + notice}
      </div>
      <pre className="tableSource">{output}</pre>
      <button
        className="primary"
        disabled={!selection || (!!src && !existing)}
        onClick={() => {
          if (selection?.replace(existing ? output : '\n\n' + output + '\n\n')) s.show('')
        }}
      >
        {existing ? '更新表格' : src ? '請取消非表格的選取範圍' : '插入表格'}
      </button>
    </>
  )
}
