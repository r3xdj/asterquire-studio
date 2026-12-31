// Adapted from r3xdj/hexo-md2pdf@9739feda, lib/codeLines.js and lib/hexoTags.js.
/**
 * 把 highlight.js 輸出的 HTML（可能包含跨行的巢狀 <span> 標籤，例如多行註解/字串）
 * 依照原始碼的換行安全地切成一行一行，每行的標籤都會自動補齊開頭/結尾，
 * 不會產生斷掉的 HTML。這是常見的「syntax highlight + line numbers」作法。
 */
function splitHighlightedIntoLines(html: string) {
  const lines = []
  let current = ''
  const stack: string[] = [] // 目前還沒閉合的開始標籤，例如 '<span class="hljs-keyword">'
  let i = 0
  const len = html.length

  while (i < len) {
    const ch = html[i]
    if (ch === '<') {
      const close = html.indexOf('>', i)
      if (close === -1) {
        current += html.slice(i)
        break
      }
      const tag = html.slice(i, close + 1)
      if (/^<\//.test(tag)) {
        stack.pop()
      } else if (!/\/>\s*$/.test(tag)) {
        stack.push(tag)
      }
      current += tag
      i = close + 1
      continue
    }
    if (ch === '\n') {
      for (let k = stack.length - 1; k >= 0; k--) current += closingTagFor(stack[k])
      lines.push(current)
      current = ''
      for (let k = 0; k < stack.length; k++) current += stack[k]
      i++
      continue
    }
    current += ch
    i++
  }
  lines.push(current)
  return lines
}

function closingTagFor(openTag: string) {
  const m = openTag.match(/^<([a-zA-Z0-9]+)/)
  return m ? `</${m[1]}>` : ''
}

/**
 * 把 highlight.js 輸出的 HTML 包成「行號 + 程式碼」的結構。
 * 回傳 { html, lineCount }，html 可直接放進 <code> 裡。
 */
export function buildNumberedCodeHtml(highlightedHtml: string) {
  const rawLines = splitHighlightedIntoLines(highlightedHtml)
  // 原始碼結尾通常有一個換行，切出來會多一個空字串尾行，去掉它
  if (rawLines.length > 1 && rawLines[rawLines.length - 1] === '') {
    rawLines.pop()
  }
  const lineCount = rawLines.length
  const body = rawLines
    .map((lineHtml, idx) => {
      const n = idx + 1
      return `<span class="cl"><span class="cl-num">${n}</span><span class="cl-code">${
        lineHtml || ' '
      }</span></span>`
    })
    .join('')
  return { html: body, lineCount }
}

/**
 * 把 Hexo 的 Tag Plugins（{% xxx %} 語法）轉成純 Markdown/HTML，
 * 讓後面的 markdown-it 可以正常解析。
 * 這裡只處理最常見的幾種，其餘未知標籤會被安全地移除並印出警告。
 */
export function preprocessHexoTags(raw: string, warnings: string[]) {
  let text = raw

  // {% raw %} ... {% endraw %} -> 保留內容原樣，先抽出來避免被其他規則誤傷
  const rawBlocks: string[] = []
  text = text.replace(/{%\s*raw\s*%}([\s\S]*?){%\s*endraw\s*%}/g, (_, inner) => {
    rawBlocks.push(inner)
    return `^@RAW_BLOCK_${rawBlocks.length - 1}^@`
  })

  // {% asset_img filename "caption" %} 或 {% asset_img filename %}
  text = text.replace(
    /{%\s*asset_img\s+([^\s"']+)(?:\s+["']?([^"'%]*?)["']?)?\s*%}/g,
    (_, file, caption) => {
      const alt = (caption || file).trim()
      return `![${alt}](${file})`
    },
  )

  // {% img [class ...] url [width] [height] [title [alt]] %}
  text = text.replace(/{%\s*img\s+([^\n%]+?)\s*%}/g, (_, args) => {
    const tokens = String(args).trim().split(/\s+/)
    const urlToken = tokens.find((t) => /^(https?:)?\/\/|\.(png|jpe?g|gif|svg|webp)$/i.test(t))
    const url = urlToken || tokens[tokens.length - 1]
    const rest = tokens.filter((t) => t !== url).join(' ')
    return `![${rest || ''}](${url})`
  })

  // {% blockquote [author] [source] %} ... {% endblockquote %}
  text = text.replace(
    /{%\s*blockquote\s*([^%]*)%}([\s\S]*?){%\s*endblockquote\s*%}/g,
    (_, meta, inner) => {
      const metaText = meta.trim()
      const quoted = String(inner)
        .trim()
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n')
      const footer = metaText ? `\n> \n> — ${metaText}` : ''
      return `${quoted}${footer}\n`
    },
  )

  // {% note [class] %} ... {% endnote %} -> 當作提示區塊（引用樣式）
  text = text.replace(/{%\s*note\s*([^%]*)%}([\s\S]*?){%\s*endnote\s*%}/g, (_, cls, inner) => {
    const label = cls.trim() ? `**[${cls.trim()}]**\n>\n` : ''
    const quoted = String(inner)
      .trim()
      .split('\n')
      .map((l) => `> ${l}`)
      .join('\n')
    return `> ${label}${quoted}\n`
  })

  // {% youtube id %} / {% vimeo id %} 等內嵌影片 -> 轉成連結文字（PDF 無法播放影片）
  text = text.replace(/{%\s*(youtube|vimeo)\s+([^\s%]+)\s*%}/g, (_, site, id) => {
    const url = site === 'youtube' ? `https://youtu.be/${id}` : `https://vimeo.com/${id}`
    return `[\u25b6 ${site} 影片：${url}](${url})`
  })

  // 還原 raw block

  // 剩下沒認得的單行/成對標籤 -> 移除並警告
  text = text.replace(/{%\s*end\w+\s*%}/g, '')
  text = text.replace(/{%[^%]*%}/g, (m) => {
    if (warnings) warnings.push(`忽略未支援的 Hexo 標籤：${m.trim()}`)
    return ''
  })

  return text.replace(/\^@RAW_BLOCK_(\d+)\^@/g, (match, i) => rawBlocks[Number(i)] ?? match)
}
