import { EditorView, WidgetType, Decoration, type DecorationSet } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { StateField, type EditorState } from '@codemirror/state'
class EmbeddedImage extends WidgetType {
  constructor(
    readonly type: string,
    readonly size: number,
  ) {
    super()
  }
  eq(other: EmbeddedImage) {
    return this.type === other.type && this.size === other.size
  }
  toDOM() {
    const chip = document.createElement('span')
    chip.className = 'embeddedImage'
    chip.textContent =
      '內嵌 ' + this.type.toUpperCase() + ' · ' + Math.ceil((this.size * 0.75) / 1024) + ' KB'
    chip.title = '切換 Markdown 原稿可檢視完整 Base64'
    return chip
  }
}
function decorations(state: EditorState) {
  const ranges = []
  const tree = syntaxTree(state)
  for (const m of state.doc
    .toString()
    .matchAll(
      /!\[[^\]\n]*\]\((data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]{64,}={0,2})\)/g,
    )) {
    const from = m.index + m[0].indexOf('(' + m[1]) + 1
    // Only replace actual image destinations, never data URLs in literal examples.
    const url = tree.resolve(from, 1)
    if (url.name !== 'URL' || url.parent?.name !== 'Image') continue
    ranges.push(
      Decoration.replace({ widget: new EmbeddedImage(m[2], m[1].length) }).range(
        from,
        from + m[1].length,
      ),
    )
  }
  return Decoration.set(ranges)
}
export const embeddedImages = StateField.define<DecorationSet>({
  create: decorations,
  update: (set, tr) =>
    tr.docChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state)
      ? decorations(tr.state)
      : set,
  provide: (f) => [
    EditorView.decorations.from(f),
    EditorView.atomicRanges.of((view) => view.state.field(f)),
  ],
})
