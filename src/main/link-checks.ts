import { localOrigin } from '../shared/site-origin'
import { request } from 'node:https'
import { endpoint, publicName } from './public-endpoint'
import { randomUUID, createHash } from 'node:crypto'
import { locked, type Entry } from '../shared/model'
const session = randomUUID()

type Verdict = 'ok' | 'broken' | 'check' | 'skip'
export type Result = { state: Verdict; message: string }
type Source = { path: string; line: number }
export type Target = {
  id: string
  host: string
  image: boolean
  private: boolean
  uses: Source[]
  reason: string
  query: boolean
}
function skip(url: URL) {
  if (url.protocol !== 'https:') return '僅檢查 HTTPS'
  if (!publicName(url)) return '略過非公開位址、帳密或特殊連接埠'
  if (url.href.length > 4096) return '網址過長'
  if (
    [...url.searchParams.keys()].some((key) =>
      /token|key|pass|auth|cookie|sign|secret|session|credential|private|^code$|^sig$/i.test(key),
    ) ||
    /\/(?:logout|signout|unsubscribe|reset|verify|delete|remove|revoke|confirm)(?:\/|$)/i.test(
      url.pathname,
    )
  )
    return '可能含有憑證或操作指令'
  return ''
}
export function classify(status: number, type: string, image: boolean, size?: string): Result {
  const code = 'HTTP ' + status
  if ([404, 410].includes(status)) return { state: 'broken', message: code + ' · 已移除或找不到' }
  if (status >= 300 && status < 400) return { state: 'check', message: code + ' · 轉址，未跟隨' }
  if ([405, 501].includes(status)) return { state: 'check', message: code + ' · 不接受 HEAD' }
  if ([401, 403, 429].includes(status)) return { state: 'check', message: code + ' · 權限或流量限制' }
  if (status < 200 || status >= 300) return { state: 'check', message: code + ' · 需確認' }
  if (image && (!/^image\//i.test(type) || size === '0' || status === 204))
    return { state: 'check', message: code + ' · 未確認為圖片' }
  return { state: 'ok', message: code + (image ? ' · 圖片標頭' : ' · 有回應') }
}
// Keep the check separate from user-triggered imports. No GET, redirect or body reader.
async function head(url: URL, image: boolean, signal: AbortSignal): Promise<Result> {
  const options = await endpoint(url, signal)
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        ...options,
        method: 'HEAD',
        maxHeaderSize: 16384,
        headers: { 'User-Agent': 'Asterquire-Studio/1.0', Connection: 'close' },
      },
      (res) => {
        const result = classify(
          res.statusCode || 0,
          res.headers['content-type'] || '',
          image,
          res.headers['content-length'],
        )
        res.destroy()
        resolve(result)
      },
    )
    req.once('error', reject)
    req.end()
  })
}
export class LinkChecks {
  constructor(private site = localOrigin) {}
  private rows = new Map<string, { target: Target; url: URL }>()
  private ids = new Map<string, string>()
  private pending = new Map<string, AbortController>()
  private closed = false
  add(e: Entry, line: number, href: string, image = false) {
    if (
      e.unpublished ||
      e.kind === 'draft' ||
      e.kind === 'work' ||
      !/^(?:https?:)?\/\//i.test(href)
    )
      return
    let url: URL
    try {
      url = new URL(href, this.site)
    } catch {
      return
    }
    if (url.origin === this.site) return
    url.hash = ''
    const key = JSON.stringify([url.href, image, locked(e.kind)])
    let id = this.ids.get(key)
    if (!id) {
      id = createHash('sha256')
        .update(session + key)
        .digest('hex')
      this.ids.set(key, id)
      this.rows.set(id, {
        url,
        target: {
          id,
          host: url.hostname,
          image,
          private: locked(e.kind),
          uses: [],
          reason: skip(url),
          query: !!url.search,
        },
      })
    }
    const uses = this.rows.get(id)!.target.uses
    if (!uses.some((v) => v.path === e.path && v.line === line)) uses.push({ path: e.path, line })
  }
  list(privateNotes = false) {
    return Array.from(this.rows.values(), (v) => v.target).filter((t) => privateNotes || !t.private)
  }
  stop() {
    for (const controller of this.pending.values()) controller.abort()
  }
  close() {
    this.closed = true
    this.stop()
  }
  async check(id: string): Promise<Result> {
    const row = this.rows.get(id)
    if (this.closed || !row) throw Error('請重新執行發布前檢查')
    if (row.target.reason) return { state: 'skip', message: row.target.reason }
    if (this.pending.size >= 3 || this.pending.has(id)) throw Error('請稍後重試')
    const controller = new AbortController()
    this.pending.set(id, controller)
    const timeout = setTimeout(() => controller.abort(), 7500)
    try {
      return await head(row.url, row.target.image, controller.signal)
    } catch (e) {
      return {
        state: 'check',
        message: controller.signal.aborted
          ? '已取消或逾時'
          : (e as Error).message.startsWith('只支援公開')
            ? '拒絕非公開位址'
            : '網路、DNS 或憑證異常',
      }
    } finally {
      clearTimeout(timeout)
      this.pending.delete(id)
    }
  }
}
