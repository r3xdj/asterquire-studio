import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { activeApp } from './app-session'
import type { startup } from './startup'

type Tool = 'git' | 'gh' | 'node'
type Report = Awaited<ReturnType<typeof startup>>
type Result = 'installed' | 'opened' | 'cancelled'
type Confirm = (message: string) => Promise<boolean>
type Open = (url: string) => Promise<void>
const packages = {
  git: { name: 'Git', id: 'Git.Git', formula: 'git', url: 'https://git-scm.com/install/' },
  gh: { name: 'GitHub CLI', id: 'GitHub.cli', formula: 'gh', url: 'https://cli.github.com/' },
  node: {
    name: 'Node.js 24 + npm',
    id: 'OpenJS.NodeJS.24',
    formula: 'node@24',
    url: 'https://nodejs.org/en/download/archive/v24.24.0',
  },
}
const windows = {
  git: 'C:\\Program Files\\Git\\cmd',
  gh: 'C:\\Program Files\\GitHub CLI',
  node: 'C:\\Program Files\\nodejs',
}
const powershell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
const brew = '/opt/homebrew/bin/brew'
const installLimit = 10 * 60 * 1000
const probeLimit = 20000
const failure = '工具設定未完成，請重新檢查或使用官方安裝說明。'
// Ask Windows for the registered App Installer rather than looking up a user-supplied
// executable on PATH. The script, package family and all arguments are immutable.
const discover = [
  '-NoLogo',
  '-NonInteractive',
  '-NoProfile',
  '-Command',
  "$ErrorActionPreference='Stop'; $p=Get-AppxPackage -Name Microsoft.DesktopAppInstaller; " +
    "if ($p.PackageFamilyName -eq 'Microsoft.DesktopAppInstaller_8wekyb3d8bbwe' -and " +
    "$p.SignatureKind -in 'Store','System' -and $p.Status -eq 'Ok') { $p.InstallLocation }",
]
const signedDirectory =
  /^C:\\Program Files\\WindowsApps\\Microsoft\.DesktopAppInstaller_\d+\.\d+\.\d+\.\d+_(?:x64|arm64|x86)__8wekyb3d8bbwe$/i
const exec = promisify(execFile)
type Host = {
  platform: string
  arch: string
  env: NodeJS.ProcessEnv
  trusted: (file: string) => boolean
  exists: (file: string) => boolean
  run: (exe: string, args: string[], env: NodeJS.ProcessEnv, timeout: number) => Promise<string>
}
const host: Host = {
  platform: process.platform,
  arch: process.arch,
  env: process.env,
  exists: fs.existsSync,
  trusted(file) {
    try {
      const actual = fs.realpathSync.native(file)
      const info = fs.statSync(actual)
      if (!info.isFile()) return false
      if (process.platform === 'win32') return actual.toLowerCase() === file.toLowerCase()
      return (
        (actual === file ||
          (file === brew && actual === '/opt/homebrew/Homebrew/bin/brew') ||
          (file !== brew && actual.startsWith('/opt/homebrew/Cellar/'))) &&
        !!(info.mode & 0o111) &&
        !(info.mode & 0o002) &&
        (info.uid === 0 || info.uid === process.getuid?.())
      )
    } catch {
      return false
    }
  },
  async run(exe, args, env, timeout) {
    const child = exec(exe, args, {
      env,
      windowsHide: true,
      timeout,
      maxBuffer: 2 * 1024 * 1024,
      cwd: process.platform === 'win32' ? 'C:\\Windows\\System32' : '/',
      shell: false,
    })
    child.child.stdin?.end()
    const { stdout, stderr } = await child
    return (args.includes('--dry-run') ? stdout + '\n' + stderr : stdout).trim()
  },
}
function childEnv(h: Host) {
  const e: NodeJS.ProcessEnv = {}
  const win = h.platform === 'win32'
  for (const k of win
    ? [
        'LOCALAPPDATA',
        'APPDATA',
        'ProgramData',
        'USERPROFILE',
        'TEMP',
        'TMP',
        'ProgramFiles',
        'ProgramFiles(x86)',
      ]
    : ['HOME', 'TMPDIR', 'USER', 'LOGNAME']) {
    if (h.env[k]) e[k] = h.env[k]
  }
  if (win)
    return {
      ...e,
      SystemRoot: 'C:\\Windows',
      WINDIR: 'C:\\Windows',
      PATH: 'C:\\Windows\\System32;C:\\Windows',
      PSModulePath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules',
    }
  return {
    ...e,
    PATH: '/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin',
    LANG: 'en_US.UTF-8',
    HOMEBREW_NO_AUTO_UPDATE: '1',
    HOMEBREW_NO_INSTALL_UPGRADE: '1',
    HOMEBREW_NO_INSTALL_CLEANUP: '1',
    HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK: '1',
    HOMEBREW_NO_ANALYTICS: '1',
    NONINTERACTIVE: '1',
  }
}
function sourceOK(raw: string) {
  const s = JSON.parse(raw.replace(/^\uFEFF/, ''))
  return (
    s?.Name === 'winget' &&
    s.Arg === 'https://cdn.winget.microsoft.com/cache' &&
    s.Type === 'Microsoft.PreIndexed.Package' &&
    s.Identifier === 'Microsoft.Winget.Source_8wekyb3d8bbwe' &&
    s.Data === s.Identifier
  )
}
function windowsArgs(tool: Tool) {
  return [
    '--id',
    packages[tool].id,
    '--exact',
    '--source',
    'winget',
    ...(tool === 'node' ? ['--version', '24.24.0'] : []),
    '--disable-interactivity',
  ]
}
function packageOK(tool: Tool, description: string) {
  if (!description.includes('[' + packages[tool].id + ']')) return false
  const sources = {
    git: /https:\/\/github\.com\/git-for-windows\/git\/releases\/download\/v[\d.]+\.windows\.\d+\/Git-[\d.]+-(?:64-bit|arm64)\.exe(?:\s|$)/i,
    gh: /https:\/\/github\.com\/cli\/cli\/releases\/download\/v[\d.]+\/gh_[\d.]+_windows_(?:amd64|arm64|386)\.msi(?:\s|$)/i,
    node: /https:\/\/nodejs\.org\/dist\/v24\.24\.0\/node-v24\.24\.0-(?:x64|arm64)\.msi(?:\s|$)/,
  }
  return description
    .split(/\s+/)
    .some((part) => part.startsWith('https://') && sources[tool].exec(part)?.index === 0)
}
async function windowsManager(h: Host, tool: Tool, env: NodeJS.ProcessEnv) {
  const dir = await h.run(powershell, discover, env, probeLimit)
  if (!signedDirectory.test(dir)) return
  const exe = dir + '\\winget.exe'
  if (!h.trusted(exe)) return
  const source = await h.run(
    exe,
    ['source', 'export', 'winget', '--disable-interactivity'],
    env,
    probeLimit,
  )
  if (!sourceOK(source)) return
  const info = await h.run(exe, ['show', ...windowsArgs(tool)], env, probeLimit)
  if (packageOK(tool, info)) return exe
}
async function brewManager(h: Host, tool: Tool, env: NodeJS.ProcessEnv) {
  const installed = await h.run(brew, ['list', '--formula', '--versions'], env, probeLimit)
  if (installed.split(/\r?\n/).some((row) => row.split(/[@\s]/)[0] === tool)) return
  const preview = await h.run(
    brew,
    ['install', '--formula', '--dry-run', 'homebrew/core/' + packages[tool].formula],
    env,
    probeLimit,
  )
  if (!preview.includes(packages[tool].formula) || /upgrad|reinstall|overwrite/i.test(preview)) return
  return brew
}
function folder(h: Host, tool: Tool) {
  if (h.platform === 'win32') return windows[tool]
  if (h.platform === 'darwin' && h.arch === 'arm64')
    return '/opt/homebrew/opt/' + packages[tool].formula + '/bin'
}
function executable(h: Host, tool: Tool, dir: string) {
  return h.platform === 'win32' ? path.win32.join(dir, tool + '.exe') : path.posix.join(dir, tool)
}
function onPath(h: Host, dir: string) {
  const win = h.platform === 'win32'
  return (h.env.PATH || '')
    .split(win ? ';' : ':')
    .some((p) => (win ? p.toLowerCase() === dir.toLowerCase() : p === dir))
}
// Append only the requested tool's verified directory to the Studio process. Never
// modify shell profiles, system PATH, Git configuration or the chosen Node runtime.
function adopt(h: Host, tool: Tool, dir: string) {
  if (onPath(h, dir) || !h.trusted(executable(h, tool, dir))) return false
  const sep = h.platform === 'win32' ? ';' : ':'
  const current = h.env.PATH || ''
  h.env.PATH = current ? current + sep + dir : dir
  return true
}
export function toolSetup(h: Host) {
  return async function setup(
    tool: Tool,
    report: Report,
    confirm: Confirm,
    open: Open,
  ): Promise<Result> {
    if (!Object.hasOwn(packages, tool)) throw Error(failure)
    const allowed = () => tool !== 'gh' || (!report.appMode && !activeApp())
    if (!allowed() || (tool === 'node' ? report.compatible && !!report.npm : !!report[tool]))
      return 'cancelled'
    const { name, url, formula } = packages[tool]
    const win = h.platform === 'win32'
    const dir = folder(h, tool)
    const existingNode =
      tool === 'node' &&
      (!!report.systemNode || (!report.bundled && !!report.activeNode) || !!report.npm)
    const installed = dir && h.exists(executable(h, tool, dir))
    const help = async (): Promise<Result> => {
      if (!allowed()) return 'cancelled'
      try {
        await open(url)
        return 'opened'
      } catch {
        throw Error(failure)
      }
    }
    const manager = win ? powershell : brew
    const canInstall = !!dir && !existingNode && !installed && h.trusted(manager)
    if (!canInstall) {
      if (dir && installed && !existingNode && !onPath(h, dir) && h.trusted(executable(h, tool, dir))) {
        if (
          !(await confirm(
            name +
              '\n' +
              dir +
              '\n偵測到工具。僅在本次 Studio 工作階段加入此路徑並重新檢查。\nUse the detected folder for this Studio session only and recheck.',
          ))
        )
          return 'cancelled'
        if (allowed() && adopt(h, tool, dir)) return 'installed'
      }
      if (
        !allowed() ||
        !(await confirm(
          name +
            '\n' +
            url +
            '\n使用預設瀏覽器開啟官方安裝說明，不會自動安裝或更新。\nOpen the official page in your default browser. No automatic install or upgrade.',
        ))
      )
        return 'cancelled'
      return help()
    }
    const args = win
      ? ['install', ...windowsArgs(tool), '--no-upgrade']
      : ['install', '--formula', 'homebrew/core/' + formula]
    const command = (win ? 'winget' : brew) + ' ' + args.join(' ')
    const message = [
      name +
        ' · ' +
        (win ? 'Microsoft WinGet (PowerShell · App Installer)' : 'Homebrew · homebrew/core'),
      command,
      '檢查來源後下載並安裝缺少的工具，可能新增相依套件、變更 PATH 或要求系統確認。安裝後會重新檢查。',
      'Check the source, install the missing tool and recheck. Dependencies, PATH changes or system approval may be required.',
      '來源或版本無法確認時改開官方頁面。 / If verification fails, open the official page instead.',
      url,
    ].join('\n')
    if (!(await confirm(message)) || !allowed()) return 'cancelled'
    const env = childEnv(h)
    const exe = await (win ? windowsManager : brewManager)(h, tool, env).catch(() => undefined)
    if (!allowed()) return 'cancelled'
    if (!exe || !h.trusted(exe)) return help()
    if (h.exists(executable(h, tool, dir))) return adopt(h, tool, dir) ? 'installed' : 'cancelled'
    try {
      await h.run(exe, args, env, installLimit)
    } catch {
      throw Error(failure)
    }
    adopt(h, tool, dir)
    return 'installed'
  }
}
export const setupTool = toolSetup(host)
