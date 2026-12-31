import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function requireArm64(platform = process.platform, arch = process.arch) {
  if (platform !== 'darwin' || arch !== 'arm64')
    throw Error(
      'Use native arm64 Node.js on Apple Silicon. Reinstall dependencies with npm ci --include=optional.',
    )
}

export function macLayout(output, pkg) {
  const folder = 'mac-arm64'
  const filename = 'Asterquire-Studio-' + pkg.version + '-macos-arm64.dmg'
  return {
    folder,
    filename,
    app: path.join(output, folder, pkg.productName + '.app'),
    dmg: path.join(output, filename),
  }
}

export function macConfig(pkg) {
  // Keep prerelease metadata in app.asar and the filename. Finder needs a numeric version.
  const version = pkg.version.split(/[-+]/)[0]
  return {
    mac: {
      category: 'public.app-category.productivity',
      bundleShortVersion: version,
      bundleVersion: version,
      identity: null,
      notarize: false,
    },
    dmg: { sign: false, writeUpdateInfo: false },
  }
}

// Free, ad hoc builds never search the keychain for a distribution identity.
// Resources contain data (including WASM), sealed by the outer app signature.
export async function signAdHoc(app, version) {
  requireArm64()
  const { signAsync } = await import('@electron/osx-sign')
  const entitlements = fileURLToPath(new URL('./mac-adhoc.plist', import.meta.url))
  await signAsync({
    app,
    version,
    platform: 'darwin',
    identity: '-',
    identityValidation: false,
    preAutoEntitlements: false,
    preEmbedProvisioningProfile: false,
    ignore: (file) => file.startsWith(path.join(app, 'Contents', 'Resources') + path.sep),
    optionsForFile: () => ({ entitlements, hardenedRuntime: true, timestamp: 'none' }),
  })
}

function read(command, ...args) {
  return execFileSync('/usr/bin/' + command, args, { encoding: 'utf8', timeout: 120000 }).trim()
}

export function verifyApp(app, pkg) {
  requireArm64()
  const contents = path.join(app, 'Contents')
  const plist = (key) =>
    read('plutil', '-extract', key, 'raw', '-o', '-', path.join(contents, 'Info.plist'))
  assert.equal(plist('CFBundleIdentifier'), 'org.asterquire.studio')
  assert.equal(plist('CFBundleExecutable'), pkg.productName)
  assert.equal(plist('CFBundleVersion'), macConfig(pkg).mac.bundleVersion)
  assert.equal(plist('CFBundleShortVersionString'), macConfig(pkg).mac.bundleShortVersion)
  const resources = path.join(contents, 'Resources')
  const icon = plist('CFBundleIconFile')
  assert.equal(path.basename(icon), icon)
  assert.ok(fs.statSync(path.join(resources, icon)).size > 0)
  assert.ok(!fs.existsSync(path.join(resources, 'default_app.asar')))
  const frameworks = path.join(contents, 'Frameworks')
  const helpers = fs
    .readdirSync(frameworks)
    .filter((name) => name.startsWith(pkg.productName + ' Helper') && name.endsWith('.app'))
  assert.ok(helpers.includes(pkg.productName + ' Helper (Renderer).app'))
  for (const binary of [
    path.join(contents, 'MacOS', pkg.productName),
    path.join(frameworks, 'Electron Framework.framework', 'Electron Framework'),
    ...helpers.map((name) => path.join(frameworks, name, 'Contents', 'MacOS', name.slice(0, -4))),
  ]) {
    fs.accessSync(binary, fs.constants.X_OK)
    assert.equal(read('lipo', '-archs', binary), 'arm64', binary)
  }
  read('codesign', '--verify', '--deep', '--strict', '--verbose=2', app)
  // codesign writes display output to stderr.
  const display = spawnSync('/usr/bin/codesign', ['-dvvv', app], { encoding: 'utf8', timeout: 30000 })
  assert.equal(display.status, 0, display.stderr)
  assert.match(display.stderr, /^Signature=adhoc$/m)
  const hash = display.stderr.match(/^CDHash=([a-f0-9]+)$/m)?.[1]
  assert.ok(hash, 'Missing CodeDirectory hash')
  return hash
}

export function verifyDmg(layout, pkg, hash) {
  requireArm64()
  assert.ok(fs.lstatSync(layout.dmg).isFile())
  read('hdiutil', 'verify', layout.dmg)
  const mount = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-dmg-'))
  let attached = false
  try {
    read('hdiutil', 'attach', '-readonly', '-nobrowse', '-mountpoint', mount, layout.dmg)
    attached = true
    assert.equal(fs.readlinkSync(path.join(mount, 'Applications')), '/Applications')
    const app = path.join(mount, pkg.productName + '.app')
    assert.ok(fs.lstatSync(app).isDirectory())
    assert.equal(verifyApp(app, pkg), hash, 'DMG contains a different app')
  } finally {
    if (attached) read('hdiutil', 'detach', mount)
    fs.rmdirSync(mount)
  }
  console.log(layout.filename, 'verified (ad hoc, not notarized)')
}
