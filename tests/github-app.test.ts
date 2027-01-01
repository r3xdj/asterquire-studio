import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { GithubApp, type Vault } from '../src/main/github-app'
import { temporary } from './temporary'

const value = () => randomUUID().replaceAll('-', '')
const grant = () => ({
  access_token: value(),
  refresh_token: value(),
  expires_in: 100,
  refresh_token_expires_in: 300,
  token_type: 'bearer',
})
const fail = (code: string) => (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === code
const response = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers })
type Reply = (url: string, init: RequestInit) => Response | Promise<Response>

// A disposable vault stores only opaque handles on disk. No system credential
// service or live network operation is available to these tests.
function deviceSetup(t: TestContext) {
  const profile = temporary(t)
  const vaultData = new Map<string, string>()
  let probes = 0
  const vault: Vault = {
    isEncryptionAvailable: () => {
      probes++
      return true
    },
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (plain) => {
      const handle = value()
      vaultData.set(handle, plain)
      return Buffer.from(handle)
    },
    decryptString: (bytes) => vaultData.get(bytes.toString())!,
  }
  const identity = { id: 1 + Math.floor(Math.random() * 100000), login: 'u' + value().slice(0, 10) }
  const device = {
    device_code: value(),
    user_code: value().slice(0, 4).toUpperCase() + '-' + value().slice(0, 4).toUpperCase(),
    verification_uri: 'https://github.com/login/device',
    interval: 5,
    expires_in: 900,
  }
  const session = grant()
  const calls: { url: string; init: RequestInit }[] = []
  const replies: Reply[] = []
  function queue(...items: unknown[]) {
    for (const item of items) replies.push(() => (item instanceof Response ? item : response(item)))
  }
  const request: typeof fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    const action = replies.shift()
    if (!action) throw Error('Unexpected request')
    return action(String(url), init)
  }
  const open = () => new GithubApp(profile, vault, request)
  const app = open()
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() })
  const advance = (seconds = 5) => t.mock.timers.tick(seconds * 1000)
  const saved = () =>
    fs
      .readdirSync(profile)
      .map((f) => fs.readFileSync(path.join(profile, f), 'utf8'))
      .join('\n')
  async function authorize(remember = true) {
    queue(device, session, identity)
    await app.start(remember)
    advance()
    await app.poll()
  }
  return {
    profile,
    vault,
    probes: () => probes,
    identity,
    device,
    session,
    calls,
    replies,
    queue,
    open,
    app,
    advance,
    saved,
    authorize,
  }
}

test('device flow enforces minimum polling interval, slowdown and public status only', async (t) => {
  const { app, session, device, identity, queue, calls, advance, saved, probes } = deviceSetup(t)
  assert.equal(app.status().enabled, false)
  assert.equal(probes(), 0)
  queue(
    device,
    { error: 'authorization_pending' },
    { error: 'slow_down', interval: 10 },
    session,
    identity,
  )
  await app.start(false)
  assert.equal(app.enabled, true)
  assert.equal(app.status().expiresAt, Date.now() + 900000)
  assert.equal(app.status().interval, 5000)
  assert.equal(app.status().code, device.user_code)
  assert(!JSON.stringify(app.status()).includes(device.device_code))
  await app.poll()
  assert.equal(calls.length, 1)
  advance()
  await Promise.all([app.poll(), app.poll()])
  assert.equal(calls.length, 2)
  advance()
  assert.equal((await app.poll()).interval, 10000)
  advance()
  await app.poll()
  assert.equal(calls.length, 3)
  advance()
  await Promise.all([app.poll(), app.poll()])
  assert.equal(calls.length, 5)
  assert.equal(probes(), 0)
  assert.equal(app.login, identity.login)
  assert.equal(app.userId, identity.id)
  assert.equal(app.status().code, '')
  assert.equal(app.authenticated, true)
  assert.equal(app.status().remembered, false)
  assert.deepEqual(
    calls.map((c) => c.url),
    [
      'https://github.com/login/device/code',
      ...Array(3).fill('https://github.com/login/oauth/access_token'),
      'https://api.github.com/user',
    ],
  )
  for (const { url, init } of calls) {
    assert.equal(init.redirect, 'manual')
    assert.equal(init.credentials, 'omit')
    if (url.startsWith('https://github.com/')) {
      assert.equal(init.method, 'POST')
      assert(!new URLSearchParams(String(init.body)).has('client_secret'))
      assert(!new Headers(init.headers).has('authorization'))
    } else
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer ' + session.access_token)
  }
  for (const confidential of [
    session.access_token,
    session.refresh_token,
    device.device_code,
    device.user_code,
    identity.login,
  ]) {
    assert(!saved().includes(confidential))
  }
})

test('encrypted restart, single refresh, account verification and explicit CLI selection', async (t) => {
  const { app, authorize, session, device, identity, queue, advance, open, saved, calls } =
    deviceSetup(t)
  await authorize()
  assert(app.status().remembered)
  assert(!saved().includes(session.access_token))
  assert(!saved().includes(session.refresh_token))
  assert(!saved().includes(identity.login))
  const restored = open()
  assert.equal(restored.login, identity.login)
  advance(102)
  const replacement = grant()
  queue(replacement, identity)
  const values = await Promise.all([restored.token(), restored.token(), restored.api('/user')])
  assert.deepEqual(values, [replacement.access_token, replacement.access_token, identity])
  const refresh = calls.filter(
    (c) => new URLSearchParams(String(c.init.body)).get('grant_type') === 'refresh_token',
  )
  assert.equal(refresh.length, 1)
  assert.equal(
    new URLSearchParams(String(refresh[0].init.body)).get('refresh_token'),
    session.refresh_token,
  )
  assert(!new URLSearchParams(String(refresh[0].init.body)).has('client_secret'))
  const current = open()
  queue(identity)
  assert.equal(await current.token(), replacement.access_token)
  await current.logout()
  assert.equal(open().enabled, true)
  assert.equal(open().authenticated, false)
  assert.equal(current.userId, 0)
  await assert.rejects(current.token(), fail('EAUTH'))
  await current.useCli()
  assert.equal(open().enabled, false)
  assert(!saved().includes(device.device_code))
})

test('rejected, cancelled or mismatched replacement never overwrites the existing identity', async (t) => {
  const { app, authorize, device, identity, queue, advance, open } = deviceSetup(t)
  await authorize()
  queue(device, grant(), { ...identity, id: identity.id + 1 })
  await app.start(true, identity.id)
  assert.equal(app.login, identity.login)
  advance()
  await assert.rejects(app.poll(), fail('EMISMATCH'))
  assert.equal(app.status().code, '')
  queue(device, { error: 'access_denied' })
  await app.start(false, identity.id)
  advance()
  await assert.rejects(app.poll(), fail('EDENIED'))
  queue(device)
  await app.start(false, identity.id)
  await app.cancel()
  assert.equal(app.status().code, '')
  queue(device)
  await app.start(false, identity.id)
  advance(901)
  await assert.rejects(app.poll(), fail('EEXPIRED'))
  assert.equal(app.userId, identity.id)
  assert.equal(app.login, '')
  assert(!app.authenticated)
  assert.equal(open().userId, identity.id)
  await assert.rejects(app.start(true, identity.id + 1), fail('EMISMATCH'))
})

function lateResponse() {
  let resolve!: (result: Response) => void
  const promise = new Promise<Response>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

test('memory-only when credentials cannot be encrypted, even after a remembered session', async (t) => {
  const { app, authorize, open, vault, saved, session } = deviceSetup(t)
  await authorize()
  vault.getSelectedStorageBackend = () => 'basic_text'
  await authorize()
  assert(app.authenticated)
  assert(!app.status().remembered)
  assert(!app.status().canRemember)
  assert(open().enabled)
  assert(!open().authenticated)
  vault.getSelectedStorageBackend = () => 'kwallet6'
  vault.encryptString = () => {
    throw Error(session.access_token)
  }
  await authorize()
  assert(!open().authenticated)
  assert(!saved().includes(session.access_token))
  vault.isEncryptionAvailable = () => false
  await authorize()
  assert(!open().authenticated)
})

test('only fixed GitHub hosts, user installation lists and repository paths can receive a token', async (t) => {
  const { app, authorize, calls, queue, replies, session, advance } = deviceSetup(t)
  await authorize(false)
  const count = calls.length
  for (const bad of [
    'https://example.invalid/user',
    '//example.invalid',
    '/user/other',
    '/repos/a/..',
    '/repos/./b',
    '/repos/a/b/../c',
    '/repos/a/b/%2e%2e',
    '/repos/a/b#x',
    '/repos/a/b\\c',
    '/user/installations/0/repositories',
    '/user/installations?page=-1',
  ]) {
    await assert.rejects(app.api(bad), fail('EINVAL'))
  }
  assert.equal(calls.length, count)
  const paths = [
    '/repos/a/b',
    '/repos/a/b/branches/main',
    '/user/installations?per_page=100&page=1',
    '/user/installations/123/repositories?per_page=100&page=2',
  ]
  for (const endpoint of paths) {
    queue({ ok: true })
    assert.deepEqual(await app.api(endpoint), { ok: true })
    assert.equal(calls.at(-1)?.url, 'https://api.github.com' + endpoint)
    assert.equal(calls.at(-1)?.init.method, 'GET')
  }
  replies.push(async () => {
    throw Error(session.refresh_token)
  })
  await assert.rejects(
    app.api('/user'),
    (e) => fail('ENETUNREACH')(e) && !String(e).includes(session.refresh_token),
  )
  for (const [status, code] of [
    [403, 'EACCES'],
    [404, 'ENOENT'],
    [302, 'EBADRESPONSE'],
    [429, 'ERATELIMIT'],
  ] as const) {
    queue(
      response({ message: session.access_token }, status, {
        'retry-after': status === 429 ? '15' : '',
      }),
    )
    await assert.rejects(
      app.api(paths[0]),
      (e) => fail(code)(e) && !String(e).includes(session.access_token),
    )
  }
  const limited = calls.length
  await assert.rejects(app.api(paths[0]), fail('ERATELIMIT'))
  assert.equal(calls.length, limited)
  advance(16)
  queue({ ok: true })
  await app.api(paths[0])
})

test('refresh rejects a changed account and keeps its previous binding while signed out', async (t) => {
  const { app, open, authorize, queue, identity } = deviceSetup(t)
  await authorize()
  queue(response({}, 401), grant(), { ...identity, id: identity.id + 1 })
  await assert.rejects(app.api('/repos/a/b'), fail('EMISMATCH'))
  for (const current of [app, open()]) {
    assert.equal(current.userId, identity.id)
    assert.equal(current.login, '')
    assert(!current.authenticated)
    await assert.rejects(current.token(), fail('EAUTH'))
  }
})

test('late device approvals and delayed refreshes cannot undo cancellation or logout', async (t) => {
  const { app, device, queue, replies, advance, authorize, open } = deviceSetup(t)
  queue(device)
  await app.start(true)
  advance()
  const delayed = lateResponse()
  replies.push(() => delayed.promise)
  const polling = app.poll()
  await app.cancel()
  delayed.resolve(response(grant()))
  await assert.rejects(polling, fail('ECANCELED'))
  assert(!app.authenticated)
  await authorize()
  advance(110)
  const late = lateResponse()
  replies.push(() => late.promise)
  const refreshing = app.token()
  await app.logout()
  late.resolve(response(grant()))
  await assert.rejects(refreshing, fail('ECANCELED'))
  assert(!app.authenticated)
  assert(!open().authenticated)
})

test('a rotated pair is withheld after an offline identity check and saved only after validation', async (t) => {
  const { app, authorize, advance, identity, queue, open, replies, calls, saved } = deviceSetup(t)
  await authorize()
  const renewed = grant()
  advance(105)
  queue(renewed)
  replies.push(async () => {
    throw Error(renewed.refresh_token)
  })
  await assert.rejects(app.token(), fail('ENETUNREACH'))
  assert(!saved().includes(renewed.refresh_token))
  queue(identity, identity)
  assert.equal(await app.token(), renewed.access_token)
  assert.equal(await open().token(), renewed.access_token)
  assert.equal(calls.filter((c) => String(c.init.body).includes('grant_type=refresh_token')).length, 1)
})

test('poll deadline cancels an unresponsive transport without leaking credentials', async (t) => {
  const { app, device, queue, advance, replies } = deviceSetup(t)
  queue(device)
  await app.start(false)
  advance()
  replies.push(() => new Promise<Response>(() => {}))
  const expired = assert.rejects(app.poll(), fail('ENETUNREACH'))
  advance(16)
  await expired
  assert.equal(app.status().code, '')
  assert.equal(app.enabled, true)
})

test('malformed authorization data and damaged storage never authorize a different account', async (t) => {
  const { app, device, authorize, profile, queue, advance, open } = deviceSetup(t)
  queue({ ...device, verification_uri: 'https://example.invalid' })
  await assert.rejects(app.start(false), fail('EBADRESPONSE'))
  assert.equal(app.status().code, '')
  queue(device, { ...grant(), scope: value() })
  await app.start(true)
  advance()
  await assert.rejects(app.poll(), fail('EBADRESPONSE'))
  assert(!app.authenticated)
  await authorize()
  fs.writeFileSync(path.join(profile, 'github-app-session.bin'), value())
  assert(open().enabled)
  assert(!open().authenticated)
  fs.writeFileSync(path.join(profile, 'github-app-mode.json'), value())
  assert(open().enabled)
  assert(!open().authenticated)
})

test('the default request handler follows the current main-process fetch implementation', async (t) => {
  const { profile, vault, device } = deviceSetup(t)
  t.mock.method(globalThis, 'fetch', async () => {
    throw Error('no transport')
  })
  const app = new GithubApp(profile, vault)
  t.mock.method(globalThis, 'fetch', async () => response(device))
  await app.start(false)
  assert.equal(app.status().code, device.user_code)
})
