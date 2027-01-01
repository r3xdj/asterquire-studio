import { Worker } from 'node:worker_threads'
import { hitLimit, type Match, type SearchOptions } from '../shared/site-search'

type Document = { raw: string; bodyStart: number }
type Reply = { hits: Match[]; error?: string }

// The packaged app has one main bundle. Keep this function self-contained:
// only its static implementation goes into worker source. All text is cloned data.
function matcher() {
  const { parentPort: port, workerData } = require('node:worker_threads') as Pick<
    typeof import('node:worker_threads'),
    'parentPort' | 'workerData'
  >
  const { query, regex, exact, replacement }: SearchOptions = workerData.options
  let pattern: RegExp
  try {
    pattern = new RegExp(
      regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      exact ? 'gu' : 'giu',
    )
  } catch {
    port!.postMessage({ error: 'PATTERN' })
    return
  }
  function expand(m: RegExpMatchArray) {
    if (!regex) return replacement!
    // No prefix/suffix expansions: one occurrence cannot copy the rest of a line.
    return replacement!.replace(/\$(\$|&|[1-9]\d?|<[^>]+>)/g, (whole, key: string) => {
      if (key === '$') return '$'
      if (key === '&') return m[0]
      if (key.startsWith('<')) {
        const name = key.slice(1, -1)
        return m.groups && Object.hasOwn(m.groups, name) ? (m.groups[name] ?? '') : whole
      }
      return Number(key) < m.length ? (m[Number(key)] ?? '') : whole
    })
  }
  let remaining: number = workerData.limit + 1
  port!.on('message', ({ raw, bodyStart }: Document) => {
    const hits: Match[] = []
    const lines = raw.split('\n')
    let offset = 0
    for (let i = 0; i < lines.length && remaining; i++) {
      const line = lines[i].replace(/\r$/, '')
      const long = line.length > 1000
      for (const m of line.matchAll(pattern)) {
        const start = m.index!
        if (!m[0].length) {
          port!.postMessage({ error: 'EMPTY' })
          return
        }
        const end = start + m[0].length
        const insert = replacement === null || long ? undefined : expand(m)
        if (insert && insert.length > 4096) {
          port!.postMessage({ error: 'LARGE' })
          return
        }
        const context: Match['context'] = []
        for (const step of [-1, 1]) {
          for (let d = 1, n = 0; d <= 6 && n < 2; d++) {
            const j = i + d * step
            if (j < 0 || j >= lines.length || i < bodyStart !== j < bodyStart) break
            const fragment = lines[j].trim()
            if (!fragment || fragment === '---') continue
            const item = {
              line: j + 1,
              text:
                fragment.length <= 160
                  ? fragment
                  : step < 0
                    ? '…' + fragment.slice(-159)
                    : fragment.slice(0, 159) + '…',
            }
            if (step < 0) context.unshift(item)
            else context.push(item)
            n++
          }
        }
        hits.push({
          line: i + 1,
          column: start + 1,
          offset: offset + start,
          context,
          text: m[0].length > 1000 ? m[0].slice(0, 999) + '…' : m[0],
          before: long && start > 130 ? '…' + line.slice(start - 130, start) : line.slice(0, start),
          after: long && line.length - end > 130 ? line.slice(end, end + 130) + '…' : line.slice(end),
          insert,
        })
        if (!--remaining) break
      }
      offset += lines[i].length + 1
    }
    port!.postMessage({ hits })
  })
  port!.postMessage({ hits: [] })
}

export function scanLines(
  options: SearchOptions,
  docs: Iterable<Document & { path: string }>,
  signal: AbortSignal,
  timeout = 4000,
) {
  return new Promise<(Match & { path: string })[]>((resolve, reject) => {
    const worker = new Worker('(' + matcher.toString() + ')()', {
      eval: true,
      workerData: { options, limit: hitLimit },
      resourceLimits: { maxOldGenerationSizeMb: 128, stackSizeMb: 4 },
    })
    const rows: (Match & { path: string })[] = []
    const iterator = docs[Symbol.iterator]()
    let path = '',
      done = false
    const timer = setTimeout(() => finish('TIMEOUT'), timeout)
    const abort = () => finish('CANCELLED')
    function finish(error?: string) {
      if (done) return
      done = true
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      void worker.terminate()
      if (error) reject(Error('SEARCH_' + error))
      else resolve(rows)
    }
    worker.on('error', () => finish('LIMIT'))
    worker.on('exit', () => finish('LIMIT'))
    worker.on('message', ({ hits, error }: Reply) => {
      if (done) return
      if (error) return finish(error)
      for (const hit of hits) rows.push({ ...hit, path })
      if (rows.length > hitLimit) return finish()
      try {
        const next = iterator.next()
        if (next.done) return finish()
        path = next.value.path
        worker.postMessage(next.value)
      } catch {
        finish('STALE')
      }
    })
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
  })
}
