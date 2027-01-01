import { htmlReview } from './html-review'
import { localOrigin } from '../shared/site-origin'
import fs from 'node:fs'
import path from 'node:path'
import katex from 'katex'
import { imageSize } from 'image-size'
import { prismLanguages } from '../shared/blocks'
import { locked, pageURL, type Entry } from '../shared/model'
import { md } from './outline'

type Token = ReturnType<typeof md.parse>[number]
export type ReviewCategory = 'html' | 'highlight' | 'syntax' | 'image' | 'external'
type Report = (
  e: Entry,
  line: number,
  message: string,
  blocking?: boolean,
  category?: ReviewCategory,
) => void
const languages = new Set([
  ...prismLanguages,
  'sh',
  'shell',
  'console',
  'zsh',
  'py',
  'c++',
  'js',
  'ts',
  'asm',
  'ps1',
  'markup',
  'svg',
  'xml',
  'mathml',
  'ssml',
  'atom',
  'rss',
  'clike',
  'plain',
  'plaintext',
  'txt',
  'yml',
  'dockerfile',
  'webmanifest',
  'jsonp',
  'tex',
  'context',
  'patch',
])
const marker = (s: string) => s.replace(/^(?:\s*>\s*)+/, '').trim()
function closed(mark: string, end: string) {
  const last = marker(end)
  return last.length >= mark.length && last.split(mark[0]).join('') === ''
}

function metadata(file: string) {
  const size = fs.statSync(file).size
  // Only examine the header. Do not decompress image pixels or read remote URLs.
  try {
    const header = Buffer.alloc(Math.min(size, 131072))
    const fd = fs.openSync(file, 'r')
    try {
      const n = fs.readSync(fd, header, 0, header.length, 0)
      const { width, height, orientation } = imageSize(header.subarray(0, n))
      return {
        size,
        portrait: orientation && orientation >= 5 ? width > height : height > width,
        pixels: width * height,
      }
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return { size, portrait: false, pixels: 0 }
  }
}

// One inspection of saved files. Nothing from this cache survives the report.
export class PublicationReview {
  private formulas = new Map<string, boolean>()
  private seen = new Set<string>()
  private images = new Map<string, ReturnType<typeof metadata>>()
  private folders = new Map<string, Set<string>>()
  private hosts = new Map<string, Map<string, { entry: Entry; line: number; insecure: boolean }>>()
  constructor(
    private report: Report,
    private checks?: import('./link-checks').LinkChecks,
    private site = localOrigin,
  ) {}
  private note(e: Entry, line: number, category: ReviewCategory, message: string) {
    const id = JSON.stringify([e.path, line, category, message])
    if (this.seen.has(id)) return
    this.seen.add(id)
    this.report(e, line, message, false, category)
  }
  private formula(e: Entry, line: number, text: string, block: boolean) {
    if (text.length > 16384) {
      this.note(e, line, 'syntax', '單一公式超過檢查長度，請在網頁預覽核對')
      return
    }
    const key = (block ? 'B' : 'I') + text
    let valid = this.formulas.get(key)
    if (valid === undefined) {
      try {
        katex.renderToString(text, {
          displayMode: block,
          strict: false,
          trust: false,
          throwOnError: true,
        })
        valid = true
      } catch {
        valid = false
      }
      this.formulas.set(key, valid)
    }
    if (!valid) this.note(e, line, 'syntax', 'KaTeX 無法解析公式，請核對指令與括號')
  }
  html(e: Entry, line: number, raw: string, embed: boolean) {
    for (const [n, kind] of htmlReview(raw, embed))
      this.note(
        e,
        line + n - 1,
        'html',
        kind === 'tag'
          ? '主題會將未支援的 HTML 標籤顯示為文字。'
          : '主題會移除或調整這裡的 HTML 屬性或網址。',
      )
  }
  private inline(e: Entry, line: number, children: Token[]) {
    for (const c of children) {
      if (c.type === 'html_inline') this.html(e, line, c.content, false)
      if (c.type === 'math_inline') this.formula(e, line, c.content, false)
      if (c.type === 'image' && !c.content.trim()) this.alt(e, line)
      if (c.type === 'link_open') this.link(e, line, String(c.attrGet('href') || ''))
      if (c.type === 'image') this.link(e, line, String(c.attrGet('src') || ''), true)
      line += c.type === 'softbreak' || c.type === 'hardbreak' ? 1 : c.content.split('\n').length - 1
    }
  }
  *markdown(e: Entry, tokens: Token[], source: string, offset: number) {
    const lines = source.split(/\r?\n/)
    for (const t of tokens) {
      yield
      const [start, end] = t.map || [0, 0]
      const line = offset + start
      const syntax = (message: string) => this.note(e, line, 'syntax', message)
      if (t.type === 'html_block') this.html(e, line, t.content, true)
      if (t.type === 'fence') {
        if (end <= start + 1 || !closed(t.markup, lines[end - 1] || ''))
          syntax('程式區塊沒有相符的結尾，後文可能一併顯示為程式碼')
        const lang = t.info.trim().split(/\s+/)[0]?.toLowerCase()
        if (lang && !languages.has(lang))
          this.note(e, line, 'highlight', '網站預設 Prism 清單未列出此語言，請確認高亮效果')
      } else if (t.type === 'container_math_open') {
        if (!closed(t.markup, lines[end] || '')) syntax('自訂容器沒有相符的結尾，請核對冒號數量')
        this.inline(e, line, md.parseInline(t.info, {})[0]?.children || [])
      } else if (t.type === 'math_block') {
        const tail = (lines[end - 1] || '').trim()
        if (!tail.endsWith('$$') || (end === start + 1 && marker(tail) === '$$'))
          syntax('區塊公式缺少結尾 $$')
        else this.formula(e, line, t.content, true)
      } else if (t.type === 'inline') {
        if (/^:{3,}\s*[a-z][\w-]*(?:\s|$)/i.test(t.content))
          syntax('此容器未被網站辨識，請核對類型及開頭')
        this.inline(e, line, t.children || [])
      }
    }
  }
  alt(e: Entry, line: number) {
    this.note(e, line, 'image', '內文圖片沒有替代文字，若屬裝飾可留空')
  }
  asset(e: Entry, line: number, file: string, relative: string, cover: boolean) {
    const key = path.resolve(file)
    let info = this.images.get(key)
    if (!info) {
      try {
        info = metadata(key)
        this.images.set(key, info)
      } catch {
        return
      }
    }
    if (info.size > 2 * 1024 * 1024 || info.pixels > 16000000)
      this.note(e, line, 'image', '圖片超過 2 MiB 或 1,600 萬像素，可考慮另存較小副本')
    if (cover && info.portrait && e.fragment !== 'poem')
      this.note(
        e,
        line,
        'image',
        e.fragment === 'essay'
          ? '散文使用直式配圖，請核對橫幅裁切與焦點'
          : '直式封面可能被橫向裁切，請核對首頁卡片',
      )
    // Case-insensitive volumes may resolve a path that will fail on Linux.
    if (process.platform === 'win32') {
      let cursor = key
      for (const _ of relative.split('/')) {
        const parent = path.dirname(cursor)
        if (cursor === parent) break
        let names = this.folders.get(parent)
        if (!names) {
          try {
            names = new Set(fs.readdirSync(parent))
            this.folders.set(parent, names)
          } catch {
            break
          }
        }
        if (!names.has(path.basename(cursor))) {
          this.note(e, line, 'image', '圖片路徑大小寫與磁碟不符，部署後可能無法顯示')
          break
        }
        cursor = parent
      }
    }
  }
  link(e: Entry, line: number, href: string, image = false, track = true) {
    if (
      !href ||
      !(/^(?:https?:)?\/\//i.test(href) || /^(?:[a-z0-9-]+\.)+(?:com|org|net|edu|io|dev)$/i.test(href))
    )
      return
    let url: URL
    try {
      url = new URL(href.includes('/') ? href : 'https://' + href, this.site + pageURL(e))
    } catch {
      return
    }
    if (url.origin === this.site) return
    if (track) this.checks?.add(e, line, href, image)
    if (locked(e.kind)) {
      this.note(e, line, 'external', '上鎖內容有外部連結或圖片，請在原稿核對來源')
      return
    }
    const map = this.hosts.get(url.hostname) ?? new Map()
    const insecure = url.protocol === 'http:'
    if (!map.has(e.path) || insecure) map.set(e.path, { entry: e, line, insecure })
    this.hosts.set(url.hostname, map)
  }
  finish() {
    for (const [host, paths] of this.hosts) {
      for (const { entry, line, insecure } of paths.values()) {
        if (insecure || paths.size === 1)
          this.note(
            entry,
            line,
            'external',
            (insecure ? '使用 HTTP，請核對連結' : '僅這篇使用的外部網域') + ' · ' + host,
          )
      }
    }
  }
}
