const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { randomUUID } = require('node:crypto')
const { test } = require('node:test')
const { localTools } = require('./local-tools.cjs')
const { launchStudio } = require('./launch-studio.cjs')

test('Editor links, local images and restoring open tabs without replacing unsaved text', async (t) => {
  const { project, word } = await import('./temporary.ts')
  const { root, profile, put } = project(t)
  const env = localTools(path.dirname(root))
  delete env.ELECTRON_RUN_AS_NODE
  const first = word(),
    other = word(),
    heading = word(),
    privateText = word()
  const header = (name) =>
    '---\ntitle: ' + name + '\ndate: "2025-11-01 12:00:00"\ncategories: [Notes]\n---\n'
  const source = 'source/_posts/' + first + '.md',
    destination = 'source/_posts/' + other + '.md'
  const url = 'https://example.net/' + randomUUID()
  const image = randomUUID() + '.png'
  const filler = Array.from({ length: 120 }, word).join('\n\n')
  const article =
    header(first) +
    '[內文](/' +
    other +
    '/#' +
    heading +
    ')\n\n[[' +
    other +
    '#' +
    heading +
    '|引用]]\n\n![插圖](' +
    image +
    ')\n\n[外部](' +
    url +
    ')\n\n[本篇](#末節)\n\n' +
    filler +
    '\n\n## 末節'
  put(source, article)
  put(destination, header(other) + '\n\n## ' + heading + '\n\n' + filler)
  let app, page
  async function open() {
    app = await launchStudio(profile, env, 45000)
    page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => console.error(e.message))
    await app.evaluate(({ shell }) => {
      globalThis.openedSites = []
      shell.openExternal = async (url) => {
        globalThis.openedSites.push(url)
      }
    })
    await page.locator('#workspace').fill(root)
    await page.locator('#trust').check()
    await page.locator('.connect form button.primary').click()
    await page.locator('nav.rail').waitFor()
  }
  async function quit() {
    const done = app.waitForEvent('close', { timeout: 20000 })
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.isVisible())
        .close()
    })
    await done
    app = undefined
  }
  const body = () => page.locator('#bodyText .cm-content')
  const status = () => page.locator('.writingStatus button').first()
  const at = (line) =>
    page.waitForFunction(
      (n) =>
        document
          .querySelector('.writingStatus button')
          ?.textContent.trim()
          .startsWith(n + ' 行'),
      line,
    )
  const follow = async (label) => {
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
    await body()
      .locator('.cm-line')
      .filter({ hasText: label })
      .first()
      .click({ modifiers: [mod], position: { x: 12, y: 8 } })
  }
  try {
    await open()
    const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
    put(source.slice(0, -3) + '/' + image)
    fs.writeFileSync(path.join(root, source.slice(0, -3), image), Buffer.from(png, 'base64'))
    await page
      .locator('.studio button[title="' + source + '"]')
      .first()
      .click()
    await body().waitFor()
    await follow('插圖')
    const modal = page.locator('.editorImage[open]')
    await modal.locator('img').waitFor()
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
    await follow('外部')
    assert.deepEqual(await app.evaluate(() => globalThis.openedSites), [url])
    await follow('本篇')
    await at(article.split('\n').length - 5)
    await page.keyboard.press('ControlOrMeta+Home')
    await follow('內文')
    await at(3)
    await body().focus()
    await page.keyboard.press('ControlOrMeta+Home')
    await page.keyboard.insertText(privateText + '\n')
    await page.keyboard.press('Alt+ArrowLeft')
    await body().getByText('引用', { exact: false }).first().waitFor()
    await follow('引用')
    await at(4)
    assert.deepEqual(await app.evaluate(() => globalThis.openedSites), [url])
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.press('Shift+ArrowLeft')
    await page.waitForFunction(() => document.querySelector('.edit').scrollTop > 100)
    const before = await status().innerText()
    const scroll = () => page.locator('.edit').evaluate((el) => el.scrollTop)
    const y = await scroll()
    await quit()
    await open()
    await body().waitFor()
    await page.waitForFunction(
      (top) => Math.abs(document.querySelector('.edit').scrollTop - top) < 40,
      y,
    )
    assert.equal(await status().innerText(), before)
    assert.match(await page.locator('.writingStatus').innerText(), /選取 1/)
    await body().focus()
    await page.keyboard.press('ControlOrMeta+Home')
    await body().getByText(privateText).waitFor()
    assert.ok(!fs.readFileSync(path.join(root, destination), 'utf8').includes(privateText))
    await page.keyboard.press('ControlOrMeta+End')
    await at(Number.parseInt(before, 10))
    await quit()
    // Another device edits the saved version while this device has a buffer.
    const replacement = header(other) + word()
    put(destination, replacement)
    await open()
    await body().getByText(privateText).waitFor()
    await at(1)
    assert.equal(fs.readFileSync(path.join(root, destination), 'utf8'), replacement)
    await quit()
  } finally {
    if (app) await app.close().catch(() => app.process().kill())
  }
})
