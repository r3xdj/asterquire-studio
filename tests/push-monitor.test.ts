import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setImmediate as flush } from 'node:timers/promises'
import { BlogGit } from '../src/main/git'
import { inspectAccess } from '../src/main/git-access'
import { real } from '../src/main/store'
import { PushMonitor, publicSite, pushURL, type PushTarget } from '../src/main/push-monitor'
import { monitorMain, type Get } from '../src/main/deployment'
const { localTools } = require('./local-tools.cjs')

test('only confirmed updates start tracking, with the approved commit even if local main advances', async (t) => {
  const root = real(fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'aq-push-')))
  const saved = process.env
  t.after(() => {
    process.env = saved
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 })
  })
  process.env = localTools(root)
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: root,
      env: process.env,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 12000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  const remote = path.join(root, 'remote')
  const work = path.join(root, 'work')
  git('init', '--bare', '--template=', '-b', 'main', remote)
  git('init', '--template=', '-b', 'main', work)
  git('-C', work, 'remote', 'add', 'origin', remote)
  const advance = () => git('-C', work, 'commit', '--allow-empty', '-m', 'test')
  advance()
  const heads: string[] = []
  const client = new BlogGit(real(work), undefined, undefined, undefined, (target) => {
    heads.push(target.head)
    if (heads.length === 2) advance()
  })
  const approval = async () => {
    const access = await inspectAccess(work)
    return {
      operation: 'push' as const,
      expectedHead: access.head,
      expectedRemote: access.remote,
      expectedAccess: access.fingerprint,
    }
  }
  const first = await approval()
  await assert.rejects(client.act({ ...first, expectedAccess: '' }))
  assert.deepEqual(heads, [])
  assert.equal((await client.act(first)).pushed, 'updated')
  assert.equal((await client.act(await approval())).pushed, 'unchanged')
  assert.deepEqual(heads, [first.expectedHead])
  advance()
  const next = await approval()
  const result = await client.act(next)
  assert.notEqual(result.head, next.expectedHead)
  assert.equal(git('-C', remote, 'rev-parse', 'HEAD'), next.expectedHead)
  assert.deepEqual(heads, [first.expectedHead, next.expectedHead])
})

const head = 'a'.repeat(40)
const other = 'b'.repeat(40)
const repo = 'owner/site'
const target: PushTarget = {
  remote: 'git@github.com:' + repo + '.git',
  head,
  account: 'owner',
  appMode: false,
  gh: 'verified',
}
const commit = { repo, sha: head, source: 'commit' as const }
const site = { ...commit, source: 'site' as const }
const url = 'https://owner.github.io/site/'
const check = {
  id: 1,
  name: 'Cloudflare Pages',
  head_sha: head,
  status: 'completed',
  conclusion: 'success',
  app: { slug: 'cloudflare-workers-and-pages' },
}
const run = { ...check, name: 'Build', workflow_id: 12, head_branch: 'main', run_number: 3 }
function mock(rows: unknown[], calls: string[] = []): Get {
  return async (path) => {
    calls.push(path)
    if (path === 'user') return { login: target.account }
    if (path === 'repos/' + repo + '/git/ref/heads/main') return { object: { sha: head } }
    if (path === 'repos/' + repo + '/actions/runs?head_sha=' + head + '&branch=main&per_page=100')
      return {
        workflow_runs: [
          run,
          { ...run, head_sha: other, run_number: 5 },
          { ...run, head_branch: 'other', run_number: 6 },
        ],
      }
    if (path === 'repos/' + repo + '/commits/' + head + '/check-runs?filter=latest&per_page=100')
      return { check_runs: rows }
    throw Error()
  }
}
const current = () => true
function start(get: Get, input = target) {
  const monitor = new PushMonitor(() => {}, get)
  monitor.start(input, current, url)
  return monitor
}

test('a green build, other SHA, unrelated app, partial checks and incomplete runs cannot prove deployment', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const rows: unknown[] = [
    { ...check, head_sha: other },
    { ...check, app: { slug: 'github-actions' } },
    { ...check, name: 'Pages build' },
    {
      ...check,
      name: 'Cloudflare Pages - Build',
      details_url: 'https://dash.cloudflare.com/' + '0'.repeat(32) + '/pages/view/site/',
    },
  ]
  const calls: string[] = []
  const watch = start(mock(rows, calls))
  await flush()
  assert.equal(watch.report?.actions?.length, 1)
  assert.equal(watch.report?.actions?.[0].status, 'success')
  assert.deepEqual(watch.report?.pages, [])
  assert.equal(watch.report?.state, 'waiting')
  assert.throws(() => pushURL(watch.report, site))
  assert.equal(calls.length, 5)
  t.mock.timers.tick(14999)
  await flush()
  assert.equal(calls.length, 5)
  rows.push(check, { ...check, id: 2, status: 'in_progress' })
  t.mock.timers.tick(1)
  await flush()
  assert.equal(watch.report?.state, 'waiting')
  rows.pop()
  t.mock.timers.tick(15000)
  await flush()
  assert.equal(watch.report?.state, 'deployed')
  assert.equal(pushURL(watch.report, site), url)
  assert.throws(() => pushURL(watch.report, { ...site, sha: other }))
  assert.throws(() => pushURL(watch.report, { ...commit, repo: 'other/site' }))
  t.mock.timers.tick(100000)
  assert.equal(calls.length, 15)
  const truncated = start(async (path) =>
    path.includes('/check-runs') ? { total_count: 101, check_runs: [check] } : mock([])(path),
  )
  await flush()
  assert.equal(truncated.report?.state, 'unavailable')
  const malformed = start(mock([{ ...check, status: 'success' }]))
  await flush()
  assert.equal(malformed.report?.state, 'unavailable')
  const named = start(
    mock([
      {
        ...check,
        name: 'Cloudflare Pages – site',
        details_url: 'https://dash.cloudflare.com/' + '0'.repeat(32) + '/pages/view/site/',
      },
    ]),
  )
  await flush()
  assert.equal(named.report?.state, 'deployed')
})

test('a new main before or during the query stops tracking instead of changing the target', async () => {
  for (const change of [1, 2]) {
    let refs = 0
    const watch = start(async (path) =>
      path.endsWith('heads/main') && ++refs === change
        ? { object: { sha: other } }
        : mock([check])(path),
    )
    await flush()
    assert.equal(watch.report?.state, 'moved')
    assert.equal(watch.report?.sha, head)
    assert.equal(watch.report?.site, undefined)
    assert.equal(pushURL(watch.report, commit), 'https://github.com/' + repo + '/commit/' + head)
  }
})

test('minimal App, mismatched account and denied checks never fall back or claim success', async () => {
  const calls: string[] = []
  const app = start(mock([check], calls), { ...target, appMode: true })
  assert.equal(app.report?.state, 'app')
  assert.equal(calls.length, 0)
  assert.equal(pushURL(app.report, commit), 'https://github.com/' + repo + '/commit/' + head)
  const changed = start(async (path) => {
    calls.push(path)
    return { login: 'other' }
  })
  await flush()
  assert.equal(changed.report?.state, 'unavailable')
  assert.deepEqual(calls, ['user'])
  const denied = start(async (path) => {
    if (path.includes('check-runs')) throw Error('private transport error')
    return mock([])(path)
  })
  await flush()
  assert.equal(denied.report?.state, 'unavailable')
  assert.ok(!JSON.stringify(denied.report).includes('private transport error'))
  assert.throws(() => pushURL(denied.report, site))
  const failed = start(mock([check, { ...check, id: 2, conclusion: 'failure' }]))
  await flush()
  assert.equal(failed.report?.state, 'failed')
  assert.throws(() => pushURL(failed.report, site))
})

test('six attempts maximum, hard deadline, switch and replacement discard late replies', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls: string[] = []
  const waiting = start(mock([], calls))
  await flush()
  for (let i = 0; i < 8; i++) {
    t.mock.timers.tick(15000)
    await flush()
  }
  assert.equal(calls.length, 30)
  assert.equal(waiting.report?.state, 'expired')
  for (const reason of ['switch', 'replace', 'deadline']) {
    let resolve!: (value: unknown) => void
    const pending = new Promise<unknown>((done) => {
      resolve = done
    })
    let signal: AbortSignal | undefined
    const track = start(async (path, s) => {
      if (path.includes('check-runs')) {
        signal = s
        return pending
      }
      return mock([])(path)
    })
    await flush()
    if (reason === 'switch') track.stop()
    else if (reason === 'replace') track.start({ ...target, head: other, appMode: true }, current)
    else t.mock.timers.tick(90000)
    assert.ok(signal?.aborted)
    resolve({ check_runs: [check] })
    await flush()
    assert.equal(
      track.report?.state,
      reason === 'switch' ? undefined : reason === 'replace' ? 'app' : 'expired',
    )
    assert.throws(() => pushURL(track.report, site))
  }
})

test('web destinations use the validated GitHub name and a public site with its configured base', async () => {
  assert.equal(publicSite('https://owner.github.io', '/site/'), url)
  for (const origin of [
    'https://site.invalid',
    'https://example.org',
    'http://localhost',
    'https://127.0.0.1',
    'https://owner.github.io?x=1',
    'https://owner.github.io:444',
  ])
    assert.equal(publicSite(origin), undefined)
  for (const base of ['//external/', '/../', '/site/?x', '/site/#fragment'])
    assert.equal(publicSite('https://owner.github.io', base), undefined)
  const calls: string[] = []
  const watch = start(mock([], calls), { ...target, remote: 'https://example.org/owner/site' })
  assert.equal(watch.report, undefined)
  await assert.rejects(monitorMain('owner/..', mock([], calls)))
  assert.equal(calls.length, 0)
})
