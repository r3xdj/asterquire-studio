import { handbookFiles } from './handbook.mjs'
import { copyLanguageTools } from './language-runtime.mjs'
import { macConfig, macLayout, signAdHoc, requireArm64 } from './mac-package.mjs'
import { notices } from './notices.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const { build, Platform, Arch } = require('electron-builder')
const root = fileURLToPath(new URL('../', import.meta.url))
const pkg = require('../package.json')
const electronVersion = require('electron/package.json').version
const mac = process.platform === 'darwin'
const linux = process.platform === 'linux'
const unpacked = process.argv.includes('--dir')
const dmg = process.argv.includes('--dmg')
if (dmg && (!mac || unpacked)) throw Error('--dmg requires macOS and cannot be combined with --dir')
if (mac) {
  if (!unpacked && !dmg) throw Error('Use npm run pack or npm run mac:dmg for Apple Silicon.')
  requireArm64()
} else if ((!linux && process.platform !== 'win32') || process.arch !== 'x64') {
  throw Error('Expected Windows/Linux x64 or macOS arm64')
}
const platform = mac ? Platform.MAC : linux ? Platform.LINUX : Platform.WINDOWS
const target = unpacked ? 'dir' : mac ? 'dmg' : linux ? 'AppImage' : 'nsis'
// A fresh npm ci installs Electron's JS package. Packaging reads dist directly,
// so prepare the platform runtime even when nobody has started the editor yet.
execFileSync(process.execPath, [require.resolve('electron/install.js')], { stdio: 'inherit' })
const output = path.join(root, 'out')
fs.mkdirSync(output, { recursive: true })
const stage = fs.mkdtempSync(path.join(output, 'app-source-'))
try {
  const { name, version, description, productName } = pkg
  const manifest = {
    name,
    version,
    description,
    productName,
    author: 'r3xdj',
    homepage: 'https://github.com/r3xdj/asterquire-studio',
    license: 'MIT',
    desktopName: 'asterquire-studio.desktop',
    main: 'main.cjs',
  }
  fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(manifest, null, 2))
  for (const file of handbookFiles())
    fs.copyFileSync(path.join(root, 'dist', file), path.join(stage, file))
  const css = fs.readFileSync(path.join(root, 'dist/app.css'), 'utf8')
  for (const file of fs.readdirSync(path.join(root, 'dist'))) {
    if (/\.(?:svg|woff2)$/.test(file) && !css.includes(file)) continue
    if (
      /^(?:index\.html|main\.cjs|preload\.cjs|app\.(?:js|css)|asterquire\.(?:png|ico)|(?:dawn|twilight)-\w+\.svg)$/.test(
        file,
      )
    ) {
      fs.copyFileSync(path.join(root, 'dist', file), path.join(stage, file))
    }
  }
  const runtimePackage = mac ? null : linux ? 'node-linux-x64' : 'node-win-x64'
  const runtime = linux ? 'node' : 'node.exe'
  const nodeVersion = runtimePackage && pkg.optionalDependencies[runtimePackage]
  if (runtimePackage && require(runtimePackage + '/package.json').version !== nodeVersion)
    throw Error('Reinstall the locked Node.js runtime with npm ci --include=optional')
  await build({
    projectDir: stage,
    publish: 'never',
    targets: platform.createTarget([target], mac ? Arch.arm64 : Arch.x64),
    config: {
      appId: 'org.asterquire.studio',
      electronVersion,
      electronDist: path.join(root, 'node_modules/electron/dist'),
      asar: true,
      ...(mac ? macConfig(pkg) : {}),
      artifactName: mac
        ? macLayout(output, pkg).filename
        : linux
          ? 'Asterquire-Studio-${version}-linux-x64.${ext}'
          : 'Asterquire-Studio-${version}-windows-x64-setup.${ext}',
      afterPack: async ({ appOutDir }) => {
        const app = path.join(appOutDir, productName + '.app')
        const resources = mac
          ? path.join(app, 'Contents', 'Resources')
          : path.join(appOutDir, 'resources')
        fs.rmSync(path.join(resources, 'default_app.asar'), { force: true })
        copyLanguageTools(resources)
        fs.writeFileSync(path.join(resources, 'THIRD-PARTY-NOTICES.txt'), notices())
        if (mac) {
          // With a custom electronDist, Builder copies only Electron.app on macOS.
          for (const name of ['LICENSE', 'LICENSES.chromium.html']) {
            const dest = name === 'LICENSE' ? 'LICENSE.electron.txt' : name
            fs.copyFileSync(
              path.join(root, 'node_modules/electron/dist', name),
              path.join(resources, dest),
            )
          }
          return signAdHoc(app, electronVersion)
        }
        const dir = path.join(resources, 'runtime')
        fs.mkdirSync(dir, { recursive: true })
        fs.copyFileSync(
          path.join(root, 'node_modules', runtimePackage, 'bin', runtime),
          path.join(dir, runtime),
        )
        // The npm package for Windows only ships node.exe.
        fs.copyFileSync(
          path.join(root, 'scripts/licenses', 'node-' + nodeVersion + '.txt'),
          path.join(dir, 'LICENSE'),
        )
        if (linux)
          fs.copyFileSync(
            path.join(root, 'dist/asterquire.png'),
            path.join(resources, 'asterquire.png'),
          )
      },
      npmRebuild: false,
      directories: { output },
      files: ['**/*', '!node_modules/**/*'],
      icon: path.join(
        root,
        'dist',
        mac ? 'asterquire-mac.png' : linux ? 'asterquire.png' : 'asterquire.ico',
      ),
      win: { signAndEditExecutable: !process.argv.includes('--no-resource-edit') },
      nsis: {
        oneClick: false,
        perMachine: false,
        allowToChangeInstallationDirectory: true,
        deleteAppDataOnUninstall: false,
      },
      // Keep desktop launches consistent with launching the AppImage directly.
      appImage: { executableArgs: [] },
      linux: {
        syncDesktopName: true,
        category: 'Office',
        executableName: 'asterquire-studio',
        synopsis: 'Asterquire Studio for Astro',
      },
    },
  })
} finally {
  if (path.dirname(stage) === output && path.basename(stage).startsWith('app-source-'))
    fs.rmSync(stage, { recursive: true, force: true })
}
