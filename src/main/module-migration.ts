import { appearanceSchema, resolveModules, type BlockModule } from '../shared/appearance-schema'
import { article, parseYAML, split, type Patch } from '../shared/model'
import { moduleLookup } from '../shared/module-rules'
import { custom } from '../shared/site-settings'
import { makeMarkdown } from './outline'
import { hash } from './store'
import { kindOf, walk, type BufferRef, type Workspace } from './workspace'

type Request = Pick<Patch, 'version' | 'raw'>
type Change = { line: number; from: string; to: string }
type Report = {
  token: string
  scanned: number
  changes: { path: string; lines: Change[] }[]
  usage: { id: string; path: string; lines: number[] }[]
  blockers: string[]
}

function modules(raw: string) {
  try {
    return resolveModules(appearanceSchema.parse(JSON.parse(raw)))
  } catch {
    throw Error('無法辨識主題設定，請核對模組和指令名稱')
  }
}

// Use the Blog's block parser without running inline rendering. The token
// map gives the opening line, even for quoted, nested and list containers.
function parser(list: BlockModule[]) {
  const md = makeMarkdown(list)
  const lookup = moduleLookup(list)
  return (body: string) => {
    const tokens: ReturnType<typeof md.parse> = []
    md.block.parse(body.replace(/\r\n?/g, '\n').replace(/\0/g, '\uFFFD'), md, {}, tokens)
    return tokens
      .filter((t) => t.type === 'container_math_open')
      .map((t) => {
        const match = lookup(t.info)
        if (!t.map || !match) throw Error('無法定位區塊')
        return {
          rule: match.rule,
          command: t.info.trim().split(/\s/, 1)[0],
          index: t.map[0],
          marker: t.markup,
          info: t.info,
        }
      })
  }
}

// Two site data files also contain Markdown. Never reserialize them: quoted,
// folded or aliased scalars have no guaranteed one-to-one row correspondence.
function descriptions(raw: string) {
  const { doc, fields } = parseYAML(raw)
  const results: { text: string; line: number }[] = []
  const groups = fields.groups as { items: Record<string, unknown>[] }[]
  groups.forEach(({ items }, i) =>
    items.forEach((item, j) => {
      for (const key of ['description', 'details']) {
        const text = item[key]
        if (typeof text !== 'string' || !text.includes(':::')) continue
        const node = doc.getIn(['groups', i, 'items', j, key], true) as { range?: number[] } | undefined
        const offset = node?.range?.[0]
        const line = offset === undefined ? 1 : raw.slice(0, offset).split('\n').length
        results.push({ text, line })
      }
    }),
  )
  return results
}

function plan(w: Workspace, input: Request) {
  w.authorize()
  const source = w.open(custom)
  if (source.version !== input.version) throw Error('主題設定已變更，請重新開啟')
  const previous = modules(source.raw)
  const next = modules(input.raw)
  const fresh = new Map(next.map((m) => [m.id, m]))
  const before = parser(previous)
  const after = parser(next)
  const report: Report = { token: '', scanned: 0, usage: [], changes: [], blockers: [] }
  const patches: Patch[] = [{ path: custom, raw: input.raw, version: input.version }]
  const snapshot: [string, string][] = []
  const blocked = new Set<string>()
  const pending = w.store.load<Record<string, BufferRef>>('buffers.json', {})
  const candidates = walk(w.root, 'source')
    .filter((path) => {
      const kind = kindOf(path)
      return (
        kind &&
        (kind === 'page' ||
          article(kind) ||
          path === 'source/projects/projects.yml' ||
          path === 'source/resources/resources.yml')
      )
    })
    .sort()
  const catalog = new Map(w.list().map((e) => [e.path, e]))
  for (const p of Object.values(pending)) {
    if (p.path === custom || candidates.includes(p.path))
      blocked.add('請先儲存或處理復原中的文件 · ' + p.path)
  }
  for (const path of candidates) {
    const entry = catalog.get(path)
    if (!entry) {
      blocked.add('文件未納入索引，請先重新整理並檢查大小 · ' + path)
      continue
    }
    const { raw, version } = w.open(path)
    snapshot.push([path, version])
    report.scanned++
    if (!raw.includes(':::') && entry.kind !== 'data') continue
    const lines: Change[] = []
    const used = new Map<string, number[]>()
    function migrate(body: string, start: number, yaml = false) {
      const original = before(body)
      const rows = body.split(/(\r\n?|\n)/)
      for (const { rule, command, index, marker, info } of original) {
        const { id } = rule
        const line = start + (yaml ? 0 : index)
        if (!used.has(id)) used.set(id, [])
        used.get(id)!.push(line)
        const m = fresh.get(id)
        if (!m) {
          blocked.add('「' + rule.name + '」仍在使用，無法移除 · ' + path + ' · 第 ' + line + ' 行')
          continue
        }
        if (command === m.command || (command !== rule.command && m.aliases.includes(command))) continue
        if (yaml) {
          if (!m.aliases.includes(command))
            blocked.add('請先編輯網站資料或保留舊指令為別名 · ' + path + ' · 第 ' + line + ' 行')
          continue
        }
        const row = rows[2 * index]
        if (!row?.endsWith(marker + info)) throw Error('無法定位區塊')
        const pos = row.length - info.trimStart().length
        rows[2 * index] = row.slice(0, pos) + m.command + row.slice(pos + command.length)
        lines.push({ line, from: command, to: m.command })
      }
      const rewritten = rows.join('')
      // Reject accidental activation of e.g. a hitherto literal "::: rmk".
      // Cross-check identity as well so simultaneous command swaps are safe.
      const prior = new Map(original.map((t) => [t.index, t.rule.id]))
      for (const token of after(rewritten)) {
        if (prior.get(token.index) !== token.rule.id)
          blocked.add(
            '新指令將改變原有文字的解析 · ' +
              path +
              ' · 第 ' +
              (start + (yaml ? 0 : token.index)) +
              ' 行',
          )
        else prior.delete(token.index)
      }
      if ([...prior.values()].some((id) => fresh.has(id)))
        blocked.add('修改後無法對應原有區塊，請先檢查 · ' + path)
      return rewritten
    }

    try {
      if (entry.kind === 'data') {
        for (const { text, line } of descriptions(raw)) migrate(text, line, true)
      } else {
        const { header, body } = split(raw)
        const text = migrate(body, header.split('\n').length)
        if (lines.length) {
          patches.push({ path, version, raw: header + text })
          report.changes.push({ path, lines })
        }
      }
    } catch {
      blocked.add('無法完整掃描，請檢查文件格式 · ' + path)
    }
    for (const [id, refs] of used) report.usage.push({ id, path, lines: refs })
  }
  report.blockers = [...blocked]
  report.token = hash(JSON.stringify([w.root, source.version, input.raw, snapshot, report]))
  return { patches, report }
}

export function moduleScan(w: Workspace, input: Request): Report {
  return plan(w, input).report
}

export function moduleApply(w: Workspace, input: Request & { token: string }) {
  const { patches, report } = plan(w, input)
  if (report.blockers.length) throw Error(report.blockers[0])
  if (report.token !== input.token) throw Error('原稿或設定已變更，請重新掃描')
  // Save through the normal validated, journalled transaction. Each dirty
  // article receives the same timestamp; undo restores the original bytes.
  return w.save(patches)
}
