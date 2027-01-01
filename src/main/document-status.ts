import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import type { Input } from '../shared/api'
import type { DocumentGit } from '../shared/document-status'
import { gitEnvironment } from './git-env'
import { inside, real, version } from './store'

const run = promisify(execFile)

// This is a local, single-file read. No ls-remote, auto-fetch, index refresh
// write, external diff or document text crosses the process boundary.
export async function documentGit({
  root,
  path: file,
  version: expected,
  source,
}: Input['documentGit']): Promise<DocumentGit> {
  const env = {
    ...gitEnvironment(),
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: '',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_TERMINAL_PROMPT: '0',
  }
  const git = async (...args: string[]) =>
    (
      await run('git', ['--no-pager', '--literal-pathspecs', '-c', 'core.fsmonitor=false', ...args], {
        cwd: root,
        env,
        windowsHide: true,
        maxBuffer: 64 * 1024,
        timeout: 6000,
      })
    ).stdout
  try {
    const target = inside(root, file)
    if (version(target) !== expected) return 'conflict'
    const [folder, dot, status] = await Promise.all([
      git('rev-parse', '--show-toplevel'),
      git('rev-parse', '--absolute-git-dir'),
      git(
        'status',
        '--porcelain=v2',
        '--branch',
        '--no-ahead-behind',
        '--no-renames',
        '--ignore-submodules=all',
        '--ignored',
        '--untracked-files=all',
        '-z',
        '--',
        file,
      ),
    ])
    if (real(folder.trim()) !== root) return 'unknown'
    const lines = status.split('\0')
    const changes = lines.filter((line) => line && !line.startsWith('# '))
    if (changes.some((line) => line.startsWith('u '))) return 'conflict'
    if (changes.some((line) => line.startsWith('! '))) return 'ignored'
    if (changes.some((line) => line.startsWith('? '))) return 'new'
    if (changes.length) return 'modified'
    const head = lines.find((line) => line.startsWith('# branch.oid '))?.slice(13)
    if (!head || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head)) return 'unknown'
    if (
      [
        'MERGE_HEAD',
        'CHERRY_PICK_HEAD',
        'REVERT_HEAD',
        'BISECT_START',
        'rebase-merge',
        'rebase-apply',
        'sequencer',
      ].some((marker) => fs.existsSync(path.join(dot.trim(), marker)))
    )
      return 'operation'
    if (!lines.includes('# branch.head main')) return 'branch'
    const [tracked, remote] = await Promise.all([
      git('ls-files', '-v', '-z', '--', file),
      git('remote', 'get-url', '--all', 'origin').catch((error) => {
        if (error.code === 2) return ''
        throw error
      }),
    ])
    // Lowercase (assume unchanged), skip-worktree and missing index entries
    // are not proof that the saved file matches the committed version.
    if (tracked !== 'H ' + file + '\0') return 'unknown'
    if (!remote.trim()) return 'noRemote'
    if (!source || remote.trim() !== source.remote) return 'committed'
    const { tip } = source
    let result: DocumentGit
    if (!tip) result = 'unpushed'
    else if (head === tip) result = 'synced'
    else {
      const base = await git('merge-base', head, tip)
        .then((s) => s.trim())
        .catch((e) => (e.code === 1 ? '' : null))
      if (base === null) return 'remoteChanged'
      if (base === head) return 'behind'
      if (base !== tip) return 'diverged'
      // Another document can be ahead while this file still matches origin/main.
      const diff = await git(
        'diff',
        '--name-only',
        '--no-renames',
        '--no-ext-diff',
        '--no-textconv',
        '-z',
        tip,
        head,
        '--',
        file,
      )
      result = diff ? 'unpushed' : 'sameAhead'
    }
    if ((await git('rev-parse', '--verify', 'HEAD')).trim() !== head) return 'unknown'
    return version(target) === expected ? result : 'conflict'
  } catch {
    return 'unknown'
  }
}
