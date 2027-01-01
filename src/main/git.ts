import { activeApp, appTransport, appDenied } from './app-session'
import { mergeStickies, stickyValue } from '../shared/sticky-merge'
import {
  deviceScope,
  downloadProblem,
  localOrigin,
  requireScope,
  requireDownload,
  unverified,
  scopeChanged,
  scopeReport,
  saveScope,
  selectionStamp,
} from './source-sync'
import { checkProtectedTree, sensitiveHistory, checkGroup, classifySelection } from './sensitive-files'
import { gitEnvironment } from './git-env'
import {
  displayRemote,
  githubName,
  inspectAccess,
  readFailure,
  requirePushAccess,
  type Access,
  type GhHelper,
} from './git-access'
import { commitIdentity, unavailable } from './startup'
import { monitorMain } from './deployment'
import type { PushTarget } from './push-monitor'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import fs from 'node:fs'
import type { Input, GitInfo, GuidedReview, ReviewReason, RemoteReview, Results } from '../shared/api'
import { privateDiff } from '../shared/model'
import { inside, real, hash, version, type Store } from './store'
const run = promisify(execFile)
class OversizedGitOutput extends Error {}
class ReviewBlocked extends Error {
  constructor(readonly reason: ReviewReason) {
    super(scopeChanged)
  }
}
function reviewBranch(state: GitInfo) {
  if (state.rebasing || state.inProgress) throw new ReviewBlocked('operation')
  if (state.branch !== 'main' || !state.head) throw new ReviewBlocked('branch')
  if (!githubName(state.remote) && !localOrigin(state.remote)) throw new ReviewBlocked('remote')
  return state.head
}
export async function tool(name: 'node' | 'npm' | 'gh' | 'git') {
  try {
    const [exe, args] =
      name === 'npm' && process.platform === 'win32'
        ? (['cmd.exe', ['/d', '/c', 'npm.cmd --version']] as const)
        : [name, ['--version']]
    return (await run(exe, args, { windowsHide: true, timeout: 4000 })).stdout.trim().split(/\r?\n/)[0]
  } catch {
    return '未找到'
  }
}
function commitSummaries(log: string) {
  const lines = log.split('\0')
  const commits = []
  for (let i = 0; i + 1 < lines.length; i += 2)
    commits.push({ id: lines[i], title: lines[i + 1].slice(0, 180) })
  return commits
}
export class BlogGit {
  constructor(
    readonly root: string,
    private readonly store?: Store,
    private readonly inspect = inspectAccess,
    private readonly helper?: GhHelper,
    private readonly onPush?: (target: PushTarget) => void,
  ) {}
  private async run(
    args: string[],
    mode?: 'probe' | 'preview',
    review?: { target: string; verify: () => void },
  ) {
    const app = activeApp()
    const network = ['fetch', 'ls-remote', 'push'].includes(args[0])
    const request = !network
      ? undefined
      : app
        ? await appTransport(this.root, args)
        : await this.helper?.prepare(this.root, args)
    const pushReport = args[0] === 'push' && args[1] === '--porcelain'
    // An App token refresh can outlive the review or the device's download grant.
    review?.verify()
    try {
      return (
        await run(
          'git',
          [
            '--no-pager',
            ...(args.includes('--') ? ['--literal-pathspecs'] : []),
            '-c',
            'core.quotepath=false',
            '-c',
            'core.fsmonitor=false',
            // Preview and startup must not prompt to unlock the desktop keyring.
            ...(mode ? ['-c', 'credential.interactive=false'] : []),
            ...(request?.args ?? args),
          ],
          {
            cwd: this.root,
            windowsHide: true,
            maxBuffer: 4e6,
            timeout: mode === 'probe' ? 10000 : 90000,
            env: {
              ...(request?.env ?? gitEnvironment()),
              GIT_EDITOR: 'true',
              // Partial clones must not download missing objects while checking consent.
              GIT_NO_LAZY_FETCH: '1',
              // Parse push --porcelain and preview transport diagnostics in the C locale.
              ...((pushReport || mode === 'preview') && { LC_ALL: 'C' }),
              ...(mode && {
                GIT_ASKPASS: '',
                SSH_ASKPASS_REQUIRE: 'never',
                GCM_INTERACTIVE: 'never',
              }),
            },
          },
        )
      ).stdout
    } catch (e) {
      const err = e as { stderr?: string; code?: number | string; stdout?: string }
      if (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw new OversizedGitOutput('Git 輸出過大')
      if (mode === 'preview' && args[0] === 'merge-base' && err.code === 1)
        throw new ReviewBlocked('diverged')
      if (mode === 'preview' && args[0] === 'fetch') {
        const failure = readFailure(
          e,
          !app && !!review && !!githubName(review.target) && /^https:\/\//i.test(review.target),
        )
        if (failure === 'network' || failure === 'timeout') throw new ReviewBlocked('offline')
        if (failure === 'https') throw new ReviewBlocked('https')
        if (
          /authentication failed|permission denied|access denied|\b(?:403|401)\b/i.test(
            err.stderr || '',
          )
        )
          throw new ReviewBlocked('access')
        if (/not our ref|unadvertised object/i.test(err.stderr || ''))
          throw new ReviewBlocked('changed')
        throw new ReviewBlocked('failed')
      }
      if (pushReport && /GH006|GH013|protected branch|pull request|ruleset/i.test(err.stderr || ''))
        throw Error('伺服器拒絕直接更新 main。請檢查分支規則，改用 PR 或先完成必要檢查。')
      if (
        pushReport &&
        /permission denied|authentication failed|access denied|not found|403|401/i.test(
          err.stderr || '',
        )
      )
        throw Error(app ? appDenied : 'Git 推送未獲授權。請檢查 SSH 金鑰、HTTPS 登入與倉庫寫入權限。')
      if (pushReport && unavailable(e))
        throw Error('推送中斷，請重新連線後檢查遠端 main，再決定是否重試。')
      if (
        pushReport &&
        /^!\t[^\t]*:refs\/heads\/main\t\[rejected\] \((?:fetch first|non-fast-forward)\)\r?$/m.test(
          err.stdout || '',
        )
      )
        throw Error('遠端 main 有新提交。請先查看遠端差異，整合變更後再重新推送。')
      // --no-index uses 1 to indicate an ordinary difference.
      if (args[0] === 'diff' && args[1] === '--no-index' && err.code === 1 && err.stdout)
        return err.stdout
      if (request) throw Error(app ? appDenied : scopeChanged)
      throw Error(
        'Git 作業失敗。' +
          (err.stderr || '請檢查 Git 及遠端連線').replace(/https?:\/\/\S+@/g, '').slice(0, 500),
      )
    }
  }
  // Read the actual remote tip, without fetching objects, updating origin/main
  // or holding the workspace write lock while the network is slow.
  async incoming() {
    const result = await this.remoteUpdate()
    if (!result) return null
    const { head, remote, dirty } = result
    return { head, remote, dirty }
  }
  private async remoteUpdate() {
    const state = await this.status()
    if (!state.remote || state.branch !== 'main' || state.rebasing || state.inProgress) return null
    const head = (await this.run(['rev-parse', '--verify', '--quiet', 'HEAD']).catch(() => '')).trim()
    if (!head) return null
    const line = await this.run(['ls-remote', '--refs', 'origin', 'refs/heads/main'], 'probe')
    const tip = /^([a-f0-9]{40}|[a-f0-9]{64})\s+refs\/heads\/main$/.exec(line.trim())?.[1]
    if (!tip || head === tip) return null
    return this.compareTip(head, state, tip)
  }
  private async compareTip(head: string, state: GitInfo, tip: string) {
    // If the tip is already in local history, this checkout is merely ahead.
    const known = await this.run(
      ['rev-parse', '--verify', '--quiet', tip + '^{commit}'],
      'probe',
    ).catch(() => '')
    if (known && (await this.run(['rev-list', '-1', head + '..' + tip], 'probe')).trim() === '')
      return null
    return { head, remote: state.remote, dirty: !!state.changes.length, tip, known: !!known }
  }
  async guidedReview(current = () => true): Promise<GuidedReview> {
    try {
      const state = await this.status()
      const head = reviewBranch(state)
      // inspectAccess only probes metadata. Never treat a failed probe as an
      // empty remote or ask for consent until the device binding is verified.
      const start = await this.inspect(this.root)
      const problem = downloadProblem(start, this.store)
      // No main branch to review: granting history access cannot fix that.
      if (!start.tip && (!problem || problem === 'history')) return { ok: false, reason: 'remote' }
      if (problem) return { ok: false, reason: problem }
      if (start.head !== head || start.remote !== state.remote) return { ok: false, reason: 'changed' }
      const update = await this.compareTip(head, state, start.tip)
      const review = update ? await this.compareReview(update, start, true, current) : null
      return { ok: true, review }
    } catch (error) {
      return { ok: false, reason: error instanceof ReviewBlocked ? error.reason : 'failed' }
    }
  }
  async review(current = () => true): Promise<RemoteReview | null> {
    const update = await this.remoteUpdate()
    if (!update) return null
    const start = await this.inspect(this.root)
    return this.compareReview(update, start, false, current)
  }
  private async compareReview(
    update: NonNullable<Awaited<ReturnType<BlogGit['compareTip']>>>,
    start: Access,
    guided: boolean,
    current: () => boolean,
  ): Promise<RemoteReview> {
    const { head, remote, dirty, tip, known } = update
    if (start.tip !== tip || start.remote !== remote || start.head !== head) throw Error(scopeChanged)
    const verify = (access: Access) => {
      if (!current()) throw new ReviewBlocked('changed')
      this.store?.assertSettled()
      if (!guided) return requireDownload(access, this.store)
      const problem = downloadProblem(access, this.store)
      if (problem) throw new ReviewBlocked(problem)
    }
    // Explicit review downloads only the missing objects. No destination ref,
    // tracking updates, tags or FETCH_HEAD until the user approves the pull.
    verify(start)
    if (!known) {
      // The repository can be reconfigured while GitHub checks are in flight.
      // Compare the raw, resolved origin (including any extra URLs) before fetch.
      const target = (await this.run(['remote', 'get-url', '--all', 'origin'], 'probe')).trim()
      if (target !== remote) throw new ReviewBlocked('changed')
      await this.run(
        [
          'fetch',
          '--no-tags',
          '--no-write-fetch-head',
          '--no-prune',
          '--no-recurse-submodules',
          '--no-auto-maintenance',
          '--refmap=',
          'origin',
          tip,
        ],
        'preview',
        { target, verify: () => verify(start) },
      )
    }
    const base = (await this.run(['merge-base', head, tip], 'preview')).trim()
    const range = head + '..' + tip
    const diff = ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '-z']
    const [total, log, names, stats] = await Promise.all([
      this.run(['rev-list', '--count', range]),
      this.run(['log', '--no-show-signature', '-20', '-z', '--format=%h%x00%s', range, '--']),
      this.run([...diff, '--name-status', base, tip, '--']),
      this.run([...diff, '--numstat', base, tip, '--']),
    ])
    const commits = commitSummaries(log)
    const fields = names.split('\0')
    const counts = stats.split('\0')
    const files = []
    for (let i = 0; i + 1 < fields.length; i += 2) {
      const file = fields[i + 1]
      const [a, b] = counts[i / 2].split('\t', 2)
      const hidden = privateDiff(file)
      files.push({
        path: file,
        status: fields[i],
        hidden,
        binary: a === '-',
        added: hidden ? 0 : Number(a) || 0,
        removed: hidden ? 0 : Number(b) || 0,
      })
    }
    const end = await this.inspect(this.root)
    verify(end)
    if (
      end.tip !== tip ||
      end.head !== head ||
      end.remote !== remote ||
      deviceScope(start).binding !== deviceScope(end).binding
    )
      throw new ReviewBlocked('changed')
    const latest = guided ? await this.status() : undefined
    if (latest && (reviewBranch(latest) !== head || latest.remote !== remote))
      throw new ReviewBlocked('changed')
    if (latest) verify(end)
    return {
      access: end.fingerprint,
      head,
      remote,
      dirty: dirty || !!latest?.changes.length,
      tip,
      base,
      count: Number(total),
      commits,
      files,
    }
  }
  async remotePatch(review: RemoteReview, file: string): Promise<Results['remotePatch']> {
    const change = review.files.find((f) => f.path === file)
    if (!change || privateDiff(file) || change.binary) throw Error('此檔案無法顯示文字差異')
    // A literal path also matches descendants if a file becomes a directory.
    // Never include child patches (which may be private) in its preview.
    if (review.files.some((f) => f.path.startsWith(file + '/'))) return { directory: true }
    if (change.added + change.removed > 4000) return { large: true }
    const patch = await this.run(
      [
        'diff',
        '--no-ext-diff',
        '--no-textconv',
        '--no-color',
        '--no-renames',
        '--unified=3',
        review.base,
        review.tip,
        '--',
        file,
      ],
      'preview',
    ).catch((error) => {
      if (error instanceof OversizedGitOutput) return null
      throw error
    })
    if (patch === null || patch.length > 500000 || patch.split('\n').length > 6000)
      return { large: true }
    return { patch }
  }
  private assertCleanBuffers() {
    this.store?.assertSettled()
    if (Object.keys(this.store?.load('buffers.json', {}) ?? {}).length)
      throw Error('請先處理未存稿與復原緩衝，再套用遠端變更。')
  }
  async sourceScope(arg: Input['sourceScope']): Promise<Results['sourceScope']> {
    const store = this.store
    if (!store) throw Error(scopeChanged)
    const state = await this.status()
    const access = await this.inspect(this.root)
    const report = await scopeReport(this.root, access, store)
    if (arg.action === 'review') return report
    if (arg.action === 'save') saveScope(store, access, report, arg.expected, arg.scope)
    else {
      if (
        report.fingerprint !== arg.expected ||
        state.branch !== 'main' ||
        state.inProgress ||
        state.rebasing ||
        new Set(arg.files).size !== arg.files.length ||
        arg.files.some(
          (name) =>
            !report.files.some((f) => f.path === name && f.ignored && !f.tracked && !f.committed),
        )
      )
        throw Error(scopeChanged)
      const flags = await classifySelection(this.root, arg.files)
      requireScope(access, flags, store)
      for (const f of arg.files) {
        if (
          !fs.lstatSync(inside(this.root, f)).isFile() ||
          /(^|\/)(?:\.env(?:\.|$)|node_modules\/|dist\/)/i.test(f)
        )
          throw Error(scopeChanged)
      }
      store.assertSettled()
      // Record only the user's paths without staging content or editing ignore rules.
      await this.run(['add', '--intent-to-add', '--force', '--', ...arg.files])
    }
    return scopeReport(this.root, access, store)
  }
  async commitScope(files: string[]): Promise<Results['commitScope']> {
    await checkGroup(this.root, files)
    const flags = await classifySelection(this.root, files)
    if (!flags.drafts && !flags.locked && !flags.stickyDrafts) return null
    const access = await this.inspect(this.root)
    requireScope(access, flags, this.store)
    if (!this.store) throw Error(scopeChanged)
    const report = await scopeReport(this.root, access, this.store)
    const untracked = report.files
      .filter((f) => files.includes(f.path) && !f.committed)
      .map((f) => f.path)
    return { ...flags, stamp: selectionStamp(this.root, files, report), untracked }
  }
  private async pushTarget(revision: string, approved: Awaited<ReturnType<typeof inspectAccess>>) {
    const history = await sensitiveHistory(this.root, revision)
    const outgoing = approved.tip
      ? await sensitiveHistory(this.root, approved.tip + '..' + revision)
      : history
    if (outgoing.locked) await checkProtectedTree(this.root, revision)
    const access = await this.inspect(this.root)
    if (!access.same || access.fingerprint !== approved.fingerprint) throw Error(scopeChanged)
    if (Object.values(history).some(Boolean) && !deviceScope(access, this.store).eligible)
      throw Error(unverified)
    requireScope(access, outgoing, this.store)
    this.store?.assertSettled()
  }
  private async guardIgnored(head: string, tip: string) {
    // Check both prefix directions (a directory may become a file and vice versa).
    const paths = (s: string) => s.split('\0').filter(Boolean)
    const normalize = (s: string) => s.normalize('NFC').toLowerCase()
    const changes = paths(
      await this.run([
        'diff',
        '--name-only',
        '--no-renames',
        '--diff-filter=ACMT',
        '-z',
        head,
        tip,
        '--',
      ]),
    )
    const parents = (p: string) =>
      p
        .split('/')
        .slice(1)
        .map((_, i) =>
          p
            .split('/')
            .slice(0, i + 1)
            .join('/'),
        )
    const targets = new Set(changes.map(normalize)),
      dirs = new Set([...targets].flatMap(parents))
    const roots = [...new Set(changes.map((p) => p.split('/')[0]))]
    if (!roots.length) return
    const ignored = paths(
      await this.run(['ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', ...roots]),
    ).map(normalize)
    if (
      ignored.some(
        (p) => targets.has(p) || dirs.has(p) || parents(p).some((parent) => targets.has(parent)),
      )
    )
      throw Error('遠端路徑與本機忽略檔案衝突，請先另存副本。')
  }
  async resolveStickies(input: Input['stickyResolution']): Promise<Results['stickyResolution']> {
    this.assertCleanBuffers()
    const file = 'source/stickies/stickies.yml'
    const target = inside(this.root, file)
    const status = await this.status()
    const stages = () => this.run(['ls-files', '-u', '-z', '--', file])
    const index = await stages()
    const ids = index
      .split('\0')
      .filter(Boolean)
      .map((line, i) => new RegExp('^100644 ([a-f0-9]{40,64}) ' + (i + 1) + '\\t').exec(line)?.[1])
    if (ids.length !== 3 || ids.some((id) => !id)) throw Error('便利貼需要完整的三方衝突紀錄。')
    const before = version(target)
    const token = hash(
      JSON.stringify([index, before, status.rebasing, await this.run(['rev-parse', 'HEAD'])]),
    )
    const [base, ours, theirs] = await Promise.all(ids.map((id) => this.run(['cat-file', 'blob', id!])))
    const [local, remote] = status.rebasing ? [theirs, ours] : [ours, theirs]
    const result = mergeStickies(base, local, remote, input.choices)
    if (input.compare) {
      const { key } = input.compare
      const conflict = result.conflicts.find((c) => c.key === key)
      if (input.token !== undefined || input.compare.token !== token || !conflict)
        throw Error(scopeChanged)
      return {
        token,
        conflicts: result.conflicts,
        comparison: { key, versions: [base, local, remote].map((raw) => stickyValue(raw, conflict)) },
      }
    }
    if (input.token !== undefined) {
      if (!this.store || token !== input.token || result.conflicts.length || index !== (await stages()))
        throw Error(scopeChanged)
      this.assertCleanBuffers()
      this.store.commit('合併便利貼', [{ path: file, before, bytes: Buffer.from(result.raw) }])
      if (version(target) !== hash(result.raw) || index !== (await stages())) throw Error(scopeChanged)
      await this.run(['add', '--', file])
    }
    return { token, conflicts: result.conflicts }
  }
  async monitor() {
    const remote = (await this.status()).remote
    const name = githubName(remote)
    if (!name) throw Error('此遠端不是 GitHub 專案')
    return monitorMain(name)
  }
  async rewritePlan() {
    const current = await this.status()
    if (current.branch !== 'main' || current.rebasing || current.changes.length)
      throw Error('需要乾淨的 main 工作樹')
    const pushUrl = (await this.run(['remote', 'get-url', '--push', '--all', 'origin'])).trim()
    const fetchUrl = (await this.run(['remote', 'get-url', 'origin'])).trim()
    if (pushUrl !== fetchUrl || pushUrl.includes('\n')) throw Error('遠端推送與抓取位置不同，已停止')
    requireDownload(await this.inspect(this.root), this.store)
    await this.run([
      'fetch',
      '--no-tags',
      '--no-recurse-submodules',
      'origin',
      '+refs/heads/main:refs/remotes/origin/main',
    ])
    const old = (await this.run(['rev-parse', 'origin/main'])).trim()
    const head = (await this.run(['rev-parse', 'HEAD'])).trim()
    const lost = await this.run(['log', '--format=%h %s', head + '..' + old])
    const access = await this.inspect(this.root)
    requirePushAccess(access, true)
    if (access.tip !== old || access.head !== head || access.remote !== current.remote)
      throw Error('遠端或本機版本已更新，請重新比較')
    return { old, head, lost, remote: current.remote, access }
  }
  async overwrite(input: Input['rewrite']) {
    const plan = await this.rewritePlan()
    if (
      plan.old !== input.old ||
      plan.head !== input.head ||
      plan.remote !== input.remote ||
      plan.access.fingerprint !== input.expectedAccess
    )
      throw Error('遠端或本機版本已更新，請重新比較')
    if (!plan.lost.trim() || input.confirm !== 'main') throw Error('不需覆寫或尚未確認 main')
    await this.pushTarget(plan.head, plan.access)
    const reference = 'refs/asterquire/recovery/' + Date.now() + '-' + plan.old.slice(0, 12)
    await this.run(['update-ref', reference, plan.old])
    const option = input.mode === 'force' ? '--force' : '--force-with-lease=refs/heads/main:' + plan.old
    const output = await this.run([
      'push',
      '--porcelain',
      '--no-follow-tags',
      '--recurse-submodules=no',
      option,
      'origin',
      plan.head + ':refs/heads/main',
    ])
    if (/^[+ *]\t[^\t]*:refs\/heads\/main\t/m.test(output)) this.onPush?.(plan.access)
    return reference
  }
  async status(): Promise<GitInfo> {
    if (real((await this.run(['rev-parse', '--show-toplevel'])).trim()) !== this.root)
      throw Error('Git 根目錄與工作區不同')
    const parts = (
      await this.run(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames'])
    )
      .split('\0')
      .filter(Boolean)
    const changes = parts.map((x) => ({ status: x.slice(0, 2), path: x.slice(3) }))
    const branch = (await this.run(['branch', '--show-current'])).trim()
    const remote = displayRemote(
      (await this.run(['remote', 'get-url', 'origin']).catch(() => '')).trim(),
    )
    const comparison =
      remote &&
      (
        await this.run([
          'rev-list',
          '--left-right',
          '--count',
          'HEAD...refs/remotes/origin/main',
          '--',
        ]).catch(() => '')
      ).trim()
    const [ahead, behind] = comparison ? comparison.split(/\s+/).map(Number) : [0, 0]
    const gitdir = (await this.run(['rev-parse', '--absolute-git-dir'])).trim()
    const rebasing = ['rebase-merge', 'rebase-apply'].some((x) => fs.existsSync(path.join(gitdir, x)))
    const status: GitInfo = { branch, remote, changes, ahead, behind, rebasing, tracked: !!comparison }
    // Only return booleans. Never send ignored private filenames to the renderer.
    const privateDirs = ['source/_drafts/', 'source/_protected/']
    if (
      privateDirs.some(
        (dir) =>
          fs.existsSync(path.join(this.root, dir)) || changes.some((c) => c.path.startsWith(dir)),
      )
    ) {
      const [ignored, tracked] = await Promise.all([
        this.run([
          'ls-files',
          '--others',
          '--ignored',
          '--directory',
          '--no-empty-directory',
          '--exclude-standard',
          '-z',
          '--',
          ...privateDirs,
        ]),
        this.run(['ls-files', '--cached', '-z', '--', ...privateDirs]),
      ])
      status.privateFiles = {
        ignored: !!ignored,
        tracked: !!tracked,
        pending: changes.some((c) => privateDirs.some((dir) => c.path.startsWith(dir))),
      }
    }
    if (
      ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_START', 'sequencer'].some((file) =>
        fs.existsSync(path.join(gitdir, file)),
      ) ||
      changes.some((c) => /U|AA|DD/.test(c.status))
    )
      status.inProgress = true
    if (branch === 'main' && !rebasing && !status.inProgress) {
      // A root commit (including a shallow boundary) has no available parent.
      const [head, parents, subject] = (
        await this.run([
          'log',
          '-1',
          '--no-show-signature',
          '--format=%H%x00%P%x00%s',
          'HEAD',
          '--',
        ]).catch(() => '')
      )
        .trimEnd()
        .split('\0')
      if (head) status.head = head
      if (head && ahead) {
        const log = await this.run([
          'log',
          '--no-show-signature',
          '-10',
          '-z',
          '--format=%h%x00%s',
          'refs/remotes/origin/main..' + head,
          '--',
        ])
        status.outgoing = commitSummaries(log)
      }
      if (head && parents)
        status.resetTarget = { head, parent: parents.split(' ')[0], subject: subject.slice(0, 180) }
    }
    return status
  }
  // Preview and commit must see identical worktree bytes, index and HEAD.
  async undo(store: Store, file: string, token?: string) {
    const state = await this.status()
    const status = state.changes.find((c) => c.path === file)?.status
    if (
      !status ||
      state.rebasing ||
      ![' M', ' D', ' A', '??', 'M ', 'A ', 'D ', 'MM', 'AM', 'MD', 'AD'].includes(status)
    )
      throw Error('請重新整理，並先處理衝突或 Rebase')
    if (/(^|\/)(?:\.env(?:\.|$)|dist\/|node_modules\/)/i.test(file))
      throw Error('此檔案請使用外部 Git 工具處理')
    const target = inside(this.root, file)
    if ((fs.lstatSync(target, { throwIfNoEntry: false })?.size || 0) > 48 * 1024 ** 2)
      throw Error('超過單檔復原限制 48 MiB')
    const before = version(target)
    const unstage = status[1] === ' ' || status === ' A',
      removed = status === '??'
    const index = await this.run(['ls-files', '--stage', '-z', '--', file])
    const head = await this.run(['rev-parse', '--verify', 'HEAD']).catch(() => '')
    const fingerprint = hash(JSON.stringify([file, status, before, index, head]))
    const description = unstage
      ? '只取消暫存，保留本機檔案。若要繼續撤銷，請再檢查工作區差異。'
      : removed
        ? '這是未追蹤的新檔，將從工作區移除。可從版本紀錄還原。'
        : '還原到' + (status[0] === ' ' ? '上次提交' : '暫存區') + '的內容。可從版本紀錄還原。'
    if (token !== undefined) {
      if (token !== fingerprint) throw Error('工作區已變動，請重新檢查')
      if (unstage) {
        store.assertSettled()
        if (head) await this.run(['restore', '--staged', '--', file])
        else if (status === ' A') await this.run(['rm', '--cached', '--', file])
        else throw Error('尚無首次提交')
      } else {
        let bytes: Buffer | null = null
        if (!removed) {
          const oid = /^100(?:644|755) ([a-f0-9]{40,64}) 0\t/.exec(index)?.[1]
          if (!oid) throw Error('僅支援一般檔案')
          const options = {
            cwd: this.root,
            windowsHide: true,
            maxBuffer: 48 * 1024 ** 2,
            timeout: 15000,
            env: gitEnvironment(),
            encoding: 'buffer' as const,
          }
          bytes = (await run('git', ['cat-file', 'blob', oid], options)).stdout
          const eol = await this.run(['ls-files', '--eol', '--', file])
          if (
            /^i\/lf\s+w\/crlf/.test(eol) &&
            !bytes.includes(0) &&
            Buffer.from(bytes.toString()).equals(bytes)
          )
            bytes = Buffer.from(bytes.toString().replace(/\r?\n/g, '\r\n'))
        }
        if (index !== (await this.run(['ls-files', '--stage', '-z', '--', file])))
          throw Error('暫存區已變動')
        store.commit('Git 撤銷變更 · ' + file, [{ path: file, before, bytes }])
      }
    }
    return { token: fingerprint, description, removed }
  }
  async act({
    operation,
    files = [],
    message,
    expectedHead,
    expectedRemote,
    expectedAccess,
    expectedTip,
    expectedScope,
    rebase,
  }: Input['git']) {
    const current = await this.status()
    if (operation === 'status') return current
    if (files.some((f) => !current.changes.some((c) => c.path === f)))
      throw Error('請重新核對 Git 變動')
    for (const f of files) inside(this.root, f)
    if (operation === 'diff') {
      const file = files[0]
      if (files.length !== 1 || privateDiff(file)) throw Error('私密內容不在一般差異視圖顯示')
      const state = current.changes.find((c) => c.path === file)!.status
      const flags = ['--no-ext-diff', '--no-textconv']
      if (state === '??' || (state[0] === 'A' && state[1] !== 'D')) {
        if (!fs.lstatSync(inside(this.root, file)).isFile()) throw Error('只能檢視一般檔案')
        return {
          ...current,
          output: await this.run(['diff', '--no-index', ...flags, '--', '/dev/null', file]),
        }
      }
      return {
        ...current,
        output: await this.run(['diff', ...flags, 'HEAD', '--', file]),
      }
    }
    const resolving = operation === 'continue' || operation === 'abort'
    if (resolving !== current.rebasing || (!resolving && current.branch !== 'main'))
      throw Error('請確認 main 分支及 rebase 狀態')
    if (operation === 'pull' || operation === 'push') {
      if (current.inProgress) throw Error('請先完成進行中的 Git 操作')
      if (
        (expectedHead !== undefined || expectedRemote !== undefined) &&
        (expectedRemote !== current.remote || expectedHead !== current.head)
      )
        throw Error('本機提交或遠端已變更，請重新核對')
    }
    let monitorTarget: PushTarget | undefined
    let args: string[]
    switch (operation) {
      case 'commit':
        if (!message?.trim() || !files.length) throw Error('需要選擇檔案並輸入提交訊息')
        const identity = await commitIdentity(this.root, false)
        if (!identity.name || !identity.email) throw Error('請檢查 Git 的 user.name 與 user.email。')
        if (
          files.some((f) =>
            /(^|\/)(?:\.env(?:\.|$)|node_modules\/|dist\/|\.astro\/|\.generated-assets\/)/.test(f),
          )
        )
          throw Error('不可加入環境或建置檔案')
        const scope = await this.commitScope(files)
        if (scope?.stamp !== expectedScope) throw Error(scopeChanged)
        if (
          current.changes.some(
            (c) =>
              files.includes(c.path) && c.status[0] !== ' ' && c.status[1] !== ' ' && c.status !== '??',
          )
        )
          throw Error('選取的檔案已部分暫存，請先處理暫存區')
        const added = files.filter((f) => current.changes.find((c) => c.path === f)?.status === '??')
        if (added.length) await this.run(['add', '--intent-to-add', '--', ...added])
        args = ['commit', '--only', '-m', message.trim(), '--', ...files]
        break
      case 'resetSoft': {
        const target = current.resetTarget
        if (!target) throw Error('需要上一筆提交，請先完成進行中的 Git 操作或處理衝突')
        if (target.head !== expectedHead) throw Error('本機提交已變動，請重新核對')
        // Use the reviewed first parent, never a revision supplied by the renderer.
        // Git preserves the index and worktree and records the old tip in ORIG_HEAD.
        args = ['reset', '--soft', target.parent, '--']
        break
      }
      case 'pull': {
        if (!expectedHead || !expectedTip || !expectedAccess || !expectedRemote)
          throw Error('請重新檢視遠端差異')
        this.assertCleanBuffers()
        if (current.changes.length) throw Error('請先儲存並提交或手動 Stash')
        const base = (await this.run(['merge-base', expectedHead, expectedTip], 'probe')).trim()
        if (
          base === expectedTip ||
          (!rebase && base !== expectedHead) ||
          (rebase && base === expectedHead)
        )
          throw Error('無法安全快轉，請重新檢視兩端的提交。')
        await checkProtectedTree(this.root, expectedTip)
        if (rebase) {
          const changed = async (sha: string) =>
            (
              await this.run([
                'diff',
                '--name-only',
                '--no-renames',
                '-z',
                base,
                sha,
                '--',
                'source/_protected/',
              ])
            ).length > 0
          if ((await changed(expectedHead)) && (await changed(expectedTip)))
            throw Error('兩端都變更上鎖資料，請先在外部比對原稿、附件與密碼表。')
        }
        await this.guardIgnored(expectedHead, expectedTip)
        const access = await this.inspect(this.root)
        requireDownload(access, this.store)
        const latest = await this.status()
        if (
          access.fingerprint !== expectedAccess ||
          access.tip !== expectedTip ||
          access.head !== expectedHead ||
          latest.remote !== expectedRemote ||
          latest.branch !== 'main' ||
          latest.changes.length ||
          latest.rebasing ||
          latest.inProgress ||
          latest.head !== expectedHead
        )
          throw Error(scopeChanged)
        this.assertCleanBuffers()
        args = rebase
          ? ['rebase', '--no-autostash', expectedTip]
          : ['merge', '--ff-only', '--no-autostash', '--no-overwrite-ignore', expectedTip]
        break
      }
      case 'push': {
        if (!current.head) throw Error('尚無首次提交')
        const access = await this.inspect(this.root)
        requirePushAccess(access)
        if (
          !expectedAccess ||
          access.fingerprint !== expectedAccess ||
          access.head !== expectedHead ||
          access.remote !== expectedRemote
        )
          throw Error('帳號、分支規則或遠端已變更。請重新檢查後確認推送。')
        await this.pushTarget(current.head, access)
        monitorTarget = access
        // A push must send only the approved commit, even if main advances
        // during remote verification or the author enables push.followTags.
        args = [
          'push',
          '--porcelain',
          '--no-follow-tags',
          '--recurse-submodules=no',
          'origin',
          current.head + ':refs/heads/main',
        ]
        break
      }
      case 'fetch':
        requireDownload(await this.inspect(this.root), this.store)
        args = [
          'fetch',
          '--no-tags',
          '--no-recurse-submodules',
          'origin',
          '+refs/heads/main:refs/remotes/origin/main',
        ]
        break
      case 'stash':
        args = ['stash', 'push', '--include-untracked', '-m', 'Asterquire Studio']
        break
      case 'pop':
        args = ['stash', 'pop']
        break
      case 'continue':
      case 'abort':
        args = ['rebase', '--' + operation]
        break
      default:
        throw Error('未知 Git 操作')
    }
    let pushed: GitInfo['pushed']
    try {
      this.store?.assertSettled()
      const output = await this.run(args)
      if (operation === 'pull' && expectedTip) {
        if (!rebase && (await this.run(['rev-parse', 'HEAD'])).trim() !== expectedTip)
          throw Error(scopeChanged)
        await this.run(['update-ref', 'refs/remotes/origin/main', expectedTip])
      }
      if (operation === 'push') {
        const flag = /^([ *=])\t[^\t]*:refs\/heads\/main\t/m.exec(output)?.[1]
        if (!flag) throw Error('未收到推送結果，請重新檢查遠端 main。')
        pushed = flag === '=' ? 'unchanged' : 'updated'
        // The status read below can already see a different local HEAD.
        if (pushed === 'updated' && monitorTarget) this.onPush?.(monitorTarget)
      }
    } catch (error) {
      if (operation === 'pull' || operation === 'continue') {
        const state = await this.status().catch(() => null)
        if (state?.rebasing && state.changes.some((c) => /U|AA|DD/.test(c.status)))
          throw Error('Rebase 遇到衝突。請解決後用 Git 暫存檔案，再繼續 Rebase，或取消 Rebase。')
      }
      throw error
    }
    return { ...(await this.status()), pushed }
  }
}
