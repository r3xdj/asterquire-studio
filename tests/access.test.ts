import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { startup, type Probe } from '../src/main/startup'
import { BlogGit } from '../src/main/git'
import { inspectAccess, requirePushAccess, displayRemote } from '../src/main/git-access'
import { parse, stringify } from 'yaml'
import { Store, hash, real } from '../src/main/store'
const { localTools } = require('./local-tools.cjs')

async function isolated(testBody: (root: string) => Promise<void>) {
  const root = real(fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'aq-access-')))
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 })
  const stop = () => {
    cleanup()
    process.exit(1)
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  process.once('exit', cleanup)
  const saved = process.env
  try {
    process.env = localTools(root)
    await testBody(root)
  } finally {
    process.env = saved
    cleanup()
    process.off('exit', cleanup)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
}

test('startup verifies real installed tools and generated offline CLI without project access', () =>
  isolated(async (root) => {
    const p = await startup(root, process.env.PATH!, false)
    assert.equal(p.ready, true, JSON.stringify(p))
    assert.equal(p.offline, false)
    assert.equal(p.activeNode, p.systemNode)
    fs.unlinkSync(process.env.GIT_CONFIG_GLOBAL!)
    const unconfigured = await startup(root, process.env.PATH!, false)
    assert.equal(unconfigured.ready, false)
    assert.equal(unconfigured.identity.name, false)
  }))

test('setup distinguishes missing tools, incompatible runtime, logout and a known account offline', () =>
  isolated(async (root) => {
    let account = randomUUID()
    let missing = ''
    let offline = true
    let revoked = false
    let version = process.versions.node
    const probe: Probe = async (exe, args, env) => {
      if (exe === missing || args.includes(missing)) throw Error()
      if (exe === 'gh' && args[0] === 'api') {
        if (offline) throw { stderr: 'dial tcp' }
        if (revoked) throw { stderr: 'HTTP 401' }
        return account
      }
      if (exe === 'gh' && args[0] === 'config') return account
      if (args.includes('user.email')) return randomUUID() + '@example.invalid'
      if (args.includes('user.name')) return randomUUID()
      if (exe === 'node' && env.PATH === root) return ''
      return version
    }
    const run = () => startup(root, root, true, probe)
    assert.equal((await run()).ready, false)
    offline = false
    for (missing of [
      'git',
      'gh',
      'node',
      process.platform === 'win32' ? 'cmd.exe' : 'npm',
      'user.name',
      'user.email',
    ])
      assert.equal((await run()).ready, false, missing)
    missing = ''
    version = 'v' + (Number(version.split('.')[0]) - 1) + '.0.0'
    assert.equal((await run()).ready, false)
    version = process.versions.node
    const success = await run()
    assert.ok(success.ready && success.bundled && !success.systemNode)
    offline = true
    const cached = await run()
    assert.ok(cached.ready && cached.offline)
    const previous = account
    account = randomUUID()
    assert.equal((await run()).ready, false)
    account = previous
    offline = false
    revoked = true
    assert.equal((await run()).ready, false)
    offline = true
    assert.equal((await run()).ready, false)
  }))

test('account, SSH, HTTPS, read, repository rights and branch policy stay independent', () =>
  isolated(async (root) => {
    const login = randomUUID()
    const repo = login + '/' + randomUUID()
    const head = hash(randomUUID())
    let url = 'git@github.com:' + repo + '.git'
    let ssh = randomUUID()
    let write = true,
      pr = false,
      rule = false,
      blocked = false,
      denied = false
    const probe: Probe = async (exe, args) => {
      if (exe === 'gh') {
        if (args[0] === 'config' || args[1] === 'user') return login
        if (args[1].includes('/rules/')) return JSON.stringify(rule ? [{ type: 'pull_request' }] : [])
        if (args[1].endsWith('/protection'))
          return JSON.stringify({ required_pull_request_reviews: pr })
        if (args[1].endsWith('/main')) return JSON.stringify({ protected: pr })
        return JSON.stringify({ full_name: repo, permissions: { push: write } })
      }
      if (exe === 'ssh') throw { stderr: 'Hi ' + ssh + "! You've successfully authenticated," }
      if (args.includes('get-url')) return url
      if (args.includes('rev-parse')) return head
      if (args.includes('ls-remote')) {
        if (blocked) throw { stderr: 'could not resolve' }
        if (denied) throw { stderr: 'permission denied' }
        return head + '\trefs/heads/main'
      }
      if (args.includes('credential.helper')) return '!gh auth git-credential'
      return ''
    }
    const get = () => inspectAccess(root, probe)
    const mismatch = await get()
    assert.ok(mismatch.mismatch)
    assert.throws(() => requirePushAccess(mismatch))
    ssh = login
    const ok = await get()
    assert.notEqual(mismatch.fingerprint, ok.fingerprint)
    assert.equal(ok.rule, 'none')
    requirePushAccess(ok)
    for (const choose of ['pr', 'rule', 'denied', 'offline', 'readOnly']) {
      pr = choose === 'pr'
      rule = choose === 'rule'
      denied = choose === 'denied'
      blocked = choose === 'offline'
      write = choose !== 'readOnly'
      const detail = await get()
      if (pr || rule) assert.equal(detail.rule, 'pr')
      if (denied) assert.equal(detail.read, 'denied')
      if (blocked) assert.equal(detail.read, 'offline')
      if (!write) assert.equal(detail.write, 'denied')
      assert.throws(() => requirePushAccess(detail))
    }
    url = 'https://github.com/' + repo
    const https = await get()
    assert.ok(https.viaCli && !https.login)
    const privateUrl = url.replace('://', '://' + login + '@') + '?' + randomUUID()
    assert.equal(displayRemote(privateUrl), url)
  }))

test(
  'two independent working trees verify selective commits, read-only review, real push, pull and recovery',
  { timeout: 120_000 },
  () =>
    isolated(async (root) => {
      const git = (cwd: string, ...args: string[]) =>
        execFileSync('git', args, {
          cwd,
          env: process.env,
          windowsHide: true,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 12_000,
        }).trim()
      const remote = path.join(root, randomUUID())
      const first = path.join(root, randomUUID())
      const second = path.join(root, randomUUID())
      git(root, 'init', '--bare', '-b', 'main', remote)
      git(root, 'init', '-b', 'main', first)
      assert.equal(git(first, 'config', 'user.name'), process.env.LOCAL_CLI_USER)
      git(first, 'remote', 'add', 'origin', remote)
      const file = randomUUID()
      const other = randomUUID()
      const create = (dir: string, name: string) => {
        const text = randomUUID()
        fs.writeFileSync(path.join(dir, name), text)
        return text
      }
      const client = new BlogGit(real(first))
      const privateDirs = ['source/_drafts', 'source/_protected']
      const ignored = path.join(first, '.git', 'info', 'exclude')
      fs.mkdirSync(path.dirname(ignored), { recursive: true })
      fs.appendFileSync(ignored, '\n' + privateDirs.map((dir) => dir + '/').join('\n') + '\n')
      const names = privateDirs.map((dir) => {
        fs.mkdirSync(path.join(first, dir), { recursive: true })
        const name = dir + '/' + randomUUID()
        create(first, name)
        return name
      })
      const clean = await client.status()
      assert.ok(
        clean.privateFiles?.ignored && !clean.privateFiles.pending && !clean.privateFiles.tracked,
      )
      assert.equal(clean.changes.length, 0)
      assert.ok(names.every((name) => !JSON.stringify(clean).includes(name)))
      const commit = () => client.act({ operation: 'commit', message: randomUUID(), files: [file] })
      const approval = async () => {
        const p = await inspectAccess(first)
        return {
          operation: 'push' as const,
          expectedHead: p.head,
          expectedRemote: p.remote,
          expectedAccess: p.fingerprint,
        }
      }
      const remoteHead = () => git(remote, 'rev-parse', 'HEAD')
      const localHead = () => git(first, 'rev-parse', 'HEAD')
      const initial = create(first, file)
      create(first, other)
      await commit()
      assert.equal(git(first, 'ls-tree', '--name-only', 'HEAD'), file)
      const request = await approval()
      assert.equal(git(remote, 'for-each-ref'), '')
      await assert.rejects(client.act({ ...request, expectedAccess: hash(randomUUID()) }))
      git(first, 'remote', 'set-url', '--push', 'origin', path.join(root, randomUUID()))
      assert.equal((await inspectAccess(first)).same, false)
      await assert.rejects(client.act(request))
      git(first, 'config', '--unset', 'remote.origin.pushurl')
      assert.equal(git(remote, 'for-each-ref'), '')
      assert.equal((await client.act(request)).pushed, 'updated')
      assert.equal((await client.act(await approval())).pushed, 'unchanged')
      git(root, 'clone', '--no-local', remote, second)
      assert.equal(git(second, 'config', 'user.name'), process.env.LOCAL_CLI_USER)
      assert.equal(git(second, 'rev-parse', 'HEAD'), request.expectedHead)
      assert.equal(fs.readFileSync(path.join(second, file), 'utf8'), initial)
      assert.equal(fs.existsSync(path.join(second, other)), false)
      const next = create(first, file)
      await commit()
      assert.equal((await inspectAccess(first)).relation, 'ahead')
      assert.equal((await client.act(await approval())).pushed, 'updated')
      git(second, 'pull', '--ff-only')
      assert.equal(fs.readFileSync(path.join(second, file), 'utf8'), next)
      fs.unlinkSync(path.join(first, other))
      const before = localHead()
      create(second, file)
      git(second, 'commit', '-am', randomUUID())
      git(second, 'push', 'origin', 'main')
      const upstream = remoteHead()
      assert.equal((await inspectAccess(first)).relation, 'changed')
      await assert.rejects(client.act(await approval()))
      const review = await client.review()
      assert.equal(review?.tip, upstream)
      assert.equal((await inspectAccess(first)).relation, 'behind')
      assert.equal(localHead(), before)
      assert.equal(git(first, 'rev-parse', 'origin/main'), before)
      assert.equal(remoteHead(), upstream)
      await client.act({
        operation: 'pull',
        expectedHead: before,
        expectedRemote: review!.remote,
        expectedAccess: review!.access,
        expectedTip: upstream,
      })
      assert.equal(localHead(), upstream)
      create(first, file)
      await commit()
      const diverged = localHead()
      create(second, file)
      git(second, 'commit', '-am', randomUUID())
      git(second, 'push', 'origin', 'main')
      await assert.rejects(client.act({ operation: 'pull' }))
      assert.equal((await client.status()).rebasing, false)
      const fork = await client.review()
      assert.equal((await inspectAccess(first)).relation, 'diverged')
      const requestPull = {
        operation: 'pull' as const,
        expectedAccess: fork!.access,
        expectedRemote: fork!.remote,
        expectedHead: diverged,
        expectedTip: fork!.tip,
      }
      await assert.rejects(client.act(requestPull), /安全快轉/)
      assert.equal(localHead(), diverged)
      await assert.rejects(client.act({ ...requestPull, rebase: true }))
      assert.ok((await client.status()).rebasing)
      await client.act({ operation: 'abort' })
      assert.equal(localHead(), diverged)
      const plan = await client.rewritePlan()
      const input = {
        head: plan.head,
        remote: plan.remote,
        old: plan.old,
        expectedAccess: plan.access.fingerprint,
        mode: 'lease' as const,
        confirm: 'main' as const,
      }
      await assert.rejects(client.overwrite({ ...input, expectedAccess: hash(randomUUID()) }))
      assert.equal(remoteHead(), plan.old)
      const backup = await client.overwrite(input)
      assert.equal(git(first, 'rev-parse', backup), plan.old)
      assert.equal(remoteHead(), diverged)
      git(second, 'fetch', 'origin')
      assert.equal(git(second, 'rev-parse', 'origin/main'), diverged)
      git(first, 'add', '--force', '--', names[0])
      git(first, 'commit', '-m', randomUUID())
      assert.equal((await client.status()).privateFiles?.tracked, true)
      git(first, 'rm', '--', names[0])
      git(first, 'commit', '-m', randomUUID())
      await assert.rejects(client.act(await approval()), /私人遠端/)
      assert.equal(remoteHead(), diverged)
    }),
)
test(
  'pull pins remote state, protects recovery buffers and ignored paths, then resolves a real sticky rebase',
  { timeout: 150000 },
  () =>
    isolated(async (root) => {
      const git = (cwd: string, ...args: string[]) =>
        execFileSync('git', args, {
          cwd,
          env: process.env,
          windowsHide: true,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }).trim()
      const upstream = path.join(root, randomUUID()),
        peer = path.join(root, randomUUID()),
        work = path.join(root, randomUUID())
      git(root, 'init', '--bare', '-b', 'main', upstream)
      git(root, 'init', '-b', 'main', peer)
      git(peer, 'remote', 'add', 'origin', upstream)
      const file = 'source/stickies/stickies.yml'
      const note = {
        id: randomUUID().replaceAll('-', ''),
        state: 'public',
        date: new Date().toISOString().slice(0, 10),
      }
      const write = (dir: string, text: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(path.join(dir, file), stringify({ intro: '', notes: [{ ...note, text }] }))
        git(dir, 'add', file)
        git(dir, 'commit', '-m', randomUUID())
      }
      write(peer, randomUUID())
      const publish = () => git(peer, 'push', 'origin', 'main')
      publish()
      git(root, 'clone', '--no-local', upstream, work)
      const store = new Store(real(work), path.join(root, randomUUID()))
      try {
        const client = new BlogGit(real(work), store)
        const review = async () => {
          const r = await client.review()
          assert.ok(r)
          return {
            operation: 'pull' as const,
            expectedAccess: r.access,
            expectedHead: r.head,
            expectedRemote: r.remote,
            expectedTip: r.tip,
          }
        }
        write(peer, randomUUID())
        publish()
        const stale = await review()
        const target = 'source/_drafts/' + randomUUID() + '.md'
        for (const dir of [peer, work]) {
          fs.mkdirSync(path.dirname(path.join(dir, target)), { recursive: true })
          fs.writeFileSync(path.join(dir, target), randomUUID())
        }
        const saved = fs.readFileSync(path.join(work, target))
        fs.appendFileSync(path.join(work, '.git/info/exclude'), '\nsource/_drafts/\n')
        git(peer, 'add', target)
        git(peer, 'commit', '-m', randomUUID())
        publish()
        await assert.rejects(client.act(stale), /已改變/)
        const current = await review()
        store.save('buffers.json', { [randomUUID()]: {} })
        await assert.rejects(client.act(current), /復原緩衝/)
        store.save('buffers.json', {})
        await assert.rejects(client.act(current), /忽略檔案/)
        assert.deepEqual(fs.readFileSync(path.join(work, target)), saved)
        assert.equal(git(work, 'rev-parse', 'HEAD'), stale.expectedHead)
        assert.equal(git(work, 'rev-parse', 'origin/main'), stale.expectedHead)
        fs.renameSync(path.join(work, target), path.join(root, randomUUID()))
        await client.act(current)
        const local = randomUUID(),
          remote = randomUUID()
        write(work, local)
        write(peer, remote)
        publish()
        await assert.rejects(client.act({ ...(await review()), rebase: true }), /Rebase/)
        const plan = await client.resolveStickies({ choices: {} })
        assert.equal(plan.conflicts.length, 1)
        assert.equal(plan.comparison, undefined)
        assert.equal(JSON.stringify(plan).includes(local), false)
        const compare = { key: plan.conflicts[0].key, token: plan.token }
        const result = await client.resolveStickies({ choices: {}, compare })
        assert.deepEqual(result.comparison?.versions.slice(1), [local, remote])
        await assert.rejects(
          client.resolveStickies({ choices: {}, compare: { ...compare, token: hash(randomUUID()) } }),
        )
        const choices = { [plan.conflicts[0].key]: 'both' as const }
        await assert.rejects(client.resolveStickies({ choices, token: hash(randomUUID()) }))
        await client.resolveStickies({ choices, token: plan.token })
        const notes = parse(git(work, 'show', ':' + file)).notes
        assert.equal(notes.find((n: typeof note) => n.id === note.id).text, remote)
        assert.equal(notes.find((n: typeof note) => n.id !== note.id).text, local)
        assert.equal(notes.find((n: typeof note) => n.id !== note.id).state, 'draft')
        assert.equal(git(work, 'ls-files', '-u'), '')
        await client.act({ operation: 'continue' })
        assert.equal((await client.status()).rebasing, false)
      } finally {
        store.close()
      }
    }),
)
