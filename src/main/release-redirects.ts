import { parser } from '@lezer/javascript'
import { parse, type DefaultTreeAdapterMap } from 'parse5'
import fs from 'node:fs'
import path from 'node:path'
import { inside } from './store'

// Read the same literal routes as the Blog without importing user JavaScript.
function redirects(config: string, dir: string, base: string) {
  const result = new Map<string, string>()
  const object = parser
    .parse(config)
    .topNode.getChild('ExportDeclaration')
    ?.getChild('CallExpression')
    ?.getChild('ArgList')
    ?.getChild('ObjectExpression')
  const unsupported = () => {
    throw Error('無法核對動態轉址設定 · astro.config.mjs')
  }
  if (!object) return unsupported()
  const value = (node: { from: number; to: number }) =>
    config.slice(node.from, node.to).replace(/^['"]|['"]$/g, '')
  const section = object
    .getChildren('Property')
    .find((p) => p.firstChild && value(p.firstChild) === 'redirects')
  if (!section) return result
  const rules = section.getChild('ObjectExpression')
  if (!rules) return unsupported()
  // The theme redirects /tags only when its archive is disabled. Resolve just
  // this literal switch from the build copy, without executing user config.
  const spreads = rules
    .getChildren('Property')
    .filter((property) => property.firstChild?.name === 'Spread')
  if (spreads.length) {
    const expression = spreads[0].lastChild
    if (
      spreads.length !== 1 ||
      !expression ||
      !/^\(\s*!settings\.tags\s*\?\s*\{\s*['"]\/tags['"]\s*:\s*(?:['"]\/|base\s*\+\s*['"])categories\/['"]\s*,?\s*\}\s*:\s*\{\s*\}\s*\)$/.test(
        config.slice(expression.from, expression.to),
      ) ||
      !/^import\s+settings\s+from\s+['"]\.\/src\/lib\/site\.json['"]/m.test(config)
    )
      return unsupported()
    const settings = JSON.parse(fs.readFileSync(inside(path.dirname(dir), 'src/lib/site.json'), 'utf8'))
    if (settings.tags !== undefined && typeof settings.tags !== 'boolean') return unsupported()
    if (!settings.tags) result.set('/tags', base + 'categories/')
  }
  for (const rule of rules.getChildren('Property')) {
    if (rule.from === spreads[0]?.from) continue
    const name = rule.firstChild
    const target =
      rule
        .getChild('ObjectExpression')
        ?.getChildren('Property')
        .find((p) => p.firstChild && value(p.firstChild) === 'destination')?.lastChild ?? rule.lastChild
    if (name?.name !== 'String' || target?.name !== 'String' || target === name) return unsupported()
    const src = value(name),
      dest = value(target)
    if (!src.startsWith('/') || src.includes('[') || !dest || src.includes('\\') || dest.includes('\\'))
      return unsupported()
    result.set(decodeURIComponent(src).replace(/\/$/, ''), dest)
  }
  return result
}

function refresh(html: string) {
  const nodes: DefaultTreeAdapterMap['node'][] = [parse(html)]
  while (nodes.length) {
    const node = nodes.pop()!
    if ('childNodes' in node) nodes.push(...node.childNodes)
    if (!('tagName' in node) || node.tagName !== 'meta') continue
    const attr = (key: string) => node.attrs.find((a) => a.name === key)?.value
    if (attr('http-equiv')?.toLowerCase() === 'refresh')
      return attr('content')?.match(/^\d+\s*;\s*url=(.*)$/i)?.[1]
  }
}
export function verifyRedirects(dir: string, config: string, base = '/') {
  const rules = redirects(config, dir, base)
  const origin = 'https://test.invalid'
  const page = (key: string) => {
    const raw = key.replace(/^\//, '')
    for (const route of new Set([raw, raw.split('/').map(encodeURIComponent).join('/')])) {
      const file = inside(dir, route ? route + '/index.html' : 'index.html')
      if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return file
    }
  }
  for (const [key, dest] of rules) {
    try {
      const source = page(key)
      const actual = source && refresh(fs.readFileSync(source, 'utf8'))
      const from = origin + key + '/'
      const target = new URL(dest, from)
      if (!actual || new URL(actual, from).href !== target.href || !/^https?:$/.test(target.protocol))
        throw Error()
      if (target.origin !== origin) continue
      const relative = (value: string) =>
        value.startsWith(base) ? '/' + value.slice(base.length) : value
      let next = decodeURIComponent(relative(target.pathname)).replace(/\/$/, '')
      const seen = new Set([key])
      while (rules.has(next)) {
        if (seen.has(next)) throw Error()
        seen.add(next)
        const u = new URL(rules.get(next)!, origin + next + '/')
        if (u.origin !== origin) break
        next = decodeURIComponent(relative(u.pathname)).replace(/\/$/, '')
      }
      if (!page(next)) throw Error()
    } catch {
      throw Error('轉址來源、目的頁或跳轉鏈不符（' + key + '） · astro.config.mjs')
    }
  }
  return rules.size
}
