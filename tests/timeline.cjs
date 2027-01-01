const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { _electron } = require('playwright-core')
const { parse, stringify } = require('yaml')
const { localTools } = require('./local-tools.cjs')

async function desktop() {
  const parent = fs.realpathSync.native(process.env.RUNNER_TEMP || os.tmpdir())
  const tmp = fs.mkdtempSync(path.join(parent, 'timeline-'))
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
    const file = path.join(site, 'source/about/timeline.yml')
    const input = () => parse(fs.readFileSync(file, 'utf8'))
    assert.deepEqual(input().groups, [])
    for (const legacy of [false, true]) {
      const original = { certificate: [], competition: [], activity: [] }
      if (legacy) {
        fs.copyFileSync('contracts/blog-modular.txt', path.join(site, 'src/content.config.ts'))
        fs.writeFileSync(file, stringify(original))
      }
      app = await _electron.launch({
        args: ['--user-data-dir=' + path.join(tmp, randomUUID()), '.'],
        env,
        chromiumSandbox: true,
      })
      const page = await app.firstWindow()
      page.setDefaultTimeout(12000)
      if (!legacy) {
        // Reloading before Electron's first loadFile completes can cancel win.show().
        // A hidden Wayland window never produces the frames needed for click checks.
        await page.waitForLoadState('load')
        await page.evaluate(() => localStorage.setItem('asterquire.interfaceLanguage', 'en'))
        await page.reload()
      }
      await page.locator('#workspace').fill(site)
      await page.locator('#trust').check()
      await page.locator('.connect form button.primary').click()
      await page
        .locator('nav.rail button[title="' + (legacy ? '網站資料' : 'Site content') + '"]')
        .click()
      await page.locator('.sitePart').filter({ hasText: 'timeline.yml' }).click()
      const panel = page.locator('.events')
      await panel.waitFor()
      const button = (name) => panel.getByRole('button', { name, exact: true })
      const group = panel.locator('[name=group-title]')
      const first = randomUUID(),
        second = randomUUID(),
        title = randomUUID(),
        category = randomUUID(),
        tag = randomUUID()
      if (legacy) {
        assert.equal(await group.count(), 0)
        assert.equal(await panel.locator('.readerFilters').count(), 0)
        assert.equal(await button('新增群組').count(), 0)
        await panel.getByRole('button', { name: /活動/ }).click()
        await button('新增經歷').click()
        await panel.locator('.eventEditor select').selectOption('other')
      } else {
        assert.equal(await panel.locator('.readerFilters input:checked').count(), 2)
        await button('Add group').click()
        await group.fill(first)
        await button('Add entry').click()
        await panel.getByRole('combobox', { name: 'Item category' }).fill(category)
        assert.ok(await button('Remove group').isDisabled())
      }
      await panel.locator('input[name=title]').fill(title)
      const inputTag = panel.locator('.tagCreate input')
      await inputTag.fill(tag)
      await inputTag.press('Enter')
      assert.equal(await panel.locator('.ordering button[data-tag]').count(), 1)
      if (!legacy) {
        await button('Add group').click()
        await group.fill(second)
        await button('Move up').click()
        await panel.getByRole('button', { name: new RegExp(first) }).click()
        await panel.locator('.eventRow button').click()
        await panel.locator('.eventEditor select').selectOption({ label: second })
        await panel.locator('input[type=search]').fill(tag)
        await panel.getByRole('combobox', { name: 'Filter categories' }).selectOption(category)
        assert.ok((await panel.locator('.eventRow').innerText()).includes(title))
      }
      await page.locator('.siteApply button.submit').click()
      await panel.waitFor({ state: 'hidden' })
      await page.keyboard.press('ControlOrMeta+s')
      for (let i = 0; i < 60 && !fs.readFileSync(file, 'utf8').includes(tag); i++) await delay(100)
      const result = input()
      if (legacy) assert.equal(result.groups, undefined)
      else {
        assert.equal(result.groups[0].title, second)
        assert.equal(result.groups[1].title, first)
        assert.deepEqual(result.groups[1].items, [])
      }
      const row = legacy ? result.activity[0] : result.groups[0].items[0]
      assert.deepEqual(row.tags, [tag])
      assert.equal(row.category, legacy ? 'other' : category)
      assert.equal(row.title, title)
      assert.equal(result.filters, undefined)
      if (!legacy) {
        assert.equal(result.groups[0].filters, undefined)
        for (const [categoryShown, tagShown] of [
          [false, true],
          [false, false],
          [true, false],
          [true, true],
        ]) {
          await page.locator('nav.rail button[title="Site content"]').click()
          await page.locator('.sitePart').filter({ hasText: 'timeline.yml' }).click()
          const toggle = (key) => panel.locator('[name=timeline-default-' + key + ']')
          const override = (key) => panel.locator('[name=timeline-group-' + key + ']')
          await toggle('category').setChecked(categoryShown)
          await toggle('tag').setChecked(tagShown)
          assert.equal(await override('category').inputValue(), 'inherit')
          await override('category').selectOption('show')
          await override('category').selectOption('inherit')
          await override('tag').selectOption(tagShown ? 'hide' : 'show')
          await page.locator('.siteApply button.submit').click()
          await panel.waitFor({ state: 'hidden' })
          await page.keyboard.press('ControlOrMeta+s')
          for (let i = 0; i < 60; i++) {
            const { filters, groups } = input()
            if (
              filters?.category === categoryShown &&
              (filters?.tag ?? true) === tagShown &&
              groups[0].filters?.tag === !tagShown
            )
              break
            await delay(100)
          }
          const saved = input()
          assert.equal(saved.filters?.category, categoryShown)
          assert.equal(saved.filters?.tag ?? true, tagShown)
          assert.deepEqual(saved.groups[0].filters, { tag: !tagShown })
          assert.deepEqual(saved.groups[0].items, [row])
          assert.equal(saved.groups[1].filters, undefined)
        }
      }
      await app.close()
      app = null
    }
    console.log(
      'Saved four filter combinations and group overrides in English. Preserved the original lists in Traditional Chinese.',
    )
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
