import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import MarkdownIt from 'markdown-it'
import { parseFragment } from 'parse5'
import { gitEnvironment } from './git-env'
import { inside, passwd, real } from './store'
import { parseYAML, split } from '../shared/model'
import { stickies } from '../shared/schema'

type Flags = { drafts: boolean; locked: boolean; stickyDrafts: boolean }
const empty = (): Flags => ({ drafts: false, locked: false, stickyDrafts: false })
const drafts = 'source/_drafts'
const locked = 'source/_protected'
const board = 'source/stickies/stickies.yml'
const scopes = [drafts, locked, board]
const includesPath = (file: string, dir: string) => file === dir || file.startsWith(dir + '/')
const limit = 8 * 1024 * 1024
class Stop extends Error {}
function stop(message = '無法完整核對敏感資料。請檢查儲存庫與檔案狀態後重試。'): never {
  throw new Stop(message)
}
async function protect<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof Stop) throw e
    stop()
  }
}
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const text = (buf: Buffer) => decoder.decode(buf)

// No shell, replacements, lazy object downloads or optional index writes. Never forward
// stderr, raw blobs or parser exceptions (they can contain journal entries or passwords).
async function git(
  root: string,
  args: string[],
  consume: (data: Buffer) => void,
  input = '',
  allowAbsent = false,
) {
  const proc = spawn(
    'git',
    ['--no-pager', '-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false', ...args],
    {
      cwd: root,
      windowsHide: true,
      // Fast commands can close stdin before Node flushes even an empty write.
      stdio: [input ? 'pipe' : 'ignore', 'pipe', 'ignore'],
      timeout: 90000,
      env: {
        ...gitEnvironment(),
        GIT_NO_REPLACE_OBJECTS: '1',
        GIT_NO_LAZY_FETCH: '1',
        GIT_OPTIONAL_LOCKS: '0',
        GIT_ALLOW_PROTOCOL: '',
      },
    },
  )
  let failed = false
  proc.stdin?.on('error', () => {
    failed = true
  })
  const done = new Promise<number | null>((resolve) => {
    proc.once('error', () => {
      failed = true
    })
    proc.once('close', (code) => resolve(code))
  })
  proc.stdin?.end(input)
  try {
    for await (const chunk of proc.stdout!) consume(chunk)
  } catch (e) {
    proc.kill()
    await done
    throw e
  }
  const code = await done
  if (failed || (code !== 0 && !(allowAbsent && code === 1))) stop()
  return code
}

export async function scalar(root: string, args: string[], allowAbsent = false) {
  const chunks: Buffer[] = []
  let size = 0
  const code = await git(
    root,
    args,
    (b) => {
      size += b.length
      if (size > 65536) stop()
      chunks.push(b)
    },
    '',
    allowAbsent,
  )
  if (code === 1) return ''
  const output = text(Buffer.concat(chunks)).replace(/\r?\n$/, '')
  return output || stop()
}
export async function repository(root: string) {
  const top = await scalar(root, ['rev-parse', '--show-toplevel'])
  if (real(top) !== real(root)) stop('請在網站的 Git 根目錄核對。')
}
export async function headOf(root: string) {
  const head = await scalar(root, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], true)
  if (head) return head
  // Only a genuinely unborn branch has no history.
  const ref = await scalar(root, ['symbolic-ref', 'HEAD'])
  if (
    !ref.startsWith('refs/heads/') ||
    (await git(root, ['show-ref', '--verify', '--quiet', ref], () => {}, '', true)) !== 1
  )
    stop()
  return ''
}

// Stream NUL-delimited paths. A single log can be much larger than execFile's buffer.
export async function records(root: string, args: string[], take: (record: string) => void) {
  let tail = Buffer.alloc(0)
  await git(root, args, (buf) => {
    const bytes = tail.length ? Buffer.concat([tail, buf]) : buf
    let pos = 0,
      end
    while ((end = bytes.indexOf(0, pos)) !== -1) {
      take(text(bytes.subarray(pos, end)))
      pos = end + 1
    }
    if (bytes.length - pos > 65536) stop()
    tail = Buffer.from(bytes.subarray(pos))
  })
  if (tail.length) stop()
}

// Read selected sticky revisions in one process, retaining at most one document.
export async function blobs(root: string, ids: Set<string>, read: (body: string) => void) {
  if (!ids.size) return
  const expected = ids.values()
  let pending = Buffer.alloc(0),
    size = -1,
    used = 0
  await git(
    root,
    ['cat-file', '--batch'],
    (buf) => {
      while (buf.length) {
        if (size < 0) {
          const newline = buf.indexOf(10)
          if (newline < 0) {
            pending = Buffer.concat([pending, buf])
            if (pending.length > 128) stop()
            return
          }
          const header = text(Buffer.concat([pending, buf.subarray(0, newline)]))
          const match = /^([a-f0-9]{40,64}) blob (\d+)$/.exec(header)
          if (!match || match[1] !== expected.next().value || Number(match[2]) > limit) stop()
          size = Number(match[2])
          pending = Buffer.alloc(size)
          used = 0
          buf = buf.subarray(newline + 1)
        }
        const n = Math.min(size - used, buf.length)
        buf.copy(pending, used, 0, n)
        used += n
        buf = buf.subarray(n)
        if (used === size && buf.length) {
          if (buf[0] !== 10) stop()
          read(text(pending))
          pending = Buffer.alloc(0)
          buf = buf.subarray(1)
          size = -1
        }
      }
    },
    [...ids].join('\n') + '\n',
  )
  if (size !== -1 || pending.length || !expected.next().done) stop()
}

function hasDraft(body: string) {
  try {
    const result = stickies.parse(parseYAML(body).fields)
    return result.notes.some((n) => n.state === 'draft')
  } catch {
    stop('便利貼格式不明，無法確認草稿範圍。請先核對檔案與歷史版本。')
  }
}
const specs = (paths: string[]) => paths.map((file) => ':(icase,literal)' + file)
const mark = (flags: Flags, name: string) => {
  const lower = name.toLowerCase()
  if (includesPath(lower, drafts)) flags.drafts = true
  if (includesPath(lower, locked)) flags.locked = true
  return lower === board
}
async function historyAt(root: string, revision: string) {
  const flags = empty()
  if (!revision) return flags
  if (!/^(?:HEAD|[a-f0-9]{7,64})(?:\.\.(?:HEAD|[a-f0-9]{7,64}))?$/.test(revision)) stop()
  if ((await scalar(root, ['rev-parse', '--is-shallow-repository'])) !== 'false')
    stop('淺層儲存庫的歷史不完整，無法確認敏感資料範圍。')
  const ids = new Set<string>()
  let pair: string[] | undefined
  await records(
    root,
    [
      'log',
      '--no-show-signature',
      '--no-notes',
      '--full-history',
      '--root',
      '-m',
      '--raw',
      '--format=',
      '-z',
      '--no-renames',
      '--no-abbrev',
      '--no-ext-diff',
      '--no-textconv',
      revision,
      '--',
      ...specs(scopes),
    ],
    (record) => {
      if (!pair) {
        if (!record.trim()) return
        const header = /^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]{40,64}) ([a-f0-9]{40,64}) [A-Z]$/.exec(
          record.trim(),
        )
        if (!header) stop()
        pair = header.slice(3)
      } else {
        if (mark(flags, record)) for (const id of pair) if (!/^0+$/.test(id)) ids.add(id)
        pair = undefined
      }
    },
  )
  if (pair) stop()
  await blobs(root, ids, (body) => {
    if (hasDraft(body)) flags.stickyDrafts = true
  })
  return flags
}
export async function sensitiveHistory(root: string, revision: string): Promise<Flags> {
  return protect(async () => {
    await repository(root)
    if (!revision) stop()
    return historyAt(root, revision === 'HEAD' ? await headOf(root) : revision)
  })
}

type State = { path: string; index?: string; head?: string; status?: string; conflict?: boolean }
function fileText(root: string, name: string) {
  const file = inside(root, name)
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return undefined
  if (!stat.isFile() || stat.size > limit) stop()
  return text(fs.readFileSync(file))
}
async function snapshot(root: string, withPublic = false) {
  await repository(root)
  const head = await headOf(root)
  const paths = withPublic ? [...scopes, 'source/_posts', 'source/_works'] : scopes
  const files = new Map<string, State>()
  function item(name: string) {
    const file = files.get(name) || ({ path: name } as State)
    files.set(name, file)
    return file
  }
  await records(root, ['ls-files', '--stage', '-z', '--', ...specs(paths)], (line) => {
    const m = /^(\d+) ([0-9a-f]+) (\d)\t([\s\S]+)$/.exec(line)
    if (!m) stop()
    const entry = item(m[4])
    entry.index = m[2]
    if (m[3] !== '0' || !m[1].startsWith('100')) entry.conflict = true
  })
  if (head)
    await records(root, ['ls-tree', '-rz', head], (line) => {
      const at = line.indexOf('\t')
      if (at < 0) stop()
      const name = line.slice(at + 1),
        lower = name.toLowerCase()
      if (!paths.some((dir) => includesPath(lower, dir))) return
      const [mode, type, oid] = line.slice(0, at).split(' ')
      const entry = item(name)
      if (type !== 'blob' || !mode.startsWith('100')) entry.conflict = true
      entry.head = oid
    })
  const renamed = new Map<string, string>()
  let dest = ''
  await records(
    root,
    [
      'status',
      '--porcelain=v1',
      '-z',
      '--ignored=traditional',
      '--untracked-files=all',
      '--find-renames',
      '--',
      ...specs(paths),
    ],
    (line) => {
      if (dest) {
        item(line).status = 'D '
        renamed.set(dest, line)
        renamed.set(line, dest)
        dest = ''
        return
      }
      if (line.length < 4 || line[2] !== ' ') stop()
      const entry = item(line.slice(3))
      // A staged delete with a replacement at the same path produces two records.
      if (entry.status) entry.conflict = true
      entry.status = line.slice(0, 2)
      if (entry.status.includes('R')) dest = entry.path
      if (entry.status.includes('U') || ['AA', 'DD'].includes(entry.status)) entry.conflict = true
    },
  )
  if (dest || (await headOf(root)) !== head) stop()
  return { head, files, renamed }
}
async function stickyVersions(root: string, file: State) {
  if (file.conflict) stop()
  const body = fileText(root, file.path)
  let draft = body !== undefined && hasDraft(body)
  const ids = new Set<string>()
  if (file.head) ids.add(file.head)
  if (file.index && file.status !== ' A') ids.add(file.index)
  await blobs(root, ids, (body) => {
    if (hasDraft(body)) draft = true
  })
  return draft
}
export async function inventory(root: string) {
  return protect(async () => {
    const snap = await snapshot(root)
    const files = []
    for (const file of snap.files.values()) {
      if (file.path.toLowerCase() === board && !(await stickyVersions(root, file))) continue
      files.push({
        path: file.path,
        tracked: !!file.index,
        ignored: file.status === '!!',
        staged:
          file.status !== ' A' &&
          (file.index !== file.head || (!!file.status && ![' ', '?', '!'].includes(file.status[0]))),
        committed: !!file.head,
      })
    }
    files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    return { files, history: await historyAt(root, snap.head) }
  })
}
export async function classifySelection(root: string, selected: string[]): Promise<Flags> {
  return protect(async () => {
    const flags = empty()
    let current: Awaited<ReturnType<typeof snapshot>> | undefined
    for (const name of selected) {
      inside(root, name)
      if (!mark(flags, name)) continue
      current ??= await snapshot(root)
      const file = current.files.get(name)
      if (!file) stop()
      flags.stickyDrafts ||= await stickyVersions(root, file)
    }
    return flags
  })
}

type Document = { path: string; slug: string; dir: string; private: boolean; draft: boolean }
function manuscript(file: string): Document | undefined {
  const page = /^source\/_protected\/([^_.][^/]*(?:\/[^_.][^/]*)*)\/index\.md$/.exec(file)
  if (page)
    return { path: file, slug: page[1], dir: path.posix.dirname(file), private: true, draft: false }
  const post =
    /^source\/(_protected\/)?(_drafts|_posts|_works)\/(?:[^_.][^/]*\/)*([^_.][^/]*)\.md$/.exec(file)
  if (!post || (post[1] && post[2] === '_works')) return
  return {
    path: file,
    slug: post[3],
    dir: file.slice(0, -3),
    private: !!post[1],
    draft: post[2] === '_drafts',
  }
}
const groupKey = (slug: string) => slug.normalize('NFC').toLowerCase()
const privatePath = (name: string) =>
  includesPath(name.toLowerCase(), locked) || includesPath(name.toLowerCase(), drafts)
const partial = () => stop('請一併選取同一篇原稿、素材、舊路徑與相關變更，再重新確認。')
const mismatch = () => stop('上鎖原稿與整份密碼表不一致。請核對新增、改名、刪除與所有密碼記錄。')
function passwords(body?: string) {
  const entries = new Map<string, string>()
  if (body === undefined) return entries
  try {
    const parsed = JSON.parse(body)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return mismatch()
    // JSON.parse alone would silently accept duplicate password keys.
    parseYAML(body)
    for (const [key, value] of Object.entries(parsed)) {
      if (!key || typeof value !== 'string' || !value.trim()) return mismatch()
      entries.set(key, value)
    }
    return entries
  } catch {
    return mismatch()
  }
}

const markdown = new MarkdownIt({ html: true })

// Git only pairs staged renames. Also catch an unchanged draft moved outside Git
// (including into an ignored folder) without staging the new path to inspect it.
function checkUnstagedMoves(
  root: string,
  docs: Map<string, Document>,
  files: Map<string, State>,
  selected: Set<string>,
) {
  const removed = new Map<string, Document[]>()
  const added: Document[] = []
  for (const doc of docs.values()) {
    const state = files.get(doc.path)!
    if (!state.status) continue
    if (state.head && state.status.includes('D')) {
      const group = removed.get(state.head) ?? []
      group.push(doc)
      removed.set(state.head, group)
    } else if (!state.head) added.push(doc)
  }
  if (!removed.size || !added.length) return
  const algo = removed.keys().next().value!.length === 64 ? 'sha256' : 'sha1'
  const selectedDeletion = [...removed.values()].some((group) =>
    group.some((d) => selected.has(d.path)),
  )
  for (const doc of added) {
    if (!selectedDeletion && !selected.has(doc.path)) continue
    const raw = fileText(root, doc.path)
    if (!raw) continue
    for (const body of new Set([raw, raw.replaceAll('\r\n', '\n')])) {
      const oid = createHash(algo)
        .update('blob ' + Buffer.byteLength(body) + '\0')
        .update(body)
        .digest('hex')
      for (const prior of removed.get(oid) ?? []) {
        if (
          (prior.private || prior.draft || doc.private || doc.draft) &&
          selected.has(prior.path) !== selected.has(doc.path)
        )
          partial()
      }
    }
  }
}
function checkBody(
  doc: Document,
  content: string,
  password: string | undefined,
  exists: (file: string) => boolean,
) {
  const { yaml, body } = split(content)
  const { fields } = parseYAML(yaml)
  if (
    !password ||
    typeof fields.title !== 'string' ||
    !fields.title.trim() ||
    'password' in fields ||
    fields.encrypt === true ||
    String(fields.message || '').includes(password)
  )
    return mismatch()
  if (doc.draft ? fields.published === true : fields.draft === true || fields.published === false)
    stop('上鎖原稿的位置與發布狀態不一致，請核對草稿及正式文章。')
  function checkImage(value: string) {
    if (!value || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value)) return
    let relative = decodeURIComponent(value.split(/[?#]/)[0]).replace(/^\/\d{4}\/\d{2}\/\d{2}\//, '/')
    if (relative.startsWith('/' + doc.slug + '/')) relative = relative.slice(doc.slug.length + 2)
    else if (relative.startsWith('/')) return
    const file = path.posix.join(doc.dir, relative)
    if (!file.startsWith(doc.dir + '/') || !exists(file))
      stop('上鎖原稿引用的單篇素材缺漏，請先核對原稿與圖片。')
  }
  if (typeof fields.cover === 'string') checkImage(fields.cover)
  const fragment = parseFragment(markdown.render(body))
  const nodes = [...fragment.childNodes]
  while (nodes.length) {
    const node = nodes.pop()!
    if (!('attrs' in node)) continue
    for (const { name, value } of node.attrs) {
      if (
        (name === 'src' && node.tagName === 'img') ||
        (name === 'href' && /\.(?:jpg|jpeg|gif|png|svg|webp|avif)(?:[?#]|$)/i.test(value))
      )
        checkImage(value)
    }
    for (const child of node.childNodes) nodes.push(child)
  }
}

// Model git commit --only: selected paths come from disk, all other paths from
// HEAD. An unrelated staged or ignored file is never a substitute for a member.
export async function checkGroup(root: string, selected: string[]): Promise<void> {
  return protect(async () => {
    const wanted = new Set(selected)
    if (!wanted.size || wanted.size !== selected.length) stop('請重新核對待提交檔案。')
    for (const file of wanted) {
      inside(root, file)
      if (
        /(?:^|\/)(?:\.env(?:\.|$)|node_modules\/|dist\/|\.astro\/|\.generated-assets\/)/i.test(file) ||
        (file !== passwd && /(?:^|\/)\.post-passwords\.json$/i.test(file))
      )
        stop('選取範圍包含不適合提交的檔案。')
    }
    const relevant = (file: string) =>
      privatePath(file) || file.toLowerCase() === board || /^source\/_(?:posts|works)\//i.test(file)
    if (!selected.some(relevant)) return
    const { files, renamed } = await snapshot(root, true)
    const present = new Map<string, boolean>()
    function exists(name: string) {
      if (!wanted.has(name)) return !!files.get(name)?.head
      if (!present.has(name)) {
        const stat = fs.lstatSync(inside(root, name), { throwIfNoEntry: false })
        if (stat && !stat.isFile()) stop('只能選取一般檔案。')
        present.set(name, !!stat)
      }
      return present.get(name)!
    }
    const docs = new Map<string, Document>(),
      dirs = new Map<string, Document>()
    const sensitiveSlugs = new Set<string>()
    for (const file of files.keys()) {
      const doc = manuscript(file)
      if (!doc) continue
      docs.set(file, doc)
      dirs.set(doc.dir, doc)
      if (doc.private || doc.draft) sensitiveSlugs.add(groupKey(doc.slug))
    }
    function owner(name: string) {
      const direct = docs.get(name)
      if (direct) return direct
      let dir = path.posix.dirname(name)
      while (dir !== '.' && dir !== '/') {
        if (dirs.has(dir)) return dirs.get(dir)
        dir = path.posix.dirname(dir)
      }
    }
    const touched = new Set<string>()
    let changingLock = wanted.has(passwd)
    for (const name of wanted) {
      if (!relevant(name)) continue
      const entry = files.get(name)
      if (!entry || (!exists(name) && !entry.head)) stop('選取項目已變動，請重新核對。')
      if (entry.conflict || (entry.status && /^[^ ?!][^ ]$/.test(entry.status)))
        stop('選取範圍有衝突或部分暫存，請先處理索引。')
      const previous = renamed.get(name)
      if (previous && !wanted.has(previous)) partial()
      if (name.toLowerCase() === board) {
        await stickyVersions(root, entry)
        continue
      }
      if (name === passwd) continue
      const doc = owner(name)
      if (!doc) {
        if (privatePath(name)) partial()
        continue
      }
      if (!sensitiveSlugs.has(groupKey(doc.slug))) continue
      touched.add(groupKey(doc.slug))
      if (doc.private) changingLock = true
    }

    const table = files.get(passwd)
    checkUnstagedMoves(root, docs, files, wanted)
    let keys = new Map<string, string>()
    if (changingLock) {
      if (table?.conflict) stop('密碼表有衝突，請先核對。')
      let prior = new Map<string, string>()
      if (table?.head)
        await blobs(root, new Set([table.head]), (raw) => {
          prior = passwords(raw)
        })
      const local = passwords(fileText(root, passwd))
      keys = wanted.has(passwd) ? local : prior
      for (const slug of new Set([...prior.keys(), ...local.keys()])) {
        if (prior.get(slug) === local.get(slug)) continue
        if (wanted.has(passwd)) touched.add(groupKey(slug))
        else if (touched.has(groupKey(slug))) mismatch()
      }
    }
    const owners = new Map<string, Document>()
    const projected = new Set<string>()
    for (const doc of docs.values()) {
      const key = groupKey(doc.slug)
      if (
        doc.private &&
        doc.slug.startsWith('stickies/') &&
        files.get(doc.path)?.status &&
        files.get(board)?.status &&
        wanted.has(doc.path) !== wanted.has(board) &&
        !!files.get(doc.path)?.head !== existsOnDisk(root, doc.path)
      )
        partial()
      if (!exists(doc.path)) continue
      if (doc.private && changingLock) {
        if (projected.has(doc.slug) || !keys.has(doc.slug)) mismatch()
        projected.add(doc.slug)
      }
      if (!touched.has(key)) continue
      if (owners.has(key)) stop('選取範圍有重複的文章代稱，請核對草稿與發布位置。')
      owners.set(key, doc)
    }
    if (changingLock && projected.size !== keys.size) mismatch()
    for (const entry of files.values()) {
      const doc = owner(entry.path)
      if (!doc || !touched.has(groupKey(doc.slug))) continue
      if (entry.conflict || (entry.status && !wanted.has(entry.path))) partial()
      if (exists(entry.path) && !exists(doc.path)) partial()
      if (
        privatePath(entry.path) &&
        doc.path !== entry.path &&
        /(?:^|\/)\.|\.md$/i.test(entry.path.slice(doc.dir.length + 1))
      )
        partial()
    }
    for (const doc of owners.values()) {
      if (!doc.private) continue
      const raw = fileText(root, doc.path)
      if (raw === undefined) return partial()
      checkBody(doc, raw, keys.get(doc.slug), exists)
    }
  })
}
function existsOnDisk(root: string, name: string) {
  return !!fs.lstatSync(inside(root, name), { throwIfNoEntry: false })
}
// Validate the actual Git tree, including commits authored outside Studio. Never
// check out a candidate or consult the worktree's (possibly ignored) passwords.
export async function checkProtectedTree(root: string, revision: string) {
  return protect(async () => {
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(revision)) stop()
    const files = new Set<string>(),
      slugs = new Set<string>(),
      sources = new Map<string, Document[]>()
    let table = ''
    await records(root, ['ls-tree', '-r', '-z', revision, '--', locked], (line) => {
      const match = /^100(?:644|755) blob ([0-9a-f]{40,64})\t([\s\S]+)$/.exec(line)
      if (!match) return stop()
      const [, oid, name] = match
      files.add(name)
      if (name === passwd) {
        table = oid
        return
      }
      if (!/\.md$/i.test(name)) return
      const doc = manuscript(name)
      if (!doc || !doc.private || slugs.has(groupKey(doc.slug))) return mismatch()
      slugs.add(groupKey(doc.slug))
      sources.set(oid, [...(sources.get(oid) ?? []), doc])
    })
    let keys = new Map<string, string>()
    if (table)
      await blobs(root, new Set([table]), (raw) => {
        keys = passwords(raw)
      })
    if (keys.size !== slugs.size) mismatch()
    const docs = sources.values()
    await blobs(root, new Set(sources.keys()), (raw) => {
      for (const doc of docs.next().value ?? [])
        checkBody(doc, raw, keys.get(doc.slug), (path) => files.has(path))
    })
  })
}
