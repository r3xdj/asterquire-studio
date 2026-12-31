import { gitEnvironment } from './git-env'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { manifest, snapshot, same, storedPlan, type StoredPlan, type Snapshot } from '../shared/state'
import { inside, discardTemporary } from './store'
const execute = promisify(execFile)
const options = {
  windowsHide: true,
  timeout: 12000,
  maxBuffer: 2_000_000,
  env: { ...gitEnvironment(), GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1' },
}
export class RemoteChanged extends Error {}
// Only fixed, user-facing explanations may cross the process boundary.
export class SettingsRepoProblem extends Error {}
export type Remote = { id: string; url: string }
export async function verify(repo: string): Promise<Remote> {
  if (!/^[\w-]+\/[\w.-]+$/.test(repo)) throw new SettingsRepoProblem('設定庫名稱格式錯誤')
  const result = await execute(
    'gh',
    ['repo', 'view', repo, '--json', 'nameWithOwner,id,visibility,viewerPermission'],
    options,
  )
  const info = JSON.parse(result.stdout)
  if (
    info.visibility !== 'PRIVATE' ||
    info.viewerPermission !== 'ADMIN' ||
    info.nameWithOwner.toLowerCase() !== repo.toLowerCase() ||
    !info.id
  )
    throw new SettingsRepoProblem('僅接受本人管理的私人設定庫')
  return { id: info.id, url: 'git@github.com:' + info.nameWithOwner + '.git' }
}
export type StateRepo = {
  head: string
  workspace?: string
  data: Snapshot
  deletedPlans: ReadonlySet<string>
  push: (workspace: string, next: Snapshot) => Promise<string>
}
export async function withStateRepo<T>(
  parent: string,
  remote: Remote,
  action: (repo: StateRepo) => Promise<T>,
) {
  const dir = fs.mkdtempSync(path.join(parent, 'state-'))
  const git = async (...args: string[]) =>
    (
      await execute(
        'git',
        [
          '-c',
          'core.hooksPath=' + path.join(dir, '.git', 'no-hooks'),
          '-c',
          'core.autocrlf=false',
          ...args,
        ],
        { ...options, cwd: dir },
      )
    ).stdout.trim()
  try {
    await git('init', '--quiet', '--initial-branch=main', '--template=')
    await git('remote', 'add', 'origin', remote.url)
    if (
      (await git('remote', 'get-url', '--push', '--all', 'origin')) !== remote.url ||
      (await git('remote', 'get-url', 'origin')) !== remote.url
    )
      throw new SettingsRepoProblem('設定庫位置不符')
    const heads = await git('ls-remote', '--heads', 'origin')
    if (heads && !heads.split('\n').some((h) => h.endsWith('refs/heads/main')))
      throw new SettingsRepoProblem('設定庫需使用 main')
    let head = '',
      workspace: string | undefined
    let data: Snapshot = {}
    const list: string[] = []
    const records = new Map<string, StoredPlan>()
    if (heads) {
      await git('fetch', '--quiet', '--no-tags', '--depth=1', 'origin', 'refs/heads/main')
      head = await git('rev-parse', 'FETCH_HEAD')
      const files = (await git('ls-tree', '-r', '-z', 'FETCH_HEAD')).split('\0').filter(Boolean)
      if (files.length > 2105) throw new SettingsRepoProblem('超過同步上限')
      for (const f of files) {
        const m =
          /^100644 blob [a-f0-9]+\t(README\.md|manifest\.json|preferences\.json|pins\.json|(?:plans|templates)\/[a-f0-9-]{36}\.json)$/.exec(
            f,
          )
        if (!m) throw new SettingsRepoProblem('設定庫含有非白名單檔案，已停止')
        list.push(m[1])
      }
      if (!list.includes('manifest.json') && list.some((f) => f !== 'README.md'))
        throw new SettingsRepoProblem('缺少設定庫識別')
      await git('checkout', '--quiet', '-B', 'main', head)
      const load = (f: string) => {
        const file = inside(dir, f)
        if (
          fs.statSync(file).size >
          (f === 'preferences.json'
            ? 8_000_000
            : f.startsWith('plans/')
              ? 400000
              : f.startsWith('templates/')
                ? 310000
                : 150000)
        )
          throw new SettingsRepoProblem('設定檔過大')
        return JSON.parse(fs.readFileSync(file, 'utf8'))
      }
      if (list.includes('manifest.json')) workspace = manifest.parse(load('manifest.json')).workspace
      if (list.includes('preferences.json')) data.settings = load('preferences.json')
      if (list.includes('pins.json')) data.pins = load('pins.json')
      for (const f of list.filter((name) => name.startsWith('plans/'))) {
        const key = z.uuid().parse(path.basename(f, '.json'))
        const row = storedPlan.parse(load(f))
        records.set(key, row)
        if ('deleted' in row) {
          if (row.deleted) continue
          const { deleted, revision, ...active } = row
          ;(data.plans ??= {})[key] = active
        } else (data.plans ??= {})[key] = row
      }
      for (const f of list.filter((name) => name.startsWith('templates/')))
        (data.templates ??= {})[path.basename(f, '.json')] = load(f)
      data = snapshot.parse(data)
    }
    return await action({
      head,
      workspace,
      data,
      deletedPlans: new Set(
        [...records].filter(([, row]) => 'deleted' in row && row.deleted).map(([id]) => id),
      ),
      push: async (id, next) => {
        // A missing group means this device did not participate. Only an
        // explicit empty collection can clear previously synchronized entries.
        const values = snapshot.parse({ ...data, ...next })
        const out = new Map<string, unknown>([
          ['manifest.json', manifest.parse({ schemaVersion: 1, workspace: id })],
        ])
        if (values.settings) out.set('preferences.json', values.settings)
        if (values.pins) out.set('pins.json', values.pins)
        for (const key of new Set([...records.keys(), ...Object.keys(values.plans ?? {})])) {
          const previous = records.get(key),
            active = values.plans?.[key]
          const revision = previous && 'revision' in previous ? previous.revision + 1 : previous ? 2 : 1
          const value =
            previous && same(data.plans?.[key], active)
              ? previous
              : storedPlan.parse(
                  active ? { ...active, revision, deleted: false } : { revision, deleted: true },
                )
          out.set('plans/' + key + '.json', value)
        }
        for (const [id, t] of Object.entries(values.templates || {}))
          out.set('templates/' + id + '.json', t)
        if (out.size > 2104) throw new SettingsRepoProblem('超過同步上限')
        for (const name of list)
          if (name.startsWith('templates/') && !out.has(name)) fs.unlinkSync(inside(dir, name))
        for (const [name, value] of out) {
          // Compare validated data, not its serialization. Preserve legacy defaults,
          // original bytes and revisions when another group alone is edited.
          if (name === 'preferences.json' && same(value, data.settings)) continue
          if (name.startsWith('plans/') && value === records.get(path.basename(name, '.json'))) continue
          const file = inside(dir, name)
          if (list.includes(name) && same(JSON.parse(fs.readFileSync(file, 'utf8')), value)) continue
          fs.mkdirSync(path.dirname(file), { recursive: true })
          fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
        }
        await git('add', '-A', '--', '.')
        if (!(await git('diff', '--cached', '--name-only'))) {
          if (!(await git('ls-remote', 'origin', 'refs/heads/main')).startsWith(head + '\t'))
            throw new RemoteChanged()
          return head
        }
        await git(
          '-c',
          'user.name=Asterquire Studio',
          '-c',
          'user.email=asterquire@localhost',
          '-c',
          'commit.gpgSign=false',
          'commit',
          '-qm',
          'Update selected Asterquire Studio preferences',
        )
        const after = await git('rev-parse', 'HEAD')
        try {
          await git('push', 'origin', 'HEAD:refs/heads/main')
        } catch (error) {
          const tip = await git('ls-remote', 'origin', 'refs/heads/main')
          if (tip && !tip.startsWith(head + '\t') && !tip.startsWith(after + '\t'))
            throw new RemoteChanged()
          if (!tip.startsWith(after + '\t')) throw error
        }
        if (!(await git('ls-remote', 'origin', 'refs/heads/main')).startsWith(after + '\t'))
          throw new RemoteChanged('設定庫版本待核實')
        return after
      },
    })
  } finally {
    discardTemporary(parent, dir, 'state')
  }
}
