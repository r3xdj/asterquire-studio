const { localTools } = require('./local-tools.cjs')
const { launchStudio } = require('./launch-studio.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

// Source build only. All requests in the disposable Electron process terminate here.
async function mockGitHub(app, login) {
  await app.evaluate(({ shell, clipboard }, name) => {
    const requests = { opened: [], attempt: 0, polls: 0, copies: 0 }
    let currentCode
    const copy = (value) => {
      if (!currentCode || currentCode !== value) throw Error('Unexpected clipboard content')
      requests.copies++
      if (requests.copies === 1) throw Error('Clipboard busy')
    }
    clipboard.writeText = copy
    if (clipboard.writeText !== copy) throw Error('Could not isolate the clipboard')
    globalThis.mockRequests = requests
    const open = async (url) => {
      requests.opened.push(url)
    }
    shell.openExternal = open
    if (shell.openExternal !== open) throw Error('Could not isolate the browser')
    globalThis.fetch = async (url, init) => {
      const fresh = () => globalThis.crypto.randomUUID()
      if (url === 'https://github.com/login/device/code' && init.method === 'POST') {
        requests.attempt++
        requests.polls = 0
        const code = fresh().slice(0, 8).toUpperCase()
        currentCode = code.slice(0, 4) + '-' + code.slice(4)
        return Response.json({
          user_code: currentCode,
          device_code: fresh(),
          interval: 1,
          expires_in: requests.attempt === 2 ? 1 : 30,
        })
      }
      if (url === 'https://github.com/login/oauth/access_token' && init.method === 'POST') {
        requests.polls++
        if (requests.attempt === 3) return Response.json({ error: 'access_denied' })
        if (![4, 6].includes(requests.attempt) || requests.polls === 1)
          return Response.json({ error: 'authorization_pending' })
        return Response.json({
          access_token: fresh(),
          refresh_token: fresh(),
          expires_in: 3600,
          refresh_token_expires_in: 86400,
        })
      }
      if (url === 'https://api.github.com/user' && init.method === 'GET')
        return Response.json({ id: 1, login: name })
      throw Error('Unexpected request')
    }
  }, login)
}

async function verify() {
  assert.ok(!process.argv.includes('--packaged'))
  const main = fs.readFileSync(path.join(__dirname, '../dist/main.cjs'), 'utf8')
  assert.ok(
    main.includes('=> globalThis.fetch(...args)'),
    'Build Studio with dynamic fetch before this test',
  )
  const root = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'aq-login-'))
  const profile = path.join(root, 'profile')
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 8 })
  process.once('exit', cleanup)
  let app
  try {
    const env = localTools(root)
    delete env.ELECTRON_RUN_AS_NODE
    fs.renameSync(env.GIT_CONFIG_GLOBAL, env.GIT_CONFIG_GLOBAL + '.old')
    app = await launchStudio(profile, env, 30_000)
    const login = 'u' + randomUUID().replaceAll('-', '')
    await mockGitHub(app, login)
    const page = await app.firstWindow({ timeout: 20_000 })
    page.setDefaultTimeout(15_000)
    const account = page.locator('.githubAccount')
    const button = (name) => account.getByRole('button', { name, exact: true })
    const requests = () => app.evaluate(() => globalThis.mockRequests)
    const state = () => page.evaluate(() => window.studio.invoke('githubApp', { action: 'status' }))
    const start = async () => {
      await button('Sign in with GitHub App').click()
      await account.locator('.githubDevice code').waitFor()
    }
    await page.locator('.setupPanel .primary:enabled').waitFor()
    assert.equal(await button('GitHub App').getAttribute('aria-pressed'), 'true')
    assert.equal((await requests()).opened.length, 0)
    await button('使用 GitHub App 登入').waitFor()
    await page.getByRole('button', { name: 'English' }).click()
    assert.equal(await page.locator('.setupCommand').count(), 0)
    assert.equal(await account.getByRole('checkbox').isChecked(), false)
    await start()
    assert.equal((await requests()).opened.length, 0)
    assert.equal(await page.locator('.setupPanel .primary').isDisabled(), true)
    assert.equal((await requests()).copies, 0)
    await button('Copy code').click()
    await button('Retry copy').click()
    await button('Copied').waitFor()
    assert.equal((await requests()).copies, 2)
    await button('Open GitHub').click()
    await button('Install or choose repositories').click()
    await button('Cancel sign-in').click()
    await account.locator('.githubDevice').waitFor({ state: 'detached' })
    assert.equal((await state()).code, '')
    await assert.rejects(page.evaluate(() => window.studio.invoke('githubApp', { action: 'copy' })))
    assert.equal((await requests()).copies, 2)
    assert.deepEqual((await requests()).opened, [
      'https://github.com/login/device',
      'https://github.com/apps/asterquire-studio/installations/new',
    ])

    await start()
    await account.getByRole('alert').filter({ hasText: 'expired' }).waitFor()
    await start()
    await account.getByRole('alert').filter({ hasText: 'did not finish' }).waitFor()
    await start()
    await page.locator('.connect').waitFor()
    assert.equal((await requests()).polls, 2)
    const session = await state()
    assert.ok(session.enabled && session.login === login && !session.remembered && !session.code)
    assert.equal(fs.existsSync(path.join(profile, 'github-app-session.bin')), false)
    assert.ok(fs.existsSync(path.join(profile, 'setup-app-v1')))
    assert.equal(fs.existsSync(env.GIT_CONFIG_GLOBAL), false)
    await button('Manage sign-in').click()
    await button('Install or choose repositories').waitFor()
    await button('Reauthorize').click()
    await button('Cancel sign-in').click()
    await button('Recheck sign-in').click()
    await button('Manage sign-in').click()
    await button('Sign out of Studio').click()
    await page.locator('.setupPanel .primary:enabled').waitFor()
    assert.equal((await state()).login, '')
    fs.renameSync(env.GIT_CONFIG_GLOBAL + '.old', env.GIT_CONFIG_GLOBAL)
    await button('Git + gh').click()
    await button('Switch to Git + gh').click()
    await page.locator('.connect').waitFor()
    assert.equal((await state()).enabled, false)
    // No system keyring prompts or real credentials, even when opting in.
    await app.evaluate(({ safeStorage }) => {
      const unavailable = () => false
      safeStorage.isEncryptionAvailable = unavailable
      if (safeStorage.isEncryptionAvailable !== unavailable)
        throw Error('Could not isolate secure storage')
      if (safeStorage.getSelectedStorageBackend) {
        const backend = () => 'basic_text'
        safeStorage.getSelectedStorageBackend = backend
        if (safeStorage.getSelectedStorageBackend !== backend)
          throw Error('Could not isolate the system keyring')
      }
    })
    await button('Manage sign-in').click()
    await button('GitHub App').click()
    if (process.platform === 'linux') {
      const keyring = account.locator('[data-linux-keyring]')
      await keyring.locator('[data-keyring-current="basic_text"]').waitFor()
      assert.ok(await account.getByRole('checkbox').isDisabled())
      await keyring.locator('[data-keyring-choice="kwallet6"]').click()
      await keyring.locator('[data-keyring-next="kwallet6"]').waitFor()
      await keyring.locator('[data-keyring-choice="auto"]').click()
      await keyring.locator('[data-keyring-next="auto"]').waitFor()
      await keyring.locator('[data-keyring-check]').click()
      await keyring.locator('[data-keyring-current="basic_text"]').waitFor()
    } else await account.getByRole('checkbox').check()
    await start()
    await account.getByRole('status').filter({ hasText: 'Secure storage unavailable' }).waitFor()
    await button('Manage sign-in').waitFor()
    const memoryOnly = await state()
    assert.ok(
      memoryOnly.enabled &&
        memoryOnly.login === login &&
        !memoryOnly.remembered &&
        !memoryOnly.canRemember,
    )
    assert.equal(fs.existsSync(path.join(profile, 'github-app-session.bin')), false)
    console.log(
      'GitHub App setup, cancellation, expiry, denial, polling, sign-out and CLI return passed.',
    )
  } finally {
    if (app) await app.close().catch(() => app.process().kill())
    cleanup()
    process.off('exit', cleanup)
  }
}
verify().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
