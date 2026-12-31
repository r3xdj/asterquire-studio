import type { EditorView } from '@codemirror/view'
import { isImage, transferredFiles } from './image-input'
import { dragSource } from './image-drop'

export const clipType = 'application/x-asterquire-clip'

// Use the platform text pointer and CodeMirror's dropCursor. Only forward
// coordinates when the Wayland-friendly scroll target receives the drag.
// Non-bubbling events reach CodeMirror without re-entering these handlers.
export function installDropMarker(
  view: EditorView,
  raw: boolean,
  composing: () => boolean,
  insert: (data: DataTransfer, pos: number, source: string) => void,
) {
  const area = view.scrollDOM
  const listeners = new AbortController()
  const { signal } = listeners
  let point: { clientX: number; clientY: number } | undefined
  function update() {
    if (!point) return
    // CodeMirror's precise hit test skips zero-length blocks at the viewport
    // boundaries. Just outside the document it returns the same endpoint as
    // the drop handler, including for a completely empty draft.
    const top = view.documentTop
    const block = view.elementAtHeight(point.clientY - top)
    let { clientY } = point
    if (block.from === block.to) {
      if (block.from === 0) clientY = Math.floor(top) - 1
      else if (block.to === view.state.doc.length) clientY = Math.ceil(top + view.contentHeight) + 1
    }
    view.contentDOM.dispatchEvent(new DragEvent('dragover', { clientX: point.clientX, clientY }))
  }
  function reset() {
    if (!point) return
    point = undefined
    area.classList.remove('imageDrop')
    view.contentDOM.dispatchEvent(new DragEvent('dragleave'))
  }
  function hover(e: DragEvent) {
    const data = e.dataTransfer
    if (!data) return // Non-bubbling cursor update above.
    // During protected dragenter the OS may expose Files before the item list.
    const image =
      data.types.includes(clipType) ||
      (data.types.includes('Files') && !data.items.length) ||
      Array.from(data.items).some((i) => i.kind === 'file' && (!i.type || i.type.startsWith('image/')))
    if (view.state.readOnly || composing() || (image && raw)) {
      e.preventDefault()
      data.dropEffect = 'none'
      return reset()
    }
    // Web links and HTML only reveal the actual payload on drop. Keep normal
    // text hit testing until then so ordinary links still reach CodeMirror.
    const web =
      !raw &&
      data.types.some((t) =>
        [
          'text/uri-list',
          'text/html',
          'text/x-moz-url',
          'text/x-moz-file-promise-url',
          'DownloadURL',
        ].includes(t),
      )
    if (image || web) {
      // A fast Wayland drag across gutters and lines may only get enter/leave
      // events. Use one hit target so Chromium can also deliver over and drop.
      e.preventDefault()
      data.dropEffect = 'copy'
      if (image) area.classList.add('imageDrop')
    } else if (!data.types.includes('text/plain') || !view.contentDOM.contains(e.target as Node)) {
      return reset()
    }
    point = { clientX: e.clientX, clientY: e.clientY }
    if (image || web || e.type === 'dragenter') update()
  }
  area.addEventListener('dragenter', hover, { capture: true, signal })
  area.addEventListener('dragover', hover, { capture: true, signal })
  area.addEventListener(
    'dragleave',
    (e) => {
      if (!(e.relatedTarget instanceof Node && area.contains(e.relatedTarget))) reset()
      else if (e.relatedTarget === area && area.classList.contains('imageDrop')) update()
    },
    { signal },
  )
  // Intercept images before CodeMirror's default file-as-text handler.
  area.addEventListener(
    'drop',
    (e) => {
      reset()
      const data = e.dataTransfer
      if (e.defaultPrevented || !data) return
      if (view.state.readOnly || composing()) {
        e.preventDefault()
        return
      }
      const files = transferredFiles(data)
      const clip = data.types.includes(clipType)
      const local = clip || files.some(isImage)
      const source = clip || raw ? '' : dragSource(data, files)
      if (!local && !source) return
      // Never hand an image to CodeMirror's file-as-text fallback, even while
      // the IME owns the editor or the user is viewing raw source.
      e.preventDefault()
      if (raw) return
      // Match dropCursor's hit test even when a quick release skipped dragover.
      insert(data, view.posAtCoords({ x: e.clientX, y: e.clientY }, false), source)
    },
    { capture: true, signal },
  )
  window.addEventListener('scroll', update, { capture: true, signal })
  window.addEventListener('resize', update, { signal })
  window.addEventListener('dragend', reset, { signal })
  window.addEventListener('blur', reset, { signal })
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') reset()
    },
    { capture: true, signal },
  )
  document.addEventListener('visibilitychange', reset, { signal })
  area.addEventListener('pointermove', reset, { signal })
  return () => {
    listeners.abort()
    reset()
  }
}
