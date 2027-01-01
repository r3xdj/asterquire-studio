import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { starter } from '../src/main/starter'
import { Workspace } from '../src/main/workspace'
import { Preview } from '../src/main/preview'
import { temporary, word } from './temporary'

test(
  'starter, settings, isolated author preview, production check and recovery',
  { timeout: 600000 },
  async (t) => {
    const parent = temporary(t)
    if (!process.env.ASTERQUIRE_THEME)
      throw Error('Set ASTERQUIRE_THEME to a trusted Theme checkout.')
    const source = fs.realpathSync.native(process.env.ASTERQUIRE_THEME)
    const root = path.join(parent, 'site')
    const trust = async (text: string) => text.includes(root)
    const config = fs
      .readFileSync(path.join(source, 'src/lib/services.mjs'), 'utf8')
      .replaceAll('\r\n', '\n')
    const schema = fs.readFileSync('src/shared/service-schema.ts', 'utf8').replaceAll('\r\n', '\n')
    assert.ok(config.includes(schema.slice(schema.indexOf('const siteUrl =')).trim()))
    await assert.rejects(starter({ action: 'example', root, source }, async () => false))
    assert.ok(!fs.existsSync(root))
    const created = await starter({ action: 'example', root, source }, trust)
    assert.ok(created.version)
    await assert.rejects(starter({ action: 'blank', root, source }, trust))
    const review = await starter({ action: 'plan', root, source }, trust)
    assert.deepEqual(review.plan?.conflicts, [])
    await assert.rejects(starter({ action: 'apply', root, source, token: word() }, trust))
    await starter({ action: 'apply', root, source, token: review.token }, trust)
    // Build a local candidate from the exact source list. Never modify the supplied checkout.
    const candidate = path.join(parent, 'candidate')
    const read = (dir: string, name: string) => fs.readFileSync(path.join(dir, name), 'utf8')
    const lock = JSON.parse(read(root, 'theme.lock.json'))
    fs.mkdirSync(path.join(candidate, 'source/_posts'), { recursive: true })
    for (const name of [...Object.keys(lock.files), ...Object.keys(lock.defaults)]) {
      const dest = path.join(candidate, name)
      assert.ok(path.resolve(dest).startsWith(candidate + path.sep))
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.copyFileSync(path.join(source, name), dest)
    }
    const home = 'src/components/HomePage.astro'
    const unchanged = read(root, home)
    const lockText = read(root, 'theme.lock.json')
    fs.appendFileSync(path.join(candidate, home), '\n')
    const plan = { action: 'plan' as const, root, source: candidate }
    const apply = { ...plan, action: 'apply' as const }
    const stale = await starter(plan, trust)
    assert.deepEqual(stale.plan?.changed, [home])
    fs.appendFileSync(path.join(candidate, home), '\n')
    await assert.rejects(starter({ ...apply, token: stale.token }, trust))
    assert.equal(read(root, home), unchanged)
    const current = await starter(plan, trust)
    await starter({ ...apply, token: current.token }, trust)
    assert.notEqual(read(root, home), unchanged)
    await starter({ action: 'rollback', root, source: '' }, trust)
    assert.equal(read(root, home).replaceAll('\r\n', '\n'), unchanged.replaceAll('\r\n', '\n'))
    assert.equal(read(root, 'theme.lock.json'), lockText)
    const options = {
      cwd: root,
      windowsHide: true,
      timeout: 210000,
      env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
    }
    const args = ['ci', '--include=optional', '--no-fund', '--no-audit', '--prefer-offline']
    if (process.env.npm_execpath)
      execFileSync(process.execPath, [process.env.npm_execpath, ...args], options)
    else if (process.platform === 'win32')
      execFileSync('cmd.exe', ['/d', '/c', 'npm.cmd', ...args], options)
    else execFileSync('npm', args, options)
    const w = new Workspace(root, path.join(parent, 'profile'), undefined, true)
    const preview = new Preview(w, () => {}, { timeout: 130000 })
    const stop = () => preview.stop()
    process.once('exit', stop)
    try {
      const original = w.list().find((doc) => doc.kind === 'post')!
      const article = w.open(original.path)
      const marker = 'preview' + randomUUID().replaceAll('-', '')
      const draft = w.create({
        kind: 'draft',
        slug: word(),
        fields: { title: word() },
        body: word(),
      })
      const sealed = w.create({
        kind: 'locked',
        slug: word(),
        fields: { title: word() },
        body: word(),
        password: randomUUID(),
      })
      const hasPolicy = fs.existsSync(path.join(root, 'src/lib/content-html.mjs'))
      const example = hasPolicy
        ? '<kbd>' + marker + '</kbd>\n\n<script>' + marker + '</script>'
        : marker
      const writing = await preview.open(
        [{ ...article, raw: article.raw + '\n\n' + example }],
        true,
        true,
      )
      const response = await fetch(writing + '/' + article.slug + '/')
      assert.equal(response.status, 200)
      const html = await response.text()
      assert.ok(html.includes(marker), 'Unsaved input was not rendered in the writer preview')
      if (hasPolicy) {
        assert.ok(html.includes('<kbd>' + marker + '</kbd>'))
        assert.ok(!html.includes('<script>' + marker + '</script>'))
        assert.ok(html.includes('&lt;script&gt;' + marker + '&lt;/script&gt;'))
      }
      const live = await preview.open([], false)
      assert.equal((await fetch(live + '/')).status, 200)
      const gate = await fetch(live + '/' + encodeURIComponent(sealed.slug) + '/')
      assert.ok((await gate.text()).includes('post-password'))
      assert.ok((await preview.check()).includes('Pagefind'))
      const site = w.open('src/lib/site.json')
      const services = w.open('src/lib/services.json')
      const next = (doc: typeof site, props: object) => ({
        ...doc,
        raw: JSON.stringify({ ...JSON.parse(doc.raw), ...props }, null, 2) + '\n',
      })
      w.save([next(site, { language: 'en' }), next(services, { base: '/notes/' })])
      assert.ok((await preview.check()).includes('Pagefind'))
      assert.equal(w.open(original.path).raw, article.raw)
      assert.equal(w.open(draft.path).raw, draft.raw)
      assert.ok(fs.existsSync(path.join(root, 'node_modules/astro/bin/astro.mjs')))
    } finally {
      preview.stop()
      process.off('exit', stop)
      w.close()
    }
  },
)
