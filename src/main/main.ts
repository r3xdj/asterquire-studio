import { PushGate } from './push-gate'
import { installSite } from './install-site'
import { setupTool } from './setup-tools'
import { GithubApp, installationUrl } from './github-app'
import { linuxBackend, linuxKeyring, secureLinuxBackend } from './linux-keyring'
import { activeApp, setApp, appDenied } from './app-session'
import { repositories, connectRepository } from './app-repository'
import { cancelText, findText, previewText, applyText, undoText } from './site-search'
import { writeWebFont } from './web-font'
import { remoteImage } from './remote-image'
import { DesktopScale } from './display'
import { reportURL, type Monitor } from './deployment'
import { clipboard, shell } from 'electron'
import { PushMonitor, publicSite, pushURL, type PushTarget } from './push-monitor'
import { Updates, type Install } from './updates'
import { releaseLink } from '../shared/release-link'
import { profileBackup, writeSettings } from './profile'
import { retention } from './retention'
import { StateSync } from './sync'
import { verify } from './state-repo'
import { impact, batch } from './batch'
import { indexedBody, workspaceModules } from './outline'
import { moduleApply, moduleScan } from './module-migration'
import { LinkChecks } from './link-checks'
import { audit, publicationAudit } from './audit'
import { publicationPlan } from './publication-plan'
import { PackagePlayer } from './package-player'
import { ImportPlan, newPage, zipFiles, folderFiles } from './package'
import { app, BrowserWindow, ipcMain, dialog, safeStorage, session, nativeImage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { startup } from './startup'
import { Menu } from 'electron'
import { desktopPath } from '../shared/platform'
const systemPath = desktopPath(process.platform, process.arch, process.env.PATH || '')
if (process.platform === 'darwin') process.env.PATH = systemPath
let bundledNode = false
let github: GithubApp
let setupComplete = false
let installing = false
async function allowSetup(detail: string) {
  const result = await dialog.showMessageBox(win, {
    title: 'Asterquire Studio',
    type: 'question',
    message: '確認執行這項操作？ / Allow this operation?',
    detail,
    buttons: ['取消 / Cancel', '允許 / Allow'],
    defaultId: 0,
    cancelId: 0,
  })
  return result.response === 1
}
let updates: Updates | undefined
function installation(): Install {
  if (!app.isPackaged) return 'source'
  if (process.platform === 'win32') return 'windows'
  if (process.platform === 'darwin') return 'dmg'
  try {
    const kind = fs.readFileSync(path.join(process.resourcesPath, 'install-source'), 'utf8').trim()
    if (kind === 'pacman' || kind === 'deb' || kind === 'rpm') return kind
  } catch {
    /* Unknown installations are always updated manually. */
  }
  return process.platform === 'linux' && process.env.APPIMAGE ? 'appimage' : 'unknown'
}
// Use the same Blog runtime from the desktop launcher and the development shell.
if (process.arch === 'x64' && ['win32', 'linux'].includes(process.platform)) {
  const dir = app.isPackaged
    ? path.join(process.resourcesPath, 'runtime')
    : path.resolve(
        __dirname,
        '../node_modules',
        process.platform === 'win32' ? 'node-win-x64' : 'node-linux-x64',
        'bin',
      )
  if (fs.existsSync(path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node'))) {
    bundledNode = true
    process.env.PATH = dir + path.delimiter + (process.env.PATH || '')
  }
}
import { pathToFileURL } from 'node:url'
import { watch, type FSWatcher } from 'chokidar'
import { commands, type Input, type Results } from '../shared/api'
import { practiceRoot, guardPractice } from './practice'
import { Workspace } from './workspace'
import { localDraft } from './local-drafts'
import { inside, storageError, atomic, read, type Vault } from './store'
import { siteAction, installPreviewNavigation } from './site-frame'
import { assetFolders } from './asset-folders'
import { manageAsset } from './media'
import { environment, initializeGit } from './environment'
import { starter } from './starter'
import { inspectTheme } from './contract'
import { BlogGit } from './git'
import { documentGit } from './document-status'
import { inspectAccess, useGhHelper, type GhHelper } from './git-access'
import { scopeChanged } from './source-sync'
import { catalogue, saveCatalogue, ideas } from './collections'
import { inspectArticle, exportArticle } from './export-article'
import { exportBook } from './export-book'
import { shelf, reserve } from './reservations'
import { ReaderWindow } from './reader'
import { Preview, removeStalePreviews } from './preview'

import { diagnose } from './diagnostics'
let diagnostics: AbortController | undefined
const practice = process.argv.includes('--asterquire-practice')
  ? practiceRoot(app.getPath('userData'))
  : ''
const index = path.join(__dirname, 'index.html')
const keyring =
  process.platform === 'linux' && !practice
    ? linuxKeyring(app.getPath('userData'), app.commandLine)
    : undefined
const startTour = process.argv.includes('--asterquire-tour')
const publicURL = pathToFileURL(index).href + (startTour ? '?tour=1' : '')
let designPreview: Preview | undefined
let win: BrowserWindow
let scale: DesktopScale
let workspace: Workspace | undefined, watcher: FSWatcher | undefined, preview: Preview | undefined
let currentReview = 0
let links: LinkChecks | undefined
let stateLink: StateSync | undefined
let plan: ImportPlan | undefined
const games = new PackagePlayer()
const monitors = new WeakMap<Workspace, Monitor>()
const outgoing = new PushGate()
const pushed = new PushMonitor(() => {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) event('deployment')
})
function monitorPush(w: Workspace, target: PushTarget) {
  if (practice || workspace !== w) return
  const origin = w.info.siteOrigin
  let site = publicSite(origin)
  try {
    const settings = JSON.parse(read(inside(w.root, 'src/lib/services.json')))
    site = new URL(settings.siteUrl).origin === origin ? publicSite(origin, settings.base) : undefined
  } catch {
    // Older projects may only declare a literal site origin.
  }
  pushed.start(
    target,
    () => {
      if (workspace !== w) return false
      w.authorize()
      return true
    },
    site,
  )
}
const reviews = new WeakMap<Workspace, NonNullable<Results['remoteReview']>>()
let reviewSequence = 0
let ghHelper: GhHelper | undefined
function blogGit(w: Workspace) {
  const helper = ghHelper?.active ? ghHelper : undefined
  return new BlogGit(
    w.root,
    w.store,
    (root) => inspectAccess(root, undefined, helper),
    helper,
    (target) => monitorPush(w, target),
  )
}
let statusScan: ReturnType<BlogGit['status']> | undefined
let syncingState = false
let busy = false,
  quitting = false
const reader: ReaderWindow = new ReaderWindow(
  () => preview,
  (name) => event(name),
)
const event = (name: string) => {
  if (name === 'stopped') reader.close()
  if (name === 'restarting') reader.suspend()
  if (win && !win.isDestroyed()) win.webContents.send('studio:change', name)
}
function release() {
  pushed.stop()
  if (ghHelper) ghHelper.active = false
  ghHelper = undefined
  diagnostics?.abort()
  games.close()
  games.status = undefined
  reader.close()
  stateLink?.close()
  stateLink = undefined
  plan = undefined
  designPreview?.stop()
  designPreview = undefined
  preview?.stop()
  preview = undefined
  void watcher?.close()
  watcher = undefined
  workspace?.close()
  links?.close()
  links = undefined
  workspace = undefined
}
// Only pre-local-key snapshots used Electron's OS credential store. Even
// probing availability can open a wallet, so Linux recovery is opt-in.
function legacyVault(): Vault | undefined {
  if (process.platform === 'linux' && !process.argv.includes('--restore-legacy-backups')) return
  return {
    open(blob) {
      if (
        (process.platform === 'linux' && !secureLinuxBackend(linuxBackend(safeStorage))) ||
        !safeStorage.isEncryptionAvailable()
      )
        throw Error('無法讀取舊版備份')
      return safeStorage.decryptString(Buffer.from(blob, 'base64'))
    },
  }
}
async function attach({ root, trust }: Input['attach']): Promise<Results['attach']> {
  const profile = app.getPath('userData')
  inspectTheme(root)
  const report = await environment(root, trust)
  if (workspace && report.root === workspace.root) release()
  const next = new Workspace(report.root, profile, legacyVault(), trust)
  const allowed = trust && next.info.writable
  next.info.git = report.git
  release()
  workspace = next
  stateLink = new StateSync(next)
  if (allowed) removeStalePreviews(next)
  atomic(path.join(profile, 'last.json'), JSON.stringify({ root: next.root }))
  const entries = next.list()
  preview = new Preview(next, event)
  let timer: NodeJS.Timeout
  watcher = watch(
    [
      'source',
      'assets',
      'scripts',
      'src',
      'astro.config.mjs',
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'jsconfig.json',
    ].map((n) => path.join(next.root, n)),
    {
      ignoreInitial: true,
      ignored: (f) => /^\.asterquire-[a-f0-9-]+\.tmp$/i.test(path.basename(f)),
      followSymlinks: false,
      // On Linux a quick add/unlink can disappear from chokidar's pending
      // writes even after a Git status scan has seen the new file. Debounce
      // the whole batch instead so the last removal invalidates that scan.
      awaitWriteFinish:
        process.platform === 'linux' ? false : { stabilityThreshold: 250, pollInterval: 80 },
    },
  )
  watcher
    .on('error', () => event('watchError'))
    .on('all', () => {
      clearTimeout(timer)
      timer = setTimeout(
        () => {
          if (workspace === next) event('disk')
        },
        process.platform === 'linux' ? 600 : 350,
      )
    })
  return {
    ...report,
    ...next.info,
    entries,
    trusted: trust,
    buffers: allowed ? next.buffers() : [],
    unavailableBackups: [...next.unavailableBackups],
    sync: stateLink.status(),
    preferences: next.store.load('prefs.json', {}),
  }
}
async function execute<K extends keyof Input>(key: K, payload: unknown) {
  if (!Object.hasOwn(commands, key)) throw Error('未知的操作')
  const parsed = commands[key].safeParse(payload)
  if (!parsed.success) throw Error('操作參數格式錯誤')
  // The schema above is the only ingress. Keep command names explicit in this switch.
  const arg = parsed.data as any
  if (key === 'updates') {
    updates ??= new Updates(app.getPath('userData'), app.getVersion(), installation(), process.arch)
    if (arg === 'start' && (practice || process.env.ASTERQUIRE_OFFLINE === '1'))
      return updates.snapshot()
    return updates.run(
      arg,
      (url) => shell.openExternal(url),
      (file) => shell.showItemInFolder(file),
    )
  }
  if (key === 'setupTool') {
    if (practice || workspace || busy || syncingState) throw Error('目前無法變更啟動工具。')
    busy = installing = true
    try {
      const report = await startup(app.getPath('userData'), systemPath, bundledNode)
      return await setupTool(arg, report, allowSetup, (url) => shell.openExternal(url))
    } finally {
      busy = installing = false
    }
  }
  if (key === 'linuxKeyring') {
    if (!keyring) return null
    if (arg.action !== 'status' && (busy || installing || github.status().code))
      throw Error('目前有其他作業進行中')
    if (arg.action === 'choose') {
      try {
        keyring.choose(arg.provider)
      } catch {
        throw Error('無法更新 GitHub 登入設定，請檢查本機儲存空間。')
      }
    }
    if (arg.action === 'check') github.checkStorage()
    return keyring.report(safeStorage, github.storageAvailability)
  }
  if (key === 'githubApp') {
    if (practice) throw Error('本機演練不使用 GitHub App')
    if (arg.action === 'status') return github.status()
    if (arg.action === 'copy') {
      const status = github.status()
      if (!status.code) throw Error(appDenied)
      // Write only the current, unexpired user code. No general clipboard IPC.
      clipboard.writeText(status.code)
      return status
    }
    if (arg.action === 'install' || arg.action === 'open') {
      if (arg.action === 'open' && !github.status().code) throw Error(appDenied)
      await shell.openExternal(
        arg.action === 'install' ? installationUrl : 'https://github.com/login/device',
      )
      return github.status()
    }
    if (arg.action === 'cancel') {
      await github.cancel()
      return github.status()
    }
    if (busy || syncingState || statusScan) throw Error('目前有其他作業進行中')
    if (workspace && (!activeApp()?.userId || ['logout', 'cli'].includes(arg.action)))
      throw Error('請先儲存並重啟工作室，再切換登入方式。')
    busy = true
    try {
      if (!workspace && ['start', 'logout', 'cli'].includes(arg.action)) setupComplete = false
      if (arg.action === 'start')
        await github.start(!!arg.remember, workspace ? github.userId : undefined)
      if (arg.action === 'poll') await github.poll()
      if (arg.action === 'logout') await github.logout()
      if (arg.action === 'cli') await github.useCli()
      return github.status()
    } finally {
      busy = false
    }
  }
  if (key === 'startup') {
    const report = await startup(app.getPath('userData'), systemPath, bundledNode)
    // A reconnect failure must never lock an open document out of save or recovery.
    setupComplete ||= report.ready
    return report
  }
  if (!setupComplete && key !== 'display') throw Error('請先完成本機環境檢查')
  if (practice) {
    if (key === 'recent' || key === 'choose') return practice
    if (key === 'guidedReview') return { ok: false, reason: 'remote' }
    guardPractice(practice, key, arg)
  }
  if (key === 'display') return scale.change(arg)
  if (key === 'installSite' || key === 'initGit') {
    if (practice || busy || syncingState || diagnostics || statusScan)
      throw Error('目前有其他作業進行中')
    const current = workspace
    const authorize = () => {
      if (!current || current !== workspace || current.root !== arg) throw Error('工作區已切換')
      current.authorize()
    }
    busy = installing = true
    try {
      if (key === 'initGit') {
        authorize()
        const result = await initializeGit(arg, authorize, () =>
          allowSetup(
            arg +
              '\n\ngit init --initial-branch=main\n只建立本機版本庫，不會提交或上傳。\nCreate a local repository without committing or uploading files.',
          ),
        )
        if (result && current) current.info.git = true
        return result
      }
      if (current) authorize()
      if (preview?.usingDependencies || designPreview?.usingDependencies)
        throw Error('請先關閉預覽，再重新安裝套件。')
      const report = await installSite(
        arg,
        (root) =>
          allowSetup(
            root +
              '\n\nnpm ci --include=optional\n\n將重建 node_modules，並可能執行網站與套件的程式。請先確認資料夾與來源可信任。\nThis rebuilds node_modules and may run site and dependency scripts. Proceed only if you trust the folder and its contents.',
          ),
        current ? authorize : undefined,
      )
      if (current && report) {
        authorize()
        const { installed, mismatch, missing, linked, astroVersion } = report
        Object.assign(current.info, { installed, mismatch, missing, linked, astroVersion })
      }
      return report
    } finally {
      busy = installing = false
    }
  }
  if (key === 'repositories' || key === 'appRepository') {
    if (practice || !activeApp()?.login) throw Error(appDenied)
    if (busy || syncingState || statusScan) throw Error('目前有其他作業進行中')
    busy = true
    try {
      if (key === 'repositories') return await repositories()
      const current = workspace
      const verify = () => {
        if (
          workspace !== current ||
          (arg.action === 'download' ? !!current : !current || current.root !== arg.workspace)
        )
          throw Error('工作區已切換')
        current?.authorize()
        current?.store.assertSettled()
      }
      verify()
      let folder = current?.root
      if (arg.action === 'download') {
        const pick = await dialog.showOpenDialog(win, {
          properties: ['openDirectory', 'createDirectory'],
          title: 'Asterquire · 選擇私人資料夾 / Choose a private parent folder',
        })
        if (pick.canceled || !pick.filePaths.length) return null
        folder = pick.filePaths[0]
      }
      if (!folder) throw Error('工作區已切換')
      const result = await connectRepository(arg, folder, arg.action, verify)
      if (current) current.info.git = true
      return result
    } finally {
      busy = false
    }
  }
  if (key === 'recent') {
    const file = path.join(app.getPath('userData'), 'last.json')
    return fs.existsSync(file) ? JSON.parse(read(file)).root : ''
  }
  if (key === 'browse') {
    const link = releaseLink(arg)
    if (link) return shell.openExternal(link)
  }
  if (key === 'starter') {
    if (busy || practice || workspace) throw Error('請先儲存並重啟工作室，再於連接頁管理主題')
    busy = true
    try {
      return await starter(arg, async (detail) => {
        const answer = await dialog.showMessageBox(win, {
          title: 'Asterquire Theme',
          message:
            '信任這份主題與專案，並允許執行下列指令？\nTrust these folders and run the selected script?',
          detail,
          buttons: ['取消 / Cancel', '允許 / Allow'],
          defaultId: 0,
          cancelId: 0,
        })
        return answer.response === 1
      })
    } finally {
      busy = false
    }
  }
  if (key === 'choose') {
    const pick = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      title: 'Asterquire · 選擇資料夾 / Select folder',
    })
    return pick.canceled ? null : pick.filePaths[0]
  }
  if (key === 'inspect') return inspectTheme(arg)
  if (key === 'attach') {
    if (busy || syncingState || statusScan) throw Error('目前有其他作業進行中')
    busy = true
    try {
      return await attach(arg)
    } finally {
      busy = false
    }
  }
  const w = workspace
  if (!w || !preview) throw Error('請先連接 Blog')
  if (key === 'rescueDrafts') {
    if (busy) throw Error('目前有其他作業進行中')
    const pick = await dialog.showOpenDialog(win, {
      title: '選擇 Blog 以外的私人資料夾，未存原稿會以純文字存入新子資料夾',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (pick.canceled || !pick.filePaths.length) return null
    if (workspace !== w || busy) throw Error('工作區已變動，請重試')
    const parent = fs.realpathSync.native(pick.filePaths[0])
    for (const base of [w.root, app.getPath('userData')]) {
      const relative = path.relative(base, parent)
      if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))
        throw Error('為避免誤發布，請選擇 Blog 與工作室資料以外的位置')
    }
    // Never restore through a lost lease. Only export new text files into a fresh directory.
    const output = fs.mkdtempSync(path.join(parent, 'Asterquire-'))
    for (const item of arg as Input['rescueDrafts']) {
      const dest = inside(output, item.path + '.txt')
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 })
      fs.writeFileSync(dest, item.raw, { flag: 'wx', mode: 0o600, flush: true })
    }
    return output
  }
  if (key === 'fonts') {
    // Use the package's CommonJS entry so esbuild includes its platform modules.
    const { getFonts }: typeof import('font-list') = require('font-list')
    const list = await getFonts({ disableQuoting: true })
    return [...new Set(list.filter((n) => /^[\p{L}\p{M}\p{N} ._-]{1,72}$/u.test(n)))]
  }
  if (key === 'environment') {
    const fresh = await environment(w.root, w.canEdit())
    if (w !== workspace) throw Error('工作區已切換')
    w.info.git = fresh.git
    return fresh
  }
  if (key === 'playback') {
    if (arg === 'stop') games.close()
    return games.status ?? null
  }
  if (key === 'read') return w.open(arg)
  if (key === 'index') return w.scan()
  if (key === 'shelf') return shelf(w)
  if (key === 'publicationPlan') {
    w.authorize()
    const local = !w.info.git || w.info.gitLinked
    const result = await publicationPlan(w.root, local ? w.list().map((e) => e.path) : undefined)
    if (w !== workspace) throw Error('工作區已切換')
    return result
  }
  if (key === 'audit') {
    if (arg !== 'publication') return audit(w)
    const id = ++currentReview
    links?.close()
    links = undefined
    const targets = new LinkChecks(w.info.siteOrigin)
    const current = () => w === workspace && currentReview === id
    const report = await publicationAudit(w, current, targets)
    if (!current()) throw Error('請重新檢查新的工作區')
    links = targets
    return report
  }
  if (key === 'editorSections')
    return indexedBody(arg.raw, arg.series, workspaceModules(w)).sections
  if (key === 'headings')
    return indexedBody(arg, '', workspaceModules(w))
      .sections.filter((row) => row.type === 'heading')
      .map(({ text, level, line }) => ({ text, level, line }))
  if (key === 'sections') {
    const entry = w.require(arg)
    if (entry.error || entry.unpublished || entry.kind !== 'post') return []
    const raw = w.open(arg)
    if (raw.version !== entry.version) throw Error('原稿已變更，請重新讀取')
    return indexedBody(raw.raw, entry.series, workspaceModules(w)).sections
  }
  if (key === 'sourceSearch') return w.search(arg.query, arg.patches)
  if (key === 'cancelDiagnostics') return diagnostics?.abort()
  if (key === 'cancelText') return cancelText(w)
  if (key === 'findText') {
    if (arg.root !== w.root) throw Error('SEARCH_STALE')
    const page = await findText(w, arg.options, arg.patches)
    if (workspace !== w) throw Error('SEARCH_STALE')
    return page
  }
  if (key === 'search') return w.search(arg.query, undefined, arg)
  if (key === 'media' && !arg.confirm) return manageAsset(w, arg)
  if (key === 'assetFolders' && arg.create === undefined) return assetFolders(w, arg.path, arg.global)
  if (key === 'assets') return w.assets(arg.path, arg.global)
  if (key === 'image') {
    const data = w.image(arg.path, arg.name, arg.global)
    if (!arg.thumbnail) return data
    const decoded = nativeImage.createFromDataURL(data)
    if (decoded.isEmpty()) return data
    const { width, height } = decoded.getSize()
    if (Math.max(width, height) < 320) return data
    return decoded.resize(width >= height ? { width: 320 } : { height: 320 }).toDataURL()
  }
  if (key === 'designStop') {
    designPreview?.stop()
    designPreview = undefined
    return
  }
  if (key === 'stop') {
    reader.close()
    preview.stop()
    return
  }
  if (key === 'ideas') {
    w.authorize(true)
    return ideas(w, arg)
  }
  if (key === 'catalogue') return catalogue(w)
  if (key === 'preferences') {
    w.store.save('prefs.json', arg)
    return stateLink?.status()
  }
  if (key === 'guidedReview' || key === 'remoteReview') {
    // A failed retry invalidates any old approval. A slower previous request
    // must not restore it after another review or a workspace switch.
    const sequence = ++reviewSequence
    reviews.delete(w)
    const current = () => w === workspace && sequence === reviewSequence && !busy
    try {
      if (busy) {
        if (key === 'guidedReview') return { ok: false, reason: 'operation' }
        throw Error('目前有其他作業進行中')
      }
      w.authorize()
      if (!w.info.git || w.info.gitLinked) {
        if (key === 'guidedReview') return { ok: false, reason: 'remote' }
        throw Error('尚未連接 Git')
      }
      const source = blogGit(w)
      const result =
        key === 'guidedReview'
          ? await source.guidedReview(current)
          : { ok: true as const, review: await source.review(current) }
      if (!current()) {
        if (key === 'guidedReview') return { ok: false, reason: 'changed' }
        throw Error('工作區已切換')
      }
      w.authorize()
      if (!result.ok) return result
      if (result.review) reviews.set(w, result.review)
      return key === 'guidedReview' ? result : result.review
    } catch (error) {
      if (key === 'guidedReview') return { ok: false, reason: 'failed' }
      throw error
    }
  }
  w.authorize(['backup', 'history', 'previous', 'restore', 'keepCopy'].includes(key))
  if (key === 'reader') {
    if (arg.action === 'close') return reader.close()
    if (arg.action === 'suspend') return reader.suspend()
    return reader.show(win, arg.url, arg.action === 'open')
  }
  if (key === 'siteAction') {
    await siteAction(win, preview, arg)
    await reader.syncDisplay(win).catch(() => {})
    return
  }
  if ((busy && ['stateSync', 'backup'].includes(key)) || (syncingState && key === 'stateSync'))
    throw Error('目前有其他作業進行中')
  if (key === 'stateSync') {
    syncingState = true
    try {
      const link = stateLink
      if (!link) throw Error('目前無法同步設定')
      if (arg.action === 'pair') {
        const remote = await verify(arg.config.repo).catch(() => {
          throw Error(activeApp() ? appDenied : '無法核實私人設定庫，請檢查名稱、管理權限和 gh 登入')
        })
        const response = await dialog.showMessageBox(win, {
          icon: path.join(__dirname, 'asterquire.png'),
          type: 'question',
          title: '配對私人設定庫',
          message: remote.url,
          detail:
            '只同步你選取的項目 · ' +
            [
              arg.config.settings && '工作室明暗模式',
              (arg.config.typography ?? arg.config.settings) && '編輯字級與行距',
              arg.config.paper && '目前寫作版面',
              arg.config.presets && '所有具名版面（含名稱）',
              arg.config.actions && '常用指令',
              arg.config.layout && '側欄與分類順序',
              arg.config.plans &&
                (arg.config.board
                  ? '整個手動看板，含現有與新增的靈感、卡片標題、分類及私人備忘（Git 會保留歷史）'
                  : '指定的計畫卡及選填的同步名稱'),
              arg.config.pins && '釘選',
              arg.config.templates && '逐份確認的正文範本',
            ]
              .filter(Boolean)
              .join('、') +
            '。在開啟及關閉工作區時將自動嘗試更新這個私人庫。',
          buttons: ['取消', '確認配對'],
          defaultId: 0,
          cancelId: 0,
        })
        if (response.response !== 1 || link !== stateLink) throw Error('已取消配對')
        await link.enable(arg.config, remote.id)
      }
      if (arg.action === 'template') link.queueTemplate(arg)
      if (arg.action === 'disable') link.disable()
      if (arg.action === 'run') await link.run(arg.choices, arg.review)
      if (stateLink !== link) throw Error('工作區已切換')
      return { status: link.status(), prefs: w.store.load('prefs.json', {}) }
    } finally {
      syncingState = false
    }
  }
  if (key === 'backup') return w.backup(arg)
  if (key === 'exportTemplates') {
    const dest = await dialog.showSaveDialog(win, {
      defaultPath: 'asterquire-templates.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (workspace !== w) throw Error('工作區已切換')
    if (!dest.canceled && dest.filePath) writeSettings(w, dest.filePath, arg)
    return
  }
  if (key === 'groups')
    return w.store
      .history()
      .filter((tx) => tx.files.length > 1)
      .slice(0, 100)
      .map((tx) => ({ id: tx.id, label: tx.label, paths: tx.files.map((f) => f.path) }))
  if (key === 'remotePatch') {
    const review = reviews.get(w)
    if (!review || review.tip !== arg.tip) throw Error('請重新檢視遠端差異')
    const result = await new BlogGit(w.root, w.store).remotePatch(review, arg.path)
    if (w !== workspace) throw Error('工作區已切換')
    return result
  }
  if (key === 'documentGit') {
    if (busy) return 'busy'
    if (
      !w.info.git ||
      w.info.gitLinked ||
      w.root !== arg.root ||
      w.require(arg.path).version !== arg.version
    )
      return 'unknown'
    const result = await documentGit(arg)
    return w === workspace && !busy ? result : 'unknown'
  }
  if (key === 'gitAccess') {
    if (practice || !w.info.git) throw Error('尚未連接 Git')
    const result = await inspectAccess(w.root, undefined, ghHelper)
    if (w !== workspace) throw Error('工作區已切換')
    outgoing.observe(w, result)
    return result
  }
  if (key === 'useGhHelper') {
    const current = () => {
      if (
        practice ||
        w !== workspace ||
        !w.info.git ||
        w.info.gitLinked ||
        arg.root !== w.root ||
        activeApp()
      )
        return false
      w.authorize()
      return true
    }
    if (!current() || busy || syncingState || ghHelper?.active) throw Error(scopeChanged)
    busy = true
    ++reviewSequence
    reviews.delete(w)
    try {
      const { report, helper } = await useGhHelper(w.root, arg.expected, current)
      if (!current()) throw Error(scopeChanged)
      ghHelper = helper
      return report
    } finally {
      busy = false
    }
  }
  if (key === 'incoming') {
    if (!w.info.git) return null
    const update = await blogGit(w).incoming()
    return w === workspace ? update : null
  }
  if (key === 'trackedDeployment') {
    return !practice && w.root === arg.root ? pushed.report ?? null : null
  }
  if (key === 'monitor') {
    if (!w.info.git) throw Error('尚未連接 Git')
    monitors.delete(w)
    const report = await new BlogGit(w.root, w.store).monitor()
    if (w !== workspace) throw Error('工作區已切換')
    monitors.set(w, report)
    return report
  }
  if (key === 'browse') {
    if (!/^https?:\/\//i.test(arg) || /[\s\\\x00-\x1f]/.test(arg))
      throw Error('只支援 HTTP 與 HTTPS 網址')
    const target = new URL(arg)
    if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password)
      throw Error('無法開啟含登入資訊的網址')
    await shell.openExternal(target.href)
    return
  }
  if (key === 'openReport') {
    const url = arg.source === 'commit' || arg.source === 'site'
      ? pushURL(pushed.report, arg)
      : reportURL(monitors.get(w), arg)
    await shell.openExternal(url).catch(() => {
      throw Error('無法啟動系統瀏覽器')
    })
    return
  }
  if (key === 'history') return w.history()
  if (key === 'previous') return w.snapshot(arg.id, arg.path)
  if (key === 'keepCopy') return w.keepCopy(arg.path, arg.raw)
  // The initial background status can overlap the first editor command.
  // Only wait for this read, never enqueue work behind a Git mutation or build.
  if (key === 'git' && arg.operation === 'status') {
    if (!w.info.git) throw Error('尚未連接 Git')
    if (busy) throw Error('正在處理 Git 或建置，請稍候')
    if (statusScan) return statusScan
    const scan = (statusScan = new BlogGit(w.root, w.store).status())
    try {
      const state = await scan
      if (workspace !== w) throw Error('工作區已切換')
      return state
    } finally {
      if (statusScan === scan) statusScan = undefined
    }
  }
  if (statusScan) {
    await statusScan.catch(() => undefined)
    if (w !== workspace) throw Error('工作區已切換')
    w.authorize()
  }
  if (busy) throw Error('正在處理 Git 或建置，請稍候')
  if (key === 'previewText') return previewText(w, arg.token, arg.indices)
  if (key === 'applyText') return applyText(w, arg)
  if (key === 'undoText') return undoText(w, arg)
  if (key === 'diagnose') {
    if (diagnostics) throw Error('語意檢查正在執行')
    const task = (diagnostics = new AbortController())
    try {
      return await diagnose(w, arg, task.signal)
    } finally {
      if (diagnostics === task) diagnostics = undefined
    }
  }
  switch (key) {
    case 'writeFont':
      return writeWebFont(w.store, Buffer.from(arg, 'base64'))
    case 'localDraft':
      return localDraft(w, arg)
    case 'readFont': {
      const file = w.store.file('assets/fonts/' + arg)
      if (fs.statSync(file).size > 12582912) throw Error('字型過大')
      return fs.readFileSync(file).toString('base64')
    }
    case 'profileBackup':
      return profileBackup(w, arg, async () => {
        const choice = await dialog.showSaveDialog(win, {
          title: '匯出個人設定備份，請使用新檔名',
          defaultPath: 'asterquire-settings-' + new Date().toISOString().slice(0, 10) + '.json',
          filters: [{ name: 'Asterquire Studio 設定', extensions: ['json'] }],
        })
        if (workspace !== w) throw Error('工作區已切換')
        return choice.canceled ? undefined : choice.filePath
      })
    case 'retention':
      return retention(w, arg)
    case 'assetFolders':
      return assetFolders(w, arg.path, arg.global, arg.create)
    case 'media':
      return manageAsset(w, arg)
    case 'playGame':
      return games.start(w, arg.route, arg.camera)
    case 'plan': {
      plan = undefined
      const pick = await dialog.showOpenDialog(
        win,
        arg.type === 'zip'
          ? { properties: ['openFile'], filters: [{ name: 'HTML ZIP', extensions: ['zip'] }] }
          : { properties: ['openDirectory'] },
      )
      if (pick.canceled) return null
      const source = pick.filePaths[0]
      const files = arg.type === 'zip' ? await zipFiles(source) : folderFiles(source)
      if (workspace !== w) throw Error('工作區已切換')
      plan = new ImportPlan(w, arg.route, files)
      return plan.summary
    }
    case 'apply': {
      if (!plan) throw Error('請重新選擇網站包')
      const result = plan.apply(arg)
      games.close()
      plan = undefined
      return result
    }
    case 'newPage':
      return newPage(w, arg.route, arg.title, arg)
    case 'duplicate':
      return w.draftCopy({ ...arg.patch, title: arg.title }, arg.patch.path, arg.slug, arg.confirm)
    case 'draftCopy':
      return w.draftCopy(arg.id, arg.path, arg.slug, arg.confirm)
    case 'rebuild':
      return w.rebuild(arg.confirm)
    case 'moduleScan':
      return moduleScan(w, arg)
    case 'moduleApply':
      return moduleApply(w, arg)
    case 'autosave':
      return w.autosave(arg)
    case 'save':
      busy = true
      try {
        return await w.saveFromEditor(arg)
      } finally {
        busy = false
      }
    case 'create':
      return w.create(arg)
    case 'impact':
      return impact(w, arg)
    case 'bindBooks':
      return saveCatalogue(w, arg)
    case 'inspectArticle':
      return inspectArticle(w, arg)
    case 'exportArticle':
      return exportArticle(win, w, arg)
    case 'exportBook':
      return exportBook(win, w, arg)
    case 'reserve':
      return reserve(w, arg)
    case 'batch':
      return batch(w, arg)
    case 'move':
      if (impact(w, arg.patch.path).fingerprint !== arg.fingerprint)
        throw Error('素材或原稿已變更，請再次確認')
      return w.move(arg.patch, arg.kind, arg.slug, arg.date, arg.password, arg.disclose)
    case 'stickyLock':
      return w.lockNote(arg.patch, arg.id, arg.password)
    case 'stickyUnlock':
      return w.unlockNote(arg.patch, arg.boardVersion)
    case 'password':
      return w.rotate(arg.patch, arg.password)
    case 'recoverBuffer':
      return w.recoverBuffer(arg)
    case 'restore':
      return w.restore(arg)
    case 'linkTargets':
      return links?.list(arg) ?? []
    case 'checkLink':
      if (!links) throw Error('請重新執行發布前檢查')
      return links.check(arg)
    case 'cancelLinks':
      links?.stop()
      return
    case 'remoteImage':
      return remoteImage(arg)
    case 'upload':
      return w.importImages(arg.path, arg.files, arg.global, arg.cover, arg.owner, arg.directory)
    case 'designPreview': {
      w.authorize()
      const active = (designPreview ??= new Preview(w, () => {}, { designer: true }))
      const url = await active.open(arg.patches, false, true)
      if (active !== designPreview || w !== workspace) throw Error('設計預覽已關閉')
      return url
    }
    case 'preview':
      try {
        const active = preview
        const url = await active.open(arg.patches, arg.draft, arg.writing)
        return { url, author: active.author }
      } catch (e) {
        if (w === workspace) reader.suspend(true)
        throw e
      }
    case 'gitUndo': {
      if (!w.info.git) throw Error('尚未連接 Git')
      busy = true
      try {
        return await new BlogGit(w.root, w.store).undo(w.store, arg.path, arg.token)
      } finally {
        busy = false
      }
    }
    case 'commitScope':
    case 'sourceScope':
    case 'stickyResolution':
    case 'pushReview':
    case 'rewritePlan':
    case 'rewrite':
    case 'check':
    case 'git':
      if (syncingState && ['git', 'rewrite', 'stickyResolution'].includes(key))
        throw Error('請等目前的設定同步結束')
      busy = true
      try {
        if (
          key === 'check' ||
          key === 'rewrite' ||
          (key === 'git' && !['status', 'diff'].includes(arg.operation))
        )
          reader.close()
        if (key === 'check') return await preview.check()
        if (!w.info.git) throw Error('尚未連接 Git')
        const source = blogGit(w)
        if (key === 'sourceScope') {
          if (arg.action === 'save') {
            ++reviewSequence
            reviews.delete(w)
          }
          return await source.sourceScope(arg)
        }
        if (key === 'commitScope') return await source.commitScope(arg.files)
        if (key === 'stickyResolution') {
          if (arg.token) {
            preview.stop()
            reader.close()
          }
          return await source.resolveStickies(arg)
        }
        if (key === 'git' && arg.operation === 'pull') {
          const review = reviews.get(w)
          if (
            !review ||
            review.dirty ||
            review.access !== arg.expectedAccess ||
            review.head !== arg.expectedHead ||
            review.remote !== arg.expectedRemote ||
            review.tip !== arg.expectedTip
          )
            throw Error('請重新檢視遠端差異')
          reviews.delete(w)
          w.authorize()
        }
        if (key === 'pushReview') {
          w.store.assertSettled()
          return await outgoing.review(w, arg, () => workspace === w)
        }
        if (key === 'rewritePlan') {
          const plan = await source.rewritePlan()
          outgoing.observe(w, plan.access)
          return plan
        }
        if (key === 'rewrite' || (key === 'git' && arg.operation === 'push'))
          outgoing.consume(
            w,
            key === 'rewrite' ? arg.head : arg.expectedHead,
            arg.expectedAccess,
            arg.expectedReview,
          )
        if (key === 'rewrite') {
          const prompt = await dialog.showMessageBox(win, {
            icon: path.join(__dirname, 'asterquire.png'),
            type: 'warning',
            title: '覆寫遠端 main',
            buttons: ['取消', arg.mode === 'force' ? '無條件覆寫' : '依指定版本覆寫'],
            cancelId: 0,
            defaultId: 0,
            message: '將改寫 ' + arg.remote + ' 的 main',
            detail:
              '從 ' +
              arg.old +
              ' 更新至 ' +
              arg.head +
              '。' +
              (arg.mode === 'force'
                ? '若此時遠端又有更新，可能造成遺失。'
                : '遠端版本不同會取消推送。'),
          })
          if (prompt.response !== 1) throw Error('已取消覆寫')
          w.authorize()
          return await source.overwrite(arg)
        }
        if (arg.operation === 'commit') {
          const issue = audit(w).issues.find((i) => i.blocking && arg.files?.includes(i.path))
          if (issue) throw Error('請先修正 ' + issue.path + ' · ' + issue.message)
        }
        if (!['status', 'diff'].includes(arg.operation)) preview.stop()
        return await source.act(arg)
      } finally {
        busy = false
      }
    default:
      throw Error('不支援的操作')
  }
}
if (process.platform === 'linux' && process.env.WAYLAND_DISPLAY)
  app.commandLine.appendSwitch('ozone-platform', 'wayland')
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    win?.show()
    win?.focus()
  })
  app.whenReady().then(() => {
    if (!practice) {
      github = new GithubApp(app.getPath('userData'), safeStorage)
      setApp(github)
    }
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, respond) => respond(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    win = new BrowserWindow({
      icon: path.join(__dirname, process.platform === 'win32' ? 'asterquire.ico' : 'asterquire.png'),
      width: 1520,
      height: 960,
      minWidth: 1040,
      minHeight: 680,
      backgroundColor: '#10121e',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        additionalArguments: practice ? ['--studio-rehearsal'] : [],
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
      },
    })
    if (process.platform === 'darwin') {
      // Keep native editing and clipboard actions, but leave Cmd+W to the document tabs.
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          { role: 'appMenu' },
          { role: 'editMenu' },
          { role: 'windowMenu', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'front' }] },
        ]),
      )
      app.on('activate', () => {
        if (win.isDestroyed()) return
        if (win.isMinimized()) win.restore()
        win.show()
        win.focus()
      })
    } else win.removeMenu()
    scale = new DesktopScale(win)
    installPreviewNavigation(win, () => preview)
    win.webContents.on('will-frame-navigate', (e) => {
      const base = designPreview?.origin
      if (!base || e.isMainFrame || e.frame?.parent !== win.webContents.mainFrame) return
      if (e.frame.url.startsWith(base + '/') && !e.url.startsWith(base + '/')) e.preventDefault()
    })
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.on('before-input-event', (e, i) => {
      if (((i.control || i.meta) && i.key.toLowerCase() === 'r') || i.key === 'F5') e.preventDefault()
    })
    ipcMain.handle('studio:invoke', async (e, k, v) => {
      if (
        e.sender !== win.webContents ||
        e.senderFrame !== win.webContents.mainFrame ||
        e.senderFrame.url !== publicURL
      )
        throw Error('拒絕不受信任的呼叫')
      if (k === 'quit') {
        if (statusScan) await statusScan.catch(() => undefined)
        if (!busy && !syncingState) {
          quitting = true
          win.close()
        } else throw Error('作業進行中')
        return
      }
      try {
        return await execute(k, v)
      } catch (error) {
        throw Error((storageError(error) as Error).message.slice(0, 500))
      }
    })
    win.on('close', (e) => {
      if (installing) {
        e.preventDefault()
        return
      }
      if (!quitting && !win.webContents.isCrashed() && workspace) {
        e.preventDefault()
        // The renderer deduplicates only while a close request is active.
        event('closing')
      }
    })
    win.once('closed', () => {
      games.close()
      reader.close()
    })
    // Do not make the first visible window depend on a paint from a hidden renderer.
    void win.loadFile(index, startTour ? { query: { tour: '1' } } : undefined).then(() => {
      if (!win.isDestroyed()) win.show()
    })
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', release)
}
