import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import MarkdownIt from 'markdown-it'
import { zipSync, strToU8 } from 'fflate'
import { noteSlug, assetDir, split, parseYAML } from '../shared/model'
import type { Input } from '../shared/api'
import { atomic, version } from './store'
import type { Workspace } from './workspace'
import { catalogue } from './collections'

const xml = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const css =
  'body{font:12pt/2 serif;color:#242336;overflow-wrap:anywhere}h1,h2,header{text-align:center}h1{margin:14% 0 8%;line-height:1.45}section{break-before:page}section:first-child{break-before:auto}img{max-width:100%;max-height:67vh;display:block;margin:1em auto}pre{white-space:pre-wrap}.poem{width:fit-content;max-width:100%;margin:auto}footer{text-align:right;margin-top:3em}aside{white-space:pre-wrap}p{orphans:3;widows:3}'
export function renderBook(w: Workspace, arg: Input['exportBook']) {
  w.scan()
  const { rev, data } = catalogue(w)
  if (rev !== arg.rev) throw Error('書目有更新，請重新讀取')
  const book = data.books.find((b) => b.id === arg.id)
  if (!book) throw Error('找不到這本書')
  const entries = w
    .list()
    .filter(
      (e) =>
        !e.error &&
        !e.unpublished &&
        (e.kind === 'work' || e.kind === 'post'),
    )
  const images = new Map<string, { name: string; bytes: Buffer; mime: string }>()
  function image(url: string, folder = '') {
    if (!url) return ''
    let file = ''
    try {
      file = decodeURIComponent(url).replace(/^\.\//, '')
    } catch {
      return ''
    }
    const m = /\.(png|jpe?g|gif|webp)$/i.exec(file)
    if (!m || /[\\:]/.test(file) || file.includes('..')) return ''
    let src = ''
    if (file.startsWith('/img/')) src = 'source' + file
    else if (file.startsWith('/')) {
      const owner = entries.find((e) => file.startsWith('/' + noteSlug(e) + '/'))
      if (!owner) return ''
      src = assetDir(owner.path) + file.slice(noteSlug(owner).length + 1)
    } else if (folder) src = folder + '/' + file
    else return ''
    if (!images.has(src)) {
      const p = w.store.file(src)
      if (!fs.existsSync(p)) return ''
      const ext = m[1].toLowerCase()
      images.set(src, {
        name: 'image' + images.size + '.' + ext,
        bytes: fs.readFileSync(p),
        mime: 'image/' + (ext === 'jpg' ? 'jpeg' : ext),
      })
    }
    const img = images.get(src)!
    return (
      '<img alt="" src="' +
      (arg.format === 'pdf'
        ? 'data:' + img.mime + ';base64,' + img.bytes.toString('base64')
        : img.name) +
      '"/>'
    )
  }
  const pages: { title: string; content: string }[] = []
  const add = (title: string, content: string) => pages.push({ title, content })
  const plain = (s: string) => '<aside>' + xml(s) + '</aside>'
  const title = xml(book.title),
    author = xml(book.author)
  add(
    book.title,
    '<header><h1>' +
      title +
      '</h1>' +
      plain(book.subtitle) +
      '<p>' +
      author +
      '</p>' +
      image(book.cover) +
      plain(book.dedication) +
      '</header>',
  )
  if (book.preface) add('序', '<h1>序</h1>' + plain(book.preface))
  let count = 0
  for (const section of book.sections) {
    for (const item of section.works) {
      if (item.hidden) continue
      const e = entries.find((e) => noteSlug(e) === item.slug)
      if (!e) throw Error('請將未公開、找不到或受保護的作品先設為隱藏 · ' + item.slug)
      const doc = w.open(e.path)
      const { body, yaml } = split(doc.raw)
      const f = parseYAML(yaml).fields
      const md = new MarkdownIt({ html: false, xhtmlOut: true, breaks: true })
      const media = (url: string) => image(url, assetDir(e.path))
      md.renderer.rules.image = (tokens, i) =>
        media(String(tokens[i].attrGet('src') || '')) || xml(tokens[i].content)
      const cover = typeof f.cover === 'string' ? media(f.cover) : ''
      add(
        section.title + ' · ' + e.title,
        '<header>' +
          xml(section.title) +
          '</header><h1>' +
          xml(e.title) +
          '</h1>' +
          cover +
          '<div class="' +
          (e.fragment === 'poem' ? 'poem' : 'prose') +
          '">' +
          md.render(body) +
          '</div><footer>' +
          xml(String(f.writtenAt || '').slice(0, 10)) +
          '　' +
          author +
          '</footer>',
      )
      count++
    }
  }
  if (!count) throw Error('至少要有一篇可匯出的作品')
  if (book.afterword) add('後記', '<h1>後記</h1>' + plain(book.afterword))
  if (book.back) add('封底', image(book.back))
  if (arg.format === 'pdf')
    return (
      '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><style>' +
      css +
      '</style></head><body>' +
      pages.map((p) => '<section>' + p.content + '</section>').join('') +
      '</body></html>'
    )
  const bytes = strToU8
  const items: Record<string, Uint8Array> = {}
  const wrap = (title: string, content: string) =>
    bytes(
      '<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-Hant"><head><title>' +
        xml(title) +
        '</title><style>' +
        css +
        '</style></head><body>' +
        content +
        '</body></html>',
    )
  let manifest = '',
    spine = '',
    list = ''
  pages.forEach((p, i) => {
    items['OEBPS/p' + i + '.xhtml'] = wrap(p.title, p.content)
    list += '<li><a href="p' + i + '.xhtml">' + xml(p.title) + '</a></li>'
    manifest += '<item id="p' + i + '" href="p' + i + '.xhtml" media-type="application/xhtml+xml"/>'
    spine += '<itemref idref="p' + i + '"/>'
  })
  for (const img of images.values()) {
    items['OEBPS/' + img.name] = img.bytes
    manifest += '<item id="' + img.name + '" href="' + img.name + '" media-type="' + img.mime + '"/>'
  }
  items['OEBPS/nav.xhtml'] = wrap('目錄', '<nav epub:type="toc"><ol>' + list + '</ol></nav>')
  items['OEBPS/package.opf'] = bytes(
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:asterquire:collection:' +
      book.id +
      '</dc:identifier><dc:title>' +
      title +
      '</dc:title><dc:language>zh-Hant</dc:language><dc:creator>' +
      author +
      '</dc:creator><meta property="dcterms:modified">' +
      new Date().toISOString().slice(0, 19) +
      'Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' +
      manifest +
      '</manifest><spine>' +
      spine +
      '</spine></package>',
  )
  return Buffer.from(
    zipSync({
      mimetype: [bytes('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': bytes(
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      ),
      ...items,
    }),
  )
}
export async function exportBook(win: BrowserWindow, w: Workspace, arg: Input['exportBook']) {
  const content = renderBook(w, arg)
  const { filePath, canceled } = await dialog.showSaveDialog(win, {
    defaultPath: arg.id + '.' + arg.format,
    filters: [{ name: arg.format.toUpperCase(), extensions: [arg.format] }],
  })
  if (canceled || !filePath) return ''
  if (path.extname(filePath).toLowerCase() !== '.' + arg.format) throw Error('副檔名不符')
  const expected = version(filePath)
  if (typeof content === 'string') atomic(filePath, await printDocument(content, 'A5'), expected)
  else atomic(filePath, content, expected)
  return filePath
}
export async function printDocument(content: string, paper: 'A4' | 'A5' | 'Letter', footer = false) {
  const view = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      javascript: false,
      nodeIntegration: false,
    },
  })
  // Avoid Chromium's URL length limit when a book includes several photographs.
  let folder = ''
  try {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'asterquire-print-'))
    const html = path.join(folder, 'book.html')
    fs.writeFileSync(html, content, { flag: 'wx', mode: 0o600 })
    await view.loadFile(html)
    return await view.webContents.printToPDF({
      pageSize: paper,
      printBackground: true,
      generateTaggedPDF: true,
      generateDocumentOutline: true,
      displayHeaderFooter: footer,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="width:100%;text-align:center;font:9px sans-serif;color:#566584"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margins: { top: 0.6, bottom: 0.68, left: 0.62, right: 0.62 },
    })
  } finally {
    view.destroy()
    if (folder) {
      const html = path.join(folder, 'book.html')
      if (fs.existsSync(html)) fs.unlinkSync(html)
      fs.rmdirSync(folder)
    }
  }
}
