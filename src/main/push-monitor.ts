import { activeApp } from './app-session'
import { github, MainChanged, monitorMain, type Get, type Monitor } from './deployment'
import { githubName, type Access } from './git-access'
import { publicName } from './public-endpoint'

export type PushTarget = Pick<Access, 'remote' | 'head' | 'account' | 'appMode' | 'gh'>
export type PushReport = Monitor & {
  state: 'waiting' | 'deployed' | 'failed' | 'unavailable' | 'app' | 'moved' | 'expired'
  site?: string
}

export function publicSite(origin: string, base = '/') {
  if (typeof base !== 'string' || !URL.canParse(origin) || !/^\/(?:[\w-]+\/)*$/.test(base)) return
  const url = new URL(origin)
  if (!publicName(url) || url.origin !== origin || /(^|\.)example\.(com|net|org)$/.test(url.hostname))
    return
  return origin + base
}

// Actions may build, lint, or test. Only completed provider checks count as a deployment.
export function outcome(report: Monitor): PushReport['state'] {
  const pages = report.pages
  if (!pages) return 'unavailable'
  if (
    pages.some((r) =>
      ['cancelled', 'failure', 'timed_out', 'action_required', 'startup_failure'].includes(r.status),
    )
  )
    return 'failed'
  if (pages.length && pages.every((r) => r.status === 'success')) return 'deployed'
  if (pages.some((r) => ['skipped', 'stale', 'neutral', 'unknown'].includes(r.status)))
    return 'unavailable'
  return 'waiting'
}

export function pushURL(
  report: PushReport | undefined,
  selection: { repo: string; sha: string; source: 'commit' | 'site' },
) {
  if (report && report.repo === selection.repo && report.sha === selection.sha) {
    if (selection.source === 'commit')
      return 'https://github.com/' + report.repo + '/commit/' + report.sha
    if (report.state === 'deployed' && report.site) return report.site
  }
  throw Error('結果已過期，請重新查詢')
}

// One owner per workspace. No network request is initiated by rendering or reading a snapshot.
export class PushMonitor {
  private controller?: AbortController
  private timer?: ReturnType<typeof setTimeout>
  private deadline?: ReturnType<typeof setTimeout>
  report?: PushReport

  constructor(
    private readonly changed: () => void,
    private readonly request: Get = github,
  ) {}

  stop() {
    this.cancel()
    this.report = undefined
  }

  private cancel() {
    clearTimeout(this.timer)
    clearTimeout(this.deadline)
    this.controller?.abort()
    this.controller = undefined
  }

  start(target: PushTarget, current: () => boolean, site?: string) {
    this.stop()
    const { head: sha, account, appMode } = target
    const repo = githubName(target.remote)
    if (!repo || !/^[a-f0-9]{40}$/.test(sha)) return this.changed()
    const initial: PushReport = {
      repo,
      sha,
      appMode,
      actions: null,
      pages: null,
      time: Date.now(),
      state: 'waiting',
    }
    this.controller = new AbortController()
    const { signal } = this.controller
    const publish = (state: PushReport['state'], report: Monitor = initial) => {
      if (signal.aborted) return
      if (state !== 'waiting') this.cancel()
      this.report = { ...report, state, site: state === 'deployed' ? site : undefined }
      this.changed()
    }
    // The minimal App cannot read Actions or Checks. Never fall back to another login.
    if (appMode) return publish('app')
    if (!account || target.gh !== 'verified' || activeApp()) return publish('unavailable')
    let attempts = 0
    const guard = () => {
      signal.throwIfAborted()
      if (activeApp()) throw Error()
    }
    const get: Get = async (route) => {
      guard()
      const data = await this.request(route, signal)
      guard()
      return data
    }
    const poll = async () => {
      try {
        if (!current()) return publish('unavailable')
        const identity = (await get('user')) as { login?: string }
        if (identity?.login !== account) return publish('unavailable')
        const report = await monitorMain(repo, get, sha)
        guard()
        if (!current()) return publish('unavailable')
        const state = outcome(report)
        if (state !== 'waiting') return publish(state, report)
        if (++attempts >= 6) return publish('expired', report)
        publish('waiting', report)
        this.timer = setTimeout(poll, 15_000)
      } catch (error) {
        publish(error instanceof MainChanged ? 'moved' : 'unavailable')
      }
    }
    publish('waiting')
    this.deadline = setTimeout(() => publish('expired', this.report), 90_000)
    void poll()
  }
}
