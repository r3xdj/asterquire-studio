import fs from 'node:fs'
import { parse, type DefaultTreeAdapterMap } from 'parse5'
import { article, noteSlug, type Entry } from '../shared/model'
import { inside } from './store'

export function verifyLibrary(dir: string, entries: Entry[], base = '/') {
  const expected = new Map(
    entries
      .filter(
        (e) =>
          article(e.kind) &&
          e.kind !== 'work' &&
          e.kind !== 'draft' &&
          e.kind !== 'private-page' &&
          !e.unpublished,
      )
      .map((e) => [noteSlug(e).normalize('NFC'), e]),
  )
  const total = expected.size
  const visible = new Set<string>()
  let pages = 1,
    size = 0
  for (let page = 1; page <= pages; page++) {
    const name = page === 1 ? 'index.html' : 'page/' + page + '/index.html'
    const path = inside(dir, name)
    function fail(reason: string, e?: Entry): never {
      throw Error(
        '首頁第 ' + page + ' 頁' + reason + ' · ' + (e?.path || 'src/components/ArticleLibrary.astro'),
      )
    }
    if (!fs.statSync(path, { throwIfNoEntry: false })?.size) fail('未產生')
    const tree = parse(fs.readFileSync(path, 'utf8'))
    const nodes: DefaultTreeAdapterMap['node'][] = [tree]
    const seen = new Set<string>()
    let library = false,
      count = 0
    const links = new Set<number>()
    while (nodes.length) {
      const node = nodes.pop()!
      if ('childNodes' in node) nodes.push(...node.childNodes)
      if (!('tagName' in node)) continue
      const attrs = new Map(node.attrs.map((a) => [a.name, a.value]))
      if (attrs.has('data-article-library')) {
        if (library || Number(attrs.get('data-page')) !== page) fail('頁碼不符')
        const n = Number(attrs.get('data-page-size'))
        if (!Number.isSafeInteger(n) || n < 1 || (size && n !== size)) fail('每頁篇數不符')
        library = true
        size = n
        pages = Math.max(1, Math.ceil(expected.size / size))
      }
      if (attrs.has('data-library-page')) {
        const num = Number(attrs.get('data-library-page'))
        if (
          attrs.get('href') !== base + (num === 1 ? '' : 'page/' + num + '/') + '#articles' ||
          num < 1 ||
          !Number.isInteger(num) ||
          num > pages ||
          attrs.has('hidden') !== num > Math.ceil(total / size)
        )
          fail('分頁連結不符')
        links.add(num)
      }
      if (node.tagName !== 'article' || !attrs.has('data-post-url')) continue
      let key = ''
      try {
        const url = attrs.get('data-post-url')!
        if (!url.startsWith(base)) fail('文章網址缺少子路徑')
        key = decodeURIComponent(url.slice(base.length))
          .replace(/^\/|\/$/g, '')
          .normalize('NFC')
      } catch {
        fail('文章網址有誤')
      }
      const e = expected.get(key)
      if (!e || seen.has(key)) fail('有重複或不應列出的文章')
      seen.add(key)
      if (!attrs.has('hidden')) {
        count++
        if (page <= Math.ceil(total / size)) {
          if (visible.has(key)) fail('文章重複顯示', e)
          visible.add(key)
        }
      }
    }
    if (!library || seen.size !== expected.size || (pages > 1 && links.size !== pages))
      fail('文章清單或分頁不完整')
    if (page <= Math.ceil(total / size) && count !== Math.min(size, total - (page - 1) * size))
      fail('顯示篇數有誤')
  }
  if (visible.size !== total)
    throw Error('首頁未完整顯示正式文章 · src/components/ArticleLibrary.astro')
  return pages
}

export function verifyGate(html: string, e: Entry) {
  const nodes: DefaultTreeAdapterMap['node'][] = [parse(html)]
  let password = false,
    empty = false
  const fail = () => {
    throw Error('保護頁含預填資料、正文或缺少讀者表單 · ' + e.path)
  }
  while (nodes.length) {
    const node = nodes.pop()!
    if ('childNodes' in node) nodes.push(...node.childNodes)
    if (!('tagName' in node)) continue
    const attrs = new Map(node.attrs.map((a) => [a.name, a.value]))
    if (attrs.get('id') === 'post-password') {
      if (
        password ||
        node.tagName !== 'input' ||
        attrs.get('type') !== 'password' ||
        attrs.has('value')
      )
        fail()
      password = true
    }
    if (attrs.get('id') === 'article-content' || attrs.has('data-pagefind-body')) fail()
    if (attrs.has('data-unlocked-body')) {
      if (empty || !attrs.has('hidden') || node.childNodes.length) fail()
      empty = true
    }
  }
  if (!password || !empty) fail()
}
