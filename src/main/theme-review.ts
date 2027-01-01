import fs from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { appearanceSchema } from '../shared/appearance-schema'
import { parseYAML, split } from '../shared/model'
import { legacyTimeline, projects, timeline } from '../shared/schema'
import { serviceSchema } from '../shared/service-schema'
import type { inspectTheme } from './contract'
import { inside, hash, read } from './store'

type Theme = ReturnType<typeof inspectTheme>
const settings = [
  'src/lib/site.json',
  'src/lib/services.json',
  'src/lib/appearance.json',
  'src/lib/navigation.json',
  'src/lib/presentation.json',
  'src/lib/page-intros.json',
  'src/lib/category-settings.mjs',
  'assets/custom.css',
]
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const parse = (text: string): unknown => JSON.parse(text.replace(/^\uFEFF/, ''))
function load(root: string, file: string) {
  const target = inside(root, file)
  const stat = fs.lstatSync(target, { throwIfNoEntry: false })
  if (!stat) return null
  if (!stat.isFile() || stat.size > 8 * 1024 * 1024) throw Error()
  return read(target).replaceAll('\r\n', '\n')
}

// Compare field presence and types with the proposed defaults, never send values to the UI.
// The lock contains hashes, not the old defaults. A local-only key may be a customization.
function compare(file: string, local: string | null, defaults: string | null) {
  const missing: string[] = [],
    changed: string[] = [],
    types: string[] = []
  let extra = 0,
    invalid = false
  if (file.endsWith('.json') && local !== null && defaults !== null) {
    try {
      const current = parse(local),
        next = parse(defaults)
      const kind = (v: unknown) => (Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v)
      if (file === 'src/lib/services.json') serviceSchema.parse(current)
      if (file === 'src/lib/appearance.json') appearanceSchema.parse(current)
      if (kind(current) !== kind(next)) invalid = true
      else if (isRecord(current) && isRecord(next)) {
        extra = Object.keys(current).filter((key) => !Object.hasOwn(next, key)).length
        for (const [key, value] of Object.entries(next)) {
          if (!/^[A-Za-z$][\w.-]{0,60}$/.test(key) || /password|credential|secret|token/i.test(key))
            continue
          if (!Object.hasOwn(current, key)) missing.push(key)
          else if (kind(current[key]) !== kind(value)) types.push(key)
          else if (!isDeepStrictEqual(current[key], value)) changed.push(key)
        }
      }
    } catch {
      invalid = true
    }
  }
  return {
    file,
    missing,
    changed,
    types,
    extra,
    invalid,
    absent: local === null || defaults === null,
    different: local !== defaults,
  }
}
const features = ['timelineGroups', 'timelineFilters', 'projectIcons', 'projectArticles'] as const
// Map surfaces to the templates that render them, not to the author's filenames.
const surfaces = {
  site: /^(?:src\/layouts\/|assets\/|astro\.config|src\/lib\/(?:site|services|navigation|appearance))/,
  home: /(?:HomePage|HomeWidget|src\/pages\/index\.)/,
  articles: /(?:article|[sS]lug|markdown|content\.|Article|[pP]ost)/,
  projects: /[pP]roject/,
  about: /(?:[aA]bout|[tT]imeline)/,
  library: /(?:library|work-source|[bB]ook|fiction)/,
  feed: /(?:atom|rss|sitemap)/,
  stickies: /stick(?:y|ies)/i,
}
export function reviewTheme(
  current: Theme,
  next: Theme,
  changes: { settings: string[]; changed: string[]; added: string[]; removed: string[] },
) {
  const root = current.root
  const stamps: string[] = []
  function local(file: string) {
    const value = load(root, file)
    stamps.push(hash(file + '\0' + (value === null ? '' : '+' + value)))
    return value
  }
  const settingsDiff = settings
    .map((file) => {
      const value = local(file)
      const proposed = load(next.root, file)
      return { ...compare(file, value, proposed), newDefault: changes.settings.includes(file) }
    })
    .filter((row) => row.different || row.newDefault || row.absent || row.invalid)
  const gained = features.filter((key) => !current[key] && next[key])
  const lost = features.filter((key) => current[key] && !next[key])
  const warnings = new Set<'timeline' | 'projects' | 'updated' | 'locked' | 'invalid'>()
  const count = { posts: 0, works: 0, locked: 0, lockedDrafts: 0, updated: 0, projects: 0, timeline: 0 }
  const dates = (theme: Theme) => theme.schema.includes('更新日期')
  try {
    const raw = local('source/about/timeline.yml')
    if (raw !== null) {
      const fields = parseYAML(raw).fields
      const data = timeline.parse(fields)
      const groups = data.groups ?? []
      count.timeline =
        groups.reduce((n, g) => n + g.items.length, 0) +
        (data.activity?.length ?? 0) +
        (data.certificate?.length ?? 0) +
        (data.competition?.length ?? 0)
      if (
        (!next.timelineGroups && !legacyTimeline.safeParse(fields).success) ||
        (!next.timelineFilters && (data.filters || groups.some((g) => g.filters)))
      )
        warnings.add('timeline')
    }
  } catch {
    warnings.add('timeline')
  }
  try {
    const raw = local('source/projects/projects.yml')
    if (raw !== null) {
      const items = projects.parse(parseYAML(raw).fields).groups.flatMap((g) => g.items)
      count.projects = items.length
      if (
        items.some(
          (item) =>
            (!next.projectIcons && item.icon) ||
            (!next.projectArticles && item.relatedArticles?.length),
        )
      )
        warnings.add('projects')
    }
  } catch {
    warnings.add('projects')
  }
  // Inspect Markdown headers only. Do not open password tables or follow linked paths.
  function walk(folder: string) {
    const dir = inside(root, folder)
    if (!fs.existsSync(dir)) return
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (item.name.startsWith('.') || item.name === '_drafts') continue
      const file = folder + '/' + item.name
      if (item.isSymbolicLink()) {
        warnings.add('invalid')
        continue
      }
      if (item.isDirectory()) {
        walk(file)
        continue
      }
      if (!item.isFile() || !item.name.endsWith('.md')) continue
      try {
        const { fields } = parseYAML(split(local(file)!).yaml)
        if (fields.updated) count.updated++
        if (file.startsWith('source/_protected/')) {
          count.locked++
          if (fields.draft || fields.published === false) count.lockedDrafts++
        } else if (file.startsWith('source/_works/')) count.works++
        else count.posts++
      } catch {
        warnings.add('invalid')
      }
    }
  }
  for (const folder of ['source/_posts', 'source/_works', 'source/_protected']) {
    try {
      walk(folder)
    } catch {
      warnings.add('invalid')
    }
  }
  if (count.updated && dates(current) && !dates(next)) warnings.add('updated')
  const edits = [...changes.added, ...changes.changed, ...changes.removed]
  if (count.lockedDrafts && !next.respectsLockedDrafts) warnings.add('locked')
  const affected = (Object.keys(surfaces) as (keyof typeof surfaces)[]).filter((key) =>
    edits.some((file) => surfaces[key].test(file)),
  )
  const dependencies = edits.some((f) =>
    ['package-lock.json', 'package.json', '.node-version'].includes(f),
  )
  const report = {
    settingsDiff,
    gained,
    lost,
    warnings: [...warnings],
    count,
    dependencies,
    affected,
    node: [current.required, next.required],
    astro: [current.astro, next.astro],
    schemaChanged: current.schema !== next.schema,
    blocked:
      warnings.has('projects') ||
      warnings.has('timeline') ||
      warnings.has('locked') ||
      settingsDiff.some((row) => row.invalid || row.absent),
  }
  return { report, stamp: hash(JSON.stringify([report, stamps.sort()])) }
}
