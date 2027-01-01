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
    const icons = JSON.parse(read(path.join(root, 'package.json'))).asterquire.capabilities.includes(
      'project-icons',
    )
    if (process.env.REQUIRE_PROJECT_ICONS === '1')
      assert.ok(icons, 'The paired theme must support project icons')
    const relations = JSON.parse(
      read(path.join(root, 'package.json')),
    ).asterquire.capabilities.includes('project-articles')
    if (process.env.REQUIRE_THEME_02 === '1') {
      assert.ok(relations, 'The paired theme must support project links')
      assert.ok(
        JSON.parse(read(path.join(root, 'package.json'))).asterquire.capabilities.includes('reading-position'),
        'The paired theme must support opt-in reading positions',
      )
    }
    const slugs = Array.from({ length: 3 }, () => randomUUID())
    if (relations) {
      for (const slug of slugs)
        execFileSync(process.execPath, [path.join(theme, 'scripts/post.mjs'), 'post', slug, slug], {
          cwd: root,
          env,
        })
    }
    const projectFile = path.join(root, 'source/projects/projects.yml')
    const image = '圖示 ' + randomUUID() + '.png'
    if (icons) {
      assert.equal(
        read('src/shared/project-icon.ts'),
        read(path.join(theme, 'src/lib/project-icon.ts')),
      )
    }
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
    const retired = ['Cryptography', 'AI Safety', 'Algebra']
    for (const name of retired) {
      assert.equal(await fields.locator('[data-tag="' + name + '"]').count(), 0)
      await fields.locator('input[type=search]').fill(name)
      await fields.getByRole('button', { name: '自訂領域' }).click()
      assert.equal(await fields.locator('.badgeEditor .badgeIcon').innerText(), name[0])
      assert.equal(await fields.locator('.badgeEditor option[value="' + name + '"]').count(), 0)
    }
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

    if (icons) {
      const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
      fs.writeFileSync(path.join(root, 'source/img', image), Buffer.from(png, 'base64'))
      const openProjects = async () => {
        await page.locator('nav.rail button[title="網站資料"]').click()
        await page.locator('.sitePart').filter({ hasText: 'projects.yml' }).click()
        await page.locator('.dataGroup > details > summary').first().click()
        await page.locator('details.dataEntry details.dataEntry > summary').first().click()
      }
      const picker = page.locator('.projectIconPicker').first()
      const mode = picker.locator('select').first()
      const apply = async () => {
        await page.locator('.siteApply button.submit').click()
        await picker.waitFor({ state: 'hidden' })
        await page.keyboard.press('ControlOrMeta+s')
      }
      await openProjects()
      assert.equal(await mode.inputValue(), 'none')
      for (const name of retired)
        assert.equal(await mode.locator('option[value="preset:' + name + '"]').count(), 0)
      await mode.selectOption('preset:Astro')
      await picker.locator('.badgeIcon svg').waitFor()
      await mode.selectOption('symbol')
      await picker.locator('input').fill('👩‍🚀')
      assert.equal(await picker.locator('.badgeIcon').innerText(), '👩‍🚀')
      await mode.selectOption('image')
      await picker.locator('.siteImageField [aria-expanded]').click()
      await picker.getByTitle(image, { exact: true }).click()
      await picker.locator('.badgeIcon img').waitFor()
      assert.equal(await picker.locator('.siteImageField input').inputValue(), '/img/' + image)
      const related = page.locator('.projectArticles').first()
      if (relations) {
        await related.locator('button[aria-expanded]').click()
        for (const slug of slugs) {
          await related.locator('input[type=search]').fill(slug)
          await related.locator('input[type=checkbox]').check()
        }
        await related.locator('li').nth(1).locator('button').first().click()
        assert.deepEqual(await related.locator('li small').allTextContents(), [
          slugs[1],
          slugs[0],
          slugs[2],
        ])
      }
      await apply()
      for (let i = 0; i < 100 && !read(projectFile).includes(image); i++) await delay(100)
      const saved = fs.readFileSync(projectFile)
      assert.ok(saved.includes(image))
      assert.match(read(path.join(root, 'source/projects/index.md')), /^updated: "\d{4}-[^"]+"/m)
      await openProjects()
      assert.equal(await mode.inputValue(), 'image')
      if (relations) {
        assert.deepEqual(await related.locator('li small').allTextContents(), [
          slugs[1],
          slugs[0],
          slugs[2],
        ])
        for (let i = 0; i < slugs.length; i++)
          await related.locator('li').first().locator('button').last().click()
      }
      await mode.selectOption('symbol')
      await page.locator('.siteApply button.submit').click()
      await page.locator('.siteApply [role=alert]').waitFor()
      assert.ok(read(projectFile).includes(image))
      await mode.selectOption('none')
      await apply()
      for (let i = 0; i < 100 && read(projectFile).includes(image); i++) await delay(100)
      assert.ok(!read(projectFile).includes('icon:'))
      if (relations) assert.ok(!read(projectFile).includes('relatedArticles:'))
      // Build the exact YAML Studio saved, after checking that clearing it left the image intact.
      assert.ok(fs.existsSync(path.join(root, 'source/img', image)))
      fs.writeFileSync(projectFile, saved)
      console.log('Project icon picker, local media, reopen and removal passed.')
    }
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
    if (icons) {
      const projects = read(path.join(root, 'dist/projects/index.html'))
      if (relations) {
        for (const slug of slugs) {
          assert.ok(projects.includes('/' + slug + '/'))
          assert.ok(read(path.join(root, 'dist', slug, 'index.html')).includes('/projects/#project-'))
        }
        console.log('Related articles, reorder, unlink and reverse project links passed.')
      }
      const src = projects.match(/class="project-icon"[^>]*>\s*<img[^>]*src="([^"]+)"/)?.[1]
      assert.equal(decodeURI(src || ''), '/img/' + image)
      assert.ok(fs.statSync(path.join(root, 'dist/img', image)).size > 0)
      console.log('Studio project icon rendered with its original Unicode filename.')
    }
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
