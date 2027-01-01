import { randomUUID } from 'node:crypto'
import type { Input, Results } from '../shared/api'
import { pushReview } from './push-review'

type Site = { root: string }
type Approval = { head: string; fingerprint: string; token: string }
const stale = '待推送版本或權限已變更，請重新檢查引用。'

// The renderer never supplies the comparison baseline. Git checks the same
// access fingerprint (including origin/main) again before sending the exact SHA.
export class PushGate {
  private access = new WeakMap<Site, Results['gitAccess']>()
  private approvals = new WeakMap<Site, Approval>()

  constructor(private scan = pushReview) {}

  observe(site: Site, access: Results['gitAccess']) {
    this.access.set(site, access)
    if (this.approvals.get(site)?.fingerprint !== access.fingerprint) this.approvals.delete(site)
  }

  async review(
    site: Site,
    request: Input['pushReview'],
    current: () => boolean,
  ): Promise<Results['pushReview']> {
    this.approvals.delete(site)
    const access = this.access.get(site)
    const { head, expectedAccess: fingerprint } = request
    if (
      !access ||
      access.head !== head ||
      access.read !== 'ok' ||
      !access.same ||
      access.fingerprint !== fingerprint ||
      !current()
    )
      throw Error(stale)
    const report = await this.scan(site.root, head, access.tip, current)
    if (!current() || this.access.get(site)?.fingerprint !== fingerprint || report.head !== head)
      throw Error(stale)
    if (report.issues.some((i) => i.blocking && !i.existing)) return report
    const token = randomUUID()
    this.approvals.set(site, { head, fingerprint, token })
    return { ...report, approval: token }
  }

  consume(site: Site, head?: string, fingerprint?: string, token?: string) {
    const approved = this.approvals.get(site)
    this.approvals.delete(site)
    if (
      !approved ||
      approved.head !== head ||
      approved.fingerprint !== fingerprint ||
      approved.token !== token
    )
      throw Error(stale)
  }
}
