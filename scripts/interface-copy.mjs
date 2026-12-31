import ts from 'typescript'
import fs from 'node:fs'

// Restrict translation to literal labels. User content, IDs, form values and
// source templates must never pass through the dictionary.
export function localizeJSX(file, source, collect) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const edits = []
  function label(node, jsx) {
    const text = node.text
    const key = text.trim().replace(/\s+/g, ' ')
    if (!/[\u3400-\u9fff]|\bCtrl\s*\+/.test(key)) return
    if (collect) collect(key)
    const call = '__studioText(' + JSON.stringify(ts.isJsxText(node) ? key : text) + ')'
    const replacement = jsx ? '{' + call + '}' : call
    if (ts.isJsxText(node)) {
      const start = node.pos + text.length - text.trimStart().length
      edits.push([start, start + text.trim().length, replacement])
    } else edits.push([node.getStart(tree), node.end, replacement])
  }
  function expr(n) {
    if (!n) return
    if (ts.isStringLiteralLike(n)) label(n, false)
    else if (ts.isConditionalExpression(n)) {
      expr(n.whenTrue)
      expr(n.whenFalse)
    } else if (ts.isParenthesizedExpression(n)) expr(n.expression)
    else if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind
      const k = ts.SyntaxKind
      if (op === k.PlusToken) expr(n.left)
      if ([k.PlusToken, k.BarBarToken, k.QuestionQuestionToken, k.AmpersandAmpersandToken].includes(op))
        expr(n.right)
    }
  }
  function visit(n) {
    if (ts.isJsxElement(n)) {
      const el = n.openingElement,
        tag = el.tagName.getText(tree)
      if (['pre', 'code', 'textarea', 'style', 'script'].includes(tag)) return
      if (
        tag === 'option' &&
        !el.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText(tree) === 'value')
      )
        return
    }
    if (ts.isJsxText(n)) label(n, true)
    else if (
      ts.isJsxAttribute(n) &&
      ['title', 'placeholder', 'aria-label', 'aria-description', 'alt', 'label'].includes(
        n.name.getText(tree),
      )
    ) {
      const v = n.initializer
      if (v && ts.isStringLiteral(v)) label(v, true)
      else if (v && ts.isJsxExpression(v)) expr(v.expression)
    } else if (ts.isJsxExpression(n) && !ts.isJsxAttribute(n.parent)) expr(n.expression)
    ts.forEachChild(n, visit)
  }
  visit(tree)
  if (!edits.length) return source
  for (const [a, b, s] of edits.sort((a, b) => b[0] - a[0]))
    source = source.slice(0, a) + s + source.slice(b)
  return "import { interfaceLabel as __studioText } from './i18n'\n" + source
}
export const interfaceCopy = {
  name: 'asterquire-interface',
  setup(build) {
    build.onLoad({ filter: /[\\/]src[\\/]ui[\\/][^\\/]+\.tsx$/ }, ({ path }) => ({
      contents: localizeJSX(path, fs.readFileSync(path, 'utf8')),
      loader: 'tsx',
    }))
  },
}
