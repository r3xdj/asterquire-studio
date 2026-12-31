import { useEffect } from 'react'
import { menuAt } from './Desk'
import { imeKey } from './composition'

type Commands = {
  rename?: () => void
  remove?: () => unknown
  removeTitle?: string
  renameTitle?: string
  up?: () => void
  down?: () => void
  duplicate?: () => void
}
const textTarget = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest(
    'textarea,input:not([type=checkbox],[type=range],[type=button],[type=radio],[type=color]),select,[contenteditable=true],.cm-editor',
  )

export function itemCommands({
  rename,
  remove,
  removeTitle,
  renameTitle,
  up,
  down,
  duplicate,
}: Commands) {
  return {
    'data-item-tools': '',
    onContextMenu(e: React.MouseEvent<HTMLElement>) {
      if (textTarget(e.target)) return
      menuAt(e, [
        rename && [renameTitle || '重新命名', rename, 'F2'],
        duplicate && ['複製', duplicate, 'Ctrl+D'],
        up && ['上移', up, 'Alt+↑'],
        down && ['下移', down, 'Alt+↓'],
        remove && [removeTitle || '移除', remove, 'Del'],
      ])
    },
    onKeyDown(e: React.KeyboardEvent<HTMLElement>) {
      if (imeKey(e.nativeEvent) || textTarget(e.target)) return
      const act =
        e.key === 'F2'
          ? rename
          : e.key === 'Delete'
            ? remove
            : e.altKey && e.key === 'ArrowUp'
              ? up
              : e.altKey && e.key === 'ArrowDown'
                ? down
                : (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd'
                  ? duplicate
                  : undefined
      if (!act) return
      e.stopPropagation()
      e.preventDefault()
      if (!e.repeat || act === up || act === down) void act()
    },
  }
}

export function usePanelHistory(selector: string, rewind: (back: boolean) => void) {
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (
        imeKey(e) ||
        e.defaultPrevented ||
        e.altKey ||
        !(e.ctrlKey || e.metaKey) ||
        textTarget(e.target)
      )
        return
      const key = e.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      const panel = document.querySelector(selector)
      if (
        !panel ||
        !panel.getClientRects().length ||
        document.querySelector('dialog.studioConfirm[open],.actionMenu,.vdMenu')
      )
        return
      const dialog = panel.closest('dialog')
      if (
        e.target instanceof Element &&
        e.target !== document.body &&
        !(dialog || panel).contains(e.target)
      )
        return
      e.preventDefault()
      e.stopImmediatePropagation()
      rewind(key === 'z' && !e.shiftKey)
    }
    window.addEventListener('keydown', listener, true)
    return () => window.removeEventListener('keydown', listener, true)
  })
}
