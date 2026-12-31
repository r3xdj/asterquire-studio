import { BrowserWindow, session } from 'electron'
import { randomUUID } from 'node:crypto'
import { installedPackage } from './package'
import type { Workspace } from './workspace'
const mime = require('mime-types') as { contentType(path: string): string | false }
export type Playback = {
  route: string
  running: boolean
  camera: boolean
  requests: number
  loaded: number
  missing: string[]
  blocked: string[]
  failed: boolean
}
export class PackagePlayer {
  private player?: BrowserWindow
  status?: Playback
  close() {
    this.player?.destroy()
    this.player = undefined
  }
  async start(w: Workspace, route: string, camera: boolean) {
    const files = installedPackage(w, route)
    this.close()
    const id = randomUUID()
    const origin = 'https://' + id + '.invalid',
      prefix = '/' + route + '/'
    const ses = session.fromPartition('studio-game-' + id, { cache: false })
    const report: Playback = {
      route,
      running: true,
      camera,
      requests: 0,
      loaded: 0,
      missing: [],
      blocked: [],
      failed: false,
    }
    this.status = report
    function add(list: string[], value: string) {
      const item = value.slice(0, 200)
      if (list.length < 50 && !list.includes(item)) list.push(item)
    }
    const label = 'Asterquire Studio · /' + route + '/ · ' + (camera ? '允許攝影機' : '攝影機關閉')
    const player = new BrowserWindow({
      title: label,
      width: 1220,
      height: 820,
      autoHideMenuBar: true,
      backgroundColor: '#10121e',
      show: false,
      webPreferences: {
        session: ses,
        sandbox: true,
        contextIsolation: true,
        webSecurity: true,
        nodeIntegration: false,
        webviewTag: false,
        disableDialogs: true,
        allowRunningInsecureContent: false,
      },
    })
    this.player = player
    const wc = player.webContents
    if (process.platform !== 'darwin') player.removeMenu()
    player.on('page-title-updated', (e) => e.preventDefault())
    const local = (url: string) => url === origin || url.startsWith(origin + '/')
    wc.on('will-prevent-unload', (event) => event.preventDefault())
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    wc.on('will-frame-navigate', (e) => {
      if (!e.isMainFrame || !local(e.url)) e.preventDefault()
    })
    wc.on('will-attach-webview', (e) => e.preventDefault())
    ses.on('will-download', (e) => e.preventDefault())
    ses.setPermissionCheckHandler(
      (sender, permission, url, d) =>
        sender === wc &&
        camera &&
        permission === 'media' &&
        d.isMainFrame &&
        local(url) &&
        d.mediaType === 'video',
    )
    ses.setPermissionRequestHandler((sender, permission, respond, d) => {
      const media = permission === 'media' && sender === wc && d.isMainFrame && local(d.requestingUrl)
      if (media) report.requests++
      respond(
        !!(
          media &&
          camera &&
          'mediaTypes' in d &&
          d.mediaTypes?.length === 1 &&
          d.mediaTypes[0] === 'video'
        ),
      )
    })
    ses.webRequest.onBeforeRequest((d, done) => {
      const allow =
        local(d.url) || d.url.startsWith('blob:' + origin + '/') || d.url.startsWith('data:')
      if (!allow && URL.canParse(d.url)) add(report.blocked, new URL(d.url).origin)
      done({ cancel: !allow })
    })
    const headers = {
      'Cache-Control': 'no-store',
      'Permissions-Policy':
        'microphone=(), display-capture=(), geolocation=(), camera=' + (camera ? '(self)' : '()'),
      'Content-Security-Policy':
        "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'self'; frame-ancestors 'none'",
    }
    ses.protocol.handle('https', (req) => {
      if (!local(req.url) || !['GET', 'HEAD'].includes(req.method) || req.headers.get('Service-Worker'))
        return new Response(null, { status: 403 })
      const url = new URL(req.url)
      let name: string
      try {
        name = decodeURIComponent(url.pathname)
      } catch {
        return new Response(null, { status: 400 })
      }
      if (name.endsWith('/')) name += 'index.html'
      const relative = name.slice(prefix.length)
      const body = name.startsWith(prefix) ? files.get(relative) : undefined
      if (!body) {
        if (name !== '/favicon.ico') add(report.missing, name)
        return new Response(null, { status: 404, headers })
      }
      report.loaded++
      const type = mime.contentType(relative.split('/').at(-1)!) || 'application/octet-stream'
      return new Response(req.method === 'HEAD' ? null : new Uint8Array(body), {
        headers: { ...headers, 'Content-Type': type, 'Content-Length': String(body.length) },
      })
    })
    wc.on('render-process-gone', () => {
      report.failed = true
      if (!player.isDestroyed()) player.destroy()
    })
    player.on('closed', () => {
      report.running = false
      if (this.player === player) this.player = undefined
      files.clear()
      ses.protocol.unhandle('https')
      ses.webRequest.onBeforeRequest(null)
      ses.setPermissionRequestHandler(null)
      ses.setPermissionCheckHandler(null)
      void ses.clearStorageData().catch(() => {})
      void ses.closeAllConnections().catch(() => {})
    })
    try {
      await player.loadURL(origin + prefix)
      if (!player.isDestroyed()) player.show()
    } catch {
      if (player.isDestroyed()) return report
      report.failed = true
      player.destroy()
      throw Error('無法載入互動頁面，請確認入口與相依檔')
    }
    return report
  }
}
