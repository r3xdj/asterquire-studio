const { _electron } = require('playwright-core')
const { localTools } = require('./local-tools.cjs')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

async function check() {
  const theme = fs.realpathSync.native(process.env.ASTERQUIRE_THEME)
  const parent = fs.realpathSync.native(process.env.RUNNER_TEMP || os.tmpdir())
  const tmp = fs.mkdtempSync(path.join(parent, 'aq-create-'))
  const root = path.join(tmp, '星 ' + randomUUID())
  let app
  const cleanup = () => {
    if (fs.existsSync(tmp) && fs.realpathSync.native(tmp) === tmp && path.dirname(tmp) === parent)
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
    app = await _electron.launch({
      args: ['--user-data-dir=' + path.join(tmp, 'app'), '.'],
      env,
      chromiumSandbox: true,
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    await page.locator('.connect').waitFor()
    await page.locator('.connect .welcome').getByRole('button', { name: 'English' }).click()
    await page.locator('html[lang="en"]').waitFor()
    const site = page.locator('#workspace')
    const inspect = page.locator('.connect form').getByRole('button', { name: 'Inspect', exact: true })
    await site.fill(path.join(theme, 'source'))
    await inspect.click()
    await page
      .locator('.connect form [role="alert"]')
      .filter({ hasText: /Choose the site root/ })
      .waitFor()
    await site.fill(theme)
    await inspect.click()
    await page
      .locator('.folderReport [role="status"]')
      .filter({ hasText: /Theme starter/ })
      .waitFor()
    assert.match(await page.locator('.folderReport b').innerText(), /Fiction.*Timeline filters/)
    assert.equal(await page.locator('#trust').isChecked(), false)
    const panel = page.locator('.siteStarter')
    await panel.locator('summary').click()
    const inputs = panel.locator('input')
    const [source, folder, name] = [0, 1, 2].map((i) => inputs.nth(i))
    const create = panel.getByRole('button', { name: 'Create in a new folder' })
    const problem = async (pattern) => {
      await create.click()
      assert.match(await panel.getByRole('alert').innerText(), pattern)
    }
    await app.evaluate(
      ({ dialog }, { theme, tmp, root }) => {
        const selections = [theme, tmp]
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selections.shift()] })
        let asked = 0
        dialog.showMessageBox = async (_window, options) => ({
          response:
            options.detail?.includes(root) && options.detail.includes(theme) && ++asked === 2 ? 1 : 0,
          checkboxChecked: false,
        })
      },
      { theme, tmp, root },
    )
    const browse = panel.getByRole('button', { name: 'Browse' })
    await browse.first().click()
    await browse.last().click()
    await name.fill(path.basename(root))
    assert.equal(await panel.locator('output').innerText(), root)
    await folder.fill(path.join(tmp, randomUUID()))
    await problem(/Parent folder not found/)
    await folder.fill(theme)
    await problem(/separate/)
    await folder.fill('"' + tmp + '"')
    await source.fill(tmp)
    await problem(/theme.files.json/)
    await source.fill('"' + theme + '"')
    await name.fill('../' + randomUUID())
    assert.ok(await create.isDisabled())
    await name.fill('app')
    await problem(/already exists/)
    await name.fill(path.basename(root))
    await problem(/cancelled/)
    assert.ok(!fs.existsSync(root))
    await create.click()
    await panel.locator('.starterNext').waitFor()
    assert.ok(await create.isDisabled())
    assert.equal(await page.locator('#workspace').inputValue(), root)
    assert.equal(await page.locator('#trust').isChecked(), false)
    const check = panel.getByRole('button', { name: 'Check site dependencies' })
    await check.click()
    await panel.getByText(/missing or incompatible/).waitFor()
    const lock = path.join(root, 'theme.lock.json')
    const original = fs.readFileSync(lock, 'utf8')
    if (process.env.ASTERQUIRE_NPM_CACHE) {
      const install = (cache) => {
        const win = process.platform === 'win32'
        const flags =
          'ci --include=optional --offline --ignore-scripts --no-audit --no-fund --logs-max=0 --no-update-notifier'
        execFileSync(
          win ? 'cmd.exe' : 'npm',
          win ? ['/d', '/c', 'npm.cmd ' + flags] : flags.split(' '),
          {
            cwd: root,
            env: { ...env, npm_config_cache: cache },
            windowsHide: true,
            stdio: 'pipe',
            timeout: 120000,
          },
        )
      }
      assert.throws(() => install(path.join(tmp, 'empty')))
      install(process.env.ASTERQUIRE_NPM_CACHE)
      await check.click()
      await panel.getByText(/ready for preview/).waitFor()
      console.log('Recovered from an empty offline cache and verified local installation.')
    }
    await source.fill(root)
    await problem(/existing site/)
    assert.equal(fs.readFileSync(lock, 'utf8'), original)
    await page.locator('.siteStarter summary').click()
    if (!process.env.ASTERQUIRE_NPM_CACHE) {
      // Keep the real generated site and give npm a local-only installation.
      const sample = path.join(tmp, randomUUID())
      fs.cpSync(root, sample, { recursive: true })
      const deps = { astro: 'file:./adapter' }
      const write = (file, data) => fs.writeFileSync(path.join(sample, file), JSON.stringify(data))
      const manifest = JSON.parse(fs.readFileSync(path.join(sample, 'package.json'), 'utf8'))
      write('package.json', { asterquire: manifest.asterquire, dependencies: deps })
      fs.mkdirSync(path.join(sample, 'adapter/bin'), { recursive: true })
      write('adapter/package.json', { name: 'astro', version: '7.0.1' })
      fs.writeFileSync(path.join(sample, 'adapter/bin/astro.mjs'), '')
      fs.writeFileSync(path.join(sample, '.npmrc'), 'install-links=true\n')
      write('package-lock.json', {
        lockfileVersion: 3,
        packages: {
          '': { dependencies: deps },
          'node_modules/astro': { version: '7.0.1', resolved: 'file:adapter' },
        },
      })
      await site.fill(sample)
      await inspect.click()
      const install = page.locator('.folderReport .installSite button')
      await install.click()
      await page.locator('.folderReport .installSite[aria-busy=false]').waitFor()
      assert.ok(!fs.existsSync(path.join(sample, 'node_modules')))
      await app.evaluate(({ dialog }, sample) => {
        dialog.showMessageBox = async (_win, options) => ({
          response:
            options.detail.includes(sample) && options.detail.includes('npm ci --include=optional')
              ? 1
              : 0,
        })
      }, sample)
      await install.click()
      await install.waitFor({ state: 'detached', timeout: 45000 })
      assert.ok(fs.existsSync(path.join(sample, 'node_modules/astro/bin/astro.mjs')))
      assert.equal(await page.locator('#trust').isChecked(), false)
      console.log('Install from Inspect, cancel, local npm ci and automatic recheck passed.')
    }
    await site.fill(root)
    await inspect.click()
    await page
      .locator('.folderReport b')
      .filter({ hasText: /Timeline filters/ })
      .waitFor()
    assert.ok((await page.locator('.folderReport b').innerText()).includes(path.basename(root)))
    await page.locator('#trust').check()
    await site.fill(theme)
    assert.equal(await page.locator('#trust').isChecked(), false)
    await site.fill(root)
    await page.locator('.connect form button.primary').click()
    await page.locator('button[title="Settings"]').first().click()
    const report = page.locator('.environment')
    await report.waitFor()
    assert.equal(await report.locator('small').first().innerText(), root)
    const rows = (await report.locator('.envLine').allInnerTexts()).join('\n')
    assert.match(rows, /Fiction.*Timeline filters/)
    if (process.env.REQUIRE_PROJECT_ICONS === '1') assert.match(rows, /Project icons/)
    assert.doesNotMatch(rows, /\p{Script=Han}/u)
    assert.match(rows, /[Rr]ead.only/)
    console.log(
      'Picker, quoted paths, invalid source and destination, cancellation, retry and duplicate protection passed.',
    )
  } finally {
    if (app) await app.close().catch(() => app.process().kill())
    cleanup()
    process.off('exit', cleanup)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
}
check().catch((e) => {
  console.error(e.message.slice(0, 800))
  process.exitCode = 1
})
