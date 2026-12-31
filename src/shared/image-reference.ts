import MarkdownIt from 'markdown-it'
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
const md = new MarkdownIt({ html: false, linkify: false })
export type ImageReference = { url: string; alt: string }
export function imageURL(raw: string) {
  if (raw.length > 8192 || /[\x00-\x1f\\]/.test(raw) || !/^https:\/\//i.test(raw))
    throw Error('請使用 HTTPS 圖片網址')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw Error('圖片網址格式不正確')
  }
  if (url.username || url.password || url.port || url.href.length > 8192)
    throw Error('請使用不含帳密或自訂連接埠的 HTTPS 圖片網址')
  return url.href
}
export function imageReference(input: string): ImageReference {
  const text = input.trim()
  if (text.length > 32768) throw Error('請只貼上一張圖片的網址或嵌入語法')
  if (/^https:\/\//i.test(text)) {
    if (/\s+https?:\/\//i.test(text)) throw Error('一次請貼一個圖片網址')
    return { url: imageURL(text), alt: '' }
  }
  const images: ImageReference[] = []
  if (text.startsWith('<')) {
    // A detached parse tree, never an iframe or a browser document.
    const todo: DefaultTreeAdapterMap['node'][] = [parseFragment(text)]
    while (todo.length) {
      const el = todo.pop()!
      if ('childNodes' in el) todo.push(...el.childNodes)
      if ('tagName' in el && el.tagName === 'img') {
        const attr = (key: string) => el.attrs.find((a) => a.name === key)?.value || ''
        images.push({ url: attr('src'), alt: attr('alt') })
      }
    }
  } else {
    for (const token of md.parse(text, {}))
      for (const node of token.children ?? [])
        if (node.type === 'image')
          images.push({ url: String(node.attrGet('src') || ''), alt: node.content })
  }
  if (images.length !== 1)
    throw Error('一次請貼一個 HTTPS 網址、一段 Markdown 圖片或一個 HTML img 標籤')
  return { url: imageURL(images[0].url), alt: images[0].alt.replace(/[\r\n]/g, ' ').slice(0, 300) }
}
export function imageMarkdown(url: string, alt: string) {
  return '![' + alt.replace(/[\\[\]]/g, '\\$&') + '](' + markdownURL(url) + ')'
}
export function markdownURL(url: string) {
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(url)) return url
  if (/^https:\/\//i.test(url))
    return imageURL(url).replaceAll('(', '%28').replaceAll(')', '%29').replaceAll('&', '&amp;')
  return url
    .split('/')
    .map((part) => encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29'))
    .join('/')
}
