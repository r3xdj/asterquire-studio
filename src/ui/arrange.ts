import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Designer, ArticleLayout } from '../shared/appearance-schema'
import type { Zone } from '../shared/designer'
export type Surface = {
  mobile: boolean
  blocks: Pick<Designer, 'main' | 'sidebar' | 'tokens' | 'side' | 'phoneSide'>
  layout: ArticleLayout
  selected: string
  selection: string[]
  dark: boolean
  edit: boolean
}
export type Action = {
  action: 'select' | 'menu' | 'key' | 'move' | 'ready' | 'box'
  box?: import('../shared/box-layout').Box
  id: string
  ids?: string[]
  additive?: boolean
  range?: boolean
  inside?: boolean
  target?: string
  zone?: Zone
  after?: boolean
  x?: number
  y?: number
  key?: string
}
export function useArrange(
  root: RefObject<HTMLDivElement | null>,
  act: (event: Action) => void,
  multiple: boolean,
) {
  const many = useRef(multiple)
  many.current = multiple
  const dispatch = useRef(act)
  dispatch.current = act
  useLayoutEffect(() => {
    const el = root.current!
    const selector = '[data-layer],[data-design-id]'
    const find = (e: Event) =>
      e.composedPath().find((x) => x instanceof HTMLElement && x.matches(selector)) as
        HTMLElement | undefined
    const keyOf = (n: HTMLElement) => n.dataset.layer || n.dataset.designId || ''
    let press: { node: HTMLElement; x: number; y: number; pointer: number; moving: boolean } | undefined
    let hit: HTMLElement | undefined
    function clear() {
      hit?.removeAttribute('data-marker')
      press?.node.removeAttribute('data-picking')
      if (press && el.hasPointerCapture(press.pointer)) el.releasePointerCapture(press.pointer)
      el.removeAttribute('data-picking')
      press = hit = undefined
    }
    function down(e: PointerEvent) {
      if (e.composedPath().some((n) => n instanceof HTMLElement && n.hasAttribute('data-box-tool')))
        return
      if (
        e.button !== 0 ||
        !e.isPrimary ||
        e
          .composedPath()
          .some((x) => x instanceof HTMLElement && x.matches('.vdLayer button[aria-label]'))
      )
        return
      const node = find(e)
      if (node) press = { node, x: e.clientX, y: e.clientY, pointer: e.pointerId, moving: false }
    }
    // Pointer capture retargets events to the designer. In its compact layout
    // the layers are below the canvas, so matching x alone scrolls the wrong pane.
    function scrollerAt(x: number, y: number) {
      const host = document.elementFromPoint(x, y)
      if (!host || !el.contains(host)) return
      if (host.matches('.designCanvas')) return host.shadowRoot?.querySelector<HTMLElement>('.viewport')
      return host.closest<HTMLElement>('.vdLayers')
    }
    function track(x: number, y: number) {
      if (!press) return
      if (!press.moving && Math.hypot(x - press.x, y - press.y) < 4) return
      if (!press.moving) {
        press.moving = true
        el.setPointerCapture(press.pointer)
        press.node.dataset.picking = 'yes'
        el.dataset.picking = 'yes'
      }
      const host = document.elementFromPoint(x, y)
      const node = host?.shadowRoot?.elementFromPoint(x, y) || host
      hit?.removeAttribute('data-marker')
      hit = node?.closest<HTMLElement>(selector + ',[data-end-zone]') || undefined
      if (!hit || hit === press.node) return
      const rect = hit.getBoundingClientRect()
      hit.dataset.marker = y > rect.top + rect.height * 0.55 ? 'after' : 'before'
    }
    function move(e: PointerEvent) {
      if (!press || press.pointer !== e.pointerId) return
      track(e.clientX, e.clientY)
      const scroller = press.moving && scrollerAt(e.clientX, e.clientY)
      if (!scroller) return
      const rect = scroller.getBoundingClientRect()
      scroller.scrollTop += e.clientY < rect.top + 24 ? -15 : e.clientY > rect.bottom - 24 ? 15 : 0
    }
    function up(e: PointerEvent) {
      if (!press || e.pointerId !== press.pointer) return
      if (press.moving) {
        track(e.clientX, e.clientY)
        if (hit && hit !== press.node)
          dispatch.current({
            action: 'move',
            id: keyOf(press.node),
            target: keyOf(hit),
            after: hit.dataset.marker === 'after',
            zone: hit.dataset.endZone as Zone,
          })
      }
      clear()
    }
    function wheel(e: WheelEvent) {
      if (!press?.moving) return
      const scroller = scrollerAt(e.clientX, e.clientY)
      if (scroller) {
        e.preventDefault()
        const unit = e.deltaMode === 1 ? 16 : 1
        scroller.scrollBy({
          left: e.deltaX * (e.deltaMode === 2 ? scroller.clientWidth : unit),
          top: e.deltaY * (e.deltaMode === 2 ? scroller.clientHeight : unit),
          behavior: 'instant',
        })
        track(e.clientX, e.clientY)
      }
    }
    function menu(e: MouseEvent) {
      const target = find(e)
      if (!target) return
      e.preventDefault()
      e.stopPropagation()
      dispatch.current({ action: 'menu', id: keyOf(target), x: e.clientX, y: e.clientY })
    }
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape' && press) {
        clear()
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (
        e.isComposing ||
        e.keyCode === 229 ||
        (e.target instanceof Element && e.target.closest('[data-item-tools],.actionMenu,.vdMenu')) ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      const shortcut = (e.ctrlKey || e.metaKey) && ['g', 'a'].includes(e.key.toLowerCase())
      if (
        el.querySelector('.msHeader') &&
        (shortcut ||
          (many.current &&
            (e.key === 'Escape' || (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)))))
      ) {
        const key = shortcut
          ? e.key.toLowerCase() === 'a'
            ? 'all'
            : e.shiftKey
              ? 'ungroup'
              : 'group'
          : e.key === 'Escape'
            ? 'clear'
            : e.key
        e.preventDefault()
        e.stopPropagation()
        dispatch.current({ action: 'key', id: '', key })
        return
      }
      if (e.key === 'Delete' || e.key === 'F2' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd')) {
        e.preventDefault()
        e.stopPropagation()
        const n = find(e)
        dispatch.current({ action: 'key', id: n ? keyOf(n) : '', key: e.key })
      }
    }
    el.addEventListener('pointerdown', down, true)
    el.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('blur', clear)
    window.addEventListener('pointercancel', clear)
    el.addEventListener('contextmenu', menu, true)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('keydown', keys, true)
    return () => {
      clear()
      el.removeEventListener('pointerdown', down, true)
      el.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('blur', clear)
      window.removeEventListener('pointercancel', clear)
      el.removeEventListener('contextmenu', menu, true)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('keydown', keys, true)
    }
  }, [root])
}
