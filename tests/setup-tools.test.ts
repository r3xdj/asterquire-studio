import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setApp } from '../src/main/app-session'
import { toolSetup } from '../src/main/setup-tools'

type Host = Parameters<typeof toolSetup>[0]
type Setup = ReturnType<typeof toolSetup>
type Tool = Parameters<Setup>[0]
type Report = Parameters<Setup>[1]
const source = {
  Name: 'winget',
  Type: 'Microsoft.PreIndexed.Package',
  Arg: 'https://cdn.winget.microsoft.com/cache',
  Identifier: 'Microsoft.Winget.Source_8wekyb3d8bbwe',
  Data: 'Microsoft.Winget.Source_8wekyb3d8bbwe',
}
const installer =
  'C:\\Program Files\\WindowsApps\\Microsoft.DesktopAppInstaller_1.2.3.4_x64__8wekyb3d8bbwe'
const metadata = {
  git: '[Git.Git]\nhttps://github.com/git-for-windows/git/releases/download/v2.53.0.windows.1/Git-2.53.0-64-bit.exe',
  gh: '[GitHub.cli]\nhttps://github.com/cli/cli/releases/download/v2.108.0/gh_2.108.0_windows_amd64.msi',
  node: '[OpenJS.NodeJS.24]\nhttps://nodejs.org/dist/v24.24.0/node-v24.24.0-x64.msi',
}
function mock(tool: Tool, platform = 'win32', arch = 'x64') {
  const commands: Parameters<Host['run']>[] = [],
    prompts: string[] = [],
    urls: string[] = []
  const secret = randomUUID(),
    initial = randomUUID()
  const settings = {
    source: JSON.stringify(source),
    manager: installer,
    description: metadata[tool],
    installed: false,
    allow: true,
    fail: false,
    available: true,
    brewList: '',
    dryRun: 'Would install ' + (tool === 'node' ? 'node@24' : tool),
  }
  const host: Host = {
    platform,
    arch,
    env: { PATH: initial, GH_TOKEN: secret, NODE_OPTIONS: secret, HOMEBREW_BOTTLE_DOMAIN: secret },
    exists: () => settings.installed,
    trusted: () => settings.available,
    async run(...call) {
      commands.push(call)
      const [exe, args] = call
      if (exe.endsWith('powershell.exe')) return settings.manager
      if (args[0] === 'source') return settings.source
      if (args[0] === 'show') return settings.description
      if (args[0] === 'list') return settings.brewList
      if (args.includes('--dry-run')) return settings.dryRun
      if (args[0] === 'install') {
        if (settings.fail) throw Object.assign(Error(secret), { stderr: secret })
        settings.installed = true
        return ''
      }
      throw Error('Unexpected operation')
    },
  }
  const setup = toolSetup(host)
  const run = (report: Partial<Report> = {}) =>
    setup(
      tool,
      {
        appMode: false,
        git: '',
        gh: '',
        compatible: false,
        systemNode: '',
        activeNode: '',
        bundled: false,
        npm: '',
        ...report,
      } as Report,
      async (message) => {
        prompts.push(message)
        return settings.allow
      },
      async (url) => {
        urls.push(url)
      },
    )
  return { commands, prompts, urls, settings, host, run, initial, secret }
}
test('Windows verifies App Installer, Microsoft source and exact package before adding one process path', async () => {
  for (const tool of ['git', 'gh', 'node'] as const) {
    const { commands, prompts, urls, host, run, initial, secret } = mock(tool)
    assert.equal(await run(), 'installed')
    assert.equal(prompts.length, 1)
    assert.equal(commands.length, 4)
    assert.ok(commands[0][0].endsWith('\\WindowsPowerShell\\v1.0\\powershell.exe'))
    assert.ok(commands[0][1].includes('-NoProfile'))
    assert.deepEqual(commands[1][1].slice(0, 3), ['source', 'export', 'winget'])
    const id = { git: 'Git.Git', gh: 'GitHub.cli', node: 'OpenJS.NodeJS.24' }[tool]
    const args = [
      '--id',
      id,
      '--exact',
      '--source',
      'winget',
      ...(tool === 'node' ? ['--version', '24.24.0'] : []),
      '--disable-interactivity',
    ]
    assert.deepEqual(commands[2][1], ['show', ...args])
    assert.deepEqual(commands[3][1], ['install', ...args, '--no-upgrade'])
    assert.ok(prompts[0].includes(commands[3][1].join(' ')))
    assert.ok(commands.slice(1).every(([exe]) => exe === installer + '\\winget.exe'))
    assert.ok(commands.every((call) => call[3] > 0 && call[3] <= 600000))
    assert.ok(!JSON.stringify(commands).includes(secret))
    assert.ok(host.env.PATH?.startsWith(initial + ';C:\\Program Files\\'))
    assert.equal(urls.length, 0)
  }
})
test('an unverifiable source, manager, Node version or MSI URL opens the official archive, never a floating release', async () => {
  for (const override of [
    { source: JSON.stringify({ ...source, Arg: 'https://example.invalid/' }) },
    { source: 'bad response' },
    { manager: 'C:\\other\\winget' },
    { description: metadata.node.replaceAll('24.24.0', '24.22.3') },
    { description: metadata.node.replace('nodejs.org', 'example.invalid') },
    { description: metadata.node.replace('https://', 'https://example.invalid/https://') },
    { description: '' },
    { available: false },
  ]) {
    const x = mock('node')
    Object.assign(x.settings, override)
    assert.equal(await x.run({ compatible: true, bundled: true, activeNode: 'v24.24.0' }), 'opened')
    assert.deepEqual(x.urls, ['https://nodejs.org/en/download/archive/v24.24.0'])
    assert.ok(!x.commands.some(([, args]) => args[0] === 'install'))
    assert.equal(x.host.env.PATH, x.initial)
  }
})
test('existing tools, cancelled requests and App-mode gh cannot invoke an installer', async () => {
  for (const [tool, report] of [
    ['git', { git: 'installed' }],
    ['gh', { gh: 'installed' }],
    ['gh', { appMode: true }],
    ['node', { compatible: true, npm: 'installed' }],
  ] as const) {
    const x = mock(tool)
    assert.equal(await x.run(report), 'cancelled')
    assert.equal(x.commands.length + x.prompts.length + x.urls.length, 0)
  }
  for (const tool of ['git', 'gh', 'node'] as const) {
    const x = mock(tool)
    x.settings.allow = false
    assert.equal(await x.run(), 'cancelled')
    assert.equal(x.commands.length + x.urls.length, 0)
    assert.equal(x.host.env.PATH, x.initial)
  }
  const x = mock('git')
  x.settings.installed = true
  assert.equal(await x.run(), 'installed')
  assert.equal(x.commands.length, 0)
  assert.equal(x.host.env.PATH, x.initial + ';C:\\Program Files\\Git\\cmd')
  assert.equal(await x.run(), 'opened')
  assert.equal(x.host.env.PATH, x.initial + ';C:\\Program Files\\Git\\cmd')
  const old = mock('node')
  assert.equal(await old.run({ systemNode: 'v22.0.0', activeNode: 'v22.0.0' }), 'opened')
  assert.equal(old.commands.length, 0)
  assert.equal(old.host.env.PATH, old.initial)
})
test('stale CLI approval cannot install after switching to App mode, and invalid IDs never run', async (t) => {
  t.after(() => setApp(undefined))
  const x = mock('gh')
  const setup = toolSetup(x.host)
  const report = { appMode: false, gh: '' } as Report
  await assert.rejects(
    setup(
      randomUUID() as Tool,
      report,
      async () => true,
      async () => {},
    ),
  )
  const result = await setup(
    'gh',
    report,
    async () => {
      setApp({ enabled: true } as Parameters<typeof setApp>[0])
      return true
    },
    async () => {
      throw Error('Unexpected browser call')
    },
  )
  assert.equal(result, 'cancelled')
  assert.equal(x.commands.length, 0)
  assert.equal(x.host.env.PATH, x.initial)
})
test('Apple Silicon uses the fixed Homebrew formula without refreshing or upgrading existing installations', async () => {
  for (const tool of ['git', 'gh', 'node'] as const) {
    const x = mock(tool, 'darwin', 'arm64')
    assert.equal(await x.run(), 'installed')
    const [exe, args, env] = x.commands.at(-1)!
    assert.equal(exe, '/opt/homebrew/bin/brew')
    assert.deepEqual(args, [
      'install',
      '--formula',
      'homebrew/core/' + (tool === 'node' ? 'node@24' : tool),
    ])
    assert.equal(env.HOMEBREW_NO_AUTO_UPDATE, '1')
    assert.equal(env.HOMEBREW_NO_INSTALL_UPGRADE, '1')
    assert.ok(!JSON.stringify(x.commands).includes(x.secret))
    assert.ok(x.host.env.PATH?.startsWith(x.initial + ':/opt/homebrew/opt/'))
  }
  for (const settings of [
    { brewList: 'node@22 22.0.0' },
    { dryRun: 'Would upgrade' },
    { available: false },
  ]) {
    const x = mock('node', 'darwin', 'arm64')
    Object.assign(x.settings, settings)
    assert.equal(await x.run(), 'opened')
    assert.ok(x.commands.every(([, args]) => args[0] !== 'install' || args.includes('--dry-run')))
  }
})
test('Linux, other platforms and Intel macOS open only fixed official pages; install failures hide logs', async () => {
  for (const [system, tool, url] of [
    ['linux', 'git', 'https://git-scm.com/install/'],
    ['darwin', 'gh', 'https://cli.github.com/'],
    ['freebsd', 'node', 'https://nodejs.org/en/download/archive/v24.24.0'],
  ] as const) {
    const x = mock(tool, system)
    assert.equal(await x.run(), 'opened')
    assert.equal(x.commands.length, 0)
    assert.deepEqual(x.urls, [url])
    assert.ok(x.prompts[0].includes(url))
  }
  const x = mock('git')
  x.settings.fail = true
  await assert.rejects(
    x.run(),
    (err) => err instanceof Error && !err.message.includes(x.secret) && !('stderr' in err),
  )
  assert.equal(x.host.env.PATH, x.initial)
})
