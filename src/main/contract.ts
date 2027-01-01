import { localOrigin } from '../shared/site-origin'
import { parser } from '@lezer/javascript'
import modular from '../../contracts/blog-modular.txt'
import grouped from '../../contracts/blog-grouped.txt'
import filtered from '../../contracts/blog-filtered.txt'
import icons from '../../contracts/blog-icons.txt'
import linked from '../../contracts/blog-fiction.txt'
import { dateTemplate, configPath } from '../shared/site-dates'
import fs from 'node:fs'
import path from 'node:path'
import { inside, read, real, hash } from './store'
import satisfies from 'semver/functions/satisfies'
import validRange from 'semver/ranges/valid'

const ts = parser.configure({ dialect: 'ts' })
// Compare parsed syntax, not substrings from comments. Never import the selected project.
function syntax(text: string) {
  const tree = ts.parse(text)
  const symbols: string[] = []
  let error = false
  tree.iterate({
    enter(node) {
      if (node.type.isError) error = true
      if (['LineComment', 'BlockComment', ';'].includes(node.name)) return false
      if (node.name === ',' && [']', '}', ')'].includes(node.node.nextSibling?.name || '')) return false
      if (node.name === 'String') {
        symbols.push('String', text.slice(node.from + 1, node.to - 1))
        return false
      }
      symbols.push(node.name)
      if (!node.node.firstChild) symbols.push(text.slice(node.from, node.to))
    },
  })
  return error ? '' : JSON.stringify(symbols)
}
const versions = new Map<string, string>()
const features = new Map<
  string,
  { groups: boolean; filters: boolean; projectIcons: boolean; projectArticles: boolean }
>()
for (const source of [modular, grouped, filtered, icons, linked]) {
  const groups = source !== modular
  const projectArticles = source === linked
  const projectIcons = source === icons || projectArticles
  const filters = source === filtered || projectIcons
  for (const dates of [false, true]) {
    const name =
      'Asterquire · 小說 · 作品心得 · 文章標籤' +
      (groups ? ' · 自訂經歷' : '') +
      (filters ? ' · 經歷篩選' : '') +
      (projectIcons ? ' · 專案圖示' : '') +
      (projectArticles ? ' · 專案文章關聯' : '') +
      (dates ? ' · 更新日期' : '')
    versions.set(syntax(dates ? dateTemplate(configPath, source) : source), name)
    features.set(name, { groups, filters, projectIcons, projectArticles })
  }
}
export const supportsTimelineGroups = (schema: string) => !!features.get(schema)?.groups
export const supportsTimelineFilters = (schema: string) => !!features.get(schema)?.filters
export const supportsProjectArticles = (schema: string) => !!features.get(schema)?.projectArticles
export const supportsProjectIcons = (schema: string) => !!features.get(schema)?.projectIcons
if (versions.has('')) throw Error('無法驗證主題格式')
let cached: { text: string; version: string } | undefined
export function schemaVersion(text: string) {
  if (text.length > 250000) return ''
  if (cached?.text === text) return cached.version
  const version = versions.get(syntax(text)) || ''
  cached = { text, version }
  return version
}
export function checkSchema(root: string) {
  if (!themeContract(packageData(root))) return ''
  const file = inside(root, configPath)
  if (fs.statSync(file).size > 250000) return ''
  return schemaVersion(read(file))
}
// 0.1 through 0.3 use the same pair of files. Never trust a claimed version
// or run site code to decide whether protected drafts stay off the public site.
export function respectsLockedDrafts(root: string) {
  try {
    return [
      ['scripts/seal-posts.mjs', 'cc72b5182fc83201f1239f537e7e1164becd7b2232aa13c9b848de72908ed734'],
      [
        'src/lib/article-source.mjs',
        'a7c9fe066a5743e2acee8399e854de4aedb508216e0e878f0cfa153f53c2acb2',
      ],
    ].every(([file, expected]) => {
      const p = inside(root, file)
      return fs.statSync(p).size < 250000 && hash(read(p).replaceAll('\r\n', '\n')) === expected
    })
  } catch {
    return false
  }
}
function packageData(root: string) {
  try {
    const data = JSON.parse(read(inside(root, 'package.json')).replace(/^\uFEFF/, ''))
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error()
    return data
  } catch {
    throw Error('無法讀取 package.json，請確認檔案內容是有效的 JSON')
  }
}
export function dependencies(root: string, manifest = packageData(root)) {
  const base = path.join(root, 'node_modules')
  const missing: string[] = [],
    mismatch: string[] = []
  const packages: Record<string, unknown> = {
    ...manifest.dependencies,
    astro: manifest.dependencies?.astro || manifest.devDependencies?.astro,
  }
  let astroVersion = ''
  const linked = fs.lstatSync(base, { throwIfNoEntry: false })?.isSymbolicLink() || false
  for (const [name, range] of Object.entries(packages)) {
    if (linked || !/^(?:@[a-z0-9_][a-z0-9._-]*\/)?[a-z0-9_][a-z0-9._-]*$/i.test(name)) {
      missing.push(name)
      continue
    }
    const folder = path.join(base, name)
    try {
      const manifestFile = path.join(folder, 'package.json')
      const files = [...(name.startsWith('@') ? [path.dirname(folder)] : []), folder, manifestFile]
      if (name === 'astro') files.push(path.join(folder, 'bin'), path.join(folder, 'bin', 'astro.mjs'))
      if (files.some((f) => fs.lstatSync(f).isSymbolicLink())) throw Error()
      if (!fs.statSync(manifestFile).isFile() || fs.statSync(manifestFile).size > 2000000) throw Error()
      if (name === 'astro' && !fs.statSync(path.join(folder, 'bin/astro.mjs')).isFile()) throw Error()
      const version = JSON.parse(read(manifestFile)).version
      if (typeof version !== 'string' || !version) throw Error()
      if (name === 'astro') astroVersion = version
      if (typeof range === 'string' && validRange(range) && !satisfies(version, range))
        mismatch.push(name)
    } catch {
      missing.push(name)
    }
  }
  return { installed: missing.length === 0, linked, missing, mismatch, astroVersion }
}
// Only literal URLs are supported. Never import or execute a workspace config.
function siteOrigin(root: string) {
  try {
    const settings = JSON.parse(read(inside(root, 'src/lib/services.json')))
    const url = new URL(settings.siteUrl)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.origin
  } catch {
    // Keep previously supported literal origins for hand-written projects.
  }
  for (const [file, pattern] of [
    ['astro.config.mjs', /^\s*site\s*:\s*(['"])(https?:\/\/[^'"\s]+)\1\s*[,}]/gm],
    [
      'src/lib/content-paths.mjs',
      /^\s*export\s+const\s+liveSite\s*=\s*(['"])(https?:\/\/[^'"\s]+)\1\s*;?\s*$/gm,
    ],
  ] as const) {
    try {
      const source = read(inside(root, file))
      const matches = [...source.matchAll(pattern)]
      if (!matches.length) continue
      if (matches.length !== 1) return localOrigin
      const match = matches[0]
      const token = ts.parse(source).resolveInner(match.index + match[0].indexOf(match[2]))
      if (token.name !== 'String') return localOrigin
      const url = new URL(match[2])
      if (!url.username && !url.password && url.pathname === '/' && !url.search && !url.hash)
        return url.origin
    } catch {
      /* No usable literal in this file. */
    }
  }
  return localOrigin
}

const capabilities = [
  'articles',
  'library',
  'designer',
  'site',
  'services',
  'theme-updates',
  'profile-icons',
]
export function themeContract(manifest: unknown): string {
  const { asterquire: api } = (manifest || {}) as Record<string, any>
  if (
    api?.theme !== 1 ||
    api.format !== 1 ||
    typeof api.version !== 'string' ||
    !satisfies(api.version, '>=0.1.0-beta <0.4.0-0', { includePrerelease: true }) ||
    !Array.isArray(api.capabilities) ||
    !capabilities.every((key) => api.capabilities.includes(key))
  )
    return ''
  return api.version
}
export function inspectTheme(root: string) {
  const info = inspect(root)
  if (
    !info.compatible ||
    !fs
      .statSync(inside(info.root, 'src/components/HomePage.astro'), { throwIfNoEntry: false })
      ?.isFile()
  )
    throw Error(
      '需要 Asterquire Theme 0.1.x–0.3.x（格式 1）與完整文章、文庫、設計器、設定及升級功能。請核對 package.json 和 src/content.config.ts。',
    )
  return info
}
export function inspect(root: string) {
  if (!root || !path.isAbsolute(root)) throw Error('請選擇 Blog 專案的完整路徑')
  try {
    root = real(root)
  } catch {
    throw Error('找不到資料夾，請確認路徑或磁碟是否可用')
  }
  if (!fs.statSync(root).isDirectory()) throw Error('請選擇 Blog 專案資料夾')
  const absent = [
    'package.json',
    'astro.config.mjs',
    configPath,
    'scripts/post.mjs',
    'scripts/dev.mjs',
    'scripts/prepare.mjs',
    'src/lib/site.json',
    'src/lib/services.json',
  ].filter((f) => !fs.statSync(inside(root, f), { throwIfNoEntry: false })?.isFile())
  if (!fs.statSync(inside(root, 'source/_posts'), { throwIfNoEntry: false })?.isDirectory())
    absent.push('source/_posts')
  if (absent.length) throw Error('請選擇 Blog 專案根目錄，缺少 ' + absent.join('、'))
  const manifest = packageData(root)
  const astro = manifest.dependencies?.astro || manifest.devDependencies?.astro
  if (typeof astro !== 'string' || !astro.trim()) throw Error('package.json 未宣告 Astro 相依套件')
  const schema = checkSchema(root)
  const compatible = !!schema
  const nodeFile = inside(root, '.node-version')
  const denied = ['source', 'source/_posts', 'source/_drafts'].filter((f) => {
    const p = inside(root, f)
    try {
      if (!fs.existsSync(p)) return false
      fs.accessSync(p, fs.constants.W_OK)
      return !fs.statSync(p).isDirectory()
    } catch {
      return true
    }
  })
  const git = fs.lstatSync(path.join(root, '.git'), { throwIfNoEntry: false })
  return {
    root,
    name: path.basename(root),
    starterCheckout:
      fs.existsSync(inside(root, 'theme.files.json')) &&
      fs.existsSync(inside(root, 'scripts/create.mjs')) &&
      !fs.existsSync(inside(root, 'theme.lock.json')),
    siteOrigin: siteOrigin(root),
    astro,
    version: typeof manifest.version === 'string' ? manifest.version : '',
    schema,
    timelineGroups: supportsTimelineGroups(schema),
    timelineFilters: supportsTimelineFilters(schema),
    projectIcons: supportsProjectIcons(schema),
    projectArticles: supportsProjectArticles(schema),
    respectsLockedDrafts: respectsLockedDrafts(root),
    themeVersion: themeContract(manifest),
    required: fs.existsSync(nodeFile) ? read(nodeFile).trim().replace(/^v/, '') : '24',
    ...dependencies(root, manifest),
    writable: !denied.length && compatible,
    denied,
    compatible,
    git: !!git && (git.isFile() || git.isDirectory()),
    gitLinked: !!git?.isSymbolicLink(),
    hasLock: fs.existsSync(inside(root, 'package-lock.json')),
  }
}
