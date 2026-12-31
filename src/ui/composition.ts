// A few input methods send a shortcut without isComposing between
// compositionstart and compositionend. Track only the element being edited.
const composing = new WeakSet<EventTarget>()
export function trackComposition() {
  const start = (e: Event) => {
    if (e.target) composing.add(e.target)
  }
  const end = (e: Event) => {
    if (e.target) composing.delete(e.target)
  }
  document.addEventListener('compositionstart', start, true)
  document.addEventListener('compositionend', end, true)
  document.addEventListener('blur', end, true)
  return () => {
    document.removeEventListener('compositionstart', start, true)
    document.removeEventListener('compositionend', end, true)
    document.removeEventListener('blur', end, true)
  }
}
export function hasComposition() {
  return !!document.activeElement && composing.has(document.activeElement)
}
export function imeKey(e: KeyboardEvent) {
  return e.isComposing || e.keyCode === 229 || (!!e.target && composing.has(e.target))
}
