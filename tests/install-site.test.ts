import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { installSite } from '../src/main/install-site'
import { withThemeWriter } from '../src/main/store'
import { project, word } from './temporary'

const old = process.env.PATH
const yes = async () => true
const noPrompt = async (): Promise<boolean> => assert.fail('unexpected confirmation')

function site(t: TestContext) {
  const p = project(t)
  p.put('package-lock.json', { lockfileVersion: 3 })
  return p
}

// Supply only a synthetic npm CLI and the running Node. No downloads,
// personal npm configuration, production workspaces or user profiles.
function tools(t: TestContext, root: string, script: string) {
  const dir = path.join(path.dirname(root), word())
  const cli = path.join(dir, 'node_modules/npm/bin/npm-cli.js')
  fs.mkdirSync(path.dirname(cli), { recursive: true })
  fs.writeFileSync(cli, script)
  process.env.PATH = [root, dir, path.dirname(process.execPath)].join(path.delimiter)
  const fake = word()
  process.env.AQ_TEST_PRIVATE = fake
  t.after(() => {
    process.env.PATH = old
    delete process.env.AQ_TEST_PRIVATE
  })
}

const ready = [
  "const fs = require('node:fs')",
  "fs.mkdirSync('node_modules/astro/bin',{recursive:true})",
  "fs.writeFileSync('node_modules/astro/bin/astro.mjs','')",
  "fs.writeFileSync('node_modules/astro/package.json',JSON.stringify({version:'7.0.1'}))",
].join('\n')

test('runs only the external CLI with exact arguments, a clean environment and reinspection', async (t) => {
  const { root, put } = site(t)
  put('npm.cmd', '@echo off\r\nexit /b 43\r\n')
  put('node_modules/npm/bin/npm-cli.js', 'process.exit(44)')
  put('.npmrc', 'install-links=true')
  tools(
    t,
    root,
    [
      "require('node:assert/strict').deepEqual(process.argv.slice(2),['ci','--include=optional'])",
      'if (process.env.AQ_TEST_PRIVATE || process.env.NODE_OPTIONS) process.exit(45)',
      ready,
    ].join('\n'),
  )
  const result = await installSite(root, async (selected) => {
    assert.equal(selected, root)
    return true
  })
  assert.equal(result?.astroVersion, '7.0.1')
  assert.equal(result?.installed, true)
  assert.deepEqual(result?.mismatch, [])
  assert.equal((await installSite(root, noPrompt))?.installed, true)

  assert.equal(
    fs.readdirSync(path.dirname(root)).some((f) => f.startsWith('.asterquire-ci-')),
    false,
  )
})

test('missing lock, linked directories and monorepos never reach the trust prompt', async (t) => {
  const { root, put, manifest } = project(t)
  await assert.rejects(installSite(root, noPrompt), /package-lock/)
  put('package-lock.json', {})
  put('package.json', { ...manifest, workspaces: [] })
  await assert.rejects(installSite(root, noPrompt), /工作區/)
  put('package.json', manifest)
  put('../package.json', { workspaces: ['*'] })
  await assert.rejects(installSite(root, noPrompt), /工作區/)
  put('../package.json', {})
  put('.npmrc', 'prefix=../')
  await assert.rejects(installSite(root, noPrompt), /工作區/)
  put('.npmrc', '')
  put('../other/marker', word())
  const dest = path.join(path.dirname(root), 'other')
  fs.symlinkSync(dest, path.join(root, 'node_modules'), 'junction')
  await assert.rejects(installSite(root, noPrompt), /node_modules/)
  assert.deepEqual(fs.readdirSync(dest), ['marker'])
})

test('cancel, contested lock and expired authorization leave existing dependencies alone', async (t) => {
  const { root, put } = site(t)
  put('node_modules/old', 'kept')
  assert.equal(await installSite(root, async () => false), null)
  await withThemeWriter(root, async () => {
    await assert.rejects(installSite(root, yes), /另一個工作室/)
    let revoked = false
    await assert.rejects(
      installSite(
        root,
        async () => {
          revoked = true
          return true
        },
        () => {
          if (revoked) throw Error('revoked')
        },
      ),
      /revoked/,
    )
  })
  assert.equal(fs.readFileSync(path.join(root, 'node_modules/old'), 'utf8'), 'kept')
})

test('changed approval inputs or swapped site require renewed consent', async (t) => {
  for (const name of ['package.json', 'package-lock.json', '.npmrc', 'node_modules/file']) {
    const { root, put } = site(t)
    await assert.rejects(
      installSite(root, async () => {
        put(name, ' ')
        return true
      }),
      /已變更/,
    )
  }
  const { root } = site(t)
  await assert.rejects(
    installSite(root, async () => {
      fs.renameSync(root, root + '-old')
      fs.cpSync(root + '-old', root, { recursive: true })
      return true
    }),
    /已變更/,
  )
})

test('changing a local adapter manifest invalidates approval', async (t) => {
  const { root, put, manifest } = site(t)
  put('package.json', {
    ...manifest,
    dependencies: { ...manifest.dependencies, adapter: 'file:./scripts/adapter' },
  })
  put('scripts/adapter/package.json', { version: '1.0.0' })
  await assert.rejects(
    installSite(root, async () => {
      put('scripts/adapter/package.json', { version: '2.0.0' })
      return true
    }),
    /已變更/,
  )
})

test('loss of an active lease leaves the backup for recovery instead of writing through it', async (t) => {
  const { root, put } = site(t)
  put('node_modules/old', 'kept')
  tools(t, root, ready)
  const authorize = () => {
    if (fs.existsSync(path.join(root, 'node_modules/astro'))) throw Error('revoked')
  }
  await assert.rejects(installSite(root, yes, authorize), /無法自動還原/)
  const parent = path.dirname(root)
  const backup = fs.readdirSync(parent).find((name) => name.startsWith('.asterquire-ci-'))!
  assert.equal(fs.readFileSync(path.join(parent, backup, 'previous/old'), 'utf8'), 'kept')
})

test('cleanup unlinks nested junctions without entering their targets', async (t) => {
  const { root, put } = site(t)
  put('node_modules/old', '')
  put('../other/marker', 'kept')
  const dest = path.join(path.dirname(root), 'other')
  fs.symlinkSync(dest, path.join(root, 'node_modules/shared'), 'junction')
  tools(t, root, ready)
  assert.equal((await installSite(root, yes))?.installed, true)
  assert.equal(fs.readFileSync(path.join(dest, 'marker'), 'utf8'), 'kept')
})

test('open workspace can repair mismatched packages while holding its own lease', async (t) => {
  const { root, put } = site(t)
  put('node_modules/astro/package.json', { version: '6.0.0' })
  put('node_modules/astro/bin/astro.mjs')
  tools(t, root, ready)
  let checks = 0
  await withThemeWriter(root, async () => {
    const result = await installSite(root, yes, () => {
      checks++
    })
    assert.equal(result?.astroVersion, '7.0.1')
  })
  assert.ok(checks >= 3)
})

test('failed CLI or incomplete install restores the original directory and hides raw output', async (t) => {
  for (const script of [
    ready + "\nconsole.error('private'); process.exit(1)",
    "require('node:fs').mkdirSync('node_modules')",
    ready + "\nfs.writeFileSync('.npmrc','install-links=true')",
  ]) {
    const { root, put } = site(t)
    put('node_modules/old', 'kept')
    tools(t, root, script)
    await assert.rejects(
      installSite(root, yes),
      (error) =>
        error instanceof Error &&
        /失敗|已變更/.test(error.message) &&
        !error.message.includes('private'),
    )
    assert.deepEqual(fs.readdirSync(path.join(root, 'node_modules')), ['old'])
    assert.equal(fs.readFileSync(path.join(root, 'node_modules/old'), 'utf8'), 'kept')
    assert.equal(
      fs.readdirSync(path.dirname(root)).some((f) => f.startsWith('.asterquire-ci-')),
      false,
    )
  }
})

test('real npm can install the theme-style file adapter from a local-only lockfile', async (t) => {
  const { root, put, manifest } = site(t)
  const dependencies = { astro: 'file:./adapter' }
  put('package.json', { ...manifest, dependencies })
  put('adapter/package.json', { name: 'astro', version: '7.0.1' })
  put('adapter/bin/astro.mjs')
  put('.npmrc', 'install-links=true\n')
  put('package-lock.json', {
    lockfileVersion: 3,
    packages: {
      '': { dependencies },
      'node_modules/astro': { version: '7.0.1', resolved: 'file:adapter' },
    },
  })
  assert.equal((await installSite(root, yes))?.astroVersion, '7.0.1')
})
