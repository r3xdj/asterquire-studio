import fs from 'node:fs'
import path from 'node:path'
import { libraryPath, librarySchema } from '../shared/collections'
import { fixedFiles, parseYAML, split } from '../shared/model'
import { stickies } from '../shared/schema'
import { hash, inside } from './store'
import { blobs, headOf, records, repository, scalar } from './sensitive-files'

const board = 'source/stickies/stickies.yml'
const roots = ['source', 'src/pages']
const post = /^source\/_posts\/(?:[^._/][^/]*\/)*[^._/][^/]*\.md$/
const manuscript = /^source\/_works\/(?:poetry|essays|fiction)\/[^._/][^/]*\.md$/
const page = /^(?:source\/public\/|src\/pages\/)(?:[\p{L}\p{N}_-]+\/)*[\p{L}\p{N}_-]+\.(?:html|astro)$/u
function include(file: string) {
  if (file.startsWith('source/public/') && !file.endsWith('.html')) return false
  if (/^src\/pages\/(?:index|404|about|goals|links|map|projects|resources|stickies)\.astro$/.test(file))
    return false
  return (
    file === libraryPath ||
    Object.hasOwn(fixedFiles, file) ||
    post.test(file) ||
    manuscript.test(file) ||
    (page.test(file) && !/(?:\/[._]|secret|password|credential)/i.test(file))
  )
}
const limit = 8 * 1024 * 1024
const maximum = 64 * 1024 * 1024
// Only object IDs are passed to cat-file. No checkout, diff driver, Git filters or remote calls.
async function snapshot(root: string, commit: string, localFiles?: string[]) {
  const files = new Map<string, string>()
  let size = 0
  const check = (n: number) => {
    size += n
    if (n > limit || size > maximum) throw Error()
  }
  if (commit) {
    const names = new Map<string, string[]>()
    await records(root, ['ls-tree', '-r', '-z', '-l', commit, '--', ...roots], (row) => {
      const file = row.slice(row.indexOf('\t') + 1)
      if (!include(file)) return
      const item = /^100(?:644|755) blob ([a-f0-9]{40,64}) +(\d+)\t/.exec(row)
      if (!item) throw Error()
      check(Number(item[2]))
      if (!names.has(item[1])) names.set(item[1], [])
      names.get(item[1])!.push(file)
    })
    const paths = names.values()
    await blobs(root, new Set(names.keys()), (body) => {
      for (const file of paths.next().value!) files.set(file, body)
    })
  } else {
    const names = new Set<string>(localFiles ? [libraryPath, ...localFiles.filter(include)] : [])
    if (!localFiles)
      await records(
        root,
        ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...roots],
        (file) => {
          if (include(file)) names.add(file)
        },
      )
    for (const file of names) {
      const full = inside(root, file)
      const stat = fs.lstatSync(full, { throwIfNoEntry: false })
      if (!stat) continue
      if (!stat.isFile()) throw Error()
      check(stat.size)
      files.set(file, await fs.promises.readFile(full, 'utf8'))
    }
  }
  return publicItems(files)
}

type Kind = 'post' | 'book' | 'note' | 'page' | 'data'
type Item = { kind: Kind; target: string; body: string; metadata: string; lines: number }
const digest = (value: unknown) => hash(JSON.stringify(value))
// Public projections only. Neither article text nor arbitrary metadata, titles, private asset names,
// unpublished slugs, credentials or unpublished sticky IDs leave the main process.
function publicItems(files: Map<string, string>) {
  const items = new Map<string, Item>()
  const articles = new Map<string, string>()
  let excluded = 0
  function add(kind: Kind, target: string, body: string, metadata: unknown = {}, id = target) {
    const key = kind + ':' + id
    if (items.has(key)) throw Error()
    items.set(key, {
      kind,
      target,
      body: hash(body),
      metadata: digest(metadata),
      lines: body ? body.trimEnd().split('\n').length : 0,
    })
  }
  for (const [file, bytes] of files) {
    const raw = bytes.replaceAll('\r\n', '\n').replace(/^\uFEFF/, '')
    if (file === libraryPath) continue
    if (file === board) {
      const { intro, notes } = stickies.parse(parseYAML(raw).fields)
      if (intro) add('data', '/stickies/', intro)
      for (const { id, state, text, ...meta } of notes) {
        if (state === 'public') add('note', '/stickies/#' + id, text, meta, id)
        else excluded++
      }
    } else if (Object.hasOwn(fixedFiles, file)) {
      const target = '/' + file.split('/')[1] + '/'
      add(file.endsWith('.md') ? 'page' : 'data', target, raw)
    } else if (page.test(file)) {
      const route = file.replace(/^(?:source\/public|src\/pages)/, '').replace(/\.(?:html|astro)$/, '')
      add(
        'page',
        route.endsWith('/index')
          ? route.slice(0, -5)
          : route + (file.startsWith('source/public/') ? '.html' : '/'),
        raw,
      )
    } else {
      const slug = path.posix.basename(file, '.md')
      const { yaml, body } = split(raw)
      const { fields } = parseYAML(yaml)
      if (fields.draft || fields.published === false) {
        excluded++
        continue
      }
      if (fields.password != null || fields.encrypt || !fields.title || articles.has(slug))
        throw Error()
      articles.set(slug, hash(raw))
      if (post.test(file)) add('post', '/' + encodeURIComponent(slug) + '/', body, fields)
    }
  }
  // Manuscripts have no standalone URL. Only visible works of nonempty public books reach readers.
  if (files.has(libraryPath)) {
    const library = librarySchema.parse(JSON.parse(files.get(libraryPath)!))
    for (const book of library.books) {
      if (book.visibility !== 'public') {
        excluded++
        continue
      }
      const sections = book.sections
        .map((s) => ({
          ...s,
          works: s.works
            .filter((w) => !w.hidden && articles.has(w.slug))
            .map((w) => ({ slug: w.slug, content: articles.get(w.slug) })),
        }))
        .filter((s) => s.works.length)
      if (sections.length)
        add('book', '/library/collections/' + book.id + '/', digest(sections), {
          ...book,
          sections: undefined,
        })
    }
  }
  return { items, excluded }
}

function compare(before: Map<string, Item>, after: Map<string, Item>) {
  const changes = []
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(id),
      b = after.get(id)
    if (a && b && a.body === b.body && a.metadata === b.metadata) continue
    const { kind, target } = (b ?? a)!
    const action = !a ? ('added' as const) : !b ? ('removed' as const) : ('changed' as const)
    changes.push({
      action,
      kind,
      target,
      body: a?.body !== b?.body,
      metadata: a?.metadata !== b?.metadata,
      from: a?.lines ?? 0,
      to: b?.lines ?? 0,
    })
  }
  return changes.sort((a, b) => a.target.localeCompare(b.target))
}
async function reference(root: string) {
  const head = await headOf(root)
  if (!head) return { head, base: '', source: 'initial' as const }
  const branch = await scalar(root, ['symbolic-ref', '--quiet', 'HEAD'], true)
  if (branch !== 'refs/heads/main') return { head, base: head, source: 'branch' as const }
  const remote = await scalar(root, ['config', '--get', 'remote.origin.url'], true)
  const tip =
    remote &&
    (await scalar(
      root,
      ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'],
      true,
    ))
  if (!tip) return { head, base: head, source: 'local' as const }
  if ((await scalar(root, ['rev-list', '--count', head + '..' + tip, '--'])) !== '0')
    return { head, base: head, source: 'diverged' as const }
  return { head, base: tip, source: 'cached' as const }
}

export async function publicationPlan(root: string, localFiles?: string[]) {
  try {
    if (localFiles) {
      const saved = await snapshot(root, '', localFiles)
      return {
        base: '',
        head: '',
        source: 'offline' as const,
        saved: compare(new Map(), saved.items),
        pushed: null,
        excluded: saved.excluded,
      }
    }
    await repository(root)
    const { base, head, source } = await reference(root)
    const previous = base ? (await snapshot(root, base)).items : new Map<string, Item>()
    const saved = await snapshot(root, '')
    const pushed =
      source === 'cached'
        ? head === base
          ? []
          : compare(previous, (await snapshot(root, head)).items)
        : null
    const end = await reference(root)
    if (end.base !== base || end.head !== head || end.source !== source) throw Error()
    return {
      base,
      head,
      source,
      saved: compare(previous, saved.items),
      pushed,
      excluded: saved.excluded,
    }
  } catch {
    throw Error('無法完整預演。請核對文章格式與 Git 狀態後重試。')
  }
}
