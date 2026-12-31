const path = require('node:path')

// Start the packaged executable directly. A trailing "." is only valid for source runs.
async function launchStudio(profile, env, timeout) {
  const { _electron } = require('playwright-core')
  const packaged = process.argv.includes('--packaged')
  let executablePath
  if (packaged) {
    const { productName } = require('../package.json')
    const out = path.resolve(__dirname, '../out')
    if (process.platform === 'darwin') {
      const { macLayout, requireArm64 } = await import('../scripts/mac-package.mjs')
      requireArm64()
      const { app } = macLayout(out, require('../package.json'))
      executablePath = path.join(app, 'Contents', 'MacOS', productName)
    } else if (process.platform === 'win32') {
      executablePath = path.join(out, 'win-unpacked', productName + '.exe')
    } else if (process.platform === 'linux') {
      executablePath = path.join(out, 'linux-unpacked', 'asterquire-studio')
    } else throw Error('Unsupported packaged test platform')
  }
  const app = await _electron.launch({
    executablePath,
    args: ['--user-data-dir=' + profile, ...(packaged ? [] : ['.'])],
    chromiumSandbox: true,
    env,
    timeout,
  })
  if (packaged) {
    try {
      const [built, arch] = await app.evaluate(({ app }) => [app.isPackaged, process.arch])
      if (!built || arch !== process.arch) throw Error('Unexpected Studio executable or architecture')
    } catch (error) {
      await app.close().catch(() => app.process().kill())
      throw error
    }
  }
  return app
}
exports.launchStudio = launchStudio
