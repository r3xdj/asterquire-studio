import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { z } from 'zod'
import { activeApp } from './app-session'

const execute = promisify(execFile)
const sha = z.string().regex(/^[a-f0-9]{40}$/)
const tip = z.object({ object: z.object({ sha }) })
const check = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  head_sha: sha,
  status: z.string(),
  conclusion: z.string().nullish(),
  html_url: z.string().nullish(),
})
const workflows = z.object({
  workflow_runs: z.array(
    check.extend({
      workflow_id: z.number().int(),
      head_branch: z.string().nullable(),
      run_number: z.number().int(),
    }),
  ),
})
const reports = z.object({
  total_count: z.number().int().nonnegative().optional(),
  check_runs: z.array(
    check.extend({
      app: z.object({ slug: z.string().optional() }).nullish(),
      details_url: z.string().nullish(),
    }),
  ),
})
export type Run = { id: number; name: string; status: string; details?: string }
export type Monitor = {
  appMode?: boolean
  sha: string
  repo: string
  time: number
  actions: Run[] | null
  pages: Run[] | null
}
export type Get = (endpoint: string, signal?: AbortSignal) => Promise<unknown>

export async function github(endpoint: string, signal?: AbortSignal) {
  const reply = await execute('gh', ['api', '--method', 'GET', '--hostname', 'github.com', endpoint], {
    signal,
    timeout: 12000,
    windowsHide: true,
    maxBuffer: 8e6,
    env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' },
  })
  return JSON.parse(reply.stdout) as unknown
}

function pagesDetails(raw?: string | null) {
  if (!raw) return
  try {
    const url = new URL(raw)
    if (
      url.origin === 'https://dash.cloudflare.com' &&
      !url.username &&
      !url.password &&
      /^\/[0-9a-f]{32}\/pages\/view\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?$/i.test(url.pathname)
    )
      return url.origin + url.pathname
  } catch {
    /* A check with no dashboard can still link to the GitHub report. */
  }
}

function pagesDeployment(name: string, details?: string | null) {
  if (/^Cloudflare Pages$/i.test(name)) return true
  const project = /^Cloudflare Pages\s*[:–—-]\s*([a-z0-9-]+)$/i.exec(name)?.[1]
  return !!project && pagesDetails(details)?.split('/')[6] === project
}

export class MainChanged extends Error {}

export async function monitorMain(repo: string, request: Get = github, expected?: string): Promise<Monitor> {
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /\/\.{1,2}$/.test(repo)) throw Error('請先確認 GitHub 遠端名稱')
  const app = activeApp()
  if (expected && app) throw Error('GitHub 登入方式或帳號已變更，請重新核對。')
  // The minimal GitHub App can read refs but cannot read Actions or Checks.
  // "Unknown" and "no runs" are different states. Never switch accounts via gh.
  if (app) {
    const { login, userId } = app
    const ref = await Promise.resolve()
      .then(() => app.api('/repos/' + repo + '/git/ref/heads/main'))
      .catch(() => null)
    if (activeApp() !== app || app.userId !== userId || app.login !== login)
      throw Error('GitHub 登入方式或帳號已變更，請重新核對。')
    const result = tip.safeParse(ref)
    if (!result.success) throw Error('未知，請確認網路與 GitHub App 讀取 main 的權限')
    return {
      appMode: true,
      sha: result.data.object.sha,
      repo,
      time: Date.now(),
      actions: null,
      pages: null,
    }
  }
  const get = async (route: string) => {
    if (activeApp()) throw Error('GitHub 登入方式或帳號已變更，請重新核對。')
    try {
      return await request('repos/' + repo + '/' + route)
    } catch {
      return null
    }
  }
  async function current() {
    const result = tip.safeParse(await get('git/ref/heads/main'))
    if (!result.success) throw Error('未知，請確認網路、gh 登入及讀取 main 的權限')
    return result.data.object.sha
  }
  const head = await current()
  if (expected && head !== expected) throw new MainChanged()
  const [actions, checks] = await Promise.all([
    get('actions/runs?head_sha=' + head + '&branch=main&per_page=100'),
    get('commits/' + head + '/check-runs?filter=latest&per_page=100'),
  ])
  if ((await current()) !== head) throw new MainChanged('查詢時遠端 main 已更新，請重新查詢')
  if (activeApp()) throw Error('GitHub 登入方式或帳號已變更，請重新核對。')
  const a = workflows.safeParse(actions),
    p = reports.safeParse(checks)
  const status = (r: z.infer<typeof check>) => {
    if (r.status === 'completed') return r.conclusion || 'unknown'
    return ['queued', 'in_progress', 'waiting', 'pending', 'requested'].includes(r.status)
      ? r.status
      : 'unknown'
  }
  const latest = new Map<number, z.infer<typeof workflows>['workflow_runs'][number]>()
  if (a.success)
    for (const r of a.data.workflow_runs) {
      if (r.head_sha !== head || r.head_branch !== 'main') continue
      if ((latest.get(r.workflow_id)?.run_number ?? -1) < r.run_number) latest.set(r.workflow_id, r)
    }
  const origin = 'https://github.com/' + repo
  return {
    repo,
    sha: head,
    time: Date.now(),
    actions: a.success
      ? [...latest.values()].map((r) => ({
          id: r.id,
          name: r.name,
          status: status(r),
          details: origin + '/actions/runs/' + r.id,
        }))
      : null,
    // A partial list cannot establish that all Pages projects finished.
    pages: p.success && (!expected || (p.data.total_count ?? 0) <= p.data.check_runs.length)
      ? p.data.check_runs
          .filter(
            (r) =>
              r.head_sha === head &&
              r.app?.slug === 'cloudflare-workers-and-pages' &&
              (expected ? pagesDeployment(r.name, r.details_url) : /pages/i.test(r.name)),
          )
          .map((r) => ({
            id: r.id,
            name: r.name,
            status: status(r),
            details: pagesDetails(r.details_url) ?? origin + '/runs/' + r.id,
          }))
      : null,
  }
}

// A renderer can only request a report returned by its current workspace.
// No caller-provided URL is ever passed to the OS.
export function reportURL(
  report: Monitor | undefined,
  selection: { sha: string; source: 'actions' | 'pages'; id: number },
) {
  const url =
    report?.sha === selection.sha &&
    report[selection.source]?.find((row) => row.id === selection.id)?.details
  if (!url) throw Error('結果已過期，請重新查詢')
  return url
}
