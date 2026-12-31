const { _electron } = require('playwright-core')
const { localTools } = require('./local-tools.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')

async function check() {
  const theme = fs.realpathSync.native(process.env.ASTERQUIRE_THEME)
  const parent = fs.realpathSync.native(process.env.RUNNER_TEMP || os.tmpdir())
  const tmp = fs.mkdtempSync(path.join(parent, 'aq-lock-'))
  const root = path.join(tmp, randomUUID())
  const running = new Set()
  const cleanup = () => {
    if (fs.existsSync(tmp) && fs.realpathSync.native(tmp) === tmp && path.dirname(tmp) === parent)
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8 })
  }
  const stop = () => {
    for (const app of running) app.process().kill('SIGKILL')
    process.exit(1)
  }
  process.once('exit', cleanup)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    const env = { ...localTools(tmp), TEMP: tmp, TMP: tmp, TMPDIR: tmp }
    delete env.ELECTRON_RUN_AS_NODE
    execFileSync(process.execPath, [path.join(theme, 'scripts/create.mjs'), root], { env })
    const open = async () => {
      const profile = path.join(tmp, randomUUID())
      const app = await _electron.launch({
        executablePath: require('electron'),
        args: ['--user-data-dir=' + profile, '.'],
        env,
        chromiumSandbox: true,
        timeout: 45000,
      })
      running.add(app)
      await app.evaluate(({ dialog }, expected) => {
        dialog.showMessageBox = async (_win, options) => ({
          response: options.detail?.includes(expected) ? 1 : 0,
          checkboxChecked: false,
        })
      }, root)
      const page = await app.firstWindow()
      await page.locator('#workspace').waitFor({ timeout: 30000 })
      const call = (key, arg = null) =>
        page.evaluate(([k, v]) => window.studio.invoke(k, v), [key, arg])
      const quit = async (crash = false) => {
        const closed = app.waitForEvent('close', { timeout: 20000 })
        if (crash) await app.evaluate(() => process.kill(process.pid, 'SIGKILL')).catch(() => {})
        else await call('quit').catch(() => {})
        await closed
        running.delete(app)
      }
      return { call, quit, attach: () => call('attach', { root, trust: true }) }
    }
    const a = await open()
    const b = await open()
    console.log('Both Studio processes started')
    const site = await a.attach()
    const name = site.entries.find((entry) => entry.kind === 'post').path
    const read = () => fs.readFileSync(path.join(root, name), 'utf8')
    const original = read()
    const busy = /另一個工作室/
    await assert.rejects(b.attach(), busy)
    const plan = { root, action: 'plan', source: theme }
    const { token } = await b.call('starter', plan)
    await assert.rejects(b.call('starter', { ...plan, token, action: 'apply' }), busy)
    await assert.rejects(b.call('starter', { ...plan, action: 'rollback' }), busy)
    await a.quit()
    console.log('Competing attach and upgrade refused, owner closed')
    await b.attach()
    const lock = () => {
      const names = fs.readdirSync(tmp).filter((n) => /^asterquire-writer-[a-f0-9]+\.lock$/.test(n))
      assert.equal(names.length, 1)
      return path.join(tmp, names[0])
    }
    const lease = lock()
    const first = fs.statSync(lease).mtimeMs
    await delay(5400)
    assert.ok(fs.statSync(lease).mtimeMs > first, 'Heartbeat did not renew the lock')
    const draft = await b.call('read', name)
    const changed = { ...draft, raw: draft.raw + '\n' + randomUUID() }
    const c = await open()
    fs.renameSync(lease, path.join(tmp, randomUUID()))
    await c.attach()
    await assert.rejects(b.call('save', [changed]), /工作區鎖/)
    assert.equal(read(), original)
    await b.quit()
    console.log('Replaced owner stopped writing')
    assert.equal(lock(), lease)
    await c.call('save', [changed])
    // Successful article edits also add or refresh the publication timestamp.
    const withoutStamp = (text) => text.replace(/^updated: [^\n]+\n/m, '')
    const committed = read()
    assert.equal(withoutStamp(committed), withoutStamp(changed.raw))
    const d = await open()
    await c.quit(true)
    console.log('Interrupted writer stopped')
    await assert.rejects(d.attach(), busy)
    await delay(16500)
    await d.attach()
    const saved = await d.call('read', name)
    assert.equal(saved.raw, committed)
    await d.call('save', [{ ...saved, raw: original }])
    assert.equal(withoutStamp(read()), withoutStamp(original))
    await d.quit()
    assert.ok(!fs.existsSync(lease))
    console.log('Exclusive editing, theme update guard, heartbeat, replacement, crash expiry and recovery passed.')
  } finally {
    for (const app of running) {
      const closed = app.waitForEvent('close', { timeout: 5000 }).catch(() => {})
      await app.close().catch(() => app.process().kill('SIGKILL'))
      await closed
    }
    cleanup()
    process.off('exit', cleanup)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
}

check().catch((error) => {
  console.error(error.message.split('\n')[0])
  process.exitCode = 1
})
