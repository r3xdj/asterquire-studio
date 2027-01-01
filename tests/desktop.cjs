const { _electron: electron } = require('playwright-core')
const { localTools } = require('./local-tools.cjs')
const { randomUUID } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

async function desktop() {
  if (!process.env.ASTERQUIRE_THEME) throw Error('Set ASTERQUIRE_THEME to a trusted Theme checkout.')
  const theme = fs.realpathSync.native(process.env.ASTERQUIRE_THEME)
  const parent = fs.realpathSync.native(process.env.RUNNER_TEMP || os.tmpdir())
  const dir = fs.mkdtempSync(path.join(parent, 'aq-ui-'))
  const root = path.join(dir, 'my-site')
  let app
  async function finish() {
    if (app) await app.close().catch(() => app.process().kill())
    app = null
  }
  const stop = async () => {
    await finish()
    process.exit(1)
  }
  const cleanup = () => {
    if (fs.existsSync(dir) && path.dirname(fs.realpathSync.native(dir)) === parent)
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8 })
  }
  process.once('exit', cleanup)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    const env = localTools(dir)
    delete env.ELECTRON_RUN_AS_NODE
    app = await electron.launch({
      args: ['--user-data-dir=' + path.join(dir, 'profile'), '.'],
      env,
      chromiumSandbox: true,
      timeout: 45000,
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(20000)
    await page.locator('.connect').waitFor()
    assert.equal(await page.title(), 'Asterquire Studio')
    await page.keyboard.press('F1')
    await page.locator('.guideBox[open]').waitFor()
    await page.locator('.guideFigure img').first().click()
    await page.locator('.guideViewer[open] img').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.guideViewer[open]').waitFor({ state: 'hidden' })
    await page.locator('.guideBox input[type=search]').fill('Cloud')
    await page.locator('.guideList button').first().click()
    assert.ok((await page.locator('.guideText').innerText()).includes('Cloud'))
    await page.keyboard.press('F1')
    await page.locator('.siteStarter summary').click()
    await page.locator('.siteStarter').getByRole('button', { name: '空白站' }).click()
    const inputs = page.locator('.siteStarter input')
    await inputs.nth(0).fill(theme)
    await inputs.nth(1).fill(dir)
    assert.equal(await page.locator('.siteStarter output').innerText(), root)
    // Replace only the confirmation dialog inside this disposable Electron process.
    await app.evaluate(({ dialog }, expected) => {
      dialog.showMessageBox = async (_win, options) => ({
        response: options.detail?.includes(expected) ? 1 : 0,
        checkboxChecked: false,
      })
    }, root)
    await page.locator('.siteStarter').getByRole('button', { name: '建立至新資料夾' }).click()
    await page.locator('.siteStarter .starterNext, .siteStarter [role="alert"]').waitFor()
    assert.equal(
      await page.locator('#workspace').inputValue(),
      root,
      await page.locator('.siteStarter').innerText(),
    )
    assert.equal(await page.locator('#trust').isChecked(), false)
    await page.locator('.siteStarter summary').click()
    // Two disposable clones, a file-only transport and no real GitHub account.
    const remote = path.join(dir, randomUUID()),
      peer = path.join(dir, randomUUID())
    const git = (cwd, ...args) =>
      require('node:child_process')
        .execFileSync('git', args, {
          cwd,
          env,
          windowsHide: true,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        .trim()
    git(dir, 'init', '--bare', '-b', 'main', remote)
    git(root, 'init', '-b', 'main')
    git(root, 'remote', 'add', 'origin', remote)
    git(root, 'add', '.')
    git(root, 'commit', '-m', randomUUID())
    git(root, 'push', '-u', 'origin', 'main')
    git(dir, 'clone', '--no-local', remote, peer)
    await page.locator('#workspace').fill('"' + root + '"')
    await page.locator('.connect form').getByRole('button', { name: '檢查', exact: true }).click()
    await page.locator('.folderReport').waitFor()
    assert.equal(await page.locator('#workspace').inputValue(), root)
    assert.match(await page.locator('.folderReport code').innerText(), /ci --include=optional/)
    await page.locator('#trust').check()
    await page.locator('.connect form button.primary').click()
    await page.locator('.studio').waitFor()
    await page.locator('[title="檢視 Git 變更與提交"]').click()
    const scope = page.locator('.sourceSync').first()
    await scope.getByRole('button', { name: '檢查範圍' }).click()
    await scope.locator('fieldset').waitFor()
    assert.equal(await scope.locator('fieldset input:enabled').count(), 0)
    const file = randomUUID()
    fs.writeFileSync(path.join(peer, file), randomUUID())
    git(peer, 'add', file)
    git(peer, 'commit', '-m', randomUUID())
    git(peer, 'push', 'origin', 'main')
    const pull = page.locator('.gitOperations').getByRole('button', { name: '檢視並拉取' })
    await pull.click()
    const dialog = page.locator('.studioConfirm[open]')
    assert.equal(await dialog.locator('.questionAccept').count(), 0)
    await dialog.locator('.questionRescue').click()
    await dialog.locator('.remoteReview').waitFor()
    assert.equal(fs.existsSync(path.join(root, file)), false)
    await dialog.getByRole('button', { name: '安全快轉' }).click()
    await dialog.waitFor({ state: 'hidden' })
    for (let i = 0; i < 200 && !fs.existsSync(path.join(root, file)); i++) await delay(100)
    await page.getByText('Git pull 已完成', { exact: true }).waitFor()
    assert.equal(git(root, 'rev-parse', 'HEAD'), git(peer, 'rev-parse', 'HEAD'))
    console.log('Source review, unknown scope and reviewed fast-forward passed.')
    const side = page.locator('.sideSearch')
    const top = await side.evaluate(async (search) => {
      const panel = search.parentElement
      const filler = document.createElement('div')
      filler.style.height = '1500px'
      panel.append(filler)
      panel.scrollTop = 300
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const delta =
        search.getBoundingClientRect().top - panel.getBoundingClientRect().top - panel.clientTop
      const hit = search.contains(
        document.elementFromPoint(
          search.getBoundingClientRect().left + 4,
          panel.getBoundingClientRect().top + panel.clientTop + 2,
        ),
      )
      panel.scrollTop = 0
      filler.remove()
      return { delta, hit }
    })
    assert.ok(Math.abs(top.delta) < 1 && top.hit, JSON.stringify(top))
    const toggle = page.locator('[title="切換主題"]')
    const light = () => page.locator('body').evaluate((element) => element.classList.contains('light'))
    const initial = await light()
    await toggle.click()
    assert.equal(await light(), !initial)
    await toggle.click()
    assert.equal(await light(), initial)
    await page.keyboard.press('ControlOrMeta+n')
    const slug = randomUUID()
    await page.locator('dialog #title').fill('筆記 ' + slug)
    await page.locator('dialog #slug').fill(slug)
    await page.locator('dialog #kind').selectOption('draft')
    assert.equal(await page.locator('dialog #category').evaluate((el) => el.required), true)
    await page.locator('dialog #category').fill('')
    await page.locator('#category-required').waitFor()
    await page.locator('dialog #category').fill('Notes')
    await page.locator('dialog .submit').click()
    const body = page.locator('#bodyText .cm-content')
    await body.focus()
    const url = 'https://example.org/wiki/Topic_(2027)?view=web#notes'
    const text = '星冊 ' + randomUUID() + '\n[閱讀網站](' + url + ')\nhttps://example.org/demo。'
    await page.keyboard.insertText(text)
    await page.keyboard.press('ControlOrMeta+z')
    assert.ok(!(await body.innerText()).includes(text))
    await page.keyboard.press('ControlOrMeta+Shift+z')
    assert.ok((await body.innerText()).includes(text))
    await page.keyboard.press('ControlOrMeta+s')
    const article = path.join(root, 'source/_drafts', slug + '.md')
    for (let i = 0; i < 80 && !fs.readFileSync(article, 'utf8').includes(text); i++) await delay(100)
    assert.ok(fs.readFileSync(article, 'utf8').includes(text))
    await app.evaluate(({ shell }) => {
      globalThis.openedSites = []
      shell.openExternal = async (url) => {
        globalThis.openedSites.push(url)
      }
    })
    const point = async (needle) =>
      body.evaluate((el, needle) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        while (walker.nextNode()) {
          const text = walker.currentNode,
            start = text.data.indexOf(needle)
          if (start < 0) continue
          const range = new Range()
          range.setStart(text, start)
          range.setEnd(text, start + needle.length)
          const rect = range.getBoundingClientRect()
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
        }
        throw Error('missing link text')
      }, needle)
    const link = await point('閱讀網站')
    await page.mouse.move(link.x, link.y)
    await page.locator('.linkHint').filter({ hasText: 'example.org' }).waitFor()
    await page.mouse.click(link.x, link.y)
    assert.deepEqual(await app.evaluate(() => globalThis.openedSites), [])
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
    for (const target of [link, await point('demo')]) {
      await page.keyboard.down(mod)
      await page.mouse.click(target.x, target.y)
      await page.keyboard.up(mod)
    }
    await delay(150)
    assert.deepEqual(await app.evaluate(() => globalThis.openedSites), [
      url,
      'https://example.org/demo',
    ])
    await page.keyboard.press('ControlOrMeta+End')
    console.log('Editor link hover, regular click and external browser handoff passed.')
    // A synthetic browser drop exercises our editor handler, not native shell integration.
    await body.evaluate(async (el, fileName) => {
      const canvas = document.createElement('canvas')
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File([blob], fileName, { type: 'image/png' }))
      const rect = el.getBoundingClientRect()
      for (const event of ['dragenter', 'dragover', 'drop'])
        el.dispatchEvent(
          new DragEvent(event, {
            dataTransfer,
            bubbles: true,
            cancelable: true,
            clientX: rect.x + rect.width / 2,
            clientY: rect.y + 8,
          }),
        )
    }, randomUUID() + '.png')
    await page.waitForFunction(() =>
      document.querySelector('#bodyText .cm-content').innerText.includes('.png'),
    )
    const assets = fs.readdirSync(path.join(root, 'source/_drafts', slug))
    assert.equal(assets.length, 1)
    assert.ok((await body.innerText()).includes(assets[0]))
    await body.focus()
    await page.keyboard.press('ControlOrMeta+s')
    for (let i = 0; i < 80 && !fs.readFileSync(article, 'utf8').includes(assets[0]); i++)
      await delay(100)
    const saved = fs.readFileSync(article, 'utf8')
    const markdown = (raw) => raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim()
    assert.ok(markdown(saved).includes(assets[0]))
    assert.ok(
      markdown(saved)
        .replace(/!\[[^\]]*\]\([^)]*\)|\s/g, '')
        .includes(text.replace(/\s/g, '')),
    )
    const activeTab = page.locator('#tabStrip .tabUnit.here')
    await activeTab.click({ button: 'right' })
    await page.locator('.actionMenu button:focus').waitFor()
    await page.keyboard.press('End')
    assert.equal(await page.locator('.actionMenu button:last-child:focus').count(), 1)
    await page.keyboard.press('Escape')
    await page.locator('.actionMenu').waitFor({ state: 'hidden' })
    assert.equal(await activeTab.locator('button:focus').count(), 1)
    await page.keyboard.press('ControlOrMeta+k')
    await page.locator('dialog[open] input').first().waitFor()
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').first().waitFor({ state: 'hidden' })
    // Complete the first post, including a cancelled publication and its retry.
    const publish = page.getByRole('button', { name: '發布草稿', exact: true })
    await publish.click()
    await page.locator('#moveKind').selectOption('post')
    const month = (await page.locator('#moveDate').inputValue()).slice(0, 7)
    const move = page.getByRole('button', { name: '確認移動', exact: true })
    await move.click()
    const confirm = page.getByRole('alertdialog')
    await confirm.locator('.questionCancel').click()
    await confirm.waitFor({ state: 'hidden' })
    assert.equal(fs.readFileSync(article, 'utf8'), saved)
    if (!(await move.isVisible())) {
      await publish.click()
      await page.locator('#moveKind').selectOption('post')
    }
    await move.click()
    await confirm.getByRole('button', { name: '確認發布', exact: true }).click()
    const destination = path.join(root, 'source/_posts', month, slug)
    for (let i = 0; i < 80 && fs.existsSync(article); i++) await delay(100)
    assert.ok(!fs.existsSync(article))
    assert.equal(markdown(fs.readFileSync(destination + '.md', 'utf8')), markdown(saved))
    assert.ok(fs.existsSync(path.join(destination, assets[0])))
    console.log(
      'F1, themes, image drop, blank starter, trust, project check, draft, undo/redo, save, context-menu focus, palette and local publication with media passed.',
    )
  } finally {
    await finish()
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
