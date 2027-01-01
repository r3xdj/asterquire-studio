const { localTools } = require('./local-tools.cjs')
const { launchStudio } = require('./launch-studio.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

async function verify() {
  const root = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'aq-setup-'))
  const profile = path.join(root, 'profile')
  let app
  const close = async () => {
    if (app) await app.close().catch(() => app.process().kill())
    app = null
  }
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 8 })
  const stop = async () => {
    await close()
    process.exit(1)
  }
  process.once('exit', cleanup)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    const env = localTools(root)
    delete env.ELECTRON_RUN_AS_NODE
    const launch = async () => {
      app = await launchStudio(profile, env, 30_000)
      const page = await app.firstWindow({ timeout: 20_000 })
      page.setDefaultTimeout(20_000)
      return page
    }

    const config = env.GIT_CONFIG_GLOBAL
    fs.renameSync(config, config + '.old')
    const page = await launch()
    await page.locator('.setupPanel .primary:enabled').waitFor()
    assert.equal(await page.locator('.connect').count(), 0)
    await assert.rejects(page.evaluate(() => window.studio.invoke('recent', null)))
    await page.getByRole('button', { name: 'English' }).click()
    await page.getByRole('button', { name: 'Check again' }).waitFor()
    const methods = page.locator('.githubModes')
    assert.equal(
      await methods
        .getByRole('button', { name: 'GitHub App', exact: true })
        .getAttribute('aria-pressed'),
      'true',
    )
    assert.equal(await page.locator('.setupCommand').count(), 0)
    await methods.getByRole('button', { name: 'Git + gh', exact: true }).click()
    assert.equal(await page.locator('.setupCommand').count(), 2)
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    )
    fs.renameSync(config + '.old', config)
    await page.getByRole('button', { name: 'Check again' }).click()
    await page.locator('.connect').waitFor()
    assert.equal(await page.locator('.setupPanel').count(), 0)
    assert.ok(fs.existsSync(path.join(profile, 'setup-v1')))
    await close()

    env.LOCAL_CLI_OFFLINE = '1'
    const offline = await launch()
    await offline.locator('.connect').waitFor()
    const report = await offline.evaluate(() => window.studio.invoke('startup', null))
    assert.ok(report.ready && report.offline)
    await close()
    env.LOCAL_CLI_USER = require('node:crypto').randomUUID()
    const changed = await launch()
    await changed.locator('.setupPanel .primary:enabled').waitFor()
    assert.equal(await changed.locator('.connect').count(), 0)
    assert.equal(await changed.locator('html').getAttribute('lang'), 'en')
    await assert.rejects(changed.evaluate(() => window.studio.invoke('recent', null)))
    console.log('Startup gate, locale, retry, verified offline launch and account switching passed.')
  } finally {
    await close()
    cleanup()
    process.off('exit', cleanup)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
}
verify().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
