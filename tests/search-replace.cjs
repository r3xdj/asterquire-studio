const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright-core')
const { localTools } = require('./local-tools.cjs')

async function desktop() {
  const parent = fs.realpathSync.native(process.env.RUNNER_TEMP || os.tmpdir())
  const tmp = fs.mkdtempSync(path.join(parent, 'search-'))
  let app
  function cleanup() {
    if (path.dirname(tmp) === parent && fs.existsSync(tmp) && fs.realpathSync.native(tmp) === tmp)
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8 })
  }
  const stop = () => {
    app?.process().kill()
    process.exit(1)
  }
  process.once('exit', cleanup)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    const env = localTools(tmp)
    delete env.ELECTRON_RUN_AS_NODE
    const theme = fs.realpathSync(process.env.ASTERQUIRE_THEME)
    const site = path.join(tmp, 'site')
    execFileSync(process.execPath, [path.join(theme, 'scripts/create.mjs'), site, '--blank'], {
      env,
      windowsHide: true,
    })
    const file = path.join(site, 'src', 'example.txt')
    const original = 'Iris-01 Iris-02\r\n'
    fs.writeFileSync(file, original)
    app = await _electron.launch({
      args: ['--user-data-dir=' + path.join(tmp, randomUUID()), '.'],
      env,
      chromiumSandbox: true,
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(12000)
    await page.waitForLoadState('load')
    await page.evaluate(() => localStorage.setItem('asterquire.interfaceLanguage', 'en'))
    await page.reload()
    await page.locator('#workspace').fill(site)
    await page.locator('#trust').check()
    await page.locator('.connect form button.primary').click()
    await page.locator('nav.rail').waitFor()
    await page.keyboard.press('ControlOrMeta+Shift+f')
    const field = page.locator('#search')
    const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
    await field.fill('Iris-')
    await page.locator('.searchHit').nth(1).waitFor()
    await button('Replace across files').click()
    await page.getByLabel('Regular expression').check()
    await page.getByLabel('Include source code').check()
    await field.fill('(')
    await page.getByText('Invalid regular expression.', { exact: false }).waitFor()
    await field.fill('Iris-(\\d+)')
    await page.getByPlaceholder('Replace with (empty to delete)').fill('Petal-$1')
    const matches = page.locator('.searchHit input[type=checkbox]')
    await matches.nth(1).check()
    assert.equal(await matches.count(), 2)
    await button(/Preview changes.*1/).click()
    const diff = page.locator('.searchReview .added')
    await diff.waitFor()
    assert.match(await diff.innerText(), /Iris-01 Petal-02/)
    await button('Confirm replacement').click()
    await page.locator('.questionCancel').click()
    assert.equal(fs.readFileSync(file, 'utf8'), original)
    await button('Confirm replacement').click()
    await page.locator('.questionAccept').click()
    await button('Undo batch').waitFor()
    assert.equal(fs.readFileSync(file, 'utf8'), 'Iris-01 Petal-02\r\n')
    await button('Undo batch').click()
    await page.locator('.questionAccept').click()
    await button('Undo batch').waitFor({ state: 'detached' })
    assert.equal(fs.readFileSync(file, 'utf8'), original)
    console.log('Search, regex recovery, per-occurrence review, cancel, commit and undo passed.')
  } finally {
    if (app) await app.close().catch(() => app.process().kill())
    cleanup()
    process.off('exit', cleanup)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
}
desktop().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
