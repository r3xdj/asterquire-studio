import { LineCounter, parseDocument, isScalar, isSeq, isMap, visit } from 'yaml'
import { md as defaultParser } from './outline'
import { htmlURLs } from './media-ranges'
import { split, type Entry } from '../shared/model'
import type { LinkChecks } from './link-checks'

// Parse website fields and only publicly visible board cards. Never evaluate HTML.
export function pageLinks(
  checks: LinkChecks | undefined,
  e: Entry,
  raw: string,
  md = defaultParser,
  review?: import('./publication-review').PublicationReview,
) {
  const add = (href: string, line: number, image = false) => checks?.add(e, line, href, image)
  function markdown(source: string, start: number, html = true) {
    for (const t of md.parse(source, {})) {
      let line = start + (t.map?.[0] || 0)
      if (t.type !== 'inline' && t.type !== 'html_block') continue
      for (const part of t.children || [t]) {
        if (part.type === 'image') add(String(part.attrGet('src') || ''), line, true)
        if (part.type === 'link_open') add(String(part.attrGet('href') || ''), line)
        if (html && (part.type === 'html_inline' || part.type === 'html_block')) {
          if (
            (page && start === bodyStart) ||
            ['source/projects/projects.yml', 'source/resources/resources.yml'].includes(e.path)
          )
            review?.html(e, line, part.content, page && part.type === 'html_block')
          htmlURLs(
            part.content,
            0,
            () => {},
            (node) => {
              for (const a of node.attrs)
                if (
                  (a.name === 'href' && node.tagName === 'a') ||
                  (a.name === 'src' && node.tagName === 'img')
                )
                  add(
                    a.value,
                    line + (node.sourceCodeLocation?.startLine || 1) - 1,
                    node.tagName === 'img',
                  )
            },
          )
        }
        line +=
          part.type === 'softbreak' || part.type === 'hardbreak'
            ? 1
            : part.content.split('\n').length - 1
      }
    }
  }
  const page = e.kind === 'page'
  const { header, body, yaml } =
    page && /^\uFEFF?---\r?\n/.test(raw) ? split(raw) : { header: '', body: raw, yaml: '' }
  const bodyStart = header.split('\n').length
  if (page) markdown(body, bodyStart)
  const counter = new LineCounter()
  const doc = parseDocument(page ? yaml : raw, { lineCounter: counter, logLevel: 'silent' })
  if (doc.errors.length) return
  const at = (offset = 0) => counter.linePos(offset).line + Number(page)
  if (e.path === 'source/stickies/stickies.yml') {
    const rows = doc.get('notes')
    if (isSeq(rows))
      for (const row of rows.items) {
        if (!isMap(row) || row.get('state') !== 'public') continue
        const text = row.get('text', true)
        if (isScalar(text) && typeof text.value === 'string')
          markdown(text.value, at(text.range?.[0]) + Number(!!text.type?.startsWith('BLOCK')), false)
      }
    return
  }
  visit(doc, {
    Pair(_, pair) {
      if (!isScalar(pair.key) || !isScalar(pair.value) || typeof pair.value.value !== 'string') return
      const key = String(pair.key.value)
      const value = pair.value.value
      const line = at(pair.value.range?.[0])
      const image = /^(avatar|image|cover|icon|photo|poster|thumbnail)$/i.test(key)
      if (image || /^(url|link|href|website|repo|github|linkedin|instagram|youtube)$/i.test(key))
        add(value, line, image)
      else if (/^(details|description|summary|note|descr|text)$/i.test(key))
        markdown(value, line + Number(!!pair.value.type?.startsWith('BLOCK')))
    },
  })
}
