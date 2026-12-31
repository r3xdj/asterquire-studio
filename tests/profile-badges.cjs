const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const { _electron } = require('playwright-core')
const { localTools } = require('./local-tools.cjs')

async function check() {
  const tmp = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'profile-'))
  const root = path.join(tmp, 'site')
  let app
  const cleanup = () => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8 })
  const stop = async () => {
    if (app) app.process().kill()
    process.exit(1)
  }
  process.once('exit', cleanup)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    const env = localTools(tmp)
    delete env.ELECTRON_RUN_AS_NODE
    const theme = fs.realpathSync(process.env.ASTERQUIRE_THEME)
    const read = (p) => fs.readFileSync(p, 'utf8').replaceAll('\r', '')
    assert.equal(
      read('src/shared/profile-icons.ts'),
      read(path.join(theme, 'src/lib/profile-icons.ts')),
    )
    execFileSync(process.execPath, [path.join(theme, 'scripts/create.mjs'), root], { env })
    const file = path.join(root, 'source/about/index.md')
    const initial = read(file)
    app = await _electron.launch({
      args: ['--user-data-dir=' + path.join(tmp, 'app'), '.'],
      env,
      chromiumSandbox: true,
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    await page.locator('#workspace').fill(root)
    await page.locator('#trust').check()
    await page.locator('.connect form button.primary').click()
    await page.getByRole('button', { name: '技能與領域' }).click()
    const [skills, fields] = [0, 1].map((i) => page.locator('.profileBadges').nth(i))
    const id = randomUUID()
    await skills.locator('input[type=search]').fill('Rust')
    await skills.locator('[data-tag="Rust"]').click()
    await fields.locator('input[type=search]').fill('天文')
    await fields.locator('[data-tag="Astronomy"]').click()
    await fields.locator('.badgeEditor select').last().selectOption('Astronomy')
    await fields.locator('.badgeEditor input[maxlength="80"]').fill('天文')
    await fields.locator('input[type=search]').fill(id)
    await fields.getByRole('button', { name: '自訂領域' }).click()
    await fields.locator('.badgeEditor select').first().selectOption('image')
    await fields.locator('.siteImageField input').fill('/img/jetty.svg')
    await page.locator('.siteApply button.submit').click()
    await page.locator('.profileBadges').first().waitFor({ state: 'hidden' })
    await page.keyboard.press('ControlOrMeta+s')
    for (let i = 0; i < 60 && !read(file).includes(id); i++) await delay(100)
    const output = read(file)
    for (const part of [
      id,
      'Rust',
      '天文',
      'Astronomy',
      '/img/jetty.svg',
      initial.split('---').at(-1).trim(),
    ])
      assert.ok(output.includes(part))

    await app.close()
    app = null
    fs.cpSync(path.join(theme, 'node_modules'), path.join(root, 'node_modules'), {
      recursive: true,
      dereference: true,
    })
    const cwd = { cwd: root, env: { ...env, ASTRO_TELEMETRY_DISABLED: '1' }, windowsHide: true }
    execFileSync(process.execPath, ['scripts/prepare.mjs'], cwd)
    execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build'], cwd)
    const html = read(path.join(root, 'dist/about/index.html'))
    assert.ok(html.includes(id) && html.includes('/img/jetty.svg') && html.includes('Rust'))
    console.log('Custom field image and built-in skill rendered on the About page.')
  } finally {
    if (app) await app.close().catch(() => app.process().kill())
    cleanup()
    process.off('exit', cleanup)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
}
check().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
