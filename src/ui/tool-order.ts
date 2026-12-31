import { useState } from 'react'
import { menuAt } from './Desk'
import type React from 'react'

function read(key: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
export function useToolOrder(
  key: string,
  labels: string[],
  external?: { hidden: string[]; set: (next: string[]) => void },
) {
  const id = 'asterquire.tools.' + key
  const [order, sort] = useState(() => read(id))
  const [local, hide] = useState(() => read(id + '.hidden'))
  const hidden = external?.hidden ?? local
  const sorted = [...new Set([...order.filter((x) => labels.includes(x)), ...labels])]
  const save = (list: string[]) => {
    sort(list)
    localStorage.setItem(id, JSON.stringify(list))
  }
  function visibility(list: string[]) {
    if (external) external.set(list)
    else {
      hide(list)
      localStorage.setItem(id + '.hidden', JSON.stringify(list))
    }
  }
  const mime = 'application/x-asterquire-' + key
  return {
    arrange<T>(items: T[], label: (t: T) => string) {
      return items
        .filter((t) => !hidden.includes(label(t)))
        .sort((a, b) => sorted.indexOf(label(a)) - sorted.indexOf(label(b)))
    },
    drag: (label: string) => ({
      draggable: true,
      onDragStart(e: React.DragEvent) {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData(mime, label)
      },
      onDragOver(e: React.DragEvent) {
        if (e.dataTransfer.types.includes(mime)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          e.currentTarget.classList.add('dropTool')
        }
      },
      onDragEnd(e: React.DragEvent) {
        e.currentTarget.classList.remove('dropTool')
      },
      onDragLeave(e: React.DragEvent) {
        e.currentTarget.classList.remove('dropTool')
      },
      onDrop(e: React.DragEvent) {
        e.currentTarget.classList.remove('dropTool')
        const source = e.dataTransfer.getData(mime)
        if (!sorted.includes(source)) return
        e.stopPropagation()
        e.preventDefault()
        const next = sorted.filter((x) => x !== source)
        next.splice(sorted.indexOf(label), 0, source)
        save(next)
      },
    }),
    menu: (ev: React.MouseEvent) =>
      menuAt(ev, [
        ...sorted.map((label): [string, () => void] => [
          (hidden.includes(label) ? '　' : '✓ ') + label,
          () =>
            visibility(hidden.includes(label) ? hidden.filter((x) => x !== label) : [...hidden, label]),
        ]),
        [
          '還原預設工具欄',
          () => {
            save([])
            visibility(hidden.filter((x) => !labels.includes(x)))
          },
        ],
      ]),
  }
}
