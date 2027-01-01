import MarkdownIt from 'markdown-it'
import { releaseLink } from '../shared/release-link'

const md = new MarkdownIt({ html: false, linkify: false })
const escape = md.utils.escapeHtml

// Never load remote media or navigate the Electron window from release text.
md.renderer.rules.image = (tokens, i) => escape(tokens[i].content)
md.renderer.rules.link_open = (tokens, i) => {
  const link = releaseLink(String(tokens[i].attrGet('href') ?? ''))
  return link
    ? '<a href="' + escape(link) + '" title="' + escape(link) + '">'
    : '<a>'
}
export function renderReleaseNotes(text: string) {
  return md.render(text).replace(
    /<blockquote>\n<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\n/g,
    '<blockquote><p><strong>$1</strong><br>',
  )
}
