const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { randomUUID } = require('node:crypto')
const child = require('node:child_process')
const { promisify } = require('node:util')
const helper = '!gh auth git-credential'
const repair = '本次使用 GitHub CLI'

// Electron loads this file as the test entry point. Substitute only the two
// remote probes. The real main process still checks identity, scope, consent,
// Git status and IPC payloads, and the renderer gets its normal preload.
function launchWithRemote() {
  const env = process.env
  assert.equal(env.ASTERQUIRE_OFFLINE, '1')
  assert.equal(env.GIT_ALLOW_PROTOCOL, 'file')
  assert.ok(env.LOCAL_CLI_USER && env.REVIEW_HEAD && env.REVIEW_REPO)
  const remote = { probes: 0, scoped: 0, transfers: 0, unexpected: 0 }
  globalThis.reviewRemote = remote
  const execFile = child.execFile
  const local = promisify(execFile)
  const testCommand = (...args) => execFile(...args)
  testCommand[promisify.custom] = async (exe, args, options) => {
    if (exe === 'git' && !args.includes('ls-remote') && args.some((a) => a.includes(helper))) {
      remote.unexpected++
      throw Error('Helper applied outside the remote probe')
    }
    if (exe === 'git' && args.includes('ls-remote')) {
      remote.probes++
      const reset = args.indexOf('credential.helper=')
      const index = args.indexOf(
        'credential.https://github.com/' + env.REVIEW_REPO + '.git.helper=' + helper,
      )
      if (reset > 0 && args[reset - 1] === '-c' && index > reset && args[index - 1] === '-c')
        remote.scoped++
      else
        throw Object.assign(Error('Read failed'), {
          code: 128,
          stderr: "could not read Username for 'https://github.com': terminal prompts disabled",
        })
      return { stdout: env.REVIEW_HEAD + '\trefs/heads/main\n', stderr: '' }
    }
    if (exe === 'git' && args.some((arg) => ['fetch', 'push', 'pull'].includes(arg))) {
      remote.transfers++
      throw Error('Unexpected Git transfer')
    }
    if (exe === 'gh' && args[0] === 'api' && args[1].startsWith('repos/')) {
      const metadata = {
        full_name: env.REVIEW_REPO,
        id: 1,
        visibility: 'private',
        private: true,
        permissions: { push: true },
      }
      const result =
        args[1] === 'repos/' + env.REVIEW_REPO
          ? metadata
          : args[1].includes('/rules/')
            ? []
            : { protected: false }
      return { stdout: JSON.stringify(result), stderr: '' }
    }
    return local(exe, args, options)
  }
  child.execFile = testCommand
  try {
    require('../dist/main.cjs')
  } finally {
    child.execFile = execFile
  }
}

async function verify(t) {
  const { _electron: electron } = require('playwright-core')
  const { localTools } = require('./local-tools.cjs')
  const { project, word } = await import('./temporary.ts')
  const { root, profile, put } = project(t)
  const env = localTools(path.dirname(root))
  delete env.ELECTRON_RUN_AS_NODE
  const git = (...args) =>
    child
      .execFileSync('git', args, {
        cwd: root,
        env,
        encoding: 'utf8',
        windowsHide: true,
        timeout: 12000,
        stdio: 'pipe',
      })
      .trim()
  put('package-lock.json', { lockfileVersion: 3, packages: {} })
  git('init', '--template=', '-b', 'main')
  git('add', '.')
  git('commit', '-m', word())
  env.REVIEW_REPO = env.LOCAL_CLI_USER + '/' + randomUUID()
  env.REVIEW_HEAD = git('rev-parse', 'HEAD')
  git('remote', 'add', 'origin', 'https://github.com/' + env.REVIEW_REPO + '.git')
  const other = project(t)
  git('-C', other.root, 'init', '--template=', '-b', 'main')
  const configs = () =>
    [
      path.join(root, '.git', 'config'),
      path.join(other.root, '.git', 'config'),
      env.GIT_CONFIG_GLOBAL,
    ].map((file) => ({ contents: fs.readFileSync(file), modified: fs.statSync(file).mtimeMs }))
  const original = configs()
  const unchanged = () => assert.deepEqual(configs(), original)
  const launch = () =>
    electron.launch({
      args: ['--user-data-dir=' + profile, __filename],
      env,
      chromiumSandbox: true,
      timeout: 45_000,
    })
  const connect = async (app) => {
    const page = await app.firstWindow({ timeout: 20_000 })
    page.setDefaultTimeout(20_000)
    await page.locator('#workspace').fill(root)
    await click(page.locator('.connect form'), '檢查')
    await page.locator('#trust').check()
    await page.locator('.connect form button.primary').click()
    await page.locator('[title="檢視 Git 變更與提交"]').waitFor()
    return page
  }
  const click = (area, name) => area.getByRole('button', { name, exact: true }).click()
  const goGit = (page) => page.locator('[title="檢視 Git 變更與提交"]').click()
  const check = (page) => page.evaluate(() => window.studio.invoke('gitAccess', null))
  const app = await launch()
  try {
    const page = await connect(app)
    const focused = (selector) =>
      page.waitForFunction((css) => document.activeElement?.matches(css), selector)
    const remote = () => app.evaluate(() => globalThis.reviewRemote)
    // The preview link may reveal installation, never begin it.
    await page.locator('.setupHint').click()
    // With only loopback available, the offline banner leads to the environment check.
    await focused(
      (await page.evaluate(() => navigator.onLine))
        ? '.environment .installSite button'
        : '[data-repair="environment"]',
    )
    assert.equal(fs.existsSync(path.join(root, 'node_modules')), false)
    await page.locator('.templateEditor summary').click()
    await click(page.locator('.templateEditor'), '前往私人設定庫')
    await focused('[data-repair="cloud-repo"]')

    const panel = page.locator('.gitOperations')
    const dialog = page.locator('.studioConfirm[open]')
    const https = dialog.locator('[data-review-issue="https"]')
    await goGit(page)
    await click(panel, '檢視並拉取')
    await dialog.locator('.questionRescue').click()
    await https.waitFor()
    assert.match(await https.getByRole('alert').innerText(), /HTTPS/)
    assert.equal(await https.locator('button.primary').innerText(), '檢查 GitHub 登入')
    assert.ok(await dialog.locator('.questionAccept').isDisabled())
    await click(https, '檢查 GitHub 登入')
    await focused('.githubAccount')
    await goGit(page)
    await click(panel, '查看遠端差異')
    await click(https, '前往權限檢查')
    await focused('.gitAccess[open] summary')
    const access = page.locator('.gitAccess[open]')
    await click(access, repair)
    assert.ok((await dialog.locator('#decisionDetail').innerText()).includes('@' + env.LOCAL_CLI_USER))
    await dialog.locator('.questionCancel').click()
    const cancelled = await check(page)
    assert.ok(!cancelled.sessionHelper && !cancelled.viaCli)
    assert.equal(cancelled.account, env.LOCAL_CLI_USER)
    assert.equal(cancelled.readFailure, 'https')
    assert.equal((await remote()).scoped, 0)
    unchanged()
    await click(access, '檢查 GitHub 登入')
    await focused('.githubAccount')
    assert.equal(
      (await page.evaluate(() => window.studio.invoke('githubApp', { action: 'status' }))).enabled,
      false,
    )

    await goGit(page)
    await click(panel, '查看遠端差異')
    await https.waitFor()
    const before = (await remote()).probes
    await click(https, '重新比對')
    await https.waitFor()
    assert.ok((await remote()).probes > before)
    await click(https, '前往權限檢查')
    await focused('.gitAccess[open] summary')
    await click(access, repair)
    await dialog.locator('.questionAccept').click()
    await access.getByRole('button', { name: '重新比對', exact: true }).waitFor()
    assert.equal(await access.getByRole('status').innerText(), '本次已透過 GitHub CLI 成功讀取遠端。')
    const afterTrial = (await remote()).scoped
    assert.ok(afterTrial > 0)
    const enabled = await check(page)
    assert.ok(enabled.sessionHelper && enabled.read === 'ok')
    assert.equal(enabled.account, env.LOCAL_CLI_USER)
    assert.ok((await remote()).scoped > afterTrial)
    unchanged()
    await click(access, '重新比對')
    const history = dialog.locator('[data-review-issue="history"]')
    await history.waitFor()
    assert.ok(await dialog.locator('.questionAccept').isDisabled())
    await click(history, '檢查完整下載設定')
    const scope = page.locator('.sourceSync')
    const receive = scope.getByRole('checkbox', { name: /允許完整下載/ })
    await receive.waitFor()
    await page.waitForFunction(() =>
      document.activeElement?.closest('label')?.textContent.includes('允許完整下載'),
    )
    assert.ok(await receive.isEnabled())
    assert.equal(await receive.isChecked(), false)
    assert.equal(await scope.getByRole('checkbox', { name: /上鎖原稿/ }).isChecked(), false)
    const save = scope.getByRole('button', { name: '儲存此裝置的選擇' })
    assert.ok(await save.isDisabled())
    const approved = () =>
      page.evaluate(
        async () => (await window.studio.invoke('sourceScope', { action: 'review' })).selected.receive,
      )
    assert.equal(await approved(), false)
    await receive.check()
    await save.click()
    await dialog.locator('.questionCancel').click()
    assert.equal(await approved(), false)
    await save.click()
    await dialog.locator('.questionAccept').click()
    await click(scope, '重新檢視並拉取')
    await dialog.getByText('遠端 main 沒有新的提交。', { exact: true }).waitFor()
    assert.ok(await dialog.locator('.questionAccept').isDisabled())
    await dialog.locator('.questionCancel').click()
    assert.equal(await approved(), true)
    assert.equal((await remote()).transfers, 0)
    assert.equal((await remote()).unexpected, 0)
    assert.equal(git('rev-parse', 'HEAD'), env.REVIEW_HEAD)
    assert.equal(git('status', '--porcelain'), '')
    assert.equal(fs.existsSync(path.join(root, '.git', 'FETCH_HEAD')), false)

    // A clean commit still requires the ordinary confirmation.
    await click(panel, '推送 main')
    await dialog.locator('.questionCancel').click()
    const file = 'source/_posts/from.md'
    const original = '---\r\ntitle: Start\r\n---\r\n🌕 [[targe]]'
    await page.locator('[title="設定"]').first().click()
    put(file, original)
    put('source/_posts/target.md', '---\ntitle: End\n---\nOK')
    git('add', 'source/_posts')
    git('commit', '-m', word())
    await page.waitForFunction(
      async (file) => (await window.studio.invoke('index', null)).some((e) => e.path === file),
      file,
    )
    await goGit(page)
    await click(panel, '推送 main')
    const review = page.locator('dialog.pushReview[open]')
    await review.locator('.reviewJump').waitFor()
    assert.match(await review.locator('.reviewJump').innerText(), /Start · 第 4 行/)
    assert.equal(await review.locator('.primary').count(), 0)
    await review.locator('.reviewJump').click()
    await page.waitForFunction(() => getSelection()?.toString() === 'targe')
    await goGit(page)
    await click(panel, '推送 main')
    await review.locator('select').selectOption('target')
    assert.equal(await review.locator('del').innerText(), 'targe')
    assert.equal(await review.locator('ins').innerText(), 'target')
    await click(review, '套用到編輯器')
    await page.waitForFunction(() =>
      document.querySelector('.cm-content')?.innerText.includes('[[target]]'),
    )
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), original)
    assert.equal((await remote()).transfers, 0)
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
    await page.waitForFunction(() =>
      document.querySelector('.cm-content')?.innerText.includes('[[targe]]'),
    )
  } finally {
    await app.close().catch(() => app.process().kill())
  }
  unchanged()
  const reopened = await launch()
  try {
    const page = await connect(reopened)
    await goGit(page)
    await page.locator('.gitAccess summary').click()
    await page.locator('.gitAccess dl dd').first().waitFor()
    const fresh = await check(page)
    assert.ok(!fresh.sessionHelper && !fresh.viaCli && fresh.readFailure === 'https')
    assert.equal(fresh.account, env.LOCAL_CLI_USER)
    const remote = await reopened.evaluate(() => globalThis.reviewRemote)
    assert.equal(remote.scoped, 0)
    assert.equal(remote.unexpected, 0)
    assert.equal(remote.transfers, 0)
    await page.locator('.gitAccess').getByRole('button', { name: repair }).waitFor()
  } finally {
    await reopened.close().catch(() => reopened.process().kill())
  }
  unchanged()
}

if (process.type === 'browser') launchWithRemote()
else
  require('node:test').test('Session-only HTTPS sign-in, history review and explicit approval', verify)
