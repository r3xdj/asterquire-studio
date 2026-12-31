import { EditorView } from '@codemirror/view'
import { hasComposition } from './composition'

// Native dialog.close() may return focus before Chromium moves the
// selection out of the detached dialog. Sync it before the next key.
export function restoreCaret() {
  const el = document.activeElement
  if (el instanceof HTMLElement && el.matches('.cm-content')) EditorView.findFromDOM(el)?.focus()
}

const enabled =
  'button:enabled, input:enabled:not([type=hidden]), select:enabled, textarea:enabled, a[href], [tabindex="0"]'

function visible(root: HTMLElement, selector: string) {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).find(
    (e) =>
      !e.closest('[hidden],[inert]') &&
      e.getClientRects().length &&
      getComputedStyle(e).visibility === 'visible',
  )
}

// Include only panes that currently have a focusable control. Reading inside the
// Astro frame still leaves the parent document's focus on the iframe element.
export function cyclePane(reverse: boolean) {
  if (document.querySelector('dialog[open], #stage[inert]') || hasComposition()) return
  const groups: [string, string?][] = [
    ['#root > header', 'button:enabled'],
    ['nav.rail', 'button.active'],
    ['aside[aria-label="工作空間"]', 'button.search'],
    ['#editor', '#bodyText .cm-content'],
    ['#preview', 'select[aria-label="預覽頁面"]'],
    ['#stage:not(:has(#editor))'],
    ['#root > footer', '.writingStatus button:enabled'],
  ]
  const panes = groups.flatMap(([region, entry]) => {
    const root = document.querySelector<HTMLElement>(region)
    if (!root) return []
    const control = (entry && visible(root, entry)) || visible(root, enabled)
    return control ? [{ root, control }] : []
  })
  if (!panes.length) return
  const index = panes.findIndex((p) => p.root.contains(document.activeElement))
  const next =
    index < 0
      ? reverse
        ? panes.length - 1
        : 0
      : (index + (reverse ? -1 : 1) + panes.length) % panes.length
  panes[next].control.focus()
  restoreCaret()
}

// One primary action per match. Stars, chapter selectors and alternative
// insertions remain available in the ordinary Tab order.
export function moveResult(dialog: HTMLDialogElement, key: string) {
  const search = dialog.querySelector<HTMLInputElement>('input[data-result-search]')
  if (!search) return false
  const buttons = Array.from(
    dialog.querySelectorAll<HTMLButtonElement>(
      '.results > button:enabled, .results > :is(.paletteItem,.entry) > button.grow:enabled',
    ),
  )
  if (!buttons.length) return false
  const active = document.activeElement
  const i = buttons.findIndex((btn) => btn === active)
  if (active !== search && i < 0) return false
  if (key === 'Enter' && active === search) {
    buttons[0].click()
    return true
  }
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return false
  const next = key === 'ArrowDown' ? i + 1 : i === -1 ? buttons.length - 1 : i - 1
  ;(buttons[next] || search).focus()
  return true
}
