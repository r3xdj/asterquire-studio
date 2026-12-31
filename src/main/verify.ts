import { verifyPackages } from './package-assets'
import { verifyGate, verifyLibrary } from './release-html'
import { verifyRedirects } from './release-redirects'
import { verifyIndexes } from './release-indexes'
import { assetDir, locked, article, noteSlug, type Entry } from '../shared/model'
import { inside, version } from './store'
import fs from 'node:fs'
import path from 'node:path'
import { imageTransforms, releaseSettings } from './release-settings'
export function verifyOutput(
  dir: string,
  entries: Entry[],
  dates = false,
  config?: string,
  snapshot?: Map<string, string>,
  visibleWorks?: Set<string>,
) {
  const policy = releaseSettings(path.dirname(dir), snapshot)
  const file = (name: string) => inside(dir, name)
  // An encoded fallback can exceed NAME_MAX even for a valid Chinese slug.
  // Look up routes in the actual output tree before resolving their paths.
  const indexes = new Set<string>()
  function inspectFiles(folder: string) {
    for (const child of fs.readdirSync(folder ? file(folder) : dir, { withFileTypes: true })) {
      const name = folder ? folder + '/' + child.name : child.name
      if (
        child.isSymbolicLink() ||
        /^\.env\./i.test(child.name) ||
        [
          '.post-passwords.json',
          'recovery.key',
          '.env',
          '.git',
          '_protected',
          '_drafts',
          '_works',
          '_collections',
        ].includes(child.name.toLowerCase())
      )
        throw Error('建置結果含有不應公開的檔案或連結')
      if (/^studio-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(child.name))
        throw Error('正式建置出現作者預覽路徑')
      if (child.isDirectory()) inspectFiles(name)
      else if (child.isFile() && child.name === 'index.html') indexes.add(name)
    }
  }
  inspectFiles('')
  function pageFor(route: string) {
    const target = route ? route + '/index.html' : 'index.html'
    if (indexes.has(target)) return file(target)
    const encoded = target.split('/').map(encodeURIComponent).join('/')
    return indexes.has(encoded) ? file(encoded) : undefined
  }
  const required = ['index.html', 'pagefind/pagefind.js', 'rss.xml', 'atom.xml', 'sitemap-index.xml']
  const missing = required.filter((name) => !fs.statSync(file(name), { throwIfNoEntry: false })?.size)
  if (missing.length) throw Error('建置缺少 ' + missing.join('、'))
  const site = inside(path.dirname(dir), 'src/lib/site.json')
  const options = inside(path.dirname(dir), 'src/lib/services.json')
  const english = fs.existsSync(site) && JSON.parse(fs.readFileSync(site, 'utf8')).language === 'en'
  const base =
    process.env.SITE_BASE ||
    (fs.existsSync(options) ? JSON.parse(fs.readFileSync(options, 'utf8')).base : '/')
  if (typeof base !== 'string' || !/^\/(?:[\w-]+\/)*$/.test(base)) throw Error('網站子路徑格式不符')
  verifyIndexes(dir, entries, base, english)
  const pages = entries.some((e) => e.path === 'src/components/ArticleLibrary.astro')
    ? verifyLibrary(dir, entries, base)
    : 0
  const redirects = config === undefined ? 0 : verifyRedirects(dir, config, base)
  for (const e of entries) {
    if (
      e.path.startsWith('source/public/') &&
      e.path.endsWith('/index.html') &&
      !fs.existsSync(file(e.path.slice(14)))
    )
      throw Error('缺少靜態 HTML 入口 · ' + e.path)
    if (/^src\/pages\/(?!.*[\[\]]).+\.astro$/.test(e.path) && !e.path.endsWith('/404.astro')) {
      const route = e.path.slice(10, -6).replace(/(^|\/)index$/, '')
      if (!pageFor(route)) throw Error('缺少 Astro 靜態頁 · ' + e.path)
    }
  }
  // A disabled board and its private cards must be plain Astro redirects,
  // never a readable page, encrypted placeholder or extra markup.
  const verifyBoardRedirect = (slug: string) => {
    const page = pageFor(slug)
    const html = page ? fs.readFileSync(page, 'utf8').trim() : ''
    const redirect =
      /^<!doctype html><title>Redirecting to: \/#articles<\/title><meta http-equiv="refresh" content="\d+;url=\/#articles"><meta name="robots" content="noindex"><link rel="canonical" href="https?:\/\/[^"<>\s]+\/#articles"><body>\s*<a href="\/#articles">Redirecting from <code>\/([^<>]+)\/<\/code> to <code>\/#articles<\/code><\/a><\/body>$/.exec(
        html,
      )
    if (!redirect || decodeURI(redirect[1]) !== slug)
      throw Error('已停用的便利貼應只輸出首頁轉址 · ' + slug)
  }
  if (!policy.board) verifyBoardRedirect('stickies')
  let count = 0,
    drafts = 0,
    sealed = 0
  for (const e of entries.filter((e) => article(e.kind))) {
    const slug = noteSlug(e)
    const page = pageFor(slug)
    if (e.kind === 'work') {
      if (page || fs.existsSync(file('library/preview/' + slug + '/index.html')))
        throw Error('作品集限定出現獨立頁 · ' + e.path)
      continue
    }
    if (e.kind === 'draft' || e.unpublished) {
      if (page) throw Error('草稿出現在正式輸出 · ' + e.path)
      drafts++
      continue
    }
    if (!policy.board && e.kind === 'private-page' && /^stickies\/[^/]+$/.test(slug)) {
      verifyBoardRedirect(slug)
      continue
    }
    if (!page) throw Error('缺少正式頁面 · ' + e.path)
    if (dates && e.updated && /^\d{4}-\d{2}-\d{2}(?:[ T][\d:]+)?$/.test(e.updated)) {
      const html = fs.readFileSync(page, 'utf8')
      const when = e.updated.replace(' ', 'T')
      if (!html.includes('class="article-updated"') || !html.includes('datetime="' + when + '"'))
        throw Error('文章更新時間與原稿不符 · ' + e.path)
    }
    if (locked(e.kind)) {
      const html = fs.readFileSync(page, 'utf8')
      const url = html.match(
        new RegExp('data-locked-post=["\']' + base + '(_locked/[a-z0-9]+\\.json)["\']'),
      )?.[1]
      if (
        !url ||
        !fs.statSync(file(url), { throwIfNoEntry: false })?.size ||
        !html.includes('data-pagefind-ignore="all"')
      )
        throw Error('保護頁缺少密文或搜尋排除設定 · ' + e.path)
      if (html.includes('data-studio-author') || !html.includes('id="post-password"'))
        throw Error('保護頁包含作者預覽或缺少密碼表單 · ' + e.path)
      verifyGate(html, e)
      if (
        fs
          .readdirSync(page.slice(0, -'index.html'.length))
          .some((n) => /\.(png|webp|gif|jpe?g|svg)$/i.test(n))
      )
        throw Error('保護頁含公開單篇素材 · ' + e.path)
      try {
        const payload = JSON.parse(fs.readFileSync(file(url), 'utf8'))
        if (
          !payload ||
          Object.keys(payload).sort().join(',') !== 'ciphertext,iv,salt' ||
          !Object.values(payload).every(
            (value) => typeof value === 'string' && value.length > 0 && !/[^A-Za-z0-9+/=]/.test(value),
          )
        )
          throw Error()
      } catch {
        throw Error('保護頁封裝格式不符 · ' + e.path)
      }
      sealed++
    }
    count++
  }
  const publicFiles = snapshot ? verifyPackages(dir, snapshot) : 0
  const transforms = imageTransforms(path.dirname(dir), policy.compression)
  const compressed = transforms.size
  const images = snapshot ? verifyAssets(dir, entries, snapshot, visibleWorks, transforms) : 0
  return (
    '正式建置通過 · ' +
    count +
    ' 個文章頁（含 ' +
    sealed +
    ' 個保護頁），已排除 ' +
    drafts +
    ' 份草稿。' +
    '首頁' +
    (pages ? ' ' + pages + ' 頁' : '') +
    '、Pagefind、RSS、Atom、Sitemap 與 ' +
    redirects +
    ' 個轉址已核對。' +
    (snapshot ? '已比對 ' + images + ' 個圖檔、' + publicFiles + ' 個網站包檔案。' : '') +
    (policy.compression ? '已驗證 ' + compressed + ' 張壓縮圖。' : '')
  )
}

// Require byte identity unless both the source AND the output match an
// explicit compression record. Games, private and draft assets stay excluded.
export function verifyAssets(
  dir: string,
  entries: Entry[],
  snapshot: Map<string, string>,
  visibleWorks?: Set<string>,
  transforms: ReturnType<typeof imageTransforms> = new Map(),
) {
  const owners = entries
    .filter((e) => article(e.kind))
    .map((e) => ({ e, folder: assetDir(e.path) + '/' }))
    .sort((a, b) => b.folder.length - a.folder.length)
  let count = 0
  for (const [file, digest] of snapshot) {
    if (!/\.(?:avif|webp|gif|png|jpe?g|svg|bmp|ico)$/i.test(file)) continue
    const owner = owners.find((a) => file.startsWith(a.folder))
    let target: string
    if (owner) {
      const { e, folder } = owner
      target = noteSlug(e) + '/' + file.slice(folder.length)
      if (e.kind === 'work' && visibleWorks && !visibleWorks.has(noteSlug(e))) {
        if (fs.existsSync(inside(dir, target))) throw Error('未收錄素材出現在建置結果 · ' + e.path)
        continue
      }
      if (locked(e.kind) || e.unpublished || e.kind === 'draft') {
        if (fs.existsSync(inside(dir, target)))
          throw Error('未公開的單篇素材出現在建置結果 · ' + e.path)
        continue
      }
    } else if (file.startsWith('source/public/')) target = file.slice(14)
    else if (file.startsWith('source/img/')) target = file.slice(7)
    else if (file.startsWith('assets/')) target = file.slice(7)
    else continue
    const record = transforms.get(target)
    if (record && (record.before !== digest || file.startsWith('source/public/')))
      throw Error('壓縮來源不符 · ' + file)
    if (version(inside(dir, target)) !== (record?.after ?? digest))
      throw Error('正式輸出缺圖或圖檔不符 · ' + (owner?.e.path || file))
    transforms.delete(target)
    count++
  }
  if (transforms.size) throw Error('壓縮紀錄含未發布或不存在的素材')
  return count
}
