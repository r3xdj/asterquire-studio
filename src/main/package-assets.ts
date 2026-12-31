import { htmlURLs, cssURLs } from './media-ranges'
import { decodeHTMLAttribute } from 'entities'
import { inside, version } from './store'
const prefix = 'source/public/'
function roots(names: Iterable<string>) {
  return new Set(
    [...names]
      .filter((n) => n.startsWith(prefix) && n.endsWith('/index.html') && n !== prefix + 'index.html')
      .map((n) => n.slice(0, -10)),
  )
}
export function packageRoot(name: string, dirs: Set<string>) {
  if (!name.startsWith(prefix)) return
  for (let i = name.indexOf('/', prefix.length); i >= 0; i = name.indexOf('/', i + 1)) {
    const dir = name.slice(0, i + 1)
    if (dirs.has(dir)) return dir
  }
}
export const packageRoots = roots
export const inertEntry =
  '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>互動頁面</title><body style="color-scheme:light dark;font:17px/2 system-ui;margin:12vh 9vw"><h1>互動頁面</h1><p>一般預覽已停用網站包的程式。請在 Studio 的「獨立頁面與遊戲」開啟「互動測試」。</p></body></html>'
export function verifyPackages(dir: string, snapshot: Map<string, string>) {
  const dirs = roots(snapshot.keys())
  let count = 0
  for (const [name, hash] of snapshot) {
    if (!packageRoot(name, dirs)) continue
    if (version(inside(dir, name.slice(prefix.length))) !== hash)
      throw Error('網站包檔案遺失或內容不符 · ' + name)
    count++
  }
  return count
}
// Resolve references as a browser would, including percent escapes and base-relative paths.
export function dependencies(route: string, files: Map<string, Buffer>) {
  const origin = 'https://preview.invalid',
    base = '/' + route + '/'
  const missing = new Set<string>(),
    external = new Set<string>(),
    linked = new Set<string>(),
    issues = new Set<string>()
  for (const [name, bytes] of files) {
    const html = /\.html?$/i.test(name)
    if (!html && !/\.css$/i.test(name)) continue
    const url = new URL(base + name.split('/').map(encodeURIComponent).join('/'), origin)
    const emit = (_: number, value: string) => {
      const ref = (html ? decodeHTMLAttribute(value) : value).trim()
      if (!ref || /^(?:#|data:|blob:|mailto:|tel:)/i.test(ref)) return
      try {
        const target = new URL(ref, url)
        if (target.origin !== origin) {
          external.add(target.origin === 'null' ? target.protocol : target.origin)
          return
        }
        const path = decodeURIComponent(target.pathname)
        if (!path.startsWith(base)) {
          external.add('站內其他路徑 · ' + path)
          return
        }
        const relative = path.slice(base.length)
        const resource = relative.endsWith('/') || !relative ? relative + 'index.html' : relative
        if (files.has(resource)) linked.add(resource)
        else if (files.has(resource + '/index.html')) linked.add(resource + '/index.html')
        else missing.add(resource)
      } catch {
        issues.add(name + ' · 網址格式異常')
      }
    }
    try {
      ;(html ? htmlURLs : cssURLs)(bytes.toString('utf8'), 0, emit)
    } catch {
      issues.add(name + ' · 無法解析相依檔')
    }
  }
  return { missing: [...missing], external: [...external], linked: [...linked], issues: [...issues] }
}
