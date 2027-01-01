import { test } from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { randomBytes, createHash } from 'node:crypto'
import { selectRelease, Updates } from '../src/main/updates'
import { renderReleaseNotes } from '../src/ui/release-markdown'
import { catalog, describeBadge, domains, tools } from '../src/shared/profile-icons'
import { about } from '../src/shared/blog-v1'

const bytes = randomBytes(128)
const baseline = '0.1.0-beta'
function publish(version: string) {
  const name = 'Asterquire-Studio-' + version + '-windows-x64-setup.exe'
  return {
    draft: false,
    prerelease: version.includes('-'),
    tag_name: 'v' + version,
    assets: [
      {
        name,
        size: bytes.length,
        digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
        state: 'uploaded',
        browser_download_url:
          'https://github.com/r3xdj/asterquire-studio/releases/download/v' + version + '/' + name,
      },
    ],
  }
}
test('Release notes render both languages, formatting and trusted links without loading images', () => {
  const url = 'https://github.com/r3xdj/asterquire-studio/releases'
  const body = [
    '## News',
    '',
    '> [!IMPORTANT]',
    '> **Read first**',
    '',
    '- [Open](' + url + ')',
    '- `npm ci`',
    '',
    '![Image](https://example.org/image.png)',
    '<b>text</b> [other](https://example.org/)',
    '',
    'text '.repeat(1024),
    '## 更新內容',
  ].join('\n')
  const update = selectRelease([{ ...publish('0.2.0-beta'), body }], baseline, 'windows', 'x64')
  const html = renderReleaseNotes(update!.notes)
  assert.match(html, /<h2>News<\/h2>/)
  assert.match(html, /<strong>IMPORTANT<\/strong>/)
  assert.match(html, /<strong>Read first<\/strong>/)
  assert.match(html, /<li><a href="https:\/\/github.com\/r3xdj\/asterquire-studio\/releases"/)
  assert.match(html, /<code>npm ci<\/code>/)
  assert.match(html, /<h2>更新內容<\/h2>/)
  assert.doesNotMatch(html, /<img|<b>|example\.org/)
})

test('Channel, order, release ownership, architecture and staged availability', () => {
  const stable = publish('0.1.0'),
    next = publish('0.1.1-beta.10')
  const list = [publish('0.1.1-beta.2'), stable, next]
  const choose = (rows: unknown) => selectRelease(rows, baseline, 'windows', 'x64')
  assert.equal(choose(list)?.version, '0.1.1-beta.10')
  assert.equal(selectRelease(list, '0.1.0', 'windows', 'x64'), undefined)
  assert.equal(choose([{ ...next, draft: true }]), undefined)
  assert.equal(choose([publish(baseline)]), undefined)
  assert.ok(choose(list)?.file)
  assert.equal(selectRelease(list, baseline, 'windows', 'arm64')?.file, undefined)
  assert.equal(selectRelease(list, baseline, 'appimage', 'x64')?.file, undefined)
  next.assets[0].browser_download_url += '?redirect'
  assert.equal(choose(list)?.file, undefined)
  assert.ok(choose(list)?.url)
})
test('Apple Silicon waits for its official DMG and leaves downloads to the browser', async (ctx) => {
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'mac-updates-'))
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const version = '0.1.1-beta.1'
  const row = publish(version)
  const client = new Updates(dir, baseline, 'dmg', 'arm64', async (url) => {
    assert.ok(String(url).startsWith('https://api.github.com/'))
    return Response.json([row])
  })
  const open = async () => assert.fail('Unexpected browser launch')
  const show = () => assert.fail('Unexpected downloaded file')
  const waiting = await client.run('start', open, show)
  assert.equal(waiting.state, 'waiting')
  assert.equal(waiting.notify, false)
  const dmg = row.assets[0]
  dmg.name = 'Asterquire-Studio-' + version + '-macos-arm64.dmg'
  dmg.browser_download_url = dmg.browser_download_url.replace(
    'windows-x64-setup.exe',
    'macos-arm64.dmg',
  )
  const ready = await client.run('check', open, show)
  assert.equal(ready.state, 'available')
  assert.equal(ready.notify, true)
  assert.equal(ready.available?.file, undefined)
  assert.equal((await client.run('download', open, show)).downloaded, false)
  assert.equal(selectRelease([row], baseline, 'dmg', 'x64')?.installerReady, false)
  assert.equal(selectRelease([row], baseline, 'windows', 'x64')?.installerReady, false)
  dmg.browser_download_url += '?unexpected'
  assert.equal((await client.run('check', open, show)).state, 'waiting')
})
test('Linux package managers never receive the AppImage download', () => {
  const release = publish('0.1.0')
  const file = release.assets[0]
  file.name = file.name.replace('windows-x64-setup.exe', 'linux-x64.AppImage')
  file.browser_download_url = file.browser_download_url.replace(
    'windows-x64-setup.exe',
    'linux-x64.AppImage',
  )
  assert.equal(selectRelease([release], baseline, 'appimage', 'x64')?.file?.name, file.name)
  for (const source of ['pacman', 'deb', 'rpm'] as const) {
    const update = selectRelease([release], baseline, source, 'x64')
    assert.equal(update?.version, release.tag_name.slice(1))
    assert.equal(update?.file, undefined)
  }
})

test('Update interruption, corrupt data, cache integrity and preference recovery', async (ctx) => {
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'updates-'))
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const prefs = path.join(dir, 'updates.json')
  fs.writeFileSync(prefs, JSON.stringify({ schema: 0, skipped: baseline }))
  const rows = [publish('0.2.0-beta')]
  let status = 200,
    target = bytes.subarray(0, 50)
  const checker = () =>
    new Updates(dir, baseline, 'windows', 'x64', async (url) => {
      if (status !== 200) return new Response(null, { status })
      return String(url).includes('api.github.com')
        ? Response.json(rows)
        : new Response(new Uint8Array(target))
    })
  const client = checker()
  const run = (action: Parameters<Updates['run']>[0]) =>
    client.run(
      action,
      async () => assert.fail(),
      () => assert.fail(),
    )
  assert.equal((await run('start')).state, 'available')
  assert.equal((await run('download')).state, 'failed')
  target = randomBytes(bytes.length)
  assert.equal((await run('download')).state, 'failed')
  assert.deepEqual(fs.readdirSync(path.join(dir, 'updates')), [])
  target = bytes
  assert.equal((await run('download')).state, 'saved')
  assert.equal((await run('skip')).notify, false)
  assert.equal(
    (
      await checker().run(
        'start',
        async () => {},
        () => {},
      )
    ).notify,
    false,
  )
  status = 429
  assert.equal((await run('check')).state, 'rate')
  status = 503
  assert.equal((await run('check')).state, 'offline')
  const future = JSON.stringify({ schema: 2 })
  fs.writeFileSync(prefs, future)
  assert.equal(checker().snapshot().readOnly, true)
  assert.equal(fs.readFileSync(prefs, 'utf8'), future)
})

test('Launch checks once, ignores only the chosen version and keeps manual release access', async (ctx) => {
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'updates-check-'))
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const rows = [publish('0.2.0-beta.1')]
  const requests: string[] = []
  const opened: string[] = []
  const restart = () => {
    const client = new Updates(dir, baseline, 'windows', 'x64', async (url) => {
      requests.push(String(url))
      return Response.json(rows)
    })
    return (action: Parameters<Updates['run']>[0]) =>
      client.run(
        action,
        async (url) => {
          opened.push(url)
        },
        () => assert.fail(),
      )
  }
  const first = restart()
  const pending = first('start')
  assert.ok((await first('start')).busy)
  assert.ok((await pending).notify)
  await first('start')
  assert.equal(requests.length, 1)
  assert.equal((await first('skip')).ignored, '0.2.0-beta.1')
  const second = restart()
  assert.equal((await second('start')).notify, false)
  const manual = await second('check')
  assert.equal(manual.notify, false)
  assert.equal(manual.available?.version, '0.2.0-beta.1')
  assert.deepEqual(opened, [])
  await second('open')
  assert.deepEqual(opened, ['https://github.com/r3xdj/asterquire-studio/releases/tag/v0.2.0-beta.1'])
  assert.ok((await second('unskip')).notify)
  const third = restart()
  assert.ok((await third('start')).notify)
  await third('skip')
  rows.push(publish('0.2.0-beta.2'))
  const newer = await restart()('start')
  assert.equal(newer.available?.version, '0.2.0-beta.2')
  assert.ok(newer.notify)
  assert.ok(
    requests.every((url) =>
      url.startsWith('https://api.github.com/repos/r3xdj/asterquire-studio/releases?'),
    ),
  )
  assert.equal(fs.existsSync(path.join(dir, 'updates')), false)
})

test('Viewing keeps reminders on across restarts, including when GitHub is unavailable', async (ctx) => {
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'updates-view-'))
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const prefs = path.join(dir, 'updates.json')
  fs.writeFileSync(prefs, JSON.stringify({
    schema: 1, skip: '', snooze: Date.now() + 86_400_000, automatic: false,
  }))
  const rows = [publish('0.2.0-beta.1')]
  let status = 200
  const open = async (url: string) =>
    assert.equal(url, 'https://github.com/r3xdj/asterquire-studio/releases/tag/v0.2.0-beta.1')
  const restart = (current = baseline) => {
    const client = new Updates(dir, current, 'windows', 'x64', async () =>
      status === 200 ? Response.json(rows) : new Response(null, { status }))
    return (action: Parameters<Updates['run']>[0]) => client.run(action, open, () => assert.fail())
  }
  const launch = restart()
  assert.ok((await launch('start')).notify)
  assert.ok((await launch('open')).notify)
  assert.ok((await restart()('start')).notify)
  status = 503
  const offline = restart()
  const known = await offline('start')
  assert.ok(known.notify && known.cached)
  assert.equal(known.available?.file, undefined)
  await offline('open')
  assert.equal((await restart('0.2.0-beta.1')('start')).notify, false)
  status = 429
  assert.ok((await restart()('start')).notify)
  await offline('skip')
  assert.equal((await restart()('start')).notify, false)
  status = 200
  assert.equal((await restart()('start')).notify, false)
  rows.push(publish('0.2.0-beta.2'))
  assert.ok((await restart()('start')).notify)
  rows.length = 0
  assert.equal((await restart()('start')).notify, false)
  status = 503
  assert.equal((await restart()('start')).notify, false)
})

test('Profile catalog and custom badges survive schema round trips', () => {
  assert.ok(domains.length >= 30 && tools.length >= 50)
  for (const key of catalog.keys()) {
    const icon = describeBadge(key)
    assert.ok(icon.path || icon.symbol)
    assert.match(icon.color, /^#[a-f0-9]{6}$/i)
  }
  for (const field of [about.shape.skills, about.shape.fields]) {
    const name = randomBytes(8).toString('hex')
    const entries = [
      ...catalog.keys(),
      { name, icon: tools.at(0), color: '#987654', extra: name },
      { name, symbol: '✦' },
      { name, image: '/img/' + name + '.png' },
    ]
    assert.deepEqual(field.parse(entries), entries)
    for (const image of ['/img/../x.png', '//example.org/x.svg', 'file:///x.png', '/img/x.html'])
      assert.ok(!field.safeParse([{ name, image }]).success)
  }
})
