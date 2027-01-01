import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { inspectTheme } from './contract'
import { discardTemporary, inside, real, retryTransient, version, withThemeWriter } from './store'

const unavailable = '請選擇可寫入且包含 package-lock.json 的網站。'
const standalone = '安裝套件需要獨立網站，請勿使用 npm 工作區或重新導向的設定。'
const redirected = 'node_modules 必須是網站內的一般資料夾。'
const changed = '網站或安裝設定已變更，請重新檢查。'
const missingTool = '找不到可用的 Node.js 或 npm，請安裝 Node.js 後再試。'
const timeout = '安裝套件逾時，請檢查網路後再試。'
const failed = '安裝套件失敗，請檢查網路、磁碟空間及鎖定檔。'
const restore = '無法自動還原套件，請檢查網站上層的 .asterquire-ci- 暫存資料夾。'
const win = process.platform === 'win32'

function directory(dir: string) {
  const stat = fs.lstatSync(dir, { bigint: true, throwIfNoEntry: false })
  if (!stat) return null
  if (!stat.isDirectory() || path.relative(dir, real(dir))) throw Error(redirected)
  return [stat.dev, stat.ino, stat.birthtimeNs].join('/')
}

function checkProject(root: string) {
  const local: string[] = []
  for (let dir = root; ; dir = path.dirname(dir)) {
    const file = path.join(dir, 'package.json')
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (stat) {
      if (!stat.isFile()) throw Error()
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
      if (pkg.workspaces != null) throw Error()
      // Local adapters are installed from source. Their own manifests can
      // change which scripts run even when the site's lockfile is unchanged.
      if (dir === root) {
        for (const group of [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies]) {
          for (const spec of Object.values(group ?? {})) {
            if (typeof spec !== 'string' || !spec.startsWith('file:')) continue
            const target = path.resolve(root, spec.slice(5))
            const file = inside(root, path.relative(root, target).split(path.sep).join('/'))
            const digest = version(
              fs.statSync(file).isDirectory() ? path.join(file, 'package.json') : file,
            )
            if (!digest) throw Error()
            local.push(digest)
          }
        }
      }
    }
    if (dir === path.dirname(dir)) break
  }
  if (fs.lstatSync(path.join(root, 'npm-shrinkwrap.json'), { throwIfNoEntry: false })) throw Error()
  const config = inside(root, '.npmrc')
  // Accept dependency/layout options such as the theme's install-links.
  // Do not honor project settings that route npm, credentials or logs elsewhere.
  if (fs.existsSync(config)) {
    if (!fs.lstatSync(config).isFile()) throw Error()
    for (const line of fs.readFileSync(config, 'utf8').split(/[\r\n]/)) {
      if (!line.trim() || /^[\s]*[#;]/.test(line)) continue
      if (
        !/^\s*(?:install-links|legacy-peer-deps|engine-strict|strict-peer-deps|ignore-scripts|fund|audit)\s*=\s*(?:true|false)\s*$/i.test(
          line,
        )
      )
        throw Error()
    }
  }
  return local
}

function snapshot(root: string) {
  try {
    const local = checkProject(root)
    const files = ['package.json', 'package-lock.json', '.npmrc'].map((name) =>
      version(inside(root, name)),
    )
    if (!files[0] || !files[1]) throw Error()
    return JSON.stringify([directory(root), ...files, ...local])
  } catch {
    throw Error(standalone)
  }
}

function within(root: string, file: string) {
  const relative = path.relative(root, file)
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep)
}

// Resolve both tools before changing cwd. cmd.exe would otherwise prefer npm.cmd from the site.
function runtime(root: string) {
  let node = '',
    npm = ''
  const dirs = new Set<string>()
  for (const item of (process.env.PATH || '').split(path.delimiter)) {
    const entry = item.replace(/^"(.*)"$/, '$1')
    if (
      !path.isAbsolute(entry) ||
      within(root, entry) ||
      /[\\/]node_modules[\\/]\.bin[\\/]?$/i.test(entry)
    )
      continue
    try {
      const dir = real(entry)
      if (within(root, dir) || !fs.statSync(dir).isDirectory()) continue
      dirs.add(dir)
    } catch {
      /* PATH can include absent tools. */
    }
  }
  function tool(file: string) {
    try {
      const resolved = real(file)
      if (!within(root, resolved) && fs.statSync(resolved).isFile()) return resolved
    } catch {
      /* Try the next installation. */
    }
    return ''
  }
  for (const dir of dirs) {
    node ||= tool(path.join(dir, win ? 'node.exe' : 'node'))
    npm ||= tool(path.join(dir, 'node_modules/npm/bin/npm-cli.js'))
    if (!win && !npm) {
      const target = tool(path.join(dir, 'npm'))
      if (path.basename(target) === 'npm-cli.js') npm = target
    }
    if (node && npm) break
  }
  if (!node || !npm) throw Error(missingTool)
  return { node, npm, search: [...dirs].join(path.delimiter) }
}

function install(root: string, temp: string, tools: ReturnType<typeof runtime>) {
  // Whitelist the environment. In particular, never forward Studio/CLI tokens,
  // NODE_OPTIONS, a developer's npm settings or unfiltered subprocess output.
  const env: NodeJS.ProcessEnv = {
    PATH: tools.search,
    HOME: temp,
    USERPROFILE: temp,
    TMPDIR: temp,
    TEMP: temp,
    TMP: temp,
    CI: 'true',
    npm_config_cache: path.join(temp, 'cache'),
    npm_config_userconfig: path.join(temp, 'user.npmrc'),
    npm_config_globalconfig: path.join(temp, 'global.npmrc'),
    npm_config_workspaces: 'false',
    npm_config_logs_max: '0',
    npm_config_update_notifier: 'false',
    npm_config_fund: 'false',
    npm_config_audit: 'false',
  }
  if (win) {
    for (const name of ['SystemRoot', 'WINDIR', 'PATHEXT', 'ComSpec']) env[name] = process.env[name]
    env.NoDefaultCurrentDirectoryInExePath = '1'
    env.APPDATA = env.LOCALAPPDATA = temp
  }
  return new Promise<void>((resolve, reject) => {
    const child = spawn(tools.node, [tools.npm, 'ci', '--include=optional'], {
      env,
      cwd: root,
      stdio: 'ignore',
      windowsHide: true,
      detached: !win,
      shell: false,
    })
    let expired = false
    const timer = setTimeout(
      () => {
        if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
        expired = true
        try {
          if (win)
            execFileSync(
              path.join(process.env.SystemRoot!, 'System32/taskkill.exe'),
              ['/pid', String(child.pid), '/t', '/f'],
              { timeout: 5000, windowsHide: true, stdio: 'ignore' },
            )
          else process.kill(-child.pid, 'SIGKILL')
        } catch {
          child.kill('SIGKILL')
        }
      },
      10 * 60 * 1000,
    )
    child.once('error', () => {
      clearTimeout(timer)
      reject(Error(failed))
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (expired) reject(Error(timeout))
      else if (code === 0) resolve()
      else reject(Error(failed))
    })
  })
}

export async function installSite(
  root: string,
  confirm: (root: string) => Promise<boolean>,
  authorize?: () => void,
): Promise<ReturnType<typeof inspectTheme> | null> {
  authorize?.()
  const original = inspectTheme(root)
  const site = original.root
  if (!original.writable || !original.hasLock || site === path.dirname(site)) throw Error(unavailable)
  try {
    fs.accessSync(site, fs.constants.W_OK)
  } catch {
    throw Error(unavailable)
  }
  const modules = path.join(site, 'node_modules')
  const previous = directory(modules)
  if (original.installed && !original.mismatch.length) return original
  const before = snapshot(site)
  const identity = directory(site)
  if (!(await confirm(site))) return null
  if (!fs.existsSync(site)) throw Error(changed)
  function verify() {
    authorize?.()
    try {
      fs.accessSync(site, fs.constants.W_OK)
      if (real(root) !== site || snapshot(site) !== before) throw Error()
      const info = inspectTheme(site)
      if (!info.writable || !info.hasLock || info.linked) throw Error()
      return info
    } catch {
      throw Error(changed)
    }
  }
  async function run() {
    const current = verify()
    if (directory(modules) !== previous) throw Error(changed)
    if (current.installed && !current.mismatch.length) return current
    const tools = runtime(site)
    let temp: string
    try {
      temp = fs.mkdtempSync(path.join(path.dirname(site), '.asterquire-ci-'))
    } catch {
      throw Error(failed)
    }
    const scratch = directory(temp)
    const backup = path.join(temp, 'previous')
    let moved = false,
      started = false,
      keep = false
    try {
      if (previous) {
        retryTransient(() => fs.renameSync(modules, backup))
        moved = true
      }
      started = true
      await install(site, temp, tools)
      const result = verify()
      if (!result.installed || result.mismatch.length || !directory(modules)) throw Error(failed)
      return result
    } catch (error) {
      if (started) {
        try {
          authorize?.()
          if (
            directory(site) !== identity ||
            directory(temp) !== scratch ||
            (moved && directory(backup) !== previous)
          )
            throw Error()
          if (directory(modules))
            retryTransient(() => fs.renameSync(modules, path.join(temp, 'partial')))
          if (moved) retryTransient(() => fs.renameSync(backup, modules))
        } catch {
          keep = true
          throw Error(restore)
        }
      }
      if (error instanceof Error && [changed, timeout].includes(error.message)) throw error
      throw Error(failed)
    } finally {
      if (!keep) {
        try {
          if (directory(temp) !== scratch) throw Error()
          discardTemporary(path.dirname(site), temp, '.asterquire-ci')
        } catch {
          throw Error('無法清理套件暫存檔，請檢查網站上層的 .asterquire-ci- 暫存資料夾。')
        }
      }
    }
  }
  return authorize ? run() : withThemeWriter(site, run)
}
