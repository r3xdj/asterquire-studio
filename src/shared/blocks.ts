import { parseFragment } from 'parse5'
import { resolveModules, type BlockModule } from './appearance-schema'

// Keep generated Markdown compatible with the Blog's Markdown-it renderer.
export const aliases: Record<string, string> = {
  粗體: 'bold strong',
  斜體: 'italic emphasis',
  刪除線: 'strike',
  標題: 'heading toc',
  引用: 'quote',
  行內程式: 'inline',
  連結: 'link',
  清單: 'list',
  任務: 'task checkbox 勾選清單',
  已勾選: 'checked done',
  分隔線: 'divider horizontal hr',
  編號清單: 'ordered list',
  強制換行: 'break',
  HTML摺疊: 'details summary collapse',
  數學式: 'math',
  公式區塊: 'equation katex',
  程式區塊: 'code',
  表格: 'table',
  註腳: 'footnote',
}
export const prismLanguages = [
  'python',
  'cpp',
  'c',
  'javascript',
  'typescript',
  'bash',
  'text',
  'css',
  'html',
  'json',
  'yaml',
  'docker',
  'sql',
  'go',
  'rust',
  'php',
  'powershell',
  'http',
  'asm6502',
  'nasm',
  'diff',
  'latex',
  'ini',
  'regex',
]
// The full English search words were originally provided by the command menu.
// Preserve them for built-in modules only if the command hasn't changed.
const searchWords: Record<string, string> = {
  def: 'definition',
  lem: 'lemma',
  prop: 'proposition',
  cor: 'corollary',
}
export const moduleSearch = (m: BlockModule) =>
  [m.name, m.label, m.command, ...m.aliases, m.id === m.command ? searchWords[m.id] : '']
    .join(' ')
    .trim()

export function moduleSnippet(m: BlockModule) {
  const before = '\n::: ' + m.command + '\n\n'
  const body = '內容'
  const after = '\n:::\n'
  return { before, body, after, content: before + body + after }
}
export function mathTemplate(modules: BlockModule[]) {
  return (
    ['def', 'thm']
      .flatMap((id) => {
        const m = modules.find((m) => m.id === id)
        return m
          ? [
              '## ' +
                m.name.replace(/[\\\x60*_$<>~\[\]#]/g, '\\$&') +
                '\n\n::: ' +
                m.command +
                '\n\n:::\n',
            ]
          : []
      })
      .join('\n') || '## 筆記\n\n'
  )
}
export type Block = 'code' | 'container' | 'diagram' | 'iframe'
export type LabelMode = 'auto' | 'title' | 'bare'
export function wrapBlock(body: string, fence: string, header: string) {
  let widest = 2
  for (const m of body.matchAll(fence === ':' ? /^ {0,3}:{3,}/gm : /^ {0,3}\x60{3,}/gm))
    widest = Math.max(widest, m[0].trim().length)
  const mark = fence.repeat(widest + 1)
  return '\n' + mark + header + '\n' + body + (body.endsWith('\n') ? '' : '\n') + mark + '\n'
}
export function codeBlock(body: string, language: string, caption: string) {
  if (!/^[a-z0-9+#._-]+$/i.test(language) || /[\r\n\x60]/.test(caption))
    throw Error('請檢查語言與檔名，不可換行或含反引號')
  return wrapBlock(body, '\x60', (language + ' ' + caption.trim()).trimEnd())
}
const defaults = resolveModules()
export function containerBlock(
  body: string,
  kind: string | BlockModule,
  mode: LabelMode,
  title: string,
) {
  const module =
    typeof kind === 'string'
      ? defaults.find((m) => m.command === kind || m.aliases.includes(kind))
      : kind
  if (!module) throw Error('找不到這個區塊模組')
  if (/[\r\n]/.test(title)) throw Error('區塊標題不可換行')
  if (mode === 'auto' && module.numbering === 'none') throw Error('這個區塊不支援自動編號')
  if (mode === 'title' && (title.trim() === '-' || title.trim().startsWith('+')))
    throw Error('請用標題模式選擇編號或隱藏')
  const label =
    mode === 'bare'
      ? '-'
      : ((mode === 'auto' && module.numbering === 'plus' ? '+ ' : '') + title.trim()).trim()
  return wrapBlock(body, ':', (' ' + module.command + ' ' + label).trimEnd())
}
export function diagramBlock(text: string) {
  const source = text.trim()
  if (!source.startsWith('\\begin{tikzcd}')) throw Error('請輸入 TikZ-cd 原始碼')
  if (!source.endsWith('\\end{tikzcd}')) throw Error('請用 \\end{tikzcd} 結束交換圖')
  return codeBlock(source, 'tikzcd', '')
}

// Parse inert markup and use only its URL. Never execute copied embed code.
function frameAttributes(src: string) {
  if (src.length > 12000) throw Error('嵌入網址太長')
  const root = parseFragment(src)
  const elements = root.childNodes.filter(
    (n) => n.nodeName !== '#text' || ('value' in n && n.value.trim()),
  )
  const f = elements[0]
  if (elements.length !== 1 || !('tagName' in f) || f.tagName !== 'iframe')
    throw Error('請貼入單一 iframe 或網址')
  return (name: string) => f.attrs.find((a) => a.name === name)?.value
}

export function frameSelection(selection: string) {
  const raw = selection.trim()
  const initial = { light: raw, dark: '', title: '嵌入內容', ratio: true, width: 800, height: 450 }
  if (!/^<iframe\b/i.test(raw)) return initial
  try {
    const attr = frameAttributes(raw)
    const size = (name: 'width' | 'height') =>
      /^\d+$/.test(attr(name) || '') ? Number(attr(name)) : initial[name]
    const classes = attr('class')?.split(/\s+/)
    const light = attr('data-light') || attr('src')
    if (!light) return initial
    return {
      light,
      dark: attr('data-dark') === light ? '' : attr('data-dark') || '',
      title: attr('title') || initial.title,
      ratio: !classes?.includes('theme-embed') || classes.includes('keep-ratio'),
      width: size('width'),
      height: size('height'),
    }
  } catch {
    return initial
  }
}

export function frameAddress(value: string, mode: 'light' | 'dark') {
  let src = value.trim()
  if (src.length > 12000) throw Error('嵌入網址太長')
  if (src.startsWith('<')) {
    const attr = frameAttributes(src)
    src = (attr('data-' + mode) || attr('src') || attr('data-light') || '').trim()
  }
  if (!/^(https:\/\/|\/(?!\/))/i.test(src) || /["<>\\\x00-\x1f\x7f]/.test(src))
    throw Error('請用 HTTPS 嵌入網址或站內 / 路徑')
  const url = new URL(src, 'https://local.invalid')
  if (url.username || url.password || url.protocol !== 'https:') throw Error('來源不支援帳號或密碼')
  return src.startsWith('/') ? src : url.href
}
export function iframeBlock(
  light: string,
  dark: string,
  title: string,
  width: number,
  height: number,
  responsive: boolean,
) {
  const a = frameAddress(light, 'light')
  const b = dark.trim() ? frameAddress(dark, 'dark') : a
  if (![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= 4096))
    throw Error('寬高須介於 1 與 4096 像素')
  if (!title.trim() || title.length > 160 || /[\x00-\x1f]/.test(title))
    throw Error('請填寫單行嵌入標題')
  const esc = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return (
    '\n<iframe class="theme-embed' +
    (responsive ? ' keep-ratio' : '') +
    '" title="' +
    esc(title.trim()) +
    '" data-light="' +
    esc(a) +
    '" data-dark="' +
    esc(b) +
    '" width="' +
    width +
    '" height="' +
    height +
    '" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-presentation" allowfullscreen></iframe>\n'
  )
}
