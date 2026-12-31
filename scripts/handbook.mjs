import fs from 'node:fs'
import MarkdownIt from 'markdown-it'

// Use the same reviewed, local PNG files for F1 and the offline HTML edition.
// Keep the desktop bundle small by loading only the open chapter's images.
export function manual(emit) {
  const md = new MarkdownIt({ html: false, linkify: false })
  const guide = fs
    .readFileSync('HANDBOOK.md', 'utf8')
    .replace(/^<img .*$/gm, '')
    .replaceAll('<br>', '\n')
  const image = md.renderer.rules.image
  md.renderer.rules.image = (tokens, i, opts, env, self) => {
    const t = tokens[i],
      src = t.attrGet('src') || ''
    if (!/^docs\/guide\/[\w-]+\.png$/.test(src) || !fs.existsSync(src))
      throw Error('Missing or unsupported handbook image: ' + src)
    if (!t.content.trim()) throw Error('Missing image description: ' + src)
    if (emit) {
      const name = src.replace('docs/', 'handbook-').replace('/', '-')
      emit(src, name)
      t.attrSet('src', name)
    } else t.attrSet('src', 'data:image/png;base64,' + fs.readFileSync(src).toString('base64'))
    t.attrSet('loading', 'lazy')
    const tag = image(tokens, i, opts, env, self)
    return emit
      ? '<button class="guideFigure" type="button" aria-haspopup="dialog">' +
          tag +
          '<span>點圖放大　⤢</span></button>'
      : tag
  }
  const tokens = md.parse(guide, {}),
    sections = []
  let start = 0
  const finish = (end) => {
    const items = tokens.slice(start, end)
    const title = items[1]?.content || 'Asterquire Studio'
    const id = title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-')
    const body = items.slice(3)

    sections.push({
      title,
      id,
      level: items[0].tag,
      search: body
        .map((t) => t.content)
        .join(' ')
        .toLowerCase(),
      html: md.renderer.render(body, md.options, {}),
    })
  }
  for (let i = 1; i < tokens.length; i++) {
    if (tokens[i].type === 'heading_open' && ['h2', 'h3', 'h4'].includes(tokens[i].tag)) {
      finish(i)
      start = i
    }
  }
  finish(tokens.length)
  for (const [, id] of guide.matchAll(/\]\(#([^)]+)\)/g))
    if (!sections.some((s) => s.id === id)) throw Error('Unknown guide link: ' + id)
  return sections
}

export function handbookFiles() {
  const files = new Set()
  manual((_, name) => files.add(name))
  return files
}
